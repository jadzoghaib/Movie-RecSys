'use client'

/* Hand-rolled SVG charts, tuned to the CineMatch dark surface (#0a0a0c).
 *
 * Method notes (kept deliberately boring & consistent):
 * - thin marks: bars ≤ 24px with a 4px rounded data-end, square at baseline
 * - lines 2px round-capped; end markers r=4.5 with a 2px surface ring
 * - area fills are a ~10% wash, never a block
 * - grid/axes: solid hairlines one step off the surface; text wears text
 *   tokens (zinc), never the series color
 * - every chart: hover tooltip + a <details> table twin (values never gated)
 * - categorical palette (validated for CVD + contrast on #0a0a0c):
 *   red #e50914 · blue #3f8cff · amber #c27803 · teal #0d9488
 */

import { useMemo, useRef, useState, type ReactNode } from 'react'

export const SERIES = ['#e50914', '#3f8cff', '#c27803', '#0d9488']
export const SURFACE = '#0a0a0c'
const GRID = 'rgba(255,255,255,0.07)'
const TICK = '#71717a'   // zinc-500 — text token, not a series color

const fmt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M`
  : n >= 10_000 ? `${Math.round(n / 1000)}K`
  : n >= 1000 ? `${(n / 1000).toFixed(1)}K`
  : `${Math.round(n * 100) / 100}`

/* ---------- shared card + table twin ---------- */
export function ChartCard({ title, sub, children, table }: {
  title: string; sub?: string; children: ReactNode
  table?: { head: string[]; rows: (string | number)[][] }
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h3 className="text-sm font-bold text-white">{title}</h3>
      {sub && <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">{sub}</p>}
      <div className="mt-4">{children}</div>
      {table && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[11px] text-zinc-500 transition hover:text-zinc-300">View as table</summary>
          <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-white/10">
            <table className="w-full text-[11px] tabular-nums">
              <thead className="bg-white/5 text-left text-zinc-400">
                <tr>{table.head.map((h) => <th key={h} className="px-2.5 py-1.5 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody className="text-zinc-300">
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-white/5">
                    {r.map((c, j) => <td key={j} className="px-2.5 py-1">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  )
}

/* ---------- tooltip helper (per-container, clamped) ---------- */
function useTip() {
  const ref = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null)
  const show = (e: { clientX: number; clientY: number }, body: ReactNode) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    setTip({ x: Math.min(Math.max(e.clientX - r.left, 60), r.width - 60), y: e.clientY - r.top, body })
  }
  const hide = () => setTip(null)
  const node = tip ? (
    <div className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-lg border border-white/10 bg-[#15151c]/95 px-2.5 py-1.5 text-[11px] leading-snug text-zinc-200 shadow-xl backdrop-blur-sm"
      style={{ left: tip.x, top: Math.max(tip.y - 44, 0) }}>{tip.body}</div>
  ) : null
  return { ref, show, hide, node }
}

/* rounded-top column path: square at baseline, 4px rounded data-end */
function colPath(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`
}
/* rounded-right bar path for horizontal bars */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (w <= 0) return ''
  const rr = Math.min(r, h / 2, w)
  return `M${x},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} L${x},${y + h} Z`
}

function yTicks(max: number, n = 4): number[] {
  if (max <= 0) return [0]
  const raw = max / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = 0; v <= max + 1e-9; v += step) out.push(v)
  return out
}

