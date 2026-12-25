import { inkBounds, meta } from './model.js'
import { isAxesOnly } from './curves.js'
import { maxPixels, maxSide } from './export.js'

const tile = 1024
let index

export function invalidateTiles() {
  index = null
}

// Include the parts of the stroke outside the rotated frame. Arrowheads can
// be wider than the stroke, including on horizontal or vertical connectors.
export function paintedRect(o) {
  const { x, y, w, h } = inkBounds(o)
  const sw = o.stroke === 'none' ? 0 : o.sw ?? 0
  const arrow = o.type === 'arrow' || isAxesOnly(o.type) || meta(o.type)?.heads
  const pad = arrow ? Math.max(sw, (o.arrowSize ?? 16) / 2) : sw / 2
  return { x: x - pad, y: y - pad, w: w + 2 * pad, h: h + 2 * pad }
}

export function contentBounds(objects) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const o of objects) {
    if (o.hidden || o.opacity === 0) continue
    const { x, y, w, h } = paintedRect(o)
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + w)
    bottom = Math.max(bottom, y + h)
  }
  if (left === Infinity) return null
  const x = Math.floor(left) - 16, y = Math.floor(top) - 16
  return { x, y, w: Math.ceil(right) + 16 - x, h: Math.ceil(bottom) + 16 - y }
}

function tiles({ x, y, w, h }, ring = 0) {
  return {
    left: Math.floor(x / tile) - ring,
    top: Math.floor(y / tile) - ring,
    right: Math.floor((x + w) / tile) + ring,
    bottom: Math.floor((y + h) / tile) + ring,
  }
}

function overlaps(a, b) {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
}

function count(r) {
  if (![r.left, r.top, r.right, r.bottom].every(Number.isSafeInteger)) return Infinity
  return (r.right - r.left + 1) * (r.bottom - r.top + 1)
}

// The sparse directory stores z-order indices only. Empty tiles, including
// those the hand has crossed, never allocate a canvas or an entry.
function build(objects) {
  const buckets = new Map(), large = []
  const ranges = new Array(objects.length)
  let budget = objects.length * 4 + 128
  objects.forEach((o, i) => {
    if (o.hidden) return
    const r = tiles(paintedRect(o))
    ranges[i] = r
    const n = count(r)
    if (n > 32 || n > budget) {
      large.push(i)
      return
    }
    budget -= n
    for (let y = r.top; y <= r.bottom; y++) {
      for (let x = r.left; x <= r.right; x++) {
        const key = x + ',' + y
        const bucket = buckets.get(key)
        if (bucket) bucket.push(i)
        else buckets.set(key, [i])
      }
    }
  })
  return { objects, ranges, buckets, large }
}

function query({ objects, ranges, buckets, large }, view) {
  // At very low zoom the visible area may span millions of empty tiles.
  if (count(view) > 4096)
    return objects.filter((o, i) => ranges[i] && overlaps(ranges[i], view))

  const positions = new Set()
  for (let y = view.top; y <= view.bottom; y++) {
    for (let x = view.left; x <= view.right; x++) {
      const bucket = buckets.get(x + ',' + y)
      if (bucket) for (const i of bucket) positions.add(i)
    }
  }
  for (const i of large) if (overlaps(ranges[i], view)) positions.add(i)
  return Array.from(positions).sort((a, b) => a - b).map((i) => objects[i])
}

// Keep only the current window plus a one-tile prefetch ring. Moving inside
// the same tiles reuses the list, crossing a boundary releases the old list.
export function visibleObjects({ objects }, rect, dynamic = false) {
  const view = tiles(rect, 1)
  if (dynamic) {
    invalidateTiles()
    return objects.filter((o) => !o.hidden && overlaps(tiles(paintedRect(o)), view))
  }
  if (index?.objects !== objects || index.ranges.length !== objects.length) index = build(objects)
  const old = index.view
  if (!old || old.left !== view.left || old.right !== view.right ||
      old.top !== view.top || old.bottom !== view.bottom) {
    index.visible = query(index, view)
    index.view = view
  }
  return index.visible
}

// Match the encoder's integer dimensions, including panoramas thinner than
// one output pixel. A square-root area limit alone can round over the cap.
export function limitedScale({ w, h }, requested) {
  const fits = (scale) => {
    const width = Math.max(1, Math.round(w * scale))
    const height = Math.max(1, Math.round(h * scale))
    return width <= maxSide && height <= maxSide && width * height <= maxPixels
  }
  if (fits(requested)) return requested
  let lo = 0, hi = Math.min(requested, maxSide / Math.max(w, h))
  if (fits(hi)) return hi
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (fits(mid)) lo = mid
    else hi = mid
  }
  return lo
}
