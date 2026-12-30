import { useMemo, useState } from 'react'
import { LOGO } from '../data/load'
import { bestPerPlayer, pairText, rarity, runText, tally, teamText } from '../data/trends'
import type { Board, LineHeat } from '../data/types'

const last = (name: string) => (name.includes(' ') ? name.slice(name.indexOf(' ') + 1) : name)
const vs = (t: { team: string; opp: string; home: boolean }) => `${t.team} ${t.home ? 'vs' : 'at'} ${t.opp}`
const TOP = 12

function tonightNote(l: LineHeat): { text: string; cls: string } {
  if (l.tonight === 'same') return { text: `Together again tonight${l.tonight_line ? ` (L${l.tonight_line})` : ''}`, cls: 'g' }
  if (l.tonight === 'out') return { text: `Tonight: ${l.missing.map(last).join(', ')} not in the lineup`, cls: 'r' }
  if (l.tonight === 'split') return { text: 'Split up tonight', cls: 'r' }
  return { text: "Tonight's lines not in yet", cls: '' }
}

function HeatRow({ l, onOpen }: { l: LineHeat; onOpen: (team: string) => void }) {
  const t = tonightNote(l)
  return (
    <button type="button" className="tr-row" onClick={() => onOpen(l.team)} aria-label={`${l.team} line ${l.slot}: open before and after lines`}>
      <img src={LOGO(l.team)} alt="" />
      <span className="tr-main">
        <b>{l.team} L{l.slot} <i>{l.home ? 'vs' : 'at'} {l.opp}</i></b>
        <span>{l.core.map(last).join(' – ')}</span>
        <span className="tr-chips">
          <em className={l.same === l.window ? 'solid' : ''}>{l.same === l.window ? `Same three all ${l.window} games` : `Same three in ${l.same} of ${l.window}`}</em>
          <em className={t.cls}>{t.text}</em>
        </span>
      </span>
      <span className="tr-num">
        <b>{l.pg.toFixed(2)}</b>
        <i>season {l.season.toFixed(2)}</i>
      </span>
    </button>
  )
}

