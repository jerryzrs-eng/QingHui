import { capsule, center, inkBounds, inkPadding, meta, render, rotate } from './model.js'
import { graphCurve, graphRange } from './plot.js'
import { removeTrace } from './studyData.js'

// Reuse a small strip aligned with the pointer movement. Rendering the actual
// object catches thin strokes, dashed lines, text overflow, holes and prior
// erasures without allocating an image-sized surface or sampling the board.
let probe
function touches({ source, index }, a, b, r, ordered) {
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
  // Two antialiased clips can leave a fringe where a previous erasure
  // exactly fits this tap. Inset just the clip, keeping the same probe
  // resolution for comparing masked and unmasked traces at intersections.
  const inset = index !== undefined && source.cuts?.length ? 2 * r / 32 : 0
  probe.clip(capsule(0, 0, length, 0, r - inset))
  probe.rotate(-Math.atan2(dy, dx))
  probe.translate(-a.x, -a.y)
  render(probe, { objects: [source] })
  probe.restore()
  const pixels = probe.getImageData(0, 0, width, 64).data
  let first = Infinity
  for (let i = 3; i < pixels.length; i += 4) {
    if (!pixels[i]) continue
    if (!ordered) return 0
    // A fast move can cross several traces in one event. Find where the
    // leading edge of the round brush reached this pixel. For a tap, prefer
    // the stroke nearest the pointer, even if a neighbour is within reach.
    const x = ((i >> 2) % width + 0.5) / sx - r
    const y = (Math.floor(i / (4 * width)) + 0.5) * r / 32 - r
    const distance = length ? x - Math.sqrt(r * r - y * y) : Math.hypot(x, y)
    if (distance <= (length ? 0 : r / 32)) return 0
    first = Math.min(first, distance)
  }
  return first
}

function candidate(source, radius, index) {
  // Projection dashes are an annotation, never a second eraser target.
  if (source.plot?.markers?.length || source.plot?.readout || source.plot?.reference || source.plot?.study)
    source = { ...source, eraseProbe: true }
  const { x, y, w, h } = inkBounds(source, index !== undefined)
  const pad = radius + inkPadding(source)
  return { source, index, left: x - pad, top: y - pad, right: x + w + pad, bottom: y + h + pad }
}

function firstHit(list, a, b, radius) {
  let hit, first = Infinity
  // Reverse paint order breaks ties at intersections.
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i]
    if (Math.max(a.x, b.x) < c.left || Math.min(a.x, b.x) > c.right ||
        Math.max(a.y, b.y) < c.top || Math.min(a.y, b.y) > c.bottom) continue
    const distance = touches(c, a, b, radius, list.length > 1)
    if (distance < first) {
      hit = c
      first = distance
      if (!first) break
    }
  }
  return hit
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

function erasePixels(item, c, last, p, radius) {
  const o = c.source
  const cuts = item.cuts?.slice() || []
  const points = last && c.end === last ? cuts.pop().points : last ? [localPoint(o, last)] : []
  const cut = { w: o.w, h: o.h, r: radius, points: addPoint(points, localPoint(o, p)) }
  if (c.index !== undefined) cut.range = graphRange(o.plot)
  cuts.push(cut)
  c.end = p
  return { ...item, cuts }
}

// One gesture owns one snapshot. No source object is mutated, so cancelling
// needs only the original array and mouseup commits a single history entry.
export function createEraser(objects, mode, radius, nearby = objects) {
  const pixel = mode === 'pixel'
  const candidates = new Map(), covers = []
  for (const o of nearby) {
    if (o.hidden || !o.opacity) continue
    if (o.cover) {
      if (o.revealed) continue
      covers.push(candidate(o, radius))
      if (pixel) continue
    }
    if (o.locked || (pixel && ['image', 'text'].includes(o.type))) continue
    if (pixel && (o.math || o.physics || (meta(o.type)?.category === '物理' && meta(o.type).params.length))) continue
    // Curves can extend beyond the axes. Probe each in its own world frame.
    const curves = o.plot?.curves
    if (pixel && o.plot?.lab && !curves?.length) continue
    candidates.set(o.id, curves?.length
      ? curves.map((_, i) => candidate(graphCurve(o, i), radius, i))
      : [candidate(o, radius)])
  }
  const order = covers.length && new Map(objects.map((o,i) => [o.id,i]))
  let last, current = objects
  return (p) => {
    const a = last || p
    if (last && p.x === a.x && p.y === a.y) return current
    // Do not punch a hole in the answer when wiping a note on its cover.
    // Keep the original stacking order for the entire gesture, even when
    // the object eraser has already removed the cover on the first sample.
    const shield = covers.findLast(c => firstHit([c], a, p, radius))
    const threshold = shield && order.get(shield.source.id)
    const next = []
    for (const o of current) {
      const list = (!shield || order.get(o.id) >= threshold) && candidates.get(o.id)
      const c = list && firstHit(list, a, p, radius)
      if (!c) {
        next.push(o)
        continue
      }
      if (c.index === undefined) {
        if (pixel) next.push(erasePixels(o, c, last, p, radius))
        continue
      }
      // Lock this gesture to one curve per graph. Removing the last trace
      // must never expose the axes to the remainder of the same drag.
      const curves = pixel ? o.plot.curves.slice() : removeTrace(o.plot.curves, c.index)
      if (pixel) {
        if (list.length > 1) candidates.set(o.id, [c])
        curves[c.index] = erasePixels(curves[c.index], c, last, p, radius)
      } else {
        candidates.delete(o.id)
      }
      const plot = { ...o.plot, curves }
      if (!curves.length) delete plot.curves
      next.push({ ...o, plot })
    }
    last = p
    current = next
    return current
  }
}
