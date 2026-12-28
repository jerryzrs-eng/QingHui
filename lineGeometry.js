import { check, number, record } from './validateValues.js'

// The two normal connector endpoints remain the anchors for all these paths.
// Store bends in the chord's frame so linked or rotated ends can move freely.
const rad = Math.PI / 180
const turn = Math.PI * 2
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const round = (n) => Math.round(n * 100) / 100
const add = (a, b, k = 1) => ({ x: a.x + k * b.x, y: a.y + k * b.y })
const dot = (a, b) => a.x * b.x + a.y * b.y
const direction = (angle) => ({ x: Math.cos(angle), y: Math.sin(angle) })
const normal = ({ x, y }) => ({ x: y, y: -x })
const circular = (kind) => kind === 'arc' || kind === 'arcArrow'
export const centerTrace = (kind) => circular(kind) || kind === 'semi'
export const hasCircleCenter = (o) => o.trace ? centerTrace(o.trace.kind)
  : ['ellipse', 'ring', 'arc', 'pie', 'chord'].includes(o.type)

export function createTrace(kind) {
  if (kind === 'dimension') return { kind, label: 'd', guides: false, offset: 0 }
  if (kind === 'free') return { kind, ax: -1 / 6, ay: 0.1, bx: 1 / 6, by: -0.1 }
  if (kind === 'semi') return { kind, sweep: 180 }
  check(circular(kind), '未知的线条类型')
  return { kind, sweep: 90 }
}

export function readTrace(raw) {
  check(record(raw))
  const trace = createTrace(raw.kind)
  if (raw.kind === 'dimension') {
    check(typeof raw.label === 'string' && raw.label.length <= 24 && !/[\u0000-\u001f]/.test(raw.label))
    check(typeof raw.guides === 'boolean')
    trace.label = raw.label.trim() || 'd'
    trace.guides = raw.guides
    trace.offset = number(raw.offset, -100, 100)
  } else if (raw.kind === 'free') {
    for (const key of ['ax', 'ay', 'bx', 'by']) trace[key] = number(raw[key], -1.5, 1.5)
  } else {
    trace.sweep = number(raw.sweep, -285, 285)
    check(Math.abs(trace.sweep) >= 2 && (raw.kind !== 'semi' || Math.abs(trace.sweep) === 180))
  }
  return trace
}

function frame(o) {
  const a = { x: o.flipX ? o.w : 0, y: !!o.flipX !== !!o.flipY ? o.h : 0 }
  const b = { x: o.w - a.x, y: o.h - a.y }
  const m = { x: o.w / 2, y: o.h / 2 }
  const d = Math.hypot(o.w, o.h)
  const u = { x: (b.x - a.x) / d, y: (b.y - a.y) / d }, v = normal(u)
  const point = (x, y) => add(add(m, u, x), v, y)
  const angle = (o.angle || 0) * rad, r = direction(angle)
  function world(p) {
    const x = p.x - m.x, y = p.y - m.y
    return { x: o.x + m.x + x * r.x - y * r.y, y: o.y + m.y + x * r.y + y * r.x }
  }
  function local(p) {
    const x = p.x - o.x - m.x, y = p.y - o.y - m.y
    return { x: m.x + x * r.x + y * r.y, y: m.y - x * r.y + y * r.x }
  }
  return { a, b, m, d, u, v, point, angle, world, local }
}

function circle(f, t) {
  const sweep = t.sweep * rad, half = f.d / 2
  const center = f.point(0, -half / Math.tan(sweep / 2))
  const mid = f.point(0, half * Math.tan(sweep / 4))
  const start = Math.atan2(f.a.y - center.y, f.a.x - center.x)
  return { center, mid, start, sweep, radius: half / Math.abs(Math.sin(sweep / 2)) }
}

// A shallow arc's center can be far outside the chord rectangle. Use its
// true local point for ink, picking and bounds, never the selection frame.
function centerPoint(o, f) {
  return o.trace ? circle(f || frame(o), o.trace).center : { x: o.w / 2, y: o.h / 2 }
}
const dotRadius = (o) => clamp(2.75 + o.sw * 0.45, 3, 6)

