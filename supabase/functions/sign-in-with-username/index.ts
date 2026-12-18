// Username sign-in Edge Function
//
// Supabase Auth can only sign in with an email or phone number. This function
// lets a person sign in with their username without ever sending an email
// address to the browser:
//
//   1. The server resolves the username with the service role.
//   2. The server asks Supabase Auth to verify the password.
//   3. Only the resulting session tokens are returned to the browser.
//
// Unknown usernames and wrong passwords always produce the same response code
// and message, so this endpoint cannot be used to enumerate accounts.
//
// Deploy with JWT verification disabled because a signed-out user has no JWT:
//   npx supabase functions deploy sign-in-with-username \
//     --no-verify-jwt --project-ref <your-project-ref>
//
// No secrets need to be added: Supabase provides SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY to Edge Functions.
// Optionally set APP_ORIGINS to a comma-separated allow list of your app
// origins. If it is unset, any origin may call the function.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CLIENT_API_KEY =
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
  Deno.env.get("SUPABASE_ANON_KEY") ??
  SERVICE_ROLE_KEY;

const ALLOWED_ORIGINS = (Deno.env.get("APP_ORIGINS") ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const MIN_RESPONSE_MS = Number(Deno.env.get("MIN_RESPONSE_MS") ?? "350");
const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

const attempts = new Map<string, { count: number; resetAt: number }>();

function corsHeaders(origin: string | null): Record<string, string> | null {
  const allowed =
    ALLOWED_ORIGINS.length === 0 ||
    (origin !== null && ALLOWED_ORIGINS.includes(origin));

  if (!allowed) return null;

  return {
    "Access-Control-Allow-Origin": origin ?? "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function serviceHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    ...extra,
  };
}

function pruneAttempts() {
  if (attempts.size < 5000) return;

  const now = Date.now();
  for (const [key, value] of attempts) {
    if (value.resetAt <= now) attempts.delete(key);
  }
}

function isRateLimited(key: string) {
  const entry = attempts.get(key);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    attempts.delete(key);
    return false;
  }

  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);

  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
    return;
  }

  entry.count += 1;
}

async function findProfileId(username: string) {
  // usernames may contain "_", which is a single-character wildcard in LIKE.
  // Escape LIKE metacharacters so a username can only match itself.
  const escaped = username.replace(/[\\%_]/g, (character) => `\\${character}`);

  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?select=id&username=ilike.${encodeURIComponent(escaped)}&limit=1`,
      { headers: serviceHeaders({ Accept: "application/json" }) }
    );
  } catch (error) {
    console.error(
      "sign-in-with-username: profile lookup network error",
      error instanceof Error ? error.name : "unknown"
    );
    return { id: null, setupError: false, networkError: true, status: 0 };
  }

  if (!response.ok) {
    return { id: null, setupError: true, networkError: false, status: response.status };
  }

  const rows = await response.json().catch(() => []);
  return {
    id: rows?.[0]?.id ?? null,
    setupError: false,
    networkError: false,
    status: response.status,
  };
}

async function findEmail(userId: string) {
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/auth/v1/admin/users/${userId}`,
      { headers: serviceHeaders({ Accept: "application/json" }) }
    );
  } catch (error) {
    console.error(
      "sign-in-with-username: admin lookup network error",
      error instanceof Error ? error.name : "unknown"
    );
    return { email: null, networkError: true };
  }

  if (!response.ok) return { email: null, networkError: false };

  const user = await response.json().catch(() => null);
  return {
    email: typeof user?.email === "string" ? user.email : null,
    networkError: false,
  };
}

