import { markerPoint } from './curves.js'
import { graphCurve, graphLocalFrame, plotOrigin } from './plot.js'
import { erasedAt } from './cuts.js'

export const markerRadius = (curve) => 4.5 + curve.sw / 2

export function visibleMarker(ctx, curve, marker) {
  const p = markerPoint(curve, marker)
  if (!p || !curve.cuts?.length) return p
  // isPointInPath takes device coordinates even in a rotated canvas.
  ctx.save()
  ctx.resetTransform()
  const hidden = erasedAt(ctx, curve, p.x, p.y)
  ctx.restore()
  return hidden ? null : p
}

// The trace has its own local frame, but the two projections end on the
// parent's axes. Paint dots last so crossing strokes cannot cover them.
export function drawMarkers(ctx, o) {
  const shared = o.plot.curves
  if (!o.plot.markers?.length && !shared?.some((c) => c.plot.markers?.length)) return
  const origin = o.plot.axes && plotOrigin(o)
  const points = []
  function collect(curve, offset) {
    for (const marker of curve.plot.markers) {
      const p = visibleMarker(ctx, curve, marker)
      if (p) points.push({ x: p.x + offset.x, y: p.y + offset.y, marker, curve })
    }
  }
  if (shared) shared.forEach((entry, i) => {
    if (entry.plot.markers?.length) collect(graphCurve(o, i), graphLocalFrame(o, i))
  })
  else collect(o, { x: 0, y: 0 })
  ctx.save()
  if (origin) {
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * 0.82
    ctx.lineWidth = 1.5
    ctx.setLineDash([6, 5])
    for (const { x, y, curve, marker } of points) {
      if (marker.guides === false) continue
      ctx.strokeStyle = curve.stroke
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x, origin.y)
      ctx.moveTo(x, y)
      ctx.lineTo(origin.x, y)
      ctx.stroke()
    }
    ctx.globalAlpha = alpha
    ctx.setLineDash([])
  }
  for (const { x, y, curve } of points) {
    ctx.fillStyle = curve.stroke
    ctx.beginPath()
    ctx.arc(x, y, markerRadius(curve) - 1, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = '#102a485c'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.6
    ctx.stroke()
  }
  ctx.restore()
}
