import { detourText, MEETING_COLOR, minutesText, PARTICIPANT_COLORS, participantLabel, signed } from '../lib/display'
import type { Network } from '../lib/graph'
import type { Candidate } from '../lib/meeting'
import type { Route } from '../lib/types'
import { RouteView } from './RouteView'

/** 数値は合流候補の順位（0始まり） */
export type Selection = 'direct' | number

interface Props {
  network: Network
  origins: number[]
  destination: number
  direct: Route[]
  candidates: Candidate[]
  selected: Selection
  onSelect: (selection: Selection) => void
}

export function Results({ network, origins, destination, direct, candidates, selected, onSelect }: Props) {
  const name = (station: number) => network.data.stations[station].name
  const badge = (p: number) => <span className="badge" style={{ background: PARTICIPANT_COLORS[p] }}>{participantLabel(p)}</span>
  const directSelected = selected === 'direct'
  return (
    <section aria-label="検索結果">
      <div className={`choice direct${directSelected ? ' selected' : ''}`}>
        <button type="button" className="summary" aria-expanded={directSelected} onClick={() => onSelect('direct')}>
          <span className="title"><strong>直行</strong></span>
          <dl>
            <div><dt>最長</dt><dd>{minutesText(Math.max(...direct.map((r) => r.minutes)))}</dd></div>
            <div><dt>乗換</dt><dd>{direct.reduce((sum, r) => sum + r.transfers, 0)}回</dd></div>
          </dl>
        </button>
        {directSelected && (
          <div className="detail">
            {direct.map((route, p) => (
              <div key={p} className="plan" style={{ borderColor: PARTICIPANT_COLORS[p] }}>
                <h3>{badge(p)}{name(origins[p])} → {name(destination)}<span>{minutesText(route.minutes)}</span></h3>
                <RouteView network={network} route={route} />
              </div>
            ))}
          </div>
        )}
      </div>
      {candidates.length > 0 && (
        <ol className="candidates">
          {candidates.map((c, i) => (
            <li key={c.station} className={`choice${i === selected ? ' selected' : ''}`}>
              <button type="button" className="summary" aria-expanded={i === selected} onClick={() => onSelect(i)}>
                <span className="rank">{i + 1}</span>
                <span className="title">
                  <strong>{name(c.station)}</strong>
                </span>
                <dl>
                  <div><dt>最大迂回</dt><dd>{detourText(c.maxDetour)}</dd></div>
                  <div><dt>総迂回</dt><dd>{detourText(c.totalDetour)}</dd></div>
                  <div><dt>共通</dt><dd>{minutesText(c.sharedMinutes)}</dd></div>
                  <div><dt>乗換</dt><dd>{signed(c.transferChange)}回</dd></div>
                </dl>
              </button>
              {i === selected && (
                <div className="detail">
                  {c.plans.map((plan, p) => (
                    <div key={p} className="plan" style={{ borderColor: PARTICIPANT_COLORS[p] }}>
                      <h3>{badge(p)}{name(origins[p])} → {name(c.station)}<span>{plan.toMeeting.legs.length > 0 && minutesText(plan.toMeeting.minutes)}</span></h3>
                      <RouteView network={network} route={plan.toMeeting} />
                    </div>
                  ))}
                  <div className="plan" style={{ borderColor: MEETING_COLOR }}>
                    <h3><span className="badge square" style={{ background: MEETING_COLOR }}>合</span>{name(c.station)} → {name(destination)}<span>{minutesText(c.sharedMinutes)}</span></h3>
                    <RouteView network={network} route={c.shared} />
                  </div>
                  <table>
                    <thead><tr><td /><th scope="col">合流</th><th scope="col">直行</th><th scope="col">差</th></tr></thead>
                    <tbody>
                      {c.plans.map((plan, p) => (
                        <tr key={p}>
                          <th scope="row">{badge(p)}</th>
                          <td>{minutesText(plan.viaMinutes)}<small>乗換{plan.viaTransfers}</small></td>
                          <td>{minutesText(direct[p].minutes)}<small>乗換{direct[p].transfers}</small></td>
                          <td>{detourText(plan.detourMinutes)}<small>乗換{signed(plan.transferChange)}</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="muted">時刻表によらない概算</p>
    </section>
  )
}
