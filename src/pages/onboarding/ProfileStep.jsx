import { useEffect, useId, useRef, useState } from "react";
import Avatar from "../../components/Avatar";
import Button from "../../components/Button";
import Field from "../../components/Field";
import Notice from "../../components/Notice";
import Spinner from "../../components/Spinner";
import { ArrowRight, Camera, Heart, User } from "../../components/Icons";
import { useAuth } from "../../lib/AuthContext";
import { supabase } from "../../lib/supabase";
import { authErrorMessage } from "../../lib/authErrors";
import { logError } from "../../lib/log";
import { validateUsername } from "../../lib/validation";
import {
  removeAvatar,
  uploadAvatar,
  validateAvatarFile,
} from "../../lib/avatars";

export default function ProfileStep({ profile, onSaved, onBack, onNotify }) {
  const { user, updateProfile, refreshProfile, profileError } = useAuth();
  const fileId = useId();
  const fileInputRef = useRef(null);

  const [displayName, setDisplayName] = useState(
    profile?.display_name || ""
  );
  const [username, setUsername] = useState(profile?.username || "");
  const [avatarPath, setAvatarPath] = useState(profile?.avatar_url || "");
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl(nextUrl);

    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);

  function handleFileChange(event) {
    const nextFile = event.target.files?.[0] || null;
    if (!nextFile) return;

    const fileError = validateAvatarFile(nextFile);
    if (fileError) {
      setErrors((previous) => ({ ...previous, avatar: fileError }));
      event.target.value = "";
      return;
    }

    setFile(nextFile);
    setErrors((previous) => ({ ...previous, avatar: "" }));
    setFormError("");
  }

  function removePicture() {
    setFile(null);
    setAvatarPath("");
    setErrors((previous) => ({ ...previous, avatar: "" }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;

    const nextErrors = {};
    const cleanDisplayName = displayName.trim();
    const cleanUsername = username.trim();

    if (!cleanDisplayName) {
      nextErrors.displayName = "Please add the name your person would know.";
    } else if (cleanDisplayName.length > 40) {
      nextErrors.displayName = "Keep your display name to 40 characters or fewer.";
    }

    const usernameError = validateUsername(cleanUsername);
    if (usernameError) nextErrors.username = usernameError;

    setErrors(nextErrors);
    setFormError("");

    if (Object.values(nextErrors).some(Boolean)) return;
    if (!user) {
      setFormError("Your session has ended. Please sign in again.");
      return;
    }

    setSaving(true);

    try {
      if (cleanUsername.toLowerCase() !== (profile?.username || "").toLowerCase()) {
        const { data: available, error: availabilityError } = await supabase.rpc(
          "is_username_available",
          { p_username: cleanUsername, p_exclude_id: user.id }
        );

        if (availabilityError) {
          logError("profile:username-availability", availabilityError);
          setFormError(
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

      let nextAvatarPath = avatarPath;

      if (file) {
        try {
          nextAvatarPath = await uploadAvatar(user.id, file);
        } catch (uploadError) {
          setFormError(
            uploadError?.message ||
              "We couldn't upload that photo. Try a smaller image."
          );
          setSaving(false);
          return;
        }
      }

      const previousAvatar = profile?.avatar_url || "";
      const { error } = await updateProfile({
        display_name: cleanDisplayName,
        username: cleanUsername,
        avatar_url: nextAvatarPath || null,
      });

      if (error) {
        if (nextAvatarPath && nextAvatarPath !== previousAvatar) {
          removeAvatar(nextAvatarPath);
        }
        setFormError(authErrorMessage(error));
        setSaving(false);
        return;
      }

      if (previousAvatar && previousAvatar !== nextAvatarPath) {
        removeAvatar(previousAvatar);
      }

      await refreshProfile();
      onNotify?.("Your profile is ready.");
      setSaving(false);
      onSaved();
    } catch (error) {
      setFormError(authErrorMessage(error));
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {profileError ? <Notice tone="error">{profileError}</Notice> : null}
      {formError ? <Notice tone="error">{formError}</Notice> : null}

      <div className="rounded-2xl border border-white/80 bg-white/45 p-4">
        <div className="flex items-center gap-4">
          <Avatar
            src={previewUrl || avatarPath}
            name={displayName || username}
            className="size-[4.5rem] rounded-[1.4rem]"
            textClassName="text-xl"
          />

          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-plum-700">
              A photo of you
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-plum-500">
              Optional. JPG, PNG, or WebP up to 2 MB.
            </p>

            <div className="mt-2 flex flex-wrap gap-2">
              <label
                htmlFor={fileId}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-plum-900/10 bg-white/70 px-3 text-[11.5px] font-medium text-plum-800 transition-colors hover:border-blush-300 hover:bg-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-lilac-400"
              >
                <Camera className="size-3.5 text-blush-500" />
                {previewUrl || avatarPath ? "Change photo" : "Add photo"}
              </label>

              {previewUrl || avatarPath ? (
                <button
                  type="button"
                  onClick={removePicture}
                  className="rounded-full px-2 py-1 text-[11px] text-plum-400 transition-colors hover:text-blush-600"
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          id={fileId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={handleFileChange}
          disabled={saving}
        />

        {errors.avatar ? (
          <p role="alert" className="mt-2 text-[11.5px] text-blush-600">
            {errors.avatar}
          </p>
        ) : null}
      </div>

      <Field
        label="Display name"
        name="display-name"
        type="text"
        icon={Heart}
        placeholder="The name they call you"
        hint="1–40 characters"
        autoComplete="nickname"
        value={displayName}
        onChange={(event) => {
          setDisplayName(event.target.value);
          setErrors((previous) => ({ ...previous, displayName: "" }));
          setFormError("");
        }}
        error={errors.displayName}
        disabled={saving}
      />

      <Field
        label="Username"
        name="profile-username"
        type="text"
        icon={User}
        placeholder="starlight"
        hint="3–20 characters"
        autoComplete="username"
        value={username}
        onChange={(event) => {
          setUsername(event.target.value);
          setErrors((previous) => ({ ...previous, username: "" }));
          setFormError("");
        }}
        error={errors.username}
        disabled={saving}
      />

      <p className="text-[11px] leading-relaxed text-plum-400">
        Your username and display name are only visible to you and your partner.
      </p>

      <Button type="submit" size="lg" disabled={saving} className="w-full">
        {saving ? <Spinner /> : null}
        {saving ? "Saving your profile…" : "Continue"}
        {saving ? null : <ArrowRight className="size-4" />}
      </Button>

      {onBack ? (
        <Button
          type="button"
          variant="quiet"
          onClick={onBack}
          disabled={saving}
          className="w-full"
        >
          Back
        </Button>
      ) : null}
    </form>
  );
}
