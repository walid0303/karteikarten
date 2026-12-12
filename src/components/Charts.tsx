/** Leichtgewichtige SVG-Diagramme (ohne Bibliothek). */
import { useState } from 'react';

export interface BarDatum {
  key: string;
  /** Achsenbeschriftung (kurz, z. B. „Mo“). */
  label: string;
  value: number;
  /** Text für Tooltip/Tabelle, z. B. „Mo, 5. Mai: 23 Wiederholungen“. */
  detail: string;
  highlight?: boolean;
}

/**
 * Einfaches Säulendiagramm (eine Serie, Akzentfarbe).
 * Tippen/Hovern zeigt den genauen Wert; Werte für heute und das Maximum stehen direkt dran.
 */
export function BarChart({
  data,
  height = 140,
  unitLabel,
}: {
  data: BarDatum[];
  height?: number;
  unitLabel: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const maxIdx = data.findIndex((d) => d.value === max && d.value > 0);
  const n = data.length;
  const gap = n > 14 ? 2 : 6;
  const w = 100 / n;
  const plotH = height - 20;
  const shown = active !== null ? data[active] : null;

  return (
    <figure className="relative">
      <div className="mb-1 h-5 truncate text-[13px] text-muted" aria-live="polite">
        {shown ? shown.detail : 'Antippen für Details'}
      </div>
      <svg
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        className="block w-full overflow-visible"
        style={{ height }}
        role="img"
        aria-label={`Säulendiagramm: ${unitLabel}`}
        onPointerLeave={() => setActive(null)}
      >
        {/* Grundlinie */}
        <line
          x1="0"
          x2="100"
          y1={plotH}
          y2={plotH}
          stroke="var(--line)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {data.map((d, i) => {
          const h = d.value ? Math.max(3, (d.value / max) * (plotH - 14)) : 0;
          const x = i * w;
          const isActive = active === i;
          return (
            <g key={d.key} onPointerEnter={() => setActive(i)} onClick={() => setActive(i)}>
              {/* Trefferfläche größer als der Balken */}
              <rect x={x} y={0} width={w} height={height} fill="transparent" />
              {h > 0 && (
                <path
                  d={roundedTop(x + gap / 10, plotH - h, w - gap / 5, h, 1.2)}
                  fill="var(--accent)"
                  opacity={active === null || isActive ? (d.highlight || isActive ? 1 : 0.55) : 0.3}
                />
              )}
            </g>
          );
        })}
      </svg>
      {/* Direkte Werte (nur heute + Maximum) und Achsenbeschriftung als HTML, damit der Text nicht verzerrt */}
      <div className="pointer-events-none absolute inset-x-0" style={{ top: 26 }}>
        {data.map((d, i) => {
          if (!(d.highlight || i === maxIdx) || !d.value) return null;
          const h = Math.max(3, (d.value / max) * (plotH - 14));
          return (
            <span
              key={d.key}
              className="absolute -translate-x-1/2 text-[11px] font-semibold tabular-nums text-fg"
              style={{ left: `${(i + 0.5) * w}%`, top: plotH - h - 15 }}
            >
              {d.value}
            </span>
          );
        })}
      </div>
      <div className="mt-1 flex">
        {data.map((d, i) => (
          <span
            key={d.key}
            className={`flex-1 text-center text-[11px] ${d.highlight ? 'font-semibold text-fg' : 'text-muted'}`}
          >
            {n <= 14 || i % 5 === 0 || i === n - 1 ? d.label : ''}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{unitLabel}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <td>{d.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Pfad für einen Balken mit abgerundeten oberen Ecken (unten bündig an der Grundlinie). */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export interface StackSegment {
  label: string;
  value: number;
  color: string;
}

/** Horizontal gestapelter Balken mit 2-px-Lücken zwischen den Segmenten. */
export function StackedBar({ segments, label }: { segments: StackSegment[]; label: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div
      className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full"
      role="img"
      aria-label={`${label}: ${segments.map((s) => `${s.value} ${s.label}`).join(', ')}`}
    >
      {total === 0 ? (
        <div className="h-full flex-1 bg-surface-2" />
      ) : (
        segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <div
              key={s.label}
              className="h-full"
              style={{ flexGrow: s.value, flexBasis: 0, background: s.color }}
              title={`${s.label}: ${s.value}`}
            />
          ))
      )}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
