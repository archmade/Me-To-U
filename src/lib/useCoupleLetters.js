import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { logError } from "./log";
import {
  createLetterDraft,
  deleteLetterDraft,
  fetchLetterFavorites,
  fetchLetters,
  giftsLettersErrorMessage,
  sendLetter,
  toggleLetterFavorite,
  updateLetterDraft,
  validateLetterBody,
  validateLetterTitle,
} from "./giftsLetters";

function sortLetters(list) {
  return [...list].sort((a, b) => {
    if (a.updated_at !== b.updated_at) {
      return a.updated_at < b.updated_at ? 1 : -1;
    }
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

function upsert(list, row) {
  if (!row?.id) return list;
  const index = list.findIndex((item) => item.id === row.id);
  if (index < 0) return sortLetters([...list, row]);
  const next = [...list];
  next[index] = { ...next[index], ...row };
  return next;
}

export function useCoupleLetters(coupleId, userId) {
  const [letters, setLetters] = useState([]);
  const [favorites, setFavorites] = useState(() => new Set());
  const [loading, setLoading] = useState(Boolean(coupleId));
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [arrival, setArrival] = useState(null);

  const generation = useRef(0);

  const load = useCallback(async () => {
    if (!coupleId || !userId) return;

    const currentGeneration = generation.current + 1;
    generation.current = currentGeneration;
    setLoading(true);
    setError("");

    try {
      const [rows, favoriteRows] = await Promise.all([
        fetchLetters(coupleId),
        fetchLetterFavorites(coupleId),
      ]);
      if (generation.current !== currentGeneration) return;
      setLetters(sortLetters(rows || []));
      setFavorites(
        new Set(
          (favoriteRows || [])
            .filter((row) => row.user_id === userId)
            .map((row) => row.letter_id)
        )
      );
      setError("");
    } catch (nextError) {
      if (generation.current !== currentGeneration) return;
      logError("letters:load", nextError);
      setError(giftsLettersErrorMessage(nextError));
    } finally {
      if (generation.current === currentGeneration) setLoading(false);
    }
  }, [coupleId, userId]);

  useEffect(() => {
    if (!coupleId || !userId) {
      generation.current += 1;
      setLetters([]);
      setFavorites(new Set());
      setLoading(false);
      setError("");
      setActionError("");
      setArrival(null);
      return undefined;
    }

    let active = true;
    const currentGeneration = generation.current + 1;
    generation.current = currentGeneration;

    setLetters([]);
    setFavorites(new Set());
    setError("");
    setActionError("");
    setArrival(null);
    setLoading(true);

    Promise.all([fetchLetters(coupleId), fetchLetterFavorites(coupleId)])
      .then(([rows, favoriteRows]) => {
        if (!active || generation.current !== currentGeneration) return;
        setLetters(sortLetters(rows || []));
        setFavorites(
          new Set(
            (favoriteRows || [])
              .filter((row) => row.user_id === userId)
              .map((row) => row.letter_id)
          )
        );
        setError("");
      })
      .catch((nextError) => {
        if (!active || generation.current !== currentGeneration) return;
        logError("letters:load", nextError);
        setError(giftsLettersErrorMessage(nextError));
      })
      .finally(() => {
        if (active && generation.current === currentGeneration) setLoading(false);
      });

    const filter = `couple_id=eq.${coupleId}`;
    const channel = supabase
      .channel(`couple-letters:${coupleId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "couple_letters", filter },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;

          if (payload.eventType === "DELETE") {
            const id = payload?.old?.id;
            if (!id) return;
            setLetters((previous) => previous.filter((item) => item.id !== id));
            setFavorites((previous) => {
              if (!previous.has(id)) return previous;
              const next = new Set(previous);
              next.delete(id);
              return next;
            });
            return;
          }

          const row = payload?.new;
          if (!row?.id || row.couple_id !== coupleId) return;
          setLetters((previous) => upsert(previous, row));

          const wasDraft = payload?.old?.status === "draft";
          if (
            row.status === "sent" &&
            row.recipient_id === userId &&
            (payload.eventType === "INSERT" || wasDraft)
          ) {
            setArrival(row);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "couple_letter_favorites",
          filter,
        },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const row =
            payload.eventType === "DELETE" ? payload?.old : payload?.new;
          if (!row?.letter_id || row.user_id !== userId) return;

          setFavorites((previous) => {
            const next = new Set(previous);
            if (payload.eventType === "DELETE") next.delete(row.letter_id);
            else next.add(row.letter_id);
            return next;
          });
        }
      )
      .subscribe();

    const handleRefresh = () => {
      if (!active || generation.current !== currentGeneration) return;
      load();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") handleRefresh();
    };

    window.addEventListener("focus", handleRefresh);
    window.addEventListener("online", handleRefresh);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      window.removeEventListener("focus", handleRefresh);
      window.removeEventListener("online", handleRefresh);
      document.removeEventListener("visibilitychange", handleVisibility);
      supabase.removeChannel(channel);
    };
  }, [coupleId, userId, load]);

  const saveDraft = useCallback(
    async (title, body) => {
      if (!coupleId || !userId) {
        return { ok: false, error: "Please sign in again to continue." };
      }
      const titleError = validateLetterTitle(title);
      if (titleError && title.trim()) return { ok: false, error: titleError };
      if (body.length > 12000) {
        return { ok: false, error: "Keep your letter within 12,000 characters." };
      }

      setBusy(true);
      setActionError("");
      try {
        const row = await createLetterDraft(coupleId, title, body);
        setLetters((previous) => upsert(previous, row));
        setBusy(false);
        return { ok: true, letter: row };
      } catch (nextError) {
        logError("letters:draft-create", nextError);
        const message = giftsLettersErrorMessage(
          nextError,
          "We couldn't save your draft. Please try again."
        );
        setActionError(message);
        setBusy(false);
        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const updateDraft = useCallback(async (letterId, title, body) => {
    if (body.length > 12000) {
      return { ok: false, error: "Keep your letter within 12,000 characters." };
    }

    setBusy(true);
    setActionError("");
    try {
      const row = await updateLetterDraft(letterId, title, body);
      setLetters((previous) => upsert(previous, row));
      setBusy(false);
      return { ok: true, letter: row };
    } catch (nextError) {
      logError("letters:draft-update", nextError);
      const message = giftsLettersErrorMessage(
        nextError,
        "We couldn't save your draft. Please try again."
      );
      setActionError(message);
      setBusy(false);
      return { ok: false, error: message };
    }
  }, []);

  const deleteDraft = useCallback(async (letterId) => {
    setBusy(true);
    setActionError("");
    try {
      await deleteLetterDraft(letterId);
      setLetters((previous) => previous.filter((item) => item.id !== letterId));
      setBusy(false);
      return { ok: true };
    } catch (nextError) {
      logError("letters:draft-delete", nextError);
      const message = giftsLettersErrorMessage(
        nextError,
        "We couldn't delete that draft. Please try again."
      );
      setActionError(message);
      setBusy(false);
      return { ok: false, error: message };
    }
  }, []);

  const send = useCallback(
    async ({ letterId = null, title = "", body = "" }) => {
      if (!coupleId || !userId) {
        return { ok: false, error: "Please sign in again to continue." };
      }

      const titleError = validateLetterTitle(title);
      if (titleError) return { ok: false, error: titleError };
      const bodyError = validateLetterBody(body);
      if (bodyError) return { ok: false, error: bodyError };

      setBusy(true);
      setActionError("");

      try {
        let current = letterId
          ? await updateLetterDraft(letterId, title, body)
          : await createLetterDraft(coupleId, title, body);

        current = await sendLetter(current.id);
        setLetters((previous) => upsert(previous, current));
        setBusy(false);
        return { ok: true, letter: current };
      } catch (nextError) {
        logError("letters:send", nextError);
        const message = giftsLettersErrorMessage(
          nextError,
          "We couldn't send your letter. Please try again."
        );
        setActionError(message);
        setBusy(false);
        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const toggleFavorite = useCallback(async (letterId) => {
    const wasFavorite = favorites.has(letterId);
    setFavorites((previous) => {
      const next = new Set(previous);
      if (wasFavorite) next.delete(letterId);
      else next.add(letterId);
      return next;
    });
    setActionError("");

    try {
      const isFavorite = await toggleLetterFavorite(letterId);
      setFavorites((previous) => {
        const next = new Set(previous);
        if (isFavorite) next.add(letterId);
        else next.delete(letterId);
        return next;
      });
      return { ok: true, favorite: isFavorite };
    } catch (nextError) {
      logError("letters:favorite", nextError);
      setFavorites((previous) => {
        const next = new Set(previous);
        if (wasFavorite) next.add(letterId);
        else next.delete(letterId);
        return next;
      });
      const message = giftsLettersErrorMessage(
        nextError,
        "We couldn't update your favourites. Please try again."
      );
      setActionError(message);
      return { ok: false, error: message };
    }
  }, [favorites]);

  const dismissArrival = useCallback(() => setArrival(null), []);
  const clearActionError = useCallback(() => setActionError(""), []);

  return {
    letters,
    favorites,
    loading,
    error,
    actionError,
    busy,
    arrival,
    saveDraft,
    updateDraft,
    deleteDraft,
    send,
    toggleFavorite,
    dismissArrival,
    clearActionError,
    reload: load,
  };
}
