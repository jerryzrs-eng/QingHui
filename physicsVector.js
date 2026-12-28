// Lengths are percentages of the unrotated model height. Angles are measured
// counterclockwise from its positive x axis, even though Canvas y points down.
const rad = Math.PI / 180
const eps = 1e-8
const modes = [['sum', '合成'], ['orthogonal', '正交分解'], ['oblique', '斜交分解'], ['equal', '等大分力']]
const dashes = [['', '随模型'], ['solid', '实线'], ['dash', '虚线'], ['dot', '点线']]
const names = { a: '分量一', b: '分量二', r: '合量' }
const visible = {
  showR: '合量', showA: '分量一', showB: '分量二', guides: '平行四边形辅助线',
  axes: '分解轴', arc: '夹角弧', degrees: '夹角度数', labels: '矢量名称',
  equalMark: '等长标记', rightMark: '直角标记',
}
const sin = (a) => Math.sin(a * rad)
const cos = (a) => Math.cos(a * rad)
const wrap = (a) => a < -180 || a > 180 ? ((a + 180) % 360 + 360) % 360 - 180 : a
const angle = (x, y) => Math.atan2(-y, x) / rad
// A straight or closed angle has no intrinsic side. Remember the last one
// through those positions so reopening the arc (even after a save) is stable.
function side(p) {
  const delta = wrap(p.bDir - p.aDir)
  if ((Math.abs(delta) < eps || Math.abs(Math.abs(delta) - 180) < eps) && (p.side === 1 || p.side === -1))
    return p.side
  return delta < 0 ? -1 : 1
}
const included = (p) => Math.abs(wrap(p.bDir - p.aDir))
const decompose = (p) => p.mode === 'orthogonal' || p.mode === 'oblique'
const fixedAngle = (p) => p.mode === 'orthogonal' || p.lockAngle
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const round = (n) => Math.round(n * 100) / 100
const at = (o, d, l) => ({ x: o.x + cos(d) * l, y: o.y - sin(d) * l })
const other = (k) => k === 'a' ? 'b' : 'a'
const lock = (k, what) => 'lock' + k.toUpperCase() + what
const known = (p, k) => decompose(p) === (k === 'r')
const canLength = (p, k) => known(p, k) && !p[lock(k, 'Len')] &&
  (p.mode !== 'equal' || !p[lock(other(k), 'Len')])
const canTurn = (p, k) => !p[lock(k, 'Dir')] && (k === 'r' ? decompose(p) :
  !fixedAngle(p) || !p[lock(other(k), 'Dir')])
const canOpen = (p) => !fixedAngle(p) && (canTurn(p, 'a') || canTurn(p, 'b'))

// Resolve the two scalar projections in the possibly oblique basis. Preserve
// their signs, so a component can cross zero without rotating its axis.
function solve(p) {
  if (!decompose(p)) {
    const a = at({ x: 0, y: 0 }, p.aDir, p.aLen)
    const r = at(a, p.bDir, p.bLen)
    const len = Math.hypot(r.x, r.y)
    return { a: p.aLen, b: p.bLen, r: len < eps ? 0 : len, dir: len < eps ? p.rDir : angle(r.x, r.y) }
  }
  const denom = sin(p.bDir - p.aDir)
  const result = { a: 0, b: 0, r: p.rLen, dir: p.rDir }
  if (Math.abs(denom) < eps)
    return { ...result, invalid: true, warning: '两轴共线，无法唯一分解' }
  const a = p.rLen * sin(p.bDir - p.rDir) / denom
  const b = p.rLen * sin(p.rDir - p.aDir) / denom
  // Do not clamp the individual components. Their sum must always be exact.
  if (Math.max(Math.abs(a), Math.abs(b)) > 5 * p.rLen)
    return { ...result, invalid: true, warning: '两轴接近平行，分量过长，已暂时隐藏' }
  if (Math.abs(denom) < sin(12)) result.warning = '两轴接近平行，请增大轴线间的锐角'
  return { ...result, a: Math.abs(a) < eps ? 0 : a, b: Math.abs(b) < eps ? 0 : b }
}

