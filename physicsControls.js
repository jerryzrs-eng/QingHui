import { center, rotate } from './model.js'
import { applyModel, teachingModel } from './physics.js'
import { dragSlider, sliderControl } from './circuitParts.js'

// Keep a control's original contact. Displacing a crowded handle must not
// change the actual angle/length when the teacher starts a drag.
export function modelPoints(o) {
  const controls = o.type === 'phyRheostat' ? [sliderControl(o)] : teachingModel(o)?.controls(o) || []
  return controls.map((point) => ({
    point, ...rotate({ x: o.x + point.x, y: o.y + point.y }, center(o), o.angle),
    pivot: point.arc && rotate({ x: o.x + point.arc.origin.x, y: o.y + point.arc.origin.y }, center(o), o.angle),
    angle: o.angle,
  }))
}

// Let the teacher grab anywhere on the visible angle arc. Map the contact
// back to the moving endpoint so grabbing the middle never halves the angle.
export function onModelArc(p, handles, z, whiteboard) {
  const h = handles.find((h) => h.point?.arc)
  if (!h) return
  const { pivot, point } = h, { radius, start, span } = point.arc
  const dx = p.x - pivot.x, dy = p.y - pivot.y
  if (Math.abs(Math.hypot(dx, dy) - radius) * z > (whiteboard ? 10 : 6)) return
  const a = Math.atan2(-dy, dx) * 180 / Math.PI + h.angle
  const swept = (((a - start) * Math.sign(span)) % 360 + 360) % 360
  if (span && swept <= Math.abs(span)) return { ...h, point: { ...point, contact: { x: dx, y: dy } } }
}

export function modelHandles(ctx, points, handles, z, whiteboard, active) {
  const r = whiteboard ? 8 : 6
  const radius = whiteboard ? 16 : 11
  ctx.save()
  ctx.scale(1 / z, 1 / z)
  for (const pos of points) {
    const point = pos.point
    const x = pos.x * z, y = pos.y * z
    let u = x, v = y
    const gap = whiteboard ? 30 : 22
    for (let i = 0; i < 24 && handles.some((h) => Math.hypot(u - h.x * z, v - h.y * z) < gap - 1); i++) {
      const a = (i % 8) * Math.PI / 4, d = gap * (1 + Math.floor(i / 8))
      u = x + d * Math.cos(a)
      v = y + d * Math.sin(a)
    }
    handles.unshift({ ...pos, k: 'model', x: u / z, y: v / z, radius })
    ctx.save()
    const picked = active?.point?.id === point.id
    const pinned = point.pinned
    const snapped = pinned || (picked && active.snapped)
    ctx.strokeStyle = snapped ? '#1aae7f' : '#ffc643'
    ctx.lineWidth = 1.7
    if (x !== u || y !== v) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(u, v)
      ctx.stroke()
    }
    ctx.translate(u, v)
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, 2 * Math.PI)
    ctx.fillStyle = snapped ? '#27d89f' : '#ffca49'
    ctx.shadowColor = '#06172699'
    ctx.shadowBlur = 3
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.strokeStyle = '#fff'
    ctx.stroke()
    ctx.beginPath()
    ctx.strokeStyle = '#51360c'
    ctx.lineWidth = 1.6
    ctx.lineCap = 'round'
    if (point.kind === 'angle') ctx.arc(0, 0, r * .44, .6, Math.PI * 1.85)
    else {
      ctx.moveTo(-r * .45, 0)
      ctx.lineTo(r * .45, 0)
      if (point.kind === 'move' || point.kind === 'positive') {
        ctx.moveTo(0, -r * .45)
        ctx.lineTo(0, r * .45)
      }
    }
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

export function dragModel(drag, dx, dy, snap) {
  const o = drag.list[0], point = drag.point
  if (point.kind === 'move') return { ...o, x: o.x + dx, y: o.y + dy }
  const delta = rotate({ x: dx, y: dy }, { x: 0, y: 0 }, -o.angle)
  let p = { x: point.x + delta.x, y: point.y + delta.y }
  if (point.contact) {
    const { x, y } = point.contact
    const change = Math.atan2(y + dy, x + dx) - Math.atan2(y, x)
    p = rotate(point, point.arc.origin, change * 180 / Math.PI)
  }
  if (o.type === 'phyRheostat') return dragSlider(o, p.x, drag, snap)
  const update = teachingModel(o).drag(o, point.id, p, snap)
  drag.hint = update.hint || point.label
  drag.snapped = update.snapped
  const next = applyModel(o, update)
  // A lens slides on its local axis while the object stays put in world space.
  if (update.shiftX) {
    const delta = rotate({ x: update.shiftX, y: 0 }, { x: 0, y: 0 }, o.angle)
    next.x += delta.x
    next.y += delta.y
  }
  return next
}

// Pull out from the original contact in any quadrant. Unlike a post-fit,
// this also gives a useful size to a purely horizontal or vertical gesture.
export function drawFrame(o, start, p, aspect) {
  const dx = p.x - start.x, dy = p.y - start.y
  const h = Math.max(1, (Math.abs(dx) * aspect + Math.abs(dy)) / (aspect * aspect + 1))
  o.w = h * aspect
  o.h = h
  o.x = dx < 0 ? start.x - o.w : start.x
  o.y = dy < 0 ? start.y - o.h : start.y
}
