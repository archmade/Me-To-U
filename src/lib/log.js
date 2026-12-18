const isDevelopment = Boolean(import.meta.env?.DEV);

const PRIVATE_KEY_PATTERN =
  /token|password|secret|email|authorization|apikey|api_key/i;

function clean(value) {
  if (value == null) return value;
  if (typeof value === "string") return value.slice(0, 400);
  if (typeof value === "number" || typeof value === "boolean") return value;
  return undefined;
}

/**
 * Development-only diagnostics. Never pass credentials, tokens, emails, or
 * whole session/user objects here. This intentionally logs only the shape of
 * a PostgREST/Supabase error, which is enough to identify missing tables,
 * columns, functions, or policies.
 */
export function logError(scope, error, context = {}) {
  if (!isDevelopment) return;

  try {
    const payload = {
      scope,
      name: error?.name,
      code: error?.code,
      status: error?.status,
      message: error?.message,
      details: error?.details,
      hint: error?.hint,
    };

    for (const [key, value] of Object.entries(context)) {
      if (PRIVATE_KEY_PATTERN.test(key)) continue;
      const safe = clean(value);
      if (safe !== undefined) payload[key] = safe;
    }

    console.error("[MeToU]", payload);
  } catch {
    // Logging must never break the app.
  }
}

export function logInfo(scope, message) {
  if (!isDevelopment) return;
  console.info(`[MeToU:${scope}]`, message);
}
