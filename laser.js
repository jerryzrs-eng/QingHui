// Everything here is in screen pixels. The overlay is deliberately outside
// the page renderer, so copying, saving, undo and export never see a trace.
const lifetime = 1180
const fade = age => {
  const t = Math.min(1, Math.max(0, (age - 140) / (lifetime - 140)))
  return 1 - t * t * (3 - 2 * t)
}

function spot(ctx, tip, color, width, opacity) {
  const { x, y } = tip
  const r = width * .65 + 3
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 3.6)
  halo.addColorStop(0, color)
  halo.addColorStop(.28, color + '8c')
  halo.addColorStop(.55, color + '33')
  halo.addColorStop(1, color + '00')
  ctx.globalAlpha = opacity
  ctx.fillStyle = halo
  ctx.fillRect(x - 4*r, y - 4*r, 8*r, 8*r)
  for (const [radius, fill] of [[r, color], [r * .48, '#fff']]) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
  }
}

// Batch points of nearly the same age. Soft outer strokes and a narrow
// highlight avoid the cost of a full-screen blur on high-DPI touchscreens.
function trail(ctx, points, color, width, now) {
  for (let i = 1; i < points.length;) {
    const start = points[i].time
    const strength = fade(now - start)
    const w = width * (.45 + .55 * strength)
    ctx.beginPath()
    ctx.moveTo(points[i-1].x, points[i-1].y)
    do {
      ctx.lineTo(points[i].x, points[i].y)
      i++
    } while (i < points.length && points[i].time - start < 42)
    for (const [size, ink, alpha] of [
      [w * 3 + 4, color, .09], [w * 1.7 + 2, color, .19],
      [w, color, .97], [w * .32, '#fff', .58],
    ]) {
      ctx.lineWidth = size
      ctx.strokeStyle = ink
      ctx.globalAlpha = strength * alpha
      ctx.stroke()
    }
  }
}

export function createLaser(surface) {
  let canvas, ctx, bounds, active, frame, dirty
  const traces = []

  function clear() {
    if (frame != null) cancelAnimationFrame(frame)
    canvas?.remove()
    canvas = ctx = bounds = active = frame = dirty = null
    traces.length = 0
  }

  function schedule() {
    if (frame == null) frame = requestAnimationFrame(paint)
  }

  function paint() {
    frame = null
    const now = performance.now()
    if (dirty) ctx.clearRect(...dirty)
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    let animating = false
    for (let i = 0; i < traces.length;) {
      const stroke = traces[i]
      const { points, color, width } = stroke
      const held = active === stroke
      if (!held && now - stroke.released >= lifetime) {
        traces.splice(i, 1)
        continue
      }
      i++
      // Keep one predecessor for the oldest remaining segment, or just
      // the live tip if the teacher is pointing without moving.
      let first = 0
      while (first + 1 < points.length && now - points[first+1].time >= lifetime) first++
      if (first) points.splice(0, first)
      const pad = Math.ceil(4 * (width * .65 + 3)) + 2
      for (const p of points) {
        left = Math.min(left, p.x - pad)
        top = Math.min(top, p.y - pad)
        right = Math.max(right, p.x + pad)
        bottom = Math.max(bottom, p.y + pad)
      }
      trail(ctx, points, color, width, now)
      spot(ctx, points.at(-1), color, width, held ? 1 : fade(now - stroke.released))
      animating ||= !held || points.length > 1
    }
    if (!traces.length) return clear()
    dirty = [left, top, right - left, bottom - top]
    if (animating) schedule()
  }

  function sample(e) {
    const x = e.clientX - bounds.left, y = e.clientY - bounds.top
    const points = active.points, last = points.at(-1)
    if (last && Math.hypot(x - last.x, y - last.y) < .65) return
    points.push({ x, y, time: performance.now() })
  }

  function start(e, color = '#ff374c', width = 4) {
    if (active) return
    bounds = surface.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.id = 'laserLayer'
      canvas.setAttribute('aria-hidden', 'true')
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1'
      surface.after(canvas)
      ctx = canvas.getContext('2d')
    }
    if (canvas.width !== surface.width) canvas.width = surface.width
    if (canvas.height !== surface.height) canvas.height = surface.height
    ctx.setTransform(canvas.width / bounds.width, 0, 0, canvas.height / bounds.height, 0, 0)
    ctx.lineJoin = ctx.lineCap = 'round'
    active = { id: e.pointerId, color, width, points: [] }
    traces.push(active)
    sample(e)
    schedule()
  }

  function move(e) {
    if (!active || active.id !== e.pointerId) return
    for (const point of e.getCoalescedEvents?.() || []) sample(point)
    sample(e)
    schedule()
  }

  function end(e) {
    if (!active || active.id !== e.pointerId) return
    move(e)
    active.released = performance.now()
    active = null
  }

  return { start, move, end, clear }
}
