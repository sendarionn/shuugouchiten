import { useId, useMemo, useState } from 'react'
import { normalizeName } from '../lib/display'
import type { Network } from '../lib/graph'

interface Props {
  network: Network
  label: string
  badge: string
  color: string
  value: number | null
  active: boolean
  onActivate: () => void
  onChange: (station: number | null) => void
  onRemove?: () => void
}

const MAX_OPTIONS = 30

export function StationInput({ network, label, badge, color, value, active, onActivate, onChange, onRemove }: Props) {
  const id = useId()
  const { stations } = network.data
  /** 入力途中の文字列。nullなら選択済みの駅名を表示する */
  const [draft, setDraft] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)

  const options = useMemo(() => {
    const query = normalizeName(draft ?? '')
    if (!query) return []
    const score = (name: string) => (name === query ? 0 : name.startsWith(query) ? 1 : 2)
    return stations
      .map((s, index) => ({ index, name: normalizeName(s.name), inScope: s.inScope }))
      .filter((s) => s.inScope && s.name.includes(query))
      .sort((a, b) => score(a.name) - score(b.name) || a.name.length - b.name.length || a.index - b.index)
      .slice(0, MAX_OPTIONS)
      .map((s) => s.index)
  }, [draft, stations])

  const select = (station: number) => {
    setDraft(null)
    setOpen(false)
    onChange(station)
  }
  const text = value !== null ? stations[value].name : (draft ?? '')
  const showList = open && value === null && normalizeName(draft ?? '') !== ''

  return (
    <div className={`field${active ? ' active' : ''}`}>
      <span className="badge" style={{ background: color }}>{badge}</span>
      <div className="field-body">
        <label htmlFor={id}>{label}</label>
        <input
          id={id} type="text" role="combobox" autoComplete="off" placeholder="駅名"
          aria-expanded={showList} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={showList && options.length ? `${id}-${cursor}` : undefined}
          value={text}
          onFocus={(e) => { onActivate(); setOpen(true); e.target.select() }}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setDraft(e.target.value)
            setCursor(0)
            setOpen(true)
            if (value !== null) onChange(null)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !showList) return
            if (e.key === 'Escape') setOpen(false)
            if (!options.length) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setCursor((cursor + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              select(options[cursor])
            }
          }}
        />
        {value !== null && <div className="field-note">{network.stationServices[value].join('・')}</div>}
        {showList && (
          <ul className="options" id={`${id}-list`} role="listbox" onMouseDown={(e) => e.preventDefault()}>
            {options.length === 0 && <li className="empty">該当する駅がありません</li>}
            {options.map((station, i) => (
              <li
                key={station} id={`${id}-${i}`} role="option" aria-selected={i === cursor}
                ref={i === cursor ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                onClick={() => select(station)}
              >
                <strong>{stations[station].name}</strong>
                <span>{stations[station].ward} / {network.stationServices[station].join('・')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {onRemove && <button type="button" className="remove" onClick={onRemove} aria-label={`${label}を削除`}>×</button>}
    </div>
  )
}
