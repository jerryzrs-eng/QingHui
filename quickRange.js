import { graphRange, graphWorldFrame } from './plot.js'

// The drag rectangle fixes the scale of a free-standing quick curve. Keep
// that original window as a minimum so lowering the amplitude also brings
// the handles back. Shared graphs and visible axes have fixed domains.
export function fitQuickCurve(o, plot = o.plot) {
  if (!o.quickCurve || plot.axes || plot.cutStart != null || plot.cutEnd != null) {
    const next = { ...o, plot }
    delete next.quickRange
    return next
  }
  const base = o.quickRange || graphRange(o.plot)
  const old = o.plot, { a, b, h, k } = plot
  const width = base.xMax - base.xMin, height = base.yMax - base.yMin
  let { xMin, xMax, yMin, yMax } = base
  const includeY = (v) => {
    yMin = Math.min(yMin, v - height * .04)
    yMax = Math.max(yMax, v + height * .04)
  }
  let start = plot.start, end = plot.end
  if (o.type === 'fnSin') {
    includeY(k - Math.abs(a))
    includeY(k + Math.abs(a))
  } else {
    // A pole has no finite y at its center. Keep enough of both arms in
    // view to manipulate them, without ever evaluating at the singularity.
    const conic = o.type === 'fnHyperbola'
    const reciprocal = o.type === 'fnReciprocal'
    const span = reciprocal ? Math.sqrt(Math.abs(a) * width / height) : 0
    const reach = Math.max(width * .05, conic ? 1.4 * a : span * 1.5)
    xMin = Math.min(xMin, h - reach)
    xMax = Math.max(xMax, h + reach)
    if (start === old.xMin && plot.cutStart == null) start = xMin
    else xMin = Math.min(xMin, start)
    if (end === old.xMax && plot.cutEnd == null) end = xMax
    else xMax = Math.max(xMax, end)
    if (conic || reciprocal) {
      const far = Math.max(Math.abs(end - h), Math.abs(start - h))
      const room = conic ? b * Math.max(1.4, Math.sqrt(Math.max(0, (far / a) ** 2 - 1)))
        : 1.5 * span * height / width
      includeY(k - room)
      includeY(k + room)
    } else {
      includeY(k)
      includeY(k + a * (start - h) ** 2)
      includeY(k + a * (end - h) ** 2)
    }
  }
  const next = { ...o, plot }
  if (xMin === base.xMin && xMax === base.xMax && yMin === base.yMin && yMax === base.yMax)
    delete next.quickRange
  else next.quickRange = base
  if (xMin === old.xMin && xMax === old.xMax && yMin === old.yMin && yMax === old.yMax) return next
  const range = graphRange({ xMin, xMax, yMin, yMax })
  const sx = o.w / (old.xMax - old.xMin), sy = o.h / (old.yMax - old.yMin)
  const frame = graphWorldFrame(o, {
    x: (xMin - old.xMin) * sx, y: (old.yMax - yMax) * sy,
    w: (xMax - xMin) * sx, h: (yMax - yMin) * sy,
  })
  if (frame.w < .01 || frame.h < .01 || Object.values(frame).some((n) => !Number.isFinite(n) || Math.abs(n) > 1e7))
    throw Error('曲线范围过大，请缩小参数')
  if (o.cuts?.length) next.cuts = o.cuts.map((cut) => cut.range ? cut : { ...cut, range: graphRange(old) })
  return Object.assign(next, frame, { plot: { ...plot, ...range, start, end } })
}