// Recover all three endpoints of the original gallery paths, including an
// already stretched diagram whose old box differs from the new selection.
function initial(old, o) {
  const orth = old.type === 'phyComponents'
  const w = old.w / o.h, h = old.h / o.h
  const bx = orth ? 0 : 34 * w, by = 92 * h
  const ax = (orth ? 92 : 65) * w
  return {
    mode: orth ? 'orthogonal' : 'sum',
    ox: 50 * (o.w / o.h - w) + (orth ? 3 : 0) * w,
    oy: 50 + (orth ? 47 : 46) * h,
    aLen: ax, aDir: 0, bLen: Math.hypot(bx, by), bDir: angle(bx, -by),
    rLen: Math.hypot(ax + bx, by), rDir: angle(ax + bx, -by),
    showA: true, showB: true, showR: true, guides: true,
    aName: 'F₁', bName: 'F₂', rName: 'F',
  }
}

export function vectorLegacy(old, o) {
  return normalize(o, initial(old, o))
}

function normalize(o, raw) {
  const p = initial(o, o)
  const source = raw && typeof raw === 'object' ? raw : {}
  if (modes.some(([m]) => m === source.mode)) p.mode = source.mode
  for (const key of ['ox', 'oy', 'aLen', 'bLen', 'rLen', 'aDir', 'bDir', 'rDir']) {
    if (!Number.isFinite(source[key])) continue
    p[key] = key.endsWith('Dir') ? wrap(source[key]) :
      clamp(source[key], key.endsWith('Len') ? 0 : -1e6, 1e6)
  }
  for (const key of [...Object.keys(visible), 'lockAngle'])
    p[key] = typeof source[key] === 'boolean' ? source[key] : !!p[key]
  for (const k of ['a', 'b', 'r']) {
    for (const part of ['Dir', 'Len']) p[lock(k, part)] = source[lock(k, part)] === true
    const color = source[k + 'Color'], name = source[k + 'Name'], dash = source[k + 'Dash']
    p[k + 'Color'] = typeof color === 'string' && /^#[\da-f]{6}$/i.test(color) ? color : ''
    p[k + 'Dash'] = dashes.some(([d]) => d === dash) ? dash : ''
    if (typeof name === 'string') p[k + 'Name'] = name.replace(/[\u0000-\u001f]/g, '').slice(0, 16)
  }
  p.side = side({ ...p, side: source.side })
  if (p.mode === 'orthogonal' && Math.abs(included(p) - 90) > eps) {
    if (p.lockBDir && !p.lockADir) p.aDir = wrap(p.bDir - p.side * 90)
    else p.bDir = wrap(p.aDir + p.side * 90)
  }
  if (p.mode === 'equal') p.bLen = p.aLen
  return p
}

// Use one rule for the panel and the command, including a negative projection:
// its arrow points in the direction opposite the positive decomposition axis.
function conflict(p, mode, s) {
  if (mode === p.mode) return
  const orthogonal = Math.abs(included(p) - 90) < eps
  if (mode === 'orthogonal' && !orthogonal) {
    if (p.lockAngle) return '请先解除夹角锁定'
    if (p.lockADir && p.lockBDir) return '请先解除一条方向锁定'
  }
  if (!decompose(p) && mode === 'equal' && p.lockALen && p.lockBLen && Math.abs(s.a - s.b) > eps)
    return '请先解除一个分量的长度锁定'
  if (decompose(p) && (mode === 'sum' || mode === 'equal')) {
    if (s.invalid && (p.lockADir || p.lockAngle)) return '请先调整分解轴或解除方向与夹角锁定'
    if (s.a < 0 && p.lockADir) return '分量一反向，请先解除轴一方向锁定'
    if (s.b < 0 && p.lockBDir) return '分量二反向，请先解除轴二方向锁定'
    if (p.lockAngle && !orthogonal && (s.a < 0) !== (s.b < 0)) return '分量反向，请先解除夹角锁定'
  }
}

