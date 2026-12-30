import { useMemo } from 'react'
import { LOGO } from '../data/load'
import { etTime, longDate } from '../data/time'
import { candidates, fairOdds, spread, topBets, type Bet } from '../data/topbets'
import { pairText, runText } from '../data/trends'
import type { Board, Trends } from '../data/types'

const KIND = { point: '1+ POINT', two: '2+ POINTS', pair: 'LINE COMBO' } as const
const pct = (p: number) => `${Math.round(p * 100)}%`
const matchup = (b: Bet) => `${b.team} ${b.home ? 'vs' : 'at'} ${b.opp}`
const shift = (b: Bet) => Math.round((b.adj - b.model) * 100)
const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

/** The bet's most unusual active run, as a short tag (information only: it does not move the ranking). */
function trendTag(b: Bet, t?: Trends): string | null {
  if (!t) return null
  const ids = (b.play.players ?? []).filter((x): x is number => !!x)
  if (b.kind === 'pair') {
    const r = t.pairs.find((p) => p.team === b.team && ids.length === 2 && p.ids.includes(ids[0]) && p.ids.includes(ids[1]))
    return r ? pairText(r) : null
  }
  const runs = t.players.filter((r) => r.player_id === ids[0] && r.kind !== 'cold' && r.venue === 'all')
  const best = runs.sort((a, c) => (c.one_in ?? 0) - (a.one_in ?? 0))[0]
  return best ? runText(best) : null
}

/** What the bet is, without the " · 1+ point" tail the column already says. */
function title(b: Bet): string {
  return b.play.selection.split(' · ')[0]
}

function ReadTag({ b }: { b: Bet }) {
  if (!b.read) return null
  const s = shift(b)
  const cls = s > 0 ? 'g' : s < 0 ? 'r' : ''
  const tip = b.read.items.length ? b.read.items.map((i) => `${i.tone === 'bull' ? '▲' : '▼'} ${i.label}`).join('\n') : 'Nothing notable either way'
  return (
    <em className={`ba-read ${cls}`} title={tip}>
      {s === 0 ? 'neutral spot' : `${signed(s)} from the spot`}
    </em>
  )
}

