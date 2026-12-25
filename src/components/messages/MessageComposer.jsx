import { useEffect, useId, useRef, useState } from "react";
import Button from "../Button";
import { Camera, Close, Reply, Send } from "../Icons";
import {
  MESSAGE_MAX_LENGTH,
  MESSAGE_PHOTO_ACCEPT,
  validateMessageBody,
  validateMessagePhoto,
} from "../../lib/messages";

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MessageComposer({
  onSend,
  partnerName,
  replyTo,
  onCancelReply,
}) {
  const inputId = useId();
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const [text, setText] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;

    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  }, [text]);

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview("");
      return undefined;
    }

    const nextUrl = URL.createObjectURL(photoFile);
    setPhotoPreview(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [photoFile]);

  const trimmed = text.trim();
  const nearLimit = text.length > MESSAGE_MAX_LENGTH - 200;
  const canSend =
    !busy &&
    (trimmed.length > 0 || Boolean(photoFile)) &&
    trimmed.length <= MESSAGE_MAX_LENGTH;

  function handlePhotoChange(event) {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file) return;

    const validation = validateMessagePhoto(file);
    if (validation) {
      setPhotoFile(null);
      setUploadProgress(0);
      setError(validation);
      return;
    }

    setPhotoFile(file);
    setUploadProgress(0);
    setError("");
  }

  function removePhoto() {
    if (busy) return;
    setPhotoFile(null);
    setUploadProgress(0);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function submit() {
    if (!canSend) return;

    const validation = validateMessageBody(trimmed, {
      allowEmpty: Boolean(photoFile),
    });
    if (validation) {
      setError(validation);
      return;
    }

    setError("");
    setBusy(true);
    setUploadProgress(photoFile ? 0 : 1);

    let result;
    try {
      result = await onSend(trimmed, replyTo, {
        photoFile: photoFile || null,
        onUploadProgress: (value) => {
          const next = Number(value);
          if (!Number.isFinite(next)) return;
          setUploadProgress(Math.min(1, Math.max(0, next)));
        },
      });
    } catch {
      result = {
        ok: false,
        error: "Your message couldn't be sent. Please try again.",
      };
    }
    setBusy(false);

    // The optimistic bubble keeps the words and photo if sending fails, so
    // the draft is cleared either way and Retry on the bubble resends it.
    if (!result?.keepDraft) {
      setText("");
      setPhotoFile(null);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
      textareaRef.current?.focus();
    }

    if (!result?.ok) {
      setError(
        result?.error || "Your message couldn't be sent. Please try again."
      );
    }
  }

  function handleKeyDown(event) {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent?.isComposing) return;

    event.preventDefault();
    submit();
  }

  const progressPercent = Math.round(
    Math.min(1, Math.max(0, uploadProgress)) * 100
  );

  return (
    <div className="border-t border-plum-900/[0.06] bg-white/45 px-3 pb-3 pt-3 sm:px-6 sm:pb-4">
      {error ? (
        <p role="alert" className="mb-2 px-1 text-[11.5px] text-blush-600">
          {error}
        </p>
      ) : null}

      {replyTo ? (
        <div className="mb-2 flex items-center gap-2 rounded-2xl border border-blush-200/80 bg-blush-50/80 px-3 py-2">
          <Reply className="size-3.5 shrink-0 text-blush-500" />
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-medium text-blush-600">
              Replying to{" "}
              {replyTo.senderId === replyTo.currentUserId
                ? "yourself"
                : partnerName || "a message"}
            </p>
            <p className="flex items-center gap-1 truncate text-[11px] text-plum-500">
              {replyTo.hasPhoto ? (
                <Camera className="size-3 shrink-0 text-blush-400" />
              ) : null}
              <span className="truncate">
                {replyTo.body ||
                  (replyTo.hasPhoto ? "Photo" : "Original message deleted")}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            title="Cancel reply"
            className="grid size-6 shrink-0 place-items-center rounded-full text-plum-400 transition-colors hover:bg-white hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
          >
            <Close className="size-3.5" />
          </button>
        </div>
      ) : null}

      {photoFile && photoPreview ? (
        <div className="mb-2 flex items-center gap-3 rounded-2xl border border-blush-200/80 bg-white/75 p-2 shadow-[0_12px_28px_-24px_rgba(61,32,71,0.6)]">
          <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-plum-900/5 ring-1 ring-black/5">
            <img
              src={photoPreview}
              alt="Selected photo preview"
              className="size-full object-cover"
            />
            {busy ? (
              <span className="absolute inset-0 grid place-items-center bg-plum-900/45 text-[10px] font-semibold text-white">
                {progressPercent}%
              </span>
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[11.5px] font-medium text-plum-800">
              {photoFile.name || "Photo"}
            </p>
            <p className="text-[10.5px] text-plum-400">
              {formatBytes(photoFile.size)} ·{" "}
              {photoFile.type.replace("image/", "").toUpperCase()}
            </p>
            {busy ? (
              <div className="mt-1.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-blush-100">
                  <div
                    className="h-full rounded-full bg-[linear-gradient(90deg,#c14e7d,#7d63cf)] transition-[width] duration-150"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <p className="mt-1 text-[10px] text-plum-400">
                  {progressPercent >= 100 ? "Sending…" : "Uploading photo…"}
                </p>
              </div>
            ) : (
              <p className="mt-0.5 text-[10.5px] leading-snug text-plum-400">
                Add an optional caption · JPG, PNG, WebP or GIF up to 8 MB
              </p>
            )}
          </div>

          {!busy ? (
            <button
              type="button"
              onClick={removePhoto}
              aria-label="Remove selected photo"
              title="Remove photo"
              className="grid size-7 shrink-0 place-items-center rounded-full text-plum-400 transition-colors hover:bg-blush-50 hover:text-blush-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              <Close className="size-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          aria-label={photoFile ? "Replace photo" : "Attach a photo"}
          title="Attach a photo (JPG, PNG, WebP or GIF, up to 8 MB)"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/80 bg-white/70 text-plum-500 shadow-[inset_0_1px_2px_rgba(61,32,71,0.05)] transition-colors hover:border-blush-300 hover:bg-white hover:text-blush-600 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
        >
          <Camera className="size-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={MESSAGE_PHOTO_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handlePhotoChange}
          disabled={busy}
        />

        <label htmlFor={inputId} className="sr-only">
          {photoFile ? "Add a photo caption" : "Write a message"}
        </label>
        <textarea
          ref={textareaRef}
          id={inputId}
          rows={1}
          value={text}
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(event) => {
            setText(event.target.value);
            if (error) setError("");
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={
            photoFile
              ? "Add a caption (optional)…"
              : partnerName
                ? `Write something only ${partnerName} will see…`
                : "Write something only your person will see…"
          }
          aria-label={photoFile ? "Add a photo caption" : "Write a message"}
          aria-describedby={`${inputId}-hint`}
          className={`min-h-[2.75rem] max-h-[8.25rem] flex-1 resize-none rounded-[1.25rem] border bg-white/75 px-4 py-2.5 text-[13px] leading-relaxed text-plum-800 shadow-[inset_0_1px_2px_rgba(61,32,71,0.05)] outline-none transition placeholder:text-plum-300 focus:bg-white ${
            focused
              ? "border-blush-300 ring-2 ring-lilac-200/70"
              : "border-white/80"
          }`}
        />
        <Button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Send message"
          className="h-11 shrink-0 px-4 sm:px-5"
        >
          <Send className="size-4" />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </div>

      <div
        id={`${inputId}-hint`}
        className="mt-1.5 flex items-center justify-between gap-3 px-1 text-[10.5px] text-plum-400"
      >
        <span className="hidden sm:inline">
          {photoFile
            ? "Add a few words or send the photo on its own"
            : "Enter to send · Shift + Enter for a new line"}
        </span>
        <span className="sm:hidden">
          {photoFile
            ? "Caption is optional"
            : "Enter sends · Shift + Enter adds a line"}
        </span>
        {nearLimit ? (
          <span
            className={
              text.length >= MESSAGE_MAX_LENGTH
                ? "font-medium text-blush-600"
                : ""
            }
          >
            {text.length.toLocaleString()} /{" "}
            {MESSAGE_MAX_LENGTH.toLocaleString()}
          </span>
        ) : null}
      </div>
    </div>
  );
}
