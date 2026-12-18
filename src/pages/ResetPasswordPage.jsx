import { useEffect, useState } from "react";
import AuthLoader from "../components/AuthLoader";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Field from "../components/Field";
import Notice from "../components/Notice";
import PasswordStrength from "../components/PasswordStrength";
import Spinner from "../components/Spinner";
import { ArrowRight, Lock } from "../components/Icons";
import { navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { supabase } from "../lib/supabase";
import { authErrorMessage } from "../lib/authErrors";
import {
  validateConfirmPassword,
  validatePassword,
} from "../lib/validation";

function readLinkError() {
  if (typeof window === "undefined") return "";

  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  const description =
    hash.get("error_description") ||
    query.get("error_description") ||
    hash.get("error") ||
    query.get("error");

  return description ? description.replace(/\+/g, " ") : "";
}

export default function ResetPasswordPage({ onNotify }) {
  const { user, loading } = useAuth();
  const [linkError] = useState(readLinkError);
  const [values, setValues] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [graceOver, setGraceOver] = useState(false);

  // A recovery link signs the user in asynchronously. Wait briefly before
  // calling the link expired, so the session has time to arrive.
  useEffect(() => {
    if (loading || user || linkError) return;

    const timer = window.setTimeout(() => setGraceOver(true), 1500);
    return () => window.clearTimeout(timer);
  }, [loading, user, linkError]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = {
      password: validatePassword(values.password),
      confirm: validateConfirmPassword(values.confirm, values.password),
    };

    setErrors(nextErrors);
    setFormError("");

    if (Object.values(nextErrors).some(Boolean)) return;

    if (!user) {
      setFormError(
        "Your reset link has expired. Please request a new one from the sign-in page."
      );
      return;
    }

    setSubmitting(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setFormError(authErrorMessage(error));
        setSubmitting(false);
        return;
      }

      setSubmitting(false);
      setDone(true);
      onNotify?.("Your password has been updated.");
    } catch (error) {
      setFormError(authErrorMessage(error));
      setSubmitting(false);
    }
  }

  if (loading) {
    return <AuthLoader label="Checking your link…" />;
  }

  if (!user && !linkError && !graceOver) {
    return <AuthLoader label="Checking your link…" />;
  }

  if (linkError || !user) {
    return (
      <AuthShell
        eyebrow="Reset password"
        title={
          <>
            This link has{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              expired.
            </span>
          </>
        }
        subtitle="Password links only live for a little while. Request a fresh one and it will find you."
      >
        <div className="space-y-4">
          <Notice tone="info">
            {linkError ||
              "We couldn't find a valid reset session. The link may have been used already or timed out."}
          </Notice>
          <Button onClick={() => navigate("/signin")} className="w-full">
            Back to sign in
            <ArrowRight className="size-4" />
          </Button>
          <p className="text-center text-[12px] leading-relaxed text-plum-500">
            Choose “Forgot password?” there to receive another link.
          </p>
        </div>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell
        eyebrow="All changed"
        title={
          <>
            A new{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              secret.
            </span>
          </>
        }
        subtitle="Your password has been updated and you're still signed in."
      >
        <div className="space-y-4">
          <Notice tone="success">
            Use your new password the next time you come back.
          </Notice>
          <Button
            onClick={() => navigate("/welcome", { replace: true })}
            className="w-full"
          >
            Continue to your world
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="A fresh start"
      title={
        <>
          Choose a new{" "}
          <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
            password.
          </span>
        </>
      }
      subtitle="Something only you would know — and only you will keep."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {formError ? <Notice tone="error">{formError}</Notice> : null}

        <Field
          label="New password"
          name="new-password"
          type="password"
          showToggle
          icon={Lock}
          placeholder="A little secret"
          hint="8+ characters"
          autoComplete="new-password"
          value={values.password}
          onChange={(event) => {
            setValues((previous) => ({
              ...previous,
              password: event.target.value,
            }));
            setFormError("");
          }}
          error={errors.password}
          disabled={submitting}
        />

        <PasswordStrength password={values.password} />

        <Field
          label="Confirm new password"
          name="confirm-new-password"
          type="password"
          showToggle
          icon={Lock}
          placeholder="Type it once more"
          autoComplete="new-password"
          value={values.confirm}
          onChange={(event) => {
            setValues((previous) => ({
              ...previous,
              confirm: event.target.value,
            }));
            setFormError("");
          }}
          error={errors.confirm}
          disabled={submitting}
        />

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          className="w-full"
        >
          {submitting ? <Spinner /> : null}
          {submitting ? "Updating…" : "Update my password"}
          {submitting ? null : <ArrowRight className="size-4" />}
        </Button>
      </form>
    </AuthShell>
  );
}
