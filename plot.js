import { curveParamError, isAxesOnly } from './curves.js'

const limit = 100000
const ends = [['start', 'xMin', 'cutStart'], ['end', 'xMax', 'cutEnd']]
const inWindow = (p, x) => Math.max(p.xMin, Math.min(p.xMax, x))

// Untrimmed ends fill the window. A manual cut stays at its mathematical x,
// even after a drag puts it exactly on (or beyond) the edge. Keep that value
// only while the visible endpoint alone would lose the distinction.
function fitCurve(current, next) {
  for (const [key, edge, cut] of ends) {
    const fixed = current[cut] ?? (current[key] !== current[edge] ? current[key] : null)
    next[key] = fixed == null ? next[edge] : inWindow(next, fixed)
    if (fixed != null && (fixed <= next.xMin || fixed >= next.xMax)) next[cut] = fixed
    else delete next[cut]
  }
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
  if (!isAxesOnly(o.type)) fitCurve(plot, next)
  return {
    plot: next,
    snapped: !!snap && left === snap.u * spanX && top === snap.v * spanY,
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
  return {
    ...plot, start: xMin, end: xMax,
    ...Object.fromEntries(spec.coeffs.map((p) => [p.key, p.default])),
  }
}

// Rebuild only known fields. The file loader and interactive edits enforce the
// same limits, including bounds that involve more than one property.
export function readPlot(spec, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw Error('缺少函数曲线设置')
  const plot = {}
  const axesOnly = isAxesOnly(spec.type)
  const range = ['xMin', 'xMax', 'yMin', 'yMax']
  if (!axesOnly) range.push('start', 'end')
  for (const key of range) {
    const v = source[key]
    if (!Number.isFinite(v) || Math.abs(v) > limit) throw Error('坐标范围请设在 ±100000 以内')
    plot[key] = v
  }
  const { xMin, xMax, yMin, yMax, start, end } = plot
  if (xMax - xMin < 0.001 - 1e-11 || yMax - yMin < 0.001 - 1e-11)
    throw Error('上限应比下限至少大 0.001')
  if (!axesOnly) {
    for (const [key, , cut] of ends) {
      const x = source[cut]
      if (x === undefined) continue
      if (!Number.isFinite(x) || Math.abs(x) > limit || (x > xMin && x < xMax) || inWindow(plot, x) !== plot[key])
        throw Error('无效的曲线截断位置')
      plot[cut] = x
    }
    // Both tabs may meet at an edge only if the entire cut is out of view.
    const outside = plot.cutStart >= xMax || plot.cutEnd <= xMin
    const reversed = plot.cutStart != null && plot.cutEnd != null && plot.cutStart >= plot.cutEnd
    if (start < xMin || end > xMax || start > end || (start === end && !outside) || reversed)
      throw Error('截断起点应小于终点，两者都要在横轴范围内')
  }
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
  if (axesOnly) {
    if (!plot.axes || typeof source.labels !== 'boolean' || !['O', '0', 'none'].includes(source.origin))
      throw Error('无效的直角坐标系设置')
    return { ...plot, labels: source.labels, origin: source.origin }
  }
  for (const { key } of spec.coeffs) plot[key] = source[key]
  const problem = curveParamError(spec.type, plot)
  if (problem) throw Error(problem)
  return plot
}

export function changePlot(spec, current, changes) {
  const p = { ...current, ...changes }
  if (!isAxesOnly(spec.type) && (p.xMin !== current.xMin || p.xMax !== current.xMax)) {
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
