import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { supabase } from "./supabase";
import { logError } from "./log";
import {
  MESSAGE_PAGE_SIZE,
  fetchMessages,
  mapMessageRow as normalizeRow,
  messageErrorMessage,
  newClientId,
  sendMessage as sendMessageRequest,
  validateMessageBody,
} from "./messages";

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

/**
 * Merge server rows (and optimistic ones) without duplicates. A server echo
 * carrying the same clientId replaces the temporary optimistic bubble.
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
          next.delete(key);
        }
      }
    }

    next.set(message.id, {
      ...(next.get(message.id) || {}),
      ...message,
      status: message.status || "sent",
    });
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
        }
      } catch {
        // Quiet: the visible history is already loaded; Realtime or the next
        // focus/catch-up will try again.
      }
    }

    async function start() {
      setMessages([]);
      await loadLatest();
    }

    start();

    const channel = supabase
      .channel(`couple-messages:${coupleId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "couple_messages",
          filter: `couple_id=eq.${coupleId}`,
        },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;

          const row = payload?.new;
          if (!row?.id || row.couple_id !== coupleId) return;

          const message = normalizeRow(row);
          setMessages((previous) => mergeMessages(previous, [message]));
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
    async (rawBody) => {
      if (!coupleId || !userId) {
        return {
          ok: false,
          keepDraft: true,
          error: "Please sign in again to keep messaging.",
        };
      }

      const body = (rawBody ?? "").trim();
      const validation = validateMessageBody(body);
      if (validation) return { ok: false, keepDraft: true, error: validation };

      const clientId = newClientId();
      const optimisticId = `pending:${clientId}`;

      setMessages((previous) =>
        mergeMessages(previous, [
          {
            id: optimisticId,
            coupleId,
            senderId: userId,
            body,
            clientId,
            createdAt: new Date().toISOString(),
            status: "sending",
          },
        ])
      );

      try {
        const row = await sendMessageRequest(coupleId, body, clientId);
        setMessages((previous) => mergeMessages(previous, [row]));
        return { ok: true };
      } catch (nextError) {
        logError("messages:send", nextError);
        const message = messageErrorMessage(nextError);

        setMessages((previous) =>
          previous.map((item) =>
            item.id === optimisticId
              ? { ...item, status: "failed", error: message }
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

      setMessages((previous) =>
        previous.map((item) =>
          item.id === failed.id
            ? { ...item, status: "sending", error: "" }
            : item
        )
      );

      try {
        const row = await sendMessageRequest(
          coupleId,
          failed.body,
          failed.clientId
        );
        setMessages((previous) => mergeMessages(previous, [row]));
      } catch (nextError) {
        logError("messages:retry", nextError);
        const message = messageErrorMessage(nextError);

        setMessages((previous) =>
          previous.map((item) =>
            item.id === failed.id
              ? { ...item, status: "failed", error: message }
              : item
          )
        );
      }
    },
    [coupleId]
  );

  const loadOlder = useCallback(async () => {
    if (!coupleId || loadingOlder || !hasMore) return;

    // The list is ascending, so the oldest server-backed message is first.
    const oldest = messages.find((item) => !String(item.id).startsWith("pending:"));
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
  };
}
