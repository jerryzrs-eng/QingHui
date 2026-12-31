import { waveCount } from './waveCount.js'
import { curveParamError, curvePresets, isAxesOnly, piecewiseSpec, polylineSpec } from './curves.js'
import { readCuts, record } from './validateValues.js'
import { readReference } from './graphReference.js'
import { readLab } from './labValidate.js'
import { readStudy } from './studyData.js'

const limit = 100000
const maxCurves = 128
const maxMarkers = 256
export const maxPieces = 16
const ends = [['start', 'xMin', 'cutStart'], ['end', 'xMax', 'cutEnd']]
const inWindow = (p, x) => Math.max(p.xMin, Math.min(p.xMax, x))
const identity = { x: 0, y: 0, sx: 1, sy: 1 }

// Untrimmed ends fill the window. A manual cut stays at its mathematical x,
// even after a drag puts it exactly on (or beyond) the edge. Keep that value
// only while the visible endpoint alone would lose the distinction.
function fitCurve(current, next, from = current, to = next) {
  for (const [key, edge, cut] of ends) {
    const fixed = current[cut] ?? (current[key] !== from[edge] ? current[key] : null)
    next[key] = fixed == null ? to[edge] : inWindow(to, fixed)
    if (fixed != null && (fixed <= to.xMin || fixed >= to.xMax)) next[cut] = fixed
    else delete next[cut]
  }
}

function fitGraph(current, next) {
  if (!current.curves || (current.xMin === next.xMin && current.xMax === next.xMax)) return
  next.curves = current.curves.map((curve) => {
    if (curve.type === 'fnPolyline' || curve.type === 'fnPiecewise') return curve
    const plot = { ...curve.plot }
    fitCurve(curve.plot, plot, current, next)
    return { ...curve, plot }
  })
}

// The inspector shows the user's cut, even if its tab is parked at an edge.
// If the whole segment is out of view, the untrimmed side has no visible end.
export function plotNumber(p, key, type) {
  let value = key==='cycles' ? waveCount(type,p) : p[key]
  if (key === 'start') value = p.cutStart ?? (p.start === p.end ? null : p.start)
  if (key === 'end') value = p.cutEnd ?? (p.start === p.end ? null : p.end)
  return value == null ? '' : +value.toPrecision(7)
}

// Both the rendered axes and their drag handle use the clamped intersection
// when a manually entered range places zero outside the frame.
export function plotOrigin({ w, h, plot: { xMin, xMax, yMin, yMax } }) {
  return {
    x: Math.max(0, Math.min(w, (-xMin / (xMax - xMin)) * w)),
    y: Math.max(0, Math.min(h, (yMax / (yMax - yMin)) * h)),
  }
}

// Shift the visible intervals without changing either scale. For intervals
// wider than one side of the allowed range, stop at the valid limit.
export function moveOrigin(o, delta, radius, contact) {
  const { w, h, plot } = o
  const origin = plotOrigin(o)
  const x = Math.max(0, Math.min(w, origin.x + delta.x))
  const y = Math.max(0, Math.min(h, origin.y + delta.y))
  // Test points, not entire rows or columns. Grabbing the printed O can
  // put the pointer outside the handle, so allow either to reach the target.
  function target(px, py) {
    const u = Math.round(2 * px / w) / 2, v = Math.round(2 * py / h) / 2
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1 && Math.hypot(px - u * w, py - v * h) <= radius)
      return { u, v }
  }
  const snap = radius > 0 && (target(x, y) || target(contact.x + delta.x, contact.y + delta.y))
  const spanX = plot.xMax - plot.xMin, spanY = plot.yMax - plot.yMin
  const left = Math.max(spanX - limit, Math.min(limit, (snap ? snap.u : x / w) * spanX))
  const top = Math.max(spanY - limit, Math.min(limit, (snap ? snap.v : y / h) * spanY))
  const next = { ...plot, xMin: -left, xMax: spanX - left, yMin: top - spanY, yMax: top }
  if (isAxesOnly(o.type)) fitGraph(plot, next)
  else fitCurve(plot, next)
  return {
    plot: next,
    snapped: !!snap && left === snap.u * spanX && top === snap.v * spanY,
  }
}