async function passwordGrant(email: string, password: string) {
  try {
    return await fetch(
      `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          apikey: CLIENT_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      }
    );
  } catch (error) {
    console.error(
      "sign-in-with-username: auth request network error",
      error instanceof Error ? error.name : "unknown"
    );
    return null;
  }
}

Deno.serve(async (request) => {
  const startedAt = Date.now();
  const origin = request.headers.get("origin");
  const cors = corsHeaders(origin);

  if (!cors) {
    return new Response(JSON.stringify({ error: "forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  const respond = async (body: unknown, status = 200) => {
    const remaining = MIN_RESPONSE_MS - (Date.now() - startedAt);
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }

    return new Response(JSON.stringify(body), {
      status,
      headers: {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  };

  try {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (request.method !== "POST") {
      return respond({ error: "method_not_allowed" }, 405);
    }

    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      console.error("sign-in-with-username: missing Supabase environment");
      return respond({ error: "not_ready" }, 503);
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return respond({ error: "bad_request" }, 400);
    }

    const username =
      typeof (payload as { username?: unknown })?.username === "string"
        ? (payload as { username: string }).username.trim()
        : "";
    const password =
      typeof (payload as { password?: unknown })?.password === "string"
        ? (payload as { password: string }).password
        : "";

    if (
      !/^[A-Za-z0-9_]{3,20}$/.test(username) ||
      password.length < 1 ||
      password.length > 1024
    ) {
      return respond({ error: "bad_request" }, 400);
    }

    // The key is never logged or persisted outside this isolate's memory.
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const attemptKey = `${ip}|${username.toLowerCase()}`;

    pruneAttempts();
    if (isRateLimited(attemptKey)) {
      return respond({ error: "rate_limited" }, 429);
    }

    const lookup = await findProfileId(username);

    if (lookup.networkError) {
      return respond({ error: "server_error" }, 502);
    }

    if (lookup.setupError) {
      console.error(
        "sign-in-with-username: profile lookup failed",
        lookup.status
      );
      return respond({ error: "not_ready" }, 503);
    }

    if (!lookup.id) {
      recordFailure(attemptKey);
      return respond({ error: "invalid_credentials" }, 401);
    }

    const lookupEmail = await findEmail(lookup.id);
    if (lookupEmail.networkError) {
      return respond({ error: "server_error" }, 502);
    }

    if (!lookupEmail.email) {
      recordFailure(attemptKey);
      return respond({ error: "invalid_credentials" }, 401);
    }

    const email = lookupEmail.email;

    const tokenResponse = await passwordGrant(email, password);
    if (!tokenResponse) {
      return respond({ error: "server_error" }, 502);
    }

    const tokenBody = await tokenResponse.json().catch(() => null);

    if (tokenResponse.status === 429) {
      return respond({ error: "rate_limited" }, 429);
    }

    if (!tokenResponse.ok) {
      const authErrorText = [
        tokenBody?.error_code,
        tokenBody?.code,
        tokenBody?.error_description,
        tokenBody?.msg,
      ]
        .filter((value): value is string => typeof value === "string")
        .join(" ")
        .toLowerCase();

      if (
        authErrorText.includes("email_not_confirmed") ||
        authErrorText.includes("email not confirmed")
      ) {
        return respond({ error: "email_not_confirmed" }, 403);
      }

      if (tokenResponse.status >= 500) {
        console.error(
          "sign-in-with-username: auth service error",
          tokenResponse.status
        );
        return respond({ error: "server_error" }, 502);
      }

      recordFailure(attemptKey);
      return respond({ error: "invalid_credentials" }, 401);
    }

    if (!tokenBody?.access_token || !tokenBody?.refresh_token) {
      recordFailure(attemptKey);
      return respond({ error: "invalid_credentials" }, 401);
    }

    attempts.delete(attemptKey);

    // The email and the full user object stay on the server.
    return respond(
      {
        access_token: tokenBody.access_token,
        refresh_token: tokenBody.refresh_token,
        expires_in: tokenBody.expires_in,
        token_type: tokenBody.token_type,
      },
      200
    );
  } catch (error) {
    console.error(
      "sign-in-with-username: unhandled error",
      error instanceof Error ? error.name : "unknown"
    );
    return respond({ error: "server_error" }, 500);
  }
});
