import { paint, unit } from './model.js'
import { paintedRect } from './infinite.js'

function loop(points) {
  const path = new Path2D()
  for (const p of points) path.lineTo(p.x, p.y)
  path.closePath()
  return path
}

export function drawLasso(ctx, points, zoom) {
  if (points.length < 2) return
  const path = loop(points)
  ctx.save()
  ctx.fillStyle = '#3096ff26'
  ctx.fill(path, 'evenodd')
  // The alternating light and blue segments work on either paper color.
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ffffffde'
  ctx.lineWidth = 3 / zoom
  ctx.stroke(path)
  ctx.strokeStyle = '#1870ed'
  ctx.lineWidth = 2 / zoom
  ctx.setLineDash([7 / zoom, 5 / zoom])
  ctx.stroke(path)
  ctx.restore()
}

// A short pen stroke far from the lasso boundary needs no rasterization.
// Count crossings of the rightward ray from the top-left corner. If an
// edge could enter the object, defer to the actual ink test below.
function classify(edges, { x, y, w, h }) {
  let inside = false
  for (const edge of edges) {
    if (edge.bottom < y || edge.top > y + h || edge.right < x) continue
    if (edge.left <= x + w) return null
    if (edge.top <= y && edge.bottom > y) inside = !inside
  }
  return inside
}

// Test the actual ink, including rotation, text overflow, transparency and
// eraser holes. One bounded scratch surface suffices even on infinite pages.
const side = 112
let probe
function mostlyInside(o, rect, path, zoom) {
  if (!probe) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    probe = canvas.getContext('2d', { willReadFrequently: true })
  }
  const { x, y, w, h } = rect
  const extent = Math.max(w, h)
  const scale = Math.min(side - 4, Math.max(16, extent * zoom * 1.5)) / extent
  const width = Math.ceil(w * scale) + 4, height = Math.ceil(h * scale) + 4
  probe.clearRect(0, 0, width, height)
  probe.save()
  probe.setTransform(scale, 0, 0, scale, 2 - x * scale, 2 - y * scale)
  paint(probe, o)
  // Color the original alpha mask white inside the loop and black outside,
  // so one readback yields both the enclosed ink and the object's total ink.
  probe.globalCompositeOperation = 'source-atop'
  probe.fillStyle = '#000'
  probe.fillRect(x - 2 / scale, y - 2 / scale, width / scale, height / scale)
  probe.fillStyle = '#fff'
  probe.fill(path, 'evenodd')
  probe.restore()
  const data = probe.getImageData(0, 0, width, height).data
  let total = 0, inside = 0
  for (let i = 0; i < data.length; i += 4) {
    total += data[i + 3]
    inside += data[i] * data[i + 3]
  }
  return total > 0 && inside >= total * 255 * 0.6
}

export function lassoUnits(objects, points, zoom) {
  if (points.length < 3) return []
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y } of points) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  if (Math.min(right - left, bottom - top) * zoom < 3) return []
  const path = loop(points), ids = new Set()
  const edges = points.map((b, i) => {
    const a = points.at(i - 1)
    return {
      left: Math.min(a.x, b.x), right: Math.max(a.x, b.x),
      top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y),
    }
  })
  for (const o of objects) {
    if (o.hidden || o.locked || !o.opacity || ids.has(unit(o))) continue
    const rect = paintedRect(o)
    if (rect.x > right || rect.y > bottom || rect.x + rect.w < left || rect.y + rect.h < top) continue
    const inside = classify(edges, rect)
    if (inside === false) continue
    if (inside && o.type === 'pen' && !o.cuts?.length && o.sw && o.stroke !== 'none') {
      ids.add(unit(o))
      continue
    }
    if (mostlyInside(o, rect, path, zoom)) ids.add(unit(o))
  }
  return [...ids]
}
