import { kmText, minutesText } from '../lib/display'
import type { Network } from '../lib/graph'
import type { Route } from '../lib/types'

export function RouteView({ network, route }: { network: Network; route: Route }) {
  const name = (station: number) => network.data.stations[station].name
  if (!route.legs.length) return <p className="route-empty">移動なし</p>
  return (
    <ol className="route">
      {route.legs.map((leg, i) => (
        <li key={i}>
          {leg.kind === 'walk' ? (
            <>徒歩 {leg.from === leg.to ? `${name(leg.from)}駅構内` : `${name(leg.from)} → ${name(leg.to)}`}<span className="muted"> {minutesText(leg.minutes)}</span></>
          ) : (
            <>
              {name(leg.from)} → {name(leg.to)}
              <span className="muted"> {leg.through && '直通 '}{leg.service} {leg.stops.length - 1}駅 {kmText(leg.meters)} {minutesText(leg.minutes)}</span>
            </>
          )}
        </li>
      ))}
      <li className="muted wait">乗車待ち計 {minutesText(route.waitMinutes)}</li>
    </ol>
  )
}
