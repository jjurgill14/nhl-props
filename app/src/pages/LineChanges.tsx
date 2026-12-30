import { useEffect, useMemo, useState } from 'react'
import { LOGO } from '../data/load'
import { TrendsView } from './Trends'
import type { Board, LineCtx, LineMove, LineOut, LineupPlayer, Seat, TeamChanges } from '../data/types'

type Pos = 'all' | 'F' | 'D'
type Row<T> = T & { tc: TeamChanges }

const unit = (sec: 'F' | 'D', n: number) => `${sec === 'F' ? 'L' : 'D'}${n}`
const pp = (n: number | null) => (n ? `PP${n}` : 'no PP')
const last = (name: string) => (name.includes(' ') ? name.slice(name.indexOf(' ') + 1) : name)
const matchup = (tc: TeamChanges) => `${tc.team} ${tc.home ? 'vs' : 'at'} ${tc.opp}`
const prevDay = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'last game')

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const TAG = { established: 'Established', familiar: 'Familiar', new: 'New' } as const
const pairTag = (gp: number) => (gp >= 15 ? 'established' : gp >= 5 ? 'familiar' : 'new')
const lineOf = (tc: TeamChanges, n: number | null) => tc.lines?.find((l) => l.line === n)
const rankText = (l: LineCtx) => (l.slot_rk ? `${ord(l.slot_rk)} of ${l.slot_of}` : '')
const seatWho = (s: Seat) => s.who.map((w) => `${last(w.name)} ${w.pg.toFixed(2)} in ${w.gp}`).join(', ')

