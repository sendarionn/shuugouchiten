// N02（鉄道）とN03（行政区域）から、探索用ネットワーク public/data/network.json を生成する
// 駅間の接続と距離はN02の線形をたどって求める。設定と線形が矛盾する場合はエラーで停止する
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const json = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'))
const rawFile = (dir, pattern) => {
  const name = readdirSync(new URL(`data/raw/${dir}/`, root)).find((n) => pattern.test(n))
  if (!name) throw new Error(`data/raw/${dir} に元データがありません。npm run data:fetch を実行してください`)
  return json(`data/raw/${dir}/${name}`).features
}

const region = json('config/region.json')
const config = json('config/services.json')
const connections = json('config/connections.json')
const sections = rawFile('rail', /RailroadSection\.geojson$/)
const stationFeatures = rawFile('rail', /Station\.geojson$/)
const boundaries = rawFile('boundary', /\.geojson$/)

const errors = []
const fail = (message) => errors.push(message)
const RAD = Math.PI / 180
const meters = (a, b) => {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD)
  const y = (b[1] - a[1]) * RAD
  return Math.hypot(x, y) * 6371008
}
const lengthOf = (coords) => coords.slice(1).reduce((sum, c, i) => sum + meters(coords[i], c), 0)
const mid = (coords) => {
  let rest = lengthOf(coords) / 2
  for (let i = 1; i < coords.length; i++) {
    const d = meters(coords[i - 1], coords[i])
    if (d >= rest && d > 0) {
      const t = rest / d
      return [0, 1].map((k) => coords[i - 1][k] + (coords[i][k] - coords[i - 1][k]) * t)
    }
    rest -= d
  }
  return coords[0]
}
const mean = (points) => [0, 1].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length)
const vertex = (c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`)

const { west, south, east, north } = region.networkBounds
const inBounds = ([x, y]) => x >= west && x <= east && y >= south && y <= north

// ---- 路線ごとの線形グラフと駅 ----
const lines = new Map()
const lineOf = (p) => {
  const id = `${p.N02_004}/${p.N02_003}`
  if (!lines.has(id)) lines.set(id, { id, operator: p.N02_004, line: p.N02_003, railwayClass: p.N02_001, institution: p.N02_002, track: new Map(), stops: new Map() })
  return lines.get(id)
}
for (const f of sections) {
  if (config.excludeInstitutionTypes.includes(f.properties.N02_002)) continue
  const { track } = lineOf(f.properties)
  const coords = f.geometry.coordinates
  const [a, b] = [vertex(coords[0]), vertex(coords.at(-1))]
  const m = lengthOf(coords)
  for (const [from, to, c] of [[a, b, coords], [b, a, [...coords].reverse()]]) {
    if (!track.has(from)) track.set(from, [])
    track.get(from).push({ to, m, coords: c })
  }
}
// 同一路線の行き止まり端点同士がわずかにずれている場合だけ接合する
const SNAP_METERS = 20
const snapped = []
for (const line of lines.values()) {
  if (![...line.track.keys()].some((v) => inBounds(v.split(',').map(Number)))) continue
  const loose = [...line.track].filter(([, edges]) => edges.length === 1).map(([v]) => ({ v, c: v.split(',').map(Number) }))
  loose.forEach((a, i) => loose.slice(i + 1).forEach((b) => {
    const m = meters(a.c, b.c)
    if (m > SNAP_METERS) return
    line.track.get(a.v).push({ to: b.v, m, coords: [a.c, b.c] })
    line.track.get(b.v).push({ to: a.v, m, coords: [b.c, a.c] })
    snapped.push(`${line.id} ${a.v}（${m.toFixed(1)}m）`)
  }))
}

const merge = new Map(connections.mergeStationGroups.map((g) => [g.from, g.into]))
for (const f of stationFeatures) {
  const p = f.properties
  if (config.excludeInstitutionTypes.includes(p.N02_002)) continue
  const { stops } = lineOf(p)
  const group = merge.get(p.N02_005g) ?? p.N02_005g
  const name = p.N02_005.normalize('NFC') // 互換漢字を通常の字体にそろえる
  const id = `${name}#${group}`
  if (!stops.has(id)) stops.set(id, { id, name, group, platforms: [] })
  const coords = f.geometry.coordinates
  stops.get(id).platforms.push({ ends: [vertex(coords[0]), vertex(coords.at(-1))], half: lengthOf(coords) / 2, point: mid(coords) })
}
for (const line of lines.values()) for (const stop of line.stops.values()) stop.point = mean(stop.platforms.map((p) => p.point))

