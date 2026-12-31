import { reading, range as motionRange } from './mechanics.js'

// The drawing stores the string direction in the model frame. The displayed
// swing is measured relative to gravity, even if the whole frame was rotated.
const rad = Math.PI / 180
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const wrap = (a) => a % 360 > 180 ? a % 360 - 360 : a % 360 < -180 ? a % 360 + 360 : a % 360
const round = (n) => Math.round(n * 100) / 100
const direction = (a) => ({ x: Math.sin(a * rad), y: Math.cos(a * rad) })
const along = (p, u, n) => ({ x: p.x + u.x * n, y: p.y + u.y * n })
const dot = (a, b) => a.x * b.x + a.y * b.y
const baseUnit = 0.00945
const visible = {
  showPivot: '悬点', showString: '摆线', showBob: '小球', showEquilibrium: '平衡位置', showArc: '摆角弧',
  showAngle: '摆角标注', showLength: '摆长标注', showTrack: '轨迹', showGhost: '对称虚影',
  showGravity: '重力', showTension: '拉力', showTangential: '重力切向分量', showRadial: '重力径向分量',
  showVelocity: '速度方向',
}
const defaults = {
  showPivot: true, showString: true, showBob: true, showEquilibrium: true, showArc: true,
  gravityLocked: true,
}
const manualGravity = (o,p) => p.gravityLocked ? wrap(o.angle || 0) : p.gravityAngle
const stops = [['leftEnd','左端',-1],['bottom','最低点',0],['rightEnd','右端',1]]

function normalize(o, raw) {
  const num = (key, value, min, max) => Number.isFinite(raw?.[key]) ? clamp(raw[key], min, max) : value
  const length = num('length', 100, 12, 250)
  const p = {
    // Migration offsets keep the original pivot when the old frame was stretched.
    pivotX: num('pivotX', 0.35, -100, 100), pivotY: num('pivotY', 0, -100, 100),
    scale: num('scale', 1, 0.01, 100),
    swing: wrap(num('swing', 20, -360, 360)),
    length, radius: num('radius', Math.min(11, length / 3), 0.5, Math.min(40, length / 3)),
    gravityAngle: wrap(num('gravityAngle', 0, -360, 360)),
    gravityLength: num('gravityLength', 52, 5, 140),
    tensionLength: num('tensionLength', 42, 5, 140),
  }
  for (const key of [...Object.keys(visible), 'lockLength', 'lockAngle', 'gravityLocked', 'reverseVelocity'])
    p[key] = typeof raw?.[key] === 'boolean' ? raw[key] : !!defaults[key]
  // Preserve old manual diagrams until the teacher opts into release mode.
  if (typeof raw?.releaseMode !== 'boolean') return p
  p.releaseMode = raw.releaseMode
  p.amplitude = round(num('amplitude',30,1,85))
  p.mass = round(num('mass',1,.1,10))
  p.g = round(num('g',10,5,15))
  p.showMotionValues = raw.showMotionValues === true
  if (p.releaseMode) {
    // Rotate the entire experiment, including its vertical reference, as
    // one diagram. The manual gravity settings are retained for later.
    p.releaseGravity = wrap(num('releaseGravity',manualGravity(o,p),-360,360))
    const angle = wrap(p.swing-p.releaseGravity)
    if (Math.abs(angle)>p.amplitude)
      p.swing = wrap(p.releaseGravity + Math.sign(angle)*p.amplitude)
  }
  return p
}

export function pendulumLegacy(old, o) {
  // Old path: pivot (35,0), ellipse centre (84,89), radii (16,10.5).
  const dx = 0.49 * old.w, dy = 0.89 * old.h, unit = Math.hypot(dx, dy) / 100
  return normalize(o, {
    pivotX: 0.5 - 0.15 * old.w / o.w, pivotY: 0.5 - 0.5 * old.h / o.h,
    scale: unit / (o.h * baseUnit), swing: Math.atan2(dx, dy) / rad,
    radius: Math.min(0.16 * old.w, 0.105 * old.h) / unit,
  })
}

