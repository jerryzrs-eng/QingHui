import { curveBounds } from './curves.js'
import { withoutPeer } from './studyData.js'
import { graphCurve, graphTransform, graphWorldFrame, setGraphTransform, insertGraphCurve } from './plot.js'
import { rotate } from './model.js'

// The full sampling window can be much larger than the drawn branch. Wrap
// only the ink, leaving a screen-sized grip even for a horizontal line.
export function curveBox(curve, zoom, whiteboard) {
  const r = curveBounds(curve) || { x: 0, y: 0, w: curve.w, h: curve.h }
  const gap = (whiteboard ? 15 : 7) / zoom + curve.sw / 2
  const w = Math.max(34 / zoom, r.w + 2 * gap)
  const h = Math.max(34 / zoom, r.h + 2 * gap)
  return graphWorldFrame(curve, { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h })
}

// Use the gesture's starting transform for every preview, avoiding drift.
export function moveCurve(o, index, dx, dy) {
  const delta = rotate({ x: dx, y: dy }, { x: 0, y: 0 }, -o.angle)
  const t = graphTransform(o, index)
  t.x += delta.x * (o.plot.xMax - o.plot.xMin) / o.w
  t.y -= delta.y * (o.plot.yMax - o.plot.yMin) / o.h
  return setGraphTransform(o, index, t)
}

export function resizeCurve(o, index, handle, dx, dy, proportional) {
  const curve = graphCurve(o, index)
  const r = curveBounds(curve)
  if (!r) return o.plot
  const delta = rotate({ x: dx, y: dy }, { x: 0, y: 0 }, -o.angle)
  const u = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const v = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const t = graphTransform(o, index)
  const { xMin, xMax, yMin, yMax } = o.plot
  // Anchor the opposite end in formula coordinates. Stroke width and
  // selection padding don't grow with the curve.
  const ax = xMin + (r.x + r.w * (1 - u) / 2) * (xMax - xMin) / curve.w
  const ay = yMax - (r.y + r.h * (1 - v) / 2) * (yMax - yMin) / curve.h
  const w = u * r.w, h = v * r.h
  let fx = w ? 1 + delta.x / w : 1
  let fy = h ? 1 + delta.y / h : 1
  if (proportional && (w || h)) fx = fy = 1 + (w * delta.x + h * delta.y) / (w * w + h * h)
  const sx = Math.max(0.001, Math.min(1000, t.sx * fx))
  const sy = Math.max(0.001, Math.min(1000, t.sy * fy))
  return setGraphTransform(o, index, {
    x: t.x + ax * (t.sx - sx), y: t.y + ay * (t.sy - sy), sx, sy,
  })
}

// Copy only one function and the range needed for cross-graph pasting.
export function copyCurve(o, index) {
  const { xMin, xMax, curves } = o.plot
  const entry = structuredClone(curves[index])
  return { owner: o.id, entry, range: { xMin, xMax }, peer: curves[entry.plot.study?.other] }
}

export function appendCurve(o, copy, offset = 0) {
  const entry = copy.entry
  const study = entry.plot.study
  const independent = study?.other != null && (copy.owner !== o.id || !copy.peer || copy.peer !== o.plot.curves?.[study.other])
  const plot = insertGraphCurve(o.plot, independent
    ? { ...entry, plot: { ...entry.plot, study: withoutPeer(study) } } : entry, copy.range)
  if (!offset) return plot
  return moveCurve({ ...o, plot }, plot.curves.length - 1, offset, offset * 0.65)
}
