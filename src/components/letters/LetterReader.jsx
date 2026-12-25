import { useEffect, useState } from "react";
import Button from "../Button";
import { Close, Feather, Heart, Star } from "../Icons";
import { formatLetterDate } from "./LetterCard";

export default function LetterReader({
  letter,
  mine,
  partnerName,
  favorite,
  onClose,
  onToggleFavorite,
  onEditDraft,
}) {
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    if (!letter) return undefined;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      setOpened(true);
      return undefined;
    }

    setOpened(false);
    const timer = window.setTimeout(() => setOpened(true), 650);
    return () => window.clearTimeout(timer);
  }, [letter]);

  useEffect(() => {
    if (!letter) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [letter, onClose]);

  if (!letter) return null;

  const isDraft = letter.status === "draft";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={letter.title || "Love letter"}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-plum-900/45 px-3 py-8 backdrop-blur-sm sm:px-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close letter"
          className="absolute -top-12 right-0 grid size-9 place-items-center rounded-full border border-white/40 bg-white/85 text-plum-600 shadow-sm hover:bg-white hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
        >
          <Close className="size-4" />
        </button>

        {!opened && !isDraft ? (
          <div className="gift-arrive relative flex h-64 flex-col items-center justify-center overflow-hidden rounded-[1.8rem] border border-white/85 bg-[linear-gradient(135deg,#fff8fb_0%,#fdeef5_45%,#f1ecff_100%)] shadow-[0_36px_80px_-36px_rgba(61,32,71,0.7)]">
            <div className="envelope-flap absolute inset-x-0 top-0 h-32 origin-top bg-[linear-gradient(160deg,#f9dbe8_0%,#e4dafc_100%)] [clip-path:polygon(0_0,100%_0,50%_100%)]" />
            <div className="relative mt-10 grid size-16 place-items-center rounded-full border border-white/90 bg-white/75 text-blush-500 shadow-sm">
              <Heart className="size-6" />
            </div>
            <p className="relative mt-4 font-display text-2xl font-light italic text-plum-800">
              Breaking the seal…
            </p>
          </div>
        ) : (
          <article className="letter-unfold relative overflow-hidden rounded-[1.8rem] border border-white/90 bg-[linear-gradient(180deg,#fffdfb_0%,#fff8fb_55%,#faf5ff_100%)] p-6 shadow-[0_40px_90px_-36px_rgba(61,32,71,0.75)] sm:p-9">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-[linear-gradient(90deg,#f3bcd4_0%,#cfc0f7_50%,#f3bcd4_100%)]"
            />

            <div className="flex items-start justify-between gap-3">
              <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                {isDraft
                  ? "Your unsent draft"
                  : mine
                    ? `A letter to ${partnerName}`
                    : `A letter from ${partnerName}`}
              </p>
              {!isDraft ? (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(letter)}
                  aria-pressed={Boolean(favorite)}
                  aria-label={favorite ? "Remove from favourites" : "Save as favourite"}
                  className={`grid size-9 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
                    favorite
                      ? "bg-blush-100 text-blush-600"
                      : "bg-white/75 text-plum-300 hover:text-blush-500"
                  }`}
                >
                  <Star className="size-4" />
                </button>
              ) : null}
            </div>

            <h2 className="mt-3 font-display text-[2.1rem] font-light leading-tight text-plum-900 sm:text-[2.4rem]">
              {letter.title || "Untitled letter"}
            </h2>
            <p className="mt-1.5 text-[11.5px] text-plum-400">
              {formatLetterDate(letter.sent_at || letter.updated_at || letter.created_at)}
              {letter.edited_at ? " · saved again" : ""}
            </p>

            <div className="my-5 h-px bg-[linear-gradient(90deg,transparent,#f3bcd4_20%,#cfc0f7_80%,transparent)]" />

            <div className="max-h-[52vh] overflow-y-auto pr-1">
              <p className="whitespace-pre-wrap break-words font-display text-[1.15rem] leading-[1.9] text-plum-800 sm:text-[1.22rem]">
                {letter.body}
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-plum-900/[0.06] pt-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] italic text-plum-400">
                <Feather className="size-3.5 text-blush-400" />
                {isDraft ? "Only you can see this draft" : "Kept only between the two of you"}
              </span>
              <div className="flex items-center gap-2">
                {isDraft && mine && onEditDraft ? (
                  <Button
                    type="button"
                    onClick={() => onEditDraft(letter)}
                    className="h-9 px-4 text-[12px]"
                  >
                    Edit draft
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onClose}
                  className="h-9 px-4 text-[12px]"
                >
                  Close
                </Button>
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
