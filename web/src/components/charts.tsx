import { useState } from "react";

/**
 * Small SVG charts. Colors come from the validated categorical slots (--series-1..4) in fixed order.
 * Marks: 4px rounded data-ends on the baseline, 2px lines, 2px surface gaps, hover tooltips,
 * a legend for two or more series. Text uses text colors, never series colors.
 */
export interface Series { name: string; values: number[] }
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];
const fmtDefault = (v: number) => new Intl.NumberFormat(undefined, { notation: Math.abs(v) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="legend" style={{ marginBottom: 8 }}>
      {series.map((s, i) => (
        <span key={s.name}>
          <i style={{ background: SERIES[i % 4] }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

export function BarChart({ labels, series, height = 220, format = fmtDefault, unit = "" }: { labels: string[]; series: Series[]; height?: number; format?: (v: number) => string; unit?: string }) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const W = 640, H = height, padL = 44, padB = 26, padT = 10;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const groupW = (W - padL) / Math.max(labels.length, 1);
  const barW = Math.max(4, Math.min(28, (groupW - 10) / series.length - 2));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const ticks = [0, max / 2, max];
  return (
    <div className="chart-wrap">
      <Legend series={series} />
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Bar chart: ${series.map((s) => s.name).join(", ")}`} onMouseLeave={() => setTip(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={padL} x2={W} y1={y(t)} y2={y(t)} strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => {
          const gx = padL + i * groupW + (groupW - series.length * (barW + 2)) / 2;
          return (
            <g key={l + i}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                const top = y(v), base = y(0), h = Math.max(0, base - top);
                const x = gx + si * (barW + 2);
                const r = Math.min(4, h, barW / 2);
                const d = h <= 0 ? "" : `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${base} Z`;
                return (
                  <g key={s.name}>
                    {d && <path d={d} fill={SERIES[si % 4]} />}
                    <rect x={x - 2} y={padT} width={barW + 4} height={H - padT - padB} fill="transparent"
                      onMouseEnter={() => setTip({ x: ((x + barW / 2) / W) * 100, y: (top / H) * 100, text: `${l}${series.length > 1 ? ` · ${s.name}` : ""}: ${format(v)}${unit}` })} />
                  </g>
                );
              })}
              {(labels.length <= 12 || i % Math.ceil(labels.length / 12) === 0) && (
                <text x={padL + i * groupW + groupW / 2} y={H - 8} textAnchor="middle">{l}</text>
              )}
            </g>
          );
        })}
      </svg>
      {tip && <div className="chart-tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>{tip.text}</div>}
    </div>
  );
}

export function LineChart({ labels, series, height = 220, format = fmtDefault, unit = "" }: { labels: string[]; series: Series[]; height?: number; format?: (v: number) => string; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, padL = 44, padB = 26, padT = 10, padR = 10;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const n = Math.max(labels.length, 2);
  const x = (i: number) => padL + ((W - padL - padR) * i) / (n - 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  return (
    <div className="chart-wrap">
      <Legend series={series} />
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Line chart: ${series.map((s) => s.name).join(", ")}`}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(labels.length - 1, Math.round(((px - padL) / (W - padL - padR)) * (n - 1)))));
        }}
        onMouseLeave={() => setHover(null)}>
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line className="grid-line" x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{format(t)}</text>
          </g>
        ))}
        {series.map((s, si) => (
          <path key={s.name} d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} fill="none" stroke={SERIES[si % 4]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {labels.map((l, i) => (labels.length <= 10 || i % Math.ceil(labels.length / 8) === 0 || i === labels.length - 1) && (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{l}</text>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H - padB} stroke="var(--line-2)" />
            {series.map((s, si) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r={4.5} fill={SERIES[si % 4]} stroke="var(--chart-surface)" strokeWidth={2} />)}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(Math.max(...series.map((s) => s.values[hover] ?? 0))) / H) * 100}%` }}>
          <b>{labels[hover]}</b> {series.map((s) => `${series.length > 1 ? s.name + " " : ""}${format(s.values[hover] ?? 0)}${unit}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

export function Donut({ labels, values, size = 180, format = fmtDefault }: { labels: string[]; values: number[]; size?: number; format?: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  // fold anything past four slots into "Other" (never generate a fifth hue)
  let L = labels, V = values;
  if (labels.length > 4) {
    L = [...labels.slice(0, 3), "Other"];
    V = [...values.slice(0, 3), values.slice(3).reduce((a, b) => a + b, 0)];
  }
  const total = V.reduce((a, b) => a + b, 0) || 1;
  const R = size / 2, r = R * 0.62;
  let a0 = -Math.PI / 2;
  const arcs = V.map((v, i) => {
    const a1 = a0 + (v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a: number, rad: number) => `${R + rad * Math.cos(a)},${R + rad * Math.sin(a)}`;
    const d = v <= 0 ? "" : V.filter((x) => x > 0).length === 1 ? `M${R - R},${R} a${R},${R} 0 1,0 ${2 * R},0 a${R},${R} 0 1,0 ${-2 * R},0 M${R - r},${R} a${r},${r} 0 1,1 ${2 * r},0 a${r},${r} 0 1,1 ${-2 * r},0` : `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, r)} A${r},${r} 0 ${large} 0 ${p(a0, r)} Z`;
    a0 = a1;
    return d;
  });
  return (
    <div className="row gap-16 wrap">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Donut chart">
        {arcs.map((d, i) => d && <path key={i} d={d} fill={SERIES[i % 4]} fillRule="evenodd" stroke="var(--chart-surface)" strokeWidth={2} opacity={hover === null || hover === i ? 1 : 0.45} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />)}
        <text x={R} y={R - 2} textAnchor="middle" style={{ fontFamily: "var(--serif)", fontSize: 26, fill: "var(--ink)" }}>{format(hover === null ? total : V[hover])}</text>
        <text x={R} y={R + 16} textAnchor="middle" style={{ fontSize: 11, fill: "var(--muted)" }}>{hover === null ? "total" : L[hover]}</text>
      </svg>
      <div className="col gap-6 small">
        {L.map((l, i) => (
          <div key={l} className="row gap-6"><i style={{ width: 10, height: 10, borderRadius: 3, background: SERIES[i % 4], display: "inline-block" }} /><span className="grow">{l}</span><b>{format(V[i])}</b></div>
        ))}
      </div>
    </div>
  );
}

export function Sparkline({ values, width = 120, height = 32 }: { values: number[]; width?: number; height?: number }) {
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * (width - 4) + 2},${height - 3 - (v / max) * (height - 8)}`);
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {pts.length > 0 && <circle cx={pts[pts.length - 1].split(",")[0]} cy={pts[pts.length - 1].split(",")[1]} r={3} fill="var(--series-1)" stroke="var(--chart-surface)" strokeWidth={1.5} />}
    </svg>
  );
}

/** Render a report's chart spec. */
export function ChartSpec({ chart }: { chart: { type: "bar" | "line" | "donut"; title: string; labels: string[]; series: Series[]; unit?: string } }) {
  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>{chart.title}</div>
      {chart.type === "donut" ? <Donut labels={chart.labels} values={chart.series[0]?.values ?? []} /> : chart.type === "line" ? <LineChart labels={chart.labels} series={chart.series} unit={chart.unit} /> : <BarChart labels={chart.labels} series={chart.series} unit={chart.unit} />}
    </div>
  );
}
