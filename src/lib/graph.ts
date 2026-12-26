import { COST } from '../config'
import type { LatLon, Leg, NetworkData, RideLeg, Route } from './types'

type EdgeKind = 'board' | 'alight' | 'ride' | 'through' | 'walk'
interface Edge { from: number; to: number; cost: number; kind: EdgeKind; meters: number; geometry: number }

export interface SearchTree { cost: Float64Array; via: (Edge | null)[]; reversed: boolean }

/** 所要時間が同じなら乗車回数の少ない経路を選ぶための微小な加算 */
const TIE_BREAK = 1e-4

export const walkMinutes = (meters: number) =>
  COST.walkBaseMinutes + (meters * COST.walkDetourFactor) / COST.walkMetersPerMinute

/**
 * 頂点は「駅施設」と「系統・停車順・進行方向」の2種類
 * 系統を乗り換えるには、いったん駅施設に降りて乗り直す必要がある
 */
export class Network {
  readonly stationFacilities: number[][]
  readonly stationServices: string[][]
  private readonly rideBase: number[] = []
  private readonly rideInfo: { service: number; stop: number }[] = []
  private readonly out: Edge[][]
  private readonly into: Edge[][]
  private readonly facilityCount: number
  private readonly walkBetween = new Map<string, number>()

  constructor(readonly data: NetworkData) {
    this.facilityCount = data.facilities.length
    this.stationFacilities = data.stations.map(() => [])
    data.facilities.forEach((f, i) => this.stationFacilities[f.station].push(i))

    const names = data.stations.map(() => new Set<string>())
    let next = this.facilityCount
    data.services.forEach((service, s) => {
      this.rideBase.push(next)
      // 環状系統の末尾は先頭と同じ駅なので頂点を作らない
      const count = service.loop ? service.stops.length - 1 : service.stops.length
      for (let i = 0; i < count; i++) {
        this.rideInfo.push({ service: s, stop: i }, { service: s, stop: i })
        names[data.facilities[service.stops[i]].station].add(service.name)
      }
      next += count * 2
    })
    this.stationServices = names.map((set) => [...set])
    this.out = Array.from({ length: next }, () => [])
    this.into = Array.from({ length: next }, () => [])

    data.services.forEach((service, s) => {
      const count = service.loop ? service.stops.length - 1 : service.stops.length
      for (let i = 0; i < count; i++) {
        for (const dir of [1, -1] as const) {
          const node = this.rideNode(s, i, dir)
          this.addEdge(service.stops[i], node, COST.boardingMinutes + TIE_BREAK, 'board')
          this.addEdge(node, service.stops[i], 0, 'alight')
        }
      }
      service.hops.forEach(([meters, geometry], i) => {
        const j = (i + 1) % count
        const cost = (meters / 1000 / COST.speedKmh[service.mode]) * 60 + COST.stopMinutes
        this.addEdge(this.rideNode(s, i, 1), this.rideNode(s, j, 1), cost, 'ride', meters, geometry)
        this.addEdge(this.rideNode(s, j, -1), this.rideNode(s, i, -1), cost, 'ride', meters, geometry)
      })
    })
    for (const [a, b, meters] of data.links) {
      const cost = walkMinutes(meters)
      this.addEdge(a, b, cost, 'walk', meters)
      this.addEdge(b, a, cost, 'walk', meters)
      this.walkBetween.set(`${a}-${b}`, cost).set(`${b}-${a}`, cost)
    }
    for (const [[sa, ia, da], [sb, ib, db]] of data.throughs) {
      this.addEdge(this.rideNode(sa, ia, -da as 1 | -1), this.rideNode(sb, ib, db), COST.throughMinutes, 'through')
      this.addEdge(this.rideNode(sb, ib, -db as 1 | -1), this.rideNode(sa, ia, da), COST.throughMinutes, 'through')
    }
  }

  private rideNode(service: number, stop: number, dir: 1 | -1) {
    return this.rideBase[service] + stop * 2 + (dir === 1 ? 0 : 1)
  }

  private addEdge(from: number, to: number, cost: number, kind: EdgeKind, meters = 0, geometry = -1) {
    const edge: Edge = { from, to, cost, kind, meters, geometry }
    this.out[from].push(edge)
    this.into[to].push(edge)
  }

  stationOf(node: number) {
    if (node < this.facilityCount) return this.data.facilities[node].station
    const { service, stop } = this.rideInfo[node - this.facilityCount]
    return this.data.facilities[this.data.services[service].stops[stop]].station
  }

