import { supabase } from "./supabase";
import { logError } from "./log";

/**
 * Sign in with a username through the `sign-in-with-username` Edge Function.
 * The browser never receives or queries an email address during this flow.
 */
export async function signInWithUsername(username, password) {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL;
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  let response;

  try {
    response = await fetch(`${baseUrl}/functions/v1/sign-in-with-username`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: publishableKey,
        Authorization: `Bearer ${publishableKey}`,
      },
      body: JSON.stringify({ username, password }),
    });
  } catch (error) {
    logError("username-signin:network", error);
    return { error: { kind: "network" } };
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const code = body?.error;

    if (code === "invalid_credentials") {
      return { error: { kind: "credentials" } };
    }

    if (code === "rate_limited") {
      return { error: { kind: "rate_limited" } };
    }

    if (code === "email_not_confirmed") {
      return { error: { kind: "email_not_confirmed" } };
    }

    if (
      response.status === 404 ||
      response.status === 401 ||
      response.status === 403 ||
      code === "not_ready"
    ) {
      // A bare 401/403 usually means the function has not been deployed or
      // JWT verification was left enabled.
      logError("username-signin:unavailable", null, {
        status: response.status,
        code,
      });
      return { error: { kind: "unavailable" } };
    }

    logError("username-signin:http", null, {
      status: response.status,
      code,
    });
    return { error: { kind: "server" } };
  }

  if (!body?.access_token || !body?.refresh_token) {
    logError("username-signin:shape", null, { status: response.status });
    return { error: { kind: "server" } };
  }

  const { error } = await supabase.auth.setSession({
    access_token: body.access_token,
    refresh_token: body.refresh_token,
  });

  if (error) {
    logError("username-signin:session", error);
    return { error: { kind: "session" } };
  }

  return { error: null };
}
