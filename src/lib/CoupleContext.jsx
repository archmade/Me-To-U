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

const CoupleContext = createContext(null);

export function CoupleProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;

  const [couple, setCouple] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const refresh = useCallback(
    async ({ quiet = false } = {}) => {
      if (!userId) {
        requestId.current += 1;
        setCouple(null);
        setLoading(false);
        setError("");
        return null;
      }

      const id = requestId.current + 1;
      requestId.current = id;

      if (!quiet) setLoading(true);

      try {
        const next = await fetchCoupleState();
        if (requestId.current !== id) return null;

        setCouple(next);
        setError("");
        return next;
      } catch (error) {
        if (requestId.current !== id) return null;

        logError("couple:load", error);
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
      setCouple(null);
      setLoading(false);
      setError("");
      return;
    }

    refresh();
  }, [authLoading, userId, refresh]);

  useEffect(() => {
    if (!userId) return;

    const handleFocus = () => refresh({ quiet: true });
    window.addEventListener("focus", handleFocus);

    return () => window.removeEventListener("focus", handleFocus);
  }, [userId, refresh]);

  const value = useMemo(
    () => ({ couple, loading, error, refresh }),
    [couple, loading, error, refresh]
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
