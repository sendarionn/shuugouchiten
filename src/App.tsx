import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './components/icons'
import { MapView } from './components/MapView'
import { Results, type Selection } from './components/Results'
import { StationInput } from './components/StationInput'
import { MAX_PARTICIPANTS, MAX_SHOWN_CANDIDATES } from './config'
import { DESTINATION_COLOR, PARTICIPANT_COLORS, participantLabel } from './lib/display'
import { Network } from './lib/graph'
import { findMeetingPoints, type Candidate, type SearchResult } from './lib/meeting'
import { clearSharedUrl, readSharedConditions, replaceUrl, sharedUrl } from './lib/share'
import type { NetworkData, Route } from './lib/types'

type Step = 'origins' | 'destination' | 'result'
interface Participant { key: number; station: number | null }
type Search =
  | { state: 'idle' }
  | { state: 'invalid'; message: string }
  | { state: 'searching' }
  | { state: 'failed'; message: string }
  | { state: 'done'; result: SearchResult; origins: number[]; destination: number }

const NO_CANDIDATES: Candidate[] = []
const STEPS: { step: Step; title: string }[] = [
  { step: 'origins', title: '出発駅' },
  { step: 'destination', title: '目的駅' },
  { step: 'result', title: '合流駅' },
]
const firstMissing = (people: Participant[]) => people.find((p) => p.station === null)?.key ?? null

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
  if (!network) return <div className="boot"><span className="spinner" role="status" aria-label="路線データを読み込み中" /></div>
  return <Planner network={network} />
}

