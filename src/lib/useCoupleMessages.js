import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { supabase } from "./supabase";
import { logError } from "./log";
import {
  MESSAGE_PAGE_SIZE,
  clearChat as clearChatRequest,
  deleteMessage as deleteMessageRequest,
  editMessage as editMessageRequest,
  fetchMessages,
  listCouplePhotoPaths,
  mapMessageRow as normalizeRow,
  markDelivered as markDeliveredRequest,
  markRead as markReadRequest,
  messageErrorMessage,
  messagePhotoPath,
  newClientId,
  removeMessagePhotos,
  sendMessage as sendMessageRequest,
  toggleReaction as toggleReactionRequest,
  uploadMessagePhoto,
  validateMessageBody,
  validateMessagePhoto,
} from "./messages";

function isOptimistic(message) {
  return Boolean(message) && String(message.id).startsWith("pending:");
}

function revokeLocalPreview(message) {
  const url = message?.localPhotoUrl;
  if (typeof url === "string" && url.startsWith("blob:") && typeof URL !== "undefined") {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore preview cleanup failures; the blob is released with the page.
    }
  }
}

function compareMessages(a, b) {
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);

  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }

  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function applyPartnerReadAt(current, readAt, currentUserId) {
  if (!readAt) return current;
  return current.map((message) =>
    message.senderId === currentUserId
      ? { ...message, partnerReadAt: readAt }
      : message
  );
}

function changeReaction(list, emoji, userChanged, mine, delta) {
  const next = [...list];
  const index = next.findIndex((item) => item.emoji === emoji);

  if (index < 0) {
    if (delta < 0) return list;
    next.push({ emoji, count: 1, mine });
  } else {
    const count = next[index].count + delta;
    if (count <= 0) next.splice(index, 1);
    else {
      next[index] = {
        ...next[index],
        count,
        mine: userChanged ? mine : next[index].mine,
      };
    }
  }

  return next.sort((a, b) => a.emoji.localeCompare(b.emoji));
}

// Realtime reaction events are applied as idempotent presence transitions,
// never as blind +1/-1 deltas. The client that toggled a reaction already
// updates optimistically and then replaces the row with the authoritative
// summary returned by toggle_couple_reaction(), so the Realtime echo of that
// same INSERT/DELETE must be a no-op instead of incrementing the count again.
// With at most two members per couple, each member's presence for an emoji is
// derivable from count and mine.
function applyReactionEvent(current, row, isDelete, currentUserId) {
  if (!row?.message_id || !row?.emoji || !row?.user_id) return current;
  const userChanged = row.user_id === currentUserId;

  return current.map((message) => {
    if (message.id !== row.message_id) return message;

    const list = message.reactions || [];
    const index = list.findIndex((item) => item.emoji === row.emoji);
    const existing = index >= 0 ? list[index] : null;
    const myCount = existing?.mine ? 1 : 0;
    const partnerCount = (existing?.count || 0) - myCount;

    // Nothing to do if this member's reaction is already in the target state.
    if (userChanged) {
      if (Boolean(existing?.mine) === !isDelete) return message;
    } else if ((partnerCount > 0) === !isDelete) {
      return message;
    }

    const nextCount = (existing?.count || 0) + (isDelete ? -1 : 1);
    const nextMine = userChanged ? !isDelete : Boolean(existing?.mine);
    const next = [...list];

    if (nextCount <= 0) {
      if (index >= 0) next.splice(index, 1);
    } else if (index >= 0) {
      next[index] = { ...existing, count: nextCount, mine: nextMine };
    } else {
      next.push({ emoji: row.emoji, count: nextCount, mine: nextMine });
    }

    return {
      ...message,
      reactions: next.sort((a, b) => a.emoji.localeCompare(b.emoji)),
    };
  });
}

function removeLocal(current, id, markReplyParents = true) {
  return current
    .filter((message) => message.id !== id)
    .map((message) =>
      markReplyParents && message.replyToId === id
        ? {
            ...message,
            replyToId: null,
            replyToSenderId: null,
            replyToBody: null,
            replyToDeleted: true,
            replyToHasPhoto: false,
          }
        : message
    );
}

