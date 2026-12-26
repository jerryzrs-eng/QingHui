import { center, rotate } from './model.js'
import { connectionSites } from './connectionSites.js'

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
  return objects.filter((o) => linked(o) && !ids.has(o.id) && touches(o, ids))
}

// Transforming a line on its own frees it. If one of its targets is part
// of the selection, keep both bindings, including one outside the group.
export function detachStandalone(items) {
  if (!items.some(linked)) return items
  const ids = new Set(items.map((o) => o.id))
  for (const o of items) {
    if (!linked(o) || touches(o, ids)) continue
    delete o.startLink
    delete o.endLink
  }
  return items
}

// During a drag only the selected objects and their related lines can change.
// Compute each target's sites once, even when many lines share a shape.
export function syncConnections(board, changed = board.objects) {
  if (!changed.some(linked)) return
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
  board.objects.forEach((o, i) => {
    if (!lines.has(o)) return
    const [a, b] = lineEnds(o)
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
    if (moved && line.force != null && start && !end) {
      line.x += start.x - a.x
      line.y += start.y - a.y
    } else if (moved) setEnds(line, start || a, end || b)
    board.objects[i] = line
  })
}
