import { useMemo, useState } from 'react'
import type { Board as BoardData, Game, LensKey, SplitSel } from '../data/types'
import { DEFAULT_SPLIT } from '../data/splits'
import { SplitToggles } from '../components/SplitToggles'
import { bucketOrder, etBucket, etTime, longDate, etStamp } from '../data/time'
import { GameCard } from '../components/GameCard'
import { CompactRow } from '../components/CompactRow'
import { Drawer } from '../components/Drawer'

/** List order inside a start time: all-around smash games, then one-sided, then the rest.
 *  All-around games rank by the market's implied total (most goals expected first); one-sided games by the
 *  favored team's expected goals; the rest by the higher of the two teams' expected goals. No line goes last. */
export function playRank(g: Game): [number, number] {
  const m = g.market
  if (g.smash?.kind === 'all') return [0, -(m?.implied_total ?? 0)]
  if (g.smash?.kind === 'side') return [1, -((g.smash.side === g.away.abbr ? m?.xg_away : m?.xg_home) ?? 0)]
  return [2, m ? -Math.max(m.xg_away ?? 0, m.xg_home ?? 0) : 1]
}

export function matchesTeam(g: Game, term: string): boolean {
  if (!term) return true
  const hay = `${g.away.abbr} ${g.away.city} ${g.away.name} ${g.home.abbr} ${g.home.city} ${g.home.name}`.toLowerCase()
  return hay.includes(term)
}

interface Props {
  board: BoardData
  snapshotControls?: React.ReactNode
  onLineups?: (id: string) => void
  onProps?: (t: { players: number[]; stat?: 'g' | 'a' | 'p' | 'sog'; line?: number }) => void
  onMatchup?: (id: string) => void
  sel?: SplitSel
  onSel?: (s: SplitSel) => void
}

