import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Board } from '../pages/Board'
import { etBucket, etTime } from '../data/time'
import type { Board as BoardData, Game, TeamSide } from '../data/types'

const team = (abbr: string, city: string, name: string): TeamSide => ({
  abbr, city, name, color: '#fff', color2: '#000', record: '5-5-0', b2b: false,
  goalie: 'G', goalie_status: 'Confirmed', goalie_news: null, goalie_source: null, sv: '.900', gaa: '3.00',
  lineup_as_of: '2026-11-07T20:00:00Z', lineup_stale: false, ga_rk: 10, gf_rk: 10, ppga_rk: 10,
})

const game = (id: string, start_utc: string, away: TeamSide, home: TeamSide, plays = true): Game => ({
  id, game_id: Number(id), start_utc, status: 'FUT', venue: 'Arena', away, home,
  markets: { moneyline: { away: '+120', home: '-140', provider: 'Daily Faceoff', as_of: null }, total: { line: null, provider: null, as_of: null } },
  lenses: {
    point: plays ? [{ selection: `${away.abbr} guy · 1+ point`, prob: 0.6, fair: '-150', need: '-130', rationale: 'because' }] : [],
    assist: [], goal: [], sneaky_point: [], sneaky_assist: [], sneaky_goal: [],
    pair: [], two: [], pp1: [], btts2: [],
  },
})

// Nov 7 2026 is EST (DST ended Nov 1): 17:30Z = 12:30 PM ET, 00:00Z next day = 7:00 PM ET.
const fixture: BoardData = {
  mode: 'live', date: '2026-11-07', generated_utc: '2026-11-07T10:00:00Z',
  lenses: { point: 'Point', assist: 'Assist', goal: 'Goal', sneaky_point: 'Sneaky point', sneaky_assist: 'Sneaky assist', sneaky_goal: 'Sneaky goal', pair: 'Pair', two: '2+ points', pp1: 'PP1 mates', btts2: 'Both teams 2+' },
  default_slots: ['point', 'pair', 'two'],
  games: [
    game('01', '2026-11-07T17:30:00Z', team('FLA', 'Florida', 'Panthers'), team('WSH', 'Washington', 'Capitals')),
    game('02', '2026-11-08T00:00:00Z', team('MTL', 'Montreal', 'Canadiens'), team('TOR', 'Toronto', 'Maple Leafs')),
    game('03', '2026-11-08T00:30:00Z', team('NJD', 'New Jersey', 'Devils'), team('NYI', 'New York', 'Islanders'), false),
  ],
  sources: { moneyline: 'Daily Faceoff' },
}

describe('Eastern Time handling', () => {
  it('formats and buckets in America/New_York with DST handled', () => {
    expect(etTime('2026-11-07T17:30:00Z')).toBe('12:30 PM') // EST
    expect(etTime('2026-10-07T23:00:00Z')).toBe('7:00 PM') // EDT
    expect(etBucket('2026-11-08T00:30:00Z')).toBe('7:30')
    expect(etBucket('2026-11-08T00:00:00Z')).toBe('7')
  })
})

describe('The Board', () => {
  it('renders every game with three equal play slots', () => {
    render(<Board board={fixture} />)
    expect(screen.getByTestId('matchup-count')).toHaveTextContent('3 GAMES')
    expect(screen.getAllByRole('button', { name: /Open .* breakdown/ })).toHaveLength(3)
    expect(screen.getAllByText('OPEN BREAKDOWN ↗')).toHaveLength(3)
    expect(screen.getAllByText('No verified play yet').length).toBeGreaterThan(0)
  })

  it('filters by puck-drop chip including half-hour starts', async () => {
    const user = userEvent.setup()
    render(<Board board={fixture} />)
    await user.click(screen.getByRole('button', { name: '7:30' }))
    expect(screen.getByTestId('matchup-count')).toHaveTextContent('1 OF 3 GAME')
    expect(screen.getByText('New Jersey')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^All/ }))
    expect(screen.getByTestId('matchup-count')).toHaveTextContent('3 GAMES')
  })

  it('team search narrows without breaking the time filter', async () => {
    const user = userEvent.setup()
    render(<Board board={fixture} />)
    await user.click(screen.getByRole('button', { name: '7' }))
    await user.type(screen.getByLabelText('Search teams'), 'toronto')
    expect(screen.getByTestId('matchup-count')).toHaveTextContent('1 OF 3 GAME')
    await user.clear(screen.getByLabelText('Search teams'))
    await user.type(screen.getByLabelText('Search teams'), 'florida')
    expect(screen.getByTestId('matchup-count')).toHaveTextContent('0 OF 3 GAMES') // Florida plays at 12:30, not 7
  })

  it('switches between Cards and List', async () => {
    const user = userEvent.setup()
    render(<Board board={fixture} />)
    await user.click(screen.getByTitle('Compact list layout'))
    expect(screen.getByText('TOP PLAY 01 + RATIONALE')).toBeInTheDocument()
    expect(screen.getByTitle('Compact list layout')).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByTitle('Card layout'))
    expect(screen.queryByText('TOP PLAY 01 + RATIONALE')).not.toBeInTheDocument()
  })

  it('opens the breakdown drawer for the clicked matchup and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<Board board={fixture} />)
    await user.click(screen.getAllByRole('button', { name: /Open MTL at TOR breakdown/ })[0])
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Toronto Maple Leafs')
    expect(within(dialog).getByText('unavailable')).toBeInTheDocument() // no total feed → no invented number
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lets a play slot be swapped for another lens', async () => {
    const user = userEvent.setup()
    render(<Board board={fixture} />)
    await user.selectOptions(screen.getByLabelText('Play slot 1'), 'two')
    // slot 3 is already '2+ points', so slots 1 and 3 both show the empty 2+ lens on all three games
    expect(screen.getAllByText(/2\+ points: nothing clears the bar/).length).toBe(6)
    expect(screen.queryByText(/FLA guy · 1\+ point/)).not.toBeInTheDocument()
  })

  it('labels a snapshot board as not tonight', () => {
    render(<Board board={{ ...fixture, mode: 'demo', snapshot_label: 'Snapshot of 2026-11-06 · real data, not tonight' }} />)
    expect(screen.getByText(/real data, not tonight/)).toBeInTheDocument()
    expect(screen.getByText(/ICEBOARD \/ SNAPSHOT/)).toBeInTheDocument()
  })
})

