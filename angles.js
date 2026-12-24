const rad = Math.PI / 180
const diagonals = [30, 37, 45, 53, 60]
const directions = [0, 15, ...diagonals, 75, 90]
const near = (raw, targets = directions, threshold = 2) =>
  targets.find((a) => Math.abs(raw - a) <= threshold + 1e-9)

// A straight line is stored as a diagonal inside its frame. Snap the visible
// direction, even if the line was originally drawn at an arbitrary angle.
export function lineOffset(o) {
  if (!['line', 'arrow', 'straightDoubleArrow'].includes(o.type)) return 0
  const diagonal = Math.atan2(o.h, o.w) / rad
  return (o.flipX ? 180 : 0) + (o.flipY ? -diagonal : diagonal)
}

// Each quarter turn has the same targets, including both sides of the 0° seam.
export function snapAngle(raw, snap = true, shift = false) {
  let angle = Math.round(raw)
  if (shift) angle = Math.round(raw / 15) * 15
  else if (snap) {
    const base = Math.floor(raw / 90) * 90
    const special = near(raw - base)
    if (special != null) angle = base + special
  }
  return ((angle % 360) + 360) % 360
}

export function snapPoint(start, point, z, snap = true, shift = false, frame = false) {
  if (!snap && !shift) return point
  const dx = point.x - start.x, dy = point.y - start.y
  const w = Math.abs(dx), h = Math.abs(dy)
  const length = Math.hypot(w, h)
  if (!shift && length * z < 8) return point
  const raw = Math.atan2(h, w) / rad
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1

  if (frame) {
    // Pin the longer side. Never collapse a box to a line, or pull the
    // pointer far off course on large frames. Keep exact 4:3 / 3:4 boxes.
    const angle = shift ? 45 : near(raw, diagonals, 1.25)
    if (angle == null) return point
    const acute = Math.min(angle, 90 - angle)
    const ratio = acute === 45 ? 1 : acute === 37 ? 0.75 : Math.tan(acute * rad)
    const wide = angle < 45 || (angle === 45 && w >= h)
    const size = (wide ? w : h) * ratio
    if (!shift && Math.abs(size - (wide ? h : w)) * z > 5) return point
    return wide ? { x: point.x, y: start.y + sy * size } : { x: start.x + sx * size, y: point.y }
  }

  // A free line preserves its length and is not quantized between targets.
  const angle = shift ? Math.round(raw / 45) * 45 : near(raw)
  if (angle == null) return point
  if (angle === 0) return { x: start.x + sx * length, y: start.y }
  if (angle === 90) return { x: start.x, y: start.y + sy * length }
  return {
    x: start.x + sx * length * Math.cos(angle * rad),
    y: start.y + sy * length * Math.sin(angle * rad),
  }
}