function TopCard({ b, i, onOpen, trends }: { b: Bet; i: number; onOpen: (b: Bet) => void; trends?: Trends }) {
  const tag = trendTag(b, trends)
  const items = b.read?.items ?? []
  const pros = items.filter((i) => i.tone === 'bull')
  const cons = items.filter((i) => i.tone === 'bear')
  return (
    <button type="button" className="ba-card" onClick={() => onOpen(b)} aria-label={`${b.play.selection}, ${matchup(b)}: open player page`}>
      <span className="ba-card-top">
        <span className="ba-rank">{String(i + 1).padStart(2, '0')}</span>
        <span className={`ba-kind ${b.kind}`}>{b.kind === 'pair' ? 'LINE COMBO · BOTH 1+ POINT' : KIND[b.kind]}</span>
        <span className="ba-when">{etTime(b.game.start_utc)}</span>
      </span>
      <span className="ba-card-main">
        <img src={LOGO(b.team)} alt="" />
        <span className="ba-name">
          <b>{title(b)}</b>
          <i>{matchup(b)}{b.kind === 'pair' && b.play.n ? ` · both scored in ${b.play.both} of ${b.play.n} games together` : ''}</i>
          {tag && <em className="ba-trend">{tag}</em>}
        </span>
        <span className="ba-num">
          <b>{pct(b.adj)}</b>
          <i>fair {fairOdds(b.adj)}</i>
        </span>
      </span>
      <span className="ba-box pros">
        <em>PROS</em>
        {pros.map((it) => (
          <span key={it.k}>{it.label}</span>
        ))}
        {pros.length === 0 && <span className="none">Nothing notable</span>}
      </span>
      <span className="ba-box cons">
        <em>CONS</em>
        {cons.map((it) => (
          <span key={it.k}>{it.label}</span>
        ))}
        {b.confirmed === false && <span>Tonight's lines for {b.team} are not confirmed yet</span>}
        {cons.length === 0 && b.confirmed !== false && <span className="none">Nothing notable</span>}
      </span>
    </button>
  )
}

function Row({ b, i, onOpen, trends }: { b: Bet; i: number; onOpen: (b: Bet) => void; trends?: Trends }) {
  const tag = trendTag(b, trends)
  return (
    <button type="button" className="ba-row" onClick={() => onOpen(b)} aria-label={`${b.play.selection}, ${matchup(b)}: open player page`}>
      <span className="ba-rank">{i + 1}</span>
      <img src={LOGO(b.team)} alt="" />
      <span className="ba-name">
        <b>{title(b)}</b>
        <i>
          {matchup(b)} · {etTime(b.game.start_utc)}
          {b.kind === 'pair' && b.play.n ? ` · ${b.play.both} of ${b.play.n} together` : ''}
          {b.confirmed === false ? ' · lines unconfirmed' : ''}
        </i>
        <span className="ba-tags"><ReadTag b={b} />{tag && <em className="ba-trend">{tag}</em>}</span>
      </span>
      <span className="ba-num">
        <b>{pct(b.adj)}</b>
        <i>fair {fairOdds(b.adj)}</i>
      </span>
    </button>
  )
}

export function AnalysisPage({ board, onProps }: { board: Board; onProps: (t: { players: number[]; stat?: 'p'; line?: number }) => void }) {
  const { top, cols, live } = useMemo(() => {
    const upcoming = board.games.some((g) => new Date(g.start_utc).getTime() > Date.now())
    const now = upcoming && !board.snapshot_label ? Date.now() : 0 // every game has started (or a snapshot): show the night as it was
    return {
      live: upcoming && !board.snapshot_label,
      top: topBets(board, now),
      cols: {
        point: spread(candidates(board, 'point', now), 8),
        two: spread(candidates(board, 'two', now), 8),
        pair: spread(candidates(board, 'pair', now), 8),
      },
    }
  }, [board])
  const open = (b: Bet) => {
    const ids = (b.play.players ?? []).filter((x): x is number => !!x)
    if (ids.length) onProps({ players: ids, stat: 'p', line: b.kind === 'two' ? 1.5 : 0.5 })
  }
  const hasReads = board.games.some((g) => g.read)
  const col = (k: 'point' | 'two' | 'pair', heading: string, note: string) => (
    <section className="ba-col" aria-label={heading}>
      <header>
        <h2>{heading}</h2>
        <p>{note}</p>
      </header>
      {cols[k].length ? cols[k].map((b, i) => <Row key={b.play.selection + b.team} b={b} i={i} onOpen={open} trends={board.trends} />) : <div className="lc-empty">No plays to show.</div>}
    </section>
  )
  return (
    <>
      <section className="hero" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
        <div className="eyebrow">NHL / BETTING ANALYSIS · {longDate(board.date).toUpperCase()}</div>
        <h1>
          Top bets <span>tonight.</span>
        </h1>
        <p>{live ? 'Games that have not started yet.' : 'Every game on this slate has started, so this is the full night as it was set up.'}</p>
      </section>
      {board.games.length === 0 ? (
        <div className="state-box">No NHL games on {longDate(board.date)}.</div>
      ) : (
        <>
          <section className="ba-top" aria-label="Top bets tonight">
            <header>
              <h2>The short list</h2>
              <p>The best line combo and the best single from each of the strongest spots on the slate.</p>
            </header>
            <div className="ba-cards">
              {top.map((b, i) => <TopCard key={b.kind + b.play.selection} b={b} i={i} onOpen={open} trends={board.trends} />)}
            </div>
          </section>
          <div className="ba-cols">
            {col('point', 'Top 1+ point', 'Most likely to get a point')}
            {col('two', 'Top 2+ points', 'Most likely to get two or more')}
            {col('pair', 'Best line combos', 'Linemates most likely to both get a point')}
          </div>
          <p className="lc-foot">
            The percentage is the model's chance for the play, moved by the spot: home ice, back-to-backs, how leaky or stingy the opponent has
            been, the opposing goalie's track record and whether the team is heating up. Those are the factors that held up over five seasons.
            "Fair" is the break-even price at that percentage. These are not checked against any book's prices; no more than two plays per team
            appear in a column.{hasReads ? '' : ' This board was built before the spot factors were tracked, so the percentages are the model alone.'}
          </p>
        </>
      )}
    </>
  )
}
