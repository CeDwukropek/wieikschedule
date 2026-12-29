// Shown over the empty grid while the first plan loads, so an empty week is never mistaken for "no classes".
// Fixed placeholder tiles (no data needed); the shimmer stops for people who prefer less motion.
const TILES = [
  [0, 14, 15], [1, 14, 15], [2, 5, 15], [3, 38, 15], [4, 22, 15],
  [0, 31, 15], [2, 47, 13], [4, 56, 15], [1, 63, 13],
];

export default function PlanSkeleton({ days = 5 }) {
  return (
    <div className="plan-skeleton">
      <p className="sr-only" role="status">Wczytywanie planu…</p>
      <div className="plan-skeleton-grid" aria-hidden="true" style={{ "--days": days }}>
        {TILES.filter(([day]) => day < days).map(([day, top, height], index) => (
          <span key={index} className="skeleton-block"
            style={{ gridColumn: day + 1, top: `${top}%`, height: `${height}%`, animationDelay: `${(index % 4) * 120}ms` }} />
        ))}
      </div>
    </div>
  );
}

// Placeholder rows for a page whose code is still downloading (Ustawienia).
export function PageSkeleton({ label = "Wczytywanie…", rows = 5 }) {
  return (
    <div className="page-skeleton">
      <p className="sr-only" role="status">{label}</p>
      <span className="skeleton-block skeleton-title" aria-hidden="true" />
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="skeleton-block skeleton-row" aria-hidden="true" style={{ animationDelay: `${index * 80}ms` }} />
      ))}
    </div>
  );
}