function geometry(o) {
  const p = o.physics
  const unit = o.h * baseUnit * p.scale
  const gravity = p.releaseMode ? p.releaseGravity : manualGravity(o,p)
  let angle = wrap(p.swing - gravity)
  if (p.releaseMode && Math.abs(Math.abs(angle)-p.amplitude)<1e-10)
    angle = Math.sign(angle)*p.amplitude
  const pivot = { x: p.pivotX * o.w, y: p.pivotY * o.h }
  const radial = direction(p.swing), down = direction(gravity)
  const length = p.length * unit, radius = p.radius * unit
  const bob = along(pivot, radial, length)
  return { unit, gravity, angle, pivot, radial, down, length, radius, bob }
}

// A point mass released from rest on an inextensible, massless string.
// The half-angle form avoids cancellation near a turning point. The exact
// finite-amplitude period uses the arithmetic-geometric mean, not a
// small-angle approximation.
export function pendulumMotion(o) {
  const p = o.physics
  if (!p.releaseMode) return null
  const {angle} = geometry(o)
  const length = p.length/100, amplitude = p.amplitude*rad, theta = Math.abs(angle)*rad
  const drop = 2*length*Math.sin((amplitude+theta)/2)*Math.sin((amplitude-theta)/2)
  const speed = Math.sqrt(2*p.g*drop)
  const tension = p.mass*(p.g*Math.cos(theta)+speed*speed/length)
  let a = 1, b = Math.cos(amplitude/2)
  for (let i=0; i<6; i++) [a,b] = [(a+b)/2,Math.sqrt(a*b)]
  const period = 2*Math.PI*Math.sqrt(length/p.g)/a
  return {angle,drop,speed,tension,period}
}

function controls(o) {
  const { pivot, radial, length, bob } = geometry(o)
  const p = o.physics
  const list = [{ id: 'pivot', ...pivot, label: '移动单摆', kind: 'move' }]
  if (!p.lockAngle) list.push({ id: 'swing', ...bob, label: '摆角', kind: 'angle' })
  if (!p.lockLength)
    list.push({ id: 'length', ...along(pivot, radial, length / 2), label: '摆长', kind: 'length' })
  return list
}

function sites(o) {
  const {pivot,bob} = geometry(o)
  return [['center',bob.x,bob.y],['n',pivot.x,pivot.y]]
}

function fields(o) {
  const p = o.physics
  const { angle, gravity } = geometry(o)
  const range = (key, label, min, max, value = p[key], disabled = false, unit = '') =>
    ({ key, label, type: 'range', group: '参数', min, max, step: 1, unit, value: round(value), disabled })
  const check = (key, label, group = '参数') => ({ key, label, type: 'check', group })
  const limit = p.releaseMode ? p.amplitude : 180
  const result = [
    range('swing', '摆角', -limit, limit, angle, p.lockAngle, '°'),
    check('lockAngle', '锁定摆角'),
    range('length', '摆长', Math.max(12, p.radius * 3), 250, p.length, p.lockLength,p.releaseMode ? ' cm' : ''),
    check('lockLength', '锁定摆长'),
    { ...range('radius', '球半径', 0.5, Math.min(40, p.length / 3)), step: 0.5 },
  ]
  if (!p.releaseMode) result.push(check('gravityLocked', '重力竖直向下'))
  if (!p.releaseMode && !p.gravityLocked)
    result.push(range('gravityAngle', '重力偏角', -180, 180, wrap(gravity - (o.angle || 0)), p.lockAngle, '°'))
  if (!p.releaseMode && (p.showGravity || p.showTangential || p.showRadial))
    result.push(range('gravityLength', '重力箭长', 5, 140))
  if (!p.releaseMode && p.showTension) result.push(range('tensionLength', '拉力箭长', 5, 140))
  result.push({...check('releaseMode','静止释放','运动'),
    disabled:!p.releaseMode && p.lockAngle && Math.abs(angle)>85})
  if (p.releaseMode) {
    const active = stops.find(([, ,k]) => Math.abs(angle-k*limit)<1e-10)
    result.push(check('showMotionValues','运动读数','运动'),
      {type:'actions',group:'运动',disabled:p.lockAngle,active:active?.[0],
        options:stops.map(([key,label])=>[key,label])},
      motionRange('amplitude','最大摆角',p.lockAngle ? Math.max(1,Math.abs(angle)) : 1,85,'运动','°'),
      motionRange('mass','质量',.1,10,'运动',' kg',.1),
      motionRange('g','重力加速度',5,15,'运动',' m/s²',.1))
  }
  for (const [key, label] of Object.entries(visible))
    result.push(check(key, p.releaseMode && key==='showVelocity' ? '速度' : label, '显示'))
  if (p.showVelocity) result.push(check('reverseVelocity',p.releaseMode ? '向左摆动' : '速度反向', '显示'))
  return result
}

