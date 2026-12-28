"""Insight endpoints' engine room: dataset EDA, the Rabbit Hole drift
simulation, and the per-recommendation trade-off radar.

Everything here is derived from data structures the app already builds
(train ratings, the content-based TF-IDF space, the re-ranker's popularity /
year / trust tables) — no new model fits, no LLM calls.
"""

import math
from collections import Counter

import numpy as np
import pandas as pd

from .config import USER_COL, ITEM_COL, RATING_COL, TIMESTAMP_COL, GENRES_COL


# ---------------------------------------------------------------------------
# Dataset & EDA  (powers "The Archive")
# ---------------------------------------------------------------------------

# Curated findings (from notebooks/EDA_FINDINGS.md) — each chart on the page is
# paired with what it *meant* for the system's design, not just the picture.
EDA_FINDINGS = [
    {
        "title": "98.3% sparse — the matrix is almost entirely empty",
        "chart": "long_tail",
        "body": "Only 1.7% of user×movie cells are observed. This single fact "
                "predicts the results table: item-item CF gets noisy on thin "
                "co-ratings, matrix factorization generalises through the gaps, "
                "and popularity is a strong baseline because it sidesteps "
                "sparsity entirely.",
    },
    {
        "title": "A brutal long tail — the top 10% of movies take 60% of ratings",
        "chart": "long_tail",
        "body": "The median movie has just 3 ratings and 62% of movies have "
                "fewer than 5. That cold tail is why the app has a content-based "
                "model (metadata exists regardless of rating count) and why the "
                "re-ranker boosts novelty — the long tail is where discoveries live.",
    },
    {
        "title": "Power users skew everything",
        "chart": "user_activity",
        "body": "Median 70 ratings per user vs mean 165 — a minority of power "
                "users rate thousands. The per-user hold-out split keeps light "
                "users fairly represented in evaluation.",
    },
    {
        "title": "Ratings skew positive",
        "chart": "rating_dist",
        "body": "Mean 3.5, and ~48% of all ratings are 4★ or higher. That's why "
                "relevance is defined as ≥3.5 and why the evaluation leads with "
                "ranking metrics (Precision/NDCG) instead of RMSE.",
    },
    {
        "title": "Drama and Comedy dominate the catalog",
        "chart": "genre_counts",
        "body": "Raw genre counts would drown rare, informative genres like "
                "Film-Noir — which is why the content model uses TF-IDF to "
                "down-weight ubiquitous genres.",
    },
    {
        "title": "Genre alone barely predicts enjoyment",
        "chart": "genre_avg",
        "body": "Average rating varies only mildly across genres. Genre is a "
                "weak signal on its own — motivating the TMDB keyword/cast/"
                "overview enrichment and the hybrid blend.",
    },
    {
        "title": "Two decades of ratings, unevenly spread",
        "chart": "ratings_by_year",
        "body": "Activity bursts between 1996 and 2018 enable the re-ranker's "
                "freshness signal — one of the four forces on every movie's "
                "trade-off radar.",
    },
]