/** 線形上の最短経路。visitが真を返した頂点では先に進まない */
function searchTrack(line, stop, visit) {
  const best = new Map()
  const queue = []
  for (const p of stop.platforms) for (const end of p.ends) {
    if (!line.track.has(end)) continue
    if (p.half < (best.get(end)?.m ?? Infinity)) best.set(end, { m: p.half, start: p.point })
    queue.push([p.half, end])
  }
  const done = new Set()
  while (queue.length) {
    let k = 0
    for (let i = 1; i < queue.length; i++) if (queue[i][0] < queue[k][0]) k = i
    const [m, v] = queue.splice(k, 1)[0]
    if (done.has(v)) continue
    done.add(v)
    const action = visit(v, m)
    if (action === 'stop') break
    if (action === 'block') continue
    for (const e of line.track.get(v)) {
      if (m + e.m < (best.get(e.to)?.m ?? Infinity)) {
        best.set(e.to, { m: m + e.m, prev: v, coords: e.coords })
        queue.push([m + e.m, e.to])
      }
    }
  }
  return best
}

function trackBetween(line, a, b) {
  const goals = new Map()
  for (const p of b.platforms) for (const end of p.ends) if (!(goals.get(end)?.half <= p.half)) goals.set(end, p)
  let found = null
  const best = searchTrack(line, a, (v, m) => {
    if (found && m >= found.m) return 'stop'
    const p = goals.get(v)
    if (p && (!found || m + p.half < found.m)) found = { m: m + p.half, v, p }
  })
  if (!found) return null
  const parts = []
  let v = found.v
  while (best.get(v).prev) { parts.unshift(best.get(v).coords); v = best.get(v).prev }
  return { m: found.m, coords: [best.get(v).start, ...parts.flat(), found.p.point] }
}

/** 分岐のない路線の駅順を線形から求める */
function deriveStopOrder(line) {
  const owners = new Map()
  for (const s of line.stops.values()) for (const p of s.platforms) for (const e of p.ends) {
    if (!owners.has(e)) owners.set(e, new Set())
    owners.get(e).add(s)
  }
  const next = new Map()
  for (const s of line.stops.values()) {
    next.set(s, new Set())
    searchTrack(line, s, (v) => {
      const others = [...(owners.get(v) ?? [])].filter((o) => o !== s)
      others.forEach((o) => next.get(s).add(o))
      return others.length ? 'block' : undefined
    })
  }
  const terminals = [...line.stops.values()].filter((s) => next.get(s).size === 1)
  if (terminals.length !== 2) throw new Error(`${line.id}: 端点が${terminals.length}駅のため駅順を自動決定できません`)
  let longest = []
  const walk = (s, path) => {
    if (s === terminals[1]) { if (path.length > longest.length) longest = [...path]; return }
    for (const n of next.get(s)) if (!path.includes(n)) walk(n, [...path, n])
  }
  walk(terminals[0], [terminals[0]])
  if (longest.length !== line.stops.size) fail(`${line.id}: ${line.stops.size}駅中${longest.length}駅しか1本の経路に並びません`)
  return longest
}

