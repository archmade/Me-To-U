import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "./AuthContext";
import { fetchCoupleState } from "./couple";
import { logError } from "./log";
import { navigate } from "../router";

const CoupleContext = createContext(null);

export function CoupleProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;

  const [couple, setCouple] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadedFor, setLoadedFor] = useState(null);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const previousMembership = useRef({ userId: null, memberCount: null });

  const refresh = useCallback(
    async ({ quiet = false } = {}) => {
      if (!userId) {
        requestId.current += 1;
        previousMembership.current = { userId: null, memberCount: null };
        setCouple(null);
        setLoadedFor(null);
        setLoading(false);
        setError("");
        return null;
      }

      const id = requestId.current + 1;
      requestId.current = id;

      if (!quiet) {
        setLoading(true);
        setError("");
      }

      try {
        const next = await fetchCoupleState();
        if (requestId.current !== id) return null;

        const previous = previousMembership.current;
        const becameComplete =
          previous.userId === userId &&
          previous.memberCount === 1 &&
          Number(next?.memberCount) >= 2;

        previousMembership.current = {
          userId,
          memberCount: Number(next?.memberCount) || 0,
        };

        setCouple(next);
        setLoadedFor(userId);
        setError("");

        // A partner just joined the space this person was waiting in. Send
        // both of them straight into the conversation from anywhere they
        // happened to be watching.
        if (becameComplete) navigate("/messages", { replace: true });

        return next;
      } catch (error) {
        if (requestId.current !== id) return null;

        logError("couple:load", error);
        setLoadedFor(userId);
        setError(
          "We couldn't load your couple space. Check your connection and try again."
        );
        return null;
      } finally {
        if (requestId.current === id) setLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    if (authLoading) return;

    if (!userId) {
      requestId.current += 1;
      previousMembership.current = { userId: null, memberCount: null };
      setCouple(null);
      setLoadedFor(null);
      setLoading(false);
      setError("");
      return;
    }

    refresh();
  }, [authLoading, userId, refresh]);

  useEffect(() => {
    if (!userId) return;

    const handleFocus = () => refresh({ quiet: true });
    const handleVisibility = () => {
      if (document.visibilityState === "visible") refresh({ quiet: true });
    };
    const handleOnline = () => refresh({ quiet: true });

    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [userId, refresh]);

  // Treat membership as loading until the answer belongs to the person who is
  // currently signed in. This closes the gap between a login state change and
  // the membership fetch it triggers, so guards never redirect on stale data.
  const resolvedLoading = authLoading
    ? true
    : userId
      ? loading || loadedFor !== userId
      : false;

  const value = useMemo(
    () => ({ couple, loading: resolvedLoading, error, refresh }),
    [couple, resolvedLoading, error, refresh]
  );

  return (
    <CoupleContext.Provider value={value}>{children}</CoupleContext.Provider>
  );
}

export function useCouple() {
  const context = useContext(CoupleContext);

  if (!context) {
    throw new Error("useCouple must be used inside a CoupleProvider.");
  }

  return context;
}
