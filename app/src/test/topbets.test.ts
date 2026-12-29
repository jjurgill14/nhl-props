import { describe, expect, it } from 'vitest'
import { candidates, fairOdds, spread, topBets } from '../data/topbets'
import type { Board, OffenseRead, Play } from '../data/types'

const read = (team4: number, two: number, net: number): OffenseRead => ({ net, team4, two, items: [] })
const play = (selection: string, team: string, prob: number, line = 1): Play => ({ selection, team, prob, line, pp: 1, fair: '', need: '', rationale: '', players: [1] })
const game = (id: string, away: string, home: string, ra: OffenseRead, rh: OffenseRead, start = '2099-01-01T00:00:00Z') => ({
  id, start_utc: start, away: { abbr: away }, home: { abbr: home }, read: { away: ra, home: rh },
  lenses: {
    point: [play(`${away} Star · 1+ point`, away, 0.7), play(`${home} Star · 1+ point`, home, 0.7)],
    two: [play(`${away} Star · 2+ points`, away, 0.3), play(`${home} Star · 2+ points`, home, 0.3)],
    pair: [play(`${away} A + B · both 1+ point`, away, 0.4), play(`${home} A + B · both 1+ point`, home, 0.4)],
  },
})
const board = (games: unknown[]) => ({ games }) as unknown as Board

describe('top bets', () => {
  it('moves the model probability by the read, in points', () => {
    const b = board([game('1', 'AAA', 'HHH', read(-9, -5, -1), read(17, 10, 2))])
    const two = candidates(b, 'two')
    expect(two[0].team).toBe('HHH')
    expect(two[0].adj).toBeCloseTo(0.389, 2) // +10, scaled by the room a 30% play has left
    expect(two[1].adj).toBeCloseTo(0.255, 2)
  })
  it('shrinks the shift for plays that are already likely', () => {
    const g = game('1', 'AAA', 'HHH', read(0, 0, 0), read(17, 10, 2))
    g.lenses.point = [play('HHH Star · 1+ point', 'HHH', 0.74)]
    expect(candidates(board([g]), 'point')[0].adj).toBeCloseTo(0.773, 2)
  })
  it('gives players off the top line and top power play half the read', () => {
    const g = game('1', 'AAA', 'HHH', read(0, 0, 0), read(17, 10, 2))
    g.lenses.two = [{ ...play('HHH Depth · 2+ points', 'HHH', 0.2, 3), pp: null }]
    expect(candidates(board([g]), 'two')[0].adj).toBeCloseTo(0.25)
  })
  it('leaves out games that have started', () => {
    const b = board([game('1', 'AAA', 'HHH', read(0, 0, 0), read(0, 0, 0), '2020-01-01T00:00:00Z')])
    expect(candidates(b, 'point')).toHaveLength(0)
  })
  it('the short list takes a combo and a single from the strongest reads, and fills a thin slate to five', () => {
    const strong = board([game('1', 'AAA', 'HHH', read(10, 6, 2), read(12, 7, 2)), game('2', 'BBB', 'JJJ', read(8, 5, 1), read(-8, -4, -1))])
    const top = topBets(strong)
    expect(top).toHaveLength(6)
    expect(top.slice(0, 2).map((b) => b.team)).toEqual(['HHH', 'HHH'])
    expect(top.some((b) => b.team === 'JJJ')).toBe(false)
    expect(top[1].kind).toBe('two') // 30% + 7 clears the 2+ floor
    const thin = board([game('1', 'AAA', 'HHH', read(-5, -3, -1), read(4.5, 3, 1))])
    expect(topBets(thin)).toHaveLength(5)
  })
  it('caps a column at two plays per team and prices the break-even', () => {
    const g = game('1', 'AAA', 'HHH', read(0, 0, 0), read(0, 0, 0))
    g.lenses.point = [0.8, 0.7, 0.6].map((p, i) => play(`AAA P${i} · 1+ point`, 'AAA', p))
    expect(spread(candidates(board([g]), 'point'), 8)).toHaveLength(2)
    expect(fairOdds(0.6)).toBe('-150')
    expect(fairOdds(0.25)).toBe('+300')
  })
})
