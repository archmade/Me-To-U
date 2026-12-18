import { Heart, Lock } from "./Icons";

export default function Footer() {
  return (
    <footer className="mx-auto w-full max-w-5xl px-5">
      <div className="flex flex-col items-center gap-3 border-t border-plum-900/[0.06] py-8 text-center text-[11.5px] text-plum-500 sm:flex-row sm:justify-between sm:text-left">
        <p className="flex items-center gap-1.5">
          <Heart className="size-3 text-blush-300" />
          <span>
            © {new Date().getFullYear()} Me to U
            <span className="mx-1.5 text-blush-200">·</span>
            made for two
          </span>
        </p>

        <p className="flex items-center gap-1.5">
          <Lock className="size-3 text-plum-300" />
          Private by design — no tracking, no strangers
        </p>
      </div>
    </footer>
  );
}
