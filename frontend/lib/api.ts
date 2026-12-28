// Thin typed client for the FastAPI backend.
// Override for deployment (e.g. on Vercel) via NEXT_PUBLIC_API_BASE.
const BASE = process.env.NEXT_PUBLIC_API_BASE ?? 'http://127.0.0.1:8000'

export interface Movie {
  movie_id: number
  title: string
  genres: string[]
  tmdb_url: string | null
  poster_url?: string | null
  overview?: string
  score?: number
  chips?: string[]
  arc_note?: string
  why?: string
}

export interface ModelInfo { id: string; label: string; description: string }

export interface Metric {
  model: string
  k: number
  'precision@k': number
  'recall@k': number
  'ndcg@k': number
  'mrr@k': number
  'hit_rate@k': number
  coverage: number
  n_users: number
  diversity?: number
  novelty?: number
  serendipity?: number
}

export interface Rail { title: string; subtitle?: string; items: Movie[]; active_model?: string | null }
export interface ViewerDNA { segment: string; explore_suggestion: number; novelty_appetite: number; recent_genres: string[] }
export interface Home { user_id: number; viewer?: ViewerDNA | null; arc: { caption: string; items: Movie[] }; rails: Rail[] }
export interface TasteNode { id: number; title: string; x: number; y: number; genre: string; role: 'seen' | 'rec'; poster_url?: string | null }
export interface TasteMapData { nodes: TasteNode[]; edges: [number, number][]; arc: number[] }
export interface Profile {
  user_id: number
  n_ratings: number
  top_genres: string[]
  fav_title: string | null
  fav_poster: string | null
}
export interface AllUser { user_id: number; n_ratings: number; top_genres: string[]; fav_poster: string | null }
export interface MovieDetail extends Movie {
  year?: number | null
  runtime?: number | null
  vote_average?: number | null
  cast?: string[]
  director?: string | null
  trailer_key?: string | null
  backdrop_url?: string | null
  similar?: Movie[]
  for_you?: Movie[]
  tradeoff?: Tradeoff | null
}
export interface PersonResult { name: string; n_movies: number; keywords: string[]; movies: Movie[] }

/* ---- The Archive (dataset & EDA) ---- */
export interface EdaTiles {
  n_users: number; n_movies: number; n_rated_movies: number; n_ratings: number
  sparsity_pct: number; mean_rating: number
  median_ratings_per_user: number; median_ratings_per_movie: number; pct_liked: number
}
export interface EdaFinding { title: string; chart: string; body: string }
export interface Eda {
  tiles: EdaTiles
  rating_dist: { x: string; count: number }[]
  genre_counts: { genre: string; count: number }[]
  genre_avg: { genre: string; avg: number; count: number }[]
  ratings_by_year: { year: number; count: number }[]
  long_tail: { pct_movies: number; pct_ratings: number }[]
  tail_facts: { top10_share: number; top20_share: number; pct_under5: number }
  user_activity: { bucket: string; count: number }[]
  findings: EdaFinding[]
}

/* ---- The Rabbit Hole (autopilot binge simulation) ---- */
export interface DriftSeries {
  model: string; label: string
  entropy: number[]; n_genres: number[]; top_share: number[]
  drop_pct: number; final_titles: string[]
}
export interface Drift { user_id: number; rounds: number; k: number; series: DriftSeries[] }

/* ---- per-recommendation trade-off radar ---- */
export interface TradeoffAxis { key: string; label: string; value: number; detail: string }
export interface Tradeoff { axes: TradeoffAxis[]; verdict: string }

export interface ChatTurn { role: 'user' | 'assistant'; text: string }
export interface ChatResponse { action: string; reply: string; movies: Movie[]; filters?: Record<string, unknown> }

const json = <T,>(r: Response) => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json() as Promise<T>
}
const get = <T,>(path: string) => fetch(`${BASE}${path}`).then((r) => json<T>(r))

export const api = {
  models: () => get<ModelInfo[]>('/api/models'),
  metrics: () => get<Metric[]>('/api/metrics'),
  eda: () => get<Eda>('/api/eda'),
  drift: (userId: number, rounds = 5) => get<Drift>(`/api/drift?user_id=${userId}&rounds=${rounds}`),
  genres: () => get<string[]>('/api/genres'),
  profiles: () => get<Profile[]>('/api/profiles'),
  allUsers: () => get<AllUser[]>('/api/all_users'),
  movie: (userId: number, movieId: number) => get<MovieDetail>(`/api/movie/${movieId}?user_id=${userId}`),
  person: (userId: number, name: string) => get<PersonResult>(`/api/person?name=${encodeURIComponent(name)}&user_id=${userId}`),
  tasteMap: (userId: number) => get<TasteMapData>(`/api/taste_map?user_id=${userId}`),
  home: (userId: number, explore: number, genre: string, anchor = 0, model = '') =>
    get<Home>(`/api/home?user_id=${userId}&explore=${explore}&genre=${encodeURIComponent(genre)}&anchor=${anchor}&model=${encodeURIComponent(model)}`),
  chat: (userId: number, messages: ChatTurn[]) =>
    fetch(`${BASE}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, messages }),
    }).then((r) => json<ChatResponse>(r)),
}
