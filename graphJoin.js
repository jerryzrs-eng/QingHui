import { isAxesOnly, isCurve, curvePresets } from './curves.js'
import { graphRange, insertGraphCurve } from './plot.js'
import { center, rotate } from './model.js'

// Use the grabbed point, not just intersecting bounding boxes. This also
// works when a rotated graph sits above another one in the stacking order.
export function joinTarget(objects, source, pointer, radius, currentId) {
  if (!isCurve(source.type) || source.groups.length) return
  return objects.findLast((o) => {
    if (!isAxesOnly(o.type) || o.locked || o.hidden || !o.opacity || o.groups.length) return false
    const p = rotate(pointer, center(o), -o.angle)
    const dx = Math.max(o.x - p.x, p.x - o.x - o.w, 0)
    const dy = Math.max(o.y - p.y, p.y - o.y - o.h, 0)
    return Math.hypot(dx, dy) <= radius * (currentId === o.id ? 1.5 : 1)
  })
}

export function joinCurve(axes, source) {
  const { type, plot, stroke, sw, dash } = source
  const spec = curvePresets.find((item) => item.type === type)
  const entry = { type, stroke, sw, dash, plot: {} }
  for (const key of ['start', 'end', 'cutStart', 'cutEnd', 'markers', 'features', 'asymptotes',
    'leftEnd', 'rightEnd', 'readout', 'reference', 'study', ...spec.coeffs.map((c) => c.key)])
    if (plot[key] !== undefined) entry.plot[key] = plot[key]
  // Legacy standalone cuts were saved in the original drawing window.
  if (source.cuts) entry.cuts = source.cuts.map((cut) => ({ range: graphRange(plot), ...cut }))
  return insertGraphCurve(axes.plot, entry, plot)
}

// A quiet tinted frame and a plus identify the target without adding
// labels or moving the selection handles. Only the preview is decorated.
export function drawJoinTarget(ctx, target, zoom) {
  const { x, y, w, h, angle } = target
  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.rotate(angle * Math.PI / 180)
  ctx.translate(-w / 2, -h / 2)
  ctx.fillStyle = '#209cff14'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#329bff'
  ctx.lineWidth = 2 / zoom
  ctx.setLineDash([7 / zoom, 4 / zoom])
  ctx.strokeRect(0, 0, w, h)
  ctx.setLineDash([])
  ctx.translate(w, 0)
  ctx.scale(1 / zoom, 1 / zoom)
  ctx.fillStyle = '#1474d5'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, 11, 0, 2 * Math.PI)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-5, 0)
  ctx.lineTo(5, 0)
  ctx.moveTo(0, -5)
  ctx.lineTo(0, 5)
  ctx.stroke()
  ctx.restore()
}
