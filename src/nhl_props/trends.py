"""Trends for tonight's slate: active runs for players, linemate pairs and teams, and which lines are
hot or cold over a short window.

Only teams playing tonight, and only players in tonight's lineup. Runs are counted over the games a
player actually played. Every run carries the season rate of the same event and how often a run that
long would happen at that rate, so a star doing what he always does reads differently from a surprise.
Line heat compares a team's line slot (by even-strength ice time) over its last N games with the same
slot's season rate, for N in WINDOWS, and says whether the same three forwards produced it.
"""
from __future__ import annotations

from collections import Counter, defaultdict

from . import analysis, line_context, results

WINDOWS = (2, 3, 5)
MIN_RUN = 2
HOT = 1.0          # points a game above / below the slot's season rate
MIN_GP = 8         # games before a rate means anything


def _run(flags: list[bool]) -> int:
    n = 0
    for f in reversed(flags):
        if not f:
            break
        n += 1
    return n


def _one_in(rate: float, n: int) -> int | None:
    p = rate ** n
    return round(1 / p) if p > 0 else None


def player_runs(log: list[dict], home_tonight: bool, top_role: bool) -> list[dict]:
    """`log`: the player's games oldest first, each {home, g, a, p}."""
    out = []
    if len(log) < MIN_GP:
        return out
    for venue, games in (("all", log), ("home" if home_tonight else "away", [x for x in log if x["home"] == home_tonight])):
        if len(games) < (MIN_GP if venue == "all" else 5):
            continue
        for kind, hit in (("point", lambda x: x["p"] >= 1), ("two", lambda x: x["p"] >= 2), ("goal", lambda x: x["g"] >= 1)):
            flags = [hit(x) for x in games]
            n = _run(flags)
            if n >= MIN_RUN:
                rate = sum(flags) / len(flags)
                run = games[-n:]
                out.append({"kind": kind, "venue": venue, "n": n, "g": sum(x["g"] for x in run), "a": sum(x["a"] for x in run),
                            "rate": round(rate, 3), "one_in": _one_in(rate, n)})
        if venue == "all" and top_role:
            flags = [x["p"] == 0 for x in games]
            n = _run(flags)
            if n >= MIN_RUN:
                rate = sum(flags) / len(flags)
                out.append({"kind": "cold", "venue": "all", "n": n, "g": 0, "a": 0, "rate": round(rate, 3), "one_in": _one_in(rate, n)})
    # a venue run that is just the tail of the same overall run adds nothing
    overall = {r["kind"]: r["n"] for r in out if r["venue"] == "all"}
    return [r for r in out if r["venue"] == "all" or r["n"] > overall.get(r["kind"], 0)]