/* ---------- vertical columns (single series — slot-1 hue) ---------- */
export function Bars({ data, color = SERIES[0], height = 200, unit = '' }: {
  data: { x: string; count: number }[]; color?: string; height?: number; unit?: string
}) {
  const { ref, show, hide, node } = useTip()
  const W = 640, H = height, padL = 44, padB = 22, padT = 8
  const max = Math.max(...data.map((d) => d.count), 1)
  const ticks = yTicks(max)
  const yMax = ticks[ticks.length - 1]
  const band = (W - padL - 8) / data.length
  const bw = Math.min(24, band * 0.62)
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / yMax)
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - 4} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill={TICK} className="tabular-nums">{fmt(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const bx = padL + band * i + (band - bw) / 2
          const by = y(d.count)
          return (
            <g key={d.x}>
              <path d={colPath(bx, by, bw, H - padB - by)} fill={color} />
              <rect x={padL + band * i} y={padT} width={band} height={H - padT - padB} fill="transparent"
                onMouseMove={(e) => show(e, <><b>{d.x}</b> — {d.count.toLocaleString()}{unit}</>)} onMouseLeave={hide} />
              <text x={bx + bw / 2} y={H - padB + 13} textAnchor="middle" fontSize={10} fill={TICK}>{d.x}</text>
            </g>
          )
        })}
      </svg>
      {node}
    </div>
  )
}

/* ---------- horizontal bars (value at the tip) ---------- */
export function HBars({ data, color = SERIES[0], max: maxIn, valueFmt }: {
  data: { label: string; value: number }[]; color?: string; max?: number
  valueFmt?: (v: number) => string
}) {
  const { ref, show, hide, node } = useTip()
  const W = 640, rowH = 26, padL = 96, padR = 52
  const H = data.length * rowH + 6
  const max = maxIn ?? Math.max(...data.map((d) => d.value), 1)
  const vf = valueFmt ?? ((v: number) => v.toLocaleString())
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {data.map((d, i) => {
          const yy = 3 + rowH * i
          const bw = Math.max(2, (W - padL - padR) * (d.value / max))
          return (
            <g key={d.label} onMouseMove={(e) => show(e, <><b>{d.label}</b> — {vf(d.value)}</>)} onMouseLeave={hide}>
              <rect x={0} y={yy} width={W} height={rowH} fill="transparent" />
              <text x={padL - 8} y={yy + rowH / 2 + 3.5} textAnchor="end" fontSize={11} fill="#a1a1aa">{d.label}</text>
              <path d={barPath(padL, yy + (rowH - 14) / 2, bw, 14)} fill={color} />
              <text x={padL + bw + 6} y={yy + rowH / 2 + 3.5} fontSize={10.5} fill={TICK} className="tabular-nums">{vf(d.value)}</text>
            </g>
          )
        })}
      </svg>
      {node}
    </div>
  )
}

