import { useEffect } from "react";
import Button from "../Button";
import { Close, Gift, Sparkle } from "../Icons";
import { giftInfo } from "../../lib/giftsLetters";

export default function GiftDeliveryOverlay({
  gift,
  mine,
  partnerName,
  onDismiss,
  onOpen,
}) {
  useEffect(() => {
    if (!gift) return undefined;
    const timer = window.setTimeout(onDismiss, 9000);
    return () => window.clearTimeout(timer);
  }, [gift, onDismiss]);

  if (!gift) return null;

  const info = giftInfo(gift.gift_key);

  return (
    <div
      role="dialog"
      aria-label="Gift delivery"
      className="fixed inset-x-0 bottom-5 z-50 mx-auto w-[calc(100%-1.5rem)] max-w-md px-0"
    >
      <div className="gift-arrive relative overflow-hidden rounded-[1.7rem] border border-white/85 bg-gradient-to-br from-white/95 via-blush-50/95 to-lilac-100/90 p-5 shadow-[0_32px_70px_-28px_rgba(146,74,138,0.75)] backdrop-blur-xl">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-plum-400 hover:bg-white/80 hover:text-plum-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
        >
          <Close className="size-4" />
        </button>

        <div className="flex items-center gap-4">
          <span className="relative grid size-16 shrink-0 place-items-center rounded-[1.3rem] bg-white/85 text-[2.3rem] shadow-sm ring-1 ring-white gift-bob" aria-hidden="true">
            {info.emoji}
            <Sparkle className="sparkle-twinkle absolute -right-1 -top-1 size-4 text-blush-500" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-blush-500">
              {mine ? "Gift sent" : `A gift from ${partnerName}`}
            </p>
            <p className="mt-0.5 font-display text-[1.5rem] font-light leading-tight text-plum-900">
              {info.name}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-plum-500">
              {mine
                ? "Wrapped with care and on its way."
                : gift.message
                  ? "There's a note inside — open it when you're ready."
                  : "Something lovely just arrived for you."}
            </p>
          </div>
        </div>

        {!mine ? (
          <div className="mt-4 flex justify-end">
            <Button
              type="button"
              onClick={() => {
                onOpen(gift);
                onDismiss();
              }}
              className="h-9 px-4 text-[12.5px]"
            >
              <Gift className="size-3.5" />
              Open gift
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
