const STORAGE_PREFIX = "metou:invite:";

function isUsableToken(token) {
  return typeof token === "string" && /^[a-f0-9]{64}$/i.test(token);
}

/**
 * The invitation token is only returned once by the database. Keeping the
 * current one for this couple lets an inviter refresh or reopen the browser
 * and see the same QR code. It is a bearer secret, so it is cleared as soon
 * as the space is full or the token expires.
 */
export function readStoredInvite(coupleId) {
  if (!coupleId || typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${coupleId}`);
    if (!raw) return null;

    const stored = JSON.parse(raw);
    const expiresAt = new Date(stored.expiresAt);

    if (!isUsableToken(stored.token)) return null;
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) return null;

    return {
      id: stored.id ?? null,
      token: stored.token,
      expiresAt: expiresAt.toISOString(),
    };
  } catch {
    return null;
  }
}

export function storeInvite(coupleId, invite) {
  if (!coupleId || !invite?.token || typeof window === "undefined") return;

  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${coupleId}`,
      JSON.stringify({
        id: invite.id ?? null,
        token: invite.token,
        expiresAt: invite.expiresAt,
      })
    );
  } catch {
    // A blocked or full localStorage should never stop the invite flow.
  }
}

export function clearStoredInvite(coupleId) {
  if (!coupleId || typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${coupleId}`);
  } catch {
    // Ignore blocked storage.
  }
}
