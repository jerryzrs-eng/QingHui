import { wirePath } from './wireGeometry.js'
import { drawTrace, tracePath, hitTrace, drawCenterMarker, hitCenter } from './lineGeometry.js'
import { categories, presets, presetIcon, presetPaths } from './shapePresets.js'
import { drawCurveGuides } from './curveGuides.js'
import { paintMath, hitMath } from './mathPaint.js'
import { axesPreset, curvePresets, polylineSpec, piecewiseSpec, curvePath, curveEndpoints, isAxesOnly, isCurve, isPlot } from './curves.js'
import { drawStudies, drawStudyAreas } from './studyPaint.js'
import { drawLab, hitLab } from './labPaint.js'
import { drawAxes, hitAxes } from './curveAxes.js'
import { drawMarkers } from './curveMarkers.js'
import { drawReferences } from './graphReference.js'
import { graphCurve, graphLocalFrame } from './plot.js'
import { applyCuts, erasedAt } from './cuts.js'
import { drawForce, hitForce } from './force.js'
import { drawVector, hitVector } from './vectorDiagram.js'
import { customInk, modelPath, drawModel, hitModel } from './physics.js'

// Dimensions and corner radii are canvas pixels. Ratios are percentages of
// the enclosing box, so editing the shape size preserves its proportions.
const param = (key, label, min, max, value, step = 1) => ({ key, label, min, max, step, default: value })
const radius = (n) => param('radius', '圆角半径', 0, 1000, n)
const sides = param('sides', '边数', 3, 24, 6)
const tip = param('tip', '箭头长度 %', 5, 48, 36)
const shaft = param('shaft', '箭身宽度 %', 5, 95, 45)
const inset = param('inset', '缩进 %', 0, 48, 22)
const tail = param('tail', '尾尖位置 %', 0, 100, 18)
const tailHeight = param('tailHeight', '尾部高度 %', 5, 60, 24)
const thickness = param('thickness', '粗细 %', 3, 95, 32)
let category
const shape = (type, name, ...params) => ({ type, name, params, category })
category = '矩形'
const originals = [
  shape('rect', '矩形', radius(0)),
  shape('roundRect', '圆角矩形', radius(20)),
]
category = '基本形状'
originals.push(
  shape('ellipse', '椭圆'),
  shape('triangle', '三角形', param('peak', '顶点位置 %', 0, 100, 50)),
  shape('diamond', '菱形'),
  shape('polygon', '多边形', sides),
  shape('heart', '心形'),
  shape('parallelogram', '平行四边形', inset),
  shape('trapezoid', '梯形', inset),
  shape('hexagon', '六边形', inset),
  shape('cylinder', '圆柱', param('depth', '顶面高度 %', 2, 50, 24)),
  shape('cloud', '云朵'),
  shape('ring', '圆环', thickness),
  shape('arc', '弧形', thickness, param('sweep', '角度 °', 5, 360, 270)),
)
category = '线条与连接符'
originals.push(
  shape('line', '直线'),
  shape('wire', '导线'),
  shape('arrow', '箭头', param('arrowSize', '箭头大小', 2, 256, 16), param('heads', '箭头数量', 1, 2, 1)),
)
category = '箭头'
originals.push(shape('blockArrow', '宽箭头', tip, shaft), shape('doubleArrow', '双向宽箭头', tip, shaft))
category = '流程图'
originals.push(shape('document', '文档', param('depth', '波幅 %', 2, 60, 18)))
category = '星与旗帜'
originals.push(shape('star', '星形', param('points', '角数', 3, 36, 5), param('inner', '内径 %', 5, 95, 45)))
category = '标注'
originals.push(
  shape('bubble', '矩形标注', radius(14), tail, tailHeight),
  shape('callout', '椭圆标注', tail, tailHeight),
)
category = '公式'
originals.push(
  shape('plus', '加号', thickness),
  shape('cross', '叉号', param('thickness', '粗细 %', 3, 65, 24)),
)
const aliases = {
  wire: '电学 电路 直角 接点',
  rect: '正方形 方框 流程图 过程 处理',
  roundRect: '圆角方框 流程图 可选过程',
  ellipse: '正圆 圆形 流程图 连接符',
  triangle: '等腰三角形 流程图 提取',
  diamond: '流程图 判断 决策 分支',
  parallelogram: '流程图 数据 输入 输出',
  hexagon: '流程图 准备',
  cylinder: '立体 数据库',
  star: '五角星 星星',
  blockArrow: '向右箭头 右箭头 块箭头',
  doubleArrow: '左右箭头 块箭头',
  bubble: '对话框 气泡 说话',
  callout: '对话框 气泡 说话',
  cross: '乘号 ×',
  plus: '+',
}
for (const spec of originals) {
  spec.keywords = aliases[spec.type] || ''
  if ('ellipse triangle diamond polygon star heart ring cylinder plus cross arc'.split(' ').includes(spec.type))
    spec.aspect = 1
}
const all = originals.concat(presets, axesPreset, curvePresets)
export const shapes = categories.flatMap((name) => all.filter((s) => s.category === name))

