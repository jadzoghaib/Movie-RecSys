"""Run from backend/:  python -m pytest tests   (fits every model once, about a minute)"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

import api.main as api  # noqa: E402

VIEWERS = [1, 50, 200, 414, 610]
NOBODY = 99_999


@pytest.fixture(scope="module")
def client():
    with TestClient(api.app) as c:
        yield c


@pytest.fixture(autouse=True)
def fresh_limits():
    api._chat_log.clear()


def rails(client, viewer, **params):
    home = client.get("/api/home", params={"user_id": viewer, **params}).json()
    return {r["title"].split(" you liked")[0]: r["items"] for r in home["rails"]}, home


def rated(viewer):
    r = api.STATE["ratings"]
    return set(r[r.userId == viewer].movieId)


def test_no_film_the_viewer_already_rated(client):
    for viewer in VIEWERS:
        for model in api.STATE["models"]:
            items = client.get("/api/recommend", params={"user_id": viewer, "model": model, "n": 20}).json()["items"]
            assert items and not {m["movie_id"] for m in items} & rated(viewer), (viewer, model)
        assert not {m["movie_id"] for items in rails(client, viewer)[0].values() for m in items} & rated(viewer)


def test_genre_filter_fills_every_rail(client):
    for genre in ("Western", "Documentary", "Horror"):
        for params in ({}, {"model": "item_item_cf"}):
            for title, items in rails(client, 1, genre=genre, **params)[0].items():
                assert all(genre in m["genres"] for m in items), title
                if title in ("Popular now", "Because"):
                    assert len(items) == 14, (genre, title)


def test_viewer_without_ratings_gets_popular_films(client):
    popular = client.get("/api/recommend", params={"user_id": NOBODY, "n": 20}).json()["items"]
    popular = {m["movie_id"] for m in popular}
    for model in ("user_user_cf", "ltr_hybrid", "content_based"):
        items = client.get("/api/recommend", params={"user_id": NOBODY, "model": model}).json()["items"]
        assert len(items) == 10 and {m["movie_id"] for m in items} <= popular
    found, home = rails(client, NOBODY)
    assert len(found["Top picks for you"]) == 14 and len(home["arc"]["items"]) == 4


def test_bad_requests_are_refused(client):
    for n in (0, -1, 101):
        assert client.get("/api/recommend", params={"user_id": 1, "n": n}).status_code == 422
    assert client.get("/api/home", params={"user_id": 1, "explore": 9}).status_code == 422
    assert client.get("/api/movie/999999999").status_code == 404
    assert client.get("/api/recommend", params={"user_id": 1, "model": "x"}).status_code == 404
    titles = [m["title"] for m in rails(client, 1, anchor=999_999_999)[1]["arc"]["items"]]
    assert not any(t.isdigit() for t in titles)


def test_hidden_gems_exist_and_are_well_rated_by_few(client):
    gems = [m for m in api.STATE["item_meta"].values() if "Hidden Gem" in m.get("chips", [])]
    assert 100 < len(gems) < 2000
    for m in gems:
        assert api.STATE["item_pop"].get(m["movie_id"], 0) <= 10
        assert api.STATE["tmdb_cache"][str(m["movie_id"])]["vote_average"] >= 7.3


def ask(client, monkeypatch, intent, address="1.1.1.1", messages=None):
    monkeypatch.setattr(api, "parse_intent", lambda m: {"action": "recommend", "reply": "Here you go", **intent})
    return client.post("/api/chat", json={"user_id": 1, "messages": messages or [{"role": "user", "text": "x"}]},
                       headers={"x-forwarded-for": address})


def test_chat_keeps_to_the_genre(client, monkeypatch):
    for viewer_wants, avoid in ((["Western"], []), (["sci-fi", "Horror"], ["comedy"]), (["Documentary"], [])):
        films = ask(client, monkeypatch, {"genres": viewer_wants, "exclude_genres": avoid}).json()["movies"]
        assert len(films) == 12
        for m in films:
            genres = {g.lower() for g in m["genres"]}
            assert genres & {g.lower() for g in viewer_wants} and not genres & set(avoid)


def test_chat_says_when_nothing_fits(client, monkeypatch):
    r = ask(client, monkeypatch, {"genres": ["Western"], "exclude_genres": ["Western"]}).json()
    assert r["movies"] == [] and "nothing" in r["reply"]


def test_chat_limits(client, monkeypatch):
    replies = [ask(client, monkeypatch, {"genres": ["War"]}, "2.2.2.2").json()["action"] for _ in range(12)]
    assert replies == ["recommend"] * 10 + ["error"] * 2
    assert ask(client, monkeypatch, {}, "3.3.3.3").json()["action"] == "recommend"
    monkeypatch.setitem(api.CHAT_LIMITS, "total", (11, 60))
    assert ask(client, monkeypatch, {}, "4.4.4.4").json()["action"] == "error"
    assert ask(client, monkeypatch, {}, messages=[{"role": "user", "text": "x" * 2001}]).status_code == 422
