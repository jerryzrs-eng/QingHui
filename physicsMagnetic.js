import { rad, along, diff, dot, norm, dir, angle, clamp, reader, round, flags, range,
  show, handle, port, divisions, magnet, direction, feedback, palette, tools } from './mechanics.js'
import { particleParams, particleSI, particleFields, particleStops, particlePoint, particleHandle, measured } from './physicsParticle.js'

const visible = {showTrack:'运动轨迹',showVelocity:'速度方向',showForce:'洛伦兹力',
  showRadius:'圆心与半径',showExit:'出射方向',showAngle:'入射角',showValues:'运动读数'}

function normalize(o,raw) {
  const n = reader(raw)
  return {...particleParams(raw),mode:raw?.mode === 'out' ? 'out' : 'in',
    field:round(n('field',.5,0,2)),angle:round(n('angle',0,-75,75)),...flags(raw,visible)}
}
function fields(o) {
  return [...particleFields(o),
    {type:'select',key:'mode',group:'磁场',label:'磁场方向',options:[['in','垂直向里'],['out','垂直向外']]},
    range('field','磁感应强度 B',0,2,'磁场',' T',.01),
    range('angle','入射角',-75,75,'磁场','°'),
    ...show(visible)]
}
const edit = (o,key,value) => normalize(o,{...o.physics,...particleStops(key,value)})

// The uniform field occupies the right half-plane. Angles are positive
// upwards from the inward normal. With B into the page a positive charge
// turns counterclockwise. The second boundary crossing can follow a major arc.
export function magneticGeometry(o) {
  const p = o.physics, {speed,specificCharge} = particleSI(p)
  const entry = {x:.36*o.w,y:o.h/2}, initial = dir(p.angle), tail = along(entry,initial,-.39*o.h)
  const fraction = p.position/100
  if (!p.field) {
    // Without a field the particle never returns to the boundary. Show a
    // finite 40 cm sample of its rectilinear motion, not an exit event.
    const length = .48*o.h, flight = .4/speed*1e6
    return {entry,initial,tail,speed,length,flight,time:flight*fraction,ball:along(entry,initial,length*fraction),
      tangent:initial,end:along(entry,initial,length),exit:null,center:null,radius:null,turn:0}
  }
  const turn = Math.sign(specificCharge)*(p.mode==='in' ? 1 : -1)
  const omega = Math.abs(specificCharge)*p.field, radius = speed/omega*100
  // Use a common scale for both axes. Fit extreme orbits to the board
  // without changing any physical quantity or the direction of the tangent.
  const scale = clamp(.012*radius,.12,.38), r = scale*o.h
  const fitted = Math.abs(scale-.012*radius)>1e-9
  const span = Math.PI-2*turn*p.angle*rad, flight = span/omega*1e6
  const start = turn*Math.PI/2-p.angle*rad
  const center = along(entry,{x:initial.y,y:-initial.x},turn*r)
  const exit = {x:entry.x,y:entry.y-2*turn*r*initial.x}
  const outgoing = {x:-initial.x,y:initial.y}
  const point = t => along(center,{x:Math.cos(start-turn*span*t),y:Math.sin(start-turn*span*t)},r)
  const ball = fraction===0 ? entry : fraction===1 ? exit : point(fraction)
  const tangent = dir(p.angle+turn*span*fraction/rad)
  const inward = {x:turn*tangent.y,y:-turn*tangent.x}
  return {entry,initial,tail,speed,ball,center,exit,outgoing,point,tangent,inward,
    turn,start,span,omega,radius,r,fitted,flight,time:flight*fraction}
}

function controls(o) {
  const {ball,tail} = magneticGeometry(o)
  return [particleHandle(o,ball),handle('angle',tail,'入射角','angle')]
}
function sites(o) {
  const {entry,ball} = magneticGeometry(o)
  return [port('center',ball),port('w',entry)]
}
function drag(o,id,q,snap) {
  const {entry,initial,length,turn,start,span,center} = magneticGeometry(o)
  const v = diff(q,id==='angle' || !turn ? entry : center)
  if ((turn || id==='angle') && norm(v)<o.h*.005) return {physics:o.physics}
  let result
  if (id==='angle') result = direction(angle(diff(entry,q)),snap)
  else {
    let fraction
    if (!turn) fraction = dot(v,initial)/length
    else {
      // Project onto the swept arc, snapping the unused sector to its
      // nearest endpoint even across the atan2 branch cut.
      const tau = 2*Math.PI
      const swept = ((start-Math.atan2(v.y,v.x))*turn+tau)%tau
      fraction = swept<=span ? swept/span : swept-span<tau-swept ? 1 : 0
    }
    result = magnet(100*fraction,snap,divisions)
  }
  result.value = round(result.value)
  const next = edit(o,id,result.value)
  return feedback(next,id==='angle' ? '入射角' : '运动进度',next[id],result,id==='angle' ? '°' : '%')
}

