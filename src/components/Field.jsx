import { useId, useState } from "react";
import { Eye, EyeOff, Info } from "./Icons";

export default function Field({
  label,
  error,
  hint,
  labelAction,
  icon: Icon,
  type = "text",
  showToggle = false,
  className = "",
  ...props
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  const inputType = showToggle ? (visible ? "text" : "password") : type;
  const describedBy =
    [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className="text-[12.5px] font-medium tracking-[0.01em] text-plum-700"
        >
          {label}
        </label>
        {labelAction ??
          (hint ? (
            <span id={`${id}-hint`} className="text-[11px] text-plum-400">
              {hint}
            </span>
          ) : null)}
      </div>

      <div className="group relative mt-2">
        {Icon ? (
          <Icon className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-plum-300 transition-colors duration-200 group-focus-within:text-plum-500" />
        ) : null}

        <input
          id={id}
          type={inputType}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full rounded-2xl border bg-white/70 py-3 text-[15px] text-plum-900 caret-blush-500 shadow-[inset_0_1px_2px_rgba(61,32,71,0.04)] outline-none transition duration-200 placeholder:text-plum-300 focus:bg-white ${
            Icon ? "pl-11" : "pl-4"
          } ${showToggle ? "pr-12" : "pr-4"} ${
            error
              ? "border-blush-400 focus:border-blush-500 focus:ring-4 focus:ring-blush-200/60"
              : "border-plum-900/10 hover:border-plum-900/20 focus:border-lilac-400 focus:ring-4 focus:ring-lilac-200/50"
          }`}
          {...props}
        />

        {showToggle ? (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            className="absolute right-2.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-plum-400 transition-colors duration-200 hover:bg-white hover:text-plum-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
          >
            {visible ? (
              <EyeOff className="size-[1.05rem]" />
            ) : (
              <Eye className="size-[1.05rem]" />
            )}
          </button>
        ) : null}
      </div>

      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-2 flex items-start gap-1.5 text-[12px] leading-snug text-blush-600"
        >
          <Info className="mt-px size-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
