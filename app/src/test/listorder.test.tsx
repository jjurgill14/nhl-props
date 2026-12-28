import { describe, expect, it } from 'vitest'
import { playRank } from '../pages/Board'
import type { Game } from '../data/types'

const g = (id: string, kind: 'all' | 'side' | null, side: string | null, implied: number | null, xa: number | null, xh: number | null) =>
  ({ id, away: { abbr: 'AAA' }, home: { abbr: 'HHH' }, smash: { flag: !!kind, kind, side }, market: implied == null ? null : { implied_total: implied, xg_away: xa, xg_home: xh } }) as unknown as Game
const order = (gs: Game[]) =>
  [...gs].sort((a, b) => playRank(a)[0] - playRank(b)[0] || playRank(a)[1] - playRank(b)[1]).map((x) => x.id)

describe('list order inside a start time', () => {
  it('puts all-around smash games first, then one-sided, then the rest, with no-line games last', () => {
    const games = [g('noline', null, null, null, null, null), g('plain', null, null, 6.1, 3.0, 3.1), g('side', 'side', 'HHH', 6.2, 2.7, 3.5), g('all', 'all', null, 6.5, 3.2, 3.3)]
    expect(order(games)).toEqual(['all', 'side', 'plain', 'noline'])
  })
  it('ranks all-around by implied total and one-sided by the favored team’s expected goals', () => {
    expect(order([g('all-lo', 'all', null, 6.4, 3.2, 3.2), g('all-hi', 'all', null, 6.8, 3.4, 3.4)])).toEqual(['all-hi', 'all-lo'])
    expect(order([g('side-lo', 'side', 'AAA', 6.3, 3.3, 2.9), g('side-hi', 'side', 'HHH', 6.0, 2.4, 3.6)])).toEqual(['side-hi', 'side-lo'])
  })
})
