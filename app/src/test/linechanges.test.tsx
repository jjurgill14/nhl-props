import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LineChangesPage } from '../pages/LineChanges'
import type { Board, LineMove, TeamChanges } from '../data/types'

const mv = (name: string, kind: LineMove['kind'], from: number | null, to: number, extra: Partial<LineMove> = {}): LineMove => ({
  name, player_id: 1, pos: 'C', sec: 'F', kind, from, to, pp_from: null, pp_to: null, line_changed: true, mates: ['Mate'], ppg: 0.5, impact: 1, ...extra,
})
const tc = (team: string, opp: string, source: string, confirmed: boolean, moves: LineMove[], extra: Partial<TeamChanges> = {}): TeamChanges => ({
  team, opp, home: false, game_id: '01', source, confirmed, as_of: null,
  prev: { date: '2026-12-20', source: 'x', forwards: [['Al Up', 'Bo Down', 'Cy Gone']], defense: [], pp: [[], []] },
  moves, out: [], relabeled: [], ...extra,
})
const board = {
  games: [{ id: '01', away: { abbr: 'BOS', city: 'Boston', name: 'Bruins' }, home: { abbr: 'NYI', city: 'New York', name: 'Islanders' }, lineup: { away: { forwards: [], defense: [] }, home: { forwards: [], defense: [] } } }],
  line_changes: {
    teams: {
      BOS: tc('BOS', 'NYI', 'Belle Fraser', true, [mv('Al Up', 'up', 2, 1, { impact: 2 }), mv('Bo Down', 'down', 1, 3), mv('Dee Pair', 'up', 3, 2, { sec: 'D', pos: 'LD' })], {
        out: [{ name: 'Cy Gone', pos: 'LW', sec: 'F', from: 1, pp_from: 1, ppg: 0.4, status: 'DTD', news: null, impact: 0.7 }],
        relabeled: [{ sec: 'F', a: 2, b: 3 }],
      }),
      NYI: tc('NYI', 'BOS', 'Projected', false, [mv('Pat Proj', 'up', 3, 2), mv('Ned New', 'new', null, 4)], { home: true }),
    },
  },
} as unknown as Board

describe('line changes page', () => {
  it('sorts moves into up, down and in-and-out columns, forwards by default', () => {
    render(<LineChangesPage board={board} onLineups={() => {}} onPlayer={() => {}} onPlayers={() => {}} />)
    const up = screen.getByRole('region', { name: 'Moved up' })
    expect(within(up).getByText('Al Up')).toBeInTheDocument()
    expect(within(up).getByText('Pat Proj')).toBeInTheDocument()
    expect(within(up).queryByText('Dee Pair')).not.toBeInTheDocument() // defense is behind the filter
    expect(within(screen.getByRole('region', { name: 'Moved down' })).getByText('Bo Down')).toBeInTheDocument()
    const io = screen.getByRole('region', { name: 'In and out' })
    expect(within(io).getByText('Cy Gone')).toBeInTheDocument()
    expect(within(io).getByText('Ned New')).toBeInTheDocument()
    expect(screen.getByText(/BOS L2 and L3/)).toBeInTheDocument() // the swap is explained, not counted
  })

  it('"Confirmed today only" drops teams whose lines are a projection', async () => {
    const user = userEvent.setup()
    render(<LineChangesPage board={board} onLineups={() => {}} onPlayer={() => {}} onPlayers={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Confirmed today only' }))
    expect(screen.queryByText('Pat Proj')).not.toBeInTheDocument()
    expect(screen.queryByText('Ned New')).not.toBeInTheDocument()
    expect(screen.getByText('Al Up')).toBeInTheDocument()
  })

  it('clicking a row opens that team\u2019s before and after', async () => {
    const user = userEvent.setup()
    render(<LineChangesPage board={board} onLineups={() => {}} onPlayer={() => {}} onPlayers={() => {}} />)
    await user.click(screen.getByRole('button', { name: /Al Up, BOS at NYI/ }))
    const dlg = screen.getByRole('dialog')
    expect(within(dlg).getByText('Boston Bruins')).toBeInTheDocument()
    expect(within(dlg).getAllByText(/LAST GAME · DEC 20/)).toHaveLength(2) // forwards and defense
    expect(within(dlg).getByText('Gone')).toHaveClass('gone')
  })
})