def compute_eda(ratings, items, item_meta):
    """One pass over the raw data → everything The Archive page renders."""
    n_users = int(ratings[USER_COL].nunique())
    n_rated = int(ratings[ITEM_COL].nunique())
    n_catalog = int(len(items))
    n_ratings = int(len(ratings))
    per_user = ratings.groupby(USER_COL).size()
    per_movie = ratings.groupby(ITEM_COL).size()

    tiles = {
        "n_users": n_users,
        "n_movies": n_catalog,
        "n_rated_movies": n_rated,
        "n_ratings": n_ratings,
        "sparsity_pct": round(100.0 * (1 - n_ratings / (n_users * n_rated)), 1),
        "mean_rating": round(float(ratings[RATING_COL].mean()), 2),
        "median_ratings_per_user": int(per_user.median()),
        "median_ratings_per_movie": int(per_movie.median()),
        "pct_liked": round(100.0 * float((ratings[RATING_COL] >= 4.0).mean()), 1),
    }

    dist = ratings[RATING_COL].value_counts().sort_index()
    rating_dist = [{"x": f"{v:g}", "count": int(c)} for v, c in dist.items()]

    genre_counter = Counter()
    for m in item_meta.values():
        genre_counter.update(m["genres"])
    genre_counts = [{"genre": g, "count": int(c)}
                    for g, c in genre_counter.most_common(15)]

    # avg rating per genre (explode once; keep genres with enough volume)
    gsplit = items[[ITEM_COL, GENRES_COL]].copy()
    gsplit[GENRES_COL] = gsplit[GENRES_COL].str.split("|")
    gsplit = gsplit.explode(GENRES_COL)
    gsplit = gsplit[gsplit[GENRES_COL] != "(no genres listed)"]
    merged = ratings[[ITEM_COL, RATING_COL]].merge(gsplit, on=ITEM_COL)
    agg = merged.groupby(GENRES_COL)[RATING_COL].agg(["mean", "count"])
    agg = agg[agg["count"] >= 200].sort_values("mean", ascending=False)
    genre_avg = [{"genre": g, "avg": round(float(r["mean"]), 2),
                  "count": int(r["count"])} for g, r in agg.iterrows()]

    years = pd.to_datetime(ratings[TIMESTAMP_COL], unit="s").dt.year
    by_year = years.value_counts().sort_index()
    ratings_by_year = [{"year": int(y), "count": int(c)} for y, c in by_year.items()]

    # long tail: cumulative share of ratings vs share of movies (ranked by popularity)
    counts_desc = per_movie.sort_values(ascending=False).to_numpy()
    cum = np.cumsum(counts_desc) / counts_desc.sum()
    long_tail = []
    for pct in range(0, 101, 5):
        idx = max(0, min(len(cum) - 1, int(round(pct / 100 * len(cum))) - 1))
        long_tail.append({"pct_movies": pct,
                          "pct_ratings": 0.0 if pct == 0 else round(100 * float(cum[idx]), 1)})
    tail_facts = {
        "top10_share": round(100 * float(cum[int(0.10 * len(cum)) - 1]), 1),
        "top20_share": round(100 * float(cum[int(0.20 * len(cum)) - 1]), 1),
        "pct_under5": round(100 * float((per_movie < 5).mean()), 1),
    }

    edges = [20, 50, 100, 200, 500, 1000]
    labels = ["20–49", "50–99", "100–199", "200–499", "500–999", "1000+"]
    buckets = [0] * len(labels)
    for c in per_user:
        for i in range(len(edges) - 1, -1, -1):
            if c >= edges[i]:
                buckets[i] += 1
                break
    user_activity = [{"bucket": l, "count": int(b)} for l, b in zip(labels, buckets)]

    return {
        "tiles": tiles,
        "rating_dist": rating_dist,
        "genre_counts": genre_counts,
        "genre_avg": genre_avg,
        "ratings_by_year": ratings_by_year,
        "long_tail": long_tail,
        "tail_facts": tail_facts,
        "user_activity": user_activity,
        "findings": EDA_FINDINGS,
    }


# ---------------------------------------------------------------------------
# The Rabbit Hole  (how varied each model's list stays further down)
# ---------------------------------------------------------------------------

DRIFT_MODELS = ["most_popular", "user_user_cf", "content_based", "ltr_reranked"]


def _entropy(counts):
    total = sum(counts.values())
    if total == 0:
        return 0.0
    return -sum((c / total) * math.log2(c / total) for c in counts.values())


def drift_simulation(models, item_meta, user_id, rounds=5, k=10):
    """Simulate a viewer who watches *everything* the model recommends,
    night after night, and never rates a thing. Each round continues where the
    previous one stopped in the same ranking, and we track the genre entropy of
    each night's list. The models learn nothing from what is watched, so this is
    not a feedback loop: it shows how varied a ranking stays further down."""
    series = []
    for name in DRIFT_MODELS:
        m = models.get(name)
        if m is None:
            continue
        watched, ent, n_genres, top_share = set(), [], [], []
        final_picks = []
        for rnd in range(rounds):
            pull = k + len(watched) + 30
            recs = m.recommend(int(user_id), n=pull)
            picks = [int(i) for i, _ in recs if int(i) not in watched][:k]
            if not picks:
                break
            counts = Counter(g for i in picks
                             for g in item_meta.get(i, {}).get("genres", []))
            total = sum(counts.values())
            ent.append(round(_entropy(counts), 3))
            n_genres.append(len(counts))
            top_share.append(round(max(counts.values()) / total, 3) if total else 0.0)
            watched.update(picks)
            final_picks = picks
        if not ent:
            continue
        drop = 100 * (ent[0] - ent[-1]) / ent[0] if ent[0] else 0.0
        series.append({
            "model": name,
            "label": m.label,
            "entropy": ent,
            "n_genres": n_genres,
            "top_share": top_share,
            "drop_pct": round(drop, 1),
            "final_titles": [item_meta[i]["title"] for i in final_picks[:5]
                             if i in item_meta],
        })
    return {"user_id": int(user_id), "rounds": rounds, "k": k, "series": series}


# ---------------------------------------------------------------------------
# Per-recommendation trade-off radar
# ---------------------------------------------------------------------------

def build_tradeoff_tables(rr, tmdb_cache):
    """Sorted catalog-wide distributions, computed once — percentile lookups
    make every radar axis mean 'compared to the whole catalog'."""
    nov = np.sort(np.array([rr._novelty(i) for i in rr.genres_.keys()]))
    yrs = np.sort(np.array([y for y in rr.year_.values() if y]))
    votes = []
    for mid_str, c in tmdb_cache.items():
        if isinstance(c, dict) and "error" not in c:
            va, vc = c.get("vote_average"), c.get("vote_count", 0)
            if va and (vc or 0) >= 30:
                votes.append(float(va))
    return {"novelty": nov, "years": yrs, "votes": np.sort(np.array(votes))}


