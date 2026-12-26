import { snapPoint } from './angles.js'

function lineFrom(base, start, end) {
  const w = Math.max(0.01, Math.abs(end.x - start.x))
  const h = Math.max(0.01, Math.abs(end.y - start.y))
  const flipX = end.x < start.x
  return { ...base, type: 'line', w, h,
    x: (start.x + end.x - w) / 2, y: (start.y + end.y - h) / 2,
    flipX, flipY: flipX !== (end.y < start.y) }
}

// Always measure from the original paused stroke. Repeated pointer moves
// must not accumulate rounding or snap offsets from the previous frame.
export function refineInk(shape, dx, dy, zoom, snap, shift, pen) {
  const [u, v] = pen.points.at(-1)
  const x = pen.x + u * pen.w, y = pen.y + v * pen.h
  const end = { x: x + dx / zoom, y: y + dy / zoom }
  if (shape.type === 'line') {
    const [a, b] = pen.points[0]
    const start = { x: pen.x + a * pen.w, y: pen.y + b * pen.h }
    return lineFrom(shape, start, snapPoint(start, end, zoom, snap, shift))
  }

  const cx = shape.x + shape.w / 2, cy = shape.y + shape.h / 2
  const min = 12 / zoom
  let w, h
  if (shift || (shape.type === 'ellipse' && shape.w === shape.h)) {
    const radius = Math.hypot(x - cx, y - cy)
    if (radius * zoom < 1) return shape
    const scale = Math.max(min / Math.min(shape.w, shape.h), Math.hypot(end.x - cx, end.y - cy) / radius)
    w = shape.w * scale
    h = shape.h * scale
  } else {
    // Scale along local axes. Near an edge midpoint, lock the tangential
    // axis so a few pixels of jitter cannot stretch the other dimension.
    const angle = shape.angle * Math.PI / 180
    const c = Math.cos(angle), s = Math.sin(angle)
    function stretch(size, ax, ay) {
      const initial = (x - cx) * ax + (y - cy) * ay
      if (Math.abs(initial) < 0.2 * size) return size
      const current = (end.x - cx) * ax + (end.y - cy) * ay
      return Math.max(min, size * Math.abs(current / initial))
    }
    w = stretch(shape.w, c, s)
    h = stretch(shape.h, -s, c)
  }
  return { ...shape, w, h, x: cx - w / 2, y: cy - h / 2 }
}

// Work in screen pixels so a change of zoom doesn't change what counts
// as handwriting. The preview must leave the live pen samples intact.
export function recognizeInk(o, zoom, snap = true) {
  if (o.type !== 'pen' || !(zoom > 0) || o.points.length < 2 || o.angle || o.cuts) return null
  const { points, ...base } = o
  const w = o.w * zoom, h = o.h * zoom
  const first = points[0], last = points.at(-1)
  const dx = (last[0] - first[0]) * w, dy = (last[1] - first[1]) * h
  const chord = Math.hypot(dx, dy)
  const thickness = o.sw * zoom
  base.fill = 'none'

  if (chord >= Math.max(40, thickness * 4)) {
    const tolerance = Math.max(4, Math.min(16, chord * 0.04))
    let furthest = 0, error = 0
    for (const [u, v] of points) {
      const x = (u - first[0]) * w, y = (v - first[1]) * h
      const along = (x * dx + y * dy) / chord
      const across = (x * dy - y * dx) / chord
      // Reject backtracking even on an otherwise perfectly straight line.
      if (along < furthest - tolerance || Math.abs(across) > tolerance) return null
      furthest = Math.max(furthest, along)
      error += across * across
    }
    if (error > points.length * (0.62 * tolerance) ** 2) return null
    const start = { x: o.x + first[0] * o.w, y: o.y + first[1] * o.h }
    const end = snapPoint(start, { x: start.x + dx / zoom, y: start.y + dy / zoom }, zoom, snap)
    return lineFrom(base, start, end)
  }

  const short = Math.min(w, h)
  const minimum = Math.max(34, thickness * 3)
  if (short < minimum || chord > Math.min(36, Math.max(8, short * 0.2))) return null

  // Skip tiny oscillations from a nearly stationary tip. Bound work on
  // long scribbles before trying any rotated frames.
  const samples = []
  const spacing = Math.max(3, short * 0.02)
  let length = 0
  for (const [u, v] of points) {
    const x = u * w, y = v * h
    if (samples.length) {
      const last = samples.at(-1)
      const d = Math.hypot(x - last.x, y - last.y)
      if (d < spacing) continue
      length += d
      if (length > 3 * (w + h)) return null
    }
    samples.push({ x, y })
  }
  if (samples.length < 4) return null
  const aligned = { angle: 0, c: 1, s: 0, x: w / 2, y: h / 2, w, h }
  let frame = fitFrame(samples, aligned)
  if (Math.min(frame.w, frame.h) < minimum || chord > 0.22 * Math.min(frame.w, frame.h)) return null
  let type
  if (Math.abs(frame.angle) < 6 || frame.w * frame.h > w * h * 0.97) {
    type = classify(samples, aligned)
    if (type) frame = aligned
  }
  type ??= classify(samples, frame)
  if (!type) return null
  const cx = o.x + (frame.x * frame.c - frame.y * frame.s) / zoom
  const cy = o.y + (frame.x * frame.s + frame.y * frame.c) / zoom
  let width = frame.w / zoom, height = frame.h / zoom
  if (Math.abs(width - height) <= Math.max(width, height) * (type === 'rect' ? 0.08 : 0.13))
    width = height = (width + height) / 2
  const angle = type === 'ellipse' && width === height ? 0 : frame.angle
  return { ...base, type, angle, x: cx - width / 2, y: cy - height / 2, w: width, h: height }
}

