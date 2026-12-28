import { center, rotate } from './model.js'
import { springGeometry } from './physicsSpring.js'
import { connectionSites } from './connectionSites.js'
import { hasGeometry, isVector, syncGeometry } from './construction.js'

// The handles are named by box corner, while links keep their direction
// when either endpoint crosses the other or the connector is rotated.
export function handleLink(o, handle) {
  return handle.includes('e') === !!o.flipX ? 'startLink' : 'endLink'
}

export function lineEnds(o) {
  const c = center(o)
  const x = o.flipX ? o.w : 0
  const y = !!o.flipX !== !!o.flipY ? o.h : 0
  return [
    rotate({ x: o.x + x, y: o.y + y }, c, o.angle),
    rotate({ x: o.x + o.w - x, y: o.y + o.h - y }, c, o.angle),
  ]
}

export function setEnds(o, start, end) {
  const local = rotate(end, start, -o.angle)
  const dx = local.x - start.x, dy = local.y - start.y
  o.w = Math.max(0.01, Math.abs(dx))
  o.h = Math.max(0.01, Math.abs(dy))
  o.x = (start.x + end.x - o.w) / 2
  o.y = (start.y + end.y - o.h) / 2
  o.flipX = dx < -1e-8
  o.flipY = o.flipX !== (dy < -1e-8)
}

const linked = (o) => o.startLink || o.endLink
const touches = (o, ids) => ids.has(o.startLink?.id) || ids.has(o.endLink?.id)

// Keep the original lines for the duration of the drag, including Esc rollback.
export function relatedLines(objects, items) {
  const ids = new Set(items.map((o) => o.id))
  const dependents = new Map()
  for (const o of objects) {
    if (!linked(o) && !hasGeometry(o)) continue
    for (const key of [o.startLink?.id, o.endLink?.id, o.construction?.ref, o.analysis?.ref]) {
      if (!key) continue
      if (!dependents.has(key)) dependents.set(key,[])
      dependents.get(key).push(o)
    }
  }
  // Include lines constructed from other lines and projections onto them.
  // The visited set also handles two arrows displaying each other's angle.
  const result = []
  for (const id of ids) {
    const children = dependents.get(id)
    if (!children) continue
    for (const o of children) if (!ids.has(o.id)) {
      result.push(o)
      ids.add(o.id)
    }
  }
  return result
}

// Transforming a line on its own frees it. If one of its targets is part
// of the selection, keep both bindings, including one outside the group.
export function detachStandalone(items) {
  if (!items.some(linked)) return items
  const ids = new Set(items.map((o) => o.id))
  for (const o of items) {
    if (o.type === 'phySpring' || !linked(o) || touches(o, ids)) continue
    delete o.startLink
    delete o.endLink
  }
  return items
}

function springEnds(o) {
  const { a,b } = springGeometry(o)
  return [a,b].map(p => rotate({x:o.x+p.x,y:o.y+p.y},center(o),o.angle))
}

function setSpringEnds(o,start,end) {
  const p = { ...o.physics }
  for (const [key,q] of [['a',start],['b',end]]) if (q) {
    const local = rotate(q,center(o),-o.angle)
    p[key+'x'] = (local.x-o.x)*100/o.w
    p[key+'y'] = (local.y-o.y)*100/o.w
  }
  o.physics = p
}

export function keepSpringPins(o,source) {
  if (o.type !== 'phySpring' || !(source.physics.pinA || source.physics.pinB)) return
  const [a,b] = springEnds(source)
  setSpringEnds(o,source.physics.pinA && a,source.physics.pinB && b)
}

// During a drag only the selected objects and their related lines can change.
// Compute each target's sites once, even when many lines share a shape.
export function syncConnections(board, changed = board.objects) {
  if (changed.some(linked)) syncEndpoints(board,changed)
  if (changed.some(hasGeometry)) syncGeometry(board.objects)
}

function syncEndpoints(board, changed) {
  const lines = new Set(changed.filter(linked))
  const targets = new Map()
  for (const line of lines) {
    if (line.startLink) targets.set(line.startLink.id, null)
    if (line.endLink) targets.set(line.endLink.id, null)
  }
  for (const o of board.objects)
    if (targets.has(o.id)) targets.set(o.id, connectionSites(o))
  function resolve(link) {
    return link && targets.get(link.id)?.find((p) => p.site === link.site)
  }
  // The file format keeps a 0.01 minimum width and height. A perfectly
  // horizontal or vertical line straddles its true coordinate by 0.005.
  const shifted = (p, site) => site && Math.hypot(p.x - site.x, p.y - site.y) > 0.008
  // First update springs, then wires and force arrows attached to them.
  // This ordering does not depend on which object was placed on top.
  function sync(o,i) {
    const spring = o.type === 'phySpring'
    const [a, b] = spring ? springEnds(o) : lineEnds(o)
    const start = resolve(o.startLink), end = resolve(o.endLink)
    const moved = shifted(a, start) || shifted(b, end)
    if (!moved && (!o.startLink || start) && (!o.endLink || end)) return
    const line = { ...o }
    if (!start) delete line.startLink
    if (!end) delete line.endLink
    // A protected line must not be dragged indirectly by a free target.
    // Detach only endpoints that actually moved, retaining the geometry.
    if (moved && line.locked) {
      if (shifted(a, start)) delete line.startLink
      if (shifted(b, end)) delete line.endLink
      board.objects[i] = line
      return
    }
    // A single attached force translates with its point of application.
    // Preserve its magnitude and direction unless both ends are constrained.
    if (moved && spring) setSpringEnds(line,start,end)
    else if (moved && start && !end && isVector(line) &&
        (line.force != null || line.vector || line.analysis)) {
      line.x += start.x - a.x
      line.y += start.y - a.y
    } else if (moved) setEnds(line, start || a, end || b)
    board.objects[i] = line
    if (spring && targets.has(o.id)) targets.set(o.id,connectionSites(line))
  }
  for (const spring of [true,false]) board.objects.forEach((o,i) => {
    if (lines.has(o) && (o.type === 'phySpring') === spring) sync(o,i)
  })
}