def _pctile(sorted_arr, value):
    if sorted_arr is None or len(sorted_arr) == 0 or value is None:
        return 0.5
    return float(np.searchsorted(sorted_arr, value) / len(sorted_arr))


def movie_tradeoff(movie_id, user_id, *, rr, cb, train, item_pop,
                   tmdb_cache, tables, n_users, pool=None):
    """Five forces, each 0–1 and percentile-anchored, + a one-line verdict.

    match      — how strongly the personalised ranker wants this for *you*
    taste_fit  — content similarity to your own TF-IDF taste profile
    novelty    — how deep a cut it is (inverse popularity, catalog percentile)
    acclaim    — TMDB community score, percentile among well-voted movies
    freshness  — release-year percentile across the catalog
    """
    movie_id = int(movie_id)
    axes = []

    # -- personal match ----------------------------------------------------
    mine = train[(train[USER_COL] == int(user_id)) & (train[ITEM_COL] == movie_id)]
    if not mine.empty:
        r = float(mine.iloc[0][RATING_COL])
        match, match_detail = r / 5.0, f"You rated this {r:g}★"
    elif pool:
        ranks = {int(i): idx for idx, (i, _) in enumerate(pool)}
        if movie_id in ranks:
            match = 1.0 - ranks[movie_id] / max(len(pool), 1)
            match_detail = f"#{ranks[movie_id] + 1} of your {len(pool)} personalised picks"
        else:
            match, match_detail = 0.12, "Outside your personalised candidate pool"
    else:
        match, match_detail = 0.5, "No viewer context"
    axes.append({"key": "match", "label": "Personal match",
                 "value": round(match, 3), "detail": match_detail})

    # -- taste fit (content similarity to the user's own profile) ----------
    taste, taste_detail = 0.5, "No taste profile yet"
    u = cb.uidx_.get(int(user_id)) if cb is not None else None
    j = cb.item_id_to_index_.get(movie_id) if cb is not None else None
    if u is not None and j is not None:
        sims = (cb.item_features_ @ cb.profiles_[u].T).toarray().ravel()
        taste = float((sims < sims[j]).mean())
        taste_detail = f"Closer to your taste than {round(100 * taste)}% of the catalog"
    axes.append({"key": "taste", "label": "Taste fit",
                 "value": round(taste, 3), "detail": taste_detail})

    # -- novelty ------------------------------------------------------------
    nov = _pctile(tables["novelty"], rr._novelty(movie_id))
    n_raters = int(item_pop.get(movie_id, 0))
    axes.append({"key": "novelty", "label": "Novelty",
                 "value": round(nov, 3),
                 "detail": f"Rated by {n_raters} of {n_users} viewers"})

    # -- acclaim ------------------------------------------------------------
    c = tmdb_cache.get(str(movie_id)) or {}
    va, vc = c.get("vote_average"), c.get("vote_count", 0) or 0
    if va and vc >= 30:
        acclaim = _pctile(tables["votes"], float(va))
        acclaim_detail = f"TMDB {va:.1f} — above {min(99, round(100 * acclaim))}% of the catalog"
    else:
        avg = rr.item_avg_.get(movie_id)
        acclaim = (avg / 5.0) if avg else 0.5
        acclaim_detail = (f"MovieLens avg {avg:.1f}★ (too few TMDB votes)"
                          if avg else "Not enough votes to judge")
    axes.append({"key": "acclaim", "label": "Acclaim",
                 "value": round(acclaim, 3), "detail": acclaim_detail})

    # -- freshness ----------------------------------------------------------
    year = rr.year_.get(movie_id)
    fresh = _pctile(tables["years"], year) if year else 0.5
    axes.append({"key": "freshness", "label": "Freshness",
                 "value": round(fresh, 3),
                 "detail": f"Released {year}" if year else "Release year unknown"})

    # -- verdict ------------------------------------------------------------
    v = {a["key"]: a["value"] for a in axes}
    if v["match"] >= 0.7 and v["novelty"] <= 0.4:
        verdict = "A comfort pick — squarely in your lane, widely watched."
    elif v["match"] >= 0.55 and v["novelty"] >= 0.6:
        verdict = "A personal deep cut — strong match most viewers never find."
    elif v["novelty"] >= 0.7 and v["taste"] <= 0.5:
        verdict = "A stretch pick — far from your usual lane, high discovery value."
    elif v["acclaim"] >= 0.75 and v["novelty"] <= 0.45:
        verdict = "A crowd-pleaser — broadly acclaimed, low-risk."
    elif v["taste"] >= 0.7:
        verdict = "Close to your proven taste, with a twist of discovery."
    else:
        verdict = "A balanced pick — no single force dominates."

    return {"axes": axes, "verdict": verdict}
