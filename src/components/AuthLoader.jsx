import { HeartMark } from "./Logo";

export default function AuthLoader({ label = "Opening your little world…" }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 pb-16 pt-28">
      <div className="reveal flex flex-col items-center gap-4 text-center">
        <HeartMark className="size-12 rounded-[16px]" />
        <p
          role="status"
          className="text-[10.5px] font-medium uppercase tracking-[0.24em] text-plum-500"
        >
          {label}
        </p>
      </div>
    </main>
  );
}