function Planner({ network }: { network: Network }) {
  const [step, setStep] = useState<Step>('origins')
  const [participants, setParticipants] = useState<Participant[]>([{ key: 0, station: null }, { key: 1, station: null }])
  const [destination, setDestination] = useState<number | null>(null)
  /** 出発駅入力で地図選択の対象にする参加者のkey */
  const [active, setActive] = useState<number | null>(0)
  const [search, setSearch] = useState<Search>({ state: 'idle' })
  const [selected, setSelected] = useState<Selection>(0)
  const nextKey = useRef(2)
  const timer = useRef<number | undefined>(undefined)
  const [inputRevision, setInputRevision] = useState(0)

  // 段階が変わると押したボタンが消えるため、見出しへフォーカスを移す
  const heading = useRef<HTMLHeadingElement>(null)
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    heading.current?.focus()
  }, [step])

  /** 実行待ちの探索を取り消し、結果とエラーを消す */
  const invalidate = (conditionsChanged = true) => {
    clearTimeout(timer.current)
    setSearch({ state: 'idle' })
    if (conditionsChanged) clearSharedUrl()
  }
  const setOrigin = (key: number, station: number | null) => {
    const people = participants.map((p) => (p.key === key ? { ...p, station } : p))
    setParticipants(people)
    // 駅が決まったら次の未入力欄を、消したらその欄を地図選択の対象にする
    setActive(station === null ? key : firstMissing(people))
    invalidate()
  }
  const changeDestination = (station: number | null) => {
    setDestination(station)
    invalidate()
  }
  const addParticipant = () => {
    const key = nextKey.current++
    setParticipants([...participants, { key, station: null }])
    setActive(key)
    invalidate()
  }
  const removeParticipant = (key: number) => {
    const people = participants.filter((p) => p.key !== key)
    setParticipants(people)
    if (active === key) setActive(firstMissing(people))
    invalidate()
  }

  const ready = firstMissing(participants) === null
  const goToDestination = () => { if (ready) setStep('destination') }
  const goToOrigins = () => {
    // 入力不備の案内は、出発駅を直すときにも見えるよう残す
    if (search.state !== 'invalid') invalidate(false)
    setActive(firstMissing(participants))
    setStep('origins')
  }

  const run = useCallback((people: Participant[], destination: number | null) => {
    const missing = [
      ...people.flatMap((p, i) => (p.station === null ? [`出発駅${participantLabel(i)}`] : [])),
      ...(destination === null ? ['目的駅'] : []),
    ]
    if (missing.length || destination === null) return setSearch({ state: 'invalid', message: `${missing.join('、')}を選択してください` })
    const origins = people.map((p) => p.station!)
    const same = origins.flatMap((o, i) => (o === destination ? [participantLabel(i)] : []))
    if (same.length) return setSearch({ state: 'invalid', message: `${same.join('、')}と目的駅が同じです` })
    replaceUrl(sharedUrl(network.data.stations, origins, destination))
    setSearch({ state: 'searching' })
    clearTimeout(timer.current)
    // 「検索中」を描画してから計算する
    timer.current = window.setTimeout(() => {
      try {
        const result = findMeetingPoints(network, origins, destination)
        setSelected(result.status === 'ok' ? 0 : 'direct')
        setSearch({ state: 'done', result, origins, destination })
        setStep('result')
      } catch (e) {
        setSearch({ state: 'failed', message: e instanceof Error ? e.message : String(e) })
      }
    }, 30)
  }, [network])

  // データ読み込み後の初期表示と、同じページで別の共有URLへ移動した場合に復元する。
  // StrictModeの再セットアップ時も古い探索タイマーを解除する。
  useEffect(() => {
    const restore = () => {
      clearTimeout(timer.current)
      const restored = readSharedConditions(network.data.stations, window.location.hash)
      const people = (restored?.origins ?? [null, null]).map((station, key) => ({ key, station }))
      const target = restored?.destination ?? null
      const missing = firstMissing(people)
      setParticipants(people)
      nextKey.current = people.length
      setDestination(target)
      setActive(missing)
      setSelected(0)
      setStep(missing === null ? 'destination' : 'origins')
      setSearch({ state: 'idle' })
      // 別のURLを開いた場合には入力欄の検索途中の文字列も破棄する。
      setInputRevision((previous) => previous + 1)
      if (restored?.message) {
        setSearch({ state: 'invalid', message: restored.message })
      } else if (restored) {
        // setStateの反映を待たず、復元済みの条件そのものを渡す。
        run(people, target)
      }
    }
    restore()
    window.addEventListener('hashchange', restore)
    return () => {
      clearTimeout(timer.current)
      window.removeEventListener('hashchange', restore)
    }
  }, [network, run])

  const result = search.state === 'done' ? search.result : null
  const direct: Route[] | null = result && result.status !== 'no-route' ? result.direct : null
  const ranked = result?.status === 'ok' ? result.candidates : NO_CANDIDATES
  // 一覧・地図・候補の切り替えで同じ上位候補を使う
  const candidates = useMemo(() => ranked.slice(0, MAX_SHOWN_CANDIDATES), [ranked])
  const origins = useMemo(() => participants.map((p) => p.station), [participants])

  // 地図クリック: 入力段階ではその段階の駅だけを設定し、結果表示では候補の切り替えに使う
  const handlePick = (station: number) => {
    if (step === 'origins') {
      if (active !== null) setOrigin(active, station)
    } else if (step === 'destination') {
      changeDestination(station)
    } else {
      const index = candidates.findIndex((c) => c.station === station)
      if (index >= 0) setSelected(index)
    }
  }

  const activeIndex = participants.findIndex((p) => p.key === active)
  const activeLabel = step === 'destination' ? '目的駅' : step === 'origins' && activeIndex >= 0 ? `出発駅${participantLabel(activeIndex)}` : null
  const stepIndex = STEPS.findIndex((s) => s.step === step)
  const stationName = (station: number) => network.data.stations[station].name

  return (
    <div className="app">
      <aside>
        <h1 className="visually-hidden">集合地点</h1>
        <header>
          <div className="steps" aria-hidden="true">{STEPS.map((s, i) => <span key={s.step} className={i <= stepIndex ? 'on' : undefined} />)}</div>
          {step === 'destination' && <button type="button" className="icon-button" onClick={goToOrigins} aria-label="戻る"><Icon name="back" /></button>}
          <h2 ref={heading} tabIndex={-1}><span className="visually-hidden">ステップ{stepIndex + 1}/{STEPS.length} </span>{STEPS[stepIndex].title}</h2>
          {step === 'result' && <button type="button" className="icon-button end" onClick={goToOrigins} aria-label="条件を変更"><Icon name="edit" /></button>}
        </header>
        {step === 'origins' && (
          <form key={`origins-${inputRevision}`} onSubmit={(e) => { e.preventDefault(); goToDestination() }}>
            {participants.map((p, i) => (
              <StationInput
                key={p.key} network={network} label={`出発駅${participantLabel(i)}`} badge={participantLabel(i)} color={PARTICIPANT_COLORS[i]}
                value={p.station} active={active === p.key} onActivate={() => setActive(p.key)} onChange={(s) => setOrigin(p.key, s)}
                onRemove={participants.length > 2 ? () => removeParticipant(p.key) : undefined}
              />
            ))}
            {participants.length < MAX_PARTICIPANTS && <button type="button" className="secondary" onClick={addParticipant}><Icon name="plus" />参加者を追加</button>}
            <button type="submit" className="primary" disabled={!ready}>{STEPS[1].title}<Icon name="next" /></button>
          </form>
        )}
        {step === 'destination' && (
          <form key={`destination-${inputRevision}`} onSubmit={(e) => { e.preventDefault(); run(participants, destination) }}>
            <StationInput
              network={network} label="目的駅" badge="目" color={DESTINATION_COLOR}
              value={destination} active onActivate={() => {}} onChange={changeDestination}
            />
            <button type="submit" className="primary" disabled={destination === null || search.state === 'searching'}>
              {STEPS[2].title}{search.state === 'searching' ? <span className="spinner" /> : <Icon name="search" />}
            </button>
          </form>
        )}
        {step === 'result' && search.state === 'done' && (
          <>
            <ul className="conditions">
              {search.origins.map((o, i) => (
                <li key={i}><span className="badge" style={{ background: PARTICIPANT_COLORS[i] }}>{participantLabel(i)}</span>{stationName(o)}</li>
              ))}
              <li><Icon name="next" /><span className="badge square" style={{ background: DESTINATION_COLOR }}>目</span>{stationName(search.destination)}</li>
            </ul>
            <ShareControls url={sharedUrl(network.data.stations, search.origins, search.destination)} />
          </>
        )}
        <div aria-live="polite">
          {search.state === 'invalid' && <p className="message error">{search.message}</p>}
          {search.state === 'failed' && <p className="message error">探索できませんでした（{search.message}）</p>}
          {search.state === 'searching' && <p className="visually-hidden">検索中</p>}
          {search.state === 'done' && search.result.status === 'no-route' && (
            <p className="message error">経路なし: {search.result.participants.map(participantLabel).join('、')}</p>
          )}
          {search.state === 'done' && search.result.status === 'no-candidate' && (
            <p className="message">合流候補なし</p>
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
        {activeLabel && (
          <div className="map-status" role="img" aria-label={`地図で選択: ${activeLabel}`}>
            <Icon name="pin" />
            {step === 'destination'
              ? <span className="badge square" style={{ background: DESTINATION_COLOR }}>目</span>
              : <span className="badge" style={{ background: PARTICIPANT_COLORS[activeIndex] }}>{participantLabel(activeIndex)}</span>}
          </div>
        )}
        <MapView
          network={network} origins={origins} destination={destination} candidates={candidates}
          selected={selected === 'direct' ? null : candidates[selected] ?? null} direct={selected === 'direct' ? direct : null} onPick={handlePick}
        />
      </main>
    </div>
  )
}

function ShareControls({ url }: { url: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(url)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }
  return (
    <section className="share">
      <button className="secondary" type="button" onClick={copy}>URLをコピー</button>
      <p className="muted">URLを知っている人は出発駅・目的駅を確認できます。</p>
      <div role="status">
        {status === 'copied' && <p>URLをコピーしました</p>}
        {status === 'manual' && <p>コピーできませんでした。下のURLをコピーしてください。</p>}
      </div>
      {status === 'manual' && <input type="text" aria-label="共有URL" value={url} readOnly onFocus={(e) => e.currentTarget.select()} />}
    </section>
  )
}