/* ---------- multi-series line (legend for ≥2 series; crosshair tooltip) ---------- */
export function Lines({ series, xLabels, height = 260, yLabel, colors = SERIES, yDomain }: {
  series: { label: string; values: number[] }[]
  xLabels: (string | number)[]
  height?: number; yLabel?: string; colors?: string[]
  yDomain?: [number, number]
}) {
  const { ref, show, hide, node } = useTip()
  const [hoverX, setHoverX] = useState<number | null>(null)
  const W = 640, H = height, padL = 40, padB = 24, padT = 10, padR = 14
  const all = series.flatMap((s) => s.values)
  const lo = yDomain ? yDomain[0] : Math.min(...all)
  const hi = yDomain ? yDomain[1] : Math.max(...all)
  const span = hi - lo || 1
  const n = xLabels.length
  const x = (i: number) => padL + (W - padL - padR) * (n <= 1 ? 0.5 : i / (n - 1))
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo + span * 0.08) / (span * 1.16))
  const gridVals = useMemo(() => {
    const g: number[] = []
    for (let k = 0; k <= 3; k++) g.push(lo + (span * k) / 3)
    return g
  }, [lo, span])
  const xStep = Math.max(1, Math.ceil(n / 10))
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full"
        onMouseLeave={() => { setHoverX(null); hide() }}
        onMouseMove={(e) => {
          const r = (e.target as SVGElement).closest('svg')!.getBoundingClientRect()
          const px = ((e.clientX - r.left) / r.width) * W
          const i = Math.round(((px - padL) / (W - padL - padR)) * (n - 1))
          if (i >= 0 && i < n) {
            setHoverX(i)
            show(e, (
              <span>
                <b>{xLabels[i]}</b>
                {series.map((s, k) => (
                  <span key={s.label} className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: colors[k % colors.length] }} />
                    {s.label}: {s.values[i]?.toFixed(2)}
                  </span>
                ))}
              </span>
            ))
          }
        }}>
        {gridVals.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill={TICK} className="tabular-nums">{t.toFixed(1)}</text>
          </g>
        ))}
        {xLabels.map((l, i) => (i % xStep === 0 ? (
          <text key={i} x={x(i)} y={H - padB + 14} textAnchor="middle" fontSize={10} fill={TICK}>{l}</text>
        ) : null))}
        {hoverX != null && <line x1={x(hoverX)} x2={x(hoverX)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.18)" strokeWidth={1} />}
        {series.map((s, k) => {
          const c = colors[k % colors.length]
          const d = s.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ')
          const last = s.values.length - 1
          return (
            <g key={s.label}>
              <path d={d} fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={x(last)} cy={y(s.values[last])} r={6.5} fill={SURFACE} />
              <circle cx={x(last)} cy={y(s.values[last])} r={4.5} fill={c} />
              {hoverX != null && hoverX < last && (
                <>
                  <circle cx={x(hoverX)} cy={y(s.values[hoverX])} r={6} fill={SURFACE} />
                  <circle cx={x(hoverX)} cy={y(s.values[hoverX])} r={4} fill={c} />
                </>
              )}
            </g>
          )
        })}
        {yLabel && <text x={8} y={padT + 2} fontSize={9.5} fill={TICK}>{yLabel}</text>}
      </svg>
      {series.length >= 2 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
          {series.map((s, k) => (
            <span key={s.label} className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span className="inline-block h-[3px] w-4 rounded-full" style={{ background: colors[k % colors.length] }} /> {s.label}
            </span>
          ))}
        </div>
      )}
      {node}
    </div>
  )
}