function mergeOne(existing, incoming) {
  if (!existing) {
    return {
      reactions: [],
      ...incoming,
      pendingEdit: false,
      status: incoming.status || "sent",
    };
  }

  const existingEdit = Date.parse(existing.editedAt || "") || 0;
  const incomingEdit = Date.parse(incoming.editedAt || "") || 0;
  const staleBody = incomingEdit < existingEdit;

  const merged = {
    ...existing,
    ...incoming,
    body: staleBody ? existing.body : incoming.body,
    editedAt: staleBody
      ? existing.editedAt
      : (incoming.editedAt ?? existing.editedAt ?? null),
    deliveredAt: incoming.deliveredAt ?? existing.deliveredAt ?? null,
    partnerReadAt: incoming.partnerReadAt ?? existing.partnerReadAt ?? null,
    reactions: incoming.reactions ?? existing.reactions ?? [],
    pendingEdit: false,
    status: incoming.status || existing.status || "sent",
  };

  // Realtime rows come from couple_messages directly and do not carry the
  // joined reply snapshot or aggregated reactions. Keep the snapshot unless
  // the parent was deleted.
  if (!("replyToBody" in incoming)) {
    if (incoming.replyToDeleted || !incoming.replyToId) {
      merged.replyToSenderId = null;
      merged.replyToBody = null;
      merged.replyToDeleted = true;
      merged.replyToHasPhoto = false;
    } else {
      merged.replyToSenderId = existing.replyToSenderId ?? null;
      merged.replyToBody = existing.replyToBody ?? null;
      merged.replyToDeleted = Boolean(existing.replyToDeleted);
      merged.replyToHasPhoto = Boolean(existing.replyToHasPhoto);
    }
  }

  return merged;
}

/**
 * Merge server rows (and optimistic ones) without duplicates. A server echo
 * carrying the same clientId replaces the temporary optimistic bubble.
 * Server edits win over stale echoes based on edited_at.
 */
export function mergeMessages(current, incoming) {
  const next = new Map();
  for (const message of current) next.set(message.id, message);

  for (const message of incoming) {
    if (message.clientId) {
      for (const [key, existing] of next) {
        if (
          key !== message.id &&
          existing.clientId &&
          existing.clientId === message.clientId
        ) {
          revokeLocalPreview(existing);
          next.delete(key);
        }
      }
    }

    next.set(message.id, mergeOne(next.get(message.id), message));
  }

  return [...next.values()].sort(compareMessages);
}