function switchMode(p, mode) {
  if (mode === p.mode || !modes.some(([m]) => m === mode)) return p
  const s = solve(p)
  if (conflict(p, mode, s)) return p
  const q = { ...p, mode }
  if (!decompose(p)) {
    q.rLen = s.r
    q.rDir = s.dir
  } else if (!decompose(q)) {
    for (const k of ['a', 'b']) {
      q[k + 'Len'] = Math.abs(s[k])
      if (s[k] < 0) q[k + 'Dir'] = wrap(p[k + 'Dir'] + 180)
    }
    if (s.invalid) Object.assign(q, { aLen: s.r, aDir: s.dir, bLen: 0 })
    // A length lock was inactive and hidden while the component was derived.
    // Only restore it when that component still has the original length.
    if (Math.abs(p.aLen - q.aLen) > eps) q.lockALen = false
    if (Math.abs(p.bLen - q.bLen) > eps) q.lockBLen = false
  }
  if (mode === 'orthogonal') {
    if (q.lockBDir && !q.lockADir) q.aDir = wrap(q.bDir - side(q) * 90)
    else q.bDir = wrap(q.aDir + side(q) * 90)
  }
  if (mode === 'equal') {
    if (q.lockALen && q.lockBLen && Math.abs(q.aLen - q.bLen) > eps)
      q.lockALen = q.lockBLen = false
    q.aLen = q.bLen = q.lockALen ? q.aLen : q.lockBLen ? q.bLen : (q.aLen + q.bLen) / 2
  }
  q.side = side(q)
  return q
}

function edit(o, key, value) {
  const p = o.physics
  if (key === 'mode') return switchMode(p, value)
  if (key === 'angle' && Number.isFinite(value) && canOpen(p)) {
    const a = side(p) * clamp(value, 0, 180)
    return canTurn(p, 'b') ? { ...p, bDir: wrap(p.aDir + a) } : { ...p, aDir: wrap(p.bDir - a) }
  }
  const k = key[0]
  if (/^[abr]Len$/.test(key)) {
    if (!Number.isFinite(value) || !canLength(p, k)) return p
    const n = clamp(value, 0, 1e6)
    return p.mode === 'equal' ? { ...p, aLen: n, bLen: n } : { ...p, [key]: n }
  }
  if (/^[abr]Dir$/.test(key)) {
    if (!Number.isFinite(value) || !canTurn(p, k)) return p
    const next = { ...p, [key]: wrap(value) }
    if (k !== 'r' && fixedAngle(p)) {
      const second = other(k) + 'Dir'
      next[second] = wrap(p[second] + value - p[key])
    }
    next.side = side(next)
    return next
  }
  if (Object.hasOwn(visible, key) || /^lock([ABR](Len|Dir)|Angle)$|^[abr](Name|Dash|Color)$/.test(key))
    return normalize(o, { ...p, [key]: value })
  return p
}

function layout(o) {
  const p = o.physics, s = solve(p)
  const unit = o.h / 100, origin = { x: p.ox * unit, y: p.oy * unit }
  const a = at(origin, p.aDir, s.a * unit), b = at(origin, p.bDir, s.b * unit)
  const r = at(origin, s.dir, s.r * unit)
  const radius = Math.min(42, o.h * 0.26)
  function axis(k) {
    const len = s[k] * unit
    const reach = Math.max(o.h * 0.65, len) + 24
    return {
      start: at(origin, p[k + 'Dir'], Math.min(-o.h * 0.17, len - 16)),
      end: at(origin, p[k + 'Dir'], reach),
    }
  }
  return { s, unit, origin, a, b, r, radius, axis }
}

