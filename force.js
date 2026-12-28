// Keep the component axes and labels upright in page space. Their origin is
// the arrow's midpoint, so translation and panning reuse the same geometry.
const cache = new WeakMap()
let measure
const font = (size) => 'italic 600 ' + size + 'px Cambria, "Times New Roman", "Microsoft YaHei", serif'

export function symbolParts(name) {
  const split = name.indexOf('_')
  return split > 0 && split < name.length-1 ? [name.slice(0, split),name.slice(split+1)] : [name,'']
}

function layout(o) {
  const { w, h, angle, flipX, flipY, sw, arrowSize = 16, force } = o
  const components = o.components && !o.analysis?.resolve && !o.analysis?.projection
  const old = cache.get(o)
  if (old && old.w === w && old.h === h && old.angle === angle && old.flipX === flipX &&
      old.flipY === flipY && old.sw === sw && old.arrowSize === arrowSize &&
      old.force === force && old.components === components) return old

  const rad = angle * Math.PI / 180
  const c = Math.cos(rad), s = Math.sin(rad)
  const dx = flipX ? -w : w, dy = !!flipX !== !!flipY ? -h : h
  const x = (dx * c - dy * s) / 2, y = (dx * s + dy * c) / 2
  const radius = Math.max(3.5, sw * 1.15)
  const dot = new Path2D()
  dot.arc(-x, -y, radius, 0, 2 * Math.PI)
  const labels = []
  const size = Math.min(44, 20 + sw * 1.5)
  const gap = Math.max(8, sw * 1.5)
  const sx = Math.sign(x), sy = Math.sign(y)
  let left = -Math.abs(x) - radius, right = -left
  let top = -Math.abs(y) - radius, bottom = -top
  function label(u, v, side, above, sub) {
    if (!force) return
    measure ??= document.createElement('canvas').getContext('2d')
    const em = sub ? size * 0.86 : size
    const [main, suffix] = symbolParts(force)
    const index = suffix + (sub || '')
    measure.font = font(em)
    const width = measure.measureText(main).width
    measure.font = font(em * .68)
    const total = width + (index ? em * .06 + measure.measureText(index).width : 0)
    const center = u + side * (gap + total / 2)
    const baseline = v + above * (gap + em * 0.6) + em * 0.32
    const l = center - total / 2 - em * 0.12, r = center + total / 2 + em * 0.16
    const t = baseline - em, b = baseline + em * (index ? .55 : .46)
    left = Math.min(left, l)
    top = Math.min(top, t)
    right = Math.max(right, r)
    bottom = Math.max(bottom, b)
    labels.push({ em, x: center - total / 2, baseline, width, main, index, l, r, t, b })
  }
  const vertical = Math.abs(y) > Math.abs(x) * 1.6
  label(x, y, vertical ? 0 : sx, vertical ? sy : 0)

  // At an axis-aligned direction one component is zero. Avoid painting a
  // duplicate arrow over the resultant, including the 0.01 minimum extent.
  let axes, heads, guides
  if (components && Math.min(Math.abs(x), Math.abs(y)) * 2 > radius * 2) {
    axes = new Path2D()
    heads = new Path2D()
    guides = new Path2D()
    guides.moveTo(x, -y)
    guides.lineTo(x, y)
    guides.lineTo(-x, y)
    function component(u, v, ux, uy) {
      const len = Math.hypot(u + x, v + y)
      const n = Math.min(len * 0.44, Math.max(9, arrowSize * 0.75, sw * 1.5))
      const ax = u - n * ux, ay = v - n * uy
      axes.moveTo(-x, -y)
      axes.lineTo(ax, ay)
      heads.moveTo(u, v)
      heads.lineTo(ax + n * uy * 0.4, ay - n * ux * 0.4)
      heads.lineTo(ax - n * uy * 0.4, ay + n * ux * 0.4)
      heads.closePath()
    }
    component(x, -y, sx, 0)
    component(-x, y, 0, sy)
    label(0, -y, 0, -sy, 'x')
    label(-x, 0, -sx, 0, 'y')
  }
  const item = { w, h, angle, flipX, flipY, sw, arrowSize, force, components,
    rad, c, s, dot, axes, heads, guides, labels, left, right, top, bottom }
  cache.set(o, item)
  return item
}

export function forceBounds(o) {
  const { left, right, top, bottom } = layout(o)
  return { x: o.x + o.w / 2 + left, y: o.y + o.h / 2 + top, w: right - left, h: bottom - top }
}

// Eraser masks are defined in the rotated arrow frame, which may have
// almost zero height even when both projected components are long.
export function forceClipMargin(o) {
  const { left, right, top, bottom } = layout(o)
  return Math.hypot(Math.max(-left, right), Math.max(-top, bottom))
}

export function hitForce(ctx, o, x, y) {
  const { c, s, dot, axes, heads, guides, labels } = layout(o)
  const u = (x - o.w / 2) * c - (y - o.h / 2) * s
  const v = (x - o.w / 2) * s + (y - o.h / 2) * c
  return ctx.isPointInPath(dot, u, v) ||
    (axes && (ctx.isPointInStroke(axes, u, v) || ctx.isPointInPath(heads, u, v) ||
      ctx.isPointInStroke(guides, u, v))) ||
    labels.some(({ l, r, t, b }) => u >= l && u <= r && v >= t && v <= b)
}

export function drawForce(ctx, o) {
  const { rad, dot, axes, heads, guides, labels } = layout(o)
  ctx.save()
  ctx.translate(o.w / 2, o.h / 2)
  ctx.rotate(-rad)
  ctx.fillStyle = o.stroke
  if (axes) {
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * 0.62
    ctx.lineWidth = Math.max(1, o.sw * 0.4)
    ctx.setLineDash([5, 6])
    ctx.stroke(guides)
    ctx.globalAlpha = alpha * 0.86
    ctx.lineWidth = Math.max(1, o.sw * 0.65)
    ctx.setLineDash([])
    ctx.stroke(axes)
    ctx.fill(heads)
    ctx.globalAlpha = alpha
  }
  ctx.fill(dot)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  for (const { x, baseline, em, width, main, index } of labels) {
    ctx.font = font(em)
    ctx.fillText(main, x, baseline)
    if (index) {
      ctx.font = font(em * 0.68)
      ctx.fillText(index, x + width + em * 0.06, baseline + em * 0.22)
    }
  }
  ctx.restore()
}
