'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, Database, Lightbulb, FlaskConical } from 'lucide-react'
import { api, type Eda, type EdaFinding } from '@/lib/api'
import { Bars, HBars, Lines, TailCurve, StatTile, ChartCard } from '@/app/charts'

/* Each chart card carries the finding it produced — the "so what" that shaped
 * the system's design, not just the picture. */
function Finding({ f }: { f: EdaFinding }) {
  return (
    <div className="mt-4 flex items-start gap-2.5 rounded-lg border-l-2 border-red-500/50 bg-white/[0.03] p-3">
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      <div>
        <p className="text-xs font-bold text-zinc-100">{f.title}</p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-400">{f.body}</p>
      </div>
    </div>
  )
}

export default function ArchivePage() {
  const [eda, setEda] = useState<Eda | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.eda().then(setEda).catch(() => setError(
      'Cannot reach the API — the backend may still be waking up. Refresh in a minute.'))
  }, [])

  const byChart = (key: string) => eda?.findings.filter((f) => f.chart === key) ?? []

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-10">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-5">
          <Link href="/" className="font-wordmark text-2xl uppercase text-red-600">CINE<span className="text-zinc-100">MATCH</span></Link>
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
        </div>
        <Link href="/evaluation" className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:text-white">
          <FlaskConical className="h-3.5 w-3.5" /> The Lab — model evaluation
        </Link>
      </div>

      <div className="mt-6 flex items-center gap-2.5">
        <Database className="h-5 w-5 text-red-500" />
        <h1 className="text-2xl font-bold">The Archive — inside the dataset</h1>
      </div>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400">
        Everything the recommenders know comes from here: <span className="text-zinc-200">MovieLens Latest Small</span> (GroupLens).
        Each chart is paired with the finding it produced — the EDA below isn&apos;t decoration,
        it&apos;s <span className="text-zinc-200">why the system is built the way it is</span>.
      </p>

      {error && (
        <div className="mt-8 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      {!eda && !error && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-zinc-800/40" />
          ))}
        </div>
      )}

      {eda && (
        <>
          {/* stat tiles */}
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatTile label="Ratings" value={eda.tiles.n_ratings.toLocaleString()} sub={`${eda.tiles.pct_liked}% are 4★ or higher`} />
            <StatTile label="Viewers" value={eda.tiles.n_users.toLocaleString()} sub={`median ${eda.tiles.median_ratings_per_user} ratings each`} />
            <StatTile label="Movies" value={eda.tiles.n_movies.toLocaleString()} sub={`median ${eda.tiles.median_ratings_per_movie} ratings per movie`} />
            <StatTile label="Matrix sparsity" value={`${eda.tiles.sparsity_pct}%`} sub="of user×movie cells are empty" />
            <StatTile label="Mean rating" value={`${eda.tiles.mean_rating}★`} sub="on a 0.5–5 scale" />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {/* long tail — the headline chart */}
            <ChartCard
              title="The long tail"
              sub="Cumulative share of all ratings vs movies ranked by popularity — the further the curve bows from the diagonal, the more attention concentrates on a few hits."
              table={{ head: ['Top % of movies', '% of ratings'], rows: eda.long_tail.map((d) => [`${d.pct_movies}%`, `${d.pct_ratings}%`]) }}>
              <TailCurve data={eda.long_tail}
                marker={{ pct_movies: 10, pct_ratings: eda.tail_facts.top10_share, label: `top 10% → ${eda.tail_facts.top10_share}% of ratings` }} />
              {byChart('long_tail').map((f) => <Finding key={f.title} f={f} />)}
            </ChartCard>

            <div className="flex flex-col gap-4">
              {/* rating distribution */}
              <ChartCard
                title="Rating distribution"
                sub="How viewers actually use the 0.5–5★ scale."
                table={{ head: ['Rating', 'Count'], rows: eda.rating_dist.map((d) => [d.x, d.count.toLocaleString()]) }}>
                <Bars data={eda.rating_dist} height={190} unit=" ratings" />
                {byChart('rating_dist').map((f) => <Finding key={f.title} f={f} />)}
              </ChartCard>
            </div>

            {/* user activity */}
            <ChartCard
              title="Viewer activity"
              sub="Ratings per viewer — every MovieLens user rated at least 20 movies."
              table={{ head: ['Ratings', 'Viewers'], rows: eda.user_activity.map((d) => [d.bucket, d.count]) }}>
              <Bars data={eda.user_activity.map((d) => ({ x: d.bucket, count: d.count }))} height={190} unit=" viewers" />
              {byChart('user_activity').map((f) => <Finding key={f.title} f={f} />)}
            </ChartCard>

            {/* ratings over time */}
            <ChartCard
              title="Ratings over time"
              sub="Rating volume per year, 1996–2018."
              table={{ head: ['Year', 'Ratings'], rows: eda.ratings_by_year.map((d) => [d.year, d.count.toLocaleString()]) }}>
              <Lines
                series={[{ label: 'ratings', values: eda.ratings_by_year.map((d) => d.count) }]}
                xLabels={eda.ratings_by_year.map((d) => `'${String(d.year).slice(2)}`)}
                height={220} />
              {byChart('ratings_by_year').map((f) => <Finding key={f.title} f={f} />)}
            </ChartCard>

            {/* genre catalog */}
            <ChartCard
              title="What the catalog is made of"
              sub="Movies per genre (a movie can carry several)."
              table={{ head: ['Genre', 'Movies'], rows: eda.genre_counts.map((d) => [d.genre, d.count.toLocaleString()]) }}>
              <HBars data={eda.genre_counts.map((d) => ({ label: d.genre, value: d.count }))} />
              {byChart('genre_counts').map((f) => <Finding key={f.title} f={f} />)}
            </ChartCard>

            {/* genre averages */}
            <ChartCard
              title="Does genre predict enjoyment?"
              sub="Average rating per genre (genres with ≥ 200 ratings). Note the axis: the differences are real but small."
              table={{ head: ['Genre', 'Avg ★', 'Ratings'], rows: eda.genre_avg.map((d) => [d.genre, d.avg, d.count.toLocaleString()]) }}>
              <HBars data={eda.genre_avg.map((d) => ({ label: d.genre, value: d.avg }))} max={5} valueFmt={(v) => `${v.toFixed(2)}★`} />
              {byChart('genre_avg').map((f) => <Finding key={f.title} f={f} />)}
            </ChartCard>
          </div>

          <p className="mt-8 text-xs leading-relaxed text-zinc-600">
            Dataset: F. Maxwell Harper &amp; Joseph A. Konstan (2015). The MovieLens Datasets: History and Context. ACM TIIS.
            Movie metadata &amp; posters via TMDB.
          </p>
        </>
      )}
    </div>
  )
}
