const base =
  "group inline-flex select-none items-center justify-center gap-2 rounded-full font-medium tracking-[0.01em] transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-60";

const variants = {
  primary:
    "bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] text-white shadow-[0_16px_34px_-16px_rgba(146,74,138,0.75)] hover:-translate-y-0.5 hover:shadow-[0_22px_42px_-18px_rgba(146,74,138,0.85)] hover:brightness-[1.05]",
  ghost:
    "border border-plum-900/10 bg-white/60 text-plum-800 shadow-[0_10px_26px_-24px_rgba(61,32,71,0.9)] backdrop-blur-md hover:-translate-y-0.5 hover:border-blush-300 hover:bg-white/85 hover:text-plum-900",
  quiet: "text-plum-600 hover:bg-white/60 hover:text-plum-900",
};

const sizes = {
  md: "h-11 px-5 text-sm",
  lg: "h-[3.25rem] px-7 text-[15px]",
};

export default function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}) {
  return (
    <button
      type="button"
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
