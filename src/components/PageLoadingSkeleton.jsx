export default function PageLoadingSkeleton({ title = "Loading..." }) {
  return (
    <div className="min-h-screen bg-background-gray flex flex-col">
      {/* Top header bar placeholder */}
      <div className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-slate-200 animate-pulse" />
          <div className="h-4 w-40 rounded bg-slate-200 animate-pulse" />
        </div>
        <div className="h-4 w-32 rounded bg-slate-200 animate-pulse" />
      </div>

      {/* Main content area */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              {title}
            </div>
            <div className="h-7 w-56 rounded-lg bg-slate-200 animate-pulse" />
          </div>
          <div className="h-9 w-28 rounded-xl bg-slate-200 animate-pulse" />
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm"
            >
              <div className="h-3 w-24 rounded bg-slate-200 animate-pulse" />
              <div className="h-7 w-32 rounded bg-slate-200 animate-pulse" />
              <div className="h-3 w-20 rounded bg-slate-100 animate-pulse" />
            </div>
          ))}
        </div>

        {/* Table skeleton */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div className="h-9 w-64 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-9 w-36 rounded-xl bg-slate-100 animate-pulse" />
          </div>
          <div className="space-y-3 pt-2">
            {[1, 2, 3, 4, 5, 6].map((row) => (
              <div
                key={row}
                className="h-10 w-full rounded-lg bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