export const catalog = new Map(shapes.map((s) => [s.type, s]))
// Multi-segment paths are created with the line tool, outside the preset gallery.
catalog.set('polyPath', { type: 'polyPath', name: '折线', category: '折线', strokeOnly: true, params: [] })
catalog.set(polylineSpec.type, polylineSpec)
catalog.set(piecewiseSpec.type, piecewiseSpec)
for (const [type,name,icon] of [
  ['mathFigure','几何作图','M2 20 12 3l10 17ZM12 3v17'],
  ['mathAxis','数轴','M2 13h20l-4-4m4 4-4 4M6 13V9m6 4V6'],
  ['mathGrid','网格纸','M3 3h18v18H3ZM9 3v18m6-18v18M3 9h18M3 15h18'],
  ['mathFormula','公式','M3 7h11L6 14l8 7H3M16 6q2-6 5-2t-5 6h6'],
]) catalog.set(type,{type,name,icon,category:'数学',strokeOnly:true,params:[]})
// New insertions use the circular trace editor. Keep the catalog paths for
// old projects whose connectors store a percentage Bézier bend.
export const arcConnectors = new Set(['arcConnector','arcArrow','arcDoubleArrow'])
export const lineType = (type) => catalog.get(type)?.category === '线条与连接符'
export const strokeOnly = (type) => type === 'pen' || lineType(type) || isPlot(type) || !!catalog.get(type)?.strokeOnly
const tau = Math.PI * 2
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

function polygon(path, points) {
  path.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1])
  path.closePath()
}

// Fit the exact vertex bounds, including odd-sided polygons and stars.
function radial(path, w, h, count, inner) {
  const n = inner ? count * 2 : count
  const xs = [],
    ys = []
  for (let i = 0; i < n; i++) {
    const radius = i % 2 && inner ? inner : 1
    xs.push(Math.sin((tau * i) / n) * radius)
    ys.push(-Math.cos((tau * i) / n) * radius)
  }
  const left = Math.min(...xs),
    top = Math.min(...ys)
  const sx = w / (Math.max(...xs) - left),
    sy = h / (Math.max(...ys) - top)
  for (let i = 0; i < n; i++) {
    const x = (xs[i] - left) * sx,
      y = (ys[i] - top) * sy
    if (i === 0) path.moveTo(x, y)
    else path.lineTo(x, y)
  }
  path.closePath()
}