export function Board({ board, snapshotControls, onLineups, onProps, onMatchup, sel = DEFAULT_SPLIT, onSel }: Props) {
  const [time, setTime] = useState<string>('all')
  const [view, setView] = useState<'cards' | 'list'>('cards')
  const [term, setTerm] = useState('')
  const [smashOnly, setSmashOnly] = useState(false)
  const [slots, setSlots] = useState<LensKey[]>(board.default_slots)
  const [open, setOpen] = useState<string | null>(null)

  const games = board.games
  const buckets = useMemo(() => {
    const seen = new Map<string, number>()
    for (const g of games) seen.set(etBucket(g.start_utc), bucketOrder(g.start_utc))
    return [...seen.entries()].sort((a, b) => a[1] - b[1]).map(([k]) => k)
  }, [games])
  const activeTime = buckets.includes(time) ? time : 'all'

  const shown = useMemo(
    () =>
      games
        .filter((g) => (activeTime === 'all' || etBucket(g.start_utc) === activeTime) && matchesTeam(g, term.trim().toLowerCase()) && (!smashOnly || g.smash?.flag))
        .sort((a, b) => bucketOrder(a.start_utc) - bucketOrder(b.start_utc) || a.id.localeCompare(b.id)),
    [games, activeTime, term, smashOnly],
  )
  const smashCount = games.filter((g) => g.smash?.flag).length
  const smashAll = games.filter((g) => g.smash?.kind === 'all').length
  const pending = games.filter((g) => g.smash?.flag === null && g.smash.label === 'IN PROCESS').length
  const slotsByTime = useMemo(() => {
    const groups = new Map<string, Game[]>()
    for (const g of shown) groups.set(etBucket(g.start_utc), [...(groups.get(etBucket(g.start_utc)) ?? []), g])
    return [...groups.values()].map((gs) =>
      [...gs].sort((a, b) => {
        const [ca, va] = playRank(a)
        const [cb, vb] = playRank(b)
        return ca - cb || va - vb || a.id.localeCompare(b.id)
      }),
    )
  }, [shown])
  const openGame = open ? games.find((g) => g.id === open) ?? null : null
  const lensKeys = Object.keys(board.lenses) as LensKey[]

  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">
            NHL <span style={{ color: '#426e7b' }}>/</span> DAILY SLATE · {longDate(board.date).toUpperCase()}
          </div>
          <h1>
            Tonight's <span>board.</span>
          </h1>
          {board.snapshot_label && <p>{board.snapshot_label}.</p>}
        </div>
        <div className="demo-switch" role="group" aria-label="Choose play lenses">
          {slots.map((lens, i) => (
            <label key={i} className="slot-select">
              <span className="slot-num">0{i + 1}</span>
              <select
                aria-label={`Play slot ${i + 1}`}
                value={lens}
                onChange={(e) => setSlots(slots.map((s, j) => (j === i ? (e.target.value as LensKey) : s)))}
              >
                {lensKeys.map((k) => (
                  <option key={k} value={k}>
                    {board.lenses[k]}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {snapshotControls}
        </div>
      </section>

      <section aria-label="NHL matchups">
        <div className="slatebar">
          <div className="sb-facts">
            <span className="sb-fact" data-testid="matchup-count">
              <b>{shown.length}</b> {shown.length === games.length ? '' : `OF ${games.length} `}GAME{shown.length === 1 ? '' : 'S'}
            </span>
            <button
              type="button"
              className={`sb-fact sb-smash${smashCount ? ' has' : ''}${smashOnly ? ' on' : ''}`}
              aria-pressed={smashOnly}
              title="All-around: implied total ≥ 6.35 and both teams' expected goals ≥ 3.0. One-sided: one team ≥ 3.2 against an opponent under 3.0. Click to show only these."
              onClick={() => setSmashOnly(!smashOnly)}
            >
              <b>{smashCount}</b> SMASH
              <i>{smashCount ? `${smashAll} all-around · ${smashCount - smashAll} one-sided` : pending ? `${pending} line pending` : 'none tonight'}</i>
            </button>
            <span className="sb-fact dim" title="When the board was last built">UPDATED {etStamp(board.generated_utc).split(', ').pop()}</span>
          </div>
          <div className="toolbar">
            <div className="time-filter" role="group" aria-label="Filter by puck-drop time">
              <button className={activeTime === 'all' ? 'active' : ''} aria-pressed={activeTime === 'all'} onClick={() => setTime('all')}>
                All <span>{games.length}</span>
              </button>
              {buckets.map((b) => (
                <button key={b} className={activeTime === b ? 'active' : ''} aria-pressed={activeTime === b} onClick={() => setTime(b)}>
                  {b}
                </button>
              ))}
            </div>
            <label className="search" title="Filter by team">
              <svg viewBox="0 0 24 24">
                <circle cx="10.5" cy="10.5" r="7" />
                <path d="m16 16 5 5" />
              </svg>
              <input type="search" aria-label="Search teams" placeholder="Find a team" value={term} onChange={(e) => setTerm(e.target.value)} />
            </label>
            <div className="views" role="group" aria-label="Layout view">
              <button className={view === 'cards' ? 'selected' : ''} aria-pressed={view === 'cards'} title="Card layout" onClick={() => setView('cards')}>
                <svg viewBox="0 0 24 24">
                  <rect x="2" y="3" width="9" height="8" rx="1" />
                  <rect x="13" y="3" width="9" height="8" rx="1" />
                  <rect x="2" y="13" width="9" height="8" rx="1" />
                  <rect x="13" y="13" width="9" height="8" rx="1" />
                </svg>{' '}
                Cards
              </button>
              <button className={view === 'list' ? 'selected' : ''} aria-pressed={view === 'list'} title="Compact list layout" onClick={() => setView('list')}>
                <svg viewBox="0 0 24 24">
                  <path d="M8 5h13M8 12h13M8 19h13" />
                  <path d="M3 5h1M3 12h1M3 19h1" />
                </svg>{' '}
                List
              </button>
            </div>
          </div>
        </div>
        {onSel && view === 'cards' && (
          <div className="split-bar">
            <SplitToggles sel={sel} onChange={onSel} hasSplits={!!board.splits} />
            <span className="split-hint">Sets what the rank chips on every card show. Ranks are within the selected cut.</span>
          </div>
        )}
        <div aria-live="polite">
          {games.length === 0 ? (
            <div className="state-box">No NHL games on {longDate(board.date)}. The board fills in the morning of the next slate.</div>
          ) : shown.length === 0 ? (
            <div className="empty">No games match the selected time and team search. Try All or clear your search.</div>
          ) : view === 'cards' ? (
            <div className="game-grid">
              {shown.map((g) => (
                <GameCard key={g.id} game={g} slots={slots} lensLabels={board.lenses} onOpen={setOpen} onProps={onProps} onLineups={onLineups} onMatchup={onMatchup} board={board} sel={sel} />
              ))}
            </div>
          ) : (
            <div className="compact-wrap">
              <div className="compact-head">
                <span>READ</span>
                <span>MATCHUP / RECORDS</span>
                <span>AWAY / HOME ML</span>
                <span>O/U</span>
                <span>TOP PLAY 01 + RATIONALE</span>
                <span>TOP PLAY 02 + RATIONALE</span>
                <span>TOP PLAY 03 + RATIONALE</span>
                <span>DETAIL</span>
              </div>
              {slotsByTime.map((gs) => (
                <div key={etBucket(gs[0].start_utc)} className="compact-slot" role="group" aria-label={`${etTime(gs[0].start_utc)} games`}>
                  <div className="compact-slot-head">
                    <b>{etTime(gs[0].start_utc)}</b>
                    <span>{gs.length} GAME{gs.length === 1 ? '' : 'S'}</span>
                  </div>
                  {gs.map((g) => (
                    <CompactRow key={g.id} game={g} slots={slots} lensLabels={board.lenses} onOpen={setOpen} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <footer className="legend">
        <span>
          <strong>Our prices, not a book's.</strong> Every number is the model's fair price from this season's boxscores and
          Daily Faceoff lineups; "need" is the worst price worth taking. Moneylines and game totals are the book lines loaded
          for the slate. Not betting advice.
        </span>
        <span className="version">ICEBOARD / {board.mode === 'live' ? 'LIVE' : 'SNAPSHOT'} · {board.date}</span>
      </footer>

      <Drawer game={openGame} lensLabels={board.lenses} onClose={() => setOpen(null)} onLineups={onLineups} onProps={onProps} />
    </>
  )
}
