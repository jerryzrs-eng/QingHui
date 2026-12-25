import poster from './poster.webp'
import { catalog, drawShape, hitShape, lineType } from './shapes.js'
import { isPlot } from './curves.js'
import { defaultPlot } from './plot.js'
export { lineType }
export const uid = () => crypto.randomUUID()
export const clamp = (n, min, max) => Math.max(min, Math.min(n, max))
export const round = (n) => Math.round(n * 100) / 100
export const meta = (t) => catalog.get(t)
export function make(type, x, y, w, h, props = {}) {
  const base = {
    id: uid(),
    type,
    x,
    y,
    w,
    h,
    angle: 0,
    opacity: 100,
    fill: '#6596ff',
    stroke: '#255edc',
    sw: 2,
    dash: 'solid',
    groups: [],
  }
  if (type === 'text')
    Object.assign(base, {
      text: '',
      fill: '#1c293b',
      size: 40,
      font: '微软雅黑',
      spacing: 0,
      bold: false,
      italic: false,
      align: 'left',
      leading: 1.35,
      sw: 0,
    })
  if (type === 'image') Object.assign(base, { sw: 0, fill: 'none' })
  if (lineType(type) || type === 'pen') Object.assign(base, { stroke: '#fc523d', sw: 5, fill: 'none' })
  if (isPlot(type)) Object.assign(base, { fill: 'none', sw: 3, plot: defaultPlot(meta(type)) })
  return Object.assign(base, props)
}
export function blank(name = '画布 1', w = 1600, h = 1000) {
  return { id: uid(), name, w, h, bg: '#ffffff', objects: [], zoom: 0, ox: 0, oy: 0 }
}
export function initial() {
  const b = blank('山野漫游')
  const navy = '#0b2851',
    orange = '#f45115'
  const title = (text, x, y, w, size, spacing, bold = true, props = {}) =>
    make('text', x, y, w, Math.ceil(size * 1.3), {
      text,
      size,
      fill: navy,
      bold,
      spacing,
      leading: 1.3,
      ...props,
    })
  const g = uid()
  b.objects = [
    make('image', 0, 0, 1600, 1000, { src: 'poster', name: '山野插画', locked: true }),
    make('triangle', 100, 105, 54, 42, { fill: orange, sw: 0, groups: [g] }),
    make('triangle', 129, 113, 45, 34, { fill: orange, sw: 0, groups: [g] }),
    title('OUTDOOR  CLUB', 193, 106, 375, 30, 4, true, { font: 'Arial', groups: [g] }),
    title('山野漫游', 90, 173, 808, 180, 7, true, { weight: 900 }),
    title('INTO THE WILD', 104, 420, 590, 46, 11, true, { font: 'Arial' }),
    make('rect', 644, 445, 135, 6, { fill: orange, sw: 0 }),
    title('周末徒步计划    /    VOL. 01', 105, 541, 553, 31, 3, false),
  ]
  return {
    version: 1,
    name: '山野漫游',
    active: b.id,
    boards: [b, blank('画布 2')],
    assets: { poster },
    snap: true,
    grid: false,
    guides: true,
  }
}
export const images = new Map()
export async function readBitmap(url) {
  const img = new Image()
  img.src = url
  await img.decode()
  if (img.naturalWidth * img.naturalHeight > 64000000) throw Error('图片太大，请缩小后重试')
  return img
}
export async function decode(src, url) {
  if (!images.has(src)) images.set(src, await readBitmap(url))
  return images.get(src)
}
export function font(o) {
  const face =
    o.font === '微软雅黑'
      ? '"Microsoft YaHei","Noto Sans CJK SC"'
      : o.font === '宋体'
        ? '"SimSun","Noto Serif CJK SC",serif'
        : JSON.stringify(o.font)
  return (
    (o.italic ? 'italic ' : '') +
    (o.bold ? o.weight || 700 : 400) +
    ' ' +
    o.size +
    'px ' +
    face +
    ', "Microsoft YaHei",sans-serif'
  )
}
const measure = document.createElement('canvas').getContext('2d')
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const textLayouts = new WeakMap()
function lines(o) {
  const face = font(o)
  const cached = textLayouts.get(o)
  if (
    cached &&
    cached.face === face &&
    cached.text === o.text &&
    cached.w === o.w &&
    cached.spacing === o.spacing
  )
    return cached.rows
  measure.font = face
  measure.fontKerning = 'none'
  measure.letterSpacing = o.spacing + 'px'
  const rows = []
  const widths = new Map()
  for (const s of o.text.split('\n')) {
    let row = '',
      width = 0
    for (const { segment: ch } of graphemes.segment(s)) {
      if (!widths.has(ch)) widths.set(ch, measure.measureText(ch).width)
      const cw = widths.get(ch)
      if (row && width + cw > o.w) {
        rows.push(row)
        row = ''
        width = 0
      }
      row += ch
      width += cw
    }
    rows.push(row)
  }
  textLayouts.set(o, { face, text: o.text, w: o.w, spacing: o.spacing, rows })
  return rows
}
function penPath(o) {
  const p = new Path2D()
  o.points.forEach(([x, y]) => p.lineTo(x * o.w, y * o.h))
  return p
}
// A brush segment is a capsule, including the round ends of a single tap.
export function capsule(ax, ay, bx, by, radius) {
  const path = new Path2D()
  const a = Math.atan2(by - ay, bx - ax) - Math.PI / 2
  path.arc(bx, by, radius, a, a + Math.PI)
  path.arc(ax, ay, radius, a + Math.PI, a + 2 * Math.PI)
  path.closePath()
  return path
}

