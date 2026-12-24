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
    pair = { at, origin: begin(at) }
  }

  function flush() {
    if (!frame) return
    cancelAnimationFrame(frame)
    frame = null
    const at = metrics()
    move(pair.origin, at, at.distance / pair.at.distance)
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