// ---- 運行系統の組み立て ----
const lineLabel = (line) => config.lineLabels[line.id] ?? `${config.operatorLabels[line.operator] ?? line.operator}${line.line.replace(/^\d+号線/, '')}`
const definitions = config.services.map((s) => ({ ...s }))
const covered = new Set([...config.excludeLines, ...config.services.flatMap((s) => s.segments.map((x) => x.line))])
for (const line of lines.values()) {
  if (covered.has(line.id) || ![...line.stops.values()].some((s) => inBounds(s.point))) continue
  definitions.push({ id: line.id, name: lineLabel(line), mode: config.lineModes[line.id], auto: line })
}

const stations = new Map()
const facilities = new Map()
const facilityOf = (line, stop) => {
  const id = `${line.id}#${stop.id}`
  if (!facilities.has(id)) facilities.set(id, { index: facilities.size, stop, line, station: stop.group })
  return facilities.get(id)
}
const geometryIndex = new Map()
const geometries = []
const services = []
const gaps = []

for (const def of definitions) {
  const visits = []
  const segments = def.auto ? [{ line: def.auto.id, order: deriveStopOrder(def.auto) }] : def.segments
  let ok = true
  for (const segment of segments) {
    const line = lines.get(segment.line)
    if (!line) { fail(`${def.name}: 路線 ${segment.line} がN02にありません`); ok = false; break }
    const order = segment.order ?? segment.stops.split(/\s+/).map((token) => {
      const name = token.replace('~', '')
      const hits = [...line.stops.values()].filter((s) => s.name === name)
      if (hits.length !== 1) { fail(`${def.name}: ${segment.line} の「${name}」が${hits.length}件`); ok = false }
      return { stop: hits[0], pass: token.startsWith('~') }
    })
    if (!ok) break
    order.forEach((item, i) => {
      const stop = item.stop ?? item
      const last = visits.at(-1)
      if (i === 0 && last && !segment.gapFromPrevious) {
        if (last.stop.id !== stop.id) { fail(`${def.name}: ${last.stop.name} と ${stop.name} が接続していません`); ok = false }
        last.nextLine = line
        last.nextStop = stop
        return
      }
      visits.push({ stop, line, pass: item.pass ?? false, gap: i === 0 && last ? segment.gapFromPrevious : undefined })
    })
  }
  if (!ok) continue

  // 隣接する停車駅の間を結ぶ。~付きの駅は通過点として距離だけ合算する
  const hops = []
  let pending = null
  for (let i = 1; i < visits.length; i++) {
    const a = visits[i - 1]
    const b = visits[i]
    let piece
    if (b.gap) {
      piece = { m: meters(a.stop.point, b.stop.point), coords: [a.stop.point, b.stop.point] }
      gaps.push({ service: def.name, from: a.stop.name, to: b.stop.name, note: b.gap })
    } else {
      piece = trackBetween(b.line, a.nextStop ?? a.stop, b.stop)
      if (!piece) { fail(`${def.name}: ${a.stop.name}〜${b.stop.name} の線形がつながっていません`); piece = { m: 0, coords: [] } }
      const straight = meters(a.stop.point, b.stop.point)
      if (piece.m > straight * 2 + 500) fail(`${def.name}: ${a.stop.name}〜${b.stop.name} の線形距離${Math.round(piece.m)}mが直線${Math.round(straight)}mに対して過大`)
    }
    pending = pending ? { m: pending.m + piece.m, coords: [...pending.coords, ...piece.coords] } : piece
    if (!b.pass) { hops.push(pending); pending = null }
  }
  const stops = visits.filter((v) => !v.pass)
  const count = stops.length - (def.loop ? 1 : 0)
  if (def.expectedStops && def.expectedStops !== count) fail(`${def.name}: 停車駅数 ${count}（想定 ${def.expectedStops}）`)

  // 対象範囲に連続して入る最長区間だけを残す
  let [start, end] = [0, stops.length]
  if (!def.loop) {
    let run = null
    let bestRun = [0, 0]
    stops.forEach((s, i) => {
      if (inBounds(s.stop.point)) { run ??= i; if (i + 1 - run > bestRun[1] - bestRun[0]) bestRun = [run, i + 1] } else run = null
    })
    ;[start, end] = bestRun
    if (end - start < 2) { console.log(`範囲内2駅未満のため除外: ${def.name}`); continue }
  }
  const kept = stops.slice(start, end)
  const keptHops = hops.slice(start, end - 1)
  const facilityIndexes = kept.map((v) => facilityOf(v.line, v.stop).index)
  if (def.loop) facilityIndexes[facilityIndexes.length - 1] = facilityIndexes[0]
  services.push({
    id: def.id, name: def.name, mode: def.mode ?? config.modeByRailwayClass[lines.get(segments[0].line).railwayClass],
    loop: def.loop ?? false, stops: facilityIndexes, names: kept.map((v) => v.stop.name),
    hops: keptHops.map((h) => {
      const line = simplify(h.coords, 8).map((c) => [+c[1].toFixed(5), +c[0].toFixed(5)])
      const key = pairKey(JSON.stringify(line), JSON.stringify([...line].reverse()))
      if (!geometryIndex.has(key)) { geometryIndex.set(key, geometries.length); geometries.push(line) }
      return [Math.round(h.m), geometryIndex.get(key)]
    }),
  })
}

