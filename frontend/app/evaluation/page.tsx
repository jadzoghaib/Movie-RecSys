'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ArrowLeft, Play, Star, Database } from 'lucide-react'
import { api, type Metric, type ModelInfo, type Profile } from '@/lib/api'
import { Radar, type RadarSeries } from '@/app/charts'

/* Radar axes: min–max normalised per axis across all models, so the shape reads
 * "who wins where", not absolute values (those live in the table below). */
const RADAR_AXES: [string, keyof Metric][] = [
  ['Accuracy', 'ndcg@k'], ['Coverage', 'coverage'], ['Diversity', 'diversity'],
  ['Novelty', 'novelty'], ['Serendipity', 'serendipity'],
]
function radarSeries(metrics: Metric[], highlight: string, hovered: string | null): RadarSeries[] {
  const norm: Record<string, number[]> = {}
  for (const m of metrics) norm[m.model] = []
  for (const [, key] of RADAR_AXES) {
    const vals = metrics.map((m) => (m[key] as number) ?? 0)
    const lo = Math.min(...vals), hi = Math.max(...vals)
    const span = hi - lo || 1
    metrics.forEach((m, i) => norm[m.model].push((vals[i] - lo) / span))
  }
  const out: RadarSeries[] = []
  for (const m of metrics) {
    if (m.model === highlight || m.model === hovered) continue
    out.push({ label: m.model, values: norm[m.model], faint: true })
  }
  if (norm[highlight] && highlight !== hovered) {
    out.push({ label: highlight, values: norm[highlight], color: '#e50914' })
  }
  if (hovered && norm[hovered]) {
    out.push({ label: hovered, values: norm[hovered], color: hovered === highlight ? '#e50914' : '#3f8cff' })
  }
  return out
}

// The recommender that actually powers the app's "Top picks" by default.
const DEFAULT_MODEL = 'ltr_reranked'

const COLS: [string, keyof Metric, string][] = [
  ['P@10', 'precision@k', 'Precision@10 — fraction of the top-10 recommendations that are relevant (rated ≥ 3.5 in the held-out test set).'],
  ['Recall@10', 'recall@k', 'Recall@10 — fraction of a user’s relevant test items captured in the top-10.'],
  ['NDCG', 'ndcg@k', 'Normalised Discounted Cumulative Gain@10 — rank-weighted relevance (hits near the top count more).'],
  ['Coverage', 'coverage', 'Catalog coverage — share of all movies that ever appear in someone’s recommendations.'],
]
const EXTRA: [string, keyof Metric, string][] = [
  ['Diversity', 'diversity', 'Intra-list diversity — average genre dissimilarity within a recommendation list.'],
  ['Novelty', 'novelty', 'Novelty — mean self-information (−log₂ popularity); higher = less mainstream picks.'],
  ['Serendipity', 'serendipity', 'Serendipity — share of the top-10 that are relevant AND non-obvious (not in the popular set).'],
]

