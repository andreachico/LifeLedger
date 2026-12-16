export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="h-12 w-64 animate-pulse rounded-xl bg-amber-900/10" />
      <div className="h-32 animate-pulse rounded-2xl border border-amber-900/10 bg-white/70" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-2xl bg-white/70" />
        <div className="h-28 animate-pulse rounded-2xl bg-white/70" />
        <div className="h-28 animate-pulse rounded-2xl bg-white/70" />
      </div>
    </main>
  );
}