function draw(o, g) {
  const p = o.physics, l = layout(o)
  const { s, origin, radius } = l
  const thin = { width: Math.max(1, o.sw * 0.6), dash: 'solid' }
  const line = (a, b, style) => g.line(a.x, a.y, b.x, b.y, style)
  if (p.axes) {
    for (const k of ['a', 'b']) {
      const { start, end } = l.axis(k)
      line(start, end, { ...thin, alpha: 0.62 })
    }
  }
  if (p.guides && s.a && s.b && Math.abs(sin(p.bDir - p.aDir)) > eps) {
    const guide = { ...thin, dash: 'dash', alpha: 0.75 }
    line(l.a, l.r, guide)
    line(l.b, l.r, guide)
  }
  const delta = side(p) * included(p)
  if (p.arc && Math.abs(delta) > eps)
    g.arc(origin.x, origin.y, radius, -p.aDir * rad, -(p.aDir + delta) * rad, { ...thin, ccw: delta > 0 })
  if (p.degrees) {
    // In an equal-force construction the resultant runs straight down
    // the bisector. Put the angle in the wider free wedge beside it.
    const split = side(p) * wrap(s.dir - p.aDir)
    let from = p.aDir, span = Math.abs(delta)
    if (p.showR && s.r && split > 0 && split < span) {
      if (split < span / 2) {
        from += side(p) * split
        span -= split
      } else span = split
    }
    const point = span < 27 ? at(origin, p.aDir - side(p) * 29, radius + 18)
      : at(origin, from + side(p) * span / 2, Math.max(radius + 18, 21 / sin(span / 2)))
    g.text(point.x, point.y, round(Math.abs(delta)) + '°', { size: 17 })
  }
  if (p.rightMark && Math.abs(Math.abs(delta) - 90) < eps) {
    const size = Math.min(radius * 0.44, 17)
    const a = at(origin, p.aDir, size), b = at(origin, p.bDir, size)
    const c = at(a, p.bDir, size)
    line(a, c, thin)
    line(c, b, thin)
  }
  const labels = []
  for (const k of ['a', 'b', 'r']) {
    if (!p['show' + k.toUpperCase()] || !s[k]) continue
    const tip = l[k], dir = k === 'r' ? s.dir : p[k + 'Dir'] + (s[k] < 0 ? 180 : 0)
    const style = { color: p[k + 'Color'] || o.stroke, dash: p[k + 'Dash'] || o.dash, head: k === 'r' ? 16 : 14 }
    g.arrow(origin.x, origin.y, tip.x, tip.y, style)
    if (k !== 'r' && p.equalMark && Math.abs(Math.abs(s.a) - Math.abs(s.b)) < eps) {
      const mid = at(origin, dir, Math.abs(s[k]) * l.unit * 0.5)
      const size = Math.min(7, Math.abs(s[k]) * l.unit * 0.18)
      line(at(mid, dir + 90, size), at(mid, dir - 90, size), { ...thin, color: style.color })
    }
    const name = p[k + 'Name']
    if (!p.labels || !name) continue
    // Names stay upright on a rotated board. Separate coincident endpoints
    // such as the resultant and a nonzero projection on an axis.
    const half = 6 * name.length + 6
    // The positive axis grip sits immediately beyond a projected tip.
    // Offset its label toward the outside of the parallelogram.
    const away = k !== 'r' && (decompose(p) || p.axes)
      ? dir + (sin(s.dir - dir) > 0 ? -90 : 90) : dir
    const point = at(tip, away, 20 + half * Math.abs(cos(away - o.angle)))
    while (labels.some((prev) => Math.hypot(point.x - prev.x, point.y - prev.y) < 24))
      point.y -= 25
    labels.push({ ...point, name, color: style.color })
  }
  for (const item of labels) g.text(item.x, item.y, item.name, { size: 20, color: item.color })
  // Keep a selectable origin even if the teacher hides all arrows.
  g.circle(origin.x, origin.y, Math.max(2, o.sw * 0.8), { fill: o.stroke, width: 1, dash: 'solid' })
}

function controls(o) {
  const p = o.physics, l = layout(o)
  const list = []
  for (const k of decompose(p) ? ['r'] : ['a', 'b']) {
    if (p['show' + k.toUpperCase()] && (canLength(p, k) || canTurn(p, k)))
      list.push({ id: k, ...l[k], label: names[k], kind: 'length' })
  }
  if (decompose(p)) {
    for (const k of ['a', 'b']) {
      if (canTurn(p, k))
        list.push({ id: 'axis' + k.toUpperCase(), ...l.axis(k).end, label: k === 'a' ? '分解轴一' : '分解轴二', kind: 'angle' })
    }
  }
  if (canOpen(p)) {
    const dir = canTurn(p, 'b') ? p.bDir : p.aDir
    const arc = p.arc && { origin: l.origin, radius: l.radius, start: p.aDir, span: side(p) * included(p) }
    list.push({ id: 'angle', ...at(l.origin, dir, l.radius), label: '夹角', kind: 'angle', arc })
  }
  return list
}

const common = [0, 15, 30, 37, 45, 53, 60, 75, 90]
const angles = Array.from(new Set(common.flatMap((a) => [a, -a, 180 - a, a - 180])))
const ratios = [[1, 1], [1, 2], [2, 1], [2, 3], [3, 2], [3, 4], [4, 3]]