describe('entry points into player props', () => {
  it('a play on a card opens props for its players without opening the drawer', async () => {
    const user = userEvent.setup()
    const onProps = vi.fn()
    const withIds = { ...fixture, games: fixture.games.map((g) => ({ ...g, lenses: { ...g.lenses, point: g.lenses.point.map((p) => ({ ...p, players: [8484153] })) } })) }
    render(<Board board={withIds} onProps={onProps} />)
    await user.click(screen.getAllByTitle('Open player props')[0])
    expect(onProps).toHaveBeenCalledWith({ players: [8484153], stat: 'p', line: 0.5 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('game state badge', () => {
  it('uses the clock when the schedule pull is stale', async () => {
    const { gameState } = await import('../components/GameCard')
    const t0 = Date.parse('2026-11-12T17:00:00Z')
    expect(gameState('FUT', '2026-11-12T17:00:00Z', t0 - 60_000).label).toBe('UPCOMING')
    expect(gameState('FUT', '2026-11-12T17:00:00Z', t0 + 60_000).label).toBe('IN PROCESS')
    expect(gameState('OFF', '2026-11-12T17:00:00Z', t0 + 60_000).label).toBe('FINAL')
    expect(gameState('LIVE', '2026-11-12T17:00:00Z', t0 - 60_000).label).toBe('IN PROCESS')
    expect(gameState('LIVE', '2026-11-12T17:00:00Z', t0 + 3.5 * 3600_000).label).toBe('FINAL')
  })
})

import { fitName, inkShift, surname } from '../components/Badge'
describe('badge lettering', () => {
  const widths = { A: 0.46, B: 0.47, C: 0.45, E: 0.44, H: 0.47, I: 0.18, K: 0.48, L: 0.43, M: 0.48, N: 0.48, O: 0.47, P: 0.45, R: 0.47, S: 0.46, T: 0.45, V: 0.46, Y: 0.46, Z: 0.46, '-': 0.3 }
  it('takes the surname, uppercased, accents stripped', () => {
    expect(surname('David Pastrňák')).toBe('PASTRNAK')
    expect(surname('Ryan Nugent-Hopkins')).toBe('NUGENT-HOPKINS')
  })
  it('keeps short names at full size and shrinks long ones to fit the hem', () => {
    expect(fitName('ZACHA', widths)).toBe(131.39)
    const long = fitName('NUGENT-HOPKINS', widths)
    expect(long).toBeLessThan(131.39)
    expect(long).toBeGreaterThanOrEqual(40)
  })
  it('nudges text right so the ink, not the advance box, is centred', () => {
    const bearings: Record<string, [number, number]> = { '3': [0, 0.079], C: [0, 0.056], E: [0, 0.046] }
    // the font has no left bearing: a lone "3" at 216px sits 0.079*216/2 = 8.5 left of centre
    expect(inkShift('3', 216, 0, bearings)).toBeCloseTo(8.53, 1)
    // names also get half the trailing letter-spacing back
    expect(inkShift('CE', 76, 6, bearings)).toBeCloseTo(0.046 * 76 / 2 + 3, 2)
    expect(inkShift('CE', 76, 6, undefined)).toBe(0)
    expect(inkShift('', 76, 6, bearings)).toBe(0)
  })
})

import { LateStrip } from '../components/GameCard'
describe('late change strip', () => {
  it('renders nothing without changes and a red strip with IN/OUT when there are', () => {
    const g = game('99', '2026-11-17T02:30:00Z', team('VAN', 'Vancouver', 'Canucks'), team('UTA', 'Utah', 'Mammoth'))
    const { container } = render(<LateStrip game={g} />)
    expect(container.innerHTML).toBe('')
    g.home.late_changes = [
      { at: '2026-11-17T02:27:39Z', kind: 'move', text: 'Anders Lee: L1→L2' },
      { at: '2026-11-17T02:27:39Z', kind: 'in', text: 'IN: Logan Cooley (was DTD) → L1, PP1' },
    ]
    render(<LateStrip game={g} />)
    expect(screen.getByText('LATE CHANGE')).toBeInTheDocument()
    expect(screen.getByText(/Logan Cooley/)).toBeInTheDocument()
    expect(screen.queryByText(/Anders Lee/)).toBeNull() // moves hide behind the IN/OUT headline
  })
})
