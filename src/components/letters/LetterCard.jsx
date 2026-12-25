import Button from "../Button";
import { Feather, Heart, Star } from "../Icons";

export function formatLetterDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function LetterCard({
  letter,
  mine,
  partnerName,
  favorite,
  onOpen,
  onToggleFavorite,
}) {
  const isDraft = letter.status === "draft";
  const snippet = (letter.body || "").trim().replace(/\s+/g, " ").slice(0, 110);

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-[1.45rem] border border-white/85 bg-gradient-to-br from-white/85 via-blush-50/60 to-lilac-50/70 p-4 shadow-[0_18px_40px_-34px_rgba(61,32,71,0.8)] transition-all duration-300 hover:-translate-y-0.5 hover:border-blush-200 hover:bg-white/85">
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/90 bg-white/75 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-plum-500">
          <Feather className="size-3 text-blush-500" />
          {isDraft ? "Draft" : mine ? `To ${partnerName}` : `From ${partnerName}`}
        </span>

        {!isDraft ? (
          <button
            type="button"
            onClick={() => onToggleFavorite(letter)}
            aria-label={favorite ? "Remove from favourites" : "Save as favourite"}
            aria-pressed={Boolean(favorite)}
            className={`grid size-8 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
              favorite
                ? "bg-blush-100 text-blush-600"
                : "bg-white/60 text-plum-300 hover:bg-white/90 hover:text-blush-500"
            }`}
          >
            <Star className="size-4" />
          </button>
        ) : null}
      </div>

      <h3 className="mt-3 line-clamp-2 font-display text-[1.45rem] font-light leading-snug text-plum-900">
        {letter.title || "Untitled letter"}
      </h3>
      <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-plum-500">
        {snippet || "A blank page, waiting for your words."}
      </p>

      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <span className="text-[10.5px] text-plum-400">
          {formatLetterDate(letter.updated_at || letter.created_at)}
          {isDraft ? " · saved" : ""}
        </span>
        <Button
          type="button"
          variant="ghost"
          onClick={() => onOpen(letter)}
          className="h-8 px-3 text-[11.5px]"
        >
          {isDraft ? "Continue" : "Open"}
          {!isDraft ? <Heart className="size-3 text-blush-400" /> : null}
        </Button>
      </div>
    </div>
  );
}
