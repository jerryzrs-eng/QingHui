// Quantize relative to the start of this pinch. Leave room on both sides
// of a step so noisy readings cannot toggle two adjacent levels.
function coarseScale(raw, previous) {
  const step = raw >= 0.5 ? 0.1 : raw >= 0.2 ? 0.05 : raw >= 0.05 ? 0.01 : 0.005
  if (Math.abs(raw - previous) < step * 0.76) return previous
  return Math.max(0.005, Math.round(Math.round(raw / step) * step * 1000) / 1000)
}

// A touch starts as the active tool. Once a second finger arrives, the
// contact sequence belongs to the view until the last finger leaves.
export function boardTouch(surface, { busy, remember, rewind, begin, move, hide, finish }) {
  const fingers = new Map()
  let pen, before, navigating = false, pair, frame

  function metrics() {
    const [a, b] = fingers.values()
    const rect = surface.getBoundingClientRect()
    return {
      x: (a.x + b.x) / 2 - rect.left,
      y: (a.y + b.y) / 2 - rect.top,
      distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    }
  }

  function rebase() {
    const at = metrics()
    pair = { start: at, last: at, origin: begin(at), mode: '', factor: 1 }
  }

  function flush() {
    if (!frame) return
    cancelAnimationFrame(frame)
    frame = null
    const at = metrics()
    const { last } = pair
    const travel = Math.hypot(at.x - last.x, at.y - last.y)
    const spread = Math.abs(at.distance - last.distance)
    // Drift between fingers during a pan must never change the zoom.
    // Leave a neutral band for one sensor reporting ahead of the other.
    if (travel >= (pair.mode === 'pinch' ? 12 : 5) && spread < 1.8 * travel) {
      if (pair.mode === 'pinch') {
        hide()
        pair.origin = begin(last)
      }
      pair.mode = 'pan'
      pair.last = at
      move(pair.origin, at, 1)
      return
    }
    // Only clear opposing motion starts a pinch. Keep the midpoint still
    // until the fingers move together again.
    if (spread < Math.max(14, 2.15 * travel)) return
    if (pair.mode === 'pan') {
      pair.start = last
      pair.origin = begin(last)
      pair.mode = ''
      pair.factor = 1
    }
    const range = Math.max(24, pair.start.distance)
    const factor = coarseScale(1 + (at.distance - pair.start.distance) / range, pair.factor)
    if (factor === pair.factor) return
    pair.mode = 'pinch'
    pair.factor = factor
    pair.last = at
    move(pair.origin, pair.start, factor)
  }

  function reset() {
    pen = null
    if (!fingers.size) return
    flush()
    fingers.clear()
    if (navigating) finish()
    else rewind(before, false)
    before = pair = null
    navigating = false
  }

  function down(e) {
    const id = e.pointerId
    if (e.pointerType === 'pen') {
      // A resting palm may already have started a touch when the pen lands.
      if (fingers.size) reset()
      if (busy() || pen != null) return true
      pen = id
      return false
    }
    if (e.pointerType !== 'touch') return !!fingers.size
    if (pen != null || (!fingers.size && busy())) return true
    surface.setPointerCapture(id)
    fingers.set(id, { x: e.clientX, y: e.clientY })
    if (fingers.size === 1) {
      before = remember()
      return false
    }
    e.preventDefault()
    if (fingers.size === 2) {
      if (!navigating) {
        rewind(before, true)
        before = null
        navigating = true
      }
      rebase()
    }
    return true
  }

  function update(e) {
    if (e.pointerType !== 'touch') return !!fingers.size
    const point = fingers.get(e.pointerId)
    if (!point) return true
    point.x = e.clientX
    point.y = e.clientY
    // Coalesce both pointer moves. Translating two fingers together should
    // not briefly zoom between the two events.
    if (pair && !frame) frame = requestAnimationFrame(flush)
    return navigating
  }

  function end(e, cancelled = false) {
    if (e.pointerId === pen) pen = null
    if (e.pointerType !== 'touch') return false
    if (!fingers.has(e.pointerId)) return true
    flush()
    fingers.delete(e.pointerId)
    if (!navigating) {
      if (cancelled) rewind(before, false)
      before = null
      return cancelled
    }
    pair = null
    if (fingers.size >= 2) rebase()
    else hide()
    if (!fingers.size) {
      navigating = false
      finish()
    }
    return true
  }

  return { down, update, end, reset, get active() { return fingers.size > 0 } }
}