export function drawCenterMarker(ctx, o) {
  const p = centerPoint(o)
  ctx.beginPath()
  ctx.arc(p.x, p.y, dotRadius(o), 0, turn)
  ctx.fillStyle = o.sw && o.stroke !== 'none' ? o.stroke : '#192737'
  // Keep the dot legible even with a matching solid shape fill.
  if (o.fill && o.fill !== 'none') {
    const hex = ctx.fillStyle.slice(1)
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
    ctx.strokeStyle = rgb[0] * .21 + rgb[1] * .72 + rgb[2] * .07 < 135 ? '#fff' : '#192737'
    ctx.lineWidth = 2.5
    ctx.setLineDash([])
    ctx.stroke()
  }
  ctx.fill()
}

export function hitCenter(o, x, y, pad) {
  const p = centerPoint(o)
  return Math.hypot(x - p.x, y - p.y) <= dotRadius(o) + pad
}

// Transient construction lines live on the selection overlay. Their width
// stays fixed on screen and they cannot leak into the export or draft.
export function drawTraceGuides(ctx, o, z) {
  const free = o.trace?.kind === 'free'
  if (!free && !hasCircleCenter(o)) return
  const f = frame(o)
  let dots
  ctx.save()
  ctx.beginPath()
  if (free) {
    // These are the tangent handles of the actual Bézier, distinct from
    // the gold on-curve grips that the teacher drags.
    const { c1, c2 } = cubic(f, o.trace)
    dots = [f.world(c1), f.world(c2)]
    segment(ctx, f.world(f.a), dots[0])
    segment(ctx, f.world(f.b), dots[1])
  } else {
    const c = f.world(centerPoint(o, f))
    dots = [c]
    if (o.trace) {
      for (const p of [f.a, f.b]) segment(ctx, c, f.world(p))
    } else {
      segment(ctx, f.world({ x: 0, y: f.m.y }), f.world({ x: o.w, y: f.m.y }))
      segment(ctx, f.world({ x: f.m.x, y: 0 }), f.world({ x: f.m.x, y: o.h }))
    }
  }
  ctx.setLineDash([6 / z, 5 / z])
  ctx.lineWidth = 1.5 / z
  ctx.strokeStyle = '#529cff'
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = free ? '#529cff' : '#ffca49'
  ctx.strokeStyle = free ? '#fff' : '#594208'
  for (const p of dots) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 4.5 / z, 0, turn)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

// Interpolate the two draggable points at t=1/3 and 2/3. Dragging a grip
// moves the actual curve under the finger and preserves the other grip.
function cubic(f, t) {
  const p = f.point(f.d * t.ax, f.d * t.ay), q = f.point(f.d * t.bx, f.d * t.by)
  const control = (a, b, x, y) => ({
    x: 3 * a.x - 1.5 * b.x - 5 * x.x / 6 + y.x / 3,
    y: 3 * a.y - 1.5 * b.y - 5 * x.y / 6 + y.y / 3,
  })
  return { p, q, c1: control(p, q, f.a, f.b), c2: control(q, p, f.b, f.a) }
}

const font = '500 22px "Segoe UI", "Microsoft YaHei", sans-serif'
let measure
function dimension(f, o) {
  const text = o.trace.label.trim() || 'd'
  if (!measure && typeof document !== 'undefined') {
    measure = document.createElement('canvas').getContext('2d')
    measure.font = font
  }
  const half = (measure ? measure.measureText(text).width : text.length * 14) / 2 + 4
  const angle = Math.atan2(f.u.y, f.u.x)
  const reversed = Math.cos(angle + f.angle) < 0
  const size = Math.min(Math.max(o.arrowSize ?? 16, 2 * o.sw), f.d * 0.38)
  const clear = 16 + o.sw / 2
  // On a short span retain two distinct heads and place the label above
  // them. This does not change the requested offset when stretched again.
  const gap = half + 4 + o.sw / 2
  let offset = o.trace.offset
  const short = gap + size + 3 > f.d / 2
  const clearance = clear + size * 0.42
  if (short && Math.abs(offset) < clearance)
    offset = (Math.sign(offset) || (reversed ? -1 : 1)) * clearance
  return {
    text, half, size, offset, gap: Math.abs(offset) >= clear ? 0 : gap,
    grip: (reversed ? 1 : -1) * (29 + (short ? clearance : 0)),
    pos: f.point(0, offset), angle: angle + (reversed ? Math.PI : 0),
  }
}

