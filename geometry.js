import { box, center, lineType, rotate, units } from './model.js'
import { isPhysics, customInk, modelFrame } from './physics.js'

const epsilon = 1e-7

// Compare the near edge, midpoint and far edge independently on both axes.
// Retain all targets that agree on a translation, so a row of aligned
// objects gets one long guide rather than several coincident segments.
function nearest(rect, targets, axis, size, threshold) {
  let delta = 0,
    distance = Infinity,
    rank = Infinity
  const matches = []
  for (const target of targets) {
    for (let i = 0; i <= 2; i++) {
      const from = rect[axis] + (i * rect[size]) / 2
      for (let j = 0; j <= 2; j++) {
        const pos = (target[axis] ?? 0) + (j * target[size]) / 2
        const d = pos - from,
          abs = Math.abs(d)
        if (abs > threshold + epsilon || abs > distance + epsilon) continue
        // At equal distances favor like edges, then edge-to-edge matches.
        const priority = i === j ? 0 : i !== 1 && j !== 1 ? 1 : 2
        if (abs < distance - epsilon || priority < rank) {
          if (Math.abs(d - delta) > epsilon) matches.length = 0
          delta = d
          distance = abs
          rank = priority
        }
        if (Math.abs(d - delta) < epsilon) matches.push({ pos, target })
      }
    }
  }
  return { delta, matches, distance }
}

// Find a run of three objects in the same row/column. Only the two
// immediate neighbours on either side can form a visible pair of gaps.
function equalGaps(rect, targets, axis, size, cross, length, threshold, best) {
  if (targets.length < 2) return
  const begin = rect[axis], end = begin + rect[size]
  const low = rect[cross], high = low + rect[length]
  let left, before, right, after
  const far = (t) => t[axis] + t[size]
  for (const t of targets) {
    if (t.board || t[cross] + t[length] < low || t[cross] > high) continue
    if (far(t) <= begin) {
      if (!left || far(t) > far(left)) {
        before = left
        left = t
      } else if (!before || far(t) > far(before)) before = t
    } else if (t[axis] >= end) {
      if (!right || t[axis] < right[axis]) {
        after = right
        right = t
      } else if (!after || t[axis] < after[axis]) after = t
    }
  }
  function check(a, b, c, delta) {
    if (Math.abs(delta) > threshold || Math.abs(delta) >= best.distance - epsilon) return
    const lo = Math.max(low, a[cross], b[cross], c[cross])
    const hi = Math.min(high, a[cross] + a[length], b[cross] + b[length], c[cross] + c[length])
    if (lo > hi) return
    const pos = (t) => t[axis] + (t === rect ? delta : 0)
    const gap = pos(b) - pos(a) - a[size]
    if (gap < threshold) return
    best.delta = delta
    best.distance = Math.abs(delta)
    best.matches = []
    best.spacing = { kind: 'gap', axis, pos: (lo + hi) / 2, gap, ends: [pos(b), pos(c)] }
  }
  if (left && right) check(left, rect, right, ((right[axis] - end) - (begin - far(left))) / 2)
  if (left && before) check(before, left, rect, left[axis] - far(before) - (begin - far(left)))
  if (right && after) check(rect, right, after, right[axis] - end - (after[axis] - far(right)))
}

export function snapMove(rect, targets, z, guides = true, snap = true) {
  const lines = []
  if (!guides && !snap) return { dx: 0, dy: 0, lines }
  const threshold = 6 / (z > 0 ? z : 1)
  const x = nearest(rect, targets, 'x', 'w', threshold)
  const y = nearest(rect, targets, 'y', 'h', threshold)
  equalGaps(rect, targets, 'x', 'w', 'y', 'h', threshold, x)
  equalGaps(rect, targets, 'y', 'h', 'x', 'w', threshold, y)
  const dx = snap ? x.delta : 0,
    dy = snap ? y.delta : 0
  function append(matches, axis, cross, length, offset) {
    const start = rect[cross] + offset,
      end = start + rect[length]
    const merged = new Map()
    for (const { pos, target } of matches) {
      const key = Math.round(pos * 1e6)
      const span = merged.get(key) ?? { axis, pos, from: start, to: end }
      const targetStart = target[cross] ?? 0
      span.from = Math.min(span.from, targetStart)
      span.to = Math.max(span.to, targetStart + target[length])
      merged.set(key, span)
    }
    lines.push(...merged.values())
  }
  if (guides) {
    append(x.matches, 'x', 'y', 'h', dy)
    append(y.matches, 'y', 'x', 'w', dx)
    if (x.spacing) lines.push(x.spacing)
    if (y.spacing) lines.push(y.spacing)
  }
  return { dx, dy, lines }
}

// Keep font size and tracking fixed when transforming text frames.
function scaled(o, sx, sy) {
  return {
    ...o,
    w: Math.max(0.01, Math.max(0.01, o.w) * sx),
    h: Math.max(0.01, Math.max(0.01, o.h) * sy),
  }
}