function edit(o, key, value) {
  const p = o.physics
  const num = Number(value)
  const { gravity, angle } = geometry(o)
  if (key === 'releaseMode') {
    if (value && p.lockAngle && Math.abs(angle)>85) return p
    if (value) return normalize(o,{...p,releaseMode:true,releaseGravity:gravity,
      amplitude:Math.max(p.amplitude ?? 30,Math.ceil(Math.abs(angle)*100)/100)})
    return normalize(o,{...p,releaseMode:false,swing:wrap(manualGravity(o,p)+angle)})
  }
  if (p.releaseMode) {
    const stop = stops.find(([name]) => key===name)
    if (stop) return edit(o,'swing',stop[2]*p.amplitude)
    if (['gravityLocked','gravityAngle','gravityLength','tensionLength'].includes(key)) return p
    if (['amplitude','mass','g'].includes(key)) {
      if (!Number.isFinite(num)) return p
      const n = key==='amplitude' && p.lockAngle ? Math.max(num,Math.ceil(Math.abs(angle)*100)/100) : num
      return normalize(o,{...p,[key]:n})
    }
  }
  if (key === 'swing') {
    if (p.lockAngle || !Number.isFinite(num)) return p
    if (p.releaseMode) {
      const next = clamp(num,-p.amplitude,p.amplitude)
      return {...p,swing:wrap(gravity+next),reverseVelocity:next===angle ? p.reverseVelocity : next<angle}
    }
    return { ...p, swing: wrap(gravity + clamp(num, -180, 180)) }
  }
  if (key === 'length') {
    if (p.lockLength || !Number.isFinite(num)) return p
    return { ...p, length: clamp(num, Math.max(12, 3 * p.radius), 250) }
  }
  if (key === 'gravityLocked') {
    const next = value ? wrap(o.angle || 0) : gravity
    return { ...p, gravityLocked: value, gravityAngle: next, swing: p.lockAngle ? wrap(next + angle) : p.swing }
  }
  if (key === 'gravityAngle') {
    if (p.gravityLocked || p.lockAngle || !Number.isFinite(num)) return p
    return { ...p, gravityAngle: wrap((o.angle || 0) + num) }
  }
  if (['radius', 'gravityLength', 'tensionLength'].includes(key) && Number.isFinite(num))
    return normalize(o, { ...p, [key]: num })
  if (typeof p[key] === 'boolean' && typeof value === 'boolean') return { ...p, [key]: value }
  return p
}

const angles = [0, 15, 30, 37, 45, 53, 60, 75, 90, 105, 120, 127, 135, 143, 150, 165, 180]
const ratios = [0.5, 2 / 3, 0.75, 1, 4 / 3, 1.5, 2]
function drag(o, id, point, snap) {
  const p = o.physics
  const { pivot, unit, radial, gravity, angle } = geometry(o)
  const v = { x: point.x - pivot.x, y: point.y - pivot.y }
  if (id === 'swing' && !p.lockAngle && Math.hypot(v.x, v.y) > unit) {
    let a = wrap(Math.atan2(v.x, v.y) / rad - gravity)
    // Match the mirror of the angle at pointer down, not the previous frame.
    const limit = p.releaseMode ? p.amplitude : 180
    const targets = [-angle, ...angles.filter(n=>n<=limit).map((target) => (a < 0 ? -target : target))]
    if (p.releaseMode) targets.push(-limit,limit)
    const near = targets.reduce((u, v) => Math.abs(wrap(a - u)) <= Math.abs(wrap(a - v)) ? u : v)
    const snapped = !!snap && Math.abs(wrap(a - near)) <= 2
    if (snapped) a = near
    const next = clamp(a,-limit,limit)
    return { physics: edit(o, id, next), hint: '摆角 ' + round(next) + '°'+(a!==next ? ' · 已到端点' : ''), snapped }
  }
  if (id === 'length' && !p.lockLength) {
    const n = 2 * dot(v, radial) / unit
    const target = snap && ratios.map((r) => p.length * r).find((length) =>
      length >= Math.max(12, p.radius * 3) && length <= 250 && Math.abs(n - length) <= Math.min(2, length * 0.03))
    const physics = edit(o, id, target || n)
    return { physics, hint: '摆长 ' + round(physics.length)+(p.releaseMode ? ' cm' : ''), snapped: !!target }
  }
  return { physics: p, hint: '', snapped: false }
}