function fieldMarks(o,g,a,thin) {
  const p = o.physics, h = o.h, x = a.entry.x
  const reveal = p.showTrack || p.showExit || p.showRadius || p.position>0
  const reach = reveal && a.turn ? a.r*(1+a.initial.x)+h*.05 : 0
  const top = a.turn>0 ? Math.min(0,h/2-reach) : 0
  const bottom = a.turn<0 ? Math.max(h,h/2+reach) : h
  g.line(x,top,x,bottom,{width:thin,dash:'solid'})
  if (!p.field) {
    g.text(x+h*.22,h*.1,'B = 0')
    return
  }
  const style = {width:thin,dash:'solid',alpha:.42}
  const columns = 5, step = (o.w-x)/columns, size = Math.min(7,step*.14)
  const rows = Math.round((bottom-top)/step)
  for (let i=0; i<columns; i++) for (let j=0; j<rows; j++) {
    const u = x+(i+.5)*step, v = top+(j+.5)*(bottom-top)/rows
    if (p.mode==='in') {
      g.line(u-size,v-size,u+size,v+size,style)
      g.line(u-size,v+size,u+size,v-size,style)
    } else {
      g.circle(u,v,size,style)
      g.circle(u,v,size*.17,{...style,fill:o.stroke})
    }
  }
}

function draw(o,g) {
  const p = o.physics, h = o.h, a = magneticGeometry(o)
  const {entry,tail,initial,ball,center,r,start,span,turn,exit,tangent} = a
  const {line,arrow,dot:mark,thin,dashed,caption} = tools(o,g)
  const [gold,blue,green,red,violet] = palette(o)
  fieldMarks(o,g,a,thin)
  const segments = [[tail,entry],[{x:entry.x,y:-h*.3},{x:entry.x,y:1.3*h}]]
  const vectors = []
  if (p.showTrack) {
    if (turn) {
      g.arc(center.x,center.y,r,start,start-turn*span,{color:gold,ccw:turn>0})
      for (let i=0;i<24;i++) segments.push([a.point(i/24),a.point((i+1)/24)])
    } else {
      line(entry,a.end,{color:gold})
      segments.push([entry,a.end])
    }
  }
  if (p.showAngle && p.angle) {
    line(entry,along(entry,{x:-1,y:0},h*.33),dashed)
    g.arc(entry.x,entry.y,h*.14,Math.PI,Math.PI-p.angle*rad,{ccw:p.angle>0,width:thin})
  }
  if (turn && p.showRadius) {
    line(center,ball,{...dashed,color:violet,alpha:1})
    segments.push([center,ball])
    mark(center,violet)
  }
  if (p.showExit && turn && !(p.showVelocity && p.position===100))
    vectors.push([exit,along(exit,a.outgoing,.25*h),green,'v′'])
  if (p.showVelocity) vectors.push([ball,along(ball,tangent,.25*h),green,'v'])
  if (p.showForce && turn) vectors.push([ball,along(ball,a.inward,Math.min(.22*h,.78*r)),red,'F'])
  for (const [from,to] of vectors) segments.push([from,to])
  arrow(tail,along(entry,initial,-Math.min(15,.055*h)),blue)
  const sides = (at,axis) => [19,-19,34,-34].map(d=>along(at,{x:axis.y,y:-axis.x},d))
  caption(sides(along(entry,initial,-.27*h),initial),'v₀',blue,segments)
  if (p.showAngle) {
    const sign = p.angle<0 ? -1 : 1
    caption([19,-19,38,-38].map(d=>({x:entry.x-.21*h,y:entry.y+d*sign})),p.angle+'°',o.stroke,segments)
  }
  if (turn && p.showRadius) {
    caption([...sides(center,a.inward),along(center,a.inward,20)],'O',violet,segments)
    const choices = [.48,.28,.72].flatMap(f=>sides(along(ball,a.inward,f*r),a.inward))
    caption(choices,'r',violet,segments)
  }
  for (const vector of vectors) arrow(...vector,segments)
  particlePoint(o,g,ball)
  if (p.showValues) {
    const speed = 'v = '+p.speed+' ×10⁵ m/s'
    const path = turn ? '半径 r '+measured(a.radius)+' cm' : '直线运动 · 图示 40 cm'
    const time = 't '+measured(a.time)+' μs'
    const lines = [path+'    '+speed,turn ? time+'    在场时间 '+measured(a.flight)+' μs' : time]
    if (a.fitted) lines.push('轨道已缩放，请按半径读数比较')
    g.readings(...lines)
  }
}
function hint(o,tab) {
  if (tab==='磁场') return '右侧为匀强磁场。入射角从向右的法线量起，向上为正。拖初速度箭尾也能改角度。'
  if (!o.physics.field) return 'B = 0 时展示 40 cm 的直线运动，没有圆心、洛伦兹力和出射点。'
  if (tab==='显示') return '终点按出射前一瞬作图。箭头仅示方向，过大或过小的圆轨道会自动缩放。'
  return '拖粒子沿圆弧运动。速度垂直于磁场，忽略重力和边缘效应。'
}

export const magneticModel = {normalize,fields,edit,controls,sites,drag,draw,hint}
