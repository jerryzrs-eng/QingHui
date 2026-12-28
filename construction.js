import { rampGeometry } from './physicsRamp.js'

const radians = Math.PI / 180
const isLine = o => o?.type === 'line' && !o.trace
export const isVector = o => o?.type === 'arrow' && !o.trace && (o.heads ?? 1) === 1
const source = o => isLine(o) || isVector(o)

// The application stores a minimum width and height of .01, even on a
// horizontal or vertical line. Don't let this create a spurious component.
export function axisOf(o) {
  if (!o) return null
  const { w, h } = o
  const angle = (o.angle || 0) * radians, c = Math.cos(angle), s = Math.sin(angle)
  const world = (x, y) => ({ x:o.x + w/2 + x*c - y*s, y:o.y + h/2 + x*s + y*c })
  if (o.type === 'phyRamp' || o.type === 'phyRampBlock') {
    if (!o.physics) return null
    const { foot, top } = rampGeometry(o)
    return [foot,top].map(p => world(p.x - w/2, p.y - h/2))
  }
  if (!source(o)) return null
  const x = w <= .01 ? 0 : (o.flipX ? -w : w)/2
  const y = h <= .01 ? 0 : (!!o.flipX !== !!o.flipY ? -h : h)/2
  return x || y ? [world(-x,-y), world(x,y)] : null
}

export function analysisFor(o, ref, flags = {}) {
  if (!source(o) || (ref && o.id != null && o.id === ref.id)) return null
  const from = axisOf(o)
  if (!from) return null
  const to = ref ? axisOf(ref) : null
  if (ref && !to) return null
  const directed = isVector(ref)
  return {
    ref: ref?.id ?? null,
    dx: to ? to[1].x - to[0].x : 1,
    dy: to ? to[1].y - to[0].y : 0,
    ox: to ? to[0].x - from[0].x : 0,
    oy: to ? to[0].y - from[0].y : 0,
    directed, angle:!!flags.angle, projection:!!flags.projection,
    resolve:!!flags.resolve, sum:!!flags.sum && directed && isVector(o),
    guides:flags.guides !== false, labels:flags.labels !== false,
  }
}

export function throughPoint(ref, kind, point, length) {
  const pair = axisOf(ref)
  if (!pair || !Number.isFinite(length) || length <= 0 ||
      (kind !== 'parallel' && kind !== 'perpendicular')) return null
  const [a,b] = pair
  let x = b.x-a.x, y = b.y-a.y
  const scale = length / (2 * Math.hypot(x,y))
  if (!Number.isFinite(scale)) return null
  if (kind === 'perpendicular') [x,y] = [-y,x]
  return [-scale,scale].map(k => ({ x:point.x + x*k, y:point.y + y*k }))
}

// Construction lines only depend on the direction of a reference. A diagram
// never changes its owner's axis, so reciprocal angle readings are harmless.
// Order dependent lines iteratively, including long chains in imported files.
export function constructionOrder(objects) {
  const children = new Map(), order = []
  let count = 0
  for (const o of objects.values()) {
    if (!o.construction) continue
    count++
    const { ref } = o.construction
    if (!objects.get(ref)?.construction) order.push(o.id)
    else {
      if (!children.has(ref)) children.set(ref,[])
      children.get(ref).push(o.id)
    }
  }
  for (const id of order) {
    const next = children.get(id)
    if (next) for (const child of next) order.push(child)
  }
  return order.length === count ? order : null
}

const same = (a,b) => Math.abs(a-b) < 1e-8
function orient(o, ref) {
  const from = axisOf(o), to = axisOf(ref)
  if (!isLine(o) || !from || !to) return null
  const angle = ([a,b]) => Math.atan2(b.y-a.y,b.x-a.x) / radians
  const target = angle(to) + (o.construction.kind === 'perpendicular' ? 90 : 0)
  const delta = (target - angle(from) + 540) % 360 - 180
  if (same(delta,0)) return o
  if (o.locked) return null
  // Rotate about the selected point (the midpoint). Recomputing an axis-
  // aligned rectangle on every turn would accumulate minimum-extent errors.
  const next = (((o.angle + delta) % 360) + 360) % 360
  return { ...o, angle:next }
}

export const hasGeometry = o => o.analysis || o.construction || o.vector
export function syncGeometry(list) {
  const objects = new Map(list.map(o => [o.id,o]))
  const order = constructionOrder(objects)
  for (const id of order ?? list.filter(o=>o.construction).map(o=>o.id)) {
    const o = objects.get(id)
    const updated = order && orient(o,objects.get(o.construction.ref))
    if (!updated) {
      const { construction, ...free } = o
      objects.set(id,free)
    } else if (updated !== o) objects.set(id,updated)
  }
  for (let i = 0; i < list.length; i++) {
    let o = objects.get(list[i].id)
    if (o.vector && (!isVector(o) || o.force != null)) {
      o = { ...o }
      delete o.vector
    }
    if (o.construction && (o.startLink || o.endLink)) {
      o = { ...o }
      delete o.startLink
      delete o.endLink
    }
    const a = o.analysis
    if (a) {
      const target = a.ref && objects.get(a.ref)
      let next = a.ref === null ? a : target && analysisFor(o,target,a)
      if (next && (a.sum !== next.sum || next.sum && !isVector(o))) {
        next = a.angle || a.projection || a.resolve ? { ...next,sum:false } : null
      }
      if (next && next.directed === a.directed && next.sum === a.sum &&
          ['dx','dy','ox','oy'].every(key=>same(next[key],a[key]))) next = a
      if (o.locked && next !== a) next = { ...a,ref:null }
      if (!source(o)) next = null
      if (next !== a) {
        o = { ...o }
        if (next) o.analysis = next
        else delete o.analysis
      }
    }
    list[i] = o
  }
}