export default function EvaluationPage() {
  const router = useRouter()
  const [metrics, setMetrics] = useState<Metric[]>([])
  const [models, setModels] = useState<ModelInfo[]>([])
  const [demoUser, setDemoUser] = useState<number | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)

  useEffect(() => { api.metrics().then(setMetrics).catch(() => {}) }, [])
  useEffect(() => { api.models().then(setModels).catch(() => {}) }, [])
  useEffect(() => { api.profiles().then((p: Profile[]) => setDemoUser(p[0]?.user_id ?? 1)).catch(() => setDemoUser(1)) }, [])

  const desc: Record<string, string> = {}
  for (const m of models) desc[m.id] = m.description

  const all = [...COLS, ...EXTRA]
  const best: Record<string, number> = {}
  for (const [, k] of all) {
    const vals = metrics.map((m) => m[k] as number).filter((v) => v != null && !Number.isNaN(v))
    if (vals.length) best[k as string] = Math.max(...vals)
  }

  const seeLive = (modelId: string) => { if (demoUser) router.push(`/u/${demoUser}?model=${encodeURIComponent(modelId)}`) }

  return (
    <div className="mx-auto max-w-[1100px] px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <Link href="/data" className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:text-white">
          <Database className="h-3.5 w-3.5" /> The Archive — the dataset behind these numbers
        </Link>
      </div>
      <h1 className="mt-4 text-2xl font-bold">The Lab — offline evaluation</h1>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400">
        How the {metrics.length} recommenders compare on the held-out test set (per-user 80/20 split, k = 10).
        The point isn&apos;t one winner — it&apos;s the <span className="text-zinc-200">accuracy vs. beyond-accuracy trade-off</span>.
        Best value per column is highlighted; hover a heading for its definition.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/15 px-3 py-1.5 text-xs font-medium text-red-200">
          <Star className="h-3.5 w-3.5 fill-current" /> Highlighted row = the model powering the app (LTR hybrid + re-ranker)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300">
          <Play className="h-3.5 w-3.5 fill-current" /> Click any row to drive a live “Top picks” rail{demoUser ? ` for Viewer #${demoUser}` : ''}
        </span>
      </div>

      {metrics.length >= 2 && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <div className="grid items-center gap-x-8 gap-y-4 lg:grid-cols-[340px_1fr]">
            <Radar
              axes={RADAR_AXES.map(([l]) => l)}
              series={radarSeries(metrics, DEFAULT_MODEL, hovered)}
              size={320}
            />
            <div>
              <h2 className="text-sm font-bold text-white">Trade-off radar — every model at a glance</h2>
              <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-zinc-400">
                Each axis is min–max normalised across the {metrics.length} models, so the <span className="text-zinc-200">shape</span> is
                the story: accuracy-first models spike toward Accuracy and collapse on Novelty; discovery-first models do the
                opposite. <span className="text-red-300">The production stack</span> is drawn in red —
                deliberately round rather than spiky.
              </p>
              <p className="mt-2.5 text-[11px] text-zinc-500">
                Hover a row in the table to trace {hovered ? <span className="font-semibold text-sky-300">{hovered}</span> : 'any model'} on
                the radar{hovered ? '' : ' — faint outlines are the rest of the field'}.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="mt-5 overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-sm">
          <thead className="bg-white/5 text-zinc-400">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Model</th>
              {all.map(([l, , tip]) => (
                <th key={l} title={tip} className="cursor-help px-4 py-2.5 text-right font-medium underline decoration-dotted decoration-zinc-600 underline-offset-4">{l}</th>
              ))}
              <th className="px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((m) => {
              const isDefault = m.model === DEFAULT_MODEL
              return (
              <tr key={m.model} onClick={() => seeLive(m.model)}
                onMouseEnter={() => setHovered(m.model)} onMouseLeave={() => setHovered(null)}
                title={desc[m.model] ? `${desc[m.model]} — click to see it live` : 'Click to see it live'}
                className={`group cursor-pointer border-t border-white/5 transition ${isDefault ? 'bg-red-600/10 ring-1 ring-inset ring-red-500/40 hover:bg-red-600/[0.18]' : 'hover:bg-red-600/[0.07]'}`}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`font-medium ${isDefault ? 'text-white' : 'text-zinc-200 group-hover:text-white'}`}>{m.model}</span>
                    {isDefault && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        <Star className="h-2.5 w-2.5 fill-current" /> Default · in production
                      </span>
                    )}
                  </div>
                  {desc[m.model] && <div className="mt-0.5 max-w-xs text-[11px] leading-snug text-zinc-500">{desc[m.model]}</div>}
                </td>
                {all.map(([, k]) => {
                  const v = m[k] as number | undefined
                  if (v == null || Number.isNaN(v)) return <td key={k} className="px-4 py-2.5 text-right text-zinc-600">—</td>
                  const isBest = best[k as string] != null && Math.abs(v - best[k as string]) < 1e-9
                  return (
                    <td key={k} className={`px-4 py-2.5 text-right tabular-nums ${isBest ? 'font-bold text-red-400' : 'text-zinc-400'}`}>
                      {v.toFixed(k === 'novelty' ? 2 : 3)}
                    </td>
                  )
                })}
                <td className="px-3 py-2.5 text-right">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-zinc-600 transition group-hover:text-red-300">
                    <Play className="h-3 w-3 fill-current" /> live
                  </span>
                </td>
              </tr>
            )})}
          </tbody>
        </table>
      </div>

      <p className="mt-4 max-w-2xl text-xs leading-relaxed text-zinc-500">
        User-user CF and the LTR hybrid lead on accuracy; the re-ranker, content-based and random lead on diversity / novelty.
        The hybrid&apos;s value is combining many candidate generators into one ranking, then the re-ranker trades a little
        precision for the diversity &amp; serendipity the product cares about.
      </p>
    </div>
  )
}
