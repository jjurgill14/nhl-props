import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { PropsPage, type PropsTarget } from '../pages/Props'
import type { Board, GameLogRow, PlayerLog } from '../data/types'

const row = (game_id: number, p: number): GameLogRow => ({ date: `2026-11-${String(game_id).padStart(2, '0')}`, game_id, opp: 'TOR', home: true, tf: 3, ta: 2, g: 0, a: p, p, sog: 2, pp_g: 0, toi_s: 900, pp_toi_s: 60 })
// Ann plays games 1-6, Bob only 4-6: together they share 3 games, alone Ann has 6
const ann: PlayerLog = { id: 1, name: 'Ann Alpha', team: 'MTL', pos: 'C', jersey: 9, log: [1, 2, 3, 4, 5, 6].map((g) => row(g, 1)) }
const bob: PlayerLog = { id: 2, name: 'Bob Bravo', team: 'MTL', pos: 'L', jersey: 8, log: [4, 5, 6].map((g) => row(g, 0)) }
const board = { games: [], team_rates: {} } as unknown as Board

function Harness() {
  const [t, setT] = useState<PropsTarget>({ players: [1, 2], stat: 'p', line: 0.5 })
  return <PropsPage board={board} target={t} onChange={setT} />
}

describe('props page: hide a player without removing them', () => {
  beforeEach(() => {
    window.__PLAYERS__ = { '1': ann, '2': bob }
  })

  it('hiding one player keeps their card and shows the other alone; clicking again brings them back', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(await screen.findByText('Shared games')).toBeInTheDocument()
    expect(screen.getByText(/GAME LOG \(LAST 3\)/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide Bob Bravo' }))
    // Bob's card is still there, but the page now reads as Ann alone: her own six games and her own tiles
    expect(screen.getByText('Bob Bravo')).toBeInTheDocument()
    expect(screen.getByText(/GAME LOG \(LAST 6\)/)).toBeInTheDocument()
    expect(screen.getByText('L10 over 0.5 hit rate')).toBeInTheDocument()
    expect(screen.queryByText('Shared games')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show Bob Bravo' }))
    expect(screen.getByText(/GAME LOG \(LAST 3\)/)).toBeInTheDocument()
  })

  it('hiding the last player still showing brings everyone back', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(await screen.findByRole('button', { name: 'Hide Bob Bravo' }))
    await user.click(screen.getByRole('button', { name: 'Hide Ann Alpha' }))
    expect(screen.getByText('Shared games')).toBeInTheDocument()
  })
})