function simplify(coords, tolerance) {
  if (coords.length < 3) return coords
  const [a, b] = [coords[0], coords.at(-1)]
  const kx = Math.cos(a[1] * RAD) * 111195
  const xy = (c) => [(c[0] - a[0]) * kx, (c[1] - a[1]) * 111195]
  const [bx, by] = xy(b)
  const len = Math.hypot(bx, by)
  let worst = 0
  let at = 0
  for (let i = 1; i < coords.length - 1; i++) {
    const [x, y] = xy(coords[i])
    const t = len ? Math.max(0, Math.min(1, (x * bx + y * by) / (len * len))) : 0
    const d = Math.hypot(x - t * bx, y - t * by)
    if (d > worst) { worst = d; at = i }
  }
  if (worst <= tolerance) return [a, b]
  return [...simplify(coords.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(coords.slice(at), tolerance)]
}

// ---- 23区判定 ----
const [codeFrom, codeTo] = region.scope.municipalityCodeRange
const polygons = boundaries.filter((f) => f.properties.N03_007 >= codeFrom && f.properties.N03_007 <= codeTo).flatMap((f) => {
  const g = f.geometry
  return (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => ({ rings, ward: f.properties.N03_004 }))
})
for (const p of polygons) {
  const xs = p.rings[0].map((c) => c[0])
  const ys = p.rings[0].map((c) => c[1])
  p.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
const inRing = ([x, y], ring) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const wardAt = (point) => polygons.find(({ rings, box }) => point[0] >= box[0] && point[0] <= box[2] && point[1] >= box[1] && point[1] <= box[3]
  && inRing(point, rings[0]) && !rings.slice(1).some((r) => inRing(point, r)))?.ward ?? null

const facilityList = [...facilities.values()]
for (const f of facilityList) {
  if (!stations.has(f.station)) stations.set(f.station, { id: f.station, facilities: [] })
  stations.get(f.station).facilities.push(f)
}
const stationList = [...stations.values()].map((s, index) => {
  s.index = index
  const point = mean(s.facilities.map((f) => f.stop.point))
  const names = [...new Set(s.facilities.map((f) => f.stop.name))]
  if (names.length !== 1) fail(`駅グループ ${s.id} に複数の駅名: ${names}`)
  const ward = wardAt(point) ?? s.facilities.map((f) => wardAt(f.stop.point)).find(Boolean) ?? null
  return { id: s.id, name: names[0], lat: +point[1].toFixed(5), lon: +point[0].toFixed(5), ward, inScope: ward !== null }
})

// ---- 徒歩乗換（同一駅グループ内、および設定した異名駅） ----
const links = []
const linkFacilities = (a, b) => links.push([a.index, b.index, Math.round(meters(a.stop.point, b.stop.point))])
for (const s of stations.values()) s.facilities.forEach((a, i) => s.facilities.slice(i + 1).forEach((b) => linkFacilities(a, b)))
for (const [nameA, nameB] of connections.walkTransfers) {
  const pick = (name) => facilityList.filter((f) => f.stop.name === name)
  const [as, bs] = [pick(nameA), pick(nameB)]
  if (!as.length || !bs.length) { fail(`徒歩乗換 ${nameA}〜${nameB}: ${as.length ? nameB : nameA} が見つかりません`); continue }
  let count = 0
  for (const a of as) for (const b of bs) if (meters(a.stop.point, b.stop.point) <= connections.maxWalkMeters) { linkFacilities(a, b); count++ }
  if (!count) fail(`徒歩乗換 ${nameA}〜${nameB}: ${connections.maxWalkMeters}m以内の組がありません（最短 ${Math.round(Math.min(...as.flatMap((a) => bs.map((b) => meters(a.stop.point, b.stop.point)))))}m）`)
}

// ---- 直通運転 ----
const throughs = connections.throughServices.map((t) => {
  const side = (id, sideName) => {
    const index = services.findIndex((s) => s.id === id)
    if (index < 0) { fail(`直通 ${t.at}: 系統 ${id} がありません`); return null }
    const { names } = services[index]
    const i = names.indexOf(t.at)
    if (i < 0) { fail(`直通 ${t.at}: ${id} に停車しません`); return null }
    const options = [[i - 1, -1], [i + 1, 1]].filter(([n]) => n >= 0 && n < names.length)
    const picked = sideName ? options.filter(([n]) => names[n] === sideName) : options
    if (picked.length !== 1) { fail(`直通 ${t.at}: ${id} の方向 ${sideName ?? '（未指定）'} を特定できません`); return null }
    return [index, i, picked[0][1]]
  }
  const [a, b] = [side(t.a, t.aSide), side(t.b, t.bSide)]
  if (a && b) {
    const [fa, fb] = [a, b].map(([s, i]) => facilityList[services[s].stops[i]])
    if (fa.station !== fb.station) fail(`直通 ${t.at}: ${t.a} と ${t.b} が別の駅グループです`)
  }
  return [a, b]
})

if (errors.length) {
  console.error(`設定とN02の不整合 ${errors.length}件\n- ${errors.join('\n- ')}`)
  process.exit(1)
}

const output = {
  meta: {
    region: region.name,
    sources: Object.values(region.sources).map(({ title, asOf, page, license }) => ({ title, asOf, page, license })),
    gaps,
  },
  stations: stationList,
  facilities: facilityList.map((f) => ({ station: stations.get(f.station).index })),
  services: services.map(({ names, ...s }) => s),
  links, throughs, geometries,
}
mkdirSync(new URL('public/data/', root), { recursive: true })
const text = JSON.stringify(output)
writeFileSync(new URL('public/data/network.json', root), text)
console.log(`駅 ${stationList.length}（${region.name}内 ${stationList.filter((s) => s.inScope).length}） / 系統 ${services.length} / 駅間 ${services.reduce((n, s) => n + s.hops.length, 0)} / 徒歩乗換 ${links.length} / 直通 ${throughs.length} / ${(text.length / 1024).toFixed(0)}KB`)
if (process.argv.includes('--list')) for (const s of services) console.log(`${s.name} [${s.mode}] ${(s.hops.reduce((n, h) => n + h[0], 0) / 1000).toFixed(1)}km: ${s.names.join(' ')}`)
for (const s of snapped) console.log(`端点を接合: ${s}`)
for (const g of gaps) console.log(`N02に線形なし: ${g.service} ${g.from}〜${g.to}（${g.note}）`)
