import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LineChangesPage } from '../pages/LineChanges'
import { bestPerPlayer, runText } from '../data/trends'
import type { Board, LineHeat, PlayerRun } from '../data/types'

const base = { team: 'BUF', opp: 'FLA', home: false, game_id: '01' }
const run = (name: string, id: number, kind: PlayerRun['kind'], n: number, one_in: number, extra: Partial<PlayerRun> = {}): PlayerRun => ({ ...base, kind, venue: 'all', n, g: n, a: 1, rate: 0.5, one_in, player_id: id, name, pos: 'C', line: 1, ...extra })
const heat = (slot: number, tone: 'hot' | 'cold', window: number, same: number, tonight: LineHeat['tonight'], diff: number): LineHeat => ({ ...base, slot, tone, window, pg: 4, season: 2.5, diff, core: ['A One', 'B Two', 'C Three'], same, tonight, tonight_line: tonight === 'same' ? slot : null, missing: tonight === 'out' ? ['C Three'] : [] })
const board = {
  games: [{ id: '01', away: { abbr: 'BUF' }, home: { abbr: 'FLA' } }],
  line_changes: { teams: {} },
  trends: {
    windows: [2, 3, 5],
    players: [run('Short Run', 1, 'point', 2, 4), run('Long Run', 2, 'point', 5, 86), run('Long Run', 2, 'goal', 3, 20), run('Ice Cold', 3, 'cold', 4, 9)],
    pairs: [{ ...base, players: ['A One', 'B Two'], ids: [1, 2], line: 1, n: 3, together_gp: 20, rate: 0.5, one_in: 8 }],
    teams: [],
    lines: { '2': [], '3': [heat(2, 'hot', 3, 2, 'out', 2.5), heat(1, 'hot', 3, 3, 'same', 1.2), heat(3, 'cold', 3, 3, 'same', -1.4)], '5': [] },
  },
} as unknown as Board

describe('trends', () => {
  it('describes a run and keeps the most unusual one per player', () => {
    expect(runText(run('x', 1, 'two', 4, 9, { venue: 'home' }))).toBe('2+ points in 4 straight home games')
    expect(bestPerPlayer(board.trends!.players.filter((r) => r.kind !== 'cold')).map((r) => `${r.name} ${r.kind}`)).toEqual(['Long Run point', 'Short Run point'])
  })

  it('shows hot lines with the same three together first, and filters runs by length', async () => {
    const user = userEvent.setup()
    render(<LineChangesPage board={board} onLineups={() => {}} onPlayer={() => {}} onPlayers={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Trends' }))
    const hot = within(screen.getByRole('region', { name: 'Hot lines' })).getAllByRole('button')
    expect(hot[0]).toHaveTextContent('BUF L1')
    expect(hot[0]).toHaveTextContent('Same three all 3 games')
    expect(hot[0]).toHaveTextContent('Together again tonight')
    expect(hot[1]).toHaveTextContent('Three not in the lineup')
    // default run length is 3: the two-game run is hidden, the five-gamer shows
    const runs = screen.getByRole('region', { name: 'Player runs' })
    expect(within(runs).getByText('Long Run')).toBeInTheDocument()
    expect(within(runs).queryByText('Short Run')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Cold runs' })).getByText('Ice Cold')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '2 games' }))
    expect(within(screen.getByRole('region', { name: 'Player runs' })).getByText('Short Run')).toBeInTheDocument()
  })
})
