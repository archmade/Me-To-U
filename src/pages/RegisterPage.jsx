import { useEffect, useState } from "react";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Field from "../components/Field";
import Notice from "../components/Notice";
import PasswordStrength from "../components/PasswordStrength";
import Spinner from "../components/Spinner";
import { ArrowRight, Lock, Mail, User } from "../components/Icons";
import { Link, navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { supabase } from "../lib/supabase";
import { authErrorMessage } from "../lib/authErrors";
import { logError } from "../lib/log";
import {
  readNextPath,
  signUpRedirectUrl,
  withNext,
} from "../lib/links";
import {
  validateConfirmPassword,
  validateEmail,
  validatePassword,
  validateUsername,
} from "../lib/validation";

const EMPTY = { username: "", email: "", password: "", confirm: "" };

const validators = {
  username: (values) => validateUsername(values.username),
  email: (values) => validateEmail(values.email),
  password: (values) => validatePassword(values.password),
  confirm: (values) => validateConfirmPassword(values.confirm, values.password),
};

function validateAll(values) {
  return {
    username: validators.username(values),
    email: validators.email(values),
    password: validators.password(values),
    confirm: validators.confirm(values),
  };
}

export default function RegisterPage({ onNotify }) {
  const { user, loading } = useAuth();
  const [nextPath] = useState(() => readNextPath("/onboarding"));
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [step, setStep] = useState("form");
  const [sentEmail, setSentEmail] = useState("");
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!loading && user) navigate(nextPath, { replace: true });
  }, [loading, user, nextPath]);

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

      if (name === "password" && touched.confirm) {
        setErrors((previous) => ({
          ...previous,
          confirm: validateConfirmPassword(next.confirm, next.password),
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

      if (name === "password" && touched.confirm) {
        setErrors((previous) => ({
          ...previous,
          confirm: validateConfirmPassword(next.confirm, next.password),
        }));
      }
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validateAll(values);
    setTouched({ username: true, email: true, password: true, confirm: true });
    setErrors(nextErrors);
    setFormError("");

    if (Object.values(nextErrors).some(Boolean)) return;

    const username = values.username.trim();
    const email = values.email.trim();

    setSubmitting(true);

    try {
      // Friendly pre-check. The database's unique index is still the real
      // guarantee, so a missing RPC should not block registration.
      const { data: available, error: availabilityError } = await supabase.rpc(
        "is_username_available",
        { p_username: username }
      );

      if (availabilityError) {
        logError("register:username-availability", availabilityError);
      }

      if (!availabilityError && available === false) {
        setErrors((previous) => ({
          ...previous,
          username: "That username is already taken — try another one.",
        }));
        setSubmitting(false);
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password: values.password,
        options: {
          data: { username },
          emailRedirectTo: signUpRedirectUrl(nextPath),
        },
      });

      if (error) {
        logError("register:signup", error);
        setFormError(authErrorMessage(error));
        setSubmitting(false);
        return;
      }

      // Supabase returns an empty identities array when the email is already
      // registered, to avoid leaking which addresses have accounts.
      const alreadyRegistered =
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0;

      setSentEmail(email);
      setSubmitting(false);

      if (data.session) {
        navigate(nextPath, { replace: true });
        return;
      }

      setStep("check-email");

      if (alreadyRegistered) {
        onNotify?.(
          "If that address already has an account, use the link in your inbox or sign in."
        );
      }
    } catch (error) {
      setFormError(authErrorMessage(error));
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (!sentEmail || resending) return;

    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: sentEmail,
      options: { emailRedirectTo: signUpRedirectUrl(nextPath) },
    });
    setResending(false);

    onNotify?.(
      error
        ? authErrorMessage(error)
        : "Another confirmation link is on its way."
    );
  }

  if (step === "check-email") {
    return (
      <AuthShell
        eyebrow="One more step"
        title={
          <>
            Check your{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              inbox.
            </span>
          </>
        }
        subtitle="We keep the door closed until we know it's really you."
        width="max-w-md"
      >
        <div className="space-y-4">
          <Notice tone="success">
            If that email is new, a confirmation link is on its way to{" "}
            <span className="font-medium text-plum-800">{sentEmail}</span>.
            Open it, then sign in to step inside. If you already have an
            account, simply sign in below.
          </Notice>

          <p className="text-center text-[12px] leading-relaxed text-plum-500">
            Not there yet? Give it a minute, check your spam folder, or send
            another.
          </p>

          <div className="flex flex-col gap-2.5">
            <Button
              variant="ghost"
              onClick={handleResend}
              disabled={resending}
              className="w-full"
            >
              {resending ? <Spinner className="size-3.5" /> : null}
              {resending ? "Sending another…" : "Resend confirmation link"}
            </Button>
            <Button
              onClick={() => navigate(withNext("/signin", nextPath))}
              className="w-full"
            >
              Go to sign in
              <ArrowRight className="size-4" />
            </Button>
          </div>

          <p className="text-center text-[12.5px] text-plum-500">
            Wrong email?{" "}
            <button
              type="button"
              onClick={() => setStep("form")}
              className="font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
            >
              Use a different address
            </button>
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Begin your little world"
      title={
        <>
          Create your{" "}
          <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
            account.
          </span>
        </>
      }
      subtitle="Two names, one private place. It starts with a few small details."
      width="max-w-lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {formError ? <Notice tone="error">{formError}</Notice> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Username"
            name="username"
            type="text"
            icon={User}
            placeholder="starlight"
            hint="3–20 characters"
            autoComplete="username"
            value={values.username}
            onChange={handleChange("username")}
            onBlur={handleBlur("username")}
            error={errors.username}
            disabled={submitting}
          />

          <Field
            label="Email"
            name="email"
            type="email"
            inputMode="email"
            icon={Mail}
            placeholder="you@example.com"
            autoComplete="email"
            value={values.email}
            onChange={handleChange("email")}
            onBlur={handleBlur("email")}
            error={errors.email}
            disabled={submitting}
          />
        </div>

        <Field
          label="Password"
          name="password"
          type="password"
          showToggle
          icon={Lock}
          placeholder="A little secret"
          hint="8+ characters"
          autoComplete="new-password"
          value={values.password}
          onChange={handleChange("password")}
          onBlur={handleBlur("password")}
          error={errors.password}
          disabled={submitting}
        />

        <PasswordStrength password={values.password} />

        <Field
          label="Confirm password"
          name="confirm"
          type="password"
          showToggle
          icon={Lock}
          placeholder="Type it once more"
          autoComplete="new-password"
          value={values.confirm}
          onChange={handleChange("confirm")}
          onBlur={handleBlur("confirm")}
          error={errors.confirm}
          disabled={submitting}
        />

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          className="mt-1 w-full"
        >
          {submitting ? <Spinner /> : null}
          {submitting ? "Creating your account…" : "Create my account"}
          {submitting ? null : (
            <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          )}
        </Button>
      </form>

      <p className="mt-5 text-center text-[12.5px] text-plum-500">
        Already have an account?{" "}
        <Link
          to={withNext("/signin", nextPath)}
          className="font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