function defaultCurve(spec, { xMin, xMax }) {
  return {
    start: xMin, end: xMax,
    ...Object.fromEntries(spec.coeffs.map((p) => [p.key, p.default])),
  }
}

export function defaultPlot(spec) {
  const [xMin, xMax, yMin, yMax] = spec.range
  const axesOnly = isAxesOnly(spec.type)
  const plot = {
    xMin, xMax, yMin, yMax,
    axes: axesOnly, ticks: false, numbers: false, xLabel: 'x', yLabel: 'y',
  }
  if (axesOnly) return { ...plot, labels: false, origin: 'O' }
  return { ...plot, ...defaultCurve(spec, plot) }
}

function coordinate(value) {
  if (!Number.isFinite(value) || Math.abs(value) > limit) throw Error('坐标范围请设在 ±100000 以内')
  return value
}

// A curve's eraser strokes remember the mathematical window at creation.
// Store only its four limits, without a reference to the graph or its curves.
export function graphRange(source) {
  if (!record(source)) throw Error('无效的曲线显示范围')
  const xMin = coordinate(source.xMin), xMax = coordinate(source.xMax)
  const yMin = coordinate(source.yMin), yMax = coordinate(source.yMax)
  if (xMax - xMin < 0.001 - 1e-11 || yMax - yMin < 0.001 - 1e-11)
    throw Error('上限应比下限至少大 0.001')
  return { xMin, xMax, yMin, yMax }
}

// Keep the formula's horizontal argument, including when a trim or range
// change puts a marker off-screen. Its height always follows the formula.
function readMarkers(type, markers) {
  if (!Array.isArray(markers)) throw Error('无效的曲线标记')
  if (markers.length > maxMarkers) throw Error('每条曲线最多添加 ' + maxMarkers + ' 个标记')
  return Array.from(markers, (item) => {
    if (!record(item) || Object.keys(item).some((key) => !['x', 'branch', 'guides'].includes(key)) ||
        (item.branch !== undefined && (type !== 'fnHyperbola' || item.branch !== -1)) ||
        (item.guides !== undefined && typeof item.guides !== 'boolean'))
      throw Error('无效的曲线标记')
    const marker = { x: coordinate(item.x) }
    if (item.branch === -1) marker.branch = -1
    if (item.guides === false) marker.guides = false
    return marker
  })
}

// Formulas are initially unmarked, while the first and last vertices of
// a hand-plotted trace represent included points unless explicitly changed.
function pointOptions(source, polyline = false) {
  const options = {}
  for (const key of ['leftEnd', 'rightEnd']) {
    if (source[key] === undefined) {
      if (polyline) options[key] = 'solid'
      continue
    }
    if (!['none', 'open', 'solid'].includes(source[key])) throw Error('无效的端点样式')
    options[key] = source[key]
  }
  if (source.readout !== undefined) {
    if (typeof source.readout !== 'boolean') throw Error('无效的坐标读数设置')
    options.readout = source.readout
  }
  return options
}

function readPolyline(source) {
  if (!Array.isArray(source.nodes) || source.nodes.length < 2 || source.nodes.length > 256)
    throw Error('每条折线需要 2 至 256 个节点')
  const nodes = Array.from(source.nodes, (point) => {
    if (!Array.isArray(point) || point.length !== 2) throw Error('无效的折线节点')
    return [coordinate(point[0]), coordinate(point[1])]
  })
  return { nodes, ...pointOptions(source, true) }
}