function draw(o, g) {
  const p = o.physics
  const motion = pendulumMotion(o)
  const { unit, gravity, angle, pivot, radial, down, length, radius, bob } = geometry(o)
  const sw = o.sw || 2
  const tangent = { x: radial.y, y: -radial.x }
  const axis = (90 - gravity) * rad
  const thin = Math.max(1, 0.62 * sw)
  const dashed = { width: thin, dash: 'dash', alpha: 0.72 }
  const line = (a, b, style) => g.line(a.x, a.y, b.x, b.y, style)
  const text = (at, label, style) => g.text(at.x, at.y, label, style)
  const arcRadius = length * 0.32

  if (p.showTrack) {
    const half = (motion ? p.amplitude : Math.max(90, Math.abs(angle))) * rad
    g.arc(pivot.x, pivot.y, length, axis - half, axis + half, { ...dashed, dash: 'dot' })
  }
  if (p.showGhost && Math.abs(Math.sin(angle * rad)) > 1e-7) {
    const u = direction(gravity - angle), ghost = along(pivot, u, length)
    const style = { ...dashed, alpha: 0.44 }
    line(pivot, along(ghost, u, -radius), style)
    g.circle(ghost.x, ghost.y, radius, style)
  }
  if (p.showEquilibrium) {
    // Stop the guide at the circle when the bob is close to equilibrium.
    const gap = p.showBob ? radius ** 2 - (length * dot(tangent, down)) ** 2 : 0
    const projection = length * dot(radial, down)
    const end = gap > 0 && projection > 0 ? projection - Math.sqrt(gap) : length
    line(pivot, along(pivot, down, end), dashed)
  }
  if (p.showString) line(pivot, along(bob, radial, p.showBob ? -radius : 0))
  if (p.showPivot) {
    g.line(pivot.x - o.w * 0.35, pivot.y, pivot.x + o.w * 0.4, pivot.y)
    g.circle(pivot.x, pivot.y, Math.min(3 * unit, Math.max(3, sw * 1.3)), { fill: o.stroke, dash: 'solid' })
  }
  // A hollow ball can be picked by touching its interior.
  if (p.showBob) g.circle(bob.x, bob.y, radius, { fill: 'transparent' })
  if (p.showArc && Math.abs(angle) > 1e-7)
    g.arc(pivot.x, pivot.y, arcRadius, axis, axis - angle * rad, { ccw: angle > 0, width: thin })
  if (p.showAngle) {
    const bisector = direction(gravity + angle / 2)
    const label = round(Math.abs(angle)) + '°'
    const at = along(pivot, bisector, arcRadius + 15)
    const room = (arcRadius + 15) * Math.sin(Math.abs(angle) * rad / 2)
    // Small angles leave too little room between the string and the dashed guide.
    const outside = along(along(pivot, down, arcRadius), { x: down.y, y: -down.x },
      (angle < 0 ? 1 : -1) * (label.length * 5 + 9))
    text(room > 5 * label.length + 4 ? at : outside, label)
  }
  if (p.showLength) {
    const label = 'L = ' + round(p.length) + (motion ? ' cm' : '')
    text(along(along(pivot, radial, length * 0.56), tangent, (angle < 0 ? -1 : 1) * (label.length * 5 + 9)), label)
  }

  if (p.showGravity || p.showTangential || p.showRadial || p.showTension || p.showVelocity)
    vectors(o,g,{bob,down,radial,tangent,radius,unit,line,text,dashed,motion})
  if (motion && p.showMotionValues) {
    const {speed,tension,period} = motion
    const value = n => {
      const s = reading(n)
      return (Math.abs(Number(s)-n)<1e-9 ? '= ' : '≈ ')+s
    }
    g.readings(
      '最大摆角 '+p.amplitude+'°    摆长 '+reading(p.length)+' cm    质量 '+p.mass+' kg',
      '速率 '+value(speed)+' m/s    拉力 '+value(tension)+' N',
      '周期 '+value(period)+' s    g = '+p.g+' m/s²')
  }
}