/* ---------- long-tail cumulative curve (single series + wash) ---------- */
export function TailCurve({ data, marker, height = 240 }: {
  data: { pct_movies: number; pct_ratings: number }[]
  marker?: { pct_movies: number; pct_ratings: number; label: string }
  height?: number
}) {
  const { ref, show, hide, node } = useTip()
  const W = 640, H = height, padL = 42, padB = 26, padT = 10, padR = 14
  const x = (p: number) => padL + (W - padL - padR) * (p / 100)
  const y = (p: number) => padT + (H - padT - padB) * (1 - p / 100)
  const line = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(d.pct_movies)},${y(d.pct_ratings)}`).join(' ')
  const area = `${line} L${x(100)},${y(0)} L${x(0)},${y(0)} Z`
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full"
        onMouseMove={(e) => {
          const r = (e.target as SVGElement).closest('svg')!.getBoundingClientRect()
          const pm = Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width * W - padL) / (W - padL - padR) * 100)) / 5) * 5
          const pt = data.find((d) => d.pct_movies === pm)
          if (pt) show(e, <><b>top {pt.pct_movies}%</b> of movies → <b>{pt.pct_ratings}%</b> of all ratings</>)
        }}
        onMouseLeave={hide}>
        {[0, 25, 50, 75, 100].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill={TICK} className="tabular-nums">{t}%</text>
          </g>
        ))}
        {[0, 25, 50, 75, 100].map((t) => (
          <text key={t} x={x(t)} y={H - padB + 14} textAnchor="middle" fontSize={10} fill={TICK}>{t}%</text>
        ))}
        {/* equality reference: what a flat catalog would look like */}
        <line x1={x(0)} y1={y(0)} x2={x(100)} y2={y(100)} stroke="rgba(255,255,255,0.14)" strokeWidth={1} />
        <text x={x(56)} y={y(52)} fontSize={9.5} fill={TICK} transform={`rotate(-32 ${x(56)} ${y(52)})`}>if every movie were equal</text>
        <path d={area} fill={SERIES[0]} opacity={0.1} />
        <path d={line} fill="none" stroke={SERIES[0]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {marker && (
          <g>
            <circle cx={x(marker.pct_movies)} cy={y(marker.pct_ratings)} r={6.5} fill={SURFACE} />
            <circle cx={x(marker.pct_movies)} cy={y(marker.pct_ratings)} r={4.5} fill={SERIES[0]} />
            <text x={x(marker.pct_movies) + 10} y={y(marker.pct_ratings) - 6} fontSize={10.5} fill="#d4d4d8">{marker.label}</text>
          </g>
        )}
        <text x={W / 2} y={H - 2} textAnchor="middle" fontSize={9.5} fill={TICK}>share of movies (ranked by popularity)</text>
      </svg>
      {node}
    </div>
  )
}

/* ---------- radar (single filled polygon + optional faint comparisons) ---------- */
export interface RadarSeries { label: string; values: number[]; color?: string; faint?: boolean }
export function Radar({ axes, series, size = 300, details }: {
  axes: string[]; series: RadarSeries[]; size?: number
  details?: string[]   // per-axis tooltip lines (for the primary series)
}) {
  const { ref, show, hide, node } = useTip()
  const C = size / 2
  const R = C - 44
  const n = axes.length
  const pt = (i: number, v: number): [number, number] => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n
    return [C + R * v * Math.cos(a), C + R * v * Math.sin(a)]
  }
  const ring = (v: number) => axes.map((_, i) => pt(i, v).join(',')).join(' ')
  const primary = series.find((s) => !s.faint)
  return (
    <div ref={ref} className="relative mx-auto" style={{ maxWidth: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full">
        {[0.25, 0.5, 0.75, 1].map((v) => (
          <polygon key={v} points={ring(v)} fill="none" stroke={GRID} strokeWidth={1} />
        ))}
        {axes.map((_, i) => {
          const [xx, yy] = pt(i, 1)
          return <line key={i} x1={C} y1={C} x2={xx} y2={yy} stroke={GRID} strokeWidth={1} />
        })}
        {series.filter((s) => s.faint).map((s) => (
          <polygon key={s.label} points={s.values.map((v, i) => pt(i, v).join(',')).join(' ')}
            fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth={1} />
        ))}
        {series.filter((s) => !s.faint).map((s) => {
          const c = s.color ?? SERIES[0]
          const pts = s.values.map((v, i) => pt(i, Math.max(0.02, v)))
          return (
            <g key={s.label}>
              <polygon points={pts.map((p) => p.join(',')).join(' ')} fill={c} opacity={0.14} />
              <polygon points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" />
              {pts.map(([px, py], i) => (
                <g key={i}>
                  <circle cx={px} cy={py} r={6.5} fill={SURFACE} />
                  <circle cx={px} cy={py} r={4.5} fill={c} />
                  <circle cx={px} cy={py} r={13} fill="transparent"
                    onMouseMove={(e) => show(e, <><b>{axes[i]}: {Math.round(s.values[i] * 100)}</b>{details?.[i] ? <><br />{details[i]}</> : null}</>)}
                    onMouseLeave={hide} />
                </g>
              ))}
            </g>
          )
        })}
        {axes.map((a, i) => {
          const [xx, yy] = pt(i, 1.22)
          const v = primary ? Math.round(primary.values[i] * 100) : null
          return (
            <text key={a} x={xx} y={yy} textAnchor="middle" fontSize={10.5} fill="#a1a1aa">
              <tspan x={xx} dy={-2}>{a}</tspan>
              {v != null && <tspan x={xx} dy={12} fontSize={10} fill="#e4e4e7" fontWeight={700} className="tabular-nums">{v}</tspan>}
            </text>
          )
        })}
      </svg>
      {node}
    </div>
  )
}

/* ---------- stat tile ---------- */
export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="mt-1 text-[26px] font-bold leading-none text-white">{value}</p>
      {sub && <p className="mt-1.5 text-[11px] leading-snug text-zinc-500">{sub}</p>}
    </div>
  )
}