// Piece intervals, like manually placed nodes, are independent of the axes'
// visible range. Never turn a clipped boundary into a mathematical endpoint.
function readPieces(source) {
  if (!Array.isArray(source.pieces) || !source.pieces.length || source.pieces.length > maxPieces)
    throw Error('分段函数需要 1 至 ' + maxPieces + ' 段')
  let previous, frequency = 0
  const pieces = Array.from(source.pieces, (piece, i) => {
    const name = '第 ' + (i + 1) + ' 段'
    if (!record(piece) || !record(piece.plot) || Object.keys(piece).some(key => !['type', 'plot'].includes(key)))
      throw Error(name + '格式无效')
    const { type, plot: p } = piece
    const spec = curvePresets.find(item => item.type === type)
    if (!spec || type === 'fnHyperbola') throw Error(name + '需要单值函数')
    const plot = { start: coordinate(p.start), end: coordinate(p.end), leftEnd: p.leftEnd, rightEnd: p.rightEnd }
    if (!['open', 'solid'].includes(p.leftEnd) || !['open', 'solid'].includes(p.rightEnd))
      throw Error(name + '需要指定空心或实心端点')
    if (plot.start >= plot.end) throw Error(name + '的起点应小于终点')
    if (previous && previous.end > plot.start) throw Error(name + '的起点不能小于上一段的终点')
    if (previous?.end === plot.start && previous.rightEnd === 'solid' && plot.leftEnd === 'solid')
      throw Error(name + '与上一段的连接处最多保留一个实心端点')
    for (const { key } of spec.coeffs) plot[key] = p[key]
    if (Object.keys(p).some(key => !Object.hasOwn(plot, key))) throw Error(name + '的参数无效')
    const error = curveParamError(type, { ...plot, xMin: plot.start, xMax: plot.end })
    if (error) throw Error(name + '的' + error)
    if (plot.w) frequency += Math.abs(plot.w) * (plot.end - plot.start)
    if (frequency > 128 * Math.PI + 1e-6) throw Error('周期过密，请缩短分段区间或降低角频率')
    previous = plot
    return { type, plot }
  })
  const result = { pieces }
  if (source.readout !== undefined) result.readout = pointOptions(source).readout
  return result
}

// Store coefficients, trim and markers. The window belongs to the axes.
function readCurve(spec, source, frame) {
  const { xMin, xMax } = frame
  const start = coordinate(source.start), end = coordinate(source.end)
  const plot = { start, end, ...pointOptions(source) }
  for (const [key, , cut] of ends) {
    const x = source[cut]
    if (x === undefined) continue
    if (!Number.isFinite(x) || Math.abs(x) > limit || (x > xMin && x < xMax) || inWindow(frame, x) !== plot[key])
      throw Error('无效的曲线截断位置')
    plot[cut] = x
  }
  // Both tabs may meet at an edge only if the entire cut is out of view.
  const outside = plot.cutStart >= xMax || plot.cutEnd <= xMin
  const reversed = plot.cutStart != null && plot.cutEnd != null && plot.cutStart >= plot.cutEnd
  if (start < xMin || end > xMax || start > end || (start === end && !outside) || reversed)
    throw Error('截断起点应小于终点，两者都要在横轴范围内')
  for (const { key } of spec.coeffs) plot[key] = source[key]
  for (const key of ['features', 'asymptotes']) {
    if (source[key] === undefined) continue
    if (typeof source[key] !== 'boolean') throw Error('无效的辅助线设置')
    plot[key] = source[key]
  }
  if (source.markers !== undefined) plot.markers = readMarkers(spec.type, source.markers)
  if (source.reference !== undefined) plot.reference = readReference(spec, source.reference, readGraphCurve)
  const problem = curveParamError(spec.type, { xMin, xMax, ...plot })
  if (problem) throw Error(problem)
  return plot
}

function readTransform(value) {
  if (!record(value) || Object.keys(value).some((key) => !Object.hasOwn(identity, key)))
    throw Error('无效的曲线变换')
  const { x, y, sx, sy } = value
  coordinate(x)
  coordinate(y)
  if (![sx, sy].every((s) => Number.isFinite(s) && s >= 0.001 && s <= 1000))
    throw Error('曲线缩放倍数应在 0.001 至 1000 之间')
  if (x || y || sx !== 1 || sy !== 1) return { x, y, sx, sy }
}

