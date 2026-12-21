import { useId } from "react";
import { Link } from "../router";

export function HeartMark({ className = "" }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  return (
    <span
      className={`relative grid shrink-0 place-items-center bg-gradient-to-br from-white via-white to-blush-100 shadow-[0_8px_18px_-10px_rgba(193,78,125,0.7)] ring-1 ring-white/90 ${className}`}
    >
      <span
        aria-hidden="true"
        className="soft-pulse absolute inset-0 rounded-[inherit] bg-blush-200/60 blur-md"
      />
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="relative size-[1.15rem] sm:size-5"
      >
        <defs>
          <linearGradient
            id={`${uid}-left`}
            x1="3"
            y1="4"
            x2="12"
            y2="21"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#f3bcd4" />
            <stop offset="1" stopColor="#c14e7d" />
          </linearGradient>
          <linearGradient
            id={`${uid}-right`}
            x1="12"
            y1="4"
            x2="21"
            y2="21"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#cfc0f7" />
            <stop offset="1" stopColor="#7d63cf" />
          </linearGradient>
        </defs>
        <path
          d="M12 21C12 21 3 15.4 3 9.5 3 6.4 5.5 4 8.5 4c1.7 0 3 .9 3.5 2.2Z"
          fill={`url(#${uid}-left)`}
        />
        <path
          d="M12 21V6.2C12.5 4.9 13.8 4 15.5 4 18.5 4 21 6.4 21 9.5 21 15.4 12 21 12 21Z"
          fill={`url(#${uid}-right)`}
        />
        <path
          d="M12 6.2V21"
          stroke="#fff"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.75"
        />
      </svg>
    </span>
  );
}

export default function Logo() {
  return (
    <Link
      to="/"
      aria-label="Me to U — home"
      className="group flex shrink-0 items-center gap-2.5 rounded-full pr-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lilac-400 max-[379px]:gap-2"
    >
      <HeartMark className="size-9 rounded-[14px] max-[379px]:size-8 max-[379px]:rounded-[13px] sm:size-10" />

      <span className="whitespace-nowrap font-display text-[1.4rem] leading-none tracking-[-0.01em] text-plum-900 max-[379px]:text-[1.2rem] sm:text-[1.6rem]">
        Me <span className="text-blush-600 italic">to</span> U
      </span>
    </Link>
  );
}
