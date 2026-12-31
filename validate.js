import { readTrace, hasCircleCenter } from './lineGeometry.js'
import { readImageEdits } from './imageEdits.js'
import { catalog, lineType } from './shapes.js'
import { readMath } from './mathFigure.js'
import { isCurve, isPlot } from './curves.js'
import { fitAfterEdit } from './quickRange.js'
import { graphRange, readPlot } from './plot.js'
import { check, list, number, readCuts, record } from './validateValues.js'
import { maxBookmarks, maxBookmarkName } from './viewTrail.js'
import { initPhysics } from './physics.js'
import { axisOf, constructionOrder, isVector, syncGeometry } from './construction.js'

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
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
    dash: choice(o.dash, ['solid', 'dash', 'dot', 'dashdot']),
    groups: list(o.groups, 256).map(id),
  }
  check(new Set(obj.groups).size === obj.groups.length, '编组标识重复')
  if (o.name !== undefined) obj.name = string(o.name)
  for (const key of ['hidden', 'locked', 'flipX', 'flipY', 'autoInk']) {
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
    readImageEdits(o, obj)
  } else if (o.type === 'pen') {
    obj.points = list(o.points, 1_000_000, 1).map((point) => {
      const [x, y] = list(point, 2, 2)
      return [number(x, 0, 1), number(y, 0, 1)]
    })
  } else if (catalog.get(o.type)?.category === '数学') {
    check(obj.fill === 'none' && obj.stroke !== 'none' && obj.sw > 0 && o.cuts === undefined, '无效的作图样式')
    obj.math = readMath(o.type,o.math)
  } else if (isPlot(o.type)) {
    check(obj.fill === 'none' && obj.stroke !== 'none' && obj.sw > 0, '无效的函数线条设置')
    if (o.quickCurve === true && ['fnQuadratic', 'fnSin', 'fnReciprocal', 'fnHyperbola'].includes(o.type))
      obj.quickCurve = true
    obj.plot = readPlot(catalog.get(o.type), o.plot)
  } else {
    check(catalog.has(o.type) && o.type !== 'fnPolyline' && o.type !== 'fnPiecewise', '项目包含不支持的形状')
    if (o.type === 'wire') {
      check(record(o.wire) && obj.sw>0 && obj.stroke!=='none', '导线格式无效')
      const v=o.wire
      obj.wire={axis:choice(v.axis,['x','y'])}
      if (v.bend!==undefined) obj.wire.bend=number(v.bend,0,1)
      if (v.shift!==undefined) obj.wire.shift=number(v.shift,-1e7,1e7)
      if (v.direction!==undefined) obj.wire.direction=choice(v.direction,[-1,0,1])
      if (v.highlight!==undefined) obj.wire.highlight=bool(v.highlight)
    }
    if (o.type==='ellipse' && o.junction===true) obj.junction=true
    if (o.type === 'polyPath') {
      obj.vertices = list(o.vertices, 2048, 2).map((point) => {
        const [x, y] = list(point, 2, 2)
        return [number(x, 0, 1), number(y, 0, 1)]
      })
    }
    if (o.trace !== undefined) {
      check(record(o.trace) && o.force === undefined)
      check(o.type === 'arrow' ? ['arcArrow', 'dimension'].includes(o.trace.kind)
        : o.type === 'line' && ['arc', 'semi', 'free'].includes(o.trace.kind))
      obj.trace = readTrace(o.trace)
    }
    if (o.showCenter !== undefined && hasCircleCenter(obj)) obj.showCenter = bool(o.showCenter)
    if (o.midArrow !== undefined) {
      check(o.type === 'arrow' && !o.trace && o.force === undefined && (o.heads ?? 1) === 1, '光路箭头格式有误')
      if (bool(o.midArrow)) obj.midArrow = true
    }
    if (o.type === 'arrow' && o.force !== undefined) {
      obj.force = string(o.force, 12)
      if (o.components !== undefined) obj.components = bool(o.components)
      check(o.heads === undefined || o.heads === 1, '力矢量只能有一个箭头')
    }
    for (const { key, min, max } of catalog.get(o.type).params) {
      if (o[key] !== undefined) obj[key] = number(o[key], min, max)
    }
    if (obj.polarity !== undefined) check(Number.isInteger(obj.polarity), '电表极性无效')
    const spec = catalog.get(o.type)
    if (spec.category === '物理') {
      check(o.physics === undefined || record(o.physics), '模型参数无效')
      initPhysics(obj, spec, o)
    }
  }
  if (o.vector !== undefined) {
    check(isVector(obj) && obj.force === undefined && record(o.vector), '矢量标注格式有误')
    const name = string(o.vector.name, 12)
    check(!/[\u0000-\u001f]/u.test(name), '矢量名称包含无效字符')
    obj.vector = { name, over:bool(o.vector.over) }
  }
  if (o.construction !== undefined) {
    check(obj.type === 'line' && !obj.trace && record(o.construction) &&
      o.startLink === undefined && o.endLink === undefined, '平行线或垂线格式有误')
    obj.construction = {
      kind:choice(o.construction.kind, ['parallel', 'perpendicular']),
      ref:id(o.construction.ref),
    }
  }
  if (o.analysis !== undefined) {
    const a = o.analysis
    check((isVector(obj) || (obj.type === 'line' && !obj.trace)) && record(a), '几何分析格式有误')
    const analysis = { ref:a.ref === null ? null : id(a.ref) }
    for (const key of ['dx','dy','ox','oy']) analysis[key] = number(a[key],-1e8,1e8)
    for (const key of ['directed','angle','projection','resolve','sum','guides','labels']) analysis[key] = bool(a[key])
    check(Math.hypot(analysis.dx,analysis.dy) > 1e-8, '参照方向无效')
    check(!a.sum || (isVector(obj) && a.directed), '合成需要两条单向矢量')
    obj.analysis = analysis
  }
  if (o.cover !== undefined || o.revealed !== undefined) {
    check(o.type === 'rect' && o.cover === true, '遮挡板格式有误')
    obj.cover = true
    obj.revealed = o.revealed === undefined ? false : bool(o.revealed)
    // Ignore a translucent face or clear color from an edited project.
    // Thumbnails also use opacity to skip empty objects.
    obj.opacity = 100
    if (!/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(obj.fill)) obj.fill = '#253f58'
    if (!/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(obj.stroke)) obj.stroke = '#82c4ff'
    obj.sw = 2
    obj.dash = 'solid'
    delete obj.autoInk
  }
  if (o.cuts !== undefined && !obj.cover) {
    check(!['text', 'image'].includes(o.type), '此对象不支持局部擦除')
    obj.cuts = readCuts(o.cuts, isCurve(o.type) ? graphRange : undefined)
  }
  for (const key of ['startLink', 'endLink']) {
    const link = o[key]
    if (link === undefined) continue
    check((lineType(o.type) || o.type === 'phySpring') && record(link), '连接符格式有误')
    obj[key] = { id: id(link.id), site: choice(link.site, ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw', 'center']) }
  }
  if (isCurve(obj.type)) {
    if (!obj.quickCurve && o.fixedY!==undefined && bool(o.fixedY)) obj.fixedY = true
    if (!obj.plot.axes && !obj.fixedY) {
      const p = obj.plot, [, , lo, hi] = catalog.get(obj.type).range
      if (o.quickRange!==undefined) {
        const base = graphRange(o.quickRange)
        if (obj.quickCurve || (base.xMin===p.xMin && base.xMax===p.xMax && base.yMin>=p.yMin && base.yMax<=p.yMax))
          obj.quickRange = base
      }
      // Old gallery waves with a default vertical window could lose both
      // peaks. Preserve non-default windows chosen by the teacher.
      if (!obj.quickRange && (obj.type==='fnSin' || obj.type==='fnCos') &&
          (obj.quickCurve || p.yMin===lo && p.yMax===hi) &&
          (p.k-Math.abs(p.a)<p.yMin || p.k+Math.abs(p.a)>p.yMax)) {
        try { return fitAfterEdit(obj,p,{a:p.a}) } catch { return obj }
      }
    }
  }
  return obj
}

function readContent(b, assets, infinite) {
  check(record(b))
  const objects = list(b.objects, 50_000).map((o) => readObject(o, assets))
  const byId = new Map(objects.map((o) => [o.id, o]))
  check(byId.size === objects.length, '对象标识重复')
  check(
    objects.every((o) => o.groups.every((g) => !byId.has(g))),
    '编组与对象标识冲突',
  )
  for (const o of objects) {
    for (const link of [o.construction, o.analysis]) {
      if (!link?.ref) continue
      const target = byId.get(link.ref)
      check(target !== o && axisOf(target), '几何参照对象无效')
      if (link === o.analysis) check(link.directed === isVector(target), '参照矢量类型不匹配')
    }
    for (const link of [o.startLink, o.endLink]) {
      if (!link) continue
      const target = byId.get(link.id)
      check(target && target.type !== 'pen' && !lineType(target.type) && !(o.type === 'phySpring' && target.type === 'phySpring'), '连接符目标无效')
    }
  }
  if (objects.some(o => o.construction || o.analysis)) {
    check(constructionOrder(byId), '平行线与垂线不能循环引用')
    syncGeometry(objects)
  }
  return {
    w: number(b.w, 64, 20000),
    h: number(b.h, 64, 20000),
    bg: color(b.bg),
    zoom: number(b.zoom, 0, 10),
    ox: infinite ? number(b.ox, -1e8, 1e8) : number(b.ox),
    oy: infinite ? number(b.oy, -1e8, 1e8) : number(b.oy),
    ...(!infinite && b.boardView !== undefined ? { boardView: readView(b.boardView) } : {}),
    objects,
  }
}

function readView(v) {
  check(record(v))
  return { zoom: number(v.zoom, 0, 10), ox: number(v.ox), oy: number(v.oy) }
}

function readBoard(b, assets) {
  check(record(b))
  const page = {
    id: id(b.id),
    name: string(b.name),
    ...(b.infinite === undefined ? {} : { infinite: bool(b.infinite) }),
    ...readContent(b, assets, b.infinite),
  }
  if (b.lesson !== undefined) {
    check(record(b.lesson) && b.lesson.lesson === undefined, '课前状态格式有误')
    page.lesson = readContent(b.lesson, assets, b.infinite)
  }
  if (b.bookmarks !== undefined) {
    page.bookmarks = list(b.bookmarks, maxBookmarks).map((mark) => {
      check(record(mark))
      const name = string(mark.name, maxBookmarkName).trim()
      check(name && !/[\u0000-\u001f]/u.test(name), '视野书签名称无效')
      return { name, x: number(mark.x, -1e8, 1e8), y: number(mark.y, -1e8, 1e8),
        zoom: number(mark.zoom, 0.00001, 10) }
    })
  }
  return page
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
