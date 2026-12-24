import { useEffect, useId, useRef, useState } from "react";
import Button from "../Button";
import { Close, Reply, Send } from "../Icons";
import { MESSAGE_MAX_LENGTH, validateMessageBody } from "../../lib/messages";

export default function MessageComposer({
  onSend,
  partnerName,
  replyTo,
  onCancelReply,
}) {
  const inputId = useId();
  const textareaRef = useRef(null);
  const [text, setText] = useState("");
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

  const trimmed = text.trim();
  const nearLimit = text.length > MESSAGE_MAX_LENGTH - 200;
  const canSend =
    !busy && trimmed.length > 0 && trimmed.length <= MESSAGE_MAX_LENGTH;

  async function submit() {
    if (!canSend) return;

    const validation = validateMessageBody(trimmed);
    if (validation) {
      setError(validation);
      return;
    }

    setError("");
    setBusy(true);
    const result = await onSend(trimmed, replyTo);
    setBusy(false);

    // The optimistic bubble keeps the words if sending fails, so the draft
    // is cleared either way and Retry on the bubble resends the same text.
    if (!result?.keepDraft) {
      setText("");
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
              Replying to {replyTo.senderId === replyTo.currentUserId ? "yourself" : partnerName || "a message"}
            </p>
            <p className="truncate text-[11px] text-plum-500">
              {replyTo.body || "Original message deleted"}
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

      <div className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          Write a message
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
            partnerName
              ? `Write something only ${partnerName} will see…`
              : "Write something only your person will see…"
          }
          aria-label="Write a message"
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
          Enter to send · Shift + Enter for a new line
        </span>
        <span className="sm:hidden">Enter sends · Shift + Enter adds a line</span>
        {nearLimit ? (
          <span
            className={
              text.length >= MESSAGE_MAX_LENGTH ? "font-medium text-blush-600" : ""
            }
          >
            {text.length.toLocaleString()} / {MESSAGE_MAX_LENGTH.toLocaleString()}
          </span>
        ) : null}
      </div>
    </div>
  );
}
