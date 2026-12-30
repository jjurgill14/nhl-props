"""Line context for ICEBOARD's Line Changes screen: what each line has produced, how long its players
have been together, and what the 'seat' next to a pair has been worth.

Everything is built from what actually happened on the ice this season: boxscores for points and ice
time, lines_actual (shift overlap) for who skated with whom. A game's forwards are grouped into lines
from their top linemates, and the lines are ordered by even-strength ice time (most = slot 1).

Points are even-strength points where the season file has them (tools/history_pull.py), because a line
seat is an even-strength job; games missing from that file fall back to all points.
"""
from __future__ import annotations

import csv
import gzip
from collections import defaultdict

from . import analysis, results

HISTORY = results.DATA / "history"
MIN_TOGETHER = 10   # games a trio needs before its production 'together' is shown
MIN_SEAT = 5        # games a pair needs with a third forward before the seat gets a number
ESTABLISHED, FAMILIAR = 15, 5
SHRINK = 15         # games of line-slot average blended into a seat's record when ranking moves


def _season_of(date: str) -> str:
    y, m = int(date[:4]), int(date[5:7])
    a = y if m >= 9 else y - 1
    return f"{a}{a + 1}"


def ev_points(date: str) -> dict[tuple[int, int], int]:
    """(game_id, player_id) -> even-strength points, from the season's history file if present."""
    f = HISTORY / f"skaters_{_season_of(date)}.csv.gz"
    out: dict[tuple[int, int], int] = {}
    if f.exists():
        with gzip.open(f, "rt") as fh:
            for r in csv.DictReader(fh):
                out[(int(r["game_id"]), int(r["player_id"]))] = analysis._i(r.get("ev_points"))
    return out


def _mates(cell: str | None) -> list[str]:
    out = []
    for part in (cell or "").split(";"):
        part = part.strip()
        if part and "(" in part:
            out.append(analysis.norm(part[: part.rfind("(")].strip()))
    return out


def game_lines(box_rows: list[dict], line_rows: list[dict], evp: dict, gid: int) -> dict[str, list[list[dict]]]:
    """team -> lines (slot order), each a list of {'n': norm name, 'name', 'pts', 'toi'} for that game."""
    fw: dict[str, dict[str, dict]] = defaultdict(dict)
    for r in box_rows:
        if r.get("pos") in ("G", "D"):
            continue
        name = r.get("full_name") or r["player"]
        pid = analysis._i(r.get("player_id"))
        pts = evp.get((gid, pid), analysis._i(r.get("points")))
        fw[r["team"]][analysis.norm(name)] = {"n": analysis.norm(name), "name": name, "pts": pts, "toi": analysis._i(r.get("ev_toi_s"))}
    top: dict[tuple[str, str], list[str]] = {}
    for r in line_rows:
        k = (r["team"], analysis.norm(r["player"]))
        top[k] = _mates(r.get("linemates_f"))
        # the boxscore's ice-time split is missing for some games; total shift time still orders the lines
        p = fw.get(r["team"], {}).get(k[1])
        if p and not p["toi"]:
            p["toi"] = analysis._i(r.get("shift_toi_s"))
    out: dict[str, list[list[dict]]] = {}
    for team, ps in fw.items():
        left = dict(ps)
        lines = []
        for n in sorted(ps, key=lambda k: -ps[k]["toi"]):
            if n not in left:
                continue
            line = [left.pop(n)]
            for m in top.get((team, n), []):
                if m in left and len(line) < 3:
                    line.append(left.pop(m))
            lines.append(line)
        lines.sort(key=lambda l: (len(l) < 2, -(sum(p["toi"] for p in l) / len(l))))  # loose singles last
        out[team] = lines
    return out


