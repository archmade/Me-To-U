import { Heart } from "./Icons";

export default function Toast({ message }) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {message ? (
        <div className="toast-in flex items-center gap-2.5 rounded-full border border-white/80 bg-white/85 px-4 py-2.5 text-[13px] text-plum-700 shadow-[0_22px_48px_-26px_rgba(61,32,71,0.65)] backdrop-blur-xl">
          <Heart className="size-3.5 shrink-0 text-blush-500" />
          {message}
        </div>
      ) : null}
    </div>
  );
}