function labelContains(f, item, p) {
  const delta = add(p, item.pos, -1)
  return Math.abs(dot(delta, f.u)) <= item.half + 3 && Math.abs(dot(delta, f.v)) <= 15
}
export function hitLabel(o, worldPoint) {
  if (o.trace?.kind !== 'dimension') return false
  const f = frame(o)
  return labelContains(f, dimension(f, o), f.local(worldPoint))
}

function segment(path, a, b) {
  path.moveTo(a.x, a.y)
  path.lineTo(b.x, b.y)
}

function arcSize(o, radius, sweep) {
  const count = o.heads === 2 ? 2 : 1
  return Math.min(Math.max(o.arrowSize ?? 16, 2 * o.sw), 0.65 * radius, Math.abs(sweep) * radius * 0.8 / count)
}
function paths(o) {
  const f = frame(o), t = o.trace
  const line = new Path2D(), heads = new Path2D(), guides = new Path2D()
  function tip(p, tangent, size) {
    const base = add(p, tangent, -size)
    const left = add(base, normal(tangent), 0.42 * size), right = add(base, normal(tangent), -0.42 * size)
    segment(heads, p, left)
    heads.lineTo(right.x, right.y)
    heads.closePath()
  }
  let label
  if (t.kind === 'dimension') {
    label = dimension(f, o)
    const { gap, size } = label, half = f.d / 2
    const end = half - size * 0.88
    for (const sign of [-1, 1]) {
      const x = sign * half
      tip(f.point(x, 0), { x: f.u.x * sign, y: f.u.y * sign }, size)
      if (t.guides) segment(guides, f.point(x, -15), f.point(x, 15))
      if (gap) segment(line, f.point(sign * gap, 0), f.point(sign * end, 0))
    }
    if (!gap) segment(line, f.point(-end, 0), f.point(end, 0))
  } else if (t.kind === 'free') {
    const { c1, c2 } = cubic(f, t)
    line.moveTo(f.a.x, f.a.y)
    line.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, f.b.x, f.b.y)
  } else {
    const { center, start, sweep, radius } = circle(f, t)
    let from = start, to = start + sweep
    if (t.kind === 'arcArrow') {
      const count = o.heads === 2 ? 2 : 1, side = Math.sign(sweep)
      const size = arcSize(o, radius, sweep)
      const trim = side * size * 0.88 / radius
      tip(f.b, direction(to + side * Math.PI / 2), size)
      to -= trim
      if (count === 2) {
        tip(f.a, direction(start - side * Math.PI / 2), size)
        from += trim
      }
    }
    line.arc(center.x, center.y, radius, from, to, sweep < 0)
  }
  return { f, line, heads, guides, label }
}

export function tracePath(o) {
  const { line, heads, guides } = paths(o)
  line.addPath(heads)
  line.addPath(guides)
  return line
}

export function drawTrace(ctx, o, dashArray) {
  if (!o.sw || o.stroke === 'none') return
  const { line, heads, guides, label } = paths(o)
  ctx.strokeStyle = ctx.fillStyle = o.stroke
  ctx.lineWidth = o.sw
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.setLineDash(dashArray)
  ctx.stroke(line)
  ctx.fill(heads)
  if (!label) return
  ctx.setLineDash([])
  ctx.lineWidth = Math.max(1, o.sw * 0.55)
  ctx.stroke(guides)
  ctx.save()
  ctx.translate(label.pos.x, label.pos.y)
  ctx.rotate(label.angle)
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label.text, 0, 0)
  ctx.restore()
}

