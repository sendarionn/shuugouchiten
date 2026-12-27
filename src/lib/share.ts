import { MAX_PARTICIPANTS } from '../config'
import type { StationData } from './types'

interface RestoredConditions {
  origins: (number | null)[]
  destination: number | null
  message: string | null
}

const invalidFormat = (message: string): RestoredConditions => ({
  origins: [null, null],
  destination: null,
  message,
})

/** URLには配列番号でなく駅IDを保存し、現在の対象駅にだけ解決する。 */
export function readSharedConditions(stations: StationData[], hash: string): RestoredConditions | null {
  const fragment = hash.slice(1)
  const params = new URLSearchParams(fragment)
  if (!['v', 'from', 'to'].some((key) => params.has(key))) return null

  // URLSearchParams は不正なパーセントエンコードも受け入れるので別途確認する。
  try { decodeURIComponent(fragment) } catch {
    return invalidFormat('共有URLの形式が不正です。出発駅から選択してください')
  }
  const versions = params.getAll('v')
  if (versions.length !== 1 || versions[0] !== '1') {
    return invalidFormat('対応していない共有URLです。出発駅から選択してください')
  }
  const ids = params.getAll('from')
  if (ids.length < 2 || ids.length > MAX_PARTICIPANTS) {
    return invalidFormat('共有URLの参加者数が不正です。出発駅から選択してください')
  }
  const byId = new Map<string, number>()
  stations.forEach((station, index) => { if (station.inScope) byId.set(station.id, index) })
  const resolve = (id: string) => byId.get(id) ?? null
  const origins = ids.map(resolve)
  const destinations = params.getAll('to')
  const destination = destinations.length === 1 ? resolve(destinations[0]) : null

  return {
    origins,
    destination,
    message: origins.includes(null) || destination === null
      ? '共有URLの駅情報に不備があります。未入力の駅を選択してください'
      : null,
  }
}

export function sharedUrl(stations: StationData[], origins: number[], destination: number): string {
  const params = new URLSearchParams({ v: '1' })
  origins.forEach((station) => params.append('from', stations[station].id))
  params.set('to', stations[destination].id)
  const url = new URL(window.location.href)
  url.hash = params.toString()
  return url.href
}

/** パス・クエリ・履歴の状態はそのままに、現在の履歴項目だけを更新する。 */
export function replaceUrl(url: string) {
  if (url !== window.location.href) window.history.replaceState(window.history.state, '', url)
}

export function clearSharedUrl() {
  const url = new URL(window.location.href)
  if (!url.hash) return
  url.hash = ''
  replaceUrl(url.href)
}
