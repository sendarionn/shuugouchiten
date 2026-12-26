import L from 'leaflet'
import { useEffect, useRef } from 'react'
import { DESTINATION_COLOR, MEETING_COLOR, PARTICIPANT_COLORS, participantLabel } from '../lib/display'
import type { Network } from '../lib/graph'
import type { Candidate } from '../lib/meeting'
import type { Route } from '../lib/types'

interface Props {
  network: Network
  origins: (number | null)[]
  destination: number | null
  candidates: Candidate[]
  selected: Candidate | null
  onPick: (station: number) => void
}

const pin = (text: string, color: string, shape: string) =>
  L.divIcon({ className: '', iconSize: [28, 28], html: `<div class="pin ${shape}" style="background:${color}"><span>${text}</span></div>` })

export function MapView({ network, origins, destination, candidates, selected, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const overlay = useRef<L.LayerGroup | null>(null)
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
    L.polyline([...used].map((g) => geometries[g]), { color: '#64748b', weight: 1.5, opacity: 0.6, interactive: false }).addTo(m)
    stations.forEach((s, i) => {
      if (!s.inScope) return
      const marker = L.circleMarker([s.lat, s.lon], { radius: 5, color: '#334155', weight: 1.5, fillColor: '#fff', fillOpacity: 1 })
      const tip = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = s.name
      const lines = document.createElement('div')
      lines.textContent = network.stationServices[i].join('・')
      tip.append(title, lines)
      marker.bindTooltip(tip, { className: 'station-tip' }).on('click', () => pick.current(i)).addTo(m)
    })
    overlay.current = L.layerGroup().addTo(m)
    map.current = m
    const observer = new ResizeObserver(() => m.invalidateSize())
    observer.observe(container.current!)
    return () => { observer.disconnect(); m.remove(); map.current = null }
  }, [network])

  useEffect(() => {
    const layer = overlay.current
    if (!layer) return
    layer.clearLayers()
    const { stations } = network.data
    const at = (i: number): L.LatLngTuple => [stations[i].lat, stations[i].lon]
    const draw = (route: Route, color: string, weight: number) => {
      for (const leg of route.legs) {
        const path = leg.kind === 'ride' ? leg.geometries.map((g) => network.geometry(g)) : [[at(leg.from), at(leg.to)]]
        L.polyline(path, { color: '#fff', weight: weight + 4, opacity: 0.9, interactive: false }).addTo(layer)
        L.polyline(path, { color, weight, opacity: 0.95, dashArray: leg.kind === 'walk' ? '2 8' : undefined, interactive: false }).addTo(layer)
      }
    }
    const mark = (station: number, text: string, color: string, shape: string, z: number) =>
      L.marker(at(station), { icon: pin(text, color, shape), zIndexOffset: z, title: stations[station].name })
        .on('click', () => pick.current(station)).addTo(layer)

    if (selected) {
      draw(selected.shared, MEETING_COLOR, 8)
      selected.plans.forEach((p, i) => draw(p.toMeeting, PARTICIPANT_COLORS[i], 4))
    }
    candidates.forEach((c) => {
      if (c === selected) return
      L.circleMarker(at(c.station), { radius: 7, color: MEETING_COLOR, weight: 3, fillColor: '#fff', fillOpacity: 1 })
        .bindTooltip(stations[c.station].name).on('click', () => pick.current(c.station)).addTo(layer)
    })
    // 同じ駅から出発する参加者は1つのピンにまとめる
    const byStation = new Map<number, number[]>()
    origins.forEach((o, i) => { if (o !== null) byStation.set(o, [...(byStation.get(o) ?? []), i]) })
    byStation.forEach((people, station) => mark(station, people.map(participantLabel).join(''), PARTICIPANT_COLORS[people[0]], 'round', 200))
    if (destination !== null) mark(destination, '目', DESTINATION_COLOR, 'square', 300)
    if (selected) mark(selected.station, '合', MEETING_COLOR, byStation.has(selected.station) ? 'diamond shifted' : 'diamond', 400)
  }, [network, origins, destination, candidates, selected])

  useEffect(() => {
    if (!selected || !map.current) return
    const { stations } = network.data
    const routes = [selected.shared, ...selected.plans.map((p) => p.toMeeting)]
    const points = routes.flatMap((r) => r.legs.flatMap((l) => (l.kind === 'ride' ? l.stops : [l.from, l.to])))
    map.current.fitBounds(L.latLngBounds(points.map((i) => [stations[i].lat, stations[i].lon])), { padding: [40, 40] })
  }, [network, selected])

  return <div ref={container} className="map" role="region" aria-label="路線図" />
}
