import { flags, reader, range, show, handle, port, magnet, feedback, divisions,
  palette, tools, reading } from './mechanics.js'

const visible = {
  showTrack:'抛物线轨迹', showPoints:'等时打点', showGuides:'位移投影', showInitial:'初速度',
  showVelocity:'合速度', showComponents:'速度分量', showValues:'运动读数',
}

function normalize(o,raw) {
  const n = reader(raw)
  return {
    position:n('position',50,0,100), speed:n('speed',15,1,25), height:n('height',20,1,30),
    g:n('g',10,5,15), intervals:Math.round(n('intervals',4,2,12)),
    ...flags(raw,visible,{showTrack:true}),
  }
}

function fields(o) {
  const list = [
    range('position','飞行进度',0,100,'参数','%'),
    range('speed','水平初速度',1,25,'参数',' m/s',.1),
    range('height','抛出高度',1,30,'参数',' m',.1),
    range('g','重力加速度',5,15,'参数',' m/s²',.1),
    ...show(visible),
  ]
  if (o.physics.showPoints) list.push(range('intervals','时间等分数',2,12,'显示'))
  return list
}

function edit(o,key,value) {
  return normalize(o,{ ...o.physics, [key]:value })
}

// The local origin is the launch point. The same fixed metres-to-canvas
// ratio on both axes preserves the parabola when changing speed or height.
export function projectileGeometry(o) {
  const p = o.physics, u = o.h/20
  const flight = Math.sqrt(2*p.height/p.g), reach = p.speed*flight
  const fraction = p.position/100, time = flight*fraction
  const x = reach*fraction, y = p.height*fraction*fraction
  const vx = p.speed, vy = p.g*time
  const point = f => ({ x:reach*f*u, y:p.height*f*f*u })
  return { u, flight, reach, time, x, y, vx, vy, speed:Math.hypot(vx,vy), point,
    launch:point(0), foot:{x:0,y:p.height*u}, landing:point(1), ball:point(fraction) }
}

function controls(o) {
  const { ball, foot, landing } = projectileGeometry(o)
  return [handle('position',ball,'飞行进度'),handle('height',foot,'抛出高度'),handle('speed',landing,'水平初速度')]
}

function sites(o) {
  const { launch, foot, landing, ball } = projectileGeometry(o)
  return [port('center',ball),port('nw',launch),port('sw',foot),port('se',landing)]
}

// Project onto the flight arc instead of relying on horizontal displacement
// alone. This also works for nearly vertical paths. For x >= 0 the derivative
// of squared distance changes from negative to positive at most once.
function nearestFraction(q,{x:w,y:h}) {
  const x = Math.max(0,q.x)
  if (x === 0 && q.y <= 0) return 0
  if (w*(w-x)+2*h*(h-q.y) <= 0) return 1
  let lo = 0, hi = 1
  for (let i=0;i<40;i++) {
    const t = (lo+hi)/2
    if (w*(w*t-x)+2*h*t*(h*t*t-q.y) <= 0) lo = t
    else hi = t
  }
  return lo
}

function drag(o,id,q,snap) {
  const p = o.physics, { landing, u, flight } = projectileGeometry(o)
  let result, label, unit
  if (id === 'position') {
    const targets = p.showPoints ? Array.from({length:p.intervals+1},(_,i)=>100*i/p.intervals) : divisions
    result = magnet(100*nearestFraction(q,landing),snap,targets)
    label = '飞行进度'
    unit = '%'
  } else {
    const speed = id === 'speed'
    const value = speed ? q.x/(u*flight) : q.y/u
    result = magnet(value,snap,[Math.round(value)],.2)
    label = speed ? '水平初速度' : '抛出高度'
    unit = speed ? ' m/s' : ' m'
  }
  const physics = edit(o,id,result.value)
  return feedback(physics,label,physics[id],result,unit)
}

function draw(o,g) {
  const p = o.physics
  const { launch, foot, landing, ball, point, flight, time, x, y, vx, vy, speed } = projectileGeometry(o)
  const { line, arrow, thin, dashed } = tools(o,g)
  const [accent,horizontal,vertical] = palette(o)
  const ledge = {x:-o.h*.12,y:0}, ground = {x:landing.x+o.h*.08,y:landing.y}
  const segments = [[ledge,launch],[launch,foot],[foot,ground]]
  for (const [a,b] of segments) line(a,b)
  if (p.showTrack) {
    // A single quadratic places its parameter at the exact flight fraction.
    g.quadratic(0,0,landing.x/2,0,landing.x,landing.y)
    for (let i=0;i<16;i++) segments.push([point(i/16),point((i+1)/16)])
  }
  if (p.showGuides && time>0) {
    const top = {x:ball.x,y:0}, left = {x:0,y:ball.y}
    for (const [a,b] of [[launch,top],[top,ball],[left,ball]]) {
      line(a,b,dashed)
      segments.push([a,b])
    }
  }
  if (p.showPoints) {
    const first = point(1/p.intervals)
    const radius = Math.min(3.6,Math.hypot(first.x,first.y)*.32)
    for (let i=0;i<=p.intervals;i++) {
      const q = point(i/p.intervals)
      g.circle(q.x,q.y,radius,{color:vertical,fill:vertical,width:1,dash:'solid'})
    }
  }
  const r = o.h/32
  g.circle(ball.x,ball.y,r,{color:accent,fill:accent,width:thin,dash:'solid'})

  // All velocity arrows share one scale, including the initial velocity.
  const k = o.h/48, h = {x:ball.x+k*vx,y:ball.y}, v = {x:ball.x,y:ball.y+k*vy}
  const tip = {x:h.x,y:v.y}, initial = {x:k*vx,y:0}
  const vectors = []
  if (p.showInitial) vectors.push([launch,initial,horizontal,'v₀'])
  if (p.showComponents && (time>0 || !p.showInitial)) {
    vectors.push([ball,h,horizontal,'vₓ'])
    if (time>0) {
      vectors.push([ball,v,vertical,'vᵧ'])
      if (p.showVelocity) {
        line(h,tip,dashed)
        line(v,tip,dashed)
        segments.push([h,tip],[v,tip])
      }
    }
  }
  if (p.showVelocity && (time>0 || !vectors.length)) vectors.push([ball,tip,accent,'v'])
  for (const [a,b] of vectors) segments.push([a,b])
  for (const [a,b,color,label] of vectors) arrow(a,b,color,label,segments)

  if (p.showValues) g.readings(
    't = '+reading(time)+' s    x = '+reading(x)+' m    y = '+reading(y)+' m'+
      (p.showPoints ? '    Δt ≈ '+reading(flight/p.intervals)+' s' : ''),
    'vₓ = '+reading(vx)+' m/s    vᵧ = '+reading(vy)+' m/s    v = '+reading(speed)+' m/s')
}

const hint = (o,tab) => tab === '显示'
  ? '以抛出点为原点，向右、向下为正。Δt 是相邻打点的时间间隔。'
  : '忽略空气阻力。拖小球选时刻，左右拖落点调初速度，上下拖地面左端调高度。'
export const projectileModel = { normalize, fields, edit, controls, sites, drag, draw, hint }
