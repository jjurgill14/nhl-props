"""The read: what makes each offense bullish or bearish tonight.

Only factors that held up over five seasons (docs/claude 19) are used, each with its measured size:
points added to 'team scores 4+' and to 'a first-line forward gets 2+ points'. Goalie factors use the
opposing starter's track record (five seasons of history plus this season), not this season's split.
"""
from __future__ import annotations

import csv
import gzip
from collections import defaultdict

from . import analysis, results

# key -> (points on team 4+ goals, points on first-line forward 2+)
SIZE = {
    "opp_leaky": (10, 5), "strong_off": (7, 5), "home": (4.5, 3), "opp_b2b": (4, 2), "weak_goalie": (3.5, 2), "heating": (3, 2),
    "weak_off": (-9, -5), "opp_stingy": (-8, -4), "own_b2b": (-6, -2.5), "strong_goalie": (-5, -2.5), "opp_d_tight": (-3, 0),
}
QUARTER = 8                 # top / bottom quarter of 32 teams
MIN_GP_TREND = 10           # heating / tightening only count from a team's 11th game
GOALIE_MIN_SHOTS = 1500
GOALIE_WEAK, GOALIE_STRONG = 0.9045, 0.9095   # edges of the bottom two and top two fifths of starters' track records


def goalie_records(boxes: dict[int, list[dict]]) -> dict[str, tuple[int, int]]:
    """normalized name -> (shots against, saves) over the history files plus this season's boxscores."""
    rec: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    hist = results.DATA / "history"
    this_season = {str(g)[:4] for g in boxes}
    for f in sorted(hist.glob("goalies_*.csv.gz")):
        if f.name[8:12] in this_season:   # this season comes from the boxscores below
            continue
        with gzip.open(f, "rt") as fh:
            for r in csv.DictReader(fh):
                k = analysis.norm(r["player"])
                rec[k][0] += analysis._i(r.get("shots_against"))
                rec[k][1] += analysis._i(r.get("saves"))
    for rows in boxes.values():
        for r in rows:
            if r.get("pos") == "G":
                k = analysis.norm(r.get("full_name") or r["player"])
                rec[k][0] += analysis._i(r.get("shots_against"))
                rec[k][1] += analysis._i(r.get("saves"))
    return {k: (v[0], v[1]) for k, v in rec.items()}


def _trend(games: list[dict], key: str) -> float | None:
    """last-3 average minus season average for goals for ('gf') or against ('ga')."""
    if len(games) < MIN_GP_TREND + 3:
        return None
    v = [g[key] for g in games]
    return sum(v[-3:]) / 3 - sum(v) / len(v)


def offense_read(team: dict, opp: dict, home: bool, tg: dict[str, list[dict]], goalies: dict) -> dict:
    """`team` / `opp` are the board's team sides (abbr, b2b, goalie, goalie_status, rates)."""
    a, o = team["abbr"], opp["abbr"]
    tr, orr = team.get("rates") or {}, opp.get("rates") or {}
    items: list[dict] = []

    def add(k: str, label: str) -> None:
        items.append({"k": k, "tone": "bull" if SIZE[k][0] > 0 else "bear", "label": label, "team4": SIZE[k][0], "two": SIZE[k][1]})

    if orr.get("ga_rk") and orr["ga_rk"] <= QUARTER:
        add("opp_leaky", f"{o} has been leaky all season ({orr['ga']:.2f} goals allowed a game)")
    if orr.get("ga_rk") and orr["ga_rk"] > 32 - QUARTER:
        add("opp_stingy", f"{o} has been stingy all season ({orr['ga']:.2f} goals allowed a game)")
    if tr.get("gf_rk") and tr["gf_rk"] <= QUARTER:
        add("strong_off", f"{a} is a top-quarter offense ({tr['gf']:.2f} goals a game)")
    if tr.get("gf_rk") and tr["gf_rk"] > 32 - QUARTER:
        add("weak_off", f"{a} is a bottom-quarter offense ({tr['gf']:.2f} goals a game)")
    if home:
        add("home", f"{a} is at home")
    if opp.get("b2b"):
        add("opp_b2b", f"{o} played last night")
    if team.get("b2b"):
        add("own_b2b", f"{a} played last night")
    g = opp.get("goalie")
    if g:
        sa, sv = goalies.get(analysis.norm(g), (0, 0))
        if sa >= GOALIE_MIN_SHOTS:
            pct = sv / sa
            sure = "" if (opp.get("goalie_status") or "") == "Confirmed" else ", not yet confirmed"
            if pct < GOALIE_WEAK:
                add("weak_goalie", f"{g} in net for {o}: below-average track record ({pct:.3f}{sure})")
            elif pct > GOALIE_STRONG:
                add("strong_goalie", f"{g} in net for {o}: strong track record ({pct:.3f}{sure})")
    up = _trend(tg.get(a, []), "gf")
    if up is not None and up >= 1.0:
        add("heating", f"{a} is scoring {up:.1f} a game above its pace over the last 3")
    tight = _trend(tg.get(o, []), "ga")
    if tight is not None and tight <= -1.0:
        add("opp_d_tight", f"{o} has allowed {-tight:.1f} a game under its pace over the last 3")
    items.sort(key=lambda i: -abs(i["team4"]))
    bull = sum(1 for i in items if i["tone"] == "bull")
    return {"net": bull - (len(items) - bull), "team4": round(sum(i["team4"] for i in items), 1),
            "two": round(sum(i["two"] for i in items), 1), "items": items}


def build(boxes: dict[int, list[dict]], games: list[dict]) -> None:
    """Adds 'read': {'away': ..., 'home': ...} to each board game."""
    tg = analysis.team_games(boxes)
    goalies = goalie_records(boxes)
    for g in games:
        g["read"] = {"away": offense_read(g["away"], g["home"], False, tg, goalies),
                     "home": offense_read(g["home"], g["away"], True, tg, goalies)}
