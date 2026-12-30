// Data contract between the Python pipeline (docs/board.json) and the app.
// Nothing here is ever invented client-side: missing data stays null/empty.

export type LensKey = 'point' | 'assist' | 'goal' | 'sneaky_point' | 'sneaky_assist' | 'sneaky_goal' | 'pair' | 'two' | 'pp1' | 'btts2'

export interface Play {
  selection: string
  prob: number
  fair: string // American odds at our probability
  need: string // fair + edge margin: the worst price worth taking
  rationale: string
  player?: string
  team?: string
  pp?: number | null
  line?: number
  bias?: string | null
  read?: string
  both?: number
  n?: number
  verdict?: 'Yes' | 'No' | 'Maybe'
  players?: (number | null)[]
}

export interface TeamSide {
  abbr: string
  city: string
  name: string
  color: string
  color2: string
  record: string
  b2b: boolean
  goalie: string | null
  goalie_status: string | null
  goalie_news: string | null
  goalie_source: string | null
  sv: string | null
  gaa: string | null
  lineup_as_of: string | null
  lineup_checked?: string | null
  late_changes?: { at: string; kind: string; text: string }[]
  lineup_stale: boolean
  ga_rk: number | null
  gf_rk: number | null
  ppga_rk: number | null
  rates?: TeamRates
}

export interface Markets {
  moneyline: { away: string | null; home: string | null; provider: string | null; as_of: string | null }
  total: { line: number | null; over?: number | null; under?: number | null; provider: string | null; as_of: string | null; status?: string | null }
  book_moneyline?: { away: number | null; home: number | null; provider: string | null } | null
}

export interface Game {
  id: string
  game_id: number
  start_utc: string
  status: string | null
  venue: string
  away: TeamSide
  home: TeamSide
  markets: Markets
  lenses: Record<LensKey, Play[]>
  lineup?: GameLineup
  /** What makes each offense bullish or bearish tonight (nhl_props/reads.py). Absent on older boards. */
  read?: { away: OffenseRead; home: OffenseRead }
  smash?: { flag: boolean | null; kind: 'all' | 'side' | null; side: string | null; label: string; why: string }
  market?: MarketBlock | null
}

export interface MarketBlock {
  status: string | null
  line: number | null
  over: number | null
  under: number | null
  vig_total: number | null
  p_over: number | null
  fair_over: string | null
  fair_under: string | null
  implied_total: number | null
  ml_away: number | null
  ml_home: number | null
  vig_ml: number | null
  p_home: number | null
  xg_away: number | null
  xg_home: number | null
  tone: '' | 'good' | 'mid' | 'bad'
  xg_tone_away: '' | 'good' | 'mid' | 'bad'
  xg_tone_home: '' | 'good' | 'mid' | 'bad'
}

export interface Board {
  mode: 'live' | 'demo'
  date: string
  generated_utc: string
  lenses: Record<LensKey, string>
  default_slots: LensKey[]
  games: Game[]
  sources: Record<string, string>
  team_rates?: Record<string, TeamRates & { city: string; name: string; color: string; color2: string }>
  /** Team rates and player leaders for every window x venue cut (see nhl_props/splits.py). Absent on older snapshots. */
  splits?: Splits
  /** Role changes vs each team's previous game day (see nhl_props/line_changes.py). Absent on older snapshots. */
  line_changes?: { teams: Record<string, TeamChanges>; /** which points the line numbers count */ points?: string }
  /** Active runs and hot / cold lines for tonight's teams (nhl_props/trends.py). Absent on older boards. */
  trends?: Trends
  /** Set by the app when a board is loaded as a labeled historical snapshot. */
  snapshot_label?: string
}

export type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; board: Board }

// ---- Lines & Lineups ----
export interface LineupPlayer {
  name: string
  jersey: number | null
  pos: string | null
  slot: number | null
  player_id: number | null
  dfo_id: number | null
  gtd: boolean
  injury: string | null
  pp: number | null
  pk: number | null
  bias: string | null
  season: { gp: number; g: number; a: number; p: number; ppp: number; sog: number; toi_s: number } | null
  last5: { gp: number; g: number; a: number; p: number; ppp: number; sog: number; toi_s: number } | null
  l5_point_games: number
  gp: number
  move: { ev: number; pp: number; new: boolean }
  record?: string | null
  sv_pct?: string | null
  starts?: number
}

