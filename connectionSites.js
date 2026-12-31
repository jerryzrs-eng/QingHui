import { center, lineType, meta, rotate } from './model.js'
import { shapePath } from './shapes.js'
import { teachingModel, modelFrame } from './physics.js'
import { isPlot } from './curves.js'

const ctx = document.createElement('canvas').getContext('2d')
ctx.lineJoin = ctx.lineCap = 'round'
// Dragging replaces objects. Reuse local geometry across moves and rotations.
const cache = new Map()

// Start outside and find the first filled interval, even for hollow or concave paths.
// Secondary scan lines cover disconnected shapes such as paired brackets.
function contour(path, w, h, [site, x, y]) {
  const dx = w - 2 * x, dy = h - 2 * y
  for (const offset of [0, -0.25, 0.25, -0.4, 0.4, -0.5, 0.5]) {
    const u = x + (dy ? offset * w : 0), v = y + (dx ? offset * h : 0)
    // Nudge probes off exact vertex rows, where Canvas can include the gap
    // between disconnected edges (notably the two ends of a semi-ring).
    const inside = (t) => ctx.isPointInPath(path, u + dx * t + w * 1e-6, v + dy * t + h * 1e-6)
    for (let step = 0; step <= 32; step++) {
      let hi = step / 32, lo = hi - 1 / 32
      if (!inside(hi || 2e-6)) continue
      if (step || inside(-2e-6)) {
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2
          if (inside(mid)) hi = mid
          else lo = mid
        }
      }
      return [site, u + dx * hi, v + dy * hi]
    }
  }
}

function localSites(o, path) {
  const { type, w, h } = o
  if (o.junction) return [['center', w / 2, h / 2]]
  const model = teachingModel(o)
  if (model?.sites) return model.sites(o)
  const ports = meta(type)?.ports
  if (ports) return ports.map(([site, x, y]) => [site, w * x / 100, h * y / 100])
  const cx = w / 2, cy = h / 2
  const sides = [['n', cx, 0], ['e', w, cy], ['s', cx, h], ['w', 0, cy]]
  if (isPlot(type) || ['rect', 'roundRect', 'image', 'text', 'diamond'].includes(type)) return sides
  if (type === 'ellipse' || type === 'ring') {
    const dx = cx * Math.SQRT1_2, dy = cy * Math.SQRT1_2
    return [
      ...sides,
      ['nw', cx - dx, cy - dy], ['ne', cx + dx, cy - dy],
      ['sw', cx - dx, cy + dy], ['se', cx + dx, cy + dy],
    ]
  }
  if (type === 'triangle' || type === 'rightTriangle') {
    const peak = type === 'rightTriangle' ? 0 : (w * Math.round(o.peak ?? 50)) / 100
    return [['n', peak, 0], ['e', (peak + w) / 2, cy], ['s', cx, h], ['w', peak / 2, cy]]
  }
  if (['arc', 'pie', 'chord'].includes(type)) {
    const sweep = Math.round(o.sweep ?? meta(type).params.find((p) => p.key === 'sweep').default)
    // A narrow arc may miss both center lines. Space the four sites along its outer edge.
    if (sweep <= 270) {
      const step = (sweep * Math.PI) / 180 / 3
      return sides.map(([site], i) => [site, cx + cx * Math.sin(i * step), cy - cy * Math.cos(i * step)])
    }
  }
  if (type === 'flowCollate')
    return [sides[0], ['e', 0.75 * w, 0.25 * h], sides[2], ['w', 0.25 * w, 0.75 * h]]
  return sides.map((side) => contour(path, w, h, side)).filter(Boolean)
}

function geometry(o) {
  const params = meta(o.type)?.params.map(({ key }) => o[key])
  const key = [o.type, o.w, o.h, params, o.junction, o.physics && JSON.stringify(o.physics),
    (o.physics || o.polarity) && o.angle].join('/')
  let item = cache.get(key)
  if (!item) {
    const frame = o.type === 'text' || o.type === 'image' || isPlot(o.type)
    const path = frame ? new Path2D() : shapePath(o, false)
    if (frame) path.rect(0, 0, o.w, o.h)
    item = { path, sites: localSites(o, path) }
    if (cache.size >= 128) cache.delete(cache.keys().next().value)
    cache.set(key, item)
  }
  return item
}

function worldSites(o, sites) {
  const c = center(o)
  return sites.map(([site, x, y]) => ({
    site,
    ...rotate({ x: o.x + x, y: o.y + y }, c, o.angle ?? 0),
  }))
}

export function connectionSites(o) {
  if (o.type === 'pen' || o.type === 'polyPath' || lineType(o.type)) return []
  const sites = worldSites(o,geometry(o).sites)
  if (!sites.some(q => q.site === 'center')) sites.push({ ...center(o), site:'center' })
  return sites
}

export function findConnection(objects, p, z, spring = false) {
  // Distances are screen pixels. Visit the front layer first to break ties.
  let result = null, best = 11 + 1e-7
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i]
    if (o.hidden || (spring ? o.type === 'phySpring' : o.locked) || o.type === 'pen' || o.type === 'polyPath' || lineType(o.type)) continue
    const q = o.angle ? rotate(p, center(o), -o.angle) : p
    const x = q.x - o.x, y = q.y - o.y
    const pad = 18 / z + (o.stroke === 'none' ? 0 : (o.sw ?? 0) / 2)
    const dynamic = teachingModel(o)?.sites
    if (!dynamic && (x < -pad || y < -pad || x > o.w + pad || y > o.h + pad)) continue
    if (dynamic) {
      const box = modelFrame(o), local = rotate(p,center(box),-box.angle)
      if (local.x < box.x-pad || local.y < box.y-pad || local.x > box.x+box.w+pad || local.y > box.y+box.h+pad) continue
    }
    const item = geometry(o)
    ctx.lineWidth = 2 * pad
    const inside = ctx.isPointInPath(item.path, x + o.w * 1e-6, y + o.h * 1e-6)
    const sites = worldSites(o, item.sites)
    if (spring && !sites.some(q => q.site === 'center')) sites.push({ ...center(o), site:'center' })
    if (!inside && !ctx.isPointInStroke(item.path, x, y) &&
        !sites.some(q => Math.hypot(q.x-p.x,q.y-p.y)*z < 12)) continue
    if (!result && sites.length) result = { target: o, sites, point: null }
    for (const point of sites) {
      const d = Math.hypot(point.x - p.x, point.y - p.y) * z
      if (d < best) {
        best = d
        result = { target: o, sites, point }
      }
    }
  }
  return result
}