def build_history(boxes: dict[int, list[dict]], date: str) -> dict:
    """One pass over the season: slot production per team, and pair / trio / seat records."""
    evp = ev_points(date)
    slot: dict[str, list[list[int]]] = defaultdict(list)      # team -> per game [pts slot1..4]
    pair: dict[tuple, dict] = defaultdict(lambda: {"n": 0, "pts": 0, "both": 0})
    trio: dict[tuple, dict] = defaultdict(lambda: {"n": 0, "pts": 0})
    seat: dict[tuple, dict] = defaultdict(lambda: {"n": 0, "seat": 0, "line": 0, "who": defaultdict(lambda: [0, 0, ""])})
    solo: dict[tuple, list[int]] = defaultdict(lambda: [0, 0])  # (team, n) -> [games, pts]
    ev_games = 0
    for gid in sorted(boxes):
        la = analysis.read_csv(results.LINES_DIR / f"{gid}.csv")
        if not la:
            continue
        rows = boxes[gid]
        ev_games += any((gid, analysis._i(r.get("player_id"))) in evp for r in rows)
        for team, lines in game_lines(rows, la, evp, gid).items():
            slot[team].append([sum(p["pts"] for p in l) for l in lines[:4]] + [0] * (4 - len(lines[:4])))
            for l in lines:
                for p in l:
                    solo[(team, p["n"])][0] += 1
                    solo[(team, p["n"])][1] += p["pts"]
                ns = sorted(p["n"] for p in l)
                by = {p["n"]: p for p in l}
                for i in range(len(ns)):
                    for j in range(i + 1, len(ns)):
                        a, b = ns[i], ns[j]
                        d = pair[(team, a, b)]
                        d["n"] += 1
                        d["pts"] += by[a]["pts"] + by[b]["pts"]
                        d["both"] += by[a]["pts"] > 0 and by[b]["pts"] > 0
                        if len(l) == 3:
                            c = next(x for x in ns if x not in (a, b))
                            s = seat[(team, a, b)]
                            s["n"] += 1
                            s["seat"] += by[c]["pts"]
                            s["line"] += sum(p["pts"] for p in l)
                            w = s["who"][c]
                            w[0] += 1
                            w[1] += by[c]["pts"]
                            w[2] = by[c]["name"]
                if len(l) == 3:
                    t = trio[(team, *ns)]
                    t["n"] += 1
                    t["pts"] += sum(p["pts"] for p in l)
    return {"slot": slot, "pair": pair, "trio": trio, "seat": seat, "solo": solo,
            "ev_share": round(ev_games / max(1, sum(1 for g in boxes if (results.LINES_DIR / f"{g}.csv").exists())), 3)}


def _slot_table(slot: dict[str, list[list[int]]]) -> dict[str, list[dict]]:
    """team -> [{pg, rk, l10} for slot 1..4], ranked against the same slot on every team."""
    out: dict[str, list[dict]] = {}
    for team, games in slot.items():
        out[team] = []
        for k in range(4):
            v = [g[k] for g in games]
            out[team].append({"pg": round(sum(v) / len(v), 2) if v else None,
                              "l10": round(sum(v[-10:]) / len(v[-10:]), 2) if v else None, "gp": len(v)})
    for k in range(4):
        order = sorted((t for t in out if out[t][k]["pg"] is not None), key=lambda t: -out[t][k]["pg"])
        for i, t in enumerate(order, 1):
            out[t][k]["rk"] = i
            out[t][k]["of"] = len(order)
    return out


def _tag(n: int) -> str:
    return "established" if n >= ESTABLISHED else "familiar" if n >= FAMILIAR else "new"


def seat_for(hist: dict, team: str, a: str, b: str) -> dict | None:
    """What the third forward has produced next to a and b (display names)."""
    k = (team, *sorted((analysis.norm(a), analysis.norm(b))))
    s = hist["seat"].get(k)
    pr = hist["pair"].get(k, {"n": 0})
    if not s or s["n"] < MIN_SEAT:
        return {"pair_gp": pr["n"], "gp": s["n"] if s else 0, "pg": None, "share": None, "who": []}
    who = sorted(s["who"].values(), key=lambda w: -w[0])[:3]
    return {"pair_gp": pr["n"], "gp": s["n"], "pg": round(s["seat"] / s["n"], 2),
            "share": round(s["seat"] / s["line"], 2) if s["line"] else None,
            "who": [{"name": w[2], "gp": w[0], "pg": round(w[1] / w[0], 2)} for w in who]}


def team_lines(hist: dict, slots: dict, team: str, forwards: list[list[dict]]) -> list[dict]:
    """Context for each of tonight's forward lines (lineup_view units)."""
    out = []
    for k, unit in enumerate(forwards[:4]):
        names = [e["name"] for e in unit]
        ns = sorted(analysis.norm(n) for n in names)
        t = hist["trio"].get((team, *ns), {"n": 0, "pts": 0}) if len(ns) == 3 else {"n": 0, "pts": 0}
        core, core_n, core_pts = None, 0, 0
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                a, b = sorted((analysis.norm(names[i]), analysis.norm(names[j])))
                p = hist["pair"].get((team, a, b))
                if p and p["n"] > core_n:
                    core, core_n, core_pts = [names[i], names[j]], p["n"], p["pts"]
        sep = 0.0
        for n in names:
            g, pts = hist["solo"].get((team, analysis.norm(n)), [0, 0])
            sep += pts / g if g else 0
        together = t["n"] >= MIN_TOGETHER
        sl = (slots.get(team) or [{}] * 4)[k]
        out.append({"line": k + 1, "players": names, "trio_gp": t["n"],
                    "core": core, "core_gp": core_n, "core_pg": round(core_pts / core_n, 2) if core_n else None,
                    "tag": _tag(core_n),
                    "pg": round(t["pts"] / t["n"], 2) if together else round(sep, 2), "pg_kind": "together" if together else "separately",
                    "slot_pg": sl.get("pg"), "slot_rk": sl.get("rk"), "slot_of": sl.get("of"), "slot_l10": sl.get("l10")})
    return out


