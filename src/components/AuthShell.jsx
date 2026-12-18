import { HeartMark } from "./Logo";
import { Lock } from "./Icons";

export default function AuthShell({
  eyebrow,
  title,
  subtitle,
  width = "max-w-md",
  securityNote = "Your password is sent securely to Supabase Auth and never stored by Me to U.",
  children,
}) {
  return (
    <main className="flex-1 px-3 pb-14 pt-28 sm:px-6 sm:pb-20 sm:pt-32">
      <div className={`reveal mx-auto w-full ${width}`}>
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-5 -z-10 rounded-[3rem] bg-[radial-gradient(70%_70%_at_50%_50%,rgba(243,188,212,0.3),rgba(207,192,247,0.2)_55%,transparent_80%)] blur-2xl"
          />

          <div className="rounded-[2rem] sm:border sm:border-white/80 sm:bg-white/60 sm:p-2 sm:shadow-[0_40px_80px_-50px_rgba(61,32,71,0.6)] sm:backdrop-blur-xl">
            <div className="rounded-[1.65rem] border border-white/80 bg-white/60 px-4 py-8 shadow-[0_40px_80px_-50px_rgba(61,32,71,0.6)] backdrop-blur-xl sm:border-white/70 sm:bg-white/35 sm:px-9 sm:py-10 sm:shadow-none sm:backdrop-blur-none">
              <div className="text-center">
                <HeartMark className="mx-auto size-11 rounded-[15px]" />

                <p className="mt-4 text-[10px] font-medium uppercase tracking-[0.24em] text-plum-500">
                  {eyebrow}
                </p>

                <h1 className="mt-2 font-display text-[clamp(2rem,5.5vw,2.6rem)] font-light leading-[1.1] tracking-[-0.01em] text-plum-900">
                  {title}
                </h1>

                <p className="mx-auto mt-2.5 max-w-[22rem] text-pretty text-[13.5px] leading-relaxed text-plum-500">
                  {subtitle}
                </p>
              </div>

              <div className="mt-7">{children}</div>

              {securityNote ? (
                <p className="mt-7 flex items-start gap-2 border-t border-plum-900/[0.06] pt-5 text-[11.5px] leading-relaxed text-plum-500">
                  <Lock className="mt-px size-3.5 shrink-0 text-plum-400" />
                  <span>{securityNote}</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
