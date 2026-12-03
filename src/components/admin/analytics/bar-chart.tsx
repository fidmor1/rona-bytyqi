/** Dependency-free bar chart (CSS). Each bar shows its exact value on hover / focus. */
export function BarChart({ points, format, caption }: {
  points: { label: string; value: number; hint?: string }[];
  format: (v: number) => string;
  caption: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const step = Math.max(1, Math.ceil(points.length / 8));
  return (
    <figure>
      <div className="flex h-48 items-end gap-[2px] border-b border-l border-line pl-1" role="img" aria-label={caption}>
        {points.map((p) => (
          <div key={p.label} className="group relative flex h-full min-w-[3px] flex-1 items-end" tabIndex={0} aria-label={`${p.label}: ${format(p.value)}`}>
            <div
              className="w-full rounded-t-[2px] bg-ink/80 transition-colors group-hover:bg-gold group-focus:bg-gold"
              style={{ height: `${p.value === 0 ? 0 : Math.max(2, (p.value / max) * 100)}%` }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-sm bg-ink px-2 py-1 text-[11px] text-white group-hover:block group-focus:block">
              {p.label}: {format(p.value)}{p.hint ? ` · ${p.hint}` : ""}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] pl-1 text-[10px] text-stone">
        {points.map((p, i) => (
          <div key={p.label} className="min-w-[3px] flex-1 overflow-visible whitespace-nowrap">{i % step === 0 ? (p.label.length > 7 ? p.label.slice(5) : p.label) : ""}</div>
        ))}
      </div>
      <figcaption className="mt-2 text-xs text-stone">{caption} · peak {format(max)}</figcaption>
    </figure>
  );
}

/** Horizontal share bars for ranked lists. */
export function ShareList({ rows, format }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="text-sm text-stone">No data for this period.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">{r.label}</span>
            <span className="whitespace-nowrap tabular-nums">{format(r.value)}{r.sub ? <span className="ml-2 text-xs text-stone">{r.sub}</span> : null}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-porcelain">
            <div className="h-1.5 rounded-full bg-gold" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