PP_VALUE = {1: 0.2, 2: 0.06}  # rough power-play points a game for a forward on each unit; ranking only


def annotate(hist: dict, slots: dict, tc: dict, lines: list[dict]) -> None:
    """Add seat value to a team's moves / outs (line_changes.team_changes output) and re-rank them."""
    team = tc["team"]
    prev_f = tc["prev"]["forwards"]
    was = {p: u for u in prev_f for p in u}

    def slot_third(line_no: int | None) -> float:
        sl = (slots.get(team) or [{}] * 4)[(line_no or 4) - 1] if line_no and line_no <= 4 else {}
        return (sl.get("pg") or 0) / 3

    def worth(seat: dict | None, line_no: int | None) -> float:
        """Seat value for ranking: the seat's own record, pulled toward the line slot's average when games are few."""
        base = slot_third(line_no)
        if not seat or seat.get("pg") is None:
            return base
        return (seat["gp"] * seat["pg"] + SHRINK * base) / (seat["gp"] + SHRINK)

    def pp_delta(a, b) -> float:
        return PP_VALUE.get(b, 0) - PP_VALUE.get(a, 0)

    for m in tc["moves"]:
        if m["sec"] != "F":
            m["impact"] = round(m["impact"] * 0.1, 3)  # defense pairs rank below every forward move
            continue
        cur_mates = next((l["players"] for l in lines if l["line"] == m["to"]), [])
        cur_mates = [n for n in cur_mates if n != m["name"]]
        prev_mates = [n for n in was.get(m["name"], []) if n != m["name"]]
        m["seat_to"] = seat_for(hist, team, *cur_mates) if len(cur_mates) == 2 else None
        m["seat_from"] = seat_for(hist, team, *prev_mates) if len(prev_mates) == 2 else None
        v_to, v_from = worth(m["seat_to"], m["to"]), worth(m["seat_from"], m["from"])
        ppd = pp_delta(m.get("pp_from"), m.get("pp_to"))
        own = 0.5 + (m.get("ppg") or 0)  # the same seat matters more for a player who scores
        if not m["line_changed"]:
            m["impact"] = round(abs(ppd) * 3.2 * own - 0.25, 3)
        elif m["kind"] == "down":
            m["impact"] = round((v_from + max(0, -ppd)) * own, 3)
        else:
            m["impact"] = round((v_to + max(0, ppd)) * own, 3)
    for o in tc["out"]:
        if o["sec"] != "F":
            o["impact"] = round(o["impact"] * 0.1, 3)
            continue
        prev_mates = [n for n in was.get(o["name"], []) if n != o["name"]]
        o["seat_from"] = seat_for(hist, team, *prev_mates) if len(prev_mates) == 2 else None
        o["impact"] = round((worth(o["seat_from"], o["from"]) + PP_VALUE.get(o.get("pp_from"), 0)) * (0.5 + (o.get("ppg") or 0)), 3)
    tc["moves"].sort(key=lambda m: -m["impact"])
    tc["out"].sort(key=lambda m: -m["impact"])


def build(boxes: dict[int, list[dict]], games: list[dict], changes: dict, date: str) -> dict:
    """Adds 'lines' to each team in `changes` (line_changes.build output) and seat value to its moves."""
    hist = build_history(boxes, date)
    slots = _slot_table(hist["slot"])
    for g in games:
        for side in ("away", "home"):
            lu = (g.get("lineup") or {}).get(side)
            team = g[side]["abbr"]
            tc = changes["teams"].get(team)
            if not lu or not tc:
                continue
            tc["lines"] = team_lines(hist, slots, team, lu["forwards"])
            annotate(hist, slots, tc, tc["lines"])
    changes["points"] = "even strength" if hist["ev_share"] >= 0.9 else "all points" if hist["ev_share"] == 0 else "even strength where available"
    changes["ev_share"] = hist["ev_share"]
    return changes
