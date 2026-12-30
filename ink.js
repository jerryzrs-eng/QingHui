// Preview density is independent of the stored stroke and final canvas.
export const inkLevels = {
  fast:     { title:'流畅', density:1.25, strength:.28, radius:.8 },
  balanced: { title:'均衡', density:1.75, strength:.44, radius:1 },
  stable:   { title:'稳定', density:2,    strength:.5,  radius:1.35 },
}

// Use screen pixels so the same hand motion feels consistent at every zoom.
// Keep the tip under the pointer. Once its next neighbour arrives, settle the
// previous point with a three-point filter that fades out at deliberate corners.
export function beginInk(o, { p, sx, sy, kind }, zoom, level = inkLevels.balanced) {
  const spacing = kind === 'touch' ? 1.25 : 0.5
  const radius = (kind === 'pen' ? 3 : 4) * level.radius
  const points = [{ x: sx, y: sy }]
  let previous, left = sx, top = sy, right = sx, bottom = sy
  // A tap still leaves a round dot.
  o.points = [[0, 0], [0.001, 0.001]]

  function sample({ clientX: x, clientY: y }) {
    const last = points.at(-1)
    if (Math.hypot(x - last.x, y - last.y) < (previous ? spacing : 2)) return
    if (previous) {
      const dx = (previous.x + x) / 2 - last.x
      const dy = (previous.y + y) / 2 - last.y
      const weight = Math.max(0, Math.min(1, 2 - Math.hypot(dx, dy) / radius)) * level.strength
      const settled = { x: last.x + dx * weight, y: last.y + dy * weight }
      points[points.length - 1] = settled
      // Only settled samples permanently enlarge the bounds.
      left = Math.min(left, settled.x)
      top = Math.min(top, settled.y)
      right = Math.max(right, settled.x)
      bottom = Math.max(bottom, settled.y)
    }
    previous = last
    points.push({ x, y })
  }

  return (event) => {
    const count = points.length
    // A busy frame can contain several input samples. Draw only once per batch.
    for (const e of event.getCoalescedEvents?.() || []) sample(e)
    sample(event)
    if (points.length === count) return false

    // Reuse normalized pairs. If the frame hasn't changed, only the old
    // tip and the new samples need updating.
    const tip = points.at(-1)
    const x = Math.min(left, tip.x), y = Math.min(top, tip.y)
    const w = Math.max(0.01 * zoom, Math.max(right, tip.x) - x)
    const h = Math.max(0.01 * zoom, Math.max(bottom, tip.y) - y)
    const nextX = p.x + (x - sx) / zoom, nextY = p.y + (y - sy) / zoom
    const same = o.x === nextX && o.y === nextY && o.w === w / zoom && o.h === h / zoom
    o.x = nextX
    o.y = nextY
    o.w = Math.max(0.01, w / zoom)
    o.h = Math.max(0.01, h / zoom)
    for (let i = same ? count - 1 : 0; i < points.length; i++) {
      const pair = (o.points[i] ??= [])
      pair[0] = (points[i].x - x) / w
      pair[1] = (points[i].y - y) / h
    }
    return true
  }
}
