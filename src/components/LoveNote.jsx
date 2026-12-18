import { Heart, Sparkle } from "./Icons";

export default function LoveNote() {
  return (
    <section className="relative mx-auto w-full max-w-5xl px-5 pt-10 pb-16 sm:pb-20">
      <div className="relative mx-auto w-full max-w-[35rem]">
        <div
          aria-hidden="true"
          className="absolute -inset-6 -z-10 rounded-[3rem] bg-[radial-gradient(70%_70%_at_50%_50%,rgba(243,188,212,0.35),rgba(207,192,247,0.22)_55%,transparent_80%)] blur-2xl"
        />

        <Heart className="absolute -left-4 -top-5 size-10 -rotate-12 text-blush-200/80 blur-[1px] sm:-left-10 sm:size-14" />
        <Heart className="absolute -right-3 top-16 size-7 rotate-12 text-lilac-200/90 blur-[1px] sm:-right-8 sm:size-10" />

        <figure className="relative rounded-[2rem] border border-white/80 bg-white/55 p-2.5 shadow-[0_40px_80px_-50px_rgba(61,32,71,0.6)] backdrop-blur-xl">
          <div className="rounded-[1.6rem] border border-dashed border-blush-200/90 px-6 py-8 text-center sm:px-10 sm:py-11">
            <Sparkle className="mx-auto size-4 text-blush-300" />

            <blockquote className="mt-5 font-display text-[clamp(1.35rem,3.4vw,1.85rem)] leading-[1.35] text-plum-800">
              “Of all the places I could have built,
              <br className="hidden sm:block" /> I wanted one that was only
              ours.”
            </blockquote>

            <figcaption className="mt-7 flex items-center justify-center gap-3 text-[10px] uppercase tracking-[0.26em] text-plum-500">
              <span className="h-px w-8 bg-blush-200" />
              Me to U
              <Heart className="size-2.5 text-blush-400" />
              welcome home
              <span className="h-px w-8 bg-lilac-200" />
            </figcaption>
          </div>
        </figure>
      </div>
    </section>
  );
}
