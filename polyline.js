import { center, rotate, clamp } from './model.js'

// Keep vertices relative to the frame, just like a pen stroke. Editing a
// vertex re-fits the frame without moving the other vertices in world space.
export function polyPoints(o) {
  const c = center(o)
  return o.vertices.map(([x, y]) =>
    rotate({ x: o.x + x * o.w, y: o.y + y * o.h }, c, o.angle))
}

export function fitPoly(o, points) {
  const c = center(o)
  const local = points.map((p) => rotate(p, c, -o.angle))
  const xs = local.map((p) => p.x), ys = local.map((p) => p.y)
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys)
  const w = Math.max(.01, r - l), h = Math.max(.01, b - t)
  const mid = { x: (l + r) / 2, y: (t + b) / 2 }
  const world = rotate(mid, c, o.angle)
  const vertices = local.map(({ x, y }) =>
    [clamp(.5 + (x - mid.x) / w, 0, 1), clamp(.5 + (y - mid.y) / h, 0, 1)])
  return { ...o, x: world.x - w / 2, y: world.y - h / 2, w, h, vertices }
}

export function polyGrips(o, z, active) {
  const vs = polyPoints(o), controls = []
  for (const [index, p] of vs.entries()) {
    controls.push({ ...p, index, id: 'v' + index, label: '移动顶点' })
    const q = vs[index + 1]
    if (q && vs.length < 2048 && Math.hypot(p.x - q.x, p.y - q.y) * z >= 54)
      controls.push({ x: (q.x + p.x) / 2, y: (q.y + p.y) / 2, index: index + 1,
        id: 'i' + index, add: true, label: '添加顶点' })
  }
  if (vs.length > 2 && active?.owner === o && vs[active.index])
    controls.push({ ...vs[active.index], index: active.index, id: 'remove', remove: true, label: '删除顶点' })
  return controls
}

export function editPoly(o, point, p) {
  const vs = polyPoints(o)
  if (point.remove) vs.splice(point.index, 1)
  else if (point.add) vs.splice(point.index, 0, p)
  else vs[point.index] = p
  return fitPoly(o, vs)
}

// The checkmark and vertex removal button stay on the usable board even
// when the current end is against an edge or directly above the dock.
export function nextButton(p, occupied, { W, H, ox, oy, z }) {
  const x = p.x * z + ox, y = p.y * z + oy
  for (const [dx, dy] of [[36,-36],[36,36],[-36,-36],[-36,36],[0,-52],[0,52]]) {
    const u = x + dx, v = y + dy
    if (u < 21 || v < 21 || u > W - 21 || v > H - 21) continue
    if (occupied.some((a) => Math.hypot(a.x * z + ox - u, a.y * z + oy - v) < 32)) continue
    return { x: (u - ox) / z, y: (v - oy) / z }
  }
  return { x: (clamp(x + 48, 21, W - 21) - ox) / z, y: (clamp(y - 40, 21, H - 21) - oy) / z }
}

export function controlDisc(ctx, pos, z, kind) {
  const big = kind === 'done' || kind === 'remove'
  ctx.save()
  ctx.translate(pos.x, pos.y)
  ctx.scale(1 / z, 1 / z)
  ctx.beginPath()
  ctx.arc(0, 0, big ? 17 : 8, 0, Math.PI * 2)
  ctx.fillStyle = ({ done:'#07875e', remove:'#d73542', add:'#2763ed', snap:'#27d89f' })[kind] || '#ffca49'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.7
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.lineWidth = big ? 2.6 : 1.6
  ctx.lineJoin = ctx.lineCap = 'round'
  if (kind === 'done') {
    ctx.moveTo(-7, 0)
    ctx.lineTo(-2, 5)
    ctx.lineTo(8, -6)
  } else if (big || kind === 'add') {
    const s = big ? 6 : 4
    ctx.moveTo(-s, 0)
    ctx.lineTo(s, 0)
    if (!big) {
      ctx.moveTo(0, -s)
      ctx.lineTo(0, s)
    }
  } else {
    ctx.strokeStyle = '#594208'
    ctx.arc(0, 0, 2, 0, Math.PI * 2)
  }
  ctx.stroke()
  ctx.restore()
}
