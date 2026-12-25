import { useMemo, useState } from "react";
import Button from "../Button";
import Notice from "../Notice";
import { Gift, Heart, Sparkle, Star } from "../Icons";
import { giftInfo } from "../../lib/giftsLetters";

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function GiftCard({ gift, mine, partnerName, onOpen, opening, favorite, onToggleFavorite }) {
  const info = giftInfo(gift.gift_key);
  const isUnopened = !mine && !gift.seen_at;

  return (
    <div
      className={`relative overflow-hidden rounded-[1.4rem] border p-4 transition-all duration-300 ${
        isUnopened
          ? "border-blush-300/90 bg-gradient-to-br from-white/85 via-blush-50/80 to-lilac-50/75 shadow-[0_18px_36px_-26px_rgba(193,78,125,0.85)]"
          : "border-white/80 bg-white/55 hover:bg-white/75"
      }`}
    >
      {isUnopened ? (
        <span className="absolute right-3 top-12 inline-flex items-center gap-1 rounded-full bg-blush-500 px-2 py-0.5 text-[10px] font-medium text-white">
          <Sparkle className="size-2.5" />
          New
        </span>
      ) : null}

      <div className="flex items-start gap-3">
        <span
          className={`grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${info.tint} text-[1.6rem] shadow-sm ring-1 ring-white/90 ${
            isUnopened ? "gift-bob" : ""
          }`}
          aria-hidden="true"
        >
          {info.emoji}
        </span>
        <div className="min-w-0 flex-1 pr-10">
          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-plum-400">
            {mine ? "You sent" : `From ${partnerName}`}
          </p>
          <p className="mt-0.5 text-[13.5px] font-medium text-plum-900">
            {info.name}
          </p>
          <p className="mt-0.5 text-[11px] text-plum-400">
            {formatDate(gift.created_at)}
            {!mine && gift.seen_at ? " · Opened" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggleFavorite(gift.id)}
          aria-label={favorite ? "Remove from favourites" : "Save as favourite"}
          aria-pressed={Boolean(favorite)}
          className={`grid size-8 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
            favorite
              ? "bg-blush-100 text-blush-600"
              : "bg-white/60 text-plum-300 hover:bg-white/90 hover:text-blush-500"
          }`}
        >
          <Star className="size-4" />
        </button>
      </div>

      {gift.message ? (
        <div
          className={`mt-3 rounded-2xl border border-white/85 bg-white/65 px-3.5 py-3 ${
            isUnopened ? "letter-unfold" : ""
          }`}
        >
          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-blush-500">
            Note with your gift
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-plum-700">
            {gift.message}
          </p>
        </div>
      ) : null}

      {isUnopened ? (
        <div className="mt-3 flex justify-end">
          <Button
            type="button"
            disabled={opening}
            onClick={() => onOpen(gift)}
            className="h-9 px-4 text-[12px]"
          >
            <Gift className="size-3.5" />
            {opening ? "Opening..." : "Open gift"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export default function GiftCollection({
  gifts,
  favorites,
  userId,
  loading,
  error,
  partnerName,
  onRetry,
  onOpen,
  onToggleFavorite,
  openingIds,
}) {
  const [tab, setTab] = useState("received");

  const received = useMemo(
    () => gifts.filter((gift) => gift.recipient_id === userId),
    [gifts, userId]
  );
  const sent = useMemo(
    () => gifts.filter((gift) => gift.sender_id === userId),
    [gifts, userId]
  );
  const favouriteGifts = useMemo(
    () => gifts.filter((gift) => favorites?.has(gift.id)),
    [gifts, favorites]
  );
  const unopenedCount = received.filter((gift) => !gift.seen_at).length;
  const list = tab === "received" ? received : tab === "sent" ? sent : favouriteGifts;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
          Kept forever
        </p>
        <h2 className="mt-1 font-display text-[1.9rem] font-light leading-tight text-plum-900">
          Your gift collection
        </h2>
        <p className="mt-1 text-[12px] leading-relaxed text-plum-500">
          Every gift you've given and received, saved in your private space.
        </p>
      </div>

      <div className="inline-flex flex-wrap rounded-full border border-white/80 bg-white/55 p-1">
        {[
          { key: "received", label: "Received", count: received.length },
          { key: "sent", label: "Sent", count: sent.length },
          { key: "favourites", label: "Favourites", count: favouriteGifts.length },
        ].map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
                active
                  ? "bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] text-white shadow-[0_10px_22px_-12px_rgba(146,74,138,0.8)]"
                  : "text-plum-600 hover:text-plum-900"
              }`}
            >
              {item.label}
              <span
                className={`rounded-full px-1.5 text-[10px] ${
                  active ? "bg-white/20" : "bg-white/75 text-plum-500"
                }`}
              >
                {item.count}
              </span>
              {item.key === "received" && unopenedCount > 0 && !active ? (
                <span className="size-1.5 rounded-full bg-blush-500" />
              ) : null}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="space-y-3">
          <Notice tone="error">{error}</Notice>
          <Button type="button" variant="ghost" onClick={onRetry} className="h-10 text-[12.5px]">
            Try again
          </Button>
        </div>
      ) : loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-32 animate-pulse rounded-[1.4rem] border border-white/80 bg-white/45"
            />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-[1.5rem] border border-dashed border-blush-200/90 bg-white/45 px-5 py-10 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/75 text-blush-400 shadow-sm ring-1 ring-white">
            <Heart className="size-5" />
          </span>
          <p className="mt-3 font-display text-2xl leading-tight text-plum-900">
            {tab === "received"
              ? "No gifts just yet"
              : tab === "sent"
                ? "Your first gift is waiting to be sent"
                : "No favourite gifts yet"}
          </p>
          <p className="mx-auto mt-1.5 max-w-xs text-[12px] leading-relaxed text-plum-500">
            {tab === "received"
              ? `When ${partnerName} sends you something special, it'll appear right here.`
              : tab === "sent"
                ? "Visit the gift shop to send a little surprise their way."
                : "Tap the star on any gift to keep it close."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((gift) => (
            <GiftCard
              key={gift.id}
              gift={gift}
              mine={gift.sender_id === userId}
              partnerName={partnerName}
              onOpen={onOpen}
              onToggleFavorite={onToggleFavorite}
              opening={Boolean(openingIds?.has(gift.id))}
              favorite={Boolean(favorites?.has(gift.id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
