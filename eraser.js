import { capsule, center, inkBounds, render, rotate } from './model.js'

// Reuse a small strip aligned with the pointer movement. Rendering the actual
// object catches thin strokes, dashed lines, text overflow, holes and prior
// erasures without allocating an image-sized surface or sampling the board.
let probe
function touches(o, a, b, r) {
  if (!probe) {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 64
    probe = canvas.getContext('2d', { willReadFrequently: true })
  }
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  const sx = Math.min(32 / r, 512 / (length + 2 * r))
  const width = Math.ceil(sx * (length + 2 * r))
  probe.clearRect(0, 0, width, 64)
  probe.save()
  probe.scale(sx, 32 / r)
  probe.translate(r, r)
  probe.clip(capsule(0, 0, length, 0, r))
  probe.rotate(-Math.atan2(dy, dx))
  probe.translate(-a.x, -a.y)
  render(probe, { objects: [o] })
  probe.restore()
  const pixels = probe.getImageData(0, 0, width, 64).data
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) return true
  return false
}

function localPoint(o, p) {
  const q = rotate(p, center(o), -o.angle)
  const x = q.x - o.x, y = q.y - o.y
  return [o.flipX ? o.w - x : x, !!o.flipX !== !!o.flipY ? o.h - y : y]
}

function addPoint(points, p) {
  const a = points.at(-2), b = points.at(-1)
  if (a) {
    const dx = p[0] - a[0], dy = p[1] - a[1]
    const t = (b[0] - a[0]) * dx + (b[1] - a[1]) * dy
    const cross = (b[0] - a[0]) * dy - (b[1] - a[1]) * dx
    // Join collinear samples but keep corners and changes of direction.
    if (t >= 0 && t <= dx * dx + dy * dy && Math.abs(cross) < 1e-6 && (dx || dy))
      return [...points.slice(0, -1), p]
  }
  return [...points, p]
}

// One gesture owns one snapshot. No source object is mutated, so cancelling
// needs only the original array and mouseup commits a single history entry.
export function createEraser(objects, mode, radius, nearby = objects) {
  const pixel = mode === 'pixel'
  const candidates = new Map()
  for (const o of nearby) {
    if (o.hidden || o.locked || !o.opacity || (pixel && ['image', 'text'].includes(o.type))) continue
    const { x, y, w, h } = inkBounds(o)
    const pad = radius + o.sw + (o.arrowSize ?? 16)
    candidates.set(o.id, { source: o, left: x - pad, top: y - pad, right: x + w + pad, bottom: y + h + pad })
  }
  let last, current = objects
  return (p) => {
    const a = last || p
    if (last && p.x === a.x && p.y === a.y) return current
    const next = []
    for (const o of current) {
      const c = candidates.get(o.id)
      if (
        !c || Math.max(a.x, p.x) < c.left || Math.min(a.x, p.x) > c.right ||
        Math.max(a.y, p.y) < c.top || Math.min(a.y, p.y) > c.bottom ||
        !touches(c.source, a, p, radius)
      ) {
        next.push(o)
        continue
      }
      if (!pixel) continue
      const cuts = o.cuts?.slice() || []
      const points = last && c.end === last ? cuts.pop().points : last ? [localPoint(o, a)] : []
      cuts.push({ w: o.w, h: o.h, r: radius, points: addPoint(points, localPoint(o, p)) })
      c.end = p
      next.push({ ...o, cuts })
    }
    last = p
    current = next
    return current
  }
}