export function resize(items, handle, p, aspect = false) {
  if (!items.length) return []
  if (items.some(isPhysics)) aspect = true
  const single = items.length === 1
  const frame = single ? modelFrame(items[0]) : box(items)
  const line = single && lineType(frame.type)
  const c = center(frame)
  const angle = frame.angle || 0
  const cursor = rotate(p, c, -angle)
  let xDir = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  let yDir = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const corner = xDir !== 0 && yDir !== 0
  // Work in the original axes and keep the opposite handle fixed in world space.
  const ax = c.x - (xDir * frame.w) / 2,
    ay = c.y - (yDir * frame.h) / 2
  let w = xDir ? xDir * (cursor.x - ax) : frame.w
  let h = yDir ? yDir * (cursor.y - ay) : frame.h
  const crossX = line && w < 0,
    crossY = line && h < 0
  if (crossX) {
    w = -w
    xDir = -xDir
  }
  if (crossY) {
    h = -h
    yDir = -yDir
  }
  const min = line ? 0.01 : 1
  const ow = Math.max(0.01, frame.w),
    oh = Math.max(0.01, frame.h)
  if (aspect) {
    // Project the cursor onto the original ratio instead of favoring one
    // axis. Edge handles expand symmetrically along the other axis.
    const ratio = corner ? (ow * w + oh * h) / (ow * ow + oh * oh) : xDir ? w / ow : h / oh
    const k = Math.max(ratio, min / Math.max(ow, oh))
    w = ow * k
    h = oh * k
  } else {
    w = xDir ? Math.max(min, w) : ow
    h = yDir ? Math.max(min, h) : oh
  }
  const sx = w / ow,
    sy = h / oh
  if (single) {
    if (customInk(items[0])) {
      // A model's visible geometry can extend far beyond its reference
      // rectangle. Scale both around the opposite point of the visible box.
      const anchor = rotate({ x: ax, y: ay }, c, angle)
      const o = items[0]
      return [{ ...scaled(o, sx, sx), x: anchor.x + (o.x - anchor.x) * sx, y: anchor.y + (o.y - anchor.y) * sx }]
    }
    const o = scaled(frame, sx, sy)
    if (crossX) o.flipX = !o.flipX
    if (crossX !== crossY) o.flipY = !o.flipY
    const next = rotate({ x: ax + (xDir * o.w) / 2, y: ay + (yDir * o.h) / 2 }, c, angle)
    o.x = next.x - o.w / 2
    o.y = next.y - o.h / 2
    return [o]
  }
  return items.map((o) => {
    const origin = center(o)
    const x = ax + (origin.x - ax) * sx,
      y = ay + (origin.y - ay) * sy
    // A rotated rectangle has no shear in this model. Project each scale
    // onto its local axes, so e.g. 90° swaps width and height exactly.
    const s2 = Math.sin((o.angle * Math.PI) / 180) ** 2
    const out = scaled(o, sx + (sy - sx) * s2, sy + (sx - sy) * s2)
    out.x = x - out.w / 2
    out.y = y - out.h / 2
    return out
  })
}

export function rotateItems(items, degrees) {
  if (!items.length) return []
  const pivot = center(items.length === 1 ? modelFrame(items[0]) : box(items))
  return items.map((o) => {
    const c = rotate(center(o), pivot, degrees)
    const angle = (((o.angle + degrees) % 360) + 360) % 360
    return { ...o, x: c.x - o.w / 2, y: c.y - o.h / 2, angle }
  })
}

export function align(items, mode, board) {
  if (!items.length) return []
  const groups = units(items).map((members) => ({ members, ...box(members) }))
  const horizontal = ['left', 'cx', 'right', 'distX'].includes(mode)
  const axis = horizontal ? 'x' : 'y',
    size = horizontal ? 'w' : 'h'
  const shifts = new Map()
  function move(group, amount) {
    for (const o of group.members) shifts.set(o, amount)
  }
  if (mode === 'distX' || mode === 'distY') {
    if (groups.length >= 3) {
      groups.sort((a, b) => a[axis] - b[axis])
      const last = groups[groups.length - 1]
      const extent = last[axis] + last[size] - groups[0][axis]
      const occupied = groups.reduce((sum, g) => sum + g[size], 0)
      const gap = (extent - occupied) / (groups.length - 1)
      let start = groups[0][axis] + groups[0][size] + gap
      for (const g of groups.slice(1, -1)) {
        move(g, start - g[axis])
        start += g[size] + gap
      }
    }
  } else {
    const ref = groups.length === 1 ? board : box(items)
    const factor = mode === 'cx' || mode === 'cy' ? 0.5 : mode === 'right' || mode === 'bottom' ? 1 : 0
    for (const group of groups) {
      move(group, (ref[axis] ?? 0) - group[axis] + (ref[size] - group[size]) * factor)
    }
  }
  return items.map((o) => ({ ...o, [axis]: o[axis] + (shifts.get(o) ?? 0) }))
}
