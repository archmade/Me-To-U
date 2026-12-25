import { useEffect, useState } from "react";
import Button from "../../components/Button";
import Notice from "../../components/Notice";
import Spinner from "../../components/Spinner";
import { ArrowRight, Feather, Heart, Sparkle } from "../../components/Icons";
import {
  LETTER_BODY_MAX_LENGTH,
  LETTER_TITLE_MAX_LENGTH,
  validateLetterBody,
  validateLetterTitle,
} from "../../lib/giftsLetters";

export default function LetterComposer({
  draft = null,
  partnerName,
  partnerConnected,
  busy,
  onSaveDraft,
  onSend,
  onDeleteDraft,
  onCancel,
}) {
  const [title, setTitle] = useState(draft?.title || "");
  const [body, setBody] = useState(draft?.body || "");
  const [errors, setErrors] = useState({});

  useEffect(() => {
    setTitle(draft?.title || "");
    setBody(draft?.body || "");
    setErrors({});
  }, [draft?.id]);

  function validate({ requireContent = false } = {}) {
    const next = {};
    const titleError = validateLetterTitle(title);
    if (requireContent || title.trim()) {
      if (titleError) next.title = titleError;
    } else if (title.length > LETTER_TITLE_MAX_LENGTH) {
      next.title = titleError;
    }

    if (body.length > LETTER_BODY_MAX_LENGTH) {
      next.body = `Keep your letter to ${LETTER_BODY_MAX_LENGTH.toLocaleString()} characters or fewer.`;
    } else if (requireContent) {
      const bodyError = validateLetterBody(body);
      if (bodyError) next.body = bodyError;
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSaveDraft(event) {
    event.preventDefault();
    if (!validate()) return;

    const result = draft
      ? await onUpdate()
      : await onSaveDraft(title, body);
    if (result?.ok && !draft) {
      setTitle("");
      setBody("");
    }
  }

  async function onUpdate() {
    return onSaveDraft(title, body, draft.id);
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!validate({ requireContent: true })) return;

    const result = await onSend({
      letterId: draft?.id || null,
      title,
      body,
    });
    if (result?.ok) {
      setTitle("");
      setBody("");
      setErrors({});
    }
  }

  return (
    <form
      onSubmit={handleSend}
      className="relative overflow-hidden rounded-[1.6rem] border border-white/85 bg-gradient-to-br from-white/85 via-blush-50/65 to-lilac-50/75 p-4 shadow-[0_24px_50px_-40px_rgba(61,32,71,0.8)] sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
            {draft ? "Editing your draft" : "A letter for you two"}
          </p>
          <h3 className="mt-1 font-display text-[1.65rem] font-light leading-tight text-plum-900">
            {draft ? "Keep shaping your words" : "Write from the heart"}
          </h3>
          <p className="mt-0.5 text-[11.5px] text-plum-500">
            Poems, notes, long stories — line breaks stay just as you write them.
          </p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/80 text-blush-500 shadow-sm ring-1 ring-white">
          <Feather className="size-4" />
        </span>
      </div>

      <div className="mt-5 space-y-3">
        <label className="block">
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-plum-400">
            Title
          </span>
          <input
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (errors.title) setErrors((previous) => ({ ...previous, title: "" }));
            }}
            maxLength={LETTER_TITLE_MAX_LENGTH + 50}
            placeholder="To my favourite person…"
            className="mt-1.5 w-full rounded-2xl border border-white/90 bg-white/75 px-3.5 py-2.5 font-display text-[1.2rem] text-plum-900 placeholder:text-plum-400/60 focus:border-blush-300 focus:outline-none focus:ring-2 focus:ring-blush-200/60"
          />
          {errors.title ? (
            <span className="mt-1 block text-[11.5px] text-blush-600">
              {errors.title}
            </span>
          ) : null}
        </label>

        <label className="block">
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-plum-400">
            Your letter
          </span>
          <textarea
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              if (errors.body) setErrors((previous) => ({ ...previous, body: "" }));
            }}
            rows={9}
            maxLength={LETTER_BODY_MAX_LENGTH + 200}
            placeholder={"Dear you,\n\nToday I wanted to tell you…"}
            className="mt-1.5 w-full resize-y rounded-2xl border border-white/90 bg-white/80 px-4 py-3.5 text-[13.5px] leading-[1.85] text-plum-800 placeholder:text-plum-400/60 focus:border-blush-300 focus:outline-none focus:ring-2 focus:ring-blush-200/60"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-plum-400">
            <span className={errors.body ? "text-blush-600" : ""}>
              {errors.body || "Your formatting and line breaks are preserved."}
            </span>
            <span className={body.length > LETTER_BODY_MAX_LENGTH ? "text-blush-600" : ""}>
              {body.length.toLocaleString()}/{LETTER_BODY_MAX_LENGTH.toLocaleString()}
            </span>
          </div>
        </label>
      </div>

      {!partnerConnected ? (
        <Notice tone="info" className="mt-4">
          You can save drafts now. Your letter will reach {partnerName} as soon as they join your space.
        </Notice>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={handleSaveDraft}
          className="h-10 px-4 text-[12.5px]"
        >
          {busy ? <Spinner className="size-3.5" /> : <Sparkle className="size-3.5" />}
          {draft ? "Save changes" : "Save draft"}
        </Button>

        <Button
          type="submit"
          disabled={busy || !partnerConnected}
          className="h-10 px-5 text-[12.5px]"
        >
          {busy ? <Spinner className="size-3.5" /> : <Heart className="size-3.5" />}
          {draft ? "Send this letter" : "Seal & send"}
          {!busy ? <ArrowRight className="size-3.5" /> : null}
        </Button>

        {draft && onDeleteDraft ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDeleteDraft(draft.id)}
            className="ml-auto rounded-full px-3 py-2 text-[12px] text-plum-400 hover:bg-blush-50 hover:text-blush-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
          >
            Delete draft
          </button>
        ) : onCancel ? (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="ml-auto rounded-full px-3 py-2 text-[12px] text-plum-500 hover:bg-white/70 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
          >
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}
