import Button from "../../components/Button";
import { ArrowRight, Heart, Lock, Sparkle, Users } from "../../components/Icons";

export default function WelcomeStep({ name, onBegin }) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/80 to-lilac-50/70 px-4 py-4">
        <p className="text-[13.5px] leading-relaxed text-plum-600">
          {name ? `Hello, ${name}.` : "Hello."} You are about to make a quiet
          corner of the internet that belongs to two people — and no one else.
        </p>
      </div>

      <ul className="space-y-2.5">
        {[
          {
            icon: Sparkle,
            text: "A profile that feels like you, not a form.",
          },
          {
            icon: Users,
            text: "One private space, shared with exactly one person.",
          },
          {
            icon: Lock,
            text: "A one-time invite that only your partner can use.",
          },
        ].map((item) => (
          <li
            key={item.text}
            className="flex items-start gap-3 rounded-2xl border border-plum-900/[0.05] bg-white/35 px-3.5 py-3"
          >
            <item.icon className="mt-0.5 size-4 shrink-0 text-blush-500" />
            <span className="text-[12px] leading-relaxed text-plum-600">
              {item.text}
            </span>
          </li>
        ))}
      </ul>

      <Button onClick={onBegin} size="lg" className="w-full">
        Begin
        <ArrowRight className="size-4" />
      </Button>

      <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-plum-400">
        <Heart className="size-3 text-blush-400" />
        It only takes a minute. You can come back to this later.
      </p>
    </div>
  );
}
