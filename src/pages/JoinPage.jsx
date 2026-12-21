import { useCallback, useEffect, useMemo, useState } from "react";
import AuthLoader from "../components/AuthLoader";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Notice from "../components/Notice";
import Spinner from "../components/Spinner";
import { ArrowRight, Heart, Lock, Refresh, Users } from "../components/Icons";
import { useAuth } from "../lib/AuthContext";
import { useCouple } from "../lib/CoupleContext";
import {
  acceptInvitation,
  coupleErrorMessage,
  previewInvitation,
} from "../lib/couple";
import { joinPath, withNext } from "../lib/links";
import { logError } from "../lib/log";
import { navigate } from "../router";

function expiryLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function JoinPage({ onNotify }) {
  const { user, loading: authLoading, displayName } = useAuth();
  const {
    couple,
    loading: coupleLoading,
    refresh: refreshCouple,
  } = useCouple();

  const [token] = useState(() => {
    if (typeof window === "undefined") return "";
    return (new URLSearchParams(window.location.search).get("token") || "").trim();
  });

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");

  const loadPreview = useCallback(async () => {
    if (!token) {
      setPreview({ status: "invalid" });
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError("");

    try {
      const next = await previewInvitation(token);
      setPreview(next);
    } catch (error) {
      logError("join:preview", error);
      setLoadError(coupleErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const status = preview?.status || "invalid";
  const alreadyHere = Boolean(
    user && couple && preview?.coupleId && couple.id === preview.coupleId
  );
  const inAnotherSpace = Boolean(
    user && couple && preview?.coupleId && couple.id !== preview.coupleId
  );

  const nextPath = useMemo(
    () => (token ? joinPath(token) : "/"),
    [token]
  );

  const signInHref = useMemo(
    () => withNext("/signin", nextPath),
    [nextPath]
  );

  const registerHref = useMemo(
    () => withNext("/register", nextPath),
    [nextPath]
  );

  async function handleJoin() {
    if (joining || !token) return;

    setJoining(true);
    setJoinError("");

    try {
      await acceptInvitation(token);
      await refreshCouple({ quiet: true });
      onNotify?.("You're connected. Welcome to your little world.");
      // Onboarding sends complete profiles straight to /messages, and gives
      // brand-new accounts their profile step first.
      navigate("/onboarding", { replace: true });
    } catch (error) {
      logError("join:accept", error);
      setJoinError(coupleErrorMessage(error));
      setJoining(false);
      loadPreview();
    }
  }

  if (loading || authLoading || coupleLoading) {
    return <AuthLoader label="Checking your invitation…" />;
  }

  if (loadError) {
    return (
      <AuthShell
        eyebrow="One small pause"
        title={
          <>
            We couldn&apos;t check that{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              link.
            </span>
          </>
        }
        subtitle="Nothing is lost. Check your connection and try once more."
      >
        <div className="space-y-4">
          <Notice tone="error">{loadError}</Notice>
          <Button onClick={loadPreview} className="w-full">
            <Refresh className="size-4" />
            Try again
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (alreadyHere) {
    const spaceComplete = couple.memberCount >= 2;

    return (
      <AuthShell
        eyebrow="Already together"
        title={
          <>
            You&apos;re already{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              inside.
            </span>
          </>
        }
        subtitle={
          spaceComplete
            ? "This invitation has done its job. Your private space is complete."
            : "You are the person who created this invitation. Share it with your partner to finish your space."
        }
      >
        <div className="space-y-4">
          <Notice tone="success">
            You are part of {preview.spaceName || couple.name || "this couple space"}.
          </Notice>
          <Button
            onClick={() =>
              navigate(spaceComplete ? "/messages" : "/onboarding", {
                replace: true,
              })
            }
            className="w-full"
          >
            {spaceComplete ? "Open your messages" : "Go to your invitation"}
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (inAnotherSpace) {
    return (
      <AuthShell
        eyebrow="One space at a time"
        title={
          <>
            You already have a{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              space.
            </span>
          </>
        }
        subtitle="A person can only belong to one couple space. This link belongs to a different one."
      >
        <div className="space-y-4">
          <Notice tone="info">
            Your account is already connected to {couple.name || "another private space"}.
            Ask the person who sent this link to share it with the right account.
          </Notice>
          <Button onClick={() => navigate("/welcome", { replace: true })} className="w-full">
            Go to my dashboard
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (status !== "valid") {
    const expired = status === "expired" || status === "revoked";
    const used = status === "used";
    const inviter = preview?.inviterName;

    return (
      <AuthShell
        eyebrow="Invitation"
        title={
          expired ? (
            <>
              This link has{" "}
              <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
                expired.
              </span>
            </>
          ) : used ? (
            <>
              This link has been{" "}
              <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
                claimed.
              </span>
            </>
          ) : (
            <>
              This link doesn&apos;t{" "}
              <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
                exist.
              </span>
            </>
          )
        }
        subtitle={
          expired
            ? "Invitations only live for a little while, and they retire when replaced."
            : used
              ? "Each invitation can join exactly one person, exactly once."
              : "It may be incomplete, mistyped, or no longer part of this little world."
        }
      >
        <div className="space-y-4">
          <Notice tone="info">
            {expired
              ? `${inviter || "Your partner"} can make a fresh invitation from their onboarding screen.`
              : used
                ? "If you are the person who joined, sign in to open your private space."
                : "Ask your partner to send you a new invitation from their private space."}
          </Notice>

          {user ? (
            <Button onClick={() => navigate("/welcome", { replace: true })} className="w-full">
              Go to my dashboard
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <>
              <Button onClick={() => navigate(signInHref)} className="w-full">
                Sign in
                <ArrowRight className="size-4" />
              </Button>
              <Button
                variant="ghost"
                onClick={() => navigate("/")}
                className="w-full"
              >
                Back to the beginning
              </Button>
            </>
          )}
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow={preview.inviterName ? `From ${preview.inviterName}` : "For two"}
      title={
        <>
          You&apos;re invited{" "}
          <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
            in.
          </span>
        </>
      }
      subtitle={`A private space called ${preview.spaceName || "their little world"} is waiting for its second person.`}
      securityNote="Accepting adds you to this space permanently. Invitations are single-use and verified by the database."
    >
      <div className="space-y-4">
        <div className="rounded-[1.5rem] border border-white/80 bg-gradient-to-br from-blush-50/90 to-lilac-50/80 px-4 py-5 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-white/80 shadow-sm ring-1 ring-white">
            <Heart className="size-5 text-blush-500" />
          </span>
          <p className="mt-3 font-display text-[1.7rem] font-light leading-tight text-plum-900">
            {preview.spaceName || "Our little world"}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-plum-500">
            {preview.inviterName || "Someone who loves you"} opened one door for
            you.
          </p>

          {preview.expiresAt ? (
            <p className="mt-2 text-[10.5px] text-plum-400">
              Invitation expires {expiryLabel(preview.expiresAt)}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-plum-900/[0.05] bg-white/40 px-4 py-3.5">
          <div className="flex items-start gap-2.5">
            <Users className="mt-0.5 size-4 shrink-0 text-blush-500" />
            <p className="text-[11.5px] leading-relaxed text-plum-500">
              A couple space holds exactly two people. Once you join, the door
              closes behind you both — no third person can ever be added.
            </p>
          </div>
          <div className="mt-2.5 flex items-start gap-2.5">
            <Lock className="mt-0.5 size-4 shrink-0 text-lilac-500" />
            <p className="text-[11.5px] leading-relaxed text-plum-500">
              Access is checked by the database, not hidden in the browser.
            </p>
          </div>
        </div>

        {joinError ? <Notice tone="error">{joinError}</Notice> : null}

        {user ? (
          <>
            <p className="text-center text-[11.5px] text-plum-500">
              Signed in as{" "}
              <span className="font-medium text-plum-800">{displayName}</span>
            </p>

            <Button
              onClick={handleJoin}
              size="lg"
              disabled={joining}
              className="w-full"
            >
              {joining ? <Spinner /> : null}
              {joining
                ? "Joining your person…"
                : `Join ${preview.spaceName || "this space"}`}
              {joining ? null : <ArrowRight className="size-4" />}
            </Button>

            <p className="text-center text-[11px] leading-relaxed text-plum-400">
              Joining is final for this account. You can only belong to one
              couple space.
            </p>
          </>
        ) : (
          <>
            <Button
              onClick={() => navigate(registerHref)}
              size="lg"
              className="w-full"
            >
              Create an account to join
              <ArrowRight className="size-4" />
            </Button>

            <Button
              variant="ghost"
              onClick={() => navigate(signInHref)}
              className="w-full"
            >
              I already have an account
            </Button>

            <p className="text-center text-[11px] leading-relaxed text-plum-400">
              You&apos;ll come straight back here after signing in.
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
