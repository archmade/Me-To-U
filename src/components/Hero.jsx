import Button from "./Button";
import { ArrowRight, Heart } from "./Icons";

export default function Hero({ onSignIn, onCreate }) {
  return (
    <section className="relative mx-auto w-full max-w-5xl px-5 pt-32 pb-6 sm:pt-40 lg:pt-44">
      <div className="flex flex-col items-center text-center">
        <p
          className="reveal inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/55 px-3.5 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.24em] text-plum-500 shadow-[0_12px_28px_-24px_rgba(61,32,71,0.8)] backdrop-blur-md"
        >
          <Heart className="size-3 text-blush-400" />
          A private place for two
        </p>

        <h1 className="reveal mt-7 font-display text-[clamp(2.85rem,9vw,6.25rem)] font-light leading-[0.95] tracking-[-0.02em] text-plum-900 [animation-delay:80ms]">
          A little world
          <span className="mt-1 block bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_48%,#7d63cf_100%)] bg-clip-text pb-1 text-transparent italic">
            made for two.
          </span>
        </h1>

        <p className="reveal mt-7 max-w-xl text-pretty text-[15.5px] leading-relaxed text-plum-600 [animation-delay:160ms] sm:text-[17px]">
          Past the noise of everywhere else, there is a quiet corner that
          belongs to only us — for the notes we never send, the memories we
          keep, and the words we mean the most.
        </p>

        <div className="reveal mt-9 flex w-full max-w-xs flex-col gap-3 [animation-delay:240ms] sm:max-w-none sm:flex-row sm:items-center sm:justify-center">
          <Button
            size="lg"
            onClick={onCreate}
            className="w-full sm:w-auto"
          >
            Create your account
            <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          </Button>
          <Button
            size="lg"
            variant="ghost"
            onClick={onSignIn}
            className="w-full sm:w-auto"
          >
            Sign in
          </Button>
        </div>

        <p className="reveal mt-6 text-[10.5px] uppercase tracking-[0.24em] text-plum-500 [animation-delay:320ms]">
          No feeds <span className="mx-1.5 text-blush-300">·</span> no strangers
          <span className="mx-1.5 text-blush-300">·</span> just us
        </p>

        <div className="reveal mt-14 flex w-full items-center justify-center gap-3 text-plum-400 [animation-delay:400ms] sm:mt-16 sm:gap-4">
          <span className="h-px w-10 bg-gradient-to-r from-transparent to-blush-300 sm:w-20" />
          <Heart className="size-3 shrink-0 text-blush-400" />
          <span className="font-display text-[15px] italic tracking-wide text-plum-500 sm:text-base">
            for two hearts, one little home
          </span>
          <Heart className="size-3 shrink-0 text-lilac-400" />
          <span className="h-px w-10 bg-gradient-to-l from-transparent to-lilac-300 sm:w-20" />
        </div>
      </div>
    </section>
  );
}
