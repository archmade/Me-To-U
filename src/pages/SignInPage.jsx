import { useEffect, useState } from "react";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Field from "../components/Field";
import Notice from "../components/Notice";
import Spinner from "../components/Spinner";
import { ArrowRight, Lock, Mail, User } from "../components/Icons";
import { Link, navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { useCouple } from "../lib/CoupleContext";
import { supabase } from "../lib/supabase";
import { authErrorMessage } from "../lib/authErrors";
import { postAuthDestination } from "../lib/couple";
import { logError } from "../lib/log";
import { signInWithUsername } from "../lib/usernameAuth";
import {
  clearPendingNextPath,
  isInvitationPath,
  readSignInNextPath,
  withNext,
} from "../lib/links";
import {
  validateEmail,
  validateIdentifier,
  validateSignInPassword,
} from "../lib/validation";

const EMPTY = { identifier: "", password: "" };

const validators = {
  identifier: (values) => validateIdentifier(values.identifier),
  password: (values) => validateSignInPassword(values.password),
};

function readAuthLinkNotice() {
  if (typeof window === "undefined") return "";

  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const description =
    query.get("error_description") || hash.get("error_description");

  return description ? description.replace(/\+/g, " ") : "";
}

export default function SignInPage({ onNotify }) {
  const { user, loading } = useAuth();
  const {
    couple,
    loading: coupleLoading,
    error: coupleError,
  } = useCouple();
  const [nextPath] = useState(() => readSignInNextPath("/onboarding"));
  const [linkNotice] = useState(readAuthLinkNotice);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  const [recoverySent, setRecoverySent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  useEffect(() => {
    if (loading || !user) return;

    // Invitation links must survive sign-in so the person can accept (or see
    // why they cannot) before any dashboard redirect happens.
    if (isInvitationPath(nextPath)) {
      clearPendingNextPath();
      navigate(nextPath, { replace: true });
      return;
    }

    // Wait for membership to belong to this user before choosing a landing
    // route. Redirecting while it loads is what causes sign-in loops.
    if (coupleLoading) return;

    clearPendingNextPath();

    // On a membership error, let the destination page show its own retry UI
    // instead of guessing a space state.
    navigate(coupleError ? nextPath : postAuthDestination(couple), {
      replace: true,
    });
  }, [loading, user, nextPath, couple, coupleLoading, coupleError]);

  function handleChange(name) {
    return (event) => {
      const next = { ...values, [name]: event.target.value };
      setValues(next);
      setFormError("");

      if (touched[name]) {
        setErrors((previous) => ({
          ...previous,
          [name]: validators[name](next),
        }));
      }
    };
  }

  function handleBlur(name) {
    return (event) => {
      const next = { ...values, [name]: event.target.value };

      setTouched((previous) => ({ ...previous, [name]: true }));
      setErrors((previous) => ({
        ...previous,
        [name]: validators[name](next),
      }));
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = {
      identifier: validators.identifier(values),
      password: validators.password(values),
    };

    setTouched({ identifier: true, password: true });
    setErrors(nextErrors);
    setFormError("");

    if (Object.values(nextErrors).some(Boolean)) return;

    const identifier = values.identifier.trim();

    setSubmitting(true);

    try {
      if (identifier.includes("@")) {
        const { error } = await supabase.auth.signInWithPassword({
          email: identifier,
          password: values.password,
        });

        if (error) {
          logError("signin:password", error);
          setFormError(authErrorMessage(error));
          setSubmitting(false);
          return;
        }
      } else {
        const { error } = await signInWithUsername(
          identifier,
          values.password
        );

        if (error) {
          if (error.kind === "credentials") {
            setFormError(
              "That username or password doesn't match. Please try again."
            );
          } else if (error.kind === "rate_limited") {
            setFormError(
              "Too many attempts just now. Please wait a few minutes and try again."
            );
          } else if (error.kind === "email_not_confirmed") {
            setFormError(
              "Please confirm your email first — the link is waiting in your inbox."
            );
          } else if (error.kind === "unavailable") {
            setFormError(
              "Username sign-in isn't available right now. Please sign in with your email address instead."
            );
          } else if (error.kind === "network") {
            setFormError(
              "We couldn't reach the server. Check your connection and try again."
            );
          } else {
            setFormError(
              "We couldn't open your session. Please try again in a moment."
            );
          }

          setSubmitting(false);
          return;
        }
      }

      onNotify?.("Welcome home.");
      setSubmitting(false);
      // Navigation happens through the auth state change effect above.
    } catch (error) {
      logError("signin:unexpected", error);
      setFormError(authErrorMessage(error));
      setSubmitting(false);
    }
  }

  function openRecovery() {
    setRecoveryOpen(true);
    setRecoveryError("");
    setRecoverySent(false);

    if (values.identifier.includes("@")) {
      setRecoveryEmail(values.identifier.trim());
    }
  }

  async function handleSendReset() {
    if (sendingReset) return;

    const emailError = validateEmail(recoveryEmail);
    if (emailError) {
      setRecoveryError(emailError);
      return;
    }

    setSendingReset(true);
    setRecoveryError("");

    const { error } = await supabase.auth.resetPasswordForEmail(
      recoveryEmail.trim(),
      { redirectTo: `${window.location.origin}/reset-password` }
    );

    setSendingReset(false);

    if (error) {
      setRecoveryError(authErrorMessage(error));
      return;
    }

    setRecoverySent(true);
    onNotify?.("If that email has an account, a reset link is on its way.");
  }

  return (
    <AuthShell
      eyebrow="For two, always"
      title={
        <>
          Welcome{" "}
          <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
            home.
          </span>
        </>
      }
      subtitle="Sign in to your shared little world — the quiet corner that belongs to you both."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {linkNotice ? <Notice tone="error">{linkNotice}</Notice> : null}
        {formError ? <Notice tone="error">{formError}</Notice> : null}

        <Field
          label="Username or email"
          name="identifier"
          type="text"
          icon={User}
          placeholder="username or you@example.com"
          autoComplete="username"
          value={values.identifier}
          onChange={handleChange("identifier")}
          onBlur={handleBlur("identifier")}
          error={errors.identifier}
          disabled={submitting}
        />

        <Field
          label="Password"
          name="password"
          type="password"
          showToggle
          icon={Lock}
          placeholder="Your secret words"
          autoComplete="current-password"
          value={values.password}
          onChange={handleChange("password")}
          onBlur={handleBlur("password")}
          error={errors.password}
          disabled={submitting}
          labelAction={
            <button
              type="button"
              onClick={openRecovery}
              className="text-[11.5px] font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              Forgot password?
            </button>
          }
        />

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          className="w-full"
        >
          {submitting ? <Spinner /> : null}
          {submitting ? "Opening the door…" : "Sign in"}
          {submitting ? null : (
            <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          )}
        </Button>
      </form>

      {recoveryOpen ? (
        <div className="mt-4 rounded-2xl border border-white/80 bg-white/45 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-plum-500">
                Reset password
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-plum-500">
                We&apos;ll email you a link to choose a new one.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRecoveryOpen(false)}
              className="rounded-full px-2 py-1 text-[11px] text-plum-400 transition-colors hover:text-plum-700"
            >
              Close
            </button>
          </div>

          {recoverySent ? (
            <Notice tone="success" className="mt-3">
              If an account exists for{" "}
              <span className="font-medium text-plum-800">
                {recoveryEmail.trim()}
              </span>
              , the reset link is on its way. Check spam if it hides.
            </Notice>
          ) : (
            <div className="mt-3 space-y-3">
              <Field
                label="Email"
                name="recovery-email"
                type="email"
                inputMode="email"
                icon={Mail}
                placeholder="you@example.com"
                autoComplete="email"
                value={recoveryEmail}
                onChange={(event) => {
                  setRecoveryEmail(event.target.value);
                  setRecoveryError("");
                }}
                error={recoveryError}
                disabled={sendingReset}
              />
              <Button
                type="button"
                variant="ghost"
                onClick={handleSendReset}
                disabled={sendingReset}
                className="w-full"
              >
                {sendingReset ? <Spinner className="size-3.5" /> : null}
                {sendingReset ? "Sending…" : "Send reset link"}
              </Button>
            </div>
          )}
        </div>
      ) : null}

      <p className="mt-5 text-center text-[12.5px] text-plum-500">
        New here?{" "}
        <Link
          to={withNext("/register", nextPath)}
          className="font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
        >
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
