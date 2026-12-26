/** 色はライト・ダークで切り替わるため、style.cssの変数で参照する */
export const PARTICIPANT_COLORS = Array.from({ length: 8 }, (_, i) => `var(--p${i})`)
export const DESTINATION_COLOR = 'var(--fg)'
export const MEETING_COLOR = 'var(--meeting)'

export const participantLabel = (i: number) => String.fromCharCode(65 + i)
export const minutesText = (m: number) => `${Math.round(m)}分`
export const detourText = (m: number) => (Math.round(m) === 0 ? '±0分' : `+${Math.round(m)}分`)
export const signed = (n: number) => (n > 0 ? `+${n}` : n === 0 ? '±0' : `−${-n}`)

/** 表記ゆれ（ヶ・ケ・が、全角半角、末尾の「駅」）を吸収する */
export const normalizeName = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/[ヶケがガ]/g, 'ヶ').replace(/駅$/, '')
