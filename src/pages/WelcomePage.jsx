import { useEffect, useId, useRef, useState } from "react";
import AuthLoader from "../components/AuthLoader";
import AuthShell from "../components/AuthShell";
import Avatar from "../components/Avatar";
import Button from "../components/Button";
import InstallMeToU from "../components/InstallMeToU";
import PushSettings from "../components/PushSettings";
import Field from "../components/Field";
import Notice from "../components/Notice";
import Spinner from "../components/Spinner";
import {
  ArrowRight,
  Camera,
  Gift,
  Heart,
  Lock,
  Message,
  Sparkle,
  User,
  Users,
} from "../components/Icons";
import { Link, navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { useCouple } from "../lib/CoupleContext";
import { supabase } from "../lib/supabase";
import { authErrorMessage } from "../lib/authErrors";
import { logError } from "../lib/log";
import { validateUsername } from "../lib/validation";
import {
  removeAvatar,
  uploadAvatar,
  validateAvatarFile,
} from "../lib/avatars";
import { withNext } from "../lib/links";

function joinedLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export default function WelcomePage({ onNotify }) {
  const {
    user,
    profile,
    profileError,
    profileLoading,
    displayName,
    loading,
    signOut,
    updateProfile,
    refreshProfile,
  } = useAuth();
  const {
    couple,
    loading: coupleLoading,
    error: coupleError,
    refresh: refreshCouple,
  } = useCouple();

  const fileId = useId();
  const fileInputRef = useRef(null);

  const [editing, setEditing] = useState(false);
  const [draftDisplayName, setDraftDisplayName] = useState("");
  const [draftUsername, setDraftUsername] = useState("");
  const [draftAvatar, setDraftAvatar] = useState("");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      navigate(withNext("/signin", "/welcome"), { replace: true });
    }
  }, [loading, user]);

  // A space with one member is still a real space. The owner may open it
  // before their partner accepts the invitation; only people without a
  // space at all are sent back to onboarding.
  const hasCouple = Boolean(couple);
  const partnerConnected = Boolean(couple && couple.memberCount >= 2);

  useEffect(() => {
    if (loading || profileLoading || coupleLoading) return;
    if (!user) return;
    if (profileError || coupleError) return;

    if (!hasCouple) {
      navigate("/onboarding", { replace: true });
    }
  }, [
    loading,
    profileLoading,
    coupleLoading,
    user,
    hasCouple,
    profileError,
    coupleError,
  ]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview("");
      return;
    }

    const nextUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(nextUrl);

    return () => URL.revokeObjectURL(nextUrl);
  }, [avatarFile]);

  function handleRetryLoad() {
    refreshProfile();
    refreshCouple();
  }

  if (loading || profileLoading || coupleLoading || !user) {
    return <AuthLoader label="Opening your private space…" />;
  }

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
          <Button
            variant="ghost"
            onClick={handleSignOut}
            disabled={signingOut}
            className="w-full"
          >
            {signingOut ? <Spinner className="size-3.5" /> : null}
            {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (!couple) {
    return <AuthLoader label="Opening your private space…" />;
  }

  const me = couple.members.find((member) => member.user_id === user.id);
  const partner = couple.members.find((member) => member.user_id !== user.id);

  const myName = me?.display_name || me?.username || displayName;
  const partnerName =
    partner?.display_name || partner?.username || "Your person";
  const partnerUsername = partner?.username
    ? `@${partner.username}`
    : "Still finding their way in";

  function startEditing() {
    setDraftDisplayName(profile?.display_name || "");
    setDraftUsername(profile?.username || "");
    setDraftAvatar(profile?.avatar_url || "");
    setAvatarFile(null);
    setErrors({});
    setSaveError("");
    setSaved(false);
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setAvatarFile(null);
    setErrors({});
    setSaveError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleAvatarChange(event) {
    const file = event.target.files?.[0] || null;
    if (!file) return;

    const fileError = validateAvatarFile(file);
    if (fileError) {
      setErrors((previous) => ({ ...previous, avatar: fileError }));
      event.target.value = "";
      return;
    }

    setAvatarFile(file);
    setErrors((previous) => ({ ...previous, avatar: "" }));
    setSaveError("");
  }

  function removePicture() {
    setAvatarFile(null);
    setDraftAvatar("");
    setErrors((previous) => ({ ...previous, avatar: "" }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    if (saving) return;

    const nextErrors = {};
    const cleanDisplayName = draftDisplayName.trim();
    const cleanUsername = draftUsername.trim();

    if (!cleanDisplayName) {
      nextErrors.displayName = "Please add a display name.";
    } else if (cleanDisplayName.length > 40) {
      nextErrors.displayName = "Keep your display name to 40 characters or fewer.";
    }

    const usernameError = validateUsername(cleanUsername);
    if (usernameError) nextErrors.username = usernameError;

    setErrors(nextErrors);
    setSaveError("");

    if (Object.values(nextErrors).some(Boolean)) return;

    setSaving(true);

    try {
      if (cleanUsername.toLowerCase() !== (profile?.username || "").toLowerCase()) {
        const { data: available, error: availabilityError } = await supabase.rpc(
          "is_username_available",
          { p_username: cleanUsername, p_exclude_id: user.id }
        );

        if (availabilityError) {
          logError("dashboard:username-availability", availabilityError);
          setSaveError(
            "We couldn't check that username right now. Please try again."
          );
          setSaving(false);
          return;
        }

        if (available === false) {
          setErrors((previous) => ({
            ...previous,
            username: "That username is already taken — try another one.",
          }));
          setSaving(false);
          return;
        }
      }

      let nextAvatar = draftAvatar;

      if (avatarFile) {
        try {
          nextAvatar = await uploadAvatar(user.id, avatarFile);
        } catch {
          setSaveError("We couldn't upload that photo. Try a smaller image.");
          setSaving(false);
          return;
        }
      }

      const previousAvatar = profile?.avatar_url || "";
      const { error } = await updateProfile({
        display_name: cleanDisplayName,
        username: cleanUsername,
        avatar_url: nextAvatar || null,
      });

      if (error) {
        logError("dashboard:profile-save", error);
        if (nextAvatar && nextAvatar !== previousAvatar) {
          removeAvatar(nextAvatar);
        }
        setSaveError(authErrorMessage(error));
        setSaving(false);
        return;
      }

      if (previousAvatar && previousAvatar !== nextAvatar) {
        removeAvatar(previousAvatar);
      }

      await refreshProfile();
      await refreshCouple({ quiet: true });

      setSaving(false);
      setEditing(false);
      setAvatarFile(null);
      setSaved(true);
      onNotify?.("Your profile has been updated.");
    } catch (error) {
      setSaveError(authErrorMessage(error));
      setSaving(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);
    const { error } = await signOut();
    setSigningOut(false);

    if (error) {
      onNotify?.("We couldn't sign you out. Please try again.");
      return;
    }

    onNotify?.("You've been signed out. Until next time.");
    navigate("/");
  }

  return (
    <AuthShell
      eyebrow="Your private space"
      title={
        <>
          Welcome home,{" "}
          <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
            {myName}.
          </span>
        </>
      }
      subtitle={
        partnerConnected
          ? "A quiet corner that belongs to two people. A door closed behind you both."
          : "A quiet corner made for two. Settle in — your person can join whenever they're ready."
      }
      width="max-w-2xl"
      securityNote="Exactly two members can exist in this space, enforced by the database and its Row Level Security policies."
    >
      <div className="space-y-4">
        {saved ? (
          <Notice tone="success">Your profile is up to date.</Notice>
        ) : null}

        {profileError ? <Notice tone="error">{profileError}</Notice> : null}
        {saveError ? <Notice tone="error">{saveError}</Notice> : null}

        <div className="overflow-hidden rounded-[1.5rem] border border-white/80 bg-gradient-to-br from-blush-50/90 via-white/60 to-lilac-50/80 px-5 py-5 shadow-[0_22px_50px_-42px_rgba(61,32,71,0.7)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                Our space
              </p>
              <p className="mt-1 break-words font-display text-[1.85rem] font-light leading-tight text-plum-900">
                {couple.name || "Our little world"}
              </p>
              <p className="mt-1 text-[11.5px] text-plum-500">
                {partnerConnected ? "Together since" : "Your space began"}{" "}
                {joinedLabel(couple.createdAt) || "today"} · {couple.memberCount} of 2
                seats filled
                {partnerConnected ? "" : " · waiting for your person"}
              </p>
            </div>

            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/75 shadow-sm ring-1 ring-white">
              <Lock className="size-4 text-blush-500" />
            </span>
          </div>

          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {[me, partner].map((member, index) => {
              const name =
                member?.display_name ||
                member?.username ||
                (index === 0 ? myName : "Your person");
              const isMe = member?.user_id === user.id;

              return (
                <div
                  key={member?.user_id || index}
                  className="flex items-center gap-3 rounded-2xl border border-white/80 bg-white/55 px-3 py-3"
                >
                  <Avatar
                    src={member?.avatar_url}
                    name={name}
                    className="size-12 rounded-[1rem]"
                    textClassName="text-[13px]"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-plum-800">
                      {name}
                    </p>
                    <p className="truncate text-[10.5px] text-plum-400">
                      {isMe ? "You" : partnerUsername}
                    </p>
                  </div>
                  <Heart
                    className={`ml-auto size-3.5 shrink-0 ${
                      isMe ? "text-blush-300" : "text-lilac-400"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <InstallMeToU />

        <PushSettings />

        <div className="rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/80 via-white/55 to-lilac-50/75 px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/75 shadow-sm ring-1 ring-white">
              <Message className="size-4 text-blush-500" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                Messages
              </p>
              <p className="mt-0.5 text-[13px] font-medium text-plum-800">
                {partnerConnected
                  ? "Words only you two can read"
                  : "Your private messages"}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-plum-500">
                {partnerConnected
                  ? `A quiet thread between you and ${partnerName}.`
                  : "They open as soon as your person joins your space."}
              </p>
            </div>
            <Link
              to="/messages"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] px-4 text-[12.5px] font-medium tracking-[0.01em] text-white shadow-[0_16px_34px_-16px_rgba(146,74,138,0.75)] transition-all duration-300 hover:-translate-y-0.5 hover:brightness-[1.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              {partnerConnected ? "Open" : "View"}
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/80 via-white/55 to-lilac-50/75 px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/75 shadow-sm ring-1 ring-white">
              <Gift className="size-4 text-blush-500" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                Gifts &amp; love letters
              </p>
              <p className="mt-0.5 text-[13px] font-medium text-plum-800">
                Little surprises and words kept forever
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-plum-500">
                Send a virtual gift or write a letter — only the two of you can open them.
              </p>
            </div>
            <Link
              to="/gifts"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] px-4 text-[12.5px] font-medium tracking-[0.01em] text-white shadow-[0_16px_34px_-16px_rgba(146,74,138,0.75)] transition-all duration-300 hover:-translate-y-0.5 hover:brightness-[1.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              Open
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-white/80 bg-white/45 px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                Your profile
              </p>
              <p className="mt-1 break-words font-display text-2xl leading-tight text-plum-900">
                {myName}
              </p>
              <p className="mt-0.5 truncate text-[12px] text-plum-500">
                {me?.username || profile?.username
                  ? `@${me?.username || profile?.username} · `
                  : ""}
                {user.email}
              </p>
            </div>

            {!editing ? (
              <button
                type="button"
                onClick={startEditing}
                className="shrink-0 rounded-full px-2 py-1 text-[11.5px] font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
              >
                Edit profile
              </button>
            ) : null}
          </div>

          {editing ? (
            <form
              onSubmit={handleSaveProfile}
              noValidate
              className="mt-4 space-y-3 border-t border-plum-900/[0.06] pt-4"
            >
              <div className="flex items-center gap-3">
                <Avatar
                  src={avatarPreview || draftAvatar}
                  name={draftDisplayName || draftUsername}
                  className="size-14 rounded-[1.1rem]"
                  textClassName="text-base"
                />

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor={fileId}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-plum-900/10 bg-white/70 px-3 text-[11.5px] font-medium text-plum-800 transition-colors hover:border-blush-300 hover:bg-white"
                    >
                      <Camera className="size-3.5 text-blush-500" />
                      Change photo
                    </label>

                    {avatarPreview || draftAvatar ? (
                      <button
                        type="button"
                        onClick={removePicture}
                        className="text-[11px] text-plum-400 transition-colors hover:text-blush-600"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>

                  <input
                    ref={fileInputRef}
                    id={fileId}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={handleAvatarChange}
                    disabled={saving}
                  />
                </div>
              </div>

              {errors.avatar ? (
                <p role="alert" className="text-[11.5px] text-blush-600">
                  {errors.avatar}
                </p>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Display name"
                  name="dashboard-display-name"
                  type="text"
                  icon={Heart}
                  hint="1–40 characters"
                  value={draftDisplayName}
                  onChange={(event) => {
                    setDraftDisplayName(event.target.value);
                    setErrors((previous) => ({
                      ...previous,
                      displayName: "",
                    }));
                  }}
                  error={errors.displayName}
                  disabled={saving}
                />

                <Field
                  label="Username"
                  name="dashboard-username"
                  type="text"
                  icon={User}
                  hint="3–20 characters"
                  autoComplete="username"
                  value={draftUsername}
                  onChange={(event) => {
                    setDraftUsername(event.target.value);
                    setErrors((previous) => ({ ...previous, username: "" }));
                  }}
                  error={errors.username}
                  disabled={saving}
                />
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={saving} className="flex-1">
                  {saving ? <Spinner className="size-3.5" /> : null}
                  {saving ? "Saving…" : "Save profile"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={cancelEditing}
                  disabled={saving}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </div>

        <div className="rounded-2xl border border-plum-900/[0.05] bg-white/35 px-4 py-3.5">
          <div className="flex items-start gap-2.5">
            <Users className="mt-0.5 size-4 shrink-0 text-blush-500" />
            <p className="text-[11.5px] leading-relaxed text-plum-500">
              This is your private dashboard. {partnerName} is the only other
              person who can see it, and no third invitation can ever be added.
            </p>
          </div>
          <div className="mt-2 flex items-start gap-2.5">
            <Sparkle className="mt-0.5 size-4 shrink-0 text-lilac-500" />
            <p className="text-[11.5px] leading-relaxed text-plum-500">
              Edit your name or photo anytime. Your partner sees the same quiet
              space, in their own colours.
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          onClick={handleSignOut}
          disabled={signingOut}
          className="w-full"
        >
          {signingOut ? <Spinner className="size-3.5" /> : null}
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>

        <p className="text-center text-[12px] text-plum-500">
          <Link
            to="/"
            className="font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
          >
            Return to the beginning
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
