'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Play, Star, Clock, Calendar, ExternalLink, X, Clapperboard, Target } from 'lucide-react'
import { api, type MovieDetail } from '@/lib/api'
import { Rail, CardActionsProvider, SkeletonRail } from '@/app/components'
import { Radar } from '@/app/charts'

export default function MovieDetailPage() {
  const params = useParams<{ id: string; movieId: string }>()
  const router = useRouter()
  const userId = Number(params.id)
  const movieId = Number(params.movieId)

  const [data, setData] = useState<MovieDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showTrailer, setShowTrailer] = useState(false)

  useEffect(() => {
    if (!movieId) return
    setLoading(true); setShowTrailer(false)
    api.movie(userId, movieId)
      .then((d) => { if ((d as { error?: string }).error) setError('Movie not found.'); else setData(d) })
      .catch(() => setError('Failed to load this movie.'))
      .finally(() => setLoading(false))
  }, [userId, movieId])

  const personHref = (name: string) => `/u/${userId}/person/${encodeURIComponent(name)}`

  return (
    <CardActionsProvider value={{ onOpen: (m) => router.push(`/u/${userId}/m/${m.movie_id}`) }}>
      <div className="min-h-full">
        {/* header */}
        <header className="sticky top-0 z-40 border-b border-white/5 bg-[#0a0a0c]/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 py-3.5">
            <div className="flex items-center gap-5">
              <Link href={`/u/${userId}`} className="font-wordmark text-2xl uppercase text-red-600">CINE<span className="text-zinc-100">MATCH</span></Link>
              <button onClick={() => router.back()} className="text-xs text-zinc-400 transition hover:text-white">← Back</button>
            </div>
            <span className="hidden rounded-full bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-300 sm:block">Viewer #{userId}</span>
          </div>
        </header>

        {error && (
          <div className="mx-auto mt-10 max-w-[1400px] px-6">
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>
          </div>
        )}

        {data && (
          <>
            {/* backdrop hero */}
            <section className="relative overflow-hidden border-b border-white/5">
              {(data.backdrop_url || data.poster_url) && (
                <div className="absolute inset-0 scale-105 bg-cover bg-center"
                     style={{ backgroundImage: `url(${data.backdrop_url || data.poster_url})`, opacity: 0.3 }} />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-[#0a0a0c] via-[#0a0a0c]/85 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0c] to-transparent" />
              <div className="relative mx-auto flex max-w-[1400px] flex-col items-start gap-8 px-6 py-12 sm:flex-row sm:py-16">
                {data.poster_url && (
                  <img src={data.poster_url} alt={data.title}
                       className="w-40 shrink-0 rounded-xl shadow-2xl shadow-black/70 ring-1 ring-white/10 sm:w-60" />
                )}
                <div className="max-w-2xl">
                  <h1 className="mb-3 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">{data.title}</h1>

                  <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-300">
                    {data.year && <span className="flex items-center gap-1.5"><Calendar className="h-4 w-4 text-zinc-500" />{data.year}</span>}
                    {data.runtime ? <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-zinc-500" />{data.runtime} min</span> : null}
                    {data.vote_average ? <span className="flex items-center gap-1.5 font-semibold text-amber-300"><Star className="h-4 w-4 fill-current" />{data.vote_average.toFixed(1)}</span> : null}
                  </div>

                  <div className="mb-4 flex flex-wrap gap-2">
                    {data.genres.map((g) => (
                      <span key={g} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300">{g}</span>
                    ))}
                  </div>

                  {data.overview && <p className="mb-6 max-w-xl text-sm leading-relaxed text-zinc-300">{data.overview}</p>}

                  {/* director + cast (clickable → person pages) */}
                  {data.director && (
                    <p className="mb-2 text-sm text-zinc-400">
                      <span className="text-zinc-500">Director: </span>
                      <Link href={personHref(data.director)} className="font-semibold text-fuchsia-300 underline-offset-4 transition hover:text-fuchsia-200 hover:underline">{data.director}</Link>
                    </p>
                  )}
                  {data.cast && data.cast.length > 0 && (
                    <div className="mb-6 flex flex-wrap items-center gap-2">
                      <span className="text-sm text-zinc-500">Cast:</span>
                      {data.cast.slice(0, 8).map((c) => (
                        <Link key={c} href={personHref(c)}
                          className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 transition hover:border-fuchsia-500/50 hover:text-fuchsia-200">{c}</Link>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    {data.trailer_key && (
                      <button onClick={() => setShowTrailer(true)}
                        className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-red-500 transition hover:bg-red-500">
                        <Play className="h-4 w-4 fill-current" /> Play trailer
                      </button>
                    )}
                    {data.tmdb_url && (
                      <a href={data.tmdb_url} target="_blank" rel="noreferrer"
                         className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/5 hover:text-white">
                        <ExternalLink className="h-4 w-4" /> View on TMDB
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <main className="mx-auto max-w-[1400px] px-6 pb-16 pt-10">
              {/* the trade-off radar: five percentile-anchored forces behind this pick */}
              {data.tradeoff && (
                <section className="mb-12 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                      <Target className="h-4.5 w-4.5 text-red-500" style={{ width: 18, height: 18 }} /> The trade-off radar
                    </h2>
                    <span className="text-[11px] uppercase tracking-wide text-zinc-500">
                      five forces behind this pick, each scored 0–100 against the whole catalog — for Viewer #{userId}
                    </span>
                  </div>
                  <div className="mt-2 grid items-center gap-x-10 gap-y-6 lg:grid-cols-[360px_1fr]">
                    <Radar
                      axes={data.tradeoff.axes.map((a) => a.label)}
                      series={[{ label: data.title, values: data.tradeoff.axes.map((a) => a.value) }]}
                      details={data.tradeoff.axes.map((a) => a.detail)}
                      size={330}
                    />
                    <div>
                      <p className="rounded-lg border border-red-500/25 bg-red-600/10 px-3.5 py-2.5 text-sm font-medium text-zinc-100">
                        {data.tradeoff.verdict}
                      </p>
                      <div className="mt-4 space-y-2.5">
                        {data.tradeoff.axes.map((a) => (
                          <div key={a.key} className="flex items-center gap-3">
                            <span className="w-28 shrink-0 text-xs font-medium text-zinc-300">{a.label}</span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                              <div className="h-full rounded-full bg-red-600" style={{ width: `${Math.round(a.value * 100)}%` }} />
                            </div>
                            <span className="w-8 shrink-0 text-right text-xs font-semibold tabular-nums text-zinc-200">{Math.round(a.value * 100)}</span>
                            <span className="hidden w-56 shrink-0 text-[11px] leading-snug text-zinc-500 sm:block">{a.detail}</span>
                          </div>
                        ))}
                      </div>
                      <p className="mt-4 text-[11px] leading-relaxed text-zinc-600">
                        Personal match &amp; taste fit come from your own rating history; novelty, acclaim and freshness are
                        catalog percentiles. No single pick can max every axis — that&apos;s the trade-off the ranker is balancing.
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {data.for_you && data.for_you.length > 0 && (
                <Rail rail={{
                  title: 'For you — because you’re watching this',
                  subtitle: 'Personalised: your taste reweighted toward this movie',
                  items: data.for_you,
                }} />
              )}
              {data.similar && data.similar.length > 0 && (
                <Rail rail={{
                  title: 'More like this',
                  subtitle: `Movies most similar to ${data.title} — same for every viewer`,
                  items: data.similar,
                }} />
              )}
            </main>

            {/* trailer modal */}
            {showTrailer && data.trailer_key && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setShowTrailer(false)}>
                <div className="relative w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => setShowTrailer(false)} aria-label="Close trailer"
                    className="absolute -top-10 right-0 flex items-center gap-1 text-sm text-zinc-300 transition hover:text-white">
                    <X className="h-5 w-5" /> Close
                  </button>
                  <div className="aspect-video w-full overflow-hidden rounded-xl ring-1 ring-white/10">
                    <iframe className="h-full w-full" src={`https://www.youtube.com/embed/${data.trailer_key}?autoplay=1`}
                      title={`${data.title} trailer`} allow="autoplay; encrypted-media" allowFullScreen />
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {loading && !data && (
          <main className="mx-auto max-w-[1400px] px-6 pb-16 pt-10">
            <div className="mb-10 flex items-center gap-3 text-sm text-zinc-500">
              <Clapperboard className="h-5 w-5 animate-pulse text-red-500" /> Loading movie…
            </div>
            <SkeletonRail />
          </main>
        )}
      </div>
    </CardActionsProvider>
  )
}