function readGraphCurve(frame, curve, { source = frame, previous } = {}) {
  if (!record(curve) || !record(curve.plot)) throw Error('无效的函数曲线设置')
  const { type, stroke, sw, dash } = curve
  const spec = type === 'fnPolyline' ? polylineSpec : type === 'fnPiecewise' ? piecewiseSpec :
    curvePresets.find((item) => item.type === type)
  if (!spec) throw Error('未知的函数曲线')
  if (typeof stroke !== 'string' || !/^#(?:[a-f\d]{6}|[a-f\d]{3}|[a-f\d]{8})$/i.test(stroke))
    throw Error('无效的曲线颜色')
  if (!Number.isFinite(sw) || sw < 1 || sw > 500 || !['solid', 'dash', 'dot', 'dashdot'].includes(dash))
    throw Error('无效的曲线线条设置')
  const plot = type === 'fnPolyline' ? readPolyline(curve.plot) :
    type === 'fnPiecewise' ? readPieces(curve.plot) : readCurve(spec, curve.plot, source)
  if (curve.plot.study !== undefined) plot.study = readStudy(curve.plot.study)
  const result = { type, stroke, sw, dash, plot }
  if (curve.transform !== undefined) result.transform = readTransform(curve.transform)
  // Range edits reuse immutable masks. Importing or copying a curve always
  // rebuilds the points, keeping them independent of the source document.
  if (curve.cuts !== undefined)
    result.cuts = curve.cuts === previous?.cuts ? curve.cuts : readCuts(curve.cuts, graphRange)
  if (Object.keys(curve).some((k) => !Object.hasOwn(result, k)) ||
      Object.keys(curve.plot).some((k) => !Object.hasOwn(plot, k)))
    throw Error('无效的曲线属性')
  if (!result.transform) delete result.transform
  // Pasting across graphs uses the same trim rules as moving the origin.
  if (type !== 'fnPolyline' && type !== 'fnPiecewise' && (source.xMin !== frame.xMin || source.xMax !== frame.xMax)) {
    const fitted = { ...plot }
    fitCurve(plot, fitted, source, frame)
    result.plot = readCurve(spec, fitted, frame)
    if (plot.study) result.plot.study = plot.study
  }
  return result
}

// Rebuild only known fields. The file loader and interactive edits enforce the
// same limits, including bounds that involve more than one property.
export function readPlot(spec, source, previous) {
  if (!record(source)) throw Error('缺少函数曲线设置')
  const plot = graphRange(source)
  for (const key of ['axes', 'ticks', 'numbers']) {
    if (typeof source[key] !== 'boolean') throw Error('无效的坐标轴设置')
    plot[key] = source[key]
  }
  for (const key of ['xLabel', 'yLabel']) {
    const text = source[key]
    if (typeof text !== 'string' || !text.trim() || text.length > 24 || /[\u0000-\u001f]/u.test(text))
      throw Error('轴名请输入 1 至 24 个字符')
    plot[key] = text.trim()
  }
  if (!isAxesOnly(spec.type)) {
    if ('lab' in source) throw Error('实验数据需要独立直角坐标系')
    if ('curves' in source) throw Error('函数曲线不能嵌套')
    if (source.study !== undefined) {
      plot.study = readStudy(source.study)
      if (plot.study.other != null) throw Error('交点需要同一坐标系内的另一条曲线')
    }
    return { ...plot, ...readCurve(spec, source, plot) }
  }
  if ('markers' in source) throw Error('请将标记添加到函数曲线上')
  if ('study' in source) throw Error('请选择要分析的曲线')
  if ('reference' in source || 'nodes' in source || 'pieces' in source) throw Error('请将图线添加到坐标系内')
  if (!plot.axes || typeof source.labels !== 'boolean' || !['O', '0', 'none'].includes(source.origin))
    throw Error('无效的直角坐标系设置')
  plot.labels = source.labels
  plot.origin = source.origin
  if (source.lab !== undefined) plot.lab = source.lab === previous?.lab ? source.lab : readLab(source.lab)
  if (source.curves !== undefined) {
    if (!Array.isArray(source.curves)) throw Error('无效的曲线列表')
    if (source.curves.length > maxCurves) throw Error('每个坐标系最多添加 ' + maxCurves + ' 条曲线')
    plot.curves = Array.from(source.curves, (curve, i) =>
      readGraphCurve(plot, curve, { previous: previous?.curves?.[i] }))
    plot.curves.forEach(({ plot: child }, i) => {
      const other = child.study?.other
      if (other === i || other >= plot.curves.length) throw Error('交点的对比曲线无效')
    })
  }
  return plot
}

export function changePlot(spec, current, changes) {
  const p = { ...current, ...changes }
  if (isAxesOnly(spec.type)) fitGraph(current, p)
  else if (p.xMin !== current.xMin || p.xMax !== current.xMax) {
    fitCurve(current, p)
    // Explicit range edits retain the existing reset for a disjoint window.
    if (p.start >= p.end) {
      p.start = p.xMin
      p.end = p.xMax
      delete p.cutStart
      delete p.cutEnd
    }
  }
  if ('start' in changes) delete p.cutStart
  if ('end' in changes) delete p.cutEnd
  return readPlot(spec, p, current)
}

export function trimPlot(o, key, delta, snap = true) {
  const { xMin, xMax, start, end } = o.plot
  const span = xMax - xMin
  const gap = span / 100000
  // Snap to a useful fraction of the visible range. The numeric fields can
  // still address arbitrary values, including an interval smaller than a pixel.
  const step = 10 ** Math.floor(Math.log10(span / 100))
  const x = o.plot[key] + (delta / o.w) * span
  let value = Math.round(x / step) * step
  // Fractions of a sine period do not usually land on the decimal grid.
  // Anchor at the opposite tab, including a manually chosen starting phase.
  if (o.quickCurve && o.type === 'fnSin' && snap) {
    const quarter = Math.PI / (2 * Math.abs(o.plot.w))
    const base = key === 'start' ? end : start
    const count = Math.round((x - base) / quarter)
    const target = base + count * quarter
    if (count && Math.abs(target - x) <= Math.min(quarter * .18, 6 * span / o.w)) value = target
  }
  if (key === 'start')
    value = x <= xMin ? xMin : Math.max(xMin, Math.min(end - gap, value))
  else value = x >= xMax ? xMax : Math.min(xMax, Math.max(start + gap, value))
  const rounded = value === xMin || value === xMax ? value : +value.toPrecision(14)
  const next = { ...o.plot, [key]: rounded }
  if (next.start < xMin || next.end > xMax || next.start >= next.end) return o.plot
  delete next[key === 'start' ? 'cutStart' : 'cutEnd']
  return next
}

export function graphTransform(o, index) {
  return { ...(o.plot.curves?.[index]?.transform ?? identity) }
}

// Use the same child frame for tapping, dragging and drawing. Passing -1
// addresses the original axes without a selected trace's affine transform.
export function mapGraphPoint(o, index, x, y) {
  const { xMin, xMax, yMin, yMax } = o.plot
  const frame = graphLocalFrame(o, index)
  const u = frame.x + (x - xMin) * frame.w / (xMax - xMin)
  const v = frame.y + (yMax - y) * frame.h / (yMax - yMin)
  const point = graphWorldFrame(o, { x: u, y: v, w: 0, h: 0 })
  return { x: point.x, y: point.y }
}

export function unmapGraphPoint(o, index, x, y) {
  const { xMin, xMax, yMin, yMax } = o.plot
  const frame = graphLocalFrame(o, index)
  const a = (o.angle ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  const dx = x - o.x - o.w / 2, dy = y - o.y - o.h / 2
  const u = c * dx + s * dy + o.w / 2 - frame.x
  const v = c * dy - s * dx + o.h / 2 - frame.y
  return { x: xMin + u * (xMax - xMin) / frame.w, y: yMax - v * (yMax - yMin) / frame.h }
}

// Scale the sampled window about mathematical zero, which can be outside the
// displayed axes. Positive y means up, whereas local canvas y increases down.
export function graphLocalFrame(o, index) {
  const { w, h, plot: { xMin, xMax, yMin, yMax } } = o
  const transform = o.plot.curves?.[index]?.transform
  if (!transform) return { x: 0, y: 0, w, h }
  const { x, y, sx, sy } = transform
  return {
    x: (x + (sx - 1) * xMin) * w / (xMax - xMin),
    y: ((1 - sy) * yMax - y) * h / (yMax - yMin),
    w: sx * w,
    h: sy * h,
  }
}

// The child inherits the parent's rotation about the parent's center. Canvas
// objects store their unrotated top-left and rotate about their own center.
export function graphWorldFrame(o, { x, y, w, h }) {
  const angle = o.angle ?? 0
  if (!angle) return { x: o.x + x, y: o.y + y, w, h, angle }
  const radians = angle * Math.PI / 180
  const c = Math.cos(radians), s = Math.sin(radians)
  const dx = x + (w - o.w) / 2, dy = y + (h - o.h) / 2
  return {
    x: o.x + (o.w - w) / 2 + c * dx - s * dy,
    y: o.y + (o.h - h) / 2 + s * dx + c * dy,
    w, h, angle,
  }
}

// curvePath caches by plot identity. Share the derived plot across repaints
// and sibling edits, but always take position and size from the live object.
const derived = new WeakMap()
const shared = ['xMin', 'xMax', 'yMin', 'yMax', 'xLabel', 'yLabel']

export function graphCurve(o, index) {
  const curve = o?.plot?.curves?.[index]
  if (!curve?.plot) return null
  let plot = derived.get(curve.plot)
  if (!plot || shared.some((key) => plot[key] !== o.plot[key])) {
    plot = { ...curve.plot, axes: false, ticks: false, numbers: false }
    for (const key of shared) plot[key] = o.plot[key]
    derived.set(curve.plot, plot)
  }
  const { cuts, ...base } = o
  const { transform, ...child } = curve
  if (transform) Object.assign(base, graphWorldFrame(o, graphLocalFrame(o, index)))
  return { ...base, ...child, plot }
}

export function addGraphCurve(parent, spec, stroke, sw) {
  if (!spec?.coeffs) throw Error('未知的函数曲线')
  const curve = { type: spec.type, stroke, sw, dash: 'solid', plot: defaultCurve(spec, parent) }
  return insertGraphCurve(parent, curve)
}

export function insertGraphCurve(parent, entry, source = parent) {
  const curves = parent.curves ?? []
  if (curves.length >= maxCurves) throw Error('每个坐标系最多添加 ' + maxCurves + ' 条曲线')
  return { ...parent, curves: [...curves, readGraphCurve(parent, entry, { source })] }
}

export function setGraphTransform(o, index, transform) {
  const curve = o.plot.curves?.[index]
  if (!curve?.plot) throw Error('找不到该曲线')
  const curves = o.plot.curves.slice()
  const next = { ...curve }
  const value = transform == null ? undefined : readTransform(transform)
  if (value) next.transform = value
  else delete next.transform
  curves[index] = next
  return { ...o.plot, curves }
}

export function editGraphCurve(parent, index, changes) {
  const curve = parent.curves?.[index]
  if (!curve?.plot) throw Error('找不到该曲线')
  const { stroke = curve.stroke, sw = curve.sw, dash = curve.dash, ...params } = changes
  const plot = { ...curve.plot, ...params }
  if (plot.markers === undefined) delete plot.markers
  if (plot.reference === undefined) delete plot.reference
  if ('start' in changes) delete plot.cutStart
  if ('end' in changes) delete plot.cutEnd
  const curves = parent.curves.slice()
  curves[index] = readGraphCurve(parent, { ...curve, stroke, sw, dash, plot }, { previous: curve })
  return { ...parent, curves }
}

export function trimGraphCurve(o, index, key, delta) {
  const curve = graphCurve(o, index)
  if (!curve || curve.type === 'fnPolyline' || curve.type === 'fnPiecewise') return o.plot
  const plot = trimPlot(curve, key, delta)
  return plot === curve.plot ? o.plot : editGraphCurve(o.plot, index, { [key]: plot[key] })
}
