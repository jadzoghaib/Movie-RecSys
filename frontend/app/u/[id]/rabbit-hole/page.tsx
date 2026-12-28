'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { TrendingDown, TrendingUp, Minus, Repeat } from 'lucide-react'
import { api, type Drift, type DriftSeries } from '@/lib/api'
import { Lines, ChartCard } from '@/app/charts'

/* Color follows the entity (never the row): validated categorical slots. */
const COLOR_OF: Record<string, string> = {
  ltr_reranked: '#e50914',   // the production stack — brand red
  user_user_cf: '#3f8cff',
  most_popular: '#c27803',
  content_based: '#0d9488',
}

function verdict(s: DriftSeries) {
  if (s.drop_pct >= 8) return { label: 'Narrowing', icon: TrendingDown, cls: 'border-amber-500/40 bg-amber-500/10 text-amber-300' }
  if (s.drop_pct <= -8) return { label: 'Widening', icon: TrendingUp, cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' }
  return { label: 'Holding steady', icon: Minus, cls: 'border-white/15 bg-white/5 text-zinc-300' }
}

export default function RabbitHolePage() {
  const params = useParams<{ id: string }>()
  const userId = Number(params.id)
  const [drift, setDrift] = useState<Drift | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    api.drift(userId).then(setDrift).catch(() => setError(
      'Cannot reach the API — the backend may still be waking up. Refresh in a minute.'))
  }, [userId])

  const ordered = drift
    ? [...drift.series].sort((a, b) => (a.model === 'ltr_reranked' ? -1 : b.model === 'ltr_reranked' ? 1 : 0))
    : []

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#0a0a0c]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-5">
            <Link href={`/u/${userId}`} className="font-wordmark text-2xl uppercase text-red-600">CINE<span className="text-zinc-100">MATCH</span></Link>
            <Link href={`/u/${userId}`} className="text-xs text-zinc-400 transition hover:text-white">← Back to your picks</Link>
          </div>
          <span className="hidden rounded-full bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-300 sm:block">Viewer #{userId}</span>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 py-10">
        <div className="flex items-center gap-2.5">
          <Repeat className="h-5 w-5 text-red-500" />
          <h1 className="text-2xl font-bold">The Rabbit Hole</h1>
        </div>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-400">
          Imagine you watch <span className="text-zinc-200">everything</span> we recommend: ten movies a night,
          five nights straight. How varied is what comes next? Each night carries on where the last one stopped in
          the model&apos;s ranking, and each line tracks the <span className="text-zinc-200">genre entropy</span> of
          that night&apos;s list (higher means more varied). The models learn nothing from what you watch here, so this
          shows how varied each ranking stays further down, not how a taste profile narrows through feedback.
        </p>

        {error && <div className="mt-8 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>}

        {!drift && !error && (
          <div className="mt-8 space-y-4">
            <div className="h-80 animate-pulse rounded-2xl bg-zinc-800/40" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-zinc-800/40" />)}
            </div>
          </div>
        )}

        {drift && (
          <>
            <div className="mt-8">
              <ChartCard
                title={`Five nights on autopilot — Viewer #${userId}`}
                sub="Genre entropy (bits) of each night's top-10. A falling line means that the same few genres take over further down the list."
                table={{
                  head: ['Model', ...Array.from({ length: drift.rounds }, (_, i) => `Night ${i + 1}`)],
                  rows: ordered.map((s) => [s.label, ...s.entropy.map((e) => e.toFixed(2))]),
                }}>
                <Lines
                  series={ordered.map((s) => ({ label: s.label, values: s.entropy }))}
                  colors={ordered.map((s) => COLOR_OF[s.model] ?? '#71717a')}
                  xLabels={Array.from({ length: drift.rounds }, (_, i) => `Night ${i + 1}`)}
                  height={300}
                  yLabel="genre entropy (bits)"
                />
              </ChartCard>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {ordered.map((s) => {
                const v = verdict(s)
                const Icon = v.icon
                return (
                  <div key={s.model} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR_OF[s.model] }} />
                      <p className="text-sm font-bold text-white">{s.label}</p>
                    </div>
                    {s.model === 'ltr_reranked' && (
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-red-400">the production stack</p>
                    )}
                    <div className="mt-2.5 flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${v.cls}`}>
                        <Icon className="h-3 w-3" /> {v.label}
                      </span>
                      <span className="text-[11px] tabular-nums text-zinc-500">
                        {s.entropy[0].toFixed(2)} → {s.entropy[s.entropy.length - 1].toFixed(2)} bits
                      </span>
                    </div>
                    <p className="mt-2.5 text-[11px] leading-relaxed text-zinc-500">
                      Night 5 slate spans <span className="text-zinc-300">{s.n_genres[s.n_genres.length - 1]} genres</span>;
                      the biggest one takes {Math.round(s.top_share[s.top_share.length - 1] * 100)}% of the list.
                    </p>
                    {s.final_titles.length > 0 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[11px] text-zinc-500 transition hover:text-zinc-300">Where night 5 lands you</summary>
                        <ul className="mt-1.5 space-y-1 text-[11px] text-zinc-400">
                          {s.final_titles.map((t) => <li key={t} className="line-clamp-1">· {t}</li>)}
                        </ul>
                      </details>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="mt-6 rounded-2xl border border-fuchsia-500/20 bg-gradient-to-br from-fuchsia-600/10 via-indigo-600/5 to-transparent p-5">
              <p className="text-sm font-bold text-fuchsia-100">Why the production stack stays varied</p>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-zinc-300">
                CineMatch&apos;s production ranker re-scores every candidate
                for <span className="text-fuchsia-200">novelty, freshness and trust</span>, then an MMR pass penalises
                picks too similar to what&apos;s already on the slate. In a sample of 24 viewers its lists had the most
                genre variety of the four models, on night 1 and on night 5 (3.4 and 3.5 bits on average, against 2.5
                and 2.9 for content-based). Single viewers can differ, so compare the lines above.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