export function hitTrace(ctx, o, x, y) {
  const { f, line, heads, guides, label } = paths(o)
  return ctx.isPointInStroke(line, x, y) || ctx.isPointInPath(heads, x, y) ||
    ctx.isPointInStroke(guides, x, y) || !!(label && labelContains(f, label, { x, y }))
}

function extrema(a, b, c, d) {
  const p = -a + 3 * b - 3 * c + d, q = a - 2 * b + c, r = b - a
  if (Math.abs(p) < 1e-8) return q ? [-r / (2 * q)] : []
  const disc = q * q - p * r
  if (disc < 0) return []
  const root = Math.sqrt(disc)
  return [(-q + root) / p, (-q - root) / p]
}

// The nominal rectangle only spans the connector endpoints. Compute the
// actual ink extent including rotated extrema and any external label.
export function traceBounds(o) {
  const f = frame(o), t = o.trace
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  function include(p, pad = o.sw / 2) {
    x = Math.min(x, p.x - pad)
    y = Math.min(y, p.y - pad)
    right = Math.max(right, p.x + pad)
    bottom = Math.max(bottom, p.y + pad)
  }
  const a = f.world(f.a), b = f.world(f.b)
  include(a)
  include(b)
  if (t.kind === 'dimension') {
    const { offset, half, size } = dimension(f, o)
    for (const sign of [-1, 1]) {
      const end = sign * f.d / 2
      for (const dir of [-1, 1]) {
        include(f.world(f.point(half * sign, offset + dir * 16)), 0)
        include(f.world(f.point(end - sign * size, dir * size * 0.42)), 0)
        if (t.guides) include(f.world(f.point(end, dir * 15)))
      }
    }
  } else if (t.kind === 'free') {
    const { c1, c2 } = cubic(f, t)
    const p = f.world(c1), q = f.world(c2)
    for (const key of ['x', 'y']) {
      for (const u of extrema(a[key], p[key], q[key], b[key])) {
        if (!(u > 0 && u < 1)) continue
        const v = 1 - u
        const at = (k) => v ** 3 * a[k] + 3 * v * v * u * p[k] + 3 * v * u * u * q[k] + u ** 3 * b[k]
        include({ x: at('x'), y: at('y') })
      }
    }
  } else {
    const { center, start, sweep, radius } = circle(f, t)
    const origin = f.world(center), theta = start + f.angle, sign = Math.sign(sweep)
    if (o.showCenter) include(origin, dotRadius(o))
    for (let i = 0; i < 4; i++) {
      const axis = i * Math.PI / 2
      const distance = ((sign * (axis - theta)) % turn + turn) % turn
      if (distance <= Math.abs(sweep)) include(add(origin, direction(axis), radius))
    }
    if (t.kind === 'arcArrow') {
      const size = arcSize(o, radius, sweep)
      function head(end, angle) {
        const dir = direction(angle), base = add(end, dir, -size)
        include(add(base, normal(dir), size * 0.42), 0)
        include(add(base, normal(dir), -size * 0.42), 0)
      }
      head(b, theta + sweep + sign * Math.PI / 2)
      if (o.heads === 2) head(a, theta - sign * Math.PI / 2)
    }
  }
  return { x, y, w: right - x, h: bottom - y }
}

export function traceClipMargin(o) {
  if (o.trace.kind === 'dimension') {
    const { half, offset } = dimension(frame(o), o)
    return Math.hypot(half, Math.abs(offset) + 16)
  }
  if (o.trace.kind === 'free') {
    const f = frame(o), { c1, c2 } = cubic(f, o.trace)
    return Math.max(Math.hypot(c1.x, c1.y), Math.hypot(c2.x, c2.y))
  }
  const pad = Math.hypot(o.w, o.h) * 2
  if (!o.showCenter) return pad
  const p = centerPoint(o)
  return Math.max(pad, -p.x, -p.y, p.x - o.w, p.y - o.h) + dotRadius(o)
}