// A separate head path keeps the arrowheads solid even on a dotted line.
function linePaths(o, w, h, params) {
  const line = new Path2D()
  let x = 0,
    y = o.flipY ? h : 0,
    x2 = w,
    y2 = h - y
  if (o.flipX) {
    ;[x, y, x2, y2] = [x2, y2, x, y]
  }
  const len = Math.hypot(w, h)
  if (o.type === 'line' || !len) {
    line.moveTo(x, y)
    line.lineTo(x2, y2)
    return { path: line }
  }
  const head = new Path2D()
  const sw = o.sw ?? 1
  const size = Math.min(Math.max(params.arrowSize, sw * 2), (len * 0.9) / params.heads)
  const half = size * 0.42
  const dx = (x2 - x) / len,
    dy = (y2 - y) / len
  const base = (px, py, dir) => {
    const bx = px + dir * dx * size,
      by = py + dir * dy * size
    polygon(head, [px, py, bx + dy * half, by - dx * half, bx - dy * half, by + dx * half])
    const d = dir * Math.max(0, size - Math.min(size * 0.1, sw * 0.4))
    return [px + dx * d, py + dy * d]
  }
  if (o.midArrow) {
    // Keep the complete shaft and centre the triangle along the directed chord.
    line.moveTo(x, y)
    line.lineTo(x2, y2)
    base((x + x2 + dx * size) / 2, (y + y2 + dy * size) / 2, -1)
    return { path: line, head }
  }
  line.moveTo(...(params.heads === 2 ? base(x, y, 1) : [x, y]))
  line.lineTo(...base(x2, y2, -1))
  return { path: line, head }
}

