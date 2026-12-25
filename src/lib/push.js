import { supabase } from "./supabase";
import { getServiceWorkerRegistration } from "./pwa";

export const PUSH_DEFAULT_PREFERENCES = Object.freeze({
  enabled: true,
  messages: true,
  photos: true,
  gifts: true,
  letters: true,
});

const VAPID_PUBLIC_KEY = String(
  import.meta.env.VITE_VAPID_PUBLIC_KEY || ""
).trim();

export const PUSH_KINDS = Object.freeze(["messages", "photos", "gifts", "letters"]);

export function isPushConfigured() {
  return Boolean(VAPID_PUBLIC_KEY);
}

export function isPushSupported() {
  return Boolean(
    typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window
  );
}

export function pushPermission() {
  if (!isPushSupported()) return "unsupported";
  return Notification.permission;
}

export function isPushSetupError(error) {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  if (["42P01", "42883", "PGRST202", "PGRST205"].includes(code)) return true;
  const raw = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return (
    raw.includes("schema cache") ||
    raw.includes("could not find the function") ||
    raw.includes("could not find the table") ||
    raw.includes("does not exist")
  );
}

export function pushErrorMessage(
  error,
  fallback = "Notifications couldn't be updated. Please try again."
) {
  if (!error) return fallback;

  if (isPushSetupError(error)) {
    return "Notifications aren't set up yet. Apply supabase/photos_pwa_push.sql in the Supabase SQL Editor, then try again.";
  }

  const raw = `${error.code || ""} ${error.name || ""} ${error.message || ""}`.toLowerCase();

  if (raw.includes("m2u_not_authenticated")) {
    return "Please sign in again to manage notifications.";
  }
  if (raw.includes("m2u_push_no_space")) {
    return "Notifications become available once you're part of a private space.";
  }
  if (raw.includes("m2u_push_permission_denied")) {
    return "Notifications are blocked in this browser. Allow them in your browser's site settings, then try again.";
  }
  if (raw.includes("m2u_push_permission_dismissed")) {
    return "The notification request was dismissed. You can enable them whenever you're ready.";
  }
  if (raw.includes("m2u_push_not_configured")) {
    return "Notifications aren't configured yet. Add VITE_VAPID_PUBLIC_KEY and rebuild the app.";
  }
  if (raw.includes("m2u_push_unsupported")) {
    return "This browser doesn't support Web Push notifications.";
  }
  if (
    raw.includes("invalidstateerror") ||
    raw.includes("application server key") ||
    raw.includes("vapid") ||
    raw.includes("push subscription")
  ) {
    return "Notifications couldn't be set up on this device. Make sure VITE_VAPID_PUBLIC_KEY matches the server's VAPID keys, then try again.";
  }
  if (
    raw.includes("notallowed") ||
    raw.includes("permission") && raw.includes("denied")
  ) {
    return "Notifications are blocked in this browser. Allow them in your browser's site settings, then try again.";
  }
  if (raw.includes("failed to fetch") || raw.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return error.message || fallback;
}

export function urlBase64ToUint8Array(value) {
  const compact = String(value || "").trim();
  if (!compact) throw new Error("M2U_PUSH_NOT_CONFIGURED");

  const padded = compact + "=".repeat((4 - (compact.length % 4)) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

export function normalizePushPreferences(row) {
  const source = row && typeof row === "object" ? row : {};
  return {
    enabled:
      source.enabled === undefined
        ? PUSH_DEFAULT_PREFERENCES.enabled
        : Boolean(source.enabled),
    messages:
      source.messages === undefined
        ? PUSH_DEFAULT_PREFERENCES.messages
        : Boolean(source.messages),
    photos:
      source.photos === undefined
        ? PUSH_DEFAULT_PREFERENCES.photos
        : Boolean(source.photos),
    gifts:
      source.gifts === undefined
        ? PUSH_DEFAULT_PREFERENCES.gifts
        : Boolean(source.gifts),
    letters:
      source.letters === undefined
        ? PUSH_DEFAULT_PREFERENCES.letters
        : Boolean(source.letters),
  };
}

export async function getPushPreferences(userId) {
  if (!userId) return { ...PUSH_DEFAULT_PREFERENCES };

  const { data, error } = await supabase
    .from("couple_push_preferences")
    .select("enabled, messages, photos, gifts, letters")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  return normalizePushPreferences(data);
}

export async function savePushPreferences(preferences) {
  const next = normalizePushPreferences(preferences);
  const { data, error } = await supabase.rpc("set_couple_push_preferences", {
    p_enabled: next.enabled,
    p_messages: next.messages,
    p_photos: next.photos,
    p_gifts: next.gifts,
    p_letters: next.letters,
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return normalizePushPreferences(row || next);
}

function subscriptionPayload(subscription) {
  if (!subscription) throw new Error("M2U_PUSH_SUBSCRIPTION_INVALID");
  const json =
    typeof subscription.toJSON === "function"
      ? subscription.toJSON()
      : subscription;
  const endpoint = json?.endpoint || subscription.endpoint;
  const p256dh = json?.keys?.p256dh;
  const auth = json?.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    throw new Error("M2U_PUSH_SUBSCRIPTION_INVALID");
  }

  return { endpoint, p256dh, auth };
}

export async function getMyPushSubscriptionRecord(endpoint) {
  if (!endpoint) return null;
  const { data, error } = await supabase
    .from("couple_push_subscriptions")
    .select("id, endpoint, disabled_at")
    .eq("endpoint", endpoint)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

export async function savePushSubscription(subscription) {
  const { endpoint, p256dh, auth } = subscriptionPayload(subscription);
  const userAgent =
    typeof navigator !== "undefined"
      ? String(navigator.userAgent || "").slice(0, 512)
      : "";

  const { data, error } = await supabase.rpc("save_couple_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: userAgent || null,
  });

  if (error) throw error;
  return data;
}

export async function removePushSubscriptionRecord(endpoint) {
  if (!endpoint) return false;
  const { data, error } = await supabase.rpc(
    "remove_couple_push_subscription",
    { p_endpoint: endpoint }
  );
  if (error) throw error;
  return Boolean(data);
}

/**
 * Re-attaches an already-granted browser subscription to the signed-in account
 * without prompting for permission. It never creates a new subscription.
 */
export async function syncExistingPushSubscription() {
  if (!isPushSupported() || Notification.permission !== "granted") {
    return { status: "not-granted" };
  }

  const registration = await getServiceWorkerRegistration();
  if (!registration || !registration.pushManager) {
    return { status: "unsupported" };
  }

  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return { status: "no-subscription" };

  const { endpoint } = subscriptionPayload(subscription);
  const existing = await getMyPushSubscriptionRecord(endpoint);

  if (existing?.disabled_at) {
    // The push service told the dispatcher this endpoint is gone (404/410).
    // Drop the stale browser subscription so a later explicit enable starts
    // cleanly instead of resurrecting an expired endpoint on every page load.
    try {
      await subscription.unsubscribe();
    } catch {
      // The dispatcher already disabled the server row; local cleanup is best effort.
    }
    return { status: "expired" };
  }

  if (!existing) {
    await savePushSubscription(subscription);
    return { status: "synced", subscription };
  }

  return { status: "active", subscription, recordId: existing.id };
}

export async function enablePushNotifications(userId) {
  if (!isPushSupported()) throw new Error("M2U_PUSH_UNSUPPORTED");
  if (!VAPID_PUBLIC_KEY) throw new Error("M2U_PUSH_NOT_CONFIGURED");

  // This function is only called from an explicit user click.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    const error = new Error(
      permission === "denied"
        ? "M2U_PUSH_PERMISSION_DENIED"
        : "M2U_PUSH_PERMISSION_DISMISSED"
    );
    error.permission = permission;
    throw error;
  }

  const registration = await getServiceWorkerRegistration();
  if (!registration || !registration.pushManager) {
    throw new Error("M2U_PUSH_UNSUPPORTED");
  }

  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const { endpoint } = subscriptionPayload(subscription);
    const existing = await getMyPushSubscriptionRecord(endpoint);
    if (existing?.disabled_at) {
      try {
        await subscription.unsubscribe();
      } catch {
        // Subscribing below replaces the stale browser endpoint when possible.
      }
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  await savePushSubscription(subscription);
  const preferences = await getPushPreferences(userId);
  const savedPreferences = await savePushPreferences({
    ...preferences,
    enabled: true,
  });

  return { subscription, preferences: savedPreferences };
}

export async function disablePushOnThisDevice() {
  if (!isPushSupported()) return false;

  const registration = await getServiceWorkerRegistration();
  const subscription = registration?.pushManager
    ? await registration.pushManager.getSubscription()
    : null;
  if (!subscription) return false;

  let endpoint = "";
  try {
    endpoint = subscriptionPayload(subscription).endpoint;
  } catch {
    endpoint = subscription.endpoint || "";
  }

  if (endpoint) {
    await removePushSubscriptionRecord(endpoint);
  }
  await subscription.unsubscribe();
  return true;
}
