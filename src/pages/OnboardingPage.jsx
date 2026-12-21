import { useCallback, useEffect, useRef, useState } from "react";
import AuthLoader from "../components/AuthLoader";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Notice from "../components/Notice";
import OnboardingProgress from "../components/OnboardingProgress";
import { useAuth } from "../lib/AuthContext";
import { useCouple } from "../lib/CoupleContext";
import { coupleErrorMessage, createCoupleSpace } from "../lib/couple";
import { withNext } from "../lib/links";
import { logError } from "../lib/log";
import { navigate } from "../router";
import WelcomeStep from "./onboarding/WelcomeStep";
import ProfileStep from "./onboarding/ProfileStep";
import SpaceStep from "./onboarding/SpaceStep";
import InviteStep from "./onboarding/InviteStep";
import ConnectedStep from "./onboarding/ConnectedStep";

const COPY = {
  welcome: {
    eyebrow: "Begin your little world",
    title: (
      <>
        Hello,{" "}
        <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
          you two.
        </span>
      </>
    ),
    subtitle:
      "A few small steps, then a private place that belongs to just the two of you.",
    width: "max-w-md",
  },
  profile: {
    eyebrow: "A little about you",
    title: (
      <>
        Make it feel like{" "}
        <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
          you.
        </span>
      </>
    ),
    subtitle:
      "Choose the name your person will see, and a photo if you feel like it.",
    width: "max-w-lg",
  },
  space: {
    eyebrow: "One space, for two",
    title: (
      <>
        Build your{" "}
        <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
          private space.
        </span>
      </>
    ),
    subtitle:
      "A quiet room online with one door, one key for you, and one for your partner.",
    width: "max-w-lg",
  },
  invite: {
    eyebrow: "Open the door",
    title: (
      <>
        Invite your{" "}
        <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
          person.
        </span>
      </>
    ),
    subtitle:
      "One secure link and QR code. They can scan it, sign in or join fresh, and meet you inside.",
    width: "max-w-xl",
  },
  connected: {
    eyebrow: "You're inside",
    title: (
      <>
        It&apos;s just the{" "}
        <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
          two of you.
        </span>
      </>
    ),
    subtitle:
      "Your private space is connected and sealed. The invitation has been retired.",
    width: "max-w-lg",
  },
};

const SECURITY_NOTES = {
  welcome:
    "Your password is sent securely to Supabase Auth and never stored by Me to U.",
  profile: "Only you and your partner can see your profile details.",
  space: "Couple spaces and membership are protected by Row Level Security.",
  invite:
    "Invite tokens are stored only as hashes. They expire and work exactly once.",
  connected:
    "Exactly two members are allowed per space — enforced by the database itself.",
};