function geometry(o) {
  if (o.wire) return wirePath(o)
  if (o.type === 'polyPath') {
    const path = new Path2D()
    for (const [x, y] of o.vertices) path.lineTo(x * o.w, y * o.h)
    return { path }
  }
  if (o.type === 'fnPolyline' || o.type === 'fnPiecewise' || isCurve(o.type)) return { path: curvePath(o) }
  const w = Math.max(0, o.w),
    h = Math.max(0, o.h)
  const cx = w / 2,
    cy = h / 2
  const t = o.type
  const spec = catalog.get(t)
  const p = {}
  for (const param of spec?.params ?? []) {
    const raw = o[param.key]
    const value = Number.isFinite(raw) ? raw : param.default
    p[param.key] = clamp(Math.round(value), param.min, param.max)
  }
  if (spec?.body) return presetPaths(spec, p, w, h, o)
  if (t === 'line' || t === 'arrow') return linePaths(o, w, h, p)
  const path = new Path2D()
  switch (t) {
    case 'rect':
    case 'roundRect':
      path.roundRect(0, 0, w, h, Math.min(cx, cy, p.radius))
      break
    case 'ellipse':
      path.ellipse(cx, cy, cx, cy, 0, 0, tau)
      break
    case 'triangle':
      polygon(path, [(w * p.peak) / 100, 0, w, h, 0, h])
      break
    case 'diamond':
      polygon(path, [cx, 0, w, cy, cx, h, 0, cy])
      break
    case 'polygon':
    case 'star':
      radial(path, w, h, p.sides || p.points, (p.inner || 0) / 100)
      break
    case 'heart':
      path.moveTo(cx, h)
      path.bezierCurveTo(0.43 * w, 0.89 * h, 0, 0.6 * h, 0, 0.29 * h)
      path.bezierCurveTo(0, 0.11 * h, 0.11 * w, 0, 0.26 * w, 0)
      path.bezierCurveTo(0.37 * w, 0, 0.46 * w, 0.07 * h, cx, 0.16 * h)
      path.bezierCurveTo(0.54 * w, 0.07 * h, 0.63 * w, 0, 0.74 * w, 0)
      path.bezierCurveTo(0.89 * w, 0, w, 0.11 * h, w, 0.29 * h)
      path.bezierCurveTo(w, 0.6 * h, 0.57 * w, 0.89 * h, cx, h)
      path.closePath()
      break
    case 'blockArrow':
    case 'doubleArrow': {
      const a = (w * p.tip) / 100,
        b = cy * (1 - p.shaft / 100)
      const left = t === 'doubleArrow' ? [a, h - b, a, h, 0, cy, a, 0, a, b] : [0, h - b, 0, b]
      polygon(path, [...left, w - a, b, w - a, 0, w, cy, w - a, h, w - a, h - b])
      break
    }
    case 'parallelogram':
    case 'trapezoid':
    case 'hexagon': {
      const a = (w * p.inset) / 100
      if (t === 'hexagon') polygon(path, [0, cy, a, 0, w - a, 0, w, cy, w - a, h, a, h])
      else if (t === 'trapezoid') polygon(path, [0, h, a, 0, w - a, 0, w, h])
      else polygon(path, [0, h, a, 0, w, 0, w - a, h])
      break
    }
    case 'cylinder': {
      const r = (cy * p.depth) / 100
      path.ellipse(cx, r, cx, r, 0, Math.PI, tau)
      path.lineTo(w, h - r)
      path.ellipse(cx, h - r, cx, r, 0, 0, Math.PI)
      path.closePath()
      path.moveTo(w, r)
      path.ellipse(cx, r, cx, r, 0, 0, Math.PI)
      break
    }
    case 'document': {
      const amplitude = (cy * p.depth) / 100,
        y = h - amplitude
      path.moveTo(0, 0)
      path.lineTo(w, 0)
      path.lineTo(w, y)
      path.bezierCurveTo(0.91 * w, y - amplitude * 0.66, 0.85 * w, y - amplitude, 0.75 * w, y - amplitude)
      path.bezierCurveTo(0.55 * w, y - amplitude, 0.45 * w, h, 0.25 * w, h)
      path.bezierCurveTo(0.15 * w, h, 0.09 * w, y + amplitude * 0.66, 0, y)
      path.closePath()
      break
    }
    case 'cloud':
      path.moveTo(0.2 * w, h)
      path.bezierCurveTo(0.09 * w, h, 0, 0.88 * h, 0, 0.72 * h)
      path.bezierCurveTo(0, 0.57 * h, 0.07 * w, 0.46 * h, 0.17 * w, 0.43 * h)
      path.bezierCurveTo(0.17 * w, 0.19 * h, 0.31 * w, 0, 0.49 * w, 0)
      path.bezierCurveTo(0.62 * w, 0, 0.72 * w, 0.09 * h, 0.78 * w, 0.31 * h)
      path.bezierCurveTo(0.91 * w, 0.31 * h, w, 0.47 * h, w, 0.65 * h)
      path.bezierCurveTo(w, 0.85 * h, 0.89 * w, h, 0.76 * w, h)
      path.closePath()
      break
    case 'bubble': {
      const body = h * (1 - p.tailHeight / 100),
        r = Math.min(w * 0.4, body / 2, p.radius)
      const x = (w * p.tail) / 100
      const d = Math.min(w * 0.125, (cx - r) * 0.8, body * 0.25)
      const base = clamp((x + cx) / 2, r + d, w - r - d)
      path.moveTo(r, 0)
      path.arcTo(w, 0, w, body, r)
      path.arcTo(w, body, base + d, body, r)
      path.lineTo(base + d, body)
      path.lineTo(x, h)
      path.lineTo(base - d, body)
      path.arcTo(0, body, 0, 0, r)
      path.arcTo(0, 0, w, 0, r)
      path.closePath()
      break
    }
    case 'callout': {
      const r = cy * (1 - p.tailHeight / 100)
      const angle = Math.PI / 2 + (0.5 - p.tail / 100) * 0.9
      path.ellipse(cx, r, cx, r, 0, angle + 0.21, tau + angle - 0.21)
      path.lineTo((w * p.tail) / 100, h)
      path.closePath()
      break
    }
    case 'plus': {
      const dx = cx * (1 - p.thickness / 100),
        dy = cy * (1 - p.thickness / 100)
      polygon(path, [
        dx,
        0,
        w - dx,
        0,
        w - dx,
        dy,
        w,
        dy,
        w,
        h - dy,
        w - dx,
        h - dy,
        w - dx,
        h,
        dx,
        h,
        dx,
        h - dy,
        0,
        h - dy,
        0,
        dy,
        dx,
        dy,
      ])
      break
    }
    case 'cross': {
      const a = (w * p.thickness) / 100 / Math.SQRT2,
        b = (h * p.thickness) / 100 / Math.SQRT2
      polygon(path, [
        0,
        b,
        a,
        0,
        cx,
        cy - b,
        w - a,
        0,
        w,
        b,
        cx + a,
        cy,
        w,
        h - b,
        w - a,
        h,
        cx,
        cy + b,
        a,
        h,
        0,
        h - b,
        cx - a,
        cy,
      ])
      break
    }
    case 'ring':
    case 'arc': {
      const start = -Math.PI / 2,
        end = start + (tau * (p.sweep || 360)) / 360
      const s = 1 - p.thickness / 100
      path.ellipse(cx, cy, cx, cy, 0, start, end)
      if (!p.sweep || p.sweep === 360) {
        path.closePath()
        path.moveTo(cx, cy - cy * s)
      }
      path.ellipse(cx, cy, cx * s, cy * s, 0, end, start, true)
      path.closePath()
      break
    }
  }
  return { path }
}

