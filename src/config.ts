import type { Mode } from './lib/types'

/** 所要時間の概算に使う仮定値（実測・時刻表ではない）。単位は km/h・分・m */
export const COST = {
  /** 停車・加減速を除いた走行速度 */
  speedKmh: { rail: 60, rapid: 75, agt: 45, tram: 25 } satisfies Record<Mode, number>,
  /** 1駅停車するごとの停車・加減速時間 */
  stopMinutes: 0.9,
  /** 列車に乗るたびの待ち時間（始発駅・乗換駅・合流駅で共通） */
  boardingMinutes: 3,
  /** 直通運転の境界駅での時間。直通しない列車もあるため待ち時間相当を見込む */
  throughMinutes: 3,
  /** 路線間の徒歩移動: 固定分 + 直線距離 × 迂回係数 ÷ 歩行速度 */
  walkBaseMinutes: 2,
  walkDetourFactor: 1.3,
  walkMetersPerMinute: 75,
}

/** 合流候補の評価設定。重みは暫定で、値が小さい候補ほど上位になる */
export const EVALUATION = {
  weights: { maxDetour: 1, averageDetour: 1, sharedMinutes: -0.5 },
  /** 1人でもこの迂回を超える候補は除外する（直行時間に対する割合との大きい方） */
  maxDetourMinutes: 10,
  maxDetourRatio: 0.5,
  /** 直行経路上の駅に加えて、対象範囲内のほかの駅も評価する */
  expandBeyondDirectRoutes: true,
}

export const MAX_PARTICIPANTS = 8
/** 一覧と地図に表示する合流候補の上限。探索と順位付けには影響しない */
export const MAX_SHOWN_CANDIDATES = 3
