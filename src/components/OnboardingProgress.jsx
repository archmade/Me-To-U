import { Check } from "./Icons";

const STEPS = [
  { id: "welcome", label: "Hello" },
  { id: "profile", label: "You" },
  { id: "space", label: "Space" },
  { id: "invite", label: "Invite" },
  { id: "connected", label: "Together" },
];

export default function OnboardingProgress({ step }) {
  const currentIndex = Math.max(
    0,
    STEPS.findIndex((item) => item.id === step)
  );

  return (
    <div
      aria-label={`Onboarding step ${currentIndex + 1} of ${STEPS.length}`}
      className="mb-5 flex items-center justify-center gap-1.5 sm:gap-2.5"
    >
      {STEPS.map((item, index) => {
        const complete = index < currentIndex;
        const current = index === currentIndex;

        return (
          <div key={item.id} className="flex items-center gap-1.5 sm:gap-2.5">
            <div className="flex items-center gap-1.5">
              <span
                className={`grid size-5 place-items-center rounded-full text-[9px] font-semibold transition-colors ${
                  complete
                    ? "bg-blush-500 text-white"
                    : current
                      ? "bg-white text-blush-600 ring-1 ring-blush-300"
                      : "bg-white/50 text-plum-300 ring-1 ring-plum-900/[0.06]"
                }`}
              >
                {complete ? (
                  <Check className="size-3" />
                ) : (
                  index + 1
                )}
              </span>
              <span
                className={`hidden text-[9.5px] font-medium uppercase tracking-[0.16em] sm:inline ${
                  current ? "text-plum-700" : "text-plum-400"
                }`}
              >
                {item.label}
              </span>
            </div>

            {index < STEPS.length - 1 ? (
              <span
                aria-hidden="true"
                className={`h-px w-3 transition-colors sm:w-5 ${
                  complete ? "bg-blush-300" : "bg-plum-900/[0.08]"
                }`}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
