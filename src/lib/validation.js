const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;

export function validateUsername(value) {
  const username = value.trim();

  if (!username) return "Please choose a username.";
  if (username.length < 3) return "Usernames need at least 3 characters.";
  if (username.length > 20) return "Keep your username to 20 characters or fewer.";
  if (!USERNAME_PATTERN.test(username))
    return "Letters, numbers, and underscores only — no spaces.";

  return "";
}

export function validateEmail(value) {
  const email = value.trim();

  if (!email) return "Please enter your email address.";
  if (!EMAIL_PATTERN.test(email)) return "That email doesn't look quite right.";

  return "";
}

export function validatePassword(value) {
  if (!value) return "Please choose a password.";
  if (value.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(value)) return "Include at least one letter.";
  if (!/\d/.test(value)) return "Include at least one number.";

  return "";
}

export function validateConfirmPassword(value, password) {
  if (!value) return "Please confirm your password.";
  if (value !== password) return "These passwords don't match yet.";

  return "";
}

export function validateIdentifier(value) {
  const identifier = value.trim();

  if (!identifier) return "Please enter your username or email.";

  if (identifier.includes("@")) return validateEmail(identifier);

  if (identifier.length < 3) return "That username looks too short.";
  if (!USERNAME_PATTERN.test(identifier))
    return "Usernames use letters, numbers, and underscores.";

  return "";
}

export function validateSignInPassword(value) {
  if (!value) return "Please enter your password.";
  return "";
}

export function passwordStrength(password = "") {
  if (!password) {
    return { score: 0, label: "", hint: "" };
  }

  if (password.length < 8) {
    return {
      score: 0,
      label: "Too short",
      hint: "At least 8 characters, please.",
    };
  }

  let variety = 0;
  if (password.length >= 12) variety += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) variety += 1;
  if (/\d/.test(password)) variety += 1;
  if (/[^A-Za-z0-9]/.test(password)) variety += 1;

  if (variety <= 1) {
    return {
      score: 1,
      label: "Weak",
      hint: "Mix in capitals or symbols to strengthen it.",
    };
  }
  if (variety === 2) {
    return {
      score: 2,
      label: "Fair",
      hint: "A capital letter or a symbol would help.",
    };
  }
  if (variety === 3) {
    return {
      score: 3,
      label: "Good",
      hint: "Almost there — one more touch.",
    };
  }

  return { score: 4, label: "Strong", hint: "Beautifully strong." };
}
