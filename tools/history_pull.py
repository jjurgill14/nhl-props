"""Pull prior seasons' skater game logs (points, shots, even-strength and power-play ice time) for studies.

    PYTHONPATH=src python tools/history_pull.py 20252026 20242025 ...

Writes data/history/skaters_<season>.csv.gz — one row per skater per regular-season game. This is study data
only (line-vs-defense, travel, rest); nothing on the board reads it.

Primary source: the NHL stats REST API's per-game skater reports (two reports, paged 100 rows at a time).
Fallback if that report shape isn't available: one boxscore + one time-on-ice call per game (the same calls
the nightly job makes), threaded.
"""
from __future__ import annotations

import csv
import gzip
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from nhl_props.common import NHL_STATS, get_json, log  # noqa: E402
from nhl_props import results  # noqa: E402

OUT = ROOT / "data" / "history"
FIELDS = ["game_id", "date", "team", "opp", "home", "player_id", "player", "pos", "goals", "assists", "points",
          "ev_points", "pp_points", "sog", "toi_s", "ev_toi_s", "pp_toi_s"]
PAGE = 100
SORT = json.dumps([{"property": "gameId", "direction": "ASC"}, {"property": "playerId", "direction": "ASC"}])


KIND = "skater"  # "goalie" when pulling goalie game logs


def _page(report: str, season: str, lo: str, hi: str, start: int) -> dict:
    url = (f"{NHL_STATS}/{KIND}/{report}?isAggregate=false&isGame=true&start={start}&limit={PAGE}"
           f"&sort={SORT}&cayenneExp=gameTypeId=2 and seasonId={season}"
           f' and gameDate>="{lo}" and gameDate<="{hi} 23:59:59"')
    return get_json(url)


def _windows(season: str) -> list[tuple[str, str]]:
    """10-day date windows across the season. The API refuses to page past row 10,000, and ten days of
    games is about 2,700 skater rows, so every window stays far under the cap."""
    from datetime import date, timedelta
    d, end = date(int(season[:4]), 9, 20), date(int(season[4:]), 5, 10)
    out = []
    while d <= end:
        out.append((d.isoformat(), (d + timedelta(days=9)).isoformat()))
        d += timedelta(days=10)
    return out


def _window(report: str, season: str, lo: str, hi: str) -> list[dict]:
    first = _page(report, season, lo, hi, 0)
    rows, total = list(first.get("data", [])), int(first.get("total") or 0)
    for start in range(PAGE, total, PAGE):
        rows.extend(_page(report, season, lo, hi, start).get("data", []))
    if total >= 10000:
        raise RuntimeError(f"{report} {lo}..{hi}: window hit the 10,000-row cap")
    return rows


def _report(report: str, season: str) -> list[dict]:
    rows: list[dict] = []
    with ThreadPoolExecutor(6) as ex:
        for part in ex.map(lambda w: _window(report, season, *w), _windows(season)):
            rows.extend(part)
    if not rows or "gameId" not in rows[0]:
        raise RuntimeError(f"{report}: no per-game rows (keys: {sorted(rows[0])[:12] if rows else 'none'})")
    seen, uniq = set(), []
    for r in rows:  # windows don't overlap, but be safe
        k = (r["gameId"], r["playerId"])
        if k not in seen:
            seen.add(k)
            uniq.append(r)
    log.info("%s %s: %d rows", report, season, len(uniq))
    return uniq


def bulk(season: str) -> list[dict]:
    summ, toi = _report("summary", season), _report("timeonice", season)
    t = {(r["gameId"], r["playerId"]): r for r in toi}
    out = []
    for r in summ:
        x = t.get((r["gameId"], r["playerId"]), {})
        out.append({
            "game_id": r["gameId"], "date": r.get("gameDate"), "team": r.get("teamAbbrev"), "opp": r.get("opponentTeamAbbrev"),
            "home": int(r.get("homeRoad") == "H"), "player_id": r["playerId"], "player": r.get("skaterFullName"),
            "pos": r.get("positionCode"), "goals": r.get("goals"), "assists": r.get("assists"), "points": r.get("points"),
            "ev_points": r.get("evPoints"), "pp_points": r.get("ppPoints"), "sog": r.get("shots"),
            "toi_s": round(x.get("timeOnIce") or r.get("timeOnIcePerGame") or 0),
            "ev_toi_s": round(x["evTimeOnIce"]) if x.get("evTimeOnIce") is not None else None,
            "pp_toi_s": round(x["ppTimeOnIce"]) if x.get("ppTimeOnIce") is not None else None,
        })
    return out


