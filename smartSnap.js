import { rampGeometry } from './physicsRamp.js'
import { teachingModel } from './physics.js'
import { traceSites } from './lineGeometry.js'
import { polyPoints } from './polyline.js'
import { snapPoint } from './angles.js'
import { lineEnds } from './connections.js'
import { erasedAt } from './cuts.js'
import { center, lineType, rotate } from './model.js'

const straight = new Set(['line', 'arrow', 'straightDoubleArrow'])
const boxes = new Set(['rect', 'image', 'text', 'phyBlock', 'phyMagnet'])
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
let probe
function erased(o, p) {
  if (!o.cuts?.length) return false
  probe ??= document.createElement('canvas').getContext('2d')
  const q = rotate(p, center(o), -o.angle)
  return erasedAt(probe, o, q.x - o.x, q.y - o.y)
}

// Additional vertices of basic shapes, in the same unrotated frame as
// their paths. Do not offer phantom bounding-box corners on ellipses.
function vertices(o) {
  const { x, y, w, h, type } = o
  if (boxes.has(type) && !o.radius) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
  if (type === 'triangle') return [[x + w * Math.round(o.peak ?? 50) / 100, y], [x + w, y + h], [x, y + h]]
  if (type === 'rightTriangle') return [[x, y], [x + w, y + h], [x, y + h]]
  if (type === 'phyRamp' || type === 'phyRampBlock') {
    const { top,base,foot } = rampGeometry(o)
    return [top,base,foot].map(q => [q.x+x,q.y+y])
  }
  if (type === 'diamond') return [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]]
  const inset = w * Math.round(o.inset ?? 18) / 100
  if (type === 'hexagon') return [
    [x, y + h / 2], [x + inset, y], [x + w - inset, y], [x + w, y + h / 2],
    [x + w - inset, y + h], [x + inset, y + h],
  ]
  if (type === 'trapezoid') return [[x + inset, y], [x + w - inset, y], [x + w, y + h], [x, y + h]]
  if (type === 'parallelogram') return [[x + inset, y], [x + w, y], [x + w - inset, y + h], [x, y + h]]
  if (type === 'polygon' || /^poly\d+$/.test(type)) {
    const count = type === 'polygon' ? Math.round(o.sides ?? 6) : Number(type.slice(4))
    const offset = type === 'polygon' || count % 2 ? 0 : 0.5
    const angles = Array.from({ length: count }, (_, i) => (i + offset) * Math.PI * 2 / count)
    const xs = angles.map(Math.sin), ys = angles.map((a) => -Math.cos(a))
    const left = Math.min(...xs), top = Math.min(...ys)
    const sx = w / (Math.max(...xs) - left), sy = h / (Math.max(...ys) - top)
    return xs.map((v, i) => [x + (v - left) * sx, y + (ys[i] - top) * sy])
  }
}

function crossing(a, b) {
  const det = a.dx * b.dy - a.dy * b.dx
  if (Math.abs(det) < 1e-9) return
  const x = b.p.x - a.p.x, y = b.p.y - a.p.y
  const t = (x * b.dy - y * b.dx) / det
  const u = (x * a.dy - y * a.dx) / det
  if (t < 0 || t > 1 || u < 0 || u > 1) return
  return { x: a.p.x + t * a.dx, y: a.p.y + t * a.dy }
}

