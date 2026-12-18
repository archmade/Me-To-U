export function authErrorMessage(error) {
  if (!error) return "";

  const code = error.code || error.error_code || "";
  const message = (error.message || "").toLowerCase();
  const status = error.status;

  if (status === 429 || message.includes("rate limit") || message.includes("too many")) {
    return "Too many attempts just now. Please wait a minute and try again.";
  }

  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "That username or email and password don't match. Please try again.";
  }

  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Please confirm your email first — the link is waiting in your inbox.";
  }

  if (message.includes("already registered") || code === "user_already_exists") {
    return "An account with this email already exists. Try signing in instead.";
  }

  if (
    message.includes("database error saving new user") ||
    message.includes("duplicate key") ||
    message.includes("unique constraint")
  ) {
    return "That username is already taken — try another one.";
  }

  if (code === "weak_password" || message.includes("password should be")) {
    return "Please choose a stronger password with at least 8 characters.";
  }

  if (message.includes("signups not allowed") || message.includes("signup is disabled")) {
    return "New sign-ups are currently closed for this project.";
  }

  if (message.includes("invalid email")) {
    return "That email address doesn't look valid. Please check it.";
  }

  if (code === "same_password" || message.includes("different from the old password")) {
    return "Please choose a password you haven't used before.";
  }

  if (message.includes("expired") || (message.includes("invalid") && message.includes("token"))) {
    return "That link has expired or is no longer valid. Please request a new one.";
  }

  if (message.includes("failed to fetch") || message.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return error.message || "Something went wrong. Please try again.";
}