export interface TeamLineup {
  team: string
  as_of: string | null
  checked?: string | null
  stale: boolean
  source: string
  updated_dfo: string | null
  forwards: LineupPlayer[][]
  defense: LineupPlayer[][]
  goalies: LineupPlayer[][]
  pp: LineupPlayer[][]
  pk: LineupPlayer[][]
  injuries: { player: string; status: string | null; news: string | null }[]
  unit_ratings: Record<string, { rank: number; rating: number }> | null
}

export interface GameLineup {
  away: TeamLineup | null
  home: TeamLineup | null
}

// ---- Player Props ----
export interface GameLogRow {
  date: string
  game_id: number
  opp: string
  home: boolean
  tf?: number | null
  ta?: number | null
  ot?: string
  g: number
  a: number
  p: number
  sog: number
  pp_g: number
  toi_s: number
  pp_toi_s: number
}

export interface PlayerLog {
  id: number
  name: string
  team: string
  pos: string | null
  jersey: number | null
  log: GameLogRow[]
}

export type StatKey = 'g' | 'a' | 'p' | 'sog'

// ---- Team rates (six metrics, season + L5, ranks: 1 = most / best) ----
export interface TeamRates {
  gp: number | null
  pp_gp: number | null
  gf: number; gf_rk: number | null; gf_l5: number
  ga: number; ga_rk: number | null; ga_l5: number
  sf: number; sf_rk: number | null; sf_l5: number
  sa: number; sa_rk: number | null; sa_l5: number
  pp: number | null; pp_rk: number | null; pp_l5: number | null; pp_opps: number | null
  pk: number | null; pk_rk: number | null; pk_l5: number | null; pk_faced: number | null
  ppg: number; ppg_rk: number | null; ppga: number; ppga_rk: number | null
  gf_t?: number | null; ga_t?: number | null; sf_t?: number | null; sa_t?: number | null; pp_t?: number | null; pk_t?: number | null
  ppg_t?: number | null; ppga_t?: number | null
}

// ---- Splits: window (season / L10 / L5) x venue (all / home / away) ----
export type SplitWindow = 'season' | 'l10' | 'l5'
/** 'tonight' = each team in the venue it plays tonight (away team's road games, home team's home games). */
export type SplitVenue = 'all' | 'home' | 'away' | 'tonight'
export type DefenseView = 'opp' | 'own'
export interface SplitSel { window: SplitWindow; venue: SplitVenue; defense: DefenseView }

/** The six rates + ranks the rank strip reads. TeamRates (season) satisfies it; so does every split cut. */
export interface RateBlock {
  gp: number | null
  rec?: string
  gf: number | null; gf_rk: number | null
  ga: number | null; ga_rk: number | null
  sf: number | null; sf_rk: number | null
  sa: number | null; sa_rk: number | null
  pp: number | null; pp_rk: number | null
  pk: number | null; pk_rk: number | null
  /** Tiers (+2..-2, distance from league average in the stat's own spread). Absent on older boards. */
  gf_t?: number | null; ga_t?: number | null; sf_t?: number | null; sa_t?: number | null; pp_t?: number | null; pk_t?: number | null
}

export interface Leader { id: number; name: string; pos: string | null; gp: number; v: number }
export type LeaderBlock = Record<StatKey, Leader[]>

export interface Splits {
  windows: string[]
  venues: string[]
  teams: Record<string, Record<string, RateBlock>>
  leaders: Record<string, Record<string, LeaderBlock>>
  /** Every finished game per slate team, oldest first. */
  results?: Record<string, TeamResult[]>
}

export interface TeamResult { date: string; game_id: number; opp: string; home: boolean; tf: number; ta: number; ot: string }

