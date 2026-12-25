import { useMemo, useState } from "react";
import Button from "../Button";
import Notice from "../Notice";
import Spinner from "../Spinner";
import { ArrowRight, Gift, Heart, Sparkle } from "../Icons";
import {
  GIFT_CATALOG,
  GIFT_MESSAGE_MAX_LENGTH,
  validateGiftMessage,
} from "../../lib/giftsLetters";

const CATEGORIES = ["All", ...new Set(GIFT_CATALOG.map((gift) => gift.category))];

export default function GiftShop({
  onSend,
  sendingKey,
  partnerName,
  partnerConnected,
}) {
  const [category, setCategory] = useState("All");
  const [selectedKey, setSelectedKey] = useState(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");

  const visible = useMemo(
    () =>
      category === "All"
        ? GIFT_CATALOG
        : GIFT_CATALOG.filter((gift) => gift.category === category),
    [category]
  );

  const selected = GIFT_CATALOG.find((gift) => gift.key === selectedKey) || null;
  const busy = Boolean(sendingKey);

  function chooseGift(gift) {
    setSelectedKey(gift.key);
    setNoteError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!selected || busy) return;

    const error = validateGiftMessage(note);
    if (error) {
      setNoteError(error);
      return;
    }

    setNoteError("");
    const result = await onSend(selected.key, note);
    if (result?.ok) {
      setSelectedKey(null);
      setNote("");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
            The gift shop
          </p>
          <h2 className="mt-1 font-display text-[1.9rem] font-light leading-tight text-plum-900">
            Little things, just for {partnerName}.
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-plum-500">
            Pick something from the heart and add a note to go with it.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/80 bg-white/60 px-3 py-1.5 text-[11px] text-plum-500">
          <Sparkle className="size-3 text-blush-400" />
          {GIFT_CATALOG.length} thoughtful gifts
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Gift categories">
        {CATEGORIES.map((item) => {
          const active = item === category;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(item)}
              className={`rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
                active
                  ? "bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] text-white shadow-[0_10px_22px_-12px_rgba(146,74,138,0.8)]"
                  : "border border-white/80 bg-white/55 text-plum-600 hover:border-blush-200 hover:bg-white/80"
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {visible.map((gift) => {
          const active = selectedKey === gift.key;
          return (
            <button
              key={gift.key}
              type="button"
              onClick={() => chooseGift(gift)}
              aria-pressed={active}
              className={`group relative overflow-hidden rounded-[1.35rem] border p-3.5 text-left transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 sm:p-4 ${
                active
                  ? "border-blush-300 bg-white/85 shadow-[0_18px_34px_-22px_rgba(193,78,125,0.7)] -translate-y-0.5"
                  : "border-white/80 bg-gradient-to-br " +
                    gift.tint +
                    " hover:-translate-y-0.5 hover:border-blush-200 hover:bg-white/75"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`text-[2rem] leading-none transition-transform duration-300 group-hover:scale-110 ${
                    active ? "gift-bob" : ""
                  }`}
                  aria-hidden="true"
                >
                  {gift.emoji}
                </span>
                {active ? (
                  <span className="grid size-5 place-items-center rounded-full bg-blush-500 text-white">
                    <Heart className="size-2.5" />
                  </span>
                ) : null}
              </div>
              <p className="mt-3 text-[10px] font-medium uppercase tracking-[0.16em] text-plum-400">
                {gift.category}
              </p>
              <p className="mt-0.5 text-[13px] font-medium text-plum-900">
                {gift.name}
              </p>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-plum-500">
                {gift.description}
              </p>
            </button>
          );
        })}
      </div>

      {selected ? (
        <form
          onSubmit={handleSubmit}
          className="gift-arrive rounded-[1.5rem] border border-blush-200/80 bg-gradient-to-br from-white/85 via-blush-50/70 to-lilac-50/75 p-4 shadow-[0_24px_50px_-38px_rgba(146,74,138,0.8)] sm:p-5"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/80 text-[1.65rem] shadow-sm ring-1 ring-white gift-bob" aria-hidden="true">
              {selected.emoji}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-plum-400">
                Wrapping your gift
              </p>
              <p className="mt-0.5 text-[14px] font-medium text-plum-900">
                {selected.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedKey(null);
                setNoteError("");
              }}
              className="rounded-full px-2.5 py-1 text-[11.5px] text-plum-500 hover:bg-white/70 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              Change
            </button>
          </div>

          <label className="mt-4 block">
            <span className="text-[11.5px] font-medium text-plum-700">
              A personal note <span className="font-normal text-plum-400">(optional)</span>
            </span>
            <textarea
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (noteError) setNoteError("");
              }}
              rows={3}
              maxLength={GIFT_MESSAGE_MAX_LENGTH + 100}
              placeholder="Write a little something to make it theirs…"
              className="mt-2 w-full resize-y rounded-2xl border border-white/90 bg-white/75 px-3.5 py-3 text-[13px] leading-relaxed text-plum-800 placeholder:text-plum-400/70 focus:border-blush-300 focus:outline-none focus:ring-2 focus:ring-blush-200/60"
            />
          </label>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-plum-400">
            <span>{noteError ? <span className="text-blush-600">{noteError}</span> : "Delivered privately to your person"}</span>
            <span className={note.length > GIFT_MESSAGE_MAX_LENGTH ? "text-blush-600" : ""}>
              {note.length}/{GIFT_MESSAGE_MAX_LENGTH}
            </span>
          </div>

          {!partnerConnected ? (
            <Notice tone="info" className="mt-3">
              Your gift will be waiting here until your person joins your space.
            </Notice>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSelectedKey(null);
                setNote("");
                setNoteError("");
              }}
              className="h-10 px-4 text-[12.5px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy || !partnerConnected}
              className="h-10 px-5 text-[12.5px]"
            >
              {sendingKey === selected.key ? (
                <Spinner className="size-3.5" />
              ) : (
                <Gift className="size-4" />
              )}
              {busy ? "Sending your gift…" : "Send gift"}
              {!busy ? <ArrowRight className="size-3.5" /> : null}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-blush-200/90 bg-white/40 px-4 py-3 text-[12px] text-plum-500">
          <Gift className="size-4 shrink-0 text-blush-400" />
          <span>Choose a gift above to wrap it with a note.</span>
        </div>
      )}
    </div>
  );
}