// The host resolves connection sites first, and may bind a force to a center.
export function smartPoint(objects, p, z,
  { start, exclude, snap = true, guides = true, shift = false, forceOrigin = false, equal = false } = {}) {
  const lines = []
  const fallback = start ? snapPoint(start, p, z, snap, shift) : p
  const span = start && distance(start, p)
  if ((!snap && !guides) || (start && span * z < 8)) return { point: fallback, lines }
  const nearby = []
  let best = 9 / z, anchor, direction, match
  const canAlign = !shift && span * z >= 28
  const margin = canAlign ? 360 / z + span : 9 / z
  // An existing special angle wins ties. At longer distances cap the
  // correction in screen pixels so drawing never jumps across the cursor.
  let error = Math.min(7 / z, span * 0.035)
  if (fallback !== p) error = Math.min(error, distance(p, fallback) + 0.02 / z)

  function offer(o, point, site) {
    // Several forces may share one origin. Prefer the body's center over
    // an already attached endpoint, including subpixel line-frame rounding.
    const limit = forceOrigin && site === 'center' && anchor && anchor.site !== 'center'
      ? Math.min(9 / z, best + 0.05) : best
    if (Math.abs(p.x - point.x) >= limit || Math.abs(p.y - point.y) >= limit) return
    const d = distance(point, p)
    if (d >= limit || (start && distance(start, point) * z < 4) || erased(o, point)) return
    best = d
    anchor = { x: point.x, y: point.y, id: o.id, site }
  }
  function segment(o, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (len * z < 1) return
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    offer(o, mid, 'midpoint')
    // Only segments passing within the snap disk can intersect under the
    // pointer. Limit the pair search even on a very dense board.
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len)))
    const proximity = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) * z
    if (proximity < 9 && nearby.length < 32) {
      const current = { p: a, dx, dy, o }
      for (const ref of nearby) {
        if (ref.o === o) continue
        const point = crossing(ref, current)
        if (point && !erased(ref.o, point)) offer(o, point, 'crossing')
      }
      nearby.push(current)
    }
    if (!canAlign || anchor || len * z < 24 || proximity > 360 + span * z) return
    if (equal && (straight.has(o.type) || o.type === 'polyPath') && Math.abs(len - span) * z <= 5 &&
        (!match || Math.abs(len - span) < Math.abs(match.len - span)) && !erased(o, mid))
      match = { a, b, len }
    const x = p.x - start.x, y = p.y - start.y
    const dot = x * dx + y * dy, cross = y * dx - x * dy
    const parallel = Math.abs(dot) > Math.abs(cross)
    const off = Math.abs(parallel ? cross : dot) / len
    if (off > error || erased(o, mid)) return
    const scale = Math.sign(parallel ? dot : cross) * span / len
    const point = {
      x: start.x + scale * (parallel ? dx : -dy),
      y: start.y + scale * (parallel ? dy : dx),
    }
    error = off
    direction = { kind: parallel ? 'parallel' : 'perpendicular', a, b, point, start }
  }

  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i]
    if (o.id === exclude || o.type === 'pen' || o.hidden || o.locked || o.opacity === 0) continue
    if ((!o.sw || o.stroke === 'none') && o.fill === 'none' && o.type !== 'image') continue
    const c = center(o)
    const pad = (o.angle ? Math.hypot(o.w, o.h) : Math.max(o.w, o.h)) / 2
    const delta = Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) - pad
    if (o.trace) {
      const sites = traceSites(o)
      sites.forEach((q, idx) => offer(o, q, idx < 2 ? 'endpoint' : idx === 2 ? 'midpoint' : 'arcCenter'))
      if (o.trace.kind === 'dimension') segment(o, sites[0], sites[1])
      continue
    }
    const sites = teachingModel(o)?.sites
    if (!sites && delta > margin) continue
    if (o.type === 'polyPath') {
      const nodes = polyPoints(o)
      nodes.forEach((q, idx) => {
        offer(o, q, idx === 0 || idx === nodes.length - 1 ? 'endpoint' : 'corner')
        if (idx) segment(o, nodes[idx - 1], q)
      })
      continue
    }
    if (lineType(o.type)) {
      if (!o.sw || o.stroke === 'none') continue
      const [a, b] = lineEnds(o)
      offer(o, a, 'endpoint')
      offer(o, b, 'endpoint')
      if (straight.has(o.type)) segment(o, a, b)
      else if (/^(corner|elbow)/.test(o.type)) {
        const bend = Math.round(o.bend ?? 50) / 100
        const nodes = o.type.startsWith('corner') ? [[1, 0]]
          : o.type.startsWith('elbowV') ? [[0, bend], [1, bend]] : [[bend, 0], [bend, 1]]
        let last = a
        for (const [u, v] of nodes) {
          const x = o.x + o.w * (o.flipX ? 1 - u : u)
          const y = o.y + o.h * (!!o.flipX !== !!o.flipY ? 1 - v : v)
          const corner = rotate({ x, y }, c, o.angle)
          offer(o, corner, 'corner')
          segment(o, last, corner)
          last = corner
        }
        segment(o, last, b)
      }
    } else {
      // An inclined plane or rotated box can also guide a line starting
      // on it, even after the pointer has moved beyond its outline.
      if (!sites && delta * z > 9 && (!canAlign || distance(c, start) > pad + 16 / z)) continue
      const middle = sites?.(o).find(([key]) => key === 'center')
      offer(o, middle ? rotate({x:o.x+middle[1],y:o.y+middle[2]},c,o.angle) : c, 'center')
      const corners = vertices(o)?.map(([x, y]) => rotate({ x, y }, c, o.angle))
      if (!corners) continue
      for (const [j, corner] of corners.entries()) {
        offer(o, corner, 'corner')
        segment(o, corners.at(j - 1), corner)
      }
    }
  }
  if (anchor) {
    if (guides) lines.push({ kind: 'anchor', ...anchor })
    return { point: snap ? { x: anchor.x, y: anchor.y } : fallback, lines, anchor: snap ? anchor : undefined }
  }
  if (direction && guides) lines.push(direction)
  let point = direction && snap ? direction.point : fallback
  if (match && snap) {
    const k = match.len / distance(start, point)
    point = { x: start.x + (point.x - start.x) * k, y: start.y + (point.y - start.y) * k }
    if (guides) lines.push({ ...match, point, start, kind: 'equal' })
  }
  return { point, lines }
}

