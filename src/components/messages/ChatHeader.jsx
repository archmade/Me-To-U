import { useEffect, useId, useState } from "react";
import Avatar from "../Avatar";
import { ArrowRight, Heart, Trash } from "../Icons";
import { Link } from "../../router";

export default function ChatHeader({
  spaceName,
  partner,
  partnerName,
  partnerUsername,
  partnerConnected,
  onClearHistory,
  canClear = false,
  clearing = false,
}) {
  const titleId = useId();
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!confirmOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") setConfirmOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmOpen]);

  async function handleClear() {
    // Close either way so a failure notice on the page stays visible.
    setConfirmOpen(false);
    await onClearHistory?.();
  }

  return (
    <header className="relative overflow-hidden border-b border-white/70 bg-gradient-to-br from-blush-50/90 via-white/55 to-lilac-50/80 px-4 pb-5 pt-5 sm:px-7 sm:pb-6 sm:pt-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-14 size-40 rounded-full bg-blush-200/40 blur-2xl"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
            Your private messages
          </p>
          <h1 className="mt-1.5 font-display text-[clamp(1.75rem,5vw,2.35rem)] font-light leading-[1.08] tracking-[-0.01em] text-plum-900">
            Just between{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              you two.
            </span>
          </h1>
          <p className="mt-1.5 max-w-[30rem] text-[12px] leading-relaxed text-plum-500">
            {partnerConnected
              ? `${spaceName || "Our little world"} · a quiet thread only you and ${partnerName} can read.`
              : `${spaceName || "Our little world"} · a quiet thread waiting for the two of you.`}
          </p>
        </div>

        <div className="mt-1 flex shrink-0 items-center gap-2">
          {canClear ? (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              title="Clear chat history"
              aria-label="Clear chat history"
              className="inline-flex size-9 items-center justify-center rounded-full border border-plum-900/10 bg-white/70 text-plum-600 shadow-[0_10px_26px_-24px_rgba(61,32,71,0.9)] backdrop-blur-md transition-colors hover:border-blush-300 hover:bg-white hover:text-blush-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
            >
              <Trash className="size-3.5" />
            </button>
          ) : null}

          <Link
            to="/welcome"
            className="inline-flex items-center gap-1.5 rounded-full border border-plum-900/10 bg-white/70 px-3 py-2 text-[11.5px] font-medium text-plum-800 shadow-[0_10px_26px_-24px_rgba(61,32,71,0.9)] backdrop-blur-md transition-colors hover:border-blush-300 hover:bg-white hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
          >
            <ArrowRight className="size-3.5 rotate-180" />
            <span className="hidden sm:inline">Your space</span>
            <span className="sm:hidden">Back</span>
          </Link>
        </div>
      </div>

      <div className="relative mt-4 flex items-center gap-3 rounded-2xl border border-white/80 bg-white/60 px-3 py-2.5">
        <Avatar
          src={partner?.avatar_url}
          name={partnerName}
          className="size-10 rounded-[0.85rem]"
          textClassName="text-[11px]"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-plum-800">
            {partnerName}
          </p>
          <p className="truncate text-[10.5px] text-plum-400">
            {partnerUsername}
          </p>
        </div>
        <Heart
          className={`size-3.5 shrink-0 ${
            partnerConnected ? "text-blush-400" : "text-blush-200"
          }`}
        />
      </div>

      {confirmOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-plum-900/25 px-4 backdrop-blur-sm"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-[1.75rem] border border-white/80 bg-white/90 p-5 shadow-[0_40px_80px_-40px_rgba(61,32,71,0.8)] backdrop-blur-xl"
          >
            <span className="grid size-10 place-items-center rounded-2xl bg-blush-100 text-blush-600">
              <Trash className="size-4" />
            </span>
            <h2
              id={titleId}
              className="mt-3 font-display text-2xl font-light text-plum-900"
            >
              Clear your chat history?
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-plum-500">
              This removes every message in this space for both of you. It
              can&apos;t be undone.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-full border border-plum-900/10 bg-white/70 px-4 py-2 text-[12px] font-medium text-plum-700 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
              >
                Keep messages
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={handleClear}
                className="rounded-full bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] px-4 py-2 text-[12px] font-medium text-white shadow-[0_16px_34px_-16px_rgba(146,74,138,0.75)] transition hover:brightness-[1.05] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
              >
                {clearing ? "Clearing…" : "Clear everything"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
