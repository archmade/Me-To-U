const HEART_PATH =
  "M12 21C12 21 3 15.4 3 9.5 3 6.4 5.5 4 8.5 4c1.7 0 3 .9 3.5 2.2C12.5 4.9 13.8 4 15.5 4 18.5 4 21 6.4 21 9.5 21 15.4 12 21 12 21Z";

// Hand-tuned rather than random so the composition stays balanced
// and identical on every render.
const HEARTS = [
  { left: 4, size: 18, duration: 27, delay: -3, drift: 34, peak: 0.34, tone: "text-blush-300" },
  { left: 11, size: 11, duration: 21, delay: -14, drift: -26, peak: 0.42, tone: "text-lilac-300" },
  { left: 18, size: 26, duration: 33, delay: -7, drift: 52, peak: 0.28, tone: "text-blush-200" },
  { left: 26, size: 13, duration: 24, delay: -18, drift: -44, peak: 0.4, tone: "text-blush-400" },
  { left: 33, size: 20, duration: 30, delay: -11, drift: 38, peak: 0.3, tone: "text-lilac-300" },
  { left: 41, size: 9, duration: 19, delay: -5, drift: 22, peak: 0.46, tone: "text-blush-300" },
  { left: 48, size: 30, duration: 36, delay: -22, drift: -50, peak: 0.24, tone: "text-blush-200" },
  { left: 56, size: 12, duration: 23, delay: -9, drift: 40, peak: 0.42, tone: "text-lilac-400" },
  { left: 63, size: 22, duration: 29, delay: -16, drift: -32, peak: 0.3, tone: "text-blush-300" },
  { left: 70, size: 14, duration: 25, delay: -2, drift: 48, peak: 0.38, tone: "text-lilac-300" },
  { left: 77, size: 27, duration: 34, delay: -20, drift: -40, peak: 0.26, tone: "text-blush-200" },
  { left: 84, size: 10, duration: 20, delay: -12, drift: 26, peak: 0.44, tone: "text-blush-400" },
  { left: 90, size: 19, duration: 31, delay: -6, drift: -36, peak: 0.32, tone: "text-lilac-300" },
  { left: 96, size: 24, duration: 35, delay: -24, drift: 30, peak: 0.26, tone: "text-blush-300" },
];

export default function FloatingHearts() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {HEARTS.map((heart, index) => (
        <svg
          key={index}
          viewBox="0 0 24 24"
          width={heart.size}
          height={heart.size}
          fill="currentColor"
          className={`heart ${heart.tone}`}
          style={{
            left: `${heart.left}%`,
            animationDuration: `${heart.duration}s`,
            animationDelay: `${heart.delay}s`,
            "--heart-drift": `${heart.drift}px`,
            "--heart-peak": heart.peak,
          }}
        >
          <path d={HEART_PATH} />
        </svg>
      ))}
    </div>
  );
}
