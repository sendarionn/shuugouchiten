import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapView } from './components/MapView'
import { Results, type Selection } from './components/Results'
import { StationInput } from './components/StationInput'
import { MAX_PARTICIPANTS, MAX_SHOWN_CANDIDATES } from './config'
import { DESTINATION_COLOR, PARTICIPANT_COLORS, participantLabel } from './lib/display'
import { Network } from './lib/graph'
import { findMeetingPoints, type Candidate, type SearchResult } from './lib/meeting'
import type { NetworkData, Route } from './lib/types'

type Field = number | 'destination' // 数値は参加者のkey
interface Participant { key: number; station: number | null }
type Search =
  | { state: 'idle' }
  | { state: 'stale' }
  | { state: 'invalid'; message: string }
  | { state: 'searching' }
  | { state: 'failed'; message: string }
  | { state: 'done'; result: SearchResult; origins: number[]; destination: number }

const NO_CANDIDATES: Candidate[] = []

export function App() {
  const [network, setNetwork] = useState<Network | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.BASE_URL}data/network.json`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then((data: NetworkData) => setNetwork(new Network(data)))
      .catch((e: Error) => { if (e.name !== 'AbortError') setLoadError(e.message) })
    return () => controller.abort()
  }, [])
  if (loadError) return <p className="boot" role="alert">路線データを読み込めませんでした（{loadError}）</p>
  if (!network) return <p className="boot">路線データを読み込み中</p>
  return <Planner network={network} />
}

function Planner({ network }: { network: Network }) {
  const [participants, setParticipants] = useState<Participant[]>([{ key: 0, station: null }, { key: 1, station: null }])
  const [destination, setDestination] = useState<number | null>(null)
  const [active, setActive] = useState<Field | null>(0)
  const [search, setSearch] = useState<Search>({ state: 'idle' })
  const [selected, setSelected] = useState<Selection>(0)
  const nextKey = useRef(2)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const invalidate = () => {
    clearTimeout(timer.current)
    setSearch((s) => (s.state === 'done' || s.state === 'searching' || s.state === 'stale' ? { state: 'stale' } : { state: 'idle' }))
  }
  const setStation = (field: Field, station: number | null) => {
    const people = participants.map((p) => (p.key === field ? { ...p, station } : p))
    const goal = field === 'destination' ? station : destination
    setParticipants(people)
    setDestination(goal)
    invalidate()
    // 駅が決まったら、次の未入力欄を地図選択の対象にする
    if (station !== null) setActive(people.find((p) => p.station === null)?.key ?? (goal === null ? 'destination' : null))
  }
  const addParticipant = () => {
    const key = nextKey.current++
    setParticipants([...participants, { key, station: null }])
    setActive(key)
    invalidate()
  }
  const removeParticipant = (key: number) => {
    setParticipants(participants.filter((p) => p.key !== key))
    if (active === key) setActive(null)
    invalidate()
  }

  const run = () => {
    const missing = [
      ...participants.flatMap((p, i) => (p.station === null ? [`出発駅${participantLabel(i)}`] : [])),
      ...(destination === null ? ['目的駅'] : []),
    ]
    if (missing.length || destination === null) return setSearch({ state: 'invalid', message: `${missing.join('、')}を選択してください` })
    const origins = participants.map((p) => p.station!)
    const same = origins.flatMap((o, i) => (o === destination ? [participantLabel(i)] : []))
    if (same.length) return setSearch({ state: 'invalid', message: `${same.join('、')}の出発駅が目的駅と同じです` })
    setSearch({ state: 'searching' })
    clearTimeout(timer.current)
    // 「検索中」を描画してから計算する
    timer.current = window.setTimeout(() => {
      try {
        const result = findMeetingPoints(network, origins, destination)
        setSelected(result.status === 'ok' ? 0 : 'direct')
        setSearch({ state: 'done', result, origins, destination })
      } catch (e) {
        setSearch({ state: 'failed', message: e instanceof Error ? e.message : String(e) })
      }
    }, 30)
  }

  const result = search.state === 'done' ? search.result : null
  const direct: Route[] | null = result && result.status !== 'no-route' ? result.direct : null
  const ranked = result?.status === 'ok' ? result.candidates : NO_CANDIDATES
  // 一覧・地図・候補の切り替えで同じ上位候補を使う
  const candidates = useMemo(() => ranked.slice(0, MAX_SHOWN_CANDIDATES), [ranked])
  const origins = useMemo(() => participants.map((p) => p.station), [participants])

  // 地図クリック: 選択中の欄があれば駅を設定し、なければ候補の切り替えに使う
  const handlePick = useCallback((station: number) => {
    if (active !== null) return setStation(active, station)
    const index = candidates.findIndex((c) => c.station === station)
    if (index >= 0) setSelected(index)
  // setStationが参照する状態をすべて依存に含める
  }, [active, participants, destination, candidates])

  const activeIndex = participants.findIndex((p) => p.key === active)
  const activeLabel = active === 'destination' ? '目的駅' : activeIndex >= 0 ? `出発駅${participantLabel(activeIndex)}` : null

  return (
    <div className="app">
      <aside>
        <h1>集合地点</h1>
        <form onSubmit={(e) => { e.preventDefault(); run() }}>
          {participants.map((p, i) => (
            <StationInput
              key={p.key} network={network} label={`出発駅${participantLabel(i)}`} badge={participantLabel(i)} color={PARTICIPANT_COLORS[i]}
              value={p.station} active={active === p.key} onActivate={() => setActive(p.key)} onChange={(s) => setStation(p.key, s)}
              onRemove={participants.length > 2 ? () => removeParticipant(p.key) : undefined}
            />
          ))}
          <button type="button" onClick={addParticipant} disabled={participants.length >= MAX_PARTICIPANTS}>参加者を追加</button>
          <StationInput
            network={network} label="目的駅" badge="目" color={DESTINATION_COLOR}
            value={destination} active={active === 'destination'} onActivate={() => setActive('destination')} onChange={(s) => setStation('destination', s)}
          />
          <button type="submit" className="primary" disabled={search.state === 'searching'}>合流地点を探す</button>
        </form>
        <div aria-live="polite">
          {search.state === 'invalid' && <p className="message error">{search.message}</p>}
          {search.state === 'failed' && <p className="message error">探索中にエラーが発生しました（{search.message}）</p>}
          {search.state === 'searching' && <p className="message">検索中</p>}
          {search.state === 'stale' && <p className="message">条件が変わったため結果を消去しました</p>}
          {search.state === 'done' && search.result.status === 'no-route' && (
            <p className="message error">経路なし: {search.result.participants.map(participantLabel).join('、')}の出発駅から目的駅へ到達できません</p>
          )}
          {search.state === 'done' && search.result.status === 'no-candidate' && (
            <p className="message">候補なし: 目的駅より手前で無理なく合流できる駅がありません</p>
          )}
        </div>
        {search.state === 'done' && direct && (
          <Results
            key={`${search.origins.join()}-${search.destination}`} network={network} origins={search.origins} destination={search.destination}
            direct={direct} candidates={candidates} selected={selected} onSelect={setSelected}
          />
        )}
      </aside>
      <main>
        {activeLabel && <div className="map-status">地図で選択: {activeLabel}</div>}
        <MapView
          network={network} origins={origins} destination={destination} candidates={candidates}
          selected={selected === 'direct' ? null : candidates[selected] ?? null} direct={selected === 'direct' ? direct : null} onPick={handlePick}
        />
      </main>
    </div>
  )
}
