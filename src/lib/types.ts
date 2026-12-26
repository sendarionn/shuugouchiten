export type Mode = 'rail' | 'rapid' | 'agt' | 'tram'
export type LatLon = [number, number]

export interface StationData { id: string; name: string; lat: number; lon: number; ward: string | null; inScope: boolean }

export interface NetworkData {
  meta: {
    region: string
    sources: { title: string; asOf: string; page: string; license: string }[]
    gaps: { service: string; from: string; to: string; note: string }[]
  }
  stations: StationData[]
  /** 路線ごとの駅施設（同じ駅でも路線が違えば別の施設） */
  facilities: { station: number }[]
  /** hops[i] は stops[i]〜stops[i+1] の [距離m, 線形番号] */
  services: { id: string; name: string; mode: Mode; loop: boolean; stops: number[]; hops: [number, number][] }[]
  /** 徒歩乗換 [施設, 施設, 直線距離m] */
  links: [number, number, number][]
  /** 直通運転。各要素は [系統, 停車順, 駅から離れる向き] */
  throughs: [[number, number, 1 | -1], [number, number, 1 | -1]][]
  geometries: LatLon[][]
}

export interface RideLeg {
  kind: 'ride'
  service: string
  /** 直前の列車から直通運転で続く */
  through: boolean
  from: number
  to: number
  /** 乗車駅と降車駅を含む停車駅 */
  stops: number[]
  minutes: number
  meters: number
  geometries: number[]
}
export interface WalkLeg { kind: 'walk'; from: number; to: number; minutes: number; meters: number }
export type Leg = RideLeg | WalkLeg

export interface Route {
  minutes: number
  /** 乗車待ちの合計（minutesに含む） */
  waitMinutes: number
  transfers: number
  meters: number
  legs: Leg[]
  firstRide: number | null
  lastRide: number | null
  firstFacility: number | null
  lastFacility: number | null
}