function drag(o, id, point, snap = true) {
  const p = o.physics, { origin, unit } = layout(o)
  const axis = id === 'axisA' || id === 'axisB'
  const k = id === 'angle' ? (canTurn(p, 'b') ? 'b' : 'a') : axis ? id.at(-1).toLowerCase() : id
  const unchanged = { physics: p, snapped: false, hint: '' }
  if (id === 'angle' ? !canOpen(p) : axis ? !decompose(p) : !Object.hasOwn(names, k) || !known(p, k))
    return unchanged
  const dx = point.x - origin.x, dy = point.y - origin.y
  const length = Math.hypot(dx, dy) / unit
  if (!Number.isFinite(length)) return unchanged
  let q = p, snapped = false, ratio = ''
  if (canTurn(p, k) && length > eps) {
    let dir = angle(dx, dy)
    if (snap) {
      const refs = k === 'r' ? [p.aDir, p.bDir] : fixedAngle(p) ? [] : [p[other(k) + 'Dir']]
      let best = 2.1, target = dir
      // An arc controls the included angle, not the absolute heading. For
      // example, with the first ray at 37°, a 15° arc must land at 52°.
      if (id !== 'angle') refs.push(0)
      for (const ref of refs) {
        for (const a of angles) {
          const dist = Math.abs(wrap(ref + a - dir))
          if (dist < best) {
            best = dist
            target = wrap(ref + a)
            snapped = true
          }
        }
      }
      dir = target
    }
    q = edit(o, k + 'Dir', dir)
  }
  if (id === k && canLength(p, k)) {
    let n = length
    if (snap && p.mode === 'sum') {
      const ref = p[other(k) + 'Len']
      for (const [a, b] of ratios) {
        const target = ref * a / b
        if (ref > eps && Math.abs(n - target) < target * 0.025) {
          n = target
          snapped = true
          ratio = '  ' + a + '∶' + b
          break
        }
      }
    }
    q = edit({ ...o, physics: q }, k + 'Len', n)
  }
  const label = id === 'angle' ? '夹角 ' + round(included(q)) + '°' :
    (axis ? '轴' + (k === 'a' ? '一' : '二') : names[k] + ' ' + round(q[k + 'Len']) + '%') +
      '  ' + round(q[k + 'Dir']) + '°' + ratio
  return { physics: q, snapped, hint: solve(q).warning || label }
}

function fields(o) {
  const p = o.physics, s = solve(p), list = []
  const field = (key, label, type, extra = {}, group = '参数') =>
    list.push({ key, label, group, type, ...extra })
  field('mode', '方式', 'select', { options: modes.map(([mode, label]) => [mode, label, conflict(p, mode, s)]) })
  function direction(k, label) {
    field(k + 'Dir', label, 'range', { min: -180, max: 180, unit: '°', step: 1, disabled: !canTurn(p, k) })
    field(lock(k, 'Dir'), '锁定' + label, 'check')
  }
  for (const k of decompose(p) ? ['r'] : ['a', 'b']) {
    const name = names[k]
    if (p.mode !== 'equal' || k === 'a') {
      const label = p.mode === 'equal' ? '共同长度' : name + '长度'
      field(k + 'Len', label, 'range', {
        min: 0, max: Math.max(250, Math.ceil(p[k + 'Len'] / 50) * 50), unit: '%', step: 1, disabled: !canLength(p, k),
      })
    }
    field(lock(k, 'Len'), '锁定' + name + '长度', 'check')
    direction(k, name + '方向')
  }
  if (decompose(p)) {
    direction('a', '轴一方向')
    direction('b', '轴二方向')
  }
  field('angle', s.warning || '夹角', 'range',
    { min: 0, max: 180, step: 1, value: round(included(p)), unit: '°', disabled: !canOpen(p) })
  if (p.mode !== 'orthogonal') field('lockAngle', '锁定夹角', 'check')
  for (const [key, label] of Object.entries(visible)) field(key, label, 'check', {}, '显示')
  for (const k of ['r', 'a', 'b']) {
    field(k + 'Name', names[k] + '名称', 'text', {}, '样式')
    field(k + 'Color', names[k] + '颜色', 'color', { value: p[k + 'Color'] || o.stroke }, '样式')
    field(k + 'Dash', names[k] + '线型', 'select', { options: dashes }, '样式')
  }
  return list
}

export const vectorModel = { normalize, draw, controls, drag, fields, edit }