/** The context tags under a forward's move: the line he joins, how long his new linemates have been together, what the seat has paid. */
function Tags({ tc, to, from, seatTo, seatFrom, kind }: { tc: TeamChanges; to: number | null; from: number | null; seatTo?: Seat | null; seatFrom?: Seat | null; kind: 'up' | 'down' | 'new' | 'out' }) {
  const dest = lineOf(tc, kind === 'out' ? from : to)
  const tags: { k: string; text: string; tip: string }[] = []
  if (dest?.slot_rk)
    tags.push({ k: 'rk', text: `L${dest.line} · ${rankText(dest)}`, tip: `${tc.team}'s line ${dest.line} has produced ${dest.slot_pg?.toFixed(2)} points a game this season, ${rankText(dest)} among line ${dest.line}s (last 10: ${dest.slot_l10?.toFixed(2)})` })
  if (seatTo && kind !== 'down' && kind !== 'out') {
    const t = pairTag(seatTo.pair_gp)
    tags.push({ k: t, text: `${TAG[t]} pair · ${seatTo.pair_gp} gp`, tip: `His two new linemates have skated together in ${seatTo.pair_gp} games this season` })
    tags.push(seatTo.pg != null
      ? { k: 'seat', text: `Seat ${seatTo.pg.toFixed(2)}`, tip: `The third forward with them has averaged ${seatTo.pg.toFixed(2)} points a game over ${seatTo.gp} games${seatTo.share != null ? `, ${Math.round(seatTo.share * 100)}% of the line's points` : ''} (${seatWho(seatTo)})` }
      : { k: 'seat', text: 'Seat —', tip: 'His new linemates have too few games together to say what the third spot is worth' })
  }
  if (seatFrom && seatFrom.pg != null && (kind === 'down' || kind === 'out'))
    tags.push({ k: 'seat', text: `${kind === 'out' ? 'Seat open' : 'Left seat'} ${seatFrom.pg.toFixed(2)}`, tip: `The third forward with his old linemates averaged ${seatFrom.pg.toFixed(2)} points a game over ${seatFrom.gp} games (${seatWho(seatFrom)})` })
  if (!tags.length) return null
  return (
    <span className="lc-tags">
      {tags.map((t) => (
        <em key={t.text} className={t.k} title={t.tip}>{t.text}</em>
      ))}
    </span>
  )
}

/** One line saying what changed for the player. */
function moveText(m: LineMove) {
  const to = unit(m.sec, m.to)
  if (m.kind === 'new') return { main: <>In on <b>{to}</b></>, sub: m.mates.length ? `with ${m.mates.join(', ')}` : '' }
  if (m.line_changed && m.from) return { main: <>{unit(m.sec, m.from)} → <b>{to}</b></>, sub: m.mates.length ? `now with ${m.mates.join(', ')}` : '' }
  return { main: <>{to}</>, sub: 'same linemates' }
}

function Source({ tc }: { tc: TeamChanges }) {
  return tc.confirmed ? (
    <span className="lc-src ok" title="Tonight's lines reported today by a beat reporter or the team">{tc.source}</span>
  ) : (
    <span className="lc-src" title="Tonight's lines are a projection or last game's lines — not reported today">{tc.source.replace(/\s*\(.*\)/, '')} · unconfirmed</span>
  )
}

function MoveRow({ m, onOpen }: { m: Row<LineMove>; onOpen: (team: string) => void }) {
  const t = moveText(m)
  const ppChanged = (m.pp_from ?? 3) !== (m.pp_to ?? 3) && m.kind !== 'new'
  return (
    <button type="button" className={`lc-row ${m.kind}`} onClick={() => onOpen(m.tc.team)} aria-label={`${m.name}, ${matchup(m.tc)}: open before and after lines`}>
      <img src={LOGO(m.tc.team)} alt="" />
      <span className="lc-who">
        <b>{m.name}</b>
        <i>{matchup(m.tc)} · {m.pos ?? m.sec}</i>
      </span>
      <span className="lc-move">
        <span>{t.main}{ppChanged ? <> · {pp(m.pp_from)} → <b>{pp(m.pp_to)}</b></> : m.pp_to ? <em> · PP{m.pp_to}</em> : null}</span>
        <i>{t.sub}</i>
      </span>
      <span className="lc-ppg" title="Points per game this season">{m.ppg != null ? m.ppg.toFixed(2) : '—'}<i>PTS/GP</i></span>
      <span className="lc-meta">
        {m.sec === 'F' && m.line_changed && <Tags tc={m.tc} to={m.to} from={m.from} seatTo={m.seat_to} seatFrom={m.seat_from} kind={m.kind} />}
        <Source tc={m.tc} />
      </span>
    </button>
  )
}

function OutRow({ o, onOpen }: { o: Row<LineOut>; onOpen: (team: string) => void }) {
  return (
    <button type="button" className="lc-row out" onClick={() => onOpen(o.tc.team)} title={o.news ?? undefined} aria-label={`${o.name}, ${matchup(o.tc)}: out of the lineup, open before and after lines`}>
      <img src={LOGO(o.tc.team)} alt="" />
      <span className="lc-who">
        <b>{o.name}</b>
        <i>{matchup(o.tc)} · {o.pos ?? o.sec}</i>
      </span>
      <span className="lc-move">
        <span>Was {unit(o.sec, o.from)}{o.pp_from ? <em> · PP{o.pp_from}</em> : null}</span>
        <i>{o.status}</i>
      </span>
      <span className="lc-ppg" title="Points per game this season">{o.ppg != null ? o.ppg.toFixed(2) : '—'}<i>PTS/GP</i></span>
      <span className="lc-meta">
        {o.sec === 'F' && <Tags tc={o.tc} to={null} from={o.from} seatFrom={o.seat_from} kind="out" />}
        <Source tc={o.tc} />
      </span>
    </button>
  )
}

/** Last game's lines beside tonight's for one team. */
function Detail({ tc, board, onClose, onLineups, onPlayer }: { tc: TeamChanges; board: Board; onClose: () => void; onLineups: (gameId: string) => void; onPlayer: (id: number) => void }) {
  const game = board.games.find((g) => g.id === tc.game_id)
  const lu = game?.lineup?.[tc.home ? 'home' : 'away']
  const moved = new Map(tc.moves.map((m) => [m.name, m]))
  const gone = new Set(tc.out.map((o) => o.name))
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const tonight = (u: LineupPlayer[], sec: 'F' | 'D') =>
    u.map((p) => {
      const m = moved.get(p.name)
      const cls = m && (m.line_changed || m.kind === 'new') ? m.kind : ''
      const step = m && m.line_changed && m.from ? Math.abs(m.from - m.to) : 0
      return (
        <button key={p.name} type="button" className={`lc-pill ${cls}`} disabled={!p.player_id} onClick={() => p.player_id && onPlayer(p.player_id)} title={`${p.name} — open props`}>
          {cls === 'up' ? `↑${step || ''} ` : cls === 'down' ? `↓${step || ''} ` : cls === 'new' ? 'NEW ' : ''}
          {last(p.name)}
          {sec === 'F' && p.pp ? <em> PP{p.pp}</em> : null}
        </button>
      )
    })
  const block = (sec: 'F' | 'D') => {
    const before = sec === 'F' ? tc.prev.forwards : tc.prev.defense
    const after = (sec === 'F' ? lu?.forwards : lu?.defense) ?? []
    return (
      <div className="lc-ba">
        <div>
          <div className="lc-cap">LAST GAME · {prevDay(tc.prev.date).toUpperCase()}</div>
          {before.map((u, i) => (
            <div key={i} className={`lc-ln ${sec}`}>
              <b>{unit(sec, i + 1)}</b>
              {u.map((n) => (
                <span key={n} className={`lc-pill old${gone.has(n) ? ' gone' : ''}`}>{last(n)}</span>
              ))}
            </div>
          ))}
        </div>
        <div>
          <div className="lc-cap">TONIGHT</div>
          {after.map((u, i) => (
            <div key={i} className={`lc-ln ${sec}`}>
              <b>{unit(sec, i + 1)}</b>
              {tonight(u, sec)}
            </div>
          ))}
        </div>
      </div>
    )
  }
  const ppMoves = tc.moves.filter((m) => (m.pp_from ?? 3) !== (m.pp_to ?? 3) && m.kind !== 'new')
  return (
    <div className="lc-modal" role="dialog" aria-modal="true" aria-label={`${tc.team} before and after lines`} onClick={onClose}>
      <div className="lc-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="lc-sheet-head">
          <img src={LOGO(tc.team)} alt="" />
          <div>
            <h2>{game ? `${(tc.home ? game.home : game.away).city} ${(tc.home ? game.home : game.away).name}` : tc.team}</h2>
            <p>{tc.home ? 'vs' : 'at'} {tc.opp} · tonight's lines: <Source tc={tc} /></p>
          </div>
          <span style={{ flex: 1 }} />
          <button type="button" className="lc-btn" onClick={() => onLineups(tc.game_id)}>Full lineups</button>
          <button type="button" className="lc-btn" onClick={onClose} aria-label="Close">Close</button>
        </div>
        <h3>Forwards</h3>
        {block('F')}
        <h3>Defense</h3>
        {block('D')}
        {(tc.lines?.length ?? 0) > 0 && (
          <>
            <h3>Tonight's lines in context</h3>
            <div className="lc-ctx">
              {tc.lines!.filter((l) => l.players.length >= 2).map((l) => (
                <p key={l.line}>
                  <b>L{l.line}</b> <em className={`lc-chip ${l.tag}`}>{TAG[l.tag]}</em> {l.pg.toFixed(2)} points a game {l.pg_kind === 'together' ? `together over ${l.trio_gp} games` : 'separately'}
                  {l.core ? ` · ${l.core.map(last).join(' – ')} ${l.core_gp} games together` : ''}
                  {l.slot_rk ? ` · this team's L${l.line} ranks ${rankText(l)} (${l.slot_pg?.toFixed(2)} a game, last 10: ${l.slot_l10?.toFixed(2)})` : ''}
                </p>
              ))}
              {tc.moves.filter((m) => m.sec === 'F' && m.line_changed && m.kind !== 'down' && m.seat_to).map((m) => (
                <p key={m.name} className="seat">
                  <b>{last(m.name)}</b> joins {m.mates.join(' and ')} ({m.seat_to!.pair_gp} games together).{' '}
                  {m.seat_to!.pg != null
                    ? `The third forward with them has averaged ${m.seat_to!.pg.toFixed(2)} points a game${m.seat_to!.share != null ? `, ${Math.round(m.seat_to!.share * 100)}% of the line's points` : ''}: ${seatWho(m.seat_to!)}.`
                    : 'Too few games together to say what that spot is worth.'}
                </p>
              ))}
            </div>
          </>
        )}
        {ppMoves.length > 0 && (
          <>
            <h3>Power play</h3>
            <p className="lc-notes">
              {ppMoves.map((m, i) => (
                <span key={m.name} className={m.kind === 'new' ? '' : (m.pp_to ?? 3) < (m.pp_from ?? 3) ? 'g' : 'r'}>
                  {i ? ' · ' : ''}{last(m.name)} {pp(m.pp_from)} → {pp(m.pp_to)}
                </span>
              ))}
            </p>
          </>
        )}
        {tc.out.length > 0 && (
          <>
            <h3>Out of the lineup</h3>
            <p className="lc-notes">{tc.out.map((o) => `${o.name} (${o.status})`).join(' · ')}</p>
          </>
        )}
        {tc.relabeled.length > 0 && (
          <p className="lc-notes dim">
            {tc.relabeled.map((r) => `${unit(r.sec, r.a)} and ${unit(r.sec, r.b)} traded places with the same players`).join('; ')} — not counted as a change.
          </p>
        )}
      </div>
    </div>
  )
}

type LineRow = LineCtx & { tc: TeamChanges }

/** Every forward line on the slate: what it has produced and how long it has been together. */
function LinesTable({ rows, onOpen }: { rows: LineRow[]; onOpen: (team: string) => void }) {
  const [all, setAll] = useState(false)
  const EDGE = 8
  const cut = !all && rows.length > EDGE * 2 + 4
  const shown = cut ? [...rows.slice(0, EDGE), null, ...rows.slice(-EDGE)] : rows
  return (
    <section className="lc-lines" aria-label="Lines tonight">
      <header>
        <h2>Lines tonight</h2>
        <p>Every forward line on the slate, most productive first. Production is as a line when the three have 10+ games together, otherwise their separate rates added up.</p>
        {rows.length > EDGE * 2 + 4 && (
          <button type="button" className="lc-btn" onClick={() => setAll(!all)}>{all ? `Top and bottom ${EDGE}` : `Show all ${rows.length}`}</button>
        )}
      </header>
      <div className="lc-tblwrap">
        <table>
          <thead>
            <tr>
              <th scope="col">LINE</th>
              <th scope="col">PLAYERS</th>
              <th scope="col" className="num">PTS / GAME</th>
              <th scope="col">TOGETHER</th>
              <th scope="col" className="num">LINE SLOT, SEASON</th>
              <th scope="col" className="num">SLOT RANK</th>
              <th scope="col" className="num">SLOT, LAST 10</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((l) =>
              l === null ? (
                <tr key="gap" className="gap"><td colSpan={7}><button type="button" onClick={() => setAll(true)}>{rows.length - EDGE * 2} more lines in between — show all</button></td></tr>
              ) : (
                <tr key={l.tc.team + l.line} onClick={() => onOpen(l.tc.team)}>
                  <th scope="row"><img src={LOGO(l.tc.team)} alt="" />{l.tc.team} L{l.line}<i>{l.tc.home ? 'vs' : 'at'} {l.tc.opp}</i></th>
                  <td>{l.players.map(last).join(' – ')}</td>
                  <td className="num"><b>{l.pg.toFixed(2)}</b><i>{l.pg_kind === 'together' ? `together, ${l.trio_gp} gp` : 'separately'}</i></td>
                  <td><em className={`lc-chip ${l.tag}`}>{TAG[l.tag]}</em><i>{l.core ? `${l.core.map(last).join(' – ')} ${l.core_gp} gp` : 'no pair with games together'}{l.trio_gp ? ` · all three ${l.trio_gp}` : ''}</i></td>
                  <td className="num">{l.slot_pg != null ? l.slot_pg.toFixed(2) : '—'}</td>
                  <td className="num">{l.slot_rk ? rankText(l) : '—'}</td>
                  <td className="num dim">{l.slot_l10 != null ? l.slot_l10.toFixed(2) : '—'}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function LineChangesPage({ board, onLineups, onPlayer, onPlayers }: { board: Board; onLineups: (gameId: string) => void; onPlayer: (id: number) => void; onPlayers: (ids: number[]) => void }) {
  const [mode, setMode] = useState<'changes' | 'trends'>('changes')
  const [pos, setPos] = useState<Pos>('F')
  const [confirmedOnly, setConfirmedOnly] = useState(false)
  const [game, setGame] = useState('all')
  const [open, setOpen] = useState<string | null>(null)
  const teams = board.line_changes?.teams

  const { up, down, fresh, out, swaps, lines } = useMemo(() => {
    const tcs = Object.values(teams ?? {}).filter((tc) => (!confirmedOnly || tc.confirmed) && (game === 'all' || tc.game_id === game))
    const keep = (x: { sec: 'F' | 'D' }) => pos === 'all' || x.sec === pos
    const moves = tcs.flatMap((tc) => tc.moves.filter(keep).map((m) => ({ ...m, tc }))).sort((a, b) => b.impact - a.impact)
    return {
      up: moves.filter((m) => m.kind === 'up'),
      down: moves.filter((m) => m.kind === 'down'),
      fresh: moves.filter((m) => m.kind === 'new'),
      out: tcs.flatMap((tc) => tc.out.filter(keep).map((o) => ({ ...o, tc }))).sort((a, b) => b.impact - a.impact),
      swaps: tcs.flatMap((tc) => tc.relabeled.filter(keep).map((r) => `${tc.team} ${unit(r.sec, r.a)} and ${unit(r.sec, r.b)}`)),
      lines: tcs.flatMap((tc) => (tc.lines ?? []).filter((l) => l.players.length >= 2).map((l) => ({ ...l, tc }))).sort((a, b) => b.pg - a.pg),
    }
  }, [teams, pos, confirmedOnly, game])

  const hero = (
    <section className="hero" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
      <div className="eyebrow">NHL / LINE CHANGES AND TRENDS</div>
      <h1>{mode === 'changes' ? 'Line changes' : 'Trends'}</h1>
      <p>
        {mode === 'changes'
          ? "Who changed role since each team's last game. Tonight's slate, biggest changes first."
          : "Who and which lines are on a run coming into tonight. Tonight's teams only."}
      </p>
    </section>
  )
  if (!teams) return <>{hero}<div className="state-box">This board was built before line changes were tracked.</div></>

  const openTc = open ? teams[open] : null
  const col = (title: string, note: string, cls: string, n: number, body: React.ReactNode) => (
    <section className={`lc-col ${cls}`} aria-label={title}>
      <header>
        <h2>{title}</h2>
        <span className="lc-n">{n}</span>
        <p>{note}</p>
      </header>
      <div className="lc-list">{n ? body : <div className="lc-empty">Nothing here with these filters.</div>}</div>
    </section>
  )
  return (
    <>
      {hero}
      <div className="lc-bar" role="group" aria-label="Filters">
        <div className="seg lc-mode" role="group" aria-label="View">
          <button type="button" className={mode === 'changes' ? 'on' : ''} aria-pressed={mode === 'changes'} onClick={() => setMode('changes')}>Line changes</button>
          <button type="button" className={mode === 'trends' ? 'on' : ''} aria-pressed={mode === 'trends'} onClick={() => setMode('trends')}>Trends</button>
        </div>
        {mode === 'changes' && (<>
        <div className="seg" role="group" aria-label="Position">
          {(['F', 'D', 'all'] as Pos[]).map((k) => (
            <button key={k} type="button" className={pos === k ? 'on' : ''} aria-pressed={pos === k} onClick={() => setPos(k)}>
              {k === 'F' ? 'Forwards' : k === 'D' ? 'Defense' : 'All skaters'}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Source">
          <button type="button" className={!confirmedOnly ? 'on' : ''} aria-pressed={!confirmedOnly} onClick={() => setConfirmedOnly(false)}>All sources</button>
          <button type="button" className={confirmedOnly ? 'on' : ''} aria-pressed={confirmedOnly} title="Only teams whose lines were reported today by a beat reporter or the team" onClick={() => setConfirmedOnly(true)}>Confirmed today only</button>
        </div>
        </>)}
        <label className="lc-game">
          <span>GAME</span>
          <select value={game} onChange={(e) => setGame(e.target.value)} aria-label="Game">
            <option value="all">All games</option>
            {board.games.map((g) => (
              <option key={g.id} value={g.id}>{g.away.abbr} at {g.home.abbr}</option>
            ))}
          </select>
        </label>
      </div>
      {mode === 'trends' ? (
        <TrendsView board={board} game={game} onOpenTeam={setOpen} onPlayers={(ids) => ids.length && onPlayers(ids)} />
      ) : (
        <>
      {lines.length > 0 && pos !== 'D' && <LinesTable rows={lines} onOpen={setOpen} />}
      <div className="lc-cols">
        {col('Moved up', 'Higher line or power-play unit than last game', 'up', up.length, up.map((m) => <MoveRow key={m.tc.team + m.name} m={m} onOpen={setOpen} />))}
        {col('Moved down', 'Lower line or power-play unit than last game', 'down', down.length, down.map((m) => <MoveRow key={m.tc.team + m.name} m={m} onOpen={setOpen} />))}
        {col('In and out', 'Out of the lineup, then new in it', 'io', out.length + fresh.length, (
          <>
            {out.length > 0 && <div className="lc-sub">OUT SINCE LAST GAME</div>}
            {out.map((o) => <OutRow key={o.tc.team + o.name} o={o} onOpen={setOpen} />)}
            {fresh.length > 0 && <div className="lc-sub">NEW IN THE LINEUP</div>}
            {fresh.map((m) => <MoveRow key={m.tc.team + m.name} m={m} onOpen={setOpen} />)}
          </>
        ))}
      </div>
      <p className="lc-foot">
        The number on each row is points per game this season. Click a row for that team's lines last game beside tonight's.
        {' '}Line, pair and seat numbers come from who actually skated together, and count {board.line_changes?.points ?? 'all points'}.
        {swaps.length > 0 && <> Not counted, because the same players only traded places in the listing: {swaps.join(' · ')}.</>}
      </p>
        </>
      )}
      {openTc && <Detail tc={openTc} board={board} onClose={() => setOpen(null)} onLineups={onLineups} onPlayer={onPlayer} />}
    </>
  )
}
