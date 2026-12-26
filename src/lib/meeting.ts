import { COST, EVALUATION } from '../config'
import type { Network } from './graph'
import type { Route } from './types'

export interface ParticipantPlan {
  /** 出発駅→候補駅 */
  toMeeting: Route
  viaMinutes: number
  detourMinutes: number
  viaTransfers: number
  transferChange: number
}
export interface Candidate {
  station: number
  /** 直行経路上にこの駅がある参加者の番号 */
  onDirectRouteOf: number[]
  plans: ParticipantPlan[]
  shared: Route
  /** 共通区間の所要時間（合流駅での乗車待ちを除く） */
  sharedMinutes: number
  maxDetour: number
  totalDetour: number
  transferChange: number
}
export type SearchResult =
  | { status: 'ok'; direct: Route[]; candidates: Candidate[] }
  | { status: 'no-route'; participants: number[] }
  | { status: 'no-candidate'; direct: Route[] }

const stationsOf = (route: Route) => route.legs.flatMap((leg) => (leg.kind === 'ride' ? leg.stops : [leg.from, leg.to]))

/** 暫定順位の指標。小さいほど上位 */
export function rankingValue(c: Candidate, weights = EVALUATION.weights) {
  return weights.maxDetour * c.maxDetour
    + weights.averageDetour * (c.totalDetour / c.plans.length)
    + weights.sharedMinutes * c.sharedMinutes
}

export function findMeetingPoints(network: Network, origins: number[], destination: number): SearchResult {
  const fromOrigins = origins.map((o) => network.search(o))
  const direct = fromOrigins.map((tree) => network.route(tree, destination))
  const unreachable = direct.flatMap((r, i) => (r ? [] : [i]))
  if (unreachable.length) return { status: 'no-route', participants: unreachable }
  const directRoutes = direct as Route[]
  const toDestination = network.search(destination, true)

  const onDirect = directRoutes.map((route, i) => new Set([origins[i], ...stationsOf(route)]))
  const { stations } = network.data
  const targets = new Set(onDirect.flatMap((set) => [...set]))
  if (EVALUATION.expandBeyondDirectRoutes) stations.forEach((_, i) => targets.add(i))

  const candidates: Candidate[] = []
  for (const station of targets) {
    if (!stations[station].inScope || station === destination) continue
    const shared = network.route(toDestination, station)
    // 列車に一緒に乗る区間がない候補と、別の駅へ歩いてから乗る候補は対象外
    if (!shared || shared.legs[0]?.kind !== 'ride') continue
    const sharedStations = new Set(stationsOf(shared).filter((s) => s !== station))

    const plans: ParticipantPlan[] = []
    for (const [i, tree] of fromOrigins.entries()) {
      const toMeeting = network.route(tree, station)
      if (!toMeeting) break
      // 合流前に通った駅へ合流後に戻る経路は折り返しとみなす
      if ([origins[i], ...stationsOf(toMeeting)].some((s) => s !== station && sharedStations.has(s))) break
      const join = network.join(toMeeting, shared)
      const viaMinutes = toMeeting.minutes + join.minutes + shared.minutes
      const detourMinutes = Math.max(0, viaMinutes - directRoutes[i].minutes)
      if (detourMinutes > Math.max(EVALUATION.maxDetourMinutes, directRoutes[i].minutes * EVALUATION.maxDetourRatio)) break
      const viaTransfers = toMeeting.transfers + join.transfers + shared.transfers
      plans.push({ toMeeting, viaMinutes, detourMinutes, viaTransfers, transferChange: viaTransfers - directRoutes[i].transfers })
    }
    if (plans.length !== origins.length) continue

    const detours = plans.map((p) => p.detourMinutes)
    candidates.push({
      station, plans, shared,
      onDirectRouteOf: onDirect.flatMap((set, i) => (set.has(station) ? [i] : [])),
      sharedMinutes: shared.minutes - COST.boardingMinutes,
      maxDetour: Math.max(...detours),
      totalDetour: detours.reduce((a, b) => a + b, 0),
      transferChange: plans.reduce((sum, p) => sum + p.transferChange, 0),
    })
  }
  if (!candidates.length) return { status: 'no-candidate', direct: directRoutes }
  candidates.sort((a, b) => rankingValue(a) - rankingValue(b) || a.totalDetour - b.totalDetour || a.station - b.station)
  return { status: 'ok', direct: directRoutes, candidates }
}
