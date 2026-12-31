import { rad, dir, along, diff, dot, norm, angle, wrap, reading, handle, port, range, check, show,
  flags, reader, ratios, direction, magnet, feedback, palette, tools } from './mechanics.js'

const visible = { showTrack:'运动轨迹', showPoints:'等时打点', showGuides:'半径与位置角',
  showVelocity:'速度方向', showAcceleration:'向心加速度', showValues:'运动读数' }
const limits = { radius:[.5,10], speed:[.5,30], position:[0,360], intervals:[3,24] }

function normalize(o,raw) {
  const n = reader(raw)
  return {
    radius:n('radius',3,...limits.radius), speed:n('speed',6,...limits.speed),
    position:n('position',45,...limits.position), clockwise:raw?.clockwise === true,
    intervals:Math.round(n('intervals',12,...limits.intervals)),
    ...flags(raw,visible,{ showTrack:true }),
  }
}

export function circularGeometry(o) {
  const p = o.physics, center = { x:o.w/2, y:o.h/2 }, unit = o.w/6
  const radius = unit*p.radius, radial = dir(p.position)
  const tangent = dir(p.position + (p.clockwise ? -90 : 90))
  const bob = along(center,radial,radius)
  // All physical quantities use SI inputs. Scaling or rotating the drawing
  // leaves the speed, angular speed, period and centripetal acceleration alone.
  const omega = p.speed/p.radius, period = 2*Math.PI/omega, acceleration = p.speed*omega
  // Compress the two independent arrow scales for legibility. At small radii
  // taper the acceleration arrow before its tip could pass the centre.
  const speedLength = unit*(.35+3.4*p.speed/(p.speed+8))
  const length = unit*(.35+1.8*acceleration/(acceleration+14))
  const tail = Math.max(0,length-.6*radius)
  const inwardLength = Math.min(length,.6*radius) + tail*(.2*radius)/(tail+.2*radius)
  return { center, unit, radius, radial, tangent, bob, arc:radius*.25,
    velocity:along(bob,tangent,speedLength), inward:along(bob,radial,-inwardLength),
    omega, period, acceleration, interval:period/p.intervals }
}

function fields(o) {
  const list = [range('radius','半径',...limits.radius,'参数',' m',.1),
    range('speed','线速度大小',...limits.speed,'参数',' m/s',.1),
    range('position','位置角',...limits.position,'参数','°'),
    check('clockwise','顺时针','参数'), ...show(visible)]
  if (o.physics.showPoints) list.push(range('intervals','每圈等分数',...limits.intervals,'显示'))
  return list
}

function controls(o) {
  const { center, bob, radius, radial, arc } = circularGeometry(o)
  const position = handle('position',bob,'位置角','angle')
  if (o.physics.showGuides) position.arc = { origin:center, radius:arc, start:0, span:o.physics.position }
  return [position,handle('radius',along(center,radial,-radius),'半径'),handle('center',center,'移动圆心','move')]
}

const edit = (o,key,value) => normalize(o,{ ...o.physics, [key]:value })
const angles = p => Array.from({length:p.intervals},(_,i) => 360*i/p.intervals)

function drag(o,id,point,snap) {
  const { center, radial, unit } = circularGeometry(o), p = o.physics
  const v = diff(point,center)
  if (id === 'position' && norm(v) > unit*.01) {
    const result = direction(angle(v),snap,p.showPoints ? angles(p).map(wrap) : [])
    if (result.value < 0) result.value += 360
    const physics = edit(o,id,result.value)
    return feedback(physics,'位置角',physics.position,result,'°')
  }
  if (id === 'radius') {
    const result = magnet(-dot(v,radial)/unit,snap,ratios.map(k=>p.radius*k),p.radius*.025)
    const physics = edit(o,id,result.value)
    return feedback(physics,'半径',physics.radius,result,' m')
  }
  return { physics:p }
}

function draw(o,g) {
  const p = o.physics, colors = palette(o)
  const { center, radius, radial, tangent, bob, arc, period, interval, omega,
    acceleration, velocity, inward } = circularGeometry(o)
  const { thin, dashed, line, dot:mark, arrow, caption } = tools(o,g)
  const at = a => along(center,dir(a),radius)
  const ball = Math.min(o.w*.03,radius*.16)
  if (p.showTrack) {
    g.circle(center.x,center.y,radius)
    // A small direction marker on the orbit stays distinct from the optional
    // tangent velocity vector. Fit it between two equal-time dots.
    const step = 360/p.intervals
    let a = p.position + 90
    if (p.showPoints) a = (Math.floor(a/step)+.5)*step
    const size = Math.min(7,radius*.19,p.showPoints ? radius*step*rad*.3 : Infinity)
    const mid = at(a), travel = dir(a + (p.clockwise ? -90 : 90))
    const back = along(mid,travel,-size)
    g.polygon([along(mid,travel,size),along(back,dir(a),size*.92),along(back,dir(a),-size*.92)],
      { fill:o.stroke, width:1, dash:'solid' })
  }
  if (p.showPoints) for (const a of angles(p)) {
    const r = Math.min(3.6,radius/p.intervals*1.5)
    const q = at(a)
    g.circle(q.x,q.y,r,{ color:colors[1], fill:colors[1], width:1, dash:'solid' })
  }
  if (p.showGuides) {
    if (p.position > 0 && p.position < 360) line(center,at(0),dashed)
    line(center,bob,dashed)
    if (p.position > 0) g.arc(center.x,center.y,arc,0,-p.position*rad,{ ccw:true, width:thin })
  }
  mark(center)
  if (p.showVelocity) {
    arrow(bob,velocity,colors[0])
    const label = along(velocity,tangent,19)
    const gap = norm(diff(label,center))-radius
    caption([along(label,radial,Math.max(0,24-gap))],'v',colors[0],[])
  }
  if (p.showAcceleration) {
    arrow(bob,inward,colors[1])
    const segments = [[center,bob]]
    if (p.showGuides) segments.push([center,at(0)])
    const atTip = along(inward,radial,-Math.min(11,radius*.05))
    const options = [19,-19,34,-34,50,-50].map(d=>along(atTip,tangent,d))
      .filter(q=>Math.abs(norm(diff(q,center))-radius)>17)
    options.push(along(atTip,tangent,-radius-20))
    caption(options,'aₙ',colors[1],segments)
  }
  g.circle(bob.x,bob.y,ball,{ color:colors[0], fill:colors[0], dash:'solid', width:thin })
  if (!p.showValues) return

  g.readings(
    'r = '+reading(p.radius)+' m    v = '+reading(p.speed)+' m/s    θ = '+reading(p.position)+'°',
    'ω = '+reading(omega)+' rad/s    aₙ = '+reading(acceleration)+' m/s²',
    'T ≈ '+reading(period)+' s'+(p.showPoints ? '    Δt ≈ '+reading(interval)+' s' : ''))
}

function sites(o) {
  const { center, bob, radius } = circularGeometry(o)
  return [port('center',center),port('ne',bob),
    ...['e','n','w','s'].map((key,i)=>port(key,along(center,dir(90*i),radius)))]
}

const hint = (o,tab) => tab === '显示'
  ? '半径固定时，箭长示意大小变化。读数中的 ω 和 aₙ 表示大小，Δt 是相邻打点的时间间隔。'
  : '拖小球沿圆周移动，拖对侧点调半径。位置角从模型横轴正向逆时针量起。'
export const circularModel = { normalize, fields, controls, edit, drag, draw, sites, hint }