def build(boxes: dict[int, list[dict]], games: list[dict]) -> dict:
    slate = {g[s]["abbr"] for g in games for s in ("away", "home")}
    # per-player logs and per-team per-game lines, oldest first
    logs: dict[int, list[dict]] = defaultdict(list)
    team_lines: dict[str, list[list[list[dict]]]] = defaultdict(list)
    team_scores: dict[str, list[tuple[int, int]]] = defaultdict(list)
    for gid in sorted(boxes, key=lambda k: (boxes[k][0].get("date") or "", k)):
        rows = boxes[gid]
        goals: Counter = Counter()
        for r in rows:
            if r.get("pos") == "G":
                continue
            goals[r["team"]] += analysis._i(r.get("goals"))
            if r["team"] in slate:
                logs[analysis._i(r.get("player_id"))].append({"home": str(r.get("home")) in ("1", "True", "true"), "g": analysis._i(r.get("goals")),
                                                              "a": analysis._i(r.get("assists")), "p": analysis._i(r.get("points"))})
        teams = list(goals)
        if len(teams) == 2:
            for t, o in ((teams[0], teams[1]), (teams[1], teams[0])):
                if t in slate:
                    team_scores[t].append((goals[t], goals[o]))
        la = analysis.read_csv(results.LINES_DIR / f"{gid}.csv")
        if la:
            for t, lines in line_context.game_lines(rows, la, {}, gid).items():
                if t in slate:
                    team_lines[t].append(lines)

    players, pairs, teams_out = [], [], []
    lines_out: dict[str, list[dict]] = {str(w): [] for w in WINDOWS}
    for g in games:
        for side, other in (("away", "home"), ("home", "away")):
            team, opp, home = g[side]["abbr"], g[other]["abbr"], side == "home"
            lu = (g.get("lineup") or {}).get(side)
            base = {"team": team, "opp": opp, "home": home, "game_id": g["id"]}
            if lu:
                for sec in ("forwards", "defense"):
                    for li, unit in enumerate(lu[sec]):
                        for e in unit:
                            top = sec == "forwards" and (li <= 1 or e.get("pp") == 1)
                            for r in player_runs(logs.get(e.get("player_id") or -1, []), home, top):
                                players.append({**base, **r, "player_id": e["player_id"], "name": e["name"], "pos": e.get("pos"),
                                                "line": li + 1 if sec == "forwards" else None})
                # linemate pairs on tonight's forward lines: both scored in each of their last n games on a line together
                hist = team_lines.get(team, [])
                for li, unit in enumerate(lu["forwards"]):
                    for i in range(len(unit)):
                        for j in range(i + 1, len(unit)):
                            a, b = unit[i], unit[j]
                            na, nb = analysis.norm(a["name"]), analysis.norm(b["name"])
                            flags = []
                            for lines in hist:
                                for l in lines:
                                    by = {p["n"]: p for p in l}
                                    if na in by and nb in by:
                                        flags.append(by[na]["pts"] > 0 and by[nb]["pts"] > 0)
                            n = _run(flags)
                            if n >= MIN_RUN and len(flags) >= 4:
                                rate = sum(flags) / len(flags)
                                pairs.append({**base, "players": [a["name"], b["name"]], "ids": [a.get("player_id"), b.get("player_id")],
                                              "line": li + 1, "n": n, "together_gp": len(flags), "rate": round(rate, 3), "one_in": _one_in(rate, n)})
            sc = team_scores.get(team, [])
            if len(sc) >= MIN_GP:
                for kind, hit in (("for4", lambda s: s[0] >= 4), ("against4", lambda s: s[1] >= 4), ("held2", lambda s: s[0] <= 2)):
                    flags = [hit(s) for s in sc]
                    n = _run(flags)
                    if n >= MIN_RUN:
                        rate = sum(flags) / len(flags)
                        teams_out.append({**base, "kind": kind, "n": n, "rate": round(rate, 3), "one_in": _one_in(rate, n)})
            # hot and cold line slots
            hist = team_lines.get(team, [])
            tonight = [[analysis.norm(e["name"]) for e in u] for u in (lu["forwards"] if lu else [])]
            names_tonight = {analysis.norm(e["name"]): e["name"] for u in (lu["forwards"] if lu else []) for e in u}
            for k in range(3):  # lines 1-3; fourth lines are too thin to call
                season = [sum(p["pts"] for p in lines[k]) for lines in hist if len(lines) > k]
                if len(season) < MIN_GP:
                    continue
                s_pg = sum(season) / len(season)
                for w in WINDOWS:
                    recent = [lines[k] for lines in hist[-w:] if len(lines) > k]
                    if len(recent) < w:
                        continue
                    pg = sum(p["pts"] for l in recent for p in l) / w
                    diff = pg - s_pg
                    if abs(diff) < HOT:
                        continue
                    trios = Counter(tuple(sorted(p["n"] for p in l)) for l in recent)
                    core, same = trios.most_common(1)[0]
                    disp = {p["n"]: p["name"] for l in recent for p in l}
                    where = next((j + 1 for j, u in enumerate(tonight) if set(core) <= set(u)), None)
                    missing = [disp[n] for n in core if n not in names_tonight]
                    lines_out[str(w)].append({**base, "slot": k + 1, "tone": "hot" if diff > 0 else "cold", "pg": round(pg, 2), "season": round(s_pg, 2),
                                              "diff": round(diff, 2), "core": [disp[n] for n in core], "same": same, "window": w,
                                              "tonight": "same" if where else ("out" if missing else "split") if lu else "unknown",
                                              "tonight_line": where, "missing": missing})
    return {"windows": list(WINDOWS), "players": players, "pairs": pairs, "teams": teams_out, "lines": lines_out}
