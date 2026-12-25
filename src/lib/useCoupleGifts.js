import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { logError } from "./log";
import {
  GIFT_BY_KEY,
  fetchGiftFavorites,
  fetchGifts,
  giftsLettersErrorMessage,
  markGiftSeen,
  sendGift,
  toggleGiftFavorite,
  validateGiftMessage,
} from "./giftsLetters";

function sortGifts(list) {
  return [...list].sort((a, b) => {
    if (a.created_at !== b.created_at) {
      return a.created_at < b.created_at ? 1 : -1;
    }
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

function upsert(list, row) {
  if (!row?.id) return list;
  const index = list.findIndex((item) => item.id === row.id);
  if (index < 0) return sortGifts([...list, row]);
  const next = [...list];
  next[index] = { ...next[index], ...row };
  return next;
}

export function useCoupleGifts(coupleId, userId) {
  const [gifts, setGifts] = useState([]);
  const [favorites, setFavorites] = useState(() => new Set());
  const [loading, setLoading] = useState(Boolean(coupleId));
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [sendingKey, setSendingKey] = useState("");
  const [delivery, setDelivery] = useState(null);

  const generation = useRef(0);
  const giftsRef = useRef(gifts);
  giftsRef.current = gifts;
  const seenPending = useRef(new Set());

  const reload = useCallback(async () => {
    if (!coupleId || !userId) return;

    const currentGeneration = generation.current + 1;
    generation.current = currentGeneration;
    setLoading(true);
    setError("");

    try {
      const [rows, favoriteRows] = await Promise.all([
        fetchGifts(coupleId),
        fetchGiftFavorites(coupleId),
      ]);
      if (generation.current !== currentGeneration) return;
      setGifts(sortGifts(rows || []));
      setFavorites(
        new Set(
          (favoriteRows || [])
            .filter((row) => row.user_id === userId)
            .map((row) => row.gift_id)
        )
      );
      setError("");
    } catch (nextError) {
      if (generation.current !== currentGeneration) return;
      logError("gifts:load", nextError);
      setError(giftsLettersErrorMessage(nextError));
    } finally {
      if (generation.current === currentGeneration) setLoading(false);
    }
  }, [coupleId, userId]);

  const acknowledge = useCallback(
    async (giftId) => {
      if (!giftId || !userId || seenPending.current.has(giftId)) return;
      const existing = giftsRef.current.find((item) => item.id === giftId);
      if (!existing || existing.recipient_id !== userId || existing.seen_at) return;

      seenPending.current.add(giftId);
      const now = new Date().toISOString();
      setGifts((previous) => upsert(previous, { id: giftId, seen_at: now }));

      try {
        await markGiftSeen(giftId);
      } catch (nextError) {
        logError("gifts:seen", nextError);
        seenPending.current.delete(giftId);
        setGifts((previous) => upsert(previous, { id: giftId, seen_at: null }));
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!coupleId || !userId) {
      generation.current += 1;
      setGifts([]);
      setFavorites(new Set());
      setLoading(false);
      setError("");
      setActionError("");
      setSendingKey("");
      setDelivery(null);
      seenPending.current.clear();
      return undefined;
    }

    let active = true;
    const currentGeneration = generation.current + 1;
    generation.current = currentGeneration;

    setGifts([]);
    setFavorites(new Set());
    setError("");
    setActionError("");
    setDelivery(null);
    setLoading(true);

    Promise.all([fetchGifts(coupleId), fetchGiftFavorites(coupleId)])
      .then(([rows, favoriteRows]) => {
        if (!active || generation.current !== currentGeneration) return;
        setGifts(sortGifts(rows || []));
        setFavorites(
          new Set(
            (favoriteRows || [])
              .filter((row) => row.user_id === userId)
              .map((row) => row.gift_id)
          )
        );
        setError("");
      })
      .catch((nextError) => {
        if (!active || generation.current !== currentGeneration) return;
        logError("gifts:load", nextError);
        setError(giftsLettersErrorMessage(nextError));
      })
      .finally(() => {
        if (active && generation.current === currentGeneration) setLoading(false);
      });

    const channel = supabase
      .channel(`couple-gifts:${coupleId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "couple_gifts",
          filter: `couple_id=eq.${coupleId}`,
        },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;

          if (payload.eventType === "DELETE") {
            const id = payload?.old?.id;
            if (!id) return;
            setGifts((previous) => previous.filter((item) => item.id !== id));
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

          setGifts((previous) => upsert(previous, row));

          if (payload.eventType === "INSERT" && row.recipient_id === userId) {
            setDelivery(row);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "couple_gift_favorites",
          filter: `couple_id=eq.${coupleId}`,
        },
        (payload) => {
          if (!active || generation.current !== currentGeneration) return;
          const row = payload.eventType === "DELETE" ? payload?.old : payload?.new;
          if (!row?.gift_id || row.user_id !== userId) return;

          setFavorites((previous) => {
            const next = new Set(previous);
            if (payload.eventType === "DELETE") next.delete(row.gift_id);
            else next.add(row.gift_id);
            return next;
          });
        }
      )
      .subscribe();

    const handleRefresh = () => {
      if (!active || generation.current !== currentGeneration) return;
      reload();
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
  }, [coupleId, userId, reload]);

  const send = useCallback(
    async (giftKey, rawMessage = "") => {
      if (!coupleId || !userId) {
        return { ok: false, error: "Please sign in again to continue." };
      }

      if (!GIFT_BY_KEY[giftKey]) {
        return { ok: false, error: "Choose a gift from the shop first." };
      }

      const messageError = validateGiftMessage(rawMessage);
      if (messageError) return { ok: false, error: messageError };

      setSendingKey(giftKey);
      setActionError("");

      try {
        const row = await sendGift(coupleId, giftKey, rawMessage);
        setGifts((previous) => upsert(previous, row));
        setDelivery(row);
        setSendingKey("");
        return { ok: true, gift: row };
      } catch (nextError) {
        logError("gifts:send", nextError);
        const message = giftsLettersErrorMessage(
          nextError,
          "That gift couldn't be sent. Please try again."
        );
        setActionError(message);
        setSendingKey("");
        return { ok: false, error: message };
      }
    },
    [coupleId, userId]
  );

  const toggleFavorite = useCallback(async (giftId) => {
    const wasFavorite = favorites.has(giftId);
    setFavorites((previous) => {
      const next = new Set(previous);
      if (wasFavorite) next.delete(giftId);
      else next.add(giftId);
      return next;
    });
    setActionError("");

    try {
      const isFavorite = await toggleGiftFavorite(giftId);
      setFavorites((previous) => {
        const next = new Set(previous);
        if (isFavorite) next.add(giftId);
        else next.delete(giftId);
        return next;
      });
      return { ok: true, favorite: isFavorite };
    } catch (nextError) {
      logError("gifts:favorite", nextError);
      setFavorites((previous) => {
        const next = new Set(previous);
        if (wasFavorite) next.add(giftId);
        else next.delete(giftId);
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

  const dismissDelivery = useCallback(() => setDelivery(null), []);
  const clearActionError = useCallback(() => setActionError(""), []);

  return {
    gifts,
    favorites,
    loading,
    error,
    actionError,
    sendingKey,
    delivery,
    send,
    acknowledge,
    toggleFavorite,
    dismissDelivery,
    clearActionError,
    reload,
  };
}