GOALIE_FIELDS = ["game_id", "date", "team", "opp", "home", "player_id", "player", "started", "toi_s",
                 "shots_against", "saves", "goals_against", "decision"]


def goalies(season: str) -> list[dict]:
    """One row per goalie appearance, from the stats API's per-game goalie summary."""
    global KIND
    KIND = "goalie"
    try:
        rows = _report("summary", season)
    finally:
        KIND = "skater"
    out = []
    for r in rows:
        dec = "W" if r.get("wins") else "L" if r.get("losses") else "O" if r.get("otLosses") else ""
        out.append({"game_id": r["gameId"], "date": r.get("gameDate"), "team": r.get("teamAbbrev"),
                    "opp": r.get("opponentTeamAbbrev"), "home": int(r.get("homeRoad") == "H"),
                    "player_id": r["playerId"], "player": r.get("goalieFullName"), "started": r.get("gamesStarted"),
                    "toi_s": round(r.get("timeOnIce") or 0), "shots_against": r.get("shotsAgainst"),
                    "saves": r.get("saves"), "goals_against": r.get("goalsAgainst"), "decision": dec})
    return out


def _one_game(gid: int) -> list[dict]:
    try:
        rows = [r for r in results.boxscore_rows(results.fetch_boxscore(gid)) if r["pos"] != "G"]
        toi = results.fetch_toi(gid)
    except Exception as e:  # a missing game number or a transient failure: skip, report the count at the end
        log.warning("game %s: %s", gid, e)
        return []
    out = []
    for r in rows:
        x = toi.get(r["player_id"], {})
        out.append({"game_id": gid, "date": r["date"], "team": r["team"], "opp": r["opp"], "home": r["home"],
                    "player_id": r["player_id"], "player": x.get("full_name") or r["player"], "pos": r["pos"],
                    "goals": r["goals"], "assists": r["assists"], "points": r["points"], "ev_points": None,
                    "pp_points": None, "sog": r["sog"], "toi_s": x.get("toi_s") or results._toi_secs(r.get("toi")),
                    "ev_toi_s": x.get("ev_toi_s"), "pp_toi_s": x.get("pp_toi_s")})
    return out


def per_game(season: str) -> list[dict]:
    year = season[:4]
    ids = [int(f"{year}02{n:04d}") for n in range(1, 1313)]
    out = []
    with ThreadPoolExecutor(8) as ex:
        for part in ex.map(_one_game, ids):
            out.extend(part)
    return out


def main(seasons: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if seasons and seasons[0] == "--goalies":
        for season in seasons[1:]:
            rows = sorted(goalies(season), key=lambda r: (r["game_id"], r["team"], r["player_id"]))
            with gzip.open(OUT / f"goalies_{season}.csv.gz", "wt", newline="") as f:
                w = csv.DictWriter(f, fieldnames=GOALIE_FIELDS)
                w.writeheader()
                w.writerows(rows)
            print(f"{season}: {len(rows)} goalie appearances, {len({r['game_id'] for r in rows})} games")
        return
    for season in seasons:
        t0 = time.time()
        try:
            rows, how = bulk(season), "bulk reports"
        except Exception as e:
            log.warning("%s: bulk pull failed (%s) — falling back to per-game calls", season, e)
            rows, how = per_game(season), "per-game calls"
        if not rows:
            log.error("%s: nothing pulled", season)
            continue
        rows.sort(key=lambda r: (r["game_id"], r["team"], r["player_id"]))
        path = OUT / f"skaters_{season}.csv.gz"
        with gzip.open(path, "wt", newline="") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            w.writerows(rows)
        games = len({r["game_id"] for r in rows})
        log.info("%s: %d skater-games, %d games via %s in %.0fs -> %s", season, len(rows), games, how, time.time() - t0, path.name)
        print(f"{season}: {len(rows)} skater-games, {games} games, {how}")


if __name__ == "__main__":
    main(sys.argv[1:] or ["20252026"])
