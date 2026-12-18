import { Check, Info } from "./Icons";

const tones = {
  success:
    "border-white/80 bg-gradient-to-br from-blush-50/90 to-lilac-50/80 text-plum-600",
  info: "border-lilac-200/80 bg-lilac-50/70 text-plum-600",
  error: "border-blush-300/80 bg-blush-50/80 text-plum-700",
};

const iconTones = {
  success: "text-blush-500",
  info: "text-lilac-500",
  error: "text-blush-600",
};

export default function Notice({ tone = "info", className = "", children }) {
  const Icon = tone === "success" ? Check : Info;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-[12px] leading-relaxed ${tones[tone]} ${className}`}
    >
      <Icon className={`mt-0.5 size-3.5 shrink-0 ${iconTones[tone]}`} />
      <div>{children}</div>
    </div>
  );
}