export default function OnboardingPage({ onNotify }) {
  const {
    user,
    profile,
    profileError,
    profileLoading,
    loading,
    displayName,
    refreshProfile,
  } = useAuth();
  const {
    couple,
    loading: coupleLoading,
    error: coupleError,
    refresh,
  } = useCouple();

  const [phase, setPhase] = useState(null);
  const [creatingSpace, setCreatingSpace] = useState(false);
  const [spaceError, setSpaceError] = useState("");
  const initialized = useRef(false);
  const celebrate =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("celebrate") === "1";

  useEffect(() => {
    if (!loading && !user) {
      navigate(withNext("/signin", "/onboarding"), { replace: true });
    }
  }, [loading, user]);

  useEffect(() => {
    if (loading || profileLoading || coupleLoading) return;
    if (!user || initialized.current) return;

    // A failed profile or couple query means we do not know whether this person
    // already has a profile or a space. Never advance onboarding in that case:
    // doing so is what makes existing users look like brand-new accounts.
    if (profileError || coupleError) return;

    const hasProfile = Boolean(
      profile?.username && profile?.display_name?.trim()
    );

    let nextPhase = "welcome";

    if (!hasProfile) {
      nextPhase = couple ? "profile" : "welcome";
    } else if (couple && couple.memberCount >= 2) {
      if (!celebrate) {
        initialized.current = true;
        navigate("/messages", { replace: true });
        return;
      }

      nextPhase = "connected";
    } else if (couple) {
      nextPhase = "invite";
    } else {
      nextPhase = "space";
    }

    setPhase(nextPhase);
    initialized.current = true;
  }, [
    loading,
    profileLoading,
    coupleLoading,
    user,
    couple,
    profile,
    celebrate,
    profileError,
    coupleError,
  ]);

  const handleCreateSpace = useCallback(
    async (name) => {
      if (creatingSpace) return;

      setCreatingSpace(true);
      setSpaceError("");

      try {
        await createCoupleSpace(name);
        const next = await refresh({ quiet: true });

        if (!next) {
          setSpaceError(
            "Your space was created, but we couldn't open it just now. Please try again."
          );
          return;
        }

        if (next.memberCount >= 2) {
          navigate("/messages", { replace: true });
          return;
        }

        setPhase("invite");
      } catch (error) {
        logError("onboarding:create-space", error);
        setSpaceError(coupleErrorMessage(error));
      } finally {
        setCreatingSpace(false);
      }
    },
    [creatingSpace, refresh]
  );

  const handleProfileSaved = useCallback(async () => {
    await refreshProfile();
    const refreshed = await refresh({ quiet: true });
    const next = refreshed ?? couple;

    if (next?.memberCount >= 2) navigate("/messages", { replace: true });
    else if (next) setPhase("invite");
    else setPhase("space");
  }, [couple, refresh, refreshProfile]);

  const handleConnected = useCallback(() => {
    navigate("/messages", { replace: true });
  }, []);

  const handleDashboard = useCallback(() => {
    navigate("/messages", { replace: true });
  }, []);

  const handleRetryLoad = useCallback(() => {
    refreshProfile();
    refresh();
  }, [refresh, refreshProfile]);

  if (loading || profileLoading || coupleLoading || !user) {
    return <AuthLoader label="Opening your little world…" />;
  }

  if (!phase) {
    if (profileError || coupleError) {
      return (
        <AuthShell
          eyebrow="One small pause"
          title={
            <>
              We couldn&apos;t open your{" "}
              <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
                space.
              </span>
            </>
          }
          subtitle="Nothing is lost. Check your connection and try again."
        >
          <div className="space-y-4">
            {profileError ? <Notice tone="error">{profileError}</Notice> : null}
            {coupleError ? <Notice tone="error">{coupleError}</Notice> : null}
            <Button onClick={handleRetryLoad} className="w-full">
              Try again
            </Button>
          </div>
        </AuthShell>
      );
    }

    return <AuthLoader label="Finding where you left off…" />;
  }

  const copy = COPY[phase];
  const progressStep = phase === "connected" ? "connected" : phase;

  return (
    <AuthShell
      eyebrow={copy.eyebrow}
      title={copy.title}
      subtitle={copy.subtitle}
      width={copy.width}
      securityNote={SECURITY_NOTES[phase]}
    >
      <OnboardingProgress step={progressStep} />

      {coupleError && phase !== "welcome" ? (
        <Notice tone="error" className="mb-4">
          {coupleError}
        </Notice>
      ) : null}

      {phase === "welcome" ? (
        <WelcomeStep name={displayName} onBegin={() => setPhase("profile")} />
      ) : null}

      {phase === "profile" ? (
        <ProfileStep
          profile={profile}
          onSaved={handleProfileSaved}
          onBack={() => setPhase("welcome")}
          onNotify={onNotify}
        />
      ) : null}

      {phase === "space" ? (
        <SpaceStep
          onCreate={handleCreateSpace}
          onBack={() => setPhase("profile")}
          creating={creatingSpace}
          error={spaceError}
        />
      ) : null}

      {phase === "invite" ? (
        <InviteStep
          couple={couple}
          inviterName={displayName}
          onRefresh={refresh}
          onConnected={handleConnected}
          onNotify={onNotify}
        />
      ) : null}

      {phase === "connected" ? (
        <ConnectedStep
          couple={couple}
          user={user}
          onContinue={handleDashboard}
        />
      ) : null}
    </AuthShell>
  );
}