  /** 駅を起点に全頂点への最短所要時間を求める。reversedなら全頂点からその駅まで */
  search(station: number, reversed = false): SearchTree {
    const cost = new Float64Array(this.out.length).fill(Infinity)
    const via: (Edge | null)[] = new Array(this.out.length).fill(null)
    const edges = reversed ? this.into : this.out
    const heap = new MinHeap()
    for (const f of this.stationFacilities[station]) { cost[f] = 0; heap.push(0, f) }
    while (heap.size) {
      const [c, node] = heap.pop()
      if (c > cost[node]) continue
      for (const edge of edges[node]) {
        const to = reversed ? edge.from : edge.to
        const total = c + edge.cost
        if (total < cost[to]) { cost[to] = total; via[to] = edge; heap.push(total, to) }
      }
    }
    return { cost, via, reversed }
  }

  /** 探索木から駅までの（reversedなら駅からの）経路を取り出す。到達できなければnull */
  route(tree: SearchTree, station: number): Route | null {
    let node = this.stationFacilities[station].reduce((a, b) => (tree.cost[b] < tree.cost[a] ? b : a))
    if (!Number.isFinite(tree.cost[node])) return null
    const edges: Edge[] = []
    for (let edge = tree.via[node]; edge; edge = tree.via[node]) {
      edges.push(edge)
      node = tree.reversed ? edge.to : edge.from
    }
    if (!tree.reversed) edges.reverse()
    return this.toRoute(edges)
  }

  private toRoute(edges: Edge[]): Route {
    const legs: Leg[] = []
    let ride: RideLeg | null = null
    let [minutes, waitMinutes, boardings, meters] = [0, 0, 0, 0]
    let [firstRide, lastRide]: (number | null)[] = [null, null]
    const startRide = (node: number, through: boolean) => {
      const station = this.stationOf(node)
      const { service } = this.rideInfo[node - this.facilityCount]
      ride = { kind: 'ride', service: this.data.services[service].name, through, from: station, to: station, stops: [station], minutes: 0, meters: 0, geometries: [] }
      legs.push(ride)
      firstRide ??= node
      lastRide = node
    }
    for (const e of edges) {
      minutes += e.cost
      if (e.kind === 'board') {
        waitMinutes += e.cost
        boardings++
        startRide(e.to, false)
      } else if (e.kind === 'through') {
        waitMinutes += e.cost
        startRide(e.to, true)
      } else if (e.kind === 'walk') {
        legs.push({ kind: 'walk', from: this.stationOf(e.from), to: this.stationOf(e.to), minutes: e.cost, meters: e.meters })
      } else if (e.kind === 'ride') {
        const leg = ride!
        leg.to = this.stationOf(e.to)
        leg.stops.push(leg.to)
        leg.minutes += e.cost
        leg.meters += e.meters
        leg.geometries.push(e.geometry)
        meters += e.meters
        lastRide = e.to
      }
    }
    return {
      minutes, waitMinutes, meters, legs, firstRide, lastRide,
      transfers: Math.max(0, boardings - 1),
      firstFacility: edges[0]?.from ?? null,
      lastFacility: edges.at(-1)?.to ?? null,
    }
  }

  /** 合流駅で前後の経路をつなぐときの構内移動時間と乗換回数 */
  join(before: Route, after: Route): { minutes: number; transfers: number } {
    const [a, b] = [before.lastFacility, after.firstFacility]
    const minutes = a === null || b === null || a === b ? 0 : (this.walkBetween.get(`${a}-${b}`) ?? 0)
    const [last, first] = [before.lastRide, after.firstRide]
    if (last === null || first === null) return { minutes, transfers: 0 }
    const continues = last === first || this.out[last].some((e) => e.kind === 'through' && e.to === first)
    return { minutes, transfers: continues ? 0 : 1 }
  }

  geometry(index: number): LatLon[] { return this.data.geometries[index] }
}

class MinHeap {
  private items: [number, number][] = []
  get size() { return this.items.length }
  push(cost: number, node: number) {
    const { items } = this
    let i = items.push([cost, node]) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (items[parent][0] <= items[i][0]) break
      ;[items[parent], items[i]] = [items[i], items[parent]]
      i = parent
    }
  }
  pop(): [number, number] {
    const { items } = this
    const top = items[0]
    const last = items.pop()!
    if (items.length) {
      items[0] = last
      for (let i = 0; ;) {
        let child = i * 2 + 1
        if (child >= items.length) break
        if (child + 1 < items.length && items[child + 1][0] < items[child][0]) child++
        if (items[i][0] <= items[child][0]) break
        ;[items[i], items[child]] = [items[child], items[i]]
        i = child
      }
    }
    return top
  }
}
