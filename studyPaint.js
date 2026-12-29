import { studies, studyResult, formatStudy, cursorKeys, velocityTime } from './study.js'
import { axisLabels } from './curveAxes.js'
import { graphCurve, graphLocalFrame, plotOrigin } from './plot.js'
import { curvePath } from './curves.js'

const blue = '#3585eb', orange = '#e97b32', violet = '#ae71e5', teal = '#19a997'
const finite = Number.isFinite
const valid = p => finite(p?.x) && finite(p?.y)

// All results are in the enclosing axes' coordinate system. The caller has
// applied the page transform and owner rotation, but no child transform.
function frame(ctx, { plot, w, h }) {
  const { xMin, yMin, xMax, yMax } = plot
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, w, h)
  ctx.clip()
  return {
    x: u => (u - xMin) * w / (xMax - xMin),
    y: v => (yMax - v) * h / (yMax - yMin),
  }
}

// Paint underneath the original ink. Each uninterrupted, single-sign piece
// closes to y = 0 independently, even if the baseline is outside the window.
export function drawStudyAreas(ctx, owner) {
  let map
  for (const { index, settings } of studies(owner)) {
    if (!settings.area) continue
    const { regions } = studyResult(owner, index)
    if (!regions.length) continue
    map ??= frame(ctx, owner)
    const base = plotOrigin(owner).y
    // Keep asymptotic values representable by the canvas path implementation.
    const edge = Math.max(1e6, owner.h * 2)
    for (const { sign, points } of regions) {
      if (points.length < 2 || !points.every(valid)) continue
      ctx.beginPath()
      ctx.moveTo(map.x(points[0].x), base)
      for (const p of points)
        ctx.lineTo(map.x(p.x), Math.max(-edge, Math.min(edge, map.y(p.y))))
      ctx.lineTo(map.x(points.at(-1).x), base)
      ctx.closePath()
      ctx.fillStyle = sign > 0 ? '#13bc9d50' : '#ff6f4552'
      ctx.fill()
    }
  }
  if (map) ctx.restore()
}

function segment(ctx, x, y, u, v, color, width, dash) {
  if (![x, y, u, v].every(finite)) return
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(u, v)
  ctx.stroke()
}

// Intersect the mathematical tangent with both coordinate intervals before
// projection. A slope of 1 need not form a 45 degree angle on the board.
function tangent(ctx, map, { xMin, xMax, yMin, yMax }, p, m) {
  if (!valid(p) || !finite(m)) return
  if (m) {
    const u = p.x + (yMin - p.y) / m, v = p.x + (yMax - p.y) / m
    xMin = Math.max(xMin, Math.min(u, v))
    xMax = Math.min(xMax, Math.max(u, v))
  }
  if (xMin >= xMax) return
  const y = x => map.y(p.y + m * (x - p.x))
  segment(ctx, map.x(xMin), y(xMin), map.x(xMax), y(xMax), teal, 2.2, [10, 4])
}

function dot(ctx, { x, y, radius, color, name, kind }) {
  ctx.fillStyle = color
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = name ? 1.9 : 1.5
  ctx.beginPath()
  if (kind === '交点') {
    ctx.moveTo(x, y - radius)
    ctx.lineTo(x + radius, y)
    ctx.lineTo(x, y + radius)
    ctx.lineTo(x - radius, y)
    ctx.closePath()
  } else ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}

// Reserve every dot and tick before choosing positions. Small plots lose
// secondary labels first. The panel retains all numerical results.
function labels(ctx, owner, dots, totals, origin, size) {
  const { w, h } = owner
  if (w < 28 || h < 24 || !totals.length && !dots.some(p => p.text)) return
  const occupied = [...axisLabels(owner)]
  for (const { x, y, radius } of dots) {
    const r = radius + 2
    occupied.push({ left:x-r, right:x+r, top:y-r, bottom:y+r })
  }
  const height = Math.round(size * 1.56)
  ctx.font = '600 ' + size + 'px "Segoe UI", "Microsoft YaHei", sans-serif'
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1.4
  const flip = Math.cos(owner.angle * Math.PI / 180) < 0
  let count = 0, attempts = 0
  const limit = Math.min(24, Math.ceil(w * h / (size * size * 18)))
  // A bounded number of local probes keeps the answers off the curve even
  // when the object's horizontal and vertical units have different scales.
  const paths = new Map()
  let probes = 96
  function crosses(index, left, width, cy) {
    if (probes-- <= 0) return false
    if (!paths.has(index)) {
      const curve = index < 0 ? owner : graphCurve(owner, index)
      paths.set(index, { ...graphLocalFrame(owner, index), path:curvePath(curve), sw:curve.sw })
    }
    const { x, y, path, sw } = paths.get(index)
    ctx.save()
    ctx.resetTransform()
    ctx.lineWidth = height + sw
    const hit = [.12,.38,.62,.88].some(f => ctx.isPointInStroke(path, left + width * f - x, cy - y))
    ctx.restore()
    return hit
  }
  function place(text, color, index, point) {
    if (!text || count >= limit || attempts++ > 44) return
    const width = Math.ceil(ctx.measureText(text).width) + 13
    if (width > w - 4) return
    const gap = (point?.radius ?? 0) + 6
    const places = point ? [[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1],[1,0],[-1,0]] :
      [[0,0],[1,0],[0,1],[1,1],[.5,0],[.5,1],[0,.2],[1,.2],[0,.8],[1,.8]]
    let box, best = Infinity
    for (const [dx, dy] of places) {
      const x = point ? point.x + dx * (gap + width / 2) - width / 2 : 5 + dx * (w - width - 10)
      const y = point ? point.y + dy * (gap + height / 2) - height / 2 : 5 + dy * (h - height - 10)
      const left = Math.max(2, Math.min(x, w - width - 2)), right = left + width
      const top = Math.max(2, Math.min(y, h - height - 2)), bottom = top + height
      if (occupied.some(r => left < r.right + 2 && right > r.left - 2 &&
          top < r.bottom + 2 && bottom > r.top - 2)) continue
      let cost = Math.abs(left - x) + Math.abs(top - y)
      if (origin && ((left < origin.x && right > origin.x) || (top < origin.y && bottom > origin.y))) cost += 35
      if (cost >= best) continue
      if (crosses(index, left, width, top + height / 2)) cost += 70
      if (cost >= best) continue
      box = { left, top, right, bottom }
      best = cost
      if (!cost) break
    }
    if (!box) return false
    count++
    occupied.push(box)
    ctx.save()
    ctx.translate(box.left + width / 2, box.top + height / 2)
    if (flip) ctx.rotate(Math.PI)
    ctx.beginPath()
    ctx.roundRect(-width / 2, -height / 2, width, height, 5)
    ctx.fillStyle = '#112333f5'
    ctx.fill()
    ctx.strokeStyle = color
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.fillText(text, 0, -.5)
    ctx.restore()
    return true
  }
  for (const p of dots) if (p.name && !place(p.text, p.color, p.index, p)) place(p.name, p.color, p.index, p)
  for (const item of totals) place(item.text, item.color, item.index)
  for (const p of dots) if (!p.name && p.text) place(p.text, p.color, p.index, p)
}