export function shapePath(o, includeDetails = true) {
  if (o.trace) return tracePath(o)
  if (customInk(o)) return modelPath(o)
  const { path, head, lines } = geometry(o)
  if (head) path.addPath(head)
  if (includeDetails && lines) path.addPath(lines)
  return path
}

const endpointRadius = (curve) => 4.5 + curve.sw / 2
function hitEndpoint(curve, x, y) {
  if (!curve.plot.pieces && !curve.plot.leftEnd && !curve.plot.rightEnd) return false
  return curveEndpoints(curve).some(p => Math.hypot(x - p.x, y - p.y) <= endpointRadius(curve))
}

// A selected trace wins ties, otherwise use paint order. Consider the wider
// target for narrow lines and dash gaps only if no stroke covers the pointer.
export function hitGraphCurve(ctx, o, x, y, radius, preferred = -1) {
  const curves = o.plot?.curves
  if (!curves?.length) return -1
  const order = []
  if (curves[preferred]) order.push(preferred)
  for (let i = curves.length - 1; i >= 0; i--) if (i !== preferred) order.push(i)
  ctx.save()
  ctx.resetTransform()
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.setLineDash([])
  let hit = -1
  for (const i of order) {
    const frame = graphLocalFrame(o, i)
    const u = x - frame.x, v = y - frame.y
    const pad = Math.max(radius, curves[i].sw / 2)
    const reach = Math.max(pad, endpointRadius(curves[i]))
    if (u < -reach || v < -reach || u > frame.w + reach || v > frame.h + reach) continue
    const curve = graphCurve(o, i)
    if (erasedAt(ctx, curve, u, v)) continue
    if (hitEndpoint(curve, u, v)) {
      hit = i
      break
    }
    const path = curvePath(curve)
    ctx.lineWidth = 2 * pad
    if (!ctx.isPointInStroke(path, u, v)) continue
    if (hit < 0) hit = i
    ctx.lineWidth = curve.sw
    ctx.setLineDash(dashPattern(curve))
    if (ctx.isPointInStroke(path, u, v)) {
      hit = i
      break
    }
    ctx.setLineDash([])
  }
  ctx.restore()
  return hit
}

// Avoid the implicit closing edge of an open connector when hit testing.
export function hitShape(ctx, o, x, y, radius = ctx.lineWidth / 2) {
  if (o.plot?.curves?.length && hitGraphCurve(ctx, o, x, y, radius) >= 0) return true
  if (o.math) return hitMath(ctx,o,x,y,radius)
  if (erasedAt(ctx, o, x, y)) return false
  if (o.showCenter && hitCenter(o, x, y, radius)) return true
  if (o.trace) return hitTrace(ctx, o, x, y)
  if (customInk(o)) return hitModel(ctx, o, x, y)
  if ((o.vector || o.analysis) && hitVector(o, x, y, radius)) return true
  if (o.force != null && hitForce(ctx, o, x, y)) return true
  if (isAxesOnly(o.type)) return hitAxes(ctx, o, x, y) || (!!o.plot.lab && hitLab(ctx, o, x, y, radius))
  if (isCurve(o.type) && (hitEndpoint(o, x, y) || hitAxes(ctx, o, x, y))) return true
  const { path, head, lines } = geometry(o)
  return !!(
    ((o.type === 'phyMagneticOut' || o.type === 'phyBlock') && ctx.isPointInPath(path, x, y)) ||
    (o.fill !== 'none' && !strokeOnly(o.type) && ctx.isPointInPath(path, x, y)) ||
    (head && ctx.isPointInPath(head, x, y)) ||
    ctx.isPointInStroke(path, x, y) ||
    (lines && ctx.isPointInStroke(lines, x, y))
  )
}

