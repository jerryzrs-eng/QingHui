import { curvePath, curvePresets } from './curves.js'
import { applyCuts } from './cuts.js'
import { graphCurve, graphLocalFrame, graphRange } from './plot.js'
import { check, record } from './validateValues.js'

const keys = spec => ['start', 'end', 'cutStart', 'cutEnd', ...spec.coeffs.map(c => c.key)]
const invalid = '无效的对比曲线'

// Keep the old formula and its coordinate transform, never a second board
// object. Moving the axes moves both traces; editing a child moves only it.
export function snapshotReference(owner, index = -1) {
  const item = index < 0 ? owner : owner.plot.curves?.[index]
  const spec = curvePresets.find(c => c.type === item?.type)
  check(spec, invalid)
  const { type, sw, stroke, dash, transform, cuts } = item
  const plot = {}
  for (const key of keys(spec)) if (item.plot[key] != null) plot[key] = item.plot[key]
  const range = graphRange(owner.plot)
  const entry = { type, sw, stroke, dash, plot }
  if (transform) entry.transform = { ...transform }
  if (cuts) entry.cuts = structuredClone(cuts).map(cut => ({ range, ...cut }))
  return { range, entry }
}

// Reuse the file reader's style, coefficient, interval, scale and mask limits.
// Check the closed set of fields *before* descending to forbid nested copies.
export function readReference(spec, value, readGraphCurve) {
  check(record(value) && Object.keys(value).every(k => k === 'range' || k === 'entry'), invalid)
  const { entry } = value
  check(record(entry) && entry.type === spec.type && record(entry.plot), invalid)
  const allowed = keys(spec)
  check(Object.keys(entry.plot).every(k => allowed.includes(k)), invalid)
  const range = graphRange(value.range)
  return { range, entry: readGraphCurve(range, entry) }
}

// Fit manual cut positions to the current window. Automatic ends follow the
// axes, but a manual end continues to refer to its original mathematical x.
const fitted = new WeakMap()
export function referenceCurve(owner, reference) {
  const { xMin, xMax, yMin, yMax } = owner.plot
  let frame = fitted.get(reference)
  if (!frame || frame.xMin !== xMin || frame.xMax !== xMax || frame.yMin !== yMin || frame.yMax !== yMax) {
    const { range, entry } = reference
    const raw = entry.plot
    const start = raw.cutStart ?? (raw.start === range.xMin ? xMin : raw.start)
    const end = raw.cutEnd ?? (raw.end === range.xMax ? xMax : raw.end)
    const plot = { ...raw, start: Math.max(xMin, start), end: Math.min(xMax, end) }
    frame = { xMin, xMax, yMin, yMax, curves: [{ ...entry, plot }] }
    fitted.set(reference, frame)
  }
  if (frame.curves[0].plot.start >= frame.curves[0].plot.end) return
  const graph = { ...owner, plot: frame }
  return { curve: graphCurve(graph, 0), offset: graphLocalFrame(graph, 0) }
}

function accent(hex) {
  const rgb = hex.length === 4 ? hex.slice(1).split('').map(x => x + x) : hex.slice(1).match(/../g)
  const [r,g,b] = rgb.map(v => parseInt(v,16))
  if (Math.max(r,g,b) < 145) return '#ba5c12'
  return r > b + 30 ? '#369be8' : '#f5a62b'
}

export function drawReferences(ctx, owner) {
  function draw(item) {
    const ref = item.plot.reference
    if (!ref) return
    const result = referenceCurve(owner, ref)
    if (!result) return
    const { curve, offset } = result
    ctx.save()
    ctx.translate(offset.x, offset.y)
    applyCuts(ctx, curve)
    ctx.strokeStyle = accent(item.stroke)
    ctx.globalAlpha *= 0.86
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(1.5, curve.sw * 0.85)
    const unit = Math.max(2.5, ctx.lineWidth)
    ctx.setLineDash([3.6 * unit, 2.8 * unit])
    ctx.stroke(curvePath(curve))
    ctx.restore()
  }
  if (owner.plot.curves) owner.plot.curves.forEach(draw)
  else draw(owner)
}