export function drawStudies(ctx, owner) {
  const tracks = studies(owner)
  if (!tracks.length) return
  const { w, h, plot } = owner
  const map = frame(ctx, owner), origin = plotOrigin(owner)
  const size = Math.max(12, Math.min(18, Math.round(Math.min(w / 28, h / 16))))
  const dots = [], totals = [], velocity = velocityTime(plot)
  ctx.lineJoin = ctx.lineCap = 'round'
  // A guide ending at an axis must not run through its printed tick values.
  const ticks = axisLabels(owner)
  if (ticks.length) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    for (const r of ticks) ctx.rect(r.left, r.top, r.right - r.left, r.bottom - r.top)
    ctx.clip('evenodd')
  }
  for (const { index, settings:s } of tracks) {
    const r = studyResult(owner, index)
    const { a, b } = r
    const features = new Map()
    function point(p, color, kind, name) {
      if (!valid(p)) return
      const x = map.x(p.x), y = map.y(p.y)
      if (x < -1e-5 || x > w + 1e-5 || y < -1e-5 || y > h + 1e-5) return
      if (name) {
        segment(ctx, x, y, x, origin.y, color, 1.5, [4, 4])
        segment(ctx, x, y, origin.x, y, color, 1.5, [4, 4])
      }
      // A zero can also be an intersection or an extremum. Label it once.
      const xy = ' (' + formatStudy(p.x) + ', ' + formatStudy(p.y) + ')'
      const location = Math.round(x*1000) + ',' + Math.round(y*1000)
      const previous = features.get(location)
      if (previous && !name) {
        if (s.values) previous.text = kind + '·' + previous.text
        return
      }
      const text = s.values ? (name || kind) + xy : name
      const entry = { x, y, radius: size * (name ? .49 : .33), name, kind, color, text, index }
      if (!name) features.set(location,entry)
      dots.push(entry)
    }
    if (s.symmetry) for (const x of r.symmetry) {
      segment(ctx, map.x(x), 0, map.x(x), h, violet, 1.6, [7, 4, 1, 4])
    }
    if (s.secant && valid(a) && valid(b) && finite(r.secant))
      segment(ctx, map.x(a.x), map.y(a.y), map.x(b.x), map.y(b.y), violet, 2.3, [8, 4])
    if (s.tangent) tangent(ctx, map, plot, a, r.tangent)
    if (s.zeros) for (const p of r.zeros) point(p, teal, '零点')
    if (s.extrema) for (const p of r.extrema) point(p, '#d78e12', p.kind === 'max' ? '极大' : '极小')
    if (s.intersections) for (const p of r.intersections) point(p, violet, '交点')
    for (const key of cursorKeys(s)) point(r[key], key === 'a' ? blue : orange, '', key.toUpperCase())
    if (!s.values) continue
    if (s.area && finite(r.area) && finite(r.distance)) {
      totals.push({ text:(velocity ? '位移 ' : '有向面积 ') + formatStudy(r.area), color:teal, index })
      totals.push({ text:(velocity ? '路程 ' : '绝对面积 ') + formatStudy(r.distance), color:orange, index })
    }
    if (s.tangent && finite(r.tangent)) totals.push({ text:'切线 k = ' + formatStudy(r.tangent), color:teal, index })
    if (s.secant && finite(r.secant)) {
      totals.push({ text:'割线 k = ' + formatStudy(r.secant), color:violet, index })
      totals.push({ text:(velocity ? 'Δt = ' : 'Δx = ') + formatStudy(r.dx) +
        (velocity ? '   Δv = ' : '   Δy = ') + formatStudy(r.dy), color:violet, index })
    }
  }
  if (ticks.length) ctx.restore()
  ctx.setLineDash([])
  for (const p of dots) if (!p.name) dot(ctx, p)
  for (const p of dots) if (p.name) dot(ctx, p)
  labels(ctx, owner, dots, totals, plot.axes && origin, size)
  ctx.restore()
}
