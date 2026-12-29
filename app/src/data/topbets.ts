import type { Board, Game, OffenseRead, Play } from './types'

export type BetKind = 'point' | 'two' | 'pair'
export interface Bet {
  kind: BetKind
  play: Play
  game: Game
  team: string
  opp: string
  home: boolean
  read: OffenseRead | null
  /** the model's probability for the play */
  model: number
  /** model probability moved by the read, in the same percentage points the five-season study measured */
  adj: number
  /** tonight's lines for this team were reported today (beat reporter or team); null when unknown */
  confirmed: boolean | null
}

const BASE_TWO = 0.214 // how often a first-line forward gets 2+ points: the baseline the read's sizes were measured against
const clamp = (p: number) => Math.min(0.97, Math.max(0.02, p))

/** American odds at probability p. */
export function fairOdds(p: number): string {
  const v = p >= 0.5 ? -Math.round((p / (1 - p)) * 100) : Math.round(((1 - p) / p) * 100)
  return v > 0 ? `+${v}` : String(v)
}

/** The read was measured on first-line forwards; players off the top line and top power play get half of it. */
function readShift(kind: BetKind, play: Play, read: OffenseRead | null): number {
  if (!read) return 0
  const top = kind === 'pair' ? play.line === 1 : play.line === 1 || play.pp === 1
  // The sizes were measured on an event that happens 21% of the time. A play that is already likely has less room
  // to move, so the shift shrinks in proportion to the room left (and is never larger than what was measured).
  const room = Math.min(1, (1 - play.prob) / (1 - BASE_TWO))
  return (read.two / 100) * (top ? 1 : 0.5) * room
}

/** Every candidate play of one kind on games that haven't started, best first. */
export function candidates(board: Board, kind: BetKind, now: number = Date.now()): Bet[] {
  const out: Bet[] = []
  for (const g of board.games) {
    if (new Date(g.start_utc).getTime() <= now) continue
    for (const play of g.lenses[kind] ?? []) {
      const team = play.team
      if (!team || (team !== g.away.abbr && team !== g.home.abbr)) continue
      const home = team === g.home.abbr
      const read = g.read?.[home ? 'home' : 'away'] ?? null
      const tc = board.line_changes?.teams[team]
      out.push({ kind, play, game: g, team, opp: home ? g.away.abbr : g.home.abbr, home, read, model: play.prob, adj: clamp(play.prob + readShift(kind, play, read)), confirmed: tc ? tc.confirmed : null })
    }
  }
  return out.sort((a, b) => b.adj - a.adj)
}

/** Best `n` of a list with at most `perTeam` from any one team, so one game can't fill a column. */
export function spread(bets: Bet[], n: number, perTeam = 2): Bet[] {
  const seen = new Map<string, number>()
  const out: Bet[] = []
  for (const b of bets) {
    const k = seen.get(b.team) ?? 0
    if (k >= perTeam) continue
    seen.set(b.team, k + 1)
    out.push(b)
    if (out.length === n) break
  }
  return out
}

const STRONG = 6 // points on 'team scores 4+': about two bullish factors net
const TWO_FLOOR = 0.3 // a 2+ play has to be at least this likely to be the single picked for an offense

/** The night's top bets: the best pair and the best single from each of the strongest reads, five to ten in all. */
export function topBets(board: Board, now: number = Date.now()): Bet[] {
  const by = { point: candidates(board, 'point', now), two: candidates(board, 'two', now), pair: candidates(board, 'pair', now) }
  const reads = new Map<string, OffenseRead>()
  for (const b of [...by.point, ...by.pair]) if (b.read) reads.set(b.team, b.read)
  const ranked = [...reads.entries()].sort((a, b) => b[1].team4 - a[1].team4)
  let teams = ranked.filter(([, r]) => r.team4 >= STRONG && r.net >= 1).slice(0, 5)
  if (teams.length < 3) teams = ranked.filter(([, r]) => r.team4 > 0).slice(0, 3)
  const out: Bet[] = []
  for (const [team] of teams) {
    const pair = by.pair.find((b) => b.team === team)
    const two = by.two.find((b) => b.team === team)
    const single = two && two.adj >= TWO_FLOOR ? two : by.point.find((b) => b.team === team)
    if (pair) out.push(pair)
    if (single) out.push(single)
  }
  // a thin slate: fill to five with the next-best plays not already in
  const key = (b: Bet) => b.kind + b.play.selection
  const have = new Set(out.map(key))
  for (const b of [...by.pair, ...by.point].sort((a, c) => c.adj - a.adj)) {
    if (out.length >= 5) break
    if (!have.has(key(b))) { out.push(b); have.add(key(b)) }
  }
  return out.slice(0, 10)
}