// A shared graph can have a much wider curve than its axes. Include its
// round caps at the ends of the frame in eraser clips and export bounds.
export function inkPadding(o, pad = o.sw + (o.arrowSize ?? 16)) {
  if (o.plot?.curves) for (const curve of o.plot.curves) pad = Math.max(pad, curve.sw / 2)
  return pad
}

// Clip the current object, never the board beneath it. Intersecting separate
// inverse clips keeps crossing eraser strokes from filling each other back in.
const cutCache = new WeakMap()
function cutClips(o, cut) {
  const sx = o.flipX ? -o.w : o.w, sy = !!o.flipX !== !!o.flipY ? -o.h : o.h
  const pad = 2 + inkPadding(o)
  const cached = cutCache.get(cut)
  if (cached && cached.sx === sx && cached.sy === sy && cached.pad === pad) return cached.clips
  const clips = []
  const { w, h, r, points } = cut
  const matrix = new DOMMatrix([sx / w, 0, 0, sy / h, sx < 0 ? o.w : 0, sy < 0 ? o.h : 0])
  // Disjoint capsules may share a clip. Keep the search bounded even for
  // repeated scribbles over the same area.
  const lanes = []
  for (let i = points.length === 1 ? 0 : 1; i < points.length; i++) {
    const [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[i]
    const left = Math.min(ax, bx) - r, right = Math.max(ax, bx) + r
    const top = Math.min(ay, by) - r, bottom = Math.max(ay, by) + r
    let lane = lanes.find((v) => right < v.left || left > v.right || top > v.bottom || bottom < v.top)
    if (!lane) {
      const clip = new Path2D()
      clip.rect(-pad, -pad, o.w + 2 * pad, o.h + 2 * pad)
      lane = { left, right, top, bottom, clip }
      clips.push(clip)
      if (lanes.length >= 32) lanes.shift()
      lanes.push(lane)
    }
    lane.clip.addPath(capsule(ax, ay, bx, by, r), matrix)
    lane.left = Math.min(lane.left, left)
    lane.right = Math.max(lane.right, right)
    lane.top = Math.min(lane.top, top)
    lane.bottom = Math.max(lane.bottom, bottom)
  }
  cutCache.set(cut, { sx, sy, pad, clips })
  return clips
}
export function paint(ctx, o, bitmap) {
  const { w, h } = o
  ctx.save()
  ctx.globalAlpha = o.opacity / 100
  ctx.translate(o.x + w / 2, o.y + h / 2)
  ctx.rotate((o.angle * Math.PI) / 180)
  ctx.translate(-w / 2, -h / 2)
  if (o.cuts)
    for (const cut of o.cuts)
      for (const clip of cutClips(o, cut)) ctx.clip(clip, 'evenodd')
  if (o.type === 'text') {
    ctx.font = font(o)
    ctx.fontKerning = 'none'
    ctx.letterSpacing = o.spacing + 'px'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = o.fill
    ctx.strokeStyle = o.fill
    ctx.textAlign = o.align
    const anchor = { left: 0, center: w / 2, right: w }[o.align]
    const line = o.size * o.leading,
      rows = lines(o)
    // Bound horizontal ink even for italic overhangs and frames narrower than one glyph.
    ctx.beginPath()
    ctx.rect(0, -o.size, w, rows.length * line + 2 * o.size)
    ctx.clip()
    rows.forEach((s, i) => {
      const y = (i + 0.5) * line
      ctx.fillText(s, anchor, y)
      if (o.bold && o.weight === 900) {
        ctx.lineWidth = o.size * 0.023
        ctx.strokeText(s, anchor, y)
      }
      if (o.underline) {
        const len = ctx.measureText(s).width
        ctx.fillRect(
          anchor - (o.align === 'left' ? 0 : o.align === 'right' ? len : len / 2),
          y + o.size * 0.51,
          len,
          o.size * 0.055,
        )
      }
    })
  } else if (o.type === 'image') {
    const img = bitmap || images.get(o.src)
    if (img) ctx.drawImage(img, 0, 0, w, h)
    if (o.sw && o.stroke !== 'none') {
      ctx.strokeStyle = o.stroke
      ctx.lineWidth = o.sw
      ctx.strokeRect(0, 0, w, h)
    }
  } else if (o.type === 'pen') {
    ctx.strokeStyle = o.stroke
    ctx.lineWidth = o.sw
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.stroke(penPath(o))
  } else drawShape(ctx, o)
  ctx.restore()
}
export function render(ctx, b, except) {
  for (const o of b.objects) if (!o.hidden && o.id !== except) paint(ctx, o)
}
// Stream distant bitmaps into an export in layer order, without retaining an
// additional decoded copy of every image in the project.
export async function renderExport(ctx, page, assets) {
  const sources = new Map()
  for (const o of page.objects) {
    if (!o.hidden && o.type === 'image') sources.set(o.src, images.get(o.src) || assets[o.src])
  }
  for (const o of page.objects) {
    if (o.hidden) continue
    if (o.type !== 'image') paint(ctx, o)
    else {
      const source = sources.get(o.src)
      paint(ctx, o, typeof source === 'string' ? await readBitmap(source) : source)
    }
  }
}
export const center = (o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 })
export function rotate(p, c, a) {
  const r = (a * Math.PI) / 180,
    s = Math.sin(r),
    t = Math.cos(r)
  return { x: c.x + (p.x - c.x) * t - (p.y - c.y) * s, y: c.y + (p.x - c.x) * s + (p.y - c.y) * t }
}
export function bounds(o) {
  const r = (o.angle * Math.PI) / 180,
    s = Math.abs(Math.sin(r)),
    t = Math.abs(Math.cos(r))
  const w = t * o.w + s * o.h,
    h = t * o.h + s * o.w
  return { x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2, w, h }
}
export function inkBounds(o) {
  if (o.type !== 'text') return bounds(o)
  const h = Math.max(o.h, lines(o).length * o.size * o.leading)
  const c = rotate({ x: o.x + o.w / 2, y: o.y + h / 2 }, center(o), o.angle)
  return bounds({ ...o, x: c.x - o.w / 2, y: c.y - h / 2, h })
}
export function box(objects) {
  const list = objects.map(bounds)
  const x = Math.min(...list.map((o) => o.x)),
    y = Math.min(...list.map((o) => o.y))
  return {
    x,
    y,
    w: Math.max(...list.map((o) => o.x + o.w)) - x,
    h: Math.max(...list.map((o) => o.y + o.h)) - y,
    angle: 0,
  }
}
export function hit(o, p, z) {
  if (o.hidden || o.locked) return false
  const t = rotate(p, center(o), -o.angle),
    x = t.x - o.x,
    y = t.y - o.y
  if (o.type === 'image' || o.type === 'text') {
    if (x < 0 || x > o.w || y < 0) return false
    return y <= o.h || (o.type === 'text' && y < lines(o).length * o.size * o.leading)
  }
  if (o.cuts)
    for (const cut of o.cuts)
      for (const clip of cutClips(o, cut))
        if (!measure.isPointInPath(clip, x, y, 'evenodd')) return false
  const radius = 5 / z
  measure.lineWidth = Math.max(o.sw, 2 * radius)
  return o.type === 'pen' ? measure.isPointInStroke(penPath(o), x, y) : hitShape(measure, o, x, y, radius)
}
export const unit = (o) => o.groups[0] || o.id
export function units(list) {
  const m = new Map()
  for (const o of list) {
    const k = unit(o)
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(o)
  }
  return [...m.values()]
}
export function cloneList(list, delta = 0) {
  // Targets may appear after their connectors in the layer order.
  const ids = new Map(list.map((o) => [o.id, uid()]))
  const copy = structuredClone(list)
  for (const o of copy) {
    o.id = ids.get(o.id)
    o.groups = o.groups.map((g) => {
      if (!ids.has(g)) ids.set(g, uid())
      return ids.get(g)
    })
    for (const key of ['startLink', 'endLink']) {
      const link = o[key]
      if (!link) continue
      if (ids.has(link.id)) o[key] = { ...link, id: ids.get(link.id) }
      else delete o[key]
    }
    o.x += delta
    o.y += delta
  }
  return copy
}
