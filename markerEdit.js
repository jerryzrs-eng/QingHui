import { nearestMarker } from './curves.js'
import { visibleMarker, markerRadius } from './curveMarkers.js'
import { center, rotate, meta } from './model.js'
import { editGraphCurve, changePlot } from './plot.js'

function local(curve, pointer) {
  const p = rotate(pointer, center(curve), -curve.angle)
  return { x: p.x - curve.x, y: p.y - curve.y }
}

export function pickMarker(ctx, curve, pointer, radius) {
  const p = local(curve, pointer)
  const markers = curve.plot.markers || []
  let index = -1, best = Math.max(radius, markerRadius(curve))
  markers.forEach((marker, i) => {
    const screen = visibleMarker(ctx, curve, marker)
    if (!screen) return
    const d = Math.hypot(screen.x - p.x, screen.y - p.y)
    if (d <= best) {
      index = i
      best = d
    }
  })
  return index
}

export function markerAt(ctx, curve, pointer, radius = Infinity) {
  const p = local(curve, pointer)
  const hit = nearestMarker(curve, p.x, p.y)
  if (!hit || hit.distance > Math.max(radius, curve.sw / 2)) return null
  return visibleMarker(ctx, curve, hit.marker) ? hit.marker : null
}

// Always derive a preview from the original curve so a drag is one edit
// and a second finger can cancel it without touching the undo stack.
export function editMarker(owner, index, curve, slot, value) {
  const markers = [...(curve.plot.markers || [])]
  if (value) markers[slot] = value
  else markers.splice(slot, 1)
  const change = { markers: markers.length ? markers : undefined }
  const plot = index < 0 ? changePlot(meta(owner.type), owner.plot, change)
    : editGraphCurve(owner.plot, index, change)
  return { ...owner, plot }
}