function vectors(o,g,{bob,down,radial,tangent,radius,unit,line,text,dashed,motion}) {
  const p = o.physics
  const rgb = Number.parseInt(o.stroke?.slice(1), 16)
  const light = (rgb >> 16) * 0.3 + ((rgb >> 8) & 255) * 0.59 + (rgb & 255) * 0.11 > 140
  const colors = light ? ['#ffc660', '#62d4ff', '#56dfb1', '#ff9696', '#cabbff']
    : ['#b45309', '#0066bd', '#008260', '#c33642', '#6e40bd']
  // Use weight as the reference arrow. Even at the largest amplitude,
  // the bottom tension remains below three times the weight.
  const force = unit * (motion ? Math.min(32,p.length*.24) : p.gravityLength)
  const weight = along(bob, down, force)
  const tangential = along(bob, tangent, force * dot(down, tangent))
  const normal = along(bob, radial, force * dot(down, radial))
  const size = 17
  const labels = []
  function arrow(tip, index, label) {
    const dx = tip.x - bob.x, dy = tip.y - bob.y, n = Math.hypot(dx, dy)
    if (n < 1e-6) return
    const color = colors[index]
    g.arrow(bob.x, bob.y, tip.x, tip.y, { color, head: 14, dash: 'solid' })
    const u = { x: dx / n, y: dy / n }
    let at = along(bob, u, Math.max(radius, n) + size)
    if (motion && index===3) at = along(at,tangent,motion.angle<0 ? -19 : 19)
    // Labels remain distinct near a zero projection or two parallel vectors.
    while (labels.some((q) => Math.hypot(q.x - at.x, q.y - at.y) < 25))
      at = along(at, u, 25)
    labels.push(at)
    text(at, label, { color, size })
  }
  if (p.showGravity && p.showTangential && p.showRadial &&
      Math.min(Math.abs(dot(down, tangent)), Math.abs(dot(down, radial))) > 1e-7) {
    line(normal, weight, dashed)
    line(tangential, weight, dashed)
  }
  if (p.showGravity) arrow(weight, 0, 'G')
  if (p.showTangential) arrow(tangential, 1, 'Gₜ')
  if (p.showRadial) arrow(normal, 2, 'Gᵣ')
  const pull = motion ? force*motion.tension/(p.mass*p.g) : unit*p.tensionLength
  const velocity = unit * (motion ? 13*motion.speed : 45)
  if (p.showTension) arrow(along(bob, radial, -pull), 3, 'T')
  if (p.showVelocity) arrow(along(bob, tangent, p.reverseVelocity ? -velocity : velocity), 4, 'v')
}

function hint(o,tab) {
  const p = o.physics
  if (tab==='运动') {
    if (!p.releaseMode && p.lockAngle && Math.abs(geometry(o).angle)>85)
      return '摆角超出 85°。请在「参数」中解除摆角锁定后再开启。'
    return '摆球从端点静止释放。忽略绳重和阻力，摆长量到球心。拖球查看各位置，整图旋转时重力随图转动。'
  }
  if (p.releaseMode && tab==='显示') return '力箭头以重力为参照。速度沿切线，端点处为零。可切换同一位置上的摆动方向。'
}

export const pendulumModel = { normalize, draw, controls, drag, fields, edit, sites, hint }
