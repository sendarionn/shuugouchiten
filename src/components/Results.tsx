import { useState } from 'react'
import { CANDIDATES_PER_PAGE, EVALUATION } from '../config'
import { detourText, kmText, MEETING_COLOR, minutesText, PARTICIPANT_COLORS, participantLabel, signed } from '../lib/display'
import type { Network } from '../lib/graph'
import type { Candidate } from '../lib/meeting'
import type { Route } from '../lib/types'
import { RouteView } from './RouteView'

interface Props {
  network: Network
  origins: number[]
  destination: number
  direct: Route[]
  candidates: Candidate[]
  selected: number
  onSelect: (index: number) => void
}

export function Results({ network, origins, destination, direct, candidates, selected, onSelect }: Props) {
  const [shown, setShown] = useState(CANDIDATES_PER_PAGE)
  const name = (station: number) => network.data.stations[station].name
  const { maxDetour, averageDetour, sharedMinutes } = EVALUATION.weights
  return (
    <section aria-label="合流候補">
      <h2>合流候補 {candidates.length}件</h2>
      <p className="muted">
        所要時間は距離からの概算で、時刻表に基づく案内ではありません<br />
        暫定順位: 最大迂回×{maxDetour} ＋ 平均迂回×{averageDetour} − 共通区間の時間×{-sharedMinutes} が小さい順
      </p>
      <ol className="candidates">
        {candidates.slice(0, shown).map((c, i) => (
          <li key={c.station} className={i === selected ? 'selected' : ''}>
            <button type="button" className="summary" aria-expanded={i === selected} onClick={() => onSelect(i)}>
              <span className="rank">{i + 1}</span>
              <span className="title">
                <strong>{name(c.station)}</strong>
                <span className="muted">{network.stationServices[c.station].join('・')}</span>
              </span>
              <dl>
                <div><dt>最大迂回</dt><dd>{detourText(c.maxDetour)}</dd></div>
                <div><dt>総迂回</dt><dd>{detourText(c.totalDetour)}</dd></div>
                <div><dt>共通区間</dt><dd>{minutesText(c.sharedMinutes)}</dd></div>
                <div><dt>乗換増減計</dt><dd>{signed(c.transferChange)}回</dd></div>
              </dl>
            </button>
            {i === selected && (
              <div className="detail">
                {c.plans.map((plan, p) => (
                  <div key={p} className="plan" style={{ borderColor: PARTICIPANT_COLORS[p] }}>
                    <h3>{participantLabel(p)}: {name(origins[p])} → {name(c.station)} {plan.toMeeting.legs.length > 0 && minutesText(plan.toMeeting.minutes)}</h3>
                    <RouteView network={network} route={plan.toMeeting} />
                    <table>
                      <thead><tr><th /><th>目的駅まで</th><th>乗換</th></tr></thead>
                      <tbody>
                        <tr><th>合流経由</th><td>{minutesText(plan.viaMinutes)}</td><td>{plan.viaTransfers}回</td></tr>
                        <tr><th>直行</th><td>{minutesText(direct[p].minutes)}</td><td>{direct[p].transfers}回</td></tr>
                        <tr><th>差（迂回負担）</th><td>{detourText(plan.detourMinutes)}</td><td>{signed(plan.transferChange)}回</td></tr>
                      </tbody>
                    </table>
                    <details>
                      <summary>直行経路</summary>
                      <RouteView network={network} route={direct[p]} />
                    </details>
                  </div>
                ))}
                <div className="plan" style={{ borderColor: MEETING_COLOR }}>
                  <h3>全員: {name(c.station)} → {name(destination)} {minutesText(c.sharedMinutes)}・{kmText(c.shared.meters)}・乗換{c.shared.transfers}回</h3>
                  <RouteView network={network} route={c.shared} />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
      {shown < candidates.length && <button type="button" onClick={() => setShown(shown + CANDIDATES_PER_PAGE)}>さらに表示</button>}
    </section>
  )
}