// ---- Line changes ----
export interface LineMove {
  name: string
  player_id: number | null
  pos: string | null
  sec: 'F' | 'D'
  kind: 'up' | 'down' | 'new'
  /** line/pair last game (as listed), null when new */
  from: number | null
  to: number
  pp_from: number | null
  pp_to: number | null
  /** false when only the power-play role changed (or his whole line was just listed in a new spot) */
  line_changed: boolean
  mates: string[]
  ppg: number | null
  impact: number
  /** the seat next to his new linemates / the one he left (forwards whose line changed) */
  seat_to?: Seat | null
  seat_from?: Seat | null
}
/** What the third forward has produced next to a pair this season. */
export interface Seat {
  /** games the pair has skated together */
  pair_gp: number
  /** of those, games with a third forward on the line */
  gp: number
  /** the third forward's points per game with them; null under 5 games */
  pg: number | null
  /** his share of the line's points */
  share: number | null
  who: { name: string; gp: number; pg: number }[]
}
export interface LineCtx {
  line: number
  players: string[]
  /** games all three have skated as a line */
  trio_gp: number
  /** the two who have played together most, and how often */
  core: string[] | null
  core_gp: number
  core_pg: number | null
  tag: 'established' | 'familiar' | 'new'
  /** points per game: as a line when they have 10+ games together, else their separate rates added up */
  pg: number
  pg_kind: 'together' | 'separately'
  /** what this team's line slot has produced whoever was on it, and its rank among the same slot league-wide */
  slot_pg: number | null
  slot_rk: number | null
  slot_of: number | null
  slot_l10: number | null
}
export interface LineOut {
  name: string
  pos: string | null
  sec: 'F' | 'D'
  from: number
  pp_from: number | null
  ppg: number | null
  status: string
  news: string | null
  impact: number
  seat_from?: Seat | null
}
export interface TeamChanges {
  team: string
  opp: string
  home: boolean
  game_id: string
  source: string
  /** tonight's lines come from a beat reporter or the team, not a projection or last game's lines */
  confirmed: boolean
  as_of: string | null
  prev: { date: string | null; source: string; forwards: string[][]; defense: string[][]; pp: string[][] }
  moves: LineMove[]
  out: LineOut[]
  /** context for tonight's forward lines; absent on boards built before it was tracked */
  lines?: LineCtx[]
  /** lines that only traded places in the listing — not counted as changes */
  relabeled: { sec: 'F' | 'D'; a: number; b: number }[]
}

// ---- The read: bullish / bearish factors for one offense ----
export interface ReadItem {
  k: string
  tone: 'bull' | 'bear'
  label: string
  /** points added to "team scores 4+" over five seasons */
  team4: number
  /** points added to "a first-line forward gets 2+ points" */
  two: number
}
export interface OffenseRead {
  /** bullish factors minus bearish factors */
  net: number
  team4: number
  two: number
  items: ReadItem[]
}

// ---- Trends ----
interface TrendBase {
  team: string
  opp: string
  home: boolean
  game_id: string
  /** games in the run */
  n: number
  /** how often the same thing happens over the season, 0-1 */
  rate: number
  /** a run this long happens about once in this many tries at that rate */
  one_in: number | null
}
export interface PlayerRun extends TrendBase {
  kind: 'point' | 'two' | 'goal' | 'cold'
  venue: 'all' | 'home' | 'away'
  g: number
  a: number
  player_id: number
  name: string
  pos: string | null
  line: number | null
}
export interface PairRun extends TrendBase {
  players: string[]
  ids: (number | null)[]
  line: number
  together_gp: number
}
export interface TeamRun extends TrendBase {
  kind: 'for4' | 'against4' | 'held2'
}
export interface LineHeat {
  team: string
  opp: string
  home: boolean
  game_id: string
  slot: number
  tone: 'hot' | 'cold'
  window: number
  /** the slot's points per game over the window, and over the season */
  pg: number
  season: number
  diff: number
  /** the three forwards who filled the slot most often in the window, and in how many of its games */
  core: string[]
  same: number
  /** same: all three are on one line tonight; split: all dressed but not together; out: someone is not in the lineup */
  tonight: 'same' | 'split' | 'out' | 'unknown'
  tonight_line: number | null
  missing: string[]
}
export interface Trends {
  windows: number[]
  players: PlayerRun[]
  pairs: PairRun[]
  teams: TeamRun[]
  lines: Record<string, LineHeat[]>
}
