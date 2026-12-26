import L from 'leaflet'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { DESTINATION_COLOR, MEETING_COLOR, PARTICIPANT_COLORS, participantLabel } from '../lib/display'
import type { Network } from '../lib/graph'
import type { Candidate } from '../lib/meeting'
import type { Leg, Route } from '../lib/types'

interface Props {
  network: Network
  origins: (number | null)[]
  destination: number | null
  candidates: Candidate[]
  selected: Candidate | null
  /** 直行を選択しているときだけ、参加者ごとの直行経路を渡す */
  direct: Route[] | null
  onPick: (station: number) => void
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
const subscribeDark = (notify: () => void) => {
  darkQuery.addEventListener('change', notify)
  return () => darkQuery.removeEventListener('change', notify)
}
/** CanvasはCSS変数を解釈できないため、現在の配色での実際の色に直す */
const resolveColor = (color: string) =>
  color.replace(/^var\((.+)\)$/, (_, name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim())

const pin = (text: string, color: string, shape: string) =>
  L.divIcon({ className: '', iconSize: [28, 28], html: `<div class="pin ${shape}" style="background:${color}"><span>${text}</span></div>` })

export function MapView({ network, origins, destination, candidates, selected, direct, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const overlay = useRef<L.LayerGroup | null>(null)
  const base = useRef<{ rails: L.Polyline; stations: L.CircleMarker[] } | null>(null)
  const dark = useSyncExternalStore(subscribeDark, () => darkQuery.matches)
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick })

  useEffect(() => {
    const { stations, services, geometries } = network.data
    const scope = stations.filter((s) => s.inScope)
    const bounds = L.latLngBounds(scope.map((s) => [s.lat, s.lon]))
    // 地理院タイルのZL8以下は別の出典表示が必要なため、ZL9以上に限定する
    const m = L.map(container.current!, { minZoom: 9, maxZoom: 18, preferCanvas: true }).fitBounds(bounds)
    L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
      maxZoom: 18, opacity: 0.6,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">地理院タイル</a> | '
        + network.data.meta.sources.map((s) => `「<a href="${s.page}" target="_blank" rel="noreferrer">${s.title}</a>」（国土交通省）`).join('') + 'を加工して作成',
    }).addTo(m)
    const used = new Set(services.flatMap((s) => s.hops.map(([, g]) => g)))
    const rails = L.polyline([...used].map((g) => geometries[g]), { weight: 1.5, opacity: 0.6, interactive: false }).addTo(m)
    const markers: L.CircleMarker[] = []
    stations.forEach((s, i) => {
      if (!s.inScope) return
      const marker = L.circleMarker([s.lat, s.lon], { radius: 5, weight: 1.5, fillOpacity: 1 })
      markers.push(marker)
      const tip = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = s.name
      const lines = document.createElement('div')
      lines.textContent = network.stationServices[i].join('・')
      tip.append(title, lines)
      marker.bindTooltip(tip, { className: 'station-tip' }).on('click', () => pick.current(i)).addTo(m)
    })
    base.current = { rails, stations: markers }
    overlay.current = L.layerGroup().addTo(m)
    map.current = m
    const observer = new ResizeObserver(() => m.invalidateSize())
    observer.observe(container.current!)
    return () => { observer.disconnect(); m.remove(); map.current = null }
  }, [network])

  // 配色が変わっても地図は作り直さず、線と駅の色だけを替える
  useEffect(() => {
    base.current?.rails.setStyle({ color: resolveColor('var(--rail)') })
    const style = { color: resolveColor('var(--station)'), fillColor: resolveColor('var(--panel)') }
    base.current?.stations.forEach((m) => m.setStyle(style))
  }, [network, dark])

  useEffect(() => {
    const layer = overlay.current
    if (!layer) return
    layer.clearLayers()
    const { stations } = network.data
    const at = (i: number): L.LatLngTuple => [stations[i].lat, stations[i].lon]
    const pathOf = (leg: Leg) => (leg.kind === 'ride' ? leg.geometries.map((g) => network.geometry(g)) : [[at(leg.from), at(leg.to)]])
    const drawCasing = (leg: Leg, weight: number) =>
      L.polyline(pathOf(leg), { color: resolveColor('var(--panel)'), weight: weight + 4, opacity: 0.9, interactive: false }).addTo(layer)
    const drawLine = (leg: Leg, color: string, weight: number, dash = '2 8') =>
      L.polyline(pathOf(leg), { color: resolveColor(color), weight, opacity: 0.95, dashArray: leg.kind === 'walk' ? dash : undefined, interactive: false }).addTo(layer)
    const draw = (route: Route, color: string, weight: number) => {
      for (const leg of route.legs) {
        drawCasing(leg, weight)
        drawLine(leg, color, weight)
      }
    }
    const mark = (station: number, text: string, color: string, shape: string, z: number) =>
      L.marker(at(station), { icon: pin(text, color, shape), zIndexOffset: z, title: stations[station].name })
        .on('click', () => pick.current(station)).addTo(layer)

    if (selected) {
      draw(selected.shared, MEETING_COLOR, 8)
      selected.plans.forEach((p, i) => draw(p.toMeeting, PARTICIPANT_COLORS[i], 4))
    }
    if (direct) {
      // 同じ区間を通る参加者の色がすべて見えるよう、先の参加者ほど太い線を下に重ねる
      const weightOf = (i: number) => 4 + (direct.length - 1 - i) * 3
      direct.forEach((route, i) => route.legs.forEach((leg) => drawCasing(leg, weightOf(i))))
      direct.forEach((route, i) => route.legs.forEach((leg) => drawLine(leg, PARTICIPANT_COLORS[i], weightOf(i), `2 ${weightOf(i) + 4}`)))
    }
    candidates.forEach((c) => {
      if (c === selected) return
      L.circleMarker(at(c.station), { radius: 7, color: resolveColor(MEETING_COLOR), weight: 3, fillColor: resolveColor('var(--panel)'), fillOpacity: 1 })
        .bindTooltip(stations[c.station].name).on('click', () => pick.current(c.station)).addTo(layer)
    })
    // 同じ駅から出発する参加者は1つのピンにまとめる
    const byStation = new Map<number, number[]>()
    origins.forEach((o, i) => { if (o !== null) byStation.set(o, [...(byStation.get(o) ?? []), i]) })
    byStation.forEach((people, station) => mark(station, people.map(participantLabel).join(''), PARTICIPANT_COLORS[people[0]], 'round', 200))
    if (destination !== null) mark(destination, '目', DESTINATION_COLOR, 'square', 300)
    if (selected) mark(selected.station, '合', MEETING_COLOR, byStation.has(selected.station) ? 'diamond shifted' : 'diamond', 400)
  }, [network, origins, destination, candidates, selected, direct, dark])

  useEffect(() => {
    const routes = selected ? [selected.shared, ...selected.plans.map((p) => p.toMeeting)] : direct
    if (!routes || !map.current) return
    const { stations } = network.data
    const points = routes.flatMap((r) => r.legs.flatMap((l) => (l.kind === 'ride' ? l.stops : [l.from, l.to])))
    map.current.fitBounds(L.latLngBounds(points.map((i) => [stations[i].lat, stations[i].lon])), { padding: [40, 40] })
  }, [network, selected, direct])

  return <div ref={container} className="map" role="region" aria-label="路線図" />
}