export function useCoupleMessages(coupleId) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(Boolean(coupleId));
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState("");
  const [realtimeState, setRealtimeState] = useState("idle");
  const [reloadKey, setReloadKey] = useState(0);

  const generation = useRef(0);
  // Newest message up to which history is known to be complete. It only moves
  // when pages are fetched (never because of a single live or sent message),
  // so a reconnect catch-up always walks back to the last confirmed point.
  const syncedTail = useRef(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!coupleId || !userId) {
      generation.current += 1;
      syncedTail.current = null;
      setMessages([]);
      setLoading(false);
      setError("");
      setHasMore(false);
      setLoadingOlder(false);
      setOlderError("");
      setRealtimeState("idle");
      return undefined;
    }

    let active = true;
    const currentGeneration = generation.current + 1;
    generation.current = currentGeneration;

    setLoading(true);
    setError("");
    setOlderError("");
    setHasMore(false);
    setRealtimeState("connecting");
    syncedTail.current = null;
    let initialSettled = false;
    let catchUpAfterInitial = false;
    let catchUpRunning = false;

    async function loadLatest() {
      try {
        const rows = await fetchMessages(coupleId, {
          limit: MESSAGE_PAGE_SIZE,
        });
        if (!active || generation.current !== currentGeneration) return;

        if (rows.length > 0) syncedTail.current = rows[0];
        setMessages((previous) => mergeMessages(previous, rows));
        setHasMore(rows.length === MESSAGE_PAGE_SIZE);
        setError("");
      } catch (nextError) {
        if (!active || generation.current !== currentGeneration) return;
        logError("messages:load", nextError);
        setError(messageErrorMessage(nextError));
      } finally {
        if (active && generation.current === currentGeneration) {
          initialSettled = true;
          setLoading(false);
          if (catchUpAfterInitial) {
            catchUpAfterInitial = false;
            catchUp();
          }
        }
      }
    }

    async function catchUp() {
      if (catchUpRunning) return;
      catchUpRunning = true;

      try {
        const collected = [];
        const tailAtStart = syncedTail.current;
        let beforeCreatedAt = null;
        let beforeId = null;

        // Walk backwards from the newest page until we reach the part of the
        // history we already had, so nothing sent while offline is skipped.
        for (let page = 0; page < 100; page += 1) {
          const rows = await fetchMessages(coupleId, {
            beforeCreatedAt,
            beforeId,
            limit: MESSAGE_PAGE_SIZE,
          });
          if (!active || generation.current !== currentGeneration) return;
          if (rows.length === 0) break;

          collected.push(...rows);

          if (!tailAtStart) break;

          const oldest = rows[rows.length - 1];
          if (compareMessages(oldest, tailAtStart) <= 0) break;
          if (rows.length < MESSAGE_PAGE_SIZE) break;

          beforeCreatedAt = oldest.createdAt;
          beforeId = oldest.id;
        }

        if (collected.length > 0) {
          setMessages((previous) => mergeMessages(previous, collected));

          const newest = collected.reduce(
            (latest, row) =>
              !latest || compareMessages(row, latest) > 0 ? row : latest,
            null
          );
          if (
            newest &&
            (!syncedTail.current ||
              compareMessages(newest, syncedTail.current) > 0)
          ) {
            syncedTail.current = newest;
          }

          if (!tailAtStart) {
            setHasMore(collected.length === MESSAGE_PAGE_SIZE);
            setError("");
            setLoading(false);
          }

          const readAt = collected.find((row) => row.partnerReadAt)?.partnerReadAt;
          if (readAt) {
            setMessages((previous) =>
              applyPartnerReadAt(previous, readAt, userId)
            );
          }
        }

        // Reconcile the loaded window against server truth so edits,
        // reactions, deliveries, and deletions missed while offline or during
        // a Realtime interruption are reflected as well.
        const loadedServer = messagesRef.current.filter(
          (message) => !isOptimistic(message)
        );
        if (loadedServer.length === 0) return;

        const oldestLoaded = loadedServer[0];
        const reconciled = [];
        let beforeCreatedAt2 = null;
        let beforeId2 = null;
        let lastPageFull = false;

        for (let page = 0; page < 10; page += 1) {
          const rows = await fetchMessages(coupleId, {
            beforeCreatedAt: beforeCreatedAt2,
            beforeId: beforeId2,
            limit: MESSAGE_PAGE_SIZE,
          });
          if (!active || generation.current !== currentGeneration) return;

          lastPageFull = rows.length === MESSAGE_PAGE_SIZE;
          reconciled.push(...rows);
          if (rows.length === 0) break;

          const pageOldest = rows[rows.length - 1];
          if (compareMessages(pageOldest, oldestLoaded) <= 0) break;
          if (!lastPageFull) break;

          beforeCreatedAt2 = pageOldest.createdAt;
          beforeId2 = pageOldest.id;
        }

        const reachedOldest =
          reconciled.length > 0 &&
          compareMessages(reconciled[reconciled.length - 1], oldestLoaded) <= 0;

        if (reachedOldest) {
          // Removing server rows absent from the reconciled window is safe
          // only when we walked all the way back to the oldest loaded row.
          const serverIds = new Set(reconciled.map((row) => row.id));
          setMessages((previous) =>
            mergeMessages(
              previous.filter(
                (message) => isOptimistic(message) || serverIds.has(message.id)
              ),
              reconciled
            )
          );

          if (lastPageFull) {
            // One extra page tells us whether older history really exists,
            // instead of showing "Load earlier" when the thread ends here.
            const last = reconciled[reconciled.length - 1];
            const older = await fetchMessages(coupleId, {
              beforeCreatedAt: last.createdAt,
              beforeId: last.id,
              limit: 1,
            });
            if (!active || generation.current !== currentGeneration) return;
            setHasMore(older.length > 0);
          } else {
            setHasMore(false);
          }
        } else {
          // Only the newest window was walked; merge it without pruning older
          // loaded pages or changing hasMore.
          setMessages((previous) => mergeMessages(previous, reconciled));
        }

        const readAt = reconciled.find((row) => row.partnerReadAt)?.partnerReadAt;
        if (readAt) {
          setMessages((previous) =>
            applyPartnerReadAt(previous, readAt, userId)
          );
        }

        if (reconciled.length > 0) {
          const newest = reconciled[0];
          if (
            !syncedTail.current ||
            compareMessages(newest, syncedTail.current) > 0
          ) {
            syncedTail.current = newest;
          }
        } else {
          syncedTail.current = null;
          setHasMore(false);
        }
      } catch {
        // Quiet: the visible history is already loaded; Realtime or the next
        // focus/catch-up will try again.
      } finally {
        catchUpRunning = false;
      }
    }

    async function start() {
      setMessages([]);
      await loadLatest();
    }

    start();

    const filter = `couple_id=eq.${coupleId}`;
    const changes = {
      schema: "public",
      filter,
    };

    const channel = supabase
      .channel(`couple-messages:${coupleId}`)
      .on(
        "postgres_changes",
        { ...changes, event: "INSERT", table: "couple_messages" },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const row = payload?.new;
          if (!row?.id || row.couple_id !== coupleId) return;

          const normalized = normalizeRow(row);
          // Realtime INSERTs carry reply_to_id but not the joined quote.
          // Use the parent from local state when available; otherwise a
          // catch-up fetches the enriched rows with their quotes intact.
          if (normalized.replyToId && !normalized.replyToDeleted) {
            const parent = messagesRef.current.find(
              (item) => item.id === normalized.replyToId
            );
            if (parent) {
              normalized.replyToSenderId = parent.senderId;
              normalized.replyToBody = parent.body;
              normalized.replyToHasPhoto = Boolean(parent.photoPath);
            } else {
              catchUp();
            }
          }

          setMessages((previous) => mergeMessages(previous, [normalized]));
        }
      )
      .on(
        "postgres_changes",
        { ...changes, event: "UPDATE", table: "couple_messages" },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const row = payload?.new;
          if (!row?.id || row.couple_id !== coupleId) return;

          setMessages((previous) =>
            mergeMessages(previous, [normalizeRow(row)])
          );
        }
      )
      .on(
        "postgres_changes",
        { ...changes, event: "DELETE", table: "couple_messages" },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const id = payload?.old?.id;
          if (!id) return;

          setMessages((previous) => removeLocal(previous, id));
        }
      )
      .on(
        "postgres_changes",
        { ...changes, event: "*", table: "couple_message_reactions" },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const isDelete = payload.eventType === "DELETE";
          const row = isDelete ? payload?.old : payload?.new;
          if (!row || row.couple_id !== coupleId) return;

          setMessages((previous) =>
            applyReactionEvent(previous, row, isDelete, userId)
          );
        }
      )
      .on(
        "postgres_changes",
        { ...changes, event: "*", table: "couple_message_reads" },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const row = payload?.new || payload?.old;
          if (
            !row ||
            row.couple_id !== coupleId ||
            row.user_id === userId ||
            !row.last_read_at
          ) {
            return;
          }

          setMessages((previous) =>
            applyPartnerReadAt(previous, row.last_read_at, userId)
          );
        }
      )
      .subscribe((status) => {
        if (!active || generation.current !== currentGeneration) return;

        if (status === "SUBSCRIBED") {
          setRealtimeState("subscribed");
          // Catch anything sent between the initial page and this subscription
          // (or while offline). If the first page is still loading, wait for
          // it so we don't fetch the same page twice.
          if (initialSettled) catchUp();
          else catchUpAfterInitial = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeState("error");
        } else if (status === "CLOSED") {
          setRealtimeState("closed");
        }
      });

    const handleFocus = () => catchUp();
    const handleOnline = () => catchUp();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") catchUp();
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
      supabase.removeChannel(channel);
    };
  }, [coupleId, userId, reloadKey]);

  const send = useCallback(
    async (rawBody, replyTo = null, options = {}) => {
      if (!coupleId || !userId) {
        return {
          ok: false,
          keepDraft: true,
          error: "Please sign in again to keep messaging.",
        };
      }

      const photoFile = options?.photoFile || null;
      const onUploadProgress =
        typeof options?.onUploadProgress === "function"
          ? options.onUploadProgress
          : null;
      const body = (rawBody ?? "").trim();

      let photo = null;
      if (photoFile) {
        const photoValidation = validateMessagePhoto(photoFile);
        if (photoValidation) {
          return { ok: false, keepDraft: true, error: photoValidation };
        }
        photo = {
          file: photoFile,
          mime: photoFile.type,
          size: photoFile.size,
        };
      }

      const validation = validateMessageBody(body, {
        allowEmpty: Boolean(photo),
      });
      if (validation) return { ok: false, keepDraft: true, error: validation };

      const clientId = newClientId();
      const optimisticId = `pending:${clientId}`;
      const replyToId =
        replyTo?.id && !isOptimistic({ id: replyTo.id }) ? replyTo.id : null;
      const photoMeta = photo
        ? {
            path: messagePhotoPath(coupleId, clientId, photo.mime),
            mime: photo.mime,
            size: photo.size,
          }
        : null;
      const localPhotoUrl = photo ? URL.createObjectURL(photo.file) : null;

      setMessages((previous) =>
        mergeMessages(previous, [
          {
            id: optimisticId,
            coupleId,
            senderId: userId,
            body,
            photoPath: photoMeta?.path ?? null,
            photoMime: photoMeta?.mime ?? null,
            photoSize: photoMeta?.size ?? null,
            localPhotoUrl,
            photoFile: photo?.file ?? null,
            photoUploaded: false,
            uploadProgress: 0,
            clientId,
            createdAt: new Date().toISOString(),
            status: "sending",
            editedAt: null,
            deliveredAt: null,
            replyToId,
            replyToSenderId: replyToId ? (replyTo.senderId ?? null) : null,
            replyToBody: replyToId ? (replyTo.body ?? null) : null,
            replyToDeleted: false,
            replyToHasPhoto: replyToId
              ? Boolean(replyTo.hasPhoto || replyTo.photoPath)
              : false,
            reactions: [],
            partnerReadAt: null,
          },
        ])
      );

      let uploaded = false;
      try {
        if (photoMeta) {
          await uploadMessagePhoto(
            coupleId,
            clientId,
            photo.file,
            photo.mime,
            (progress) => {
              setMessages((previous) =>
                previous.map((item) =>
                  item.id === optimisticId
                    ? { ...item, uploadProgress: progress }
                    : item
                )
              );
              onUploadProgress?.(progress);
            }
          );
          uploaded = true;
          onUploadProgress?.(1);
          setMessages((previous) =>
            previous.map((item) =>
              item.id === optimisticId
                ? { ...item, photoUploaded: true, uploadProgress: 1 }
                : item
            )
          );
        }

        const row = await sendMessageRequest(
          coupleId,
          body,
          clientId,
          replyToId,
          photoMeta
        );
        setMessages((previous) => mergeMessages(previous, [row]));
        return { ok: true, message: row };
      } catch (nextError) {
        logError("messages:send", nextError);
        const message = messageErrorMessage(nextError);

        setMessages((previous) =>
          previous.map((item) =>
            item.id === optimisticId
              ? {
                  ...item,
                  status: "failed",
                  error: message,
                  photoUploaded: uploaded,
                }
              : item
          )
        );

        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const retry = useCallback(
    async (failed) => {
      if (!coupleId || !failed?.clientId || failed.status !== "failed") {
        return;
      }

      const resumeUpload = Boolean(
        failed.photoFile && failed.photoPath && !failed.photoUploaded
      );

      setMessages((previous) =>
        previous.map((item) =>
          item.id === failed.id
            ? {
                ...item,
                status: "sending",
                error: "",
                uploadProgress: resumeUpload ? 0 : item.uploadProgress,
              }
            : item
        )
      );

      let uploaded = Boolean(failed.photoUploaded);
      try {
        if (resumeUpload) {
          await uploadMessagePhoto(
            coupleId,
            failed.clientId,
            failed.photoFile,
            failed.photoMime,
            (progress) => {
              setMessages((previous) =>
                previous.map((item) =>
                  item.id === failed.id
                    ? { ...item, uploadProgress: progress }
                    : item
                )
              );
            }
          );
          uploaded = true;
          setMessages((previous) =>
            previous.map((item) =>
              item.id === failed.id
                ? { ...item, photoUploaded: true, uploadProgress: 1 }
                : item
            )
          );
        }

        const row = await sendMessageRequest(
          coupleId,
          failed.body,
          failed.clientId,
          failed.replyToId ?? null,
          failed.photoPath
            ? {
                path: failed.photoPath,
                mime: failed.photoMime,
                size: failed.photoSize,
              }
            : null
        );
        setMessages((previous) => mergeMessages(previous, [row]));
      } catch (nextError) {
        logError("messages:retry", nextError);
        const message = messageErrorMessage(nextError);

        setMessages((previous) =>
          previous.map((item) =>
            item.id === failed.id
              ? {
                  ...item,
                  status: "failed",
                  error: message,
                  photoUploaded: uploaded,
                }
              : item
          )
        );
      }
    },
    [coupleId]
  );

  const edit = useCallback(
    async (messageId, rawBody) => {
      if (!coupleId || !userId) {
        return { ok: false, error: "Please sign in again to keep messaging." };
      }

      const previous = messagesRef.current.find(
        (item) => item.id === messageId && !isOptimistic(item)
      );
      if (!previous || previous.senderId !== userId) {
        return { ok: false, error: "You can only edit your own messages." };
      }

      const body = (rawBody ?? "").trim();
      const validation = validateMessageBody(body, {
        allowEmpty: Boolean(previous.photoPath),
      });
      if (validation) return { ok: false, error: validation };

      // Keep the server timestamp untouched while the edit is in flight so a
      // skewed client clock cannot make a future server edit look stale.
      setMessages((current) =>
        current.map((item) =>
          item.id === messageId
            ? { ...item, body, pendingEdit: true }
            : item
        )
      );

      try {
        const row = await editMessageRequest(messageId, body);
        setMessages((current) => mergeMessages(current, [row]));
        return { ok: true };
      } catch (nextError) {
        logError("messages:edit", nextError);
        const message = messageErrorMessage(
          nextError,
          "That message couldn't be edited. Please try again."
        );

        setMessages((current) =>
          current.map((item) =>
            item.id === messageId
              ? {
                  ...item,
                  body: previous.body,
                  editedAt: previous.editedAt,
                  pendingEdit: false,
                }
              : item
          )
        );

        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const remove = useCallback(
    async (messageId) => {
      if (!coupleId || !userId) {
        return { ok: false, error: "Please sign in again to keep messaging." };
      }

      const previous = messagesRef.current.find(
        (item) => item.id === messageId && item.senderId === userId
      );
      if (!previous) {
        return { ok: false, error: "You can only delete your own messages." };
      }

      if (isOptimistic(previous)) {
        setMessages((current) => removeLocal(current, messageId, false));
        revokeLocalPreview(previous);
        if (previous.photoUploaded && previous.photoPath) {
          removeMessagePhotos([previous.photoPath]).catch((cleanupError) => {
            logError("messages:delete-photo", cleanupError);
          });
        }
        return { ok: true };
      }

      setMessages((current) => removeLocal(current, messageId));

      try {
        await deleteMessageRequest(messageId);
        if (previous.photoPath) {
          try {
            await removeMessagePhotos([previous.photoPath]);
          } catch (cleanupError) {
            logError("messages:delete-photo", cleanupError);
          }
        }
        revokeLocalPreview(previous);
        return { ok: true };
      } catch (nextError) {
        logError("messages:delete", nextError);
        const message = messageErrorMessage(
          nextError,
          "That message couldn't be deleted. Please try again."
        );
        setMessages((current) => mergeMessages(current, [previous]));
        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const react = useCallback(
    async (messageId, emoji) => {
      if (!coupleId || !userId) {
        return { ok: false, error: "Please sign in again to keep messaging." };
      }

      const previous = messagesRef.current.find((item) => item.id === messageId);
      if (!previous || isOptimistic(previous)) {
        return { ok: false, error: "That message isn't ready yet." };
      }

      const previousReactions = previous.reactions || [];
      const alreadyMine = previousReactions.some(
        (item) => item.emoji === emoji && item.mine
      );
      const optimistic = changeReaction(
        previousReactions,
        emoji,
        true,
        !alreadyMine,
        alreadyMine ? -1 : 1
      );

      setMessages((current) =>
        current.map((item) =>
          item.id === messageId ? { ...item, reactions: optimistic } : item
        )
      );

      try {
        const summary = await toggleReactionRequest(messageId, emoji);
        setMessages((current) =>
          current.map((item) =>
            item.id === messageId ? { ...item, reactions: summary } : item
          )
        );
        return { ok: true };
      } catch (nextError) {
        logError("messages:react", nextError);
        const message = messageErrorMessage(
          nextError,
          "That reaction couldn't be saved. Please try again."
        );
        setMessages((current) =>
          current.map((item) =>
            item.id === messageId
              ? { ...item, reactions: previousReactions }
              : item
          )
        );
        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const clear = useCallback(async () => {
    if (!coupleId || !userId) {
      return { ok: false, error: "Please sign in again to keep messaging." };
    }

    let photoPaths = [];
    try {
      photoPaths = await listCouplePhotoPaths(coupleId);
    } catch (listError) {
      // History can still be cleared even if photo cleanup cannot be listed.
      logError("messages:clear-photo-list", listError);
    }
    // Only server-backed rows are being cleared. Pending optimistic rows stay
    // in the list and keep their local previews so an in-flight send can finish.
    const localPreviews = messagesRef.current.filter(
      (item) => item.localPhotoUrl && !isOptimistic(item)
    );

    try {
      await clearChatRequest(coupleId);
      setMessages((current) => current.filter(isOptimistic));
      setHasMore(false);
      syncedTail.current = null;
      localPreviews.forEach(revokeLocalPreview);
      if (photoPaths.length > 0) {
        try {
          await removeMessagePhotos(photoPaths);
        } catch (cleanupError) {
          logError("messages:clear-photos", cleanupError);
        }
      }
      return { ok: true };
    } catch (nextError) {
      logError("messages:clear", nextError);
      return {
        ok: false,
        error: messageErrorMessage(
          nextError,
          "We couldn't clear your messages. Please try again."
        ),
      };
    }
  }, [coupleId, userId]);

  const ackDelivery = useCallback(
    async (messageIds) => {
      if (
        !coupleId ||
        !userId ||
        !Array.isArray(messageIds) ||
        messageIds.length === 0
      ) {
        return;
      }

      try {
        await markDeliveredRequest(coupleId, messageIds.slice(0, 100));
      } catch (nextError) {
        logError("messages:delivered", nextError);
      }
    },
    [coupleId, userId]
  );

  const markReadUpTo = useCallback(
    async (upToMessageId) => {
      if (!coupleId || !userId || !upToMessageId || isOptimistic({ id: upToMessageId })) {
        return;
      }

      try {
        await markReadRequest(coupleId, upToMessageId);
      } catch (nextError) {
        logError("messages:read", nextError);
      }
    },
    [coupleId, userId]
  );

  const loadOlder = useCallback(async () => {
    if (!coupleId || loadingOlder || !hasMore) return;

    // The list is ascending, so the oldest server-backed message is first.
    const oldest = messages.find((item) => !isOptimistic(item));
    if (!oldest) {
      setHasMore(false);
      return;
    }

    setLoadingOlder(true);
    setOlderError("");

    try {
      const rows = await fetchMessages(coupleId, {
        beforeCreatedAt: oldest.createdAt,
        beforeId: oldest.id,
        limit: MESSAGE_PAGE_SIZE,
      });

      setMessages((previous) => mergeMessages(previous, rows));
      setHasMore(rows.length === MESSAGE_PAGE_SIZE);
    } catch (nextError) {
      logError("messages:older", nextError);
      setOlderError(messageErrorMessage(nextError));
    } finally {
      setLoadingOlder(false);
    }
  }, [coupleId, hasMore, loadingOlder, messages]);

  return {
    messages,
    loading,
    error,
    hasMore,
    loadingOlder,
    olderError,
    realtimeState,
    sendMessage: send,
    retryMessage: retry,
    loadOlder,
    reload,
    editMessage: edit,
    deleteMessage: remove,
    toggleReaction: react,
    clearHistory: clear,
    ackDelivery,
    markRead: markReadUpTo,
  };
}
