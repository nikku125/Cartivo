export default function ProductDetailLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-6 h-4 w-56 animate-pulse rounded bg-slate-200" />
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="aspect-square animate-pulse rounded-3xl bg-slate-200 lg:col-span-6" />
        <div className="space-y-4 lg:col-span-6">
          <div className="h-5 w-28 animate-pulse rounded-full bg-slate-200" />
          <div className="h-10 w-3/4 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-8 w-36 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-20 w-full animate-pulse rounded-xl bg-slate-200" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200" />
        </div>
      </div>
    </div>
  );
}
