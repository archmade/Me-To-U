export default function Backdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-20 overflow-hidden"
    >
      <div className="absolute inset-0 bg-[radial-gradient(125%_95%_at_50%_-12%,#ffffff_0%,#fdf1f8_36%,#f5f0ff_70%,#fdf8fc_100%)]" />

      <div className="absolute -left-40 top-10 size-[34rem] rounded-full bg-blush-200/45 blur-[110px]" />
      <div className="absolute -right-44 top-0 size-[38rem] rounded-full bg-lilac-200/55 blur-[120px]" />
      <div className="absolute bottom-[-15rem] left-1/2 h-[30rem] w-[46rem] -translate-x-1/2 rounded-full bg-blush-100/70 blur-[130px]" />
      <div className="absolute right-[12%] top-[42%] size-56 rounded-full bg-lilac-100/60 blur-[90px]" />

      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent" />
    </div>
  );
}
