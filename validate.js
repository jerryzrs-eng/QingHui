import { catalog, lineType } from './shapes.js'
import { isCurve } from './curves.js'
import { readPlot } from './plot.js'

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
function check(ok, message = '项目数据不完整或格式有误') {
  if (!ok) throw new Error(message)
}
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
function list(value, limit, min = 0) {
  check(Array.isArray(value) && value.length >= min && value.length <= limit)
  return value
}
function number(value, min = -1e7, max = 1e7) {
  check(Number.isFinite(value) && value >= min && value <= max, '项目中有超出范围的数值')
  return value
}
function string(value, limit = 1024) {
  check(typeof value === 'string' && value.length <= limit)
  return value
}
function id(value) {
  check(uuid.test(string(value, 36)), '项目标识无效')
  return value
}
function bool(value) {
  check(typeof value === 'boolean')
  return value
}
function choice(value, options) {
  check(options.includes(value))
  return value
}
function color(value) {
  check(/^#(?:[a-f\d]{6}|[a-f\d]{3}|[a-f\d]{8})$/i.test(string(value, 9)), '无效的颜色')
  return value
}
const paint = (value) => (value === 'none' ? value : color(value))

function assetKey(key) {
  return key === 'poster' ? key : id(key)
}

// Check both the declared type and binary signature. Full decoding runs in
// the browser before the imported workspace replaces the current one.
function raster(url) {
  const message = '项目包含无效图片，仅支持 PNG、JPEG、WebP 和 BMP'
  check(typeof url === 'string', message)
  const match = /^data:image\/(png|jpeg|webp|bmp);base64,/.exec(url)
  check(match, message)
  const data = url.slice(match[0].length)
  check(data.length >= 24 && data.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(data), message)
  const header = atob(data.slice(0, 24))
  const known = {
    png: header.startsWith('\x89PNG\r\n\x1a\n') && header.slice(12, 16) === 'IHDR',
    jpeg: header.startsWith('\xff\xd8\xff'),
    webp: header.startsWith('RIFF') && header.slice(8, 15) === 'WEBPVP8',
    bmp: header.startsWith('BM') && header.slice(6, 10) === '\0\0\0\0',
  }
  check(known[match[1]], message)
  return url
}

function readObject(o, assets) {
  check(record(o))
  const obj = {
    id: id(o.id),
    type: string(o.type, 32),
    x: number(o.x),
    y: number(o.y),
    w: number(o.w, 0.01),
    h: number(o.h, 0.01),
    angle: number(o.angle),
    opacity: number(o.opacity, 0, 100),
    fill: paint(o.fill),
    stroke: paint(o.stroke),
    sw: number(o.sw, 0, 2000),
    dash: choice(o.dash, ['solid', 'dash', 'dot']),
    groups: list(o.groups, 256).map(id),
  }
  check(new Set(obj.groups).size === obj.groups.length, '编组标识重复')
  if (o.name !== undefined) obj.name = string(o.name)
  for (const key of ['hidden', 'locked', 'flipX', 'flipY']) {
    if (o[key] !== undefined) obj[key] = bool(o[key])
  }
  if (o.type === 'text') {
    Object.assign(obj, {
      text: string(o.text, 1_000_000),
      font: string(o.font, 256),
      size: number(o.size, 1, 2000),
      leading: number(o.leading, 0.5, 5),
      spacing: number(o.spacing, 0, 200),
      align: choice(o.align, ['left', 'center', 'right']),
      bold: bool(o.bold),
      italic: bool(o.italic),
    })
    if (o.underline !== undefined) obj.underline = bool(o.underline)
    if (o.weight !== undefined) obj.weight = number(o.weight, 1, 1000)
  } else if (o.type === 'image') {
    obj.src = assetKey(o.src)
    check(Object.hasOwn(assets, obj.src), '项目缺少引用的图片')
  } else if (o.type === 'pen') {
    obj.points = list(o.points, 1_000_000, 1).map((point) => {
      const [x, y] = list(point, 2, 2)
      return [number(x, 0, 1), number(y, 0, 1)]
    })
  } else if (isCurve(o.type)) {
    check(obj.fill === 'none' && obj.stroke !== 'none' && obj.sw > 0, '无效的函数线条设置')
    obj.plot = readPlot(catalog.get(o.type), o.plot)
  } else {
    check(catalog.has(o.type), '项目包含不支持的形状')
    for (const { key, min, max } of catalog.get(o.type).params) {
      if (o[key] !== undefined) obj[key] = number(o[key], min, max)
    }
  }
  // Masks use local coordinates in the object's frame at the time of erasure.
  if (o.cuts !== undefined) {
    check(!['text', 'image'].includes(o.type), '此对象不支持局部擦除')
    let remaining = 1_000_000
    obj.cuts = list(o.cuts, 50000).map((cut) => {
      check(record(cut))
      const points = list(cut.points, remaining, 1)
      remaining -= points.length
      return {
        w: number(cut.w, 0.01),
        h: number(cut.h, 0.01),
        r: number(cut.r, 0.001, 1e6),
        points: points.map((pair) => list(pair, 2, 2).map((v) => number(v, -1e8, 1e8))),
      }
    })
  }
  for (const key of ['startLink', 'endLink']) {
    const link = o[key]
    if (link === undefined) continue
    check(lineType(o.type) && record(link), '连接符格式有误')
    obj[key] = { id: id(link.id), site: choice(link.site, ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) }
  }
  return obj
}

function readBoard(b, assets) {
  check(record(b))
  const objects = list(b.objects, 50_000).map((o) => readObject(o, assets))
  const byId = new Map(objects.map((o) => [o.id, o]))
  check(byId.size === objects.length, '对象标识重复')
  check(
    objects.every((o) => o.groups.every((g) => !byId.has(g))),
    '编组与对象标识冲突',
  )
  for (const o of objects) {
    for (const link of [o.startLink, o.endLink]) {
      if (!link) continue
      const target = byId.get(link.id)
      check(target && target.type !== 'pen' && !lineType(target.type), '连接符目标无效')
    }
  }
  return {
    id: id(b.id),
    name: string(b.name),
    ...(b.infinite === undefined ? {} : { infinite: bool(b.infinite) }),
    w: number(b.w, 64, 20000),
    h: number(b.h, 64, 20000),
    bg: color(b.bg),
    zoom: number(b.zoom, 0, 10),
    ox: b.infinite ? number(b.ox, -1e8, 1e8) : number(b.ox),
    oy: b.infinite ? number(b.oy, -1e8, 1e8) : number(b.oy),
    objects,
  }
}

// Rebuild the known fields only. Never merge untrusted JSON into app state.
export function validate(doc) {
  check(record(doc) && doc.version === 1, '文件无效或项目版本不受支持')
  check(record(doc.assets))
  const assets = {}
  for (const [key, url] of Object.entries(doc.assets)) assets[assetKey(key)] = raster(url)
  const boards = list(doc.boards, 4096, 1).map((b) => readBoard(b, assets))
  const ids = new Set(boards.map((b) => b.id))
  check(ids.size === boards.length && ids.has(doc.active), '画布标识重复或当前画布不存在')
  return {
    version: 1,
    name: string(doc.name),
    active: doc.active,
    boards,
    assets,
    snap: bool(doc.snap),
    grid: bool(doc.grid),
    boardDots: doc.boardDots === undefined ? undefined : bool(doc.boardDots),
    guides: bool(doc.guides),
  }
}
