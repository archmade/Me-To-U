import { useCallback, useEffect, useState } from "react";
import Avatar from "../../components/Avatar";
import Button from "../../components/Button";
import Notice from "../../components/Notice";
import { ArrowRight, Heart, Sparkle } from "../../components/Icons";

export default function ConnectedStep({ couple, user, onContinue }) {
  const [seconds, setSeconds] = useState(5);

  const members = couple?.members || [];
  const me = members.find((member) => member.user_id === user?.id);
  const partner = members.find((member) => member.user_id !== user?.id);

  const continueToDashboard = useCallback(() => onContinue(), [onContinue]);

  useEffect(() => {
    if (seconds <= 0) {
      continueToDashboard();
      return;
    }

    const timer = window.setTimeout(
      () => setSeconds((current) => current - 1),
      1000
    );

    return () => window.clearTimeout(timer);
  }, [seconds, continueToDashboard]);

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-[1.5rem] border border-white/80 bg-gradient-to-br from-blush-50/90 via-white/70 to-lilac-50/80 px-5 py-6 text-center shadow-[0_22px_50px_-42px_rgba(61,32,71,0.7)]">
        <Sparkle className="absolute right-5 top-5 size-4 text-lilac-300" />
        <Heart className="absolute bottom-6 left-5 size-3.5 text-blush-300" />

        <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-blush-600">
          Connected
        </p>

        <div className="mt-5 flex items-center justify-center gap-2 sm:gap-3">
          <div className="min-w-0 text-right">
            <Avatar
              src={me?.avatar_url}
              name={me?.display_name || me?.username}
              className="ml-auto size-16 rounded-[1.35rem]"
              textClassName="text-lg"
            />
            <p className="mt-2 max-w-[7.5rem] truncate text-[12px] font-medium text-plum-800">
              {me?.display_name || me?.username || "You"}
            </p>
            <p className="text-[10px] text-plum-400">You</p>
          </div>

          <span className="soft-pulse grid size-9 shrink-0 place-items-center rounded-full bg-white/80 shadow-sm ring-1 ring-white">
            <Heart className="size-4 text-blush-500" />
          </span>

          <div className="min-w-0 text-left">
            <Avatar
              src={partner?.avatar_url}
              name={partner?.display_name || partner?.username}
              className="size-16 rounded-[1.35rem]"
              textClassName="text-lg"
            />
            <p className="mt-2 max-w-[7.5rem] truncate text-[12px] font-medium text-plum-800">
              {partner?.display_name || partner?.username || "Your person"}
            </p>
            <p className="text-[10px] text-plum-400">Your person</p>
          </div>
        </div>

        <p className="mx-auto mt-5 max-w-[20rem] font-display text-[1.7rem] font-light leading-tight text-plum-900">
          Two names. One little world.
        </p>
        <p className="mx-auto mt-1.5 max-w-[20rem] text-[12px] leading-relaxed text-plum-500">
          {couple?.name || "Your private space"} is complete. No one else can
          join it now.
        </p>
      </div>

      <Notice tone="success">
        The invitation has been used and retired. It can never add a third
        person.
      </Notice>

      <Button onClick={continueToDashboard} size="lg" className="w-full">
        Step inside now
        <ArrowRight className="size-4" />
      </Button>

      <p aria-live="polite" className="text-center text-[11px] text-plum-400">
        Taking you to your dashboard in {Math.max(seconds, 0)}s
      </p>
    </div>
  );
}