// A coarse minimum-area frame recognizes intentionally tilted shapes.
// Keep the original axes when the gain is small or the tilt is slight.
function fitFrame(samples, aligned) {
  let best = aligned
  for (let angle = -44; angle <= 45; angle++) {
    if (!angle) continue
    const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180)
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const p of samples) {
      const x = p.x * c + p.y * s, y = p.y * c - p.x * s
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    if ((right - left) * (bottom - top) < best.w * best.h)
      best = { angle, c, s, x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top }
  }
  return best
}

// Normalize the candidate frame to [-1,1]². Interpolate even a stroke
// with just corner events, weighting each side by length, not sample rate.
function classify(samples, { c, s, x, y, w, h }) {
  let area = 0, length = 0, corners = 0
  let rectError = 0, roundError = 0, rectPeak = 0, roundPeak = 0
  let a, b
  for (let i = -1; i < samples.length; i++) {
    const p = samples.at(i)
    const u = 2 * (p.x * c + p.y * s - x) / w
    const v = 2 * (p.y * c - p.x * s - y) / h
    if (i >= 0) {
      const d = Math.hypot(u - a, v - b)
      length += d
      area += (a * v - b * u) / 2
      const steps = Math.ceil(10 * d)
      for (let j = 0; j < steps; j++) {
        const px = a + (u - a) * j / steps, py = b + (v - b) * j / steps
        const r = 1 - Math.max(Math.abs(px), Math.abs(py))
        const e = Math.abs(1 - Math.hypot(px, py))
        rectPeak = Math.max(rectPeak, r)
        roundPeak = Math.max(roundPeak, e)
        rectError += r * r * d / steps
        roundError += e * e * d / steps
        if (Math.min(Math.abs(px), Math.abs(py)) > 0.75)
          corners |= 1 << ((px > 0 ? 1 : 0) + (py > 0 ? 2 : 0))
      }
    }
    a = u
    b = v
  }
  // Signed area rejects crossed paths, repeated loops and deep notches.
  const enclosed = Math.abs(area)
  if (corners === 15 && enclosed > 2.95 && enclosed < 4.25 && length < 9.6 &&
      rectPeak < 0.32 && rectError < 0.13 ** 2 * length) return 'rect'
  if (samples.length >= 9 && enclosed > 2.48 && enclosed < 3.65 && length < 7.9 &&
      roundPeak < 0.27 && roundError < 0.115 ** 2 * length) return 'ellipse'
  return null
}
