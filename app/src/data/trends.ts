import type { PairRun, PlayerRun, TeamRun } from './types'

const WHAT = { point: 'Point', two: '2+ points', goal: 'Goal', cold: 'No point' } as const

/** "Point in 5 straight home games" */
export function runText(r: PlayerRun): string {
  const where = r.venue === 'home' ? ' home' : r.venue === 'away' ? ' road' : ''
  return `${WHAT[r.kind]} in ${r.n} straight${where}${where ? ' games' : ''}`
}
export const tally = (r: PlayerRun) => (r.kind === 'cold' ? '' : `${r.g} G, ${r.a} A`)
export const pairText = (r: PairRun) => `Both scored in their last ${r.n} together`
export function teamText(r: TeamRun): string {
  return r.kind === 'for4' ? `Scored 4+ in ${r.n} straight` : r.kind === 'against4' ? `Allowed 4+ in ${r.n} straight` : `Held to 2 or fewer in ${r.n} straight`
}
/** How unusual a run is, in words. */
export function rarity(r: { rate: number; one_in: number | null }): string {
  const pct = `${Math.round(r.rate * 100)}% of games this season`
  return r.one_in && r.one_in >= 2 ? `${pct} · a run this long: 1 in ${r.one_in}` : pct
}
/** The most unusual run for each player. */
export function bestPerPlayer(runs: PlayerRun[]): PlayerRun[] {
  const best = new Map<number, PlayerRun>()
  for (const r of runs) {
    const b = best.get(r.player_id)
    if (!b || (r.one_in ?? 0) > (b.one_in ?? 0)) best.set(r.player_id, r)
  }
  return [...best.values()].sort((a, b) => (b.one_in ?? 0) - (a.one_in ?? 0))
}