function dashPattern(o) {
  const unit = Math.max(1, o.sw ?? 1)
  if (o.dash === 'dashdot') return [4 * unit, 2 * unit, 0, 2 * unit]
  return o.dash === 'dash' ? [4 * unit, 2.8 * unit] : o.dash === 'dot' ? [0, 2.8 * unit] : []
}

// Mask only this stroke under an open endpoint. The hollow center keeps
// the original background and stays transparent when exporting to PNG.
function strokeWithEndpoints(ctx, o, path) {
  const points = curveEndpoints(o)
  const radius = endpointRadius(o)
  ctx.save()
  for (const { x, y, style } of points) {
    if (style !== 'open') continue
    const mask = new Path2D()
    const pad = radius + 1
    mask.rect(-pad, -pad, o.w + 2 * pad, o.h + 2 * pad)
    mask.moveTo(x + radius - 1, y)
    mask.arc(x, y, radius - 1, 0, tau)
    ctx.clip(mask, 'evenodd')
  }
  ctx.stroke(path)
  ctx.restore()
  ctx.setLineDash([])
  ctx.fillStyle = o.stroke
  ctx.lineWidth = Math.max(2, Math.min(3, o.sw * 0.55))
  for (const { x, y, style } of points) {
    ctx.beginPath()
    ctx.arc(x, y, style === 'solid' ? radius : radius - ctx.lineWidth / 2, 0, tau)
    if (style === 'solid') ctx.fill()
    else ctx.stroke()
  }
}

export function drawShape(ctx, o, offset) {
  if (o.math) return paintMath(ctx,o,dashPattern(o))
  if (!offset && !o.eraseProbe && o.plot) {
    drawStudyAreas(ctx, o)
    drawReferences(ctx, o)
  }
  if (o.trace) {
    ctx.save()
    applyCuts(ctx, o)
    drawTrace(ctx, o, dashPattern(o))
    if (o.showCenter) drawCenterMarker(ctx, o)
    ctx.restore()
    return
  }
  if (customInk(o)) {
    ctx.save()
    applyCuts(ctx, o)
    drawModel(ctx, o)
    ctx.restore()
    return
  }
  if (isAxesOnly(o.type)) {
    // Each trace owns its mask. Restore the axes clip before drawing even
    // a partially external trace, so its round caps and dashes stay intact.
    ctx.save()
    applyCuts(ctx, o)
    drawAxes(ctx, o, dashPattern(o))
    if (o.plot.lab) drawLab(ctx, o)
    ctx.restore()
    o.plot.curves?.forEach((_, i) => drawShape(ctx, graphCurve(o, i), graphLocalFrame(o, i)))
    drawMarkers(ctx, o)
    if (!o.eraseProbe) drawStudies(ctx, o)
    return
  }
  const { path, head, lines } = geometry(o)
  ctx.save()
  if (offset) ctx.translate(offset.x, offset.y)
  applyCuts(ctx, o)
  if (isCurve(o.type)) {
    if (!o.eraseProbe) drawCurveGuides(ctx, o)
    drawAxes(ctx, o)
  }
  if (!strokeOnly(o.type) && o.fill && o.fill !== 'none') {
    ctx.fillStyle = o.fill
    ctx.fill(path)
  }
  const sw = o.sw ?? 1
  if (sw > 0 && o.stroke && o.stroke !== 'none') {
    ctx.strokeStyle = o.stroke
    ctx.lineWidth = sw
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (o.wire?.highlight) {
      ctx.save()
      ctx.globalAlpha *= .28
      ctx.strokeStyle = '#ff9200'
      ctx.lineWidth = sw + 9
      ctx.stroke(path)
      ctx.restore()
      ctx.strokeStyle = '#ff9200'
      ctx.lineWidth = sw + 1
    }
    if (o.vector || o.analysis) drawVector(ctx, o)
    if (o.force != null) drawForce(ctx, o)
    ctx.setLineDash(dashPattern(o))
    if (o.plot?.pieces || o.plot?.leftEnd || o.plot?.rightEnd) strokeWithEndpoints(ctx, o, path)
    else ctx.stroke(path)
    if (lines) ctx.stroke(lines)
    if (head) {
      ctx.fillStyle = ctx.strokeStyle
      ctx.fill(head)
    }
  }
  if (o.showCenter) drawCenterMarker(ctx, o)
  ctx.restore()
  if (!offset && !o.eraseProbe && (o.plot?.markers?.length || o.plot?.readout)) drawMarkers(ctx, o)
  if (!offset && !o.eraseProbe && o.plot?.study) drawStudies(ctx, o)
}

