import { passwordStrength } from "../lib/validation";

export default function PasswordStrength({ password }) {
  const { score, label, hint } = passwordStrength(password);

  if (!password) return null;

  return (
    <div className="mt-2.5" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                step <= score
                  ? "bg-[linear-gradient(90deg,#e894b8,#9575dd)]"
                  : "bg-plum-900/10"
              }`}
            />
          ))}
        </div>
        <span className="w-16 text-right text-[11px] font-medium tracking-[0.02em] text-plum-500">
          {label}
        </span>
      </div>
      <p className="mt-1.5 text-[11px] text-plum-400">{hint}</p>
    </div>
  );
}