export function drawSmartGuide(ctx, g, z) {
  ctx.save()
  ctx.scale(1 / z, 1 / z)
  ctx.strokeStyle = '#f51694'
  ctx.lineWidth = 1.6
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  if (g.kind === 'gap') {
    if (g.axis === 'y') ctx.transform(0, 1, 1, 0, 0, 0)
    const y = g.pos * z
    for (const end of g.ends) {
      const a = (end - g.gap) * z, b = end * z
      ctx.moveTo(a, y)
      ctx.lineTo(b, y)
      if (b - a >= 17) {
        ctx.moveTo(a + 5, y - 3)
        ctx.lineTo(a, y)
        ctx.lineTo(a + 5, y + 3)
        ctx.moveTo(b - 5, y - 3)
        ctx.lineTo(b, y)
        ctx.lineTo(b - 5, y + 3)
      }
      for (const x of [a, b]) {
        ctx.moveTo(x, y - 5)
        ctx.lineTo(x, y + 5)
      }
    }
    ctx.stroke()
  } else if (g.kind === 'anchor') {
    ctx.translate(g.x * z, g.y * z)
    ctx.arc(0, 0, 6, 0, 2 * Math.PI)
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.moveTo(-3, 0)
    ctx.lineTo(3, 0)
    ctx.moveTo(0, -3)
    ctx.lineTo(0, 3)
    ctx.stroke()
  } else {
    ctx.setLineDash([6, 4])
    ctx.moveTo(g.a.x * z, g.a.y * z)
    ctx.lineTo(g.b.x * z, g.b.y * z)
    ctx.stroke()
    ctx.setLineDash([])
    const offset = (g.kind === 'equal' ? -20 : 20) / distance(g.start, g.point)
    ctx.translate((g.start.x + g.point.x) * z / 2 + (g.point.y - g.start.y) * offset,
      (g.start.y + g.point.y) * z / 2 - (g.point.x - g.start.x) * offset)
    ctx.beginPath()
    ctx.fillStyle = '#bc126b'
    ctx.arc(0, 0, 10, 0, 2 * Math.PI)
    ctx.fill()
    ctx.beginPath()
    ctx.strokeStyle = '#fff'
    if (g.kind === 'equal') {
      ctx.moveTo(-4, -2)
      ctx.lineTo(4, -2)
      ctx.moveTo(-4, 2)
      ctx.lineTo(4, 2)
    } else if (g.kind === 'parallel') {
      ctx.moveTo(-4, 4)
      ctx.lineTo(-1, -4)
      ctx.moveTo(1, 4)
      ctx.lineTo(4, -4)
    } else {
      ctx.moveTo(-5, 4)
      ctx.lineTo(5, 4)
      ctx.moveTo(0, 4)
      ctx.lineTo(0, -5)
    }
    ctx.stroke()
  }
  ctx.restore()
}
