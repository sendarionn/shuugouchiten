// 国土数値情報のZIPを data/raw/ に取得し、必要なGeoJSONだけを展開する（登録・APIキー不要、macOS標準のunzipを使用）
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'

const raw = new URL('../data/raw/', import.meta.url).pathname
const region = JSON.parse(readFileSync(new URL('../config/region.json', import.meta.url), 'utf8'))
const force = process.argv.includes('--force')

for (const [key, source] of Object.entries(region.sources)) {
  const dir = `${raw}${key}/`
  mkdirSync(dir, { recursive: true })
  const zip = dir + basename(source.url)
  if (force || !existsSync(zip)) {
    console.log(`取得: ${source.url}`)
    const response = await fetch(source.url)
    if (!response.ok) throw new Error(`取得失敗 HTTP ${response.status}: ${source.url}`)
    writeFileSync(zip, Buffer.from(await response.arrayBuffer()))
  } else {
    console.log(`取得済み: ${zip}`)
  }
  execFileSync('unzip', ['-q', '-o', '-j', zip, '*.geojson', '-d', dir])
}
console.log('完了')
