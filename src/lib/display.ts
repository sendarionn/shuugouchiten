export const PARTICIPANT_COLORS = ['#1f6feb', '#c2410c', '#7c3aed', '#0f766e', '#a16207', '#be185d', '#4d7c0f', '#475569']
export const DESTINATION_COLOR = '#111827'
export const MEETING_COLOR = '#d6002a'

export const participantLabel = (i: number) => String.fromCharCode(65 + i)
export const minutesText = (m: number) => `約${Math.round(m)}分`
export const detourText = (m: number) => (Math.round(m) === 0 ? '±0分' : `+約${Math.round(m)}分`)
export const signed = (n: number) => (n > 0 ? `+${n}` : n === 0 ? '±0' : `−${-n}`)
export const kmText = (m: number) => `${(m / 1000).toFixed(1)}km`

/** 表記ゆれ（ヶ・ケ・が、全角半角、末尾の「駅」）を吸収する */
export const normalizeName = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/[ヶケがガ]/g, 'ヶ').replace(/駅$/, '')
