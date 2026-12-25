import { axesPreset, curveParamError, curvePresets, isAxesOnly } from './curves.js'

const limit = 100000
const maxCurves = 128
const ends = [['start', 'xMin', 'cutStart'], ['end', 'xMax', 'cutEnd']]
const inWindow = (p, x) => Math.max(p.xMin, Math.min(p.xMax, x))
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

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
    const plot = { ...curve.plot }
    fitCurve(curve.plot, plot, current, next)
    return { ...curve, plot }
  })
}

// The inspector shows the user's cut, even if its tab is parked at an edge.
// If the whole segment is out of view, the untrimmed side has no visible end.
export function plotNumber(p, key) {
  let value = p[key]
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

// Store only the coefficients and trim. The window belongs to the axes.
function readCurve(spec, source, frame) {
  const { xMin, xMax } = frame
  const start = coordinate(source.start), end = coordinate(source.end)
  const plot = { start, end }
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
  const problem = curveParamError(spec.type, { xMin, xMax, ...plot })
  if (problem) throw Error(problem)
  return plot
}

function readGraphCurve(frame, curve) {
  if (!record(curve) || !record(curve.plot)) throw Error('无效的函数曲线设置')
  const { type, stroke, sw, dash } = curve
  const spec = curvePresets.find((item) => item.type === type)
  if (!spec) throw Error('未知的函数曲线')
  if (typeof stroke !== 'string' || !/^#(?:[a-f\d]{6}|[a-f\d]{3}|[a-f\d]{8})$/i.test(stroke))
    throw Error('无效的曲线颜色')
  if (!Number.isFinite(sw) || sw < 1 || sw > 500 || !['solid', 'dash', 'dot'].includes(dash))
    throw Error('无效的曲线线条设置')
  const plot = readCurve(spec, curve.plot, frame)
  const result = { type, stroke, sw, dash, plot }
  if (Object.keys(curve).some((k) => !Object.hasOwn(result, k)) ||
      Object.keys(curve.plot).some((k) => !Object.hasOwn(plot, k)))
    throw Error('无效的曲线属性')
  return result
}

// Rebuild only known fields. The file loader and interactive edits enforce the
// same limits, including bounds that involve more than one property.
export function readPlot(spec, source) {
  if (!record(source)) throw Error('缺少函数曲线设置')
  const plot = {}
  for (const key of ['xMin', 'xMax', 'yMin', 'yMax']) plot[key] = coordinate(source[key])
  const { xMin, xMax, yMin, yMax } = plot
  if (xMax - xMin < 0.001 - 1e-11 || yMax - yMin < 0.001 - 1e-11)
    throw Error('上限应比下限至少大 0.001')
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
    if ('curves' in source) throw Error('函数曲线不能嵌套')
    return { ...plot, ...readCurve(spec, source, plot) }
  }
  if (!plot.axes || typeof source.labels !== 'boolean' || !['O', '0', 'none'].includes(source.origin))
    throw Error('无效的直角坐标系设置')
  plot.labels = source.labels
  plot.origin = source.origin
  if (source.curves !== undefined) {
    if (!Array.isArray(source.curves)) throw Error('无效的曲线列表')
    if (source.curves.length > maxCurves) throw Error('每个坐标系最多添加 ' + maxCurves + ' 条曲线')
    plot.curves = Array.from(source.curves, (curve) => readGraphCurve(plot, curve))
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
  return readPlot(spec, p)
}

export function trimPlot(o, key, delta) {
  const { xMin, xMax, start, end } = o.plot
  const span = xMax - xMin
  const gap = span / 100000
  // Snap to a useful fraction of the visible range. The numeric fields can
  // still address arbitrary values, including an interval smaller than a pixel.
  const step = 10 ** Math.floor(Math.log10(span / 100))
  const x = o.plot[key] + (delta / o.w) * span
  let value = Math.round(x / step) * step
  if (key === 'start')
    value = x <= xMin ? xMin : Math.max(xMin, Math.min(end - gap, value))
  else value = x >= xMax ? xMax : Math.min(xMax, Math.max(start + gap, value))
  const rounded = value === xMin || value === xMax ? value : +value.toPrecision(14)
  const next = { ...o.plot, [key]: rounded }
  if (next.start < xMin || next.end > xMax || next.start >= next.end) return o.plot
  delete next[key === 'start' ? 'cutStart' : 'cutEnd']
  return next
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
  return { ...o, ...curve, plot }
}

export function addGraphCurve(parent, spec, stroke, sw) {
  if (!spec?.coeffs) throw Error('未知的函数曲线')
  const curve = { type: spec.type, stroke, sw, dash: 'solid', plot: defaultCurve(spec, parent) }
  return readPlot(axesPreset, { ...parent, curves: [...(parent.curves ?? []), curve] })
}

export function editGraphCurve(parent, index, changes) {
  const curve = parent.curves?.[index]
  if (!curve?.plot) throw Error('找不到该曲线')
  const { stroke = curve.stroke, sw = curve.sw, dash = curve.dash, ...params } = changes
  const plot = { ...curve.plot, ...params }
  if ('start' in changes) delete plot.cutStart
  if ('end' in changes) delete plot.cutEnd
  const curves = parent.curves.slice()
  curves[index] = readGraphCurve(parent, { type: curve.type, stroke, sw, dash, plot })
  return { ...parent, curves }
}

export function trimGraphCurve(o, index, key, delta) {
  const curve = graphCurve(o, index)
  if (!curve) return o.plot
  const plot = trimPlot(curve, key, delta)
  return plot === curve.plot ? o.plot : editGraphCurve(o.plot, index, { [key]: plot[key] })
}
