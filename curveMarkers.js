import { markerPoint, curveEndpoints, nearestMarker } from './curves.js'
import { drawReadouts } from './graphReadout.js'
import { graphCurve, graphLocalFrame, plotOrigin } from './plot.js'
import { erasedAt } from './cuts.js'

export const markerRadius = (curve) => 4.5 + curve.sw / 2

export function visibleMarker(ctx, curve, marker) {
  return visiblePoint(ctx, curve, markerPoint(curve, marker))
}

function visiblePoint(ctx, curve, p) {
  if (!p || !curve.cuts?.length) return p
  // isPointInPath takes device coordinates even in a rotated canvas.
  ctx.save()
  ctx.resetTransform()
  const hidden = erasedAt(ctx, curve, p.x, p.y)
  ctx.restore()
  return hidden ? null : p
}

// Give immediate feedback when readings are enabled before the teacher
// has marked a point. This sample never becomes a saved or draggable marker.
function temporaryPoint(ctx, curve) {
  const { start, end } = curve.plot
  if (!(start < end)) return
  for (const t of [.625, .5, .375, .75, .25]) {
    const point = visibleMarker(ctx, curve, { x: start + t * (end - start) })
    if (point) return point
  }
  // For a small visible arc, use the existing branch-aware projection.
  return visiblePoint(ctx, curve, nearestMarker(curve, curve.w / 2, curve.h / 2))
}

// The trace has its own local frame, but the two projections end on the
// parent's axes. Paint dots last so crossing strokes cannot cover them.
export function drawMarkers(ctx, o) {
  const shared = o.plot.curves
  const enabled = c => c.plot.markers?.length || c.plot.readout
  if (!enabled(o) && !shared?.some(enabled)) return
  const origin = o.plot.axes && plotOrigin(o)
  const points = []
  function collect(curve, offset) {
    const add = (p, marker = null) => {
      if (p) points.push({ x: p.x + offset.x, y: p.y + offset.y, marker, curve, offset })
    }
    const count = points.length
    const { plot } = curve
    for (const marker of plot.markers || []) add(visibleMarker(ctx, curve, marker), marker)
    if (!plot.readout) return
    if (curve.type === 'fnPolyline') {
      const { xMin, xMax, yMin, yMax } = plot
      for (const [u,v] of plot.nodes) {
        if (u < xMin || u > xMax || v < yMin || v > yMax) continue
        const x = (u - xMin) * curve.w / (xMax - xMin)
        const y = (yMax - v) * curve.h / (yMax - yMin)
        add(visiblePoint(ctx, curve, { x, y }))
      }
      return
    }
    for (const p of curveEndpoints(curve)) add(visiblePoint(ctx, curve, p))
    if (points.length === count) add(temporaryPoint(ctx, curve), { guides: false })
  }
  if (shared) shared.forEach((entry, i) => {
    if (enabled(entry)) collect(graphCurve(o, i), graphLocalFrame(o, i))
  })
  else collect(o, { x: 0, y: 0 })
  ctx.save()
  if (origin) {
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * 0.82
    ctx.lineWidth = 1.5
    ctx.setLineDash([6, 5])
    for (const { x, y, curve, marker } of points) {
      if (!marker || marker.guides === false) continue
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
  for (const { x, y, curve, marker } of points) {
    if (!marker) continue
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
  drawReadouts(ctx, o, points, origin)
  ctx.restore()
}
