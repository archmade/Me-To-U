const DEFAULT_NEXT = "/onboarding";
const PENDING_NEXT_KEY = "metou:pending-next";
const PENDING_NEXT_TTL = 24 * 60 * 60 * 1000;

/**
 * Only ever navigate to a path inside this app. This prevents a crafted
 * ?next=https://evil.example link from turning sign-in into an open redirect.
 */
export function safeInternalPath(value, fallback = DEFAULT_NEXT) {
  if (typeof value !== "string") return fallback;

  let path = value.trim();
  if (!path) return fallback;

  try {
    path = decodeURIComponent(path);
  } catch {
    return fallback;
  }

  if (!path.startsWith("/")) return fallback;
  if (path.startsWith("//") || path.startsWith("/\\")) return fallback;

  return path;
}

export function readNextPath(fallback = DEFAULT_NEXT) {
  if (typeof window === "undefined") return fallback;
  const params = new URLSearchParams(window.location.search);
  return safeInternalPath(params.get("next"), fallback);
}

/**
 * Email confirmation links are kept on the plain /signin path so existing
 * Supabase redirect allow-list entries keep working. A short-lived local
 * reminder carries the invitation destination across that redirect.
 */
export function rememberNextPath(next) {
  if (typeof window === "undefined") return;
  if (!next || next === DEFAULT_NEXT) {
    clearPendingNextPath();
    return;
  }

  try {
    window.localStorage.setItem(
      PENDING_NEXT_KEY,
      JSON.stringify({ path: safeInternalPath(next), expiresAt: Date.now() + PENDING_NEXT_TTL })
    );
  } catch {
    // Ignore blocked storage.
  }
}

export function peekPendingNextPath() {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(PENDING_NEXT_KEY);
    if (!raw) return null;

    const stored = JSON.parse(raw);

    if (!stored?.path || !stored?.expiresAt) return null;
    if (stored.expiresAt <= Date.now()) return null;

    return safeInternalPath(stored.path, null);
  } catch {
    return null;
  }
}

export function clearPendingNextPath() {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(PENDING_NEXT_KEY);
  } catch {
    // Ignore blocked storage.
  }
}

export function readSignInNextPath(fallback = DEFAULT_NEXT) {
  const fromQuery = readNextPath(null);
  if (fromQuery) return fromQuery;

  return peekPendingNextPath() || fallback;
}

export function readInviteToken() {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  return (params.get("token") || "").trim();
}

export function joinPath(token) {
  return `/join?token=${encodeURIComponent(token)}`;
}

export function isInvitationPath(path) {
  if (typeof path !== "string") return false;
  return path === "/join" || path.startsWith("/join?") || path.startsWith("/join/");
}

export function inviteUrl(token) {
  if (typeof window === "undefined") return joinPath(token);
  return `${window.location.origin}${joinPath(token)}`;
}

export function withNext(path, next) {
  if (!next) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}next=${encodeURIComponent(next)}`;
}

export function signUpRedirectUrl(next) {
  rememberNextPath(next);
  return `${window.location.origin}/signin`;
}