// Hand-fitted 24 × 24 outlines remain legible in the shape picker at 16 px.
const icons = {
  rect: 'M3 5H21V19H3Z',
  roundRect: 'M7 5H17Q21 5 21 9V15Q21 19 17 19H7Q3 19 3 15V9Q3 5 7 5Z',
  ellipse: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12Z',
  centerDot: 'M21.5 12A9.5 9.5 0 1 1 2.5 12A9.5 9.5 0 1 1 21.5 12ZM13.4 12A1.4 1.4 0 1 1 10.6 12A1.4 1.4 0 1 1 13.4 12ZM12 12h.01',
  triangle: 'M12 3L22 20H2Z',
  diamond: 'M12 2L22 12L12 22L2 12Z',
  polygon: 'M12 2L21 7V17L12 22L3 17V7Z',
  star: 'M12 2L15 8.7L22 9.5L16.8 14.4L18.3 21.4L12 17.8L5.7 21.4L7.2 14.4L2 9.5L9 8.7Z',
  heart: 'M12 21C10 19 2 14 2 9A5.5 5.5 0 0 1 12 6A5.5 5.5 0 0 1 22 9C22 14 14 19 12 21Z',
  wire: 'M2 5h10v14h10M2 3v4m20 10v4',
  polyPath: 'M2 18L8 5L15 16L22 6',
  line: 'M4 20L20 4',
  arrow: 'M4 20L20 4M10 4H20V14',
  arcConnector: 'M2 17A11 11 0 0 1 22 17',
  arcArrow: 'M2 17A11 11 0 0 1 22 17M16 15L22 17L23 11',
  arcDoubleArrow: 'M1 11L2 17L8 15M2 17A11 11 0 0 1 22 17M16 15L22 17L23 11',
  blockArrow: 'M2 9H13V4L22 12L13 20V15H2Z',
  doubleArrow: 'M2 12L8 5V9H16V5L22 12L16 19V15H8V19Z',
  parallelogram: 'M2 19L7 5H22L17 19Z',
  trapezoid: 'M2 19L7 5H17L22 19Z',
  hexagon: 'M2 12L7 4H17L22 12L17 20H7Z',
  cylinder: 'M4 6C4 2 20 2 20 6V18C20 22 4 22 4 18ZM4 6C4 10 20 10 20 6',
  document: 'M3 4H21V18C15 12 9 24 3 18Z',
  cloud: 'M7 19A5 5 0 0 1 6 9A6.5 6.5 0 0 1 18 9A5 5 0 0 1 17 19Z',
  bubble: 'M6 4H18Q21 4 21 7V14Q21 17 18 17H11L6 21V17Q3 17 3 14V7Q3 4 6 4Z',
  callout: 'M6 16A10 7.5 0 1 1 11 18L5 21Z',
  plus: 'M9 3H15V9H21V15H15V21H9V15H3V9H9Z',
  cross: 'M3 7L7 3L12 8L17 3L21 7L16 12L21 17L17 21L12 16L7 21L3 17L8 12Z',
  ring: 'M21 12A9 9 0 1 0 3 12A9 9 0 1 0 21 12ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12Z',
  arc: 'M12 3A9 9 0 1 1 3 12H8A4 4 0 1 0 12 8Z',
}
export function iconPath(type) {
  const spec = catalog.get(type)
  if (spec?.body && !arcConnectors.has(type)) return presetIcon(spec)
  return `<path d="${spec?.icon || icons[type] || icons.rect}" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
}