export function traceControls(o) {
  const f = frame(o), t = o.trace
  const control = (p, id, label) => ({ ...f.world(p), id, label })
  if (t.kind === 'dimension') {
    // Anchor the grip to the requested offset, not the temporary clearance
    // for a short arrow. Starting a drag must not rewrite the stored offset.
    const { grip } = dimension(f, o)
    return [control(f.point(0, t.offset + grip), 'labelOffset', '标注位置')]
  }
  if (t.kind === 'free') {
    const { p, q } = cubic(f, t)
    return [control(p, 'freeA', '弯度一'), control(q, 'freeB', '弯度二')]
  }
  const { mid, center } = circle(f, t)
  const list = [control(mid, 'arcBend', t.kind === 'semi' ? '半圆朝向' : '弧高')]
  if (t.kind !== 'semi') list.push(control(center, 'arcCenter', '圆心'))
  return list
}

export function traceSites(o) {
  const f = frame(o), t = o.trace
  const sites = [f.a, f.b]
  if (t.kind === 'dimension') sites.push(f.m)
  else if (t.kind === 'free') {
    const { c1, c2 } = cubic(f, t)
    sites.push(add(add(f.m, add(c1, f.m, -1), 3 / 8), add(c2, f.m, -1), 3 / 8))
  } else {
    const { mid, center } = circle(f, t)
    sites.push(mid, center)
  }
  return sites.map(f.world)
}

export function traceFields(o) {
  const t = o.trace
  const field = (key, label, min, max, step, value, unit = '') => ({ key, label, min, max, step, value, unit })
  if (t.kind === 'semi') return [field('side', '翻转半圆', 0, 1, 1, t.sweep < 0 ? 1 : 0)]
  if (t.kind === 'free') return [
    field('ay', '弯度一', -150, 150, 1, round(t.ay * 100), '%'),
    field('by', '弯度二', -150, 150, 1, round(t.by * 100), '%'),
  ]
  return circular(t.kind) ? [field('sweep', '圆心角', -285, 285, 1, round(t.sweep), '°')] : []
}

function withSweep(o, n) {
  const sweep = clamp(Math.abs(n), 2, 285) * (n < 0 ? -1 : 1)
  return { ...o, trace: { ...o.trace, sweep } }
}

export function editTrace(o, key, value) {
  const t = o.trace
  if (!Number.isFinite(value)) return o
  if (circular(t.kind) && key === 'sweep') return withSweep(o, value)
  if (t.kind === 'semi' && key === 'side') return withSweep(o, value >= 0.5 ? -180 : 180)
  if (t.kind === 'free' && (key === 'ay' || key === 'by'))
    return { ...o, trace: { ...t, [key]: clamp(value / 100, -1.5, 1.5) } }
  return o
}

export function dragTrace(o, id, worldPoint, snap = true) {
  const f = frame(o), t = o.trace
  const pos = add(f.local(worldPoint), f.m, -1)
  const height = dot(pos, f.v)
  if (t.kind === 'dimension') {
    const offset = clamp(round(height - dimension(f, o).grip), -100, 100)
    return { ...o, trace: { ...t, offset: snap && Math.abs(offset) < 6 ? 0 : offset } }
  }
  if (t.kind === 'free') {
    const name = id === 'freeA' ? 'a' : 'b'
    const ratio = (v) => snap && Math.abs(v) <= Math.min(5, f.d * 0.03) ? 0 : clamp(v / f.d, -1.5, 1.5)
    return { ...o, trace: { ...t, [name + 'x']: ratio(dot(pos, f.u)), [name + 'y']: ratio(height) } }
  }
  if (t.kind === 'semi') return withSweep(o, height < 0 ? -180 : 180)
  // Both the arc midpoint and the centre stay on the perpendicular
  // bisector. A centre crossing the chord continues through a semicircle.
  let sweep = id === 'arcCenter'
    ? Math.sign(t.sweep) * 2 * Math.atan2(f.d / 2, -height * Math.sign(t.sweep)) / rad
    : 4 * Math.atan(2 * height / f.d) / rad
  if (snap) {
    const nearest = [Math.round(Math.abs(sweep) / 15) * 15, 37, 53, 127, 143]
      .find((n) => n && Math.abs(n - Math.abs(sweep)) <= 3)
    if (nearest) sweep = nearest * Math.sign(sweep)
  }
  return withSweep(o, round(sweep))
}
