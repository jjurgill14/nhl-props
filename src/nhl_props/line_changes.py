"""Line changes for ICEBOARD's Line Changes screen.

For each team on the slate, compares tonight's lineup with the team's previous game-day lineup and
reports who really changed role: moved up, moved down, new in the lineup, or out of it.

Two lines that only traded places in the listing (same players, different order) are not a change:
prev lines are matched to tonight's lines by shared players, and a closed swap is treated as a relabel.
"""
from __future__ import annotations

from . import analysis, lineups, report

UNCONFIRMED = ("projected", "last game", "dfo projections", "daily faceoff")


def confirmed(source: str | None) -> bool:
    """True when tonight's lines come from a beat reporter or the team, not a projection or last game."""
    s = (source or "").strip().lower()
    return bool(s) and not s.startswith(UNCONFIRMED)


def prev_snapshot(team: str, date: str) -> tuple[str | None, dict | None]:
    """(date, last snapshot) from the team's most recent lineup day before `date`."""
    root = lineups.LINEUP_DIR
    if not root.exists():
        return None, None
    for d in sorted((p.name for p in root.iterdir() if p.is_dir()), reverse=True):
        if d >= date:
            continue
        files = sorted((root / d / team).glob("*.json")) if (root / d / team).exists() else []
        if files:
            return d, analysis.read_json(files[-1])
    return None, None


def _units(snap: dict, sec: str, n: int) -> list[list[str]]:
    out: list[list[str]] = [[] for _ in range(n)]
    for r in snap.get("lines", []):
        if r["section"] == sec and r.get("unit_no") and 1 <= r["unit_no"] <= n:
            out[r["unit_no"] - 1].append(r["player"])
    return out


def relabel_map(prev: list[list[str]], cur: list[list[str]], need: int) -> dict[int, int]:
    """prev line index -> tonight's index, only for lines that traded places as units (a closed swap).

    A prev line 'continues' as the cur line sharing at least `need` players. If following those links
    from a line leads back to it (1→2→1), the lines swapped labels and nobody's role changed."""
    link: dict[int, int] = {}
    for i, a in enumerate(prev):
        best, bj = 0, None
        for j, b in enumerate(cur):
            k = len(set(a) & set(b))
            if k > best:
                best, bj = k, j
        if bj is not None and best >= need:
            link[i] = bj
    out: dict[int, int] = {}
    for i, j in link.items():
        if i == j:
            continue
        seen, k = {i}, j
        while k in link and k not in seen:
            seen.add(k)
            k = link[k]
        if k == i:
            out[i] = j
    return out


def _ppg(season: dict | None) -> float | None:
    if not season or not season.get("gp"):
        return None
    return round(season["p"] / season["gp"], 2)


def _last(name: str) -> str:
    return name.split(" ", 1)[1] if " " in name else name


def team_changes(team: str, opp: str, home: bool, date: str, lineup: dict | None) -> dict | None:
    """`lineup` is lineup_view.team_lineup's output for tonight."""
    pdate, prev = prev_snapshot(team, date)
    if not lineup or not prev:
        return None
    prev_pp = report.pp_units(prev)
    prev_stats = {p["player"]: p for p in prev.get("players", [])}
    prev_pos = {r["player"]: r.get("pos") for r in prev.get("lines", []) if r["section"] in ("F", "D")}
    moves: list[dict] = []
    relabeled: list[dict] = []
    cur_names: set[str] = {e["name"] for u in lineup["goalies"] for e in u}
    prev_block: dict[str, list[list[str]]] = {}

    for sec, key, n, need in (("F", "forwards", 4, 2), ("D", "defense", 3, 2)):
        cur_units = [[e for e in u] for u in lineup[key]]
        cur = [[e["name"] for e in u] for u in cur_units]
        old = _units(prev, sec, n)
        prev_block[key] = old
        was = {p: i for i, u in enumerate(old) for p in u}
        swap = relabel_map(old, cur, need)
        relabeled += [{"sec": sec, "a": i + 1, "b": j + 1} for i, j in swap.items() if i < j]
        for j, unit in enumerate(cur_units):
            for e in unit:
                name = e["name"]
                cur_names.add(name)
                ppg = _ppg(e.get("season"))
                base = (ppg or 0) + 0.15
                pp_to, pp_from = e.get("pp"), prev_pp.get(name)
                mates = [_last(x["name"]) for x in unit if x["name"] != name]
                row = {"name": name, "player_id": e.get("player_id"), "pos": e.get("pos"), "sec": sec,
                       "to": j + 1, "pp_to": pp_to, "mates": mates, "ppg": ppg}
                if name not in was and name not in prev_pp:
                    w = 1 + (1 if j == 0 and sec == "F" else 0) + (1.5 if pp_to == 1 else 0.5 if pp_to == 2 else 0)
                    moves.append({**row, "kind": "new", "from": None, "pp_from": None, "line_changed": True,
                                  "impact": round(base * w, 3)})
                    continue
                i = was.get(name)
                eff = swap.get(i, i) if i is not None else None  # where his old line sits tonight
                line_changed = eff is not None and eff != j
                pp_changed = (pp_from or 3) != (pp_to or 3)
                if not line_changed and not pp_changed:
                    continue
                w = 0.0
                if line_changed:
                    w += (abs(eff - j) + (1 if sec == "F" and min(eff, j) == 0 else 0)) * (1 if sec == "F" else 0.5)
                if pp_changed:
                    w += 1.5 if 1 in (pp_from, pp_to) else 0.5
                if line_changed:
                    kind = "up" if j < eff else "down"
                else:
                    kind = "up" if (pp_to or 3) < (pp_from or 3) else "down"
                moves.append({**row, "kind": kind, "from": (i + 1) if i is not None else None, "pp_from": pp_from,
                              "line_changed": line_changed, "impact": round(base * w, 3)})

    inj = {i["player"]: i for i in lineup.get("injuries", [])}
    out = []
    for key in ("forwards", "defense"):
        for i, unit in enumerate(prev_block[key]):
            for name in unit:
                if name in cur_names:
                    continue
                st = inj.get(name) or {}
                ppg = _ppg((prev_stats.get(name) or {}).get("season"))
                out.append({"name": name, "pos": prev_pos.get(name), "sec": "F" if key == "forwards" else "D",
                            "from": i + 1, "pp_from": prev_pp.get(name), "ppg": ppg,
                            "status": st.get("status") or "Not in lineup", "news": st.get("news"),
                            "impact": round((ppg or 0) + (0.3 if prev_pp.get(name) == 1 else 0), 3)})
    moves.sort(key=lambda m: -m["impact"])
    out.sort(key=lambda m: -m["impact"])
    src = lineup.get("source")
    pp_prev = [[], []]
    for p, u in prev_pp.items():
        pp_prev[u - 1].append(p)
    return {"team": team, "opp": opp, "home": home, "source": src, "confirmed": confirmed(src),
            "as_of": lineup.get("as_of"),
            "prev": {"date": pdate, "source": prev.get("source_name") or "Daily Faceoff", **prev_block, "pp": pp_prev},
            "moves": moves, "out": out, "relabeled": relabeled}


def build(games: list[dict], date: str) -> dict:
    """`games` are the board's game dicts (with 'away'/'home' abbr and 'lineup')."""
    teams = {}
    for g in games:
        a, h = g["away"]["abbr"], g["home"]["abbr"]
        for team, opp, home, side in ((a, h, False, "away"), (h, a, True, "home")):
            tc = team_changes(team, opp, home, date, (g.get("lineup") or {}).get(side))
            if tc:
                tc["game_id"] = g["id"]
                teams[team] = tc
    return {"teams": teams}
