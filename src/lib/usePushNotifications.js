import { useCallback, useEffect, useRef, useState } from "react";
import { logError } from "./log";
import { getServiceWorkerRegistration } from "./pwa";
import {
  PUSH_DEFAULT_PREFERENCES,
  disablePushOnThisDevice,
  enablePushNotifications,
  getPushPreferences,
  isPushConfigured,
  isPushSetupError,
  isPushSupported,
  pushErrorMessage,
  pushPermission,
  savePushPreferences,
  syncExistingPushSubscription,
} from "./push";

function initialState() {
  return {
    loading: Boolean(typeof window !== "undefined"),
    supported: isPushSupported(),
    configured: isPushConfigured(),
    permission: pushPermission(),
    subscribed: false,
    endpoint: "",
    preferences: { ...PUSH_DEFAULT_PREFERENCES },
    busy: "",
    setupNeeded: false,
    error: "",
    notice: "",
  };
}

export function usePushNotifications(userId) {
  const [state, setState] = useState(initialState);
  const requestId = useRef(0);
  const preferencesRef = useRef(state.preferences);
  preferencesRef.current = state.preferences;

  const loadState = useCallback(
    async ({ silent = false } = {}) => {
      const currentRequest = requestId.current + 1;
      requestId.current = currentRequest;

      if (!userId) {
        setState((previous) => ({
          ...previous,
          loading: false,
          subscribed: false,
          endpoint: "",
          preferences: { ...PUSH_DEFAULT_PREFERENCES },
          busy: "",
          setupNeeded: false,
          error: "",
          notice: "",
        }));
        return;
      }

      const supported = isPushSupported();
      const configured = isPushConfigured();
      const permission = pushPermission();

      if (!supported || !configured) {
        setState((previous) => ({
          ...previous,
          loading: false,
          supported,
          configured,
          permission,
          subscribed: false,
          endpoint: "",
          busy: "",
          setupNeeded: false,
          error: "",
        }));
        return;
      }

      if (!silent) {
        setState((previous) => ({ ...previous, loading: true, error: "" }));
      }

      let syncWarning = "";
      try {
        const preferences = await getPushPreferences(userId);
        let subscription = null;
        let nextPermission = permission;

        if (permission === "granted") {
          try {
            const sync = await syncExistingPushSubscription();
            nextPermission = pushPermission();

            if (sync.status === "active" || sync.status === "synced") {
              const registration = await getServiceWorkerRegistration();
              subscription = registration?.pushManager
                ? await registration.pushManager.getSubscription()
                : null;
            }
          } catch (syncError) {
            if (isPushSetupError(syncError)) throw syncError;
            logError("push:sync", syncError);
            syncWarning =
              "We couldn't refresh notifications with the server. Check your connection and try again.";
            const registration = await getServiceWorkerRegistration().catch(
              () => null
            );
            subscription = registration?.pushManager
              ? await registration.pushManager
                  .getSubscription()
                  .catch(() => null)
              : null;
          }
        }

        if (requestId.current !== currentRequest) return;

        setState((previous) => ({
          ...previous,
          loading: false,
          supported,
          configured,
          permission: nextPermission,
          subscribed: Boolean(subscription),
          endpoint: subscription?.endpoint || "",
          preferences,
          busy: silent ? previous.busy : "",
          setupNeeded: false,
          error: syncWarning,
          notice: silent ? previous.notice : "",
        }));
      } catch (error) {
        logError("push:load", error);
        if (requestId.current !== currentRequest) return;

        setState((previous) => ({
          ...previous,
          loading: false,
          supported,
          configured,
          permission,
          subscribed: false,
          endpoint: "",
          busy: "",
          setupNeeded: isPushSetupError(error),
          error: pushErrorMessage(
            error,
            "We couldn't check your notification settings. Please try again."
          ),
        }));
      }
    },
    [userId]
  );

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        loadState({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [loadState]);

  const enable = useCallback(async () => {
    if (!userId) {
      return {
        ok: false,
        error: "Please sign in again to enable notifications.",
      };
    }

    setState((previous) => ({
      ...previous,
      busy: "enabling",
      error: "",
      notice: "",
    }));

    try {
      const result = await enablePushNotifications(userId);
      setState((previous) => ({
        ...previous,
        busy: "",
        subscribed: true,
        endpoint: result.subscription?.endpoint || "",
        permission: pushPermission(),
        preferences: result.preferences,
        setupNeeded: false,
        error: "",
        notice: "Notifications are on for this device.",
      }));
      return { ok: true };
    } catch (error) {
      logError("push:enable", error);
      const message = pushErrorMessage(
        error,
        "We couldn't enable notifications. Please try again."
      );
      setState((previous) => ({
        ...previous,
        busy: "",
        permission: pushPermission(),
        setupNeeded: isPushSetupError(error),
        error: message,
        notice: "",
      }));
      return { ok: false, error: message };
    }
  }, [userId]);

  const disable = useCallback(async () => {
    setState((previous) => ({
      ...previous,
      busy: "disabling",
      error: "",
      notice: "",
    }));

    try {
      await disablePushOnThisDevice();
      setState((previous) => ({
        ...previous,
        busy: "",
        subscribed: false,
        endpoint: "",
        permission: pushPermission(),
        error: "",
        notice: "Notifications are off for this device.",
      }));
      return { ok: true };
    } catch (error) {
      logError("push:disable", error);
      const message = pushErrorMessage(
        error,
        "We couldn't turn notifications off. Please try again."
      );
      setState((previous) => ({
        ...previous,
        busy: "",
        error: message,
        notice: "",
      }));
      return { ok: false, error: message };
    }
  }, []);

  const updatePreferences = useCallback(
    async (patch) => {
      if (!userId) {
        return {
          ok: false,
          error: "Please sign in again to update notifications.",
        };
      }

      setState((previous) => ({
        ...previous,
        busy: "saving",
        error: "",
        notice: "",
      }));

      try {
        const saved = await savePushPreferences({
          ...preferencesRef.current,
          ...patch,
        });
        setState((previous) => ({
          ...previous,
          busy: "",
          preferences: saved,
          setupNeeded: false,
          error: "",
          notice: "Notification preference saved.",
        }));
        return { ok: true };
      } catch (error) {
        logError("push:preferences", error);
        const message = pushErrorMessage(
          error,
          "That notification preference couldn't be saved. Please try again."
        );
        setState((previous) => ({
          ...previous,
          busy: "",
          setupNeeded: isPushSetupError(error),
          error: message,
          notice: "",
        }));
        return { ok: false, error: message };
      }
    },
    [userId]
  );

  const refresh = useCallback(() => loadState(), [loadState]);

  return {
    ...state,
    enable,
    disable,
    updatePreferences,
    refresh,
  };
}