export function TrendsView({ board, game, onOpenTeam, onPlayers }: { board: Board; game: string; onOpenTeam: (team: string) => void; onPlayers: (ids: number[]) => void }) {
  const t = board.trends
  const [win, setWin] = useState(3)
  const [all, setAll] = useState(false)
  const data = useMemo(() => {
    if (!t) return null
    const inGame = <T extends { game_id: string }>(x: T) => game === 'all' || x.game_id === game
    const lines = (t.lines[String(win)] ?? []).filter(inGame)
    const rank = (l: LineHeat) => (l.same === l.window && l.tonight === 'same' ? 0 : l.same === l.window ? 1 : 2)
    const order = (a: LineHeat, b: LineHeat) => rank(a) - rank(b) || Math.abs(b.diff) - Math.abs(a.diff)
    const runs = t.players.filter((r) => inGame(r) && r.n >= win)
    return {
      hot: lines.filter((l) => l.tone === 'hot').sort(order),
      cold: lines.filter((l) => l.tone === 'cold').sort(order),
      players: bestPerPlayer(runs.filter((r) => r.kind !== 'cold')),
      colds: bestPerPlayer(runs.filter((r) => r.kind === 'cold')).sort((a, b) => b.n - a.n),
      pairs: t.pairs.filter((r) => inGame(r) && r.n >= win).sort((a, b) => (b.one_in ?? 0) - (a.one_in ?? 0)),
      teams: t.teams.filter((r) => inGame(r) && r.n >= win).sort((a, b) => (b.one_in ?? 0) - (a.one_in ?? 0)),
    }
  }, [t, win, game])
  if (!t || !data) return <div className="state-box">This board was built before trends were tracked.</div>
  const cap = <T,>(xs: T[]) => (all ? xs : xs.slice(0, TOP))
  const more = Math.max(data.players.length, data.pairs.length + data.teams.length, data.colds.length) > TOP
  const empty = <div className="lc-empty">Nothing at this run length.</div>
  return (
    <>
      <div className="lc-bar" role="group" aria-label="Run length">
        <span className="tr-label">RUN LENGTH</span>
        <div className="seg">
          {t.windows.map((w) => (
            <button key={w} type="button" className={win === w ? 'on' : ''} aria-pressed={win === w} onClick={() => setWin(w)}>
              {w === t.windows[t.windows.length - 1] ? `${w}+ games` : `${w} games`}
            </button>
          ))}
        </div>
        <span className="tr-hint">Lines are judged over exactly the last {win}; runs show at {win} or longer.</span>
      </div>
      <div className="tr-heat">
        <section className="lc-col up" aria-label="Hot lines">
          <header>
            <h2>Hot lines</h2>
            <span className="lc-n">{data.hot.length}</span>
            <p>A point a game or more above the line's season rate over the last {win}. Same three together comes first.</p>
          </header>
          {data.hot.length ? data.hot.map((l) => <HeatRow key={l.team + l.slot} l={l} onOpen={onOpenTeam} />) : empty}
        </section>
        <section className="lc-col down" aria-label="Cold lines">
          <header>
            <h2>Cold lines</h2>
            <span className="lc-n">{data.cold.length}</span>
            <p>A point a game or more below the line's season rate over the last {win}.</p>
          </header>
          {data.cold.length ? data.cold.map((l) => <HeatRow key={l.team + l.slot} l={l} onOpen={onOpenTeam} />) : empty}
        </section>
      </div>
      <div className="tr-cols">
        <section className="lc-col" aria-label="Player runs">
          <header>
            <h2>Player runs</h2>
            <span className="lc-n">{data.players.length}</span>
            <p>Each player's most unusual active run, rarest first</p>
          </header>
          {data.players.length ? cap(data.players).map((r) => (
            <button key={r.player_id} type="button" className="tr-row" onClick={() => onPlayers([r.player_id])}>
              <img src={LOGO(r.team)} alt="" />
              <span className="tr-main">
                <b>{r.name} <i>{vs(r)}</i></b>
                <span>{runText(r)} <i>({tally(r)})</i></span>
                <span className="tr-sub">{rarity(r)}</span>
              </span>
              <span className="tr-num"><b>{r.n}</b><i>straight</i></span>
            </button>
          )) : empty}
        </section>
        <section className="lc-col" aria-label="Pairs and teams">
          <header>
            <h2>Pairs and teams</h2>
            <span className="lc-n">{data.pairs.length + data.teams.length}</span>
            <p>Linemates tonight who keep scoring together, and team runs</p>
          </header>
          {data.pairs.length + data.teams.length === 0 && empty}
          {cap(data.pairs).map((r) => (
            <button key={r.team + r.players.join()} type="button" className="tr-row" onClick={() => onPlayers(r.ids.filter((x): x is number => !!x))}>
              <img src={LOGO(r.team)} alt="" />
              <span className="tr-main">
                <b>{r.players.map(last).join(' + ')} <i>{vs(r)} · L{r.line}</i></b>
                <span>{pairText(r)}</span>
                <span className="tr-sub">Both score in {Math.round(r.rate * 100)}% of their {r.together_gp} games together{r.one_in && r.one_in >= 2 ? ` · a run this long: 1 in ${r.one_in}` : ''}</span>
              </span>
              <span className="tr-num"><b>{r.n}</b><i>straight</i></span>
            </button>
          ))}
          {data.teams.map((r) => (
            <button key={r.team + r.kind} type="button" className="tr-row" onClick={() => onOpenTeam(r.team)}>
              <img src={LOGO(r.team)} alt="" />
              <span className="tr-main">
                <b>{r.team} <i>{r.home ? 'vs' : 'at'} {r.opp}</i></b>
                <span>{teamText(r)}</span>
                <span className="tr-sub">{rarity(r)}</span>
              </span>
              <span className="tr-num"><b>{r.n}</b><i>straight</i></span>
            </button>
          ))}
        </section>
        <section className="lc-col" aria-label="Cold runs">
          <header>
            <h2>Cold runs</h2>
            <span className="lc-n">{data.colds.length}</span>
            <p>Top-six and top power-play forwards without a point</p>
          </header>
          {data.colds.length ? cap(data.colds).map((r) => (
            <button key={r.player_id} type="button" className="tr-row" onClick={() => onPlayers([r.player_id])}>
              <img src={LOGO(r.team)} alt="" />
              <span className="tr-main">
                <b>{r.name} <i>{vs(r)}</i></b>
                <span>{runText(r)}</span>
                <span className="tr-sub">Blanked in {rarity(r)}</span>
              </span>
              <span className="tr-num"><b>{r.n}</b><i>straight</i></span>
            </button>
          )) : empty}
        </section>
      </div>
      {more && (
        <p style={{ textAlign: 'center', margin: '14px 0 0' }}>
          <button type="button" className="lc-btn" onClick={() => setAll(!all)}>{all ? `Show top ${TOP}` : 'Show every run'}</button>
        </p>
      )}
      <p className="lc-foot">
        Only teams playing tonight and players in tonight's lineups. Runs count the games a player actually played. "1 in N" is how often a run
        that long would happen at the player's own season rate, so a star doing what he usually does ranks below a surprise. Hot and cold are
        labels, not forecasts: they do not move the Betting analysis rankings.
      </p>
    </>
  )
}
