import { curvePath } from './curves.js'
import { axisLabels } from './curveAxes.js'
import { referenceCurve } from './graphReference.js'

// x/y are in the enclosing graph's local pixel frame, after applying the
// child transform. They are independent of page zoom, angle and display DPI.
export function coordinateLabel({ plot, w, h }, x, y) {
  const value = n => (Math.abs(n) < 1e-10 ? '0' : String(+n.toPrecision(6))).replace('-', '−')
  const u = plot.xMin + x * (plot.xMax - plot.xMin) / w
  const v = plot.yMax - y * (plot.yMax - plot.yMin) / h
  return '(' + value(u) + ', ' + value(v) + ')'
}

// Label boxes are deliberately local to the graph. Prefer the side away
// from axes and the current stroke. In a dense cluster skip overlapping
// text rather than covering another node or a previously placed reading.
function positions(ctx, owner, readings, origin, size) {
  const h = Math.round(size * 1.6)
  const cards = [], axes = axisLabels(owner)
  const rows = new Map()
  function occupy(left, top, right, bottom) {
    for (let i = Math.floor(top / h); i <= Math.floor(bottom / h); i++) {
      if (!rows.has(i)) rows.set(i, [])
      rows.get(i).push({ left, top, right, bottom })
    }
  }
  function taken(x, y, w) {
    for (let i = Math.floor(y / h); i <= Math.floor((y + h) / h); i++)
      if (rows.get(i)?.some(r => r.left < x + w && r.right > x && r.top < y + h && r.bottom > y)) return true
    return false
  }

  const unique = new Set()
  for (const {x,y} of readings) {
    const key = Math.round(x) + ',' + Math.round(y)
    if (unique.has(key)) continue
    unique.add(key)
    occupy(x - 6, y - 6, x + 6, y + 6)
  }
  ctx.save()
  ctx.resetTransform()
  ctx.setLineDash([])
  for (const {x, y, curve, offset} of readings) {
    const key = Math.round(x) + ',' + Math.round(y)
    if (!unique.delete(key)) continue
    const text = coordinateLabel(owner, x, y)
    const w = Math.min(Math.ceil(ctx.measureText(text).width) + 14, Math.max(60, owner.w - 6))
    const gap = 11 + curve.sw / 2
    const margin = owner.w < 96 || owner.h < 38 ? -28 : 2
    const left = Math.min(0, x) + margin, right = Math.max(owner.w, x) - margin
    const top = Math.min(0, y) + margin, bottom = Math.max(owner.h, y) - margin
    ctx.lineWidth = h + curve.sw
    const path = readings.length <= 64 && curvePath(curve)
    const ref = path && curve.plot.reference && referenceCurve(owner, curve.plot.reference)
    let best, score = Infinity
    const slots = [[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1],[1,0],[-1,0],
      [1,-1.9],[-1,-1.9],[1,1.9],[-1,1.9],[1.7,-1.9],[-1.7,-1.9],[1.7,1.9],[-1.7,1.9]]
    for (const [dx,dy] of slots) {
      const u = x + dx * (gap + w/2) - w/2, v = y + dy * (gap + h/2) - h/2
      const a = Math.max(left, Math.min(right - w, u)), b = Math.max(top, Math.min(bottom - h, v))
      if (taken(a,b,w)) continue
      const cx = a + w/2, cy = b + h/2
      const tx = Math.max(a, Math.min(a + w, x)), ty = Math.max(b, Math.min(b + h, y))
      const d = Math.hypot(x - tx, y - ty)
      let cost = Math.abs(u - a) + Math.abs(v - b) + Math.max(0, d - gap * 1.5)
      if (origin && (Math.abs(cx - origin.x) < w/2 + 3 || Math.abs(cy - origin.y) < h/2 + 3)) cost += 45
      if (axes.some(r => r.left < a + w + 2 && r.right > a - 2 && r.top < b + h + 2 && r.bottom > b - 2)) cost += 100
      if (cost >= score) continue
      const crosses = (line, p) => [.06,.35,.65,.94].some(f => ctx.isPointInStroke(line,a + w*f - p.x,cy - p.y))
      if (path && crosses(path,offset)) cost += 95
      if (ref && crosses(curvePath(ref.curve),ref.offset)) cost += 45
      if (cost >= score) continue
      const leader = d > gap * 1.8 && { x: x + (tx-x)*(gap-4)/d, y: y + (ty-y)*(gap-4)/d, tx, ty }
      best = { x: a, y: b, w, h, text, color: curve.stroke, leader }
      score = cost
      if (!cost) break
    }
    if (!best) continue
    cards.push(best)
    occupy(best.x - 3, best.y - 3, best.x + w + 3, best.y + h + 3)
  }
  ctx.restore()
  return cards
}

const layouts = new WeakMap()
export function drawReadouts(ctx, owner, points, origin) {
  const readings = points.filter(p => p.curve.plot.readout)
  if (!readings.length || !owner.w || !owner.h) return
  const { plot, w, h, sw, stroke, cuts } = owner
  const size = Math.min(19, Math.max(13, Math.round(Math.min(w / 29, h / 16))))
  ctx.save()
  ctx.font = '600 ' + size + 'px "Segoe UI", "Microsoft YaHei", sans-serif'
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1.4
  ctx.setLineDash([])
  let layout = layouts.get(plot)
  if (!layout || layout.w !== w || layout.h !== h || layout.sw !== sw || layout.stroke !== stroke || layout.cuts !== cuts) {
    layout = { w, h, sw, stroke, cuts, cards: positions(ctx, owner, readings, origin, size) }
    layouts.set(plot, layout)
  }
  for (const card of layout.cards) {
    ctx.save()
    ctx.strokeStyle = card.color
    if (card.leader) {
      const { x,y,tx,ty } = card.leader
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.lineTo(tx,ty)
      ctx.stroke()
    }
    ctx.translate(card.x + card.w / 2, card.y + card.h / 2)
    if (Math.cos(owner.angle * Math.PI / 180) < 0) ctx.rotate(Math.PI)
    ctx.fillStyle = '#162839f5'
    ctx.beginPath()
    ctx.roundRect(-card.w / 2, -card.h / 2, card.w, card.h, 5)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#f6fbff'
    ctx.fillText(card.text, 0, -.5, card.w - 10)
    ctx.restore()
  }
  ctx.restore()
}
