import { flags, reader, range, check, show, handle, port, round, reading, magnet,
  feedback, divisions, palette, tools, along, clamp } from './mechanics.js'
import { particleParams, particleFields, particleStops, particlePoint, particleSI, particleHandle, measured } from './physicsParticle.js'

const visible = {
  showField:'电场线', showTrack:'运动轨迹', showGuides:'偏移量投影', showVelocity:'速度方向',
  showForce:'电场力方向', showExit:'出射延长线', showValues:'运动读数',
}

function normalize(o,raw) {
  const n = reader(raw)
  return {
    ...particleParams(raw), voltage:round(n('voltage',1000,0,5000)), reverse:raw?.reverse === true,
    length:round(n('length',20,8,28)), gap:round(n('gap',10,4,16)), ...flags(raw,visible),
  }
}

function fields(o) {
  return [
    ...particleFields(o),
    range('voltage','电压大小',0,5000,'极板',' V',50),
    range('length','板长',8,28,'极板',' cm',.5),
    range('gap','板间距',4,16,'极板',' cm',.5),
    check('reverse','反转电场','极板'), ...show(visible),
  ]
}

const edit = (o,key,value) => normalize(o,{...o.physics,...particleStops(key,value)})

// Solve in SI units, with the origin halfway between the two left edges.
// Down is positive in the local drawing. After a plate impact the parabola
// stops, even when the contact is exactly at the outer corner of a plate.
export function deflectionGeometry(o) {
  const p = o.physics, {speed:vx,specificCharge} = particleSI(p)
  const gap = p.gap/100, field = (p.reverse ? -1 : 1)*p.voltage/gap
  const acceleration = specificCharge*field, full = p.length/100/vx
  const hit = Math.abs(acceleration)*full*full >= gap*(1-8*Number.EPSILON)
  const flight = hit ? Math.min(full,Math.sqrt(gap/Math.abs(acceleration))) : full
  const reach = hit ? vx*flight*100 : p.length
  const shift = hit ? Math.sign(acceleration)*p.gap/2 : 50*acceleration*flight*flight
  const unit = o.w/32, entry = {x:6*unit,y:o.h/2}, right = entry.x+p.length*unit
  const top = entry.y-p.gap*unit/2, bottom = entry.y+p.gap*unit/2
  const point = f => ({x:entry.x+unit*reach*f,y:entry.y+unit*shift*f*f})
  const f = p.position/100, time = flight*f, vy = acceleration*time
  const tangent = t => {
    const y = acceleration*t, v = Math.hypot(vx,y)
    return {x:vx/v,y:y/v}
  }
  return {unit,entry,right,top,bottom,field,acceleration,hit,flight,reach,shift,point,
    ball:point(f),end:point(1),time,x:reach*f,y:shift*f*f,vx,vy,speed:Math.hypot(vx,vy),
    direction:tangent(time),exitDirection:tangent(flight)}
}

function controls(o) {
  const {entry,top,bottom,right,ball,acceleration} = deflectionGeometry(o)
  return [particleHandle(o,ball),handle('gap',{x:entry.x,y:top},'板间距'),
    handle('length',{x:right,y:acceleration<0 ? bottom : top},'板长')]
}

function sites(o) {
  const {entry,ball,top,bottom,right} = deflectionGeometry(o)
  return [port('center',ball),port('w',entry),port('nw',{x:entry.x,y:top}),
    port('ne',{x:right,y:top}),port('sw',{x:entry.x,y:bottom}),port('se',{x:right,y:bottom})]
}

// Nearest point on (a*f, b*f²). For x >= 0 the distance derivative can
// cross zero only once from negative to positive, including steep impacts.
function progress(q,{entry,unit,reach:a,shift:b}) {
  const x = Math.max(0,(q.x-entry.x)/unit), y = (q.y-entry.y)/unit
  let lo = 0, hi = 1
  for (let i=0;i<36;i++) {
    const f = (lo+hi)/2
    if (a*(a*f-x)+2*b*f*(b*f*f-y)<=0) lo=f
    else hi=f
  }
  return 100*lo
}

function drag(o,id,q,snap) {
  const geom = deflectionGeometry(o), {entry,unit} = geom
  const gap = id==='gap', position = id==='position'
  const value = position ? progress(q,geom) : gap ? 2*(entry.y-q.y)/unit : (q.x-entry.x)/unit
  const result = position ? magnet(value,snap,divisions) : magnet(value,snap,[Math.round(value)],.22)
  result.value = round(result.value)
  const physics = edit(o,id,result.value)
  return feedback(physics,position ? '运动进度' : gap ? '板间距' : '板长',physics[id],result,position ? '%' : ' cm')
}

function draw(o,g) {
  const p = o.physics
  const {unit,entry,right,top,bottom,field,acceleration,hit,ball,end,point,direction,exitDirection,
    speed,time,x,y,shift,reach,flight} = deflectionGeometry(o)
  const {line,arrow,text,thin,dashed} = tools(o,g)
  const [gold,blue,green,red] = palette(o)
  const segments = []
  const span = right-entry.x, mark = clamp(unit*1.25,10,20)
  for (const y of [top,bottom]) {
    const a = {x:entry.x,y}, b = {x:right,y}
    line(a,b,{dash:'solid',width:Math.max(2,o.sw*1.4)})
    segments.push([a,b])
    if (!field) continue
    const positive = (y===top)===(field>0), count = clamp(Math.round(span/51),2,9)
    for (let i=0;i<count;i++) text({x:a.x+span*(i+.5)/count,y:y+(y===top ? -mark : mark)},
      positive ? '+' : '−',{color:positive ? red : blue,size:mark})
  }
  if (field && p.showField) {
    const n = clamp(Math.round(span/60),2,8)
    for (let i=0;i<n;i++) {
      const x = entry.x+span*(i+.5)/n
      const a = {x,y:top+(bottom-top)*.1}, b = {x,y:bottom-(bottom-top)*.1}
      arrow(field>0 ? a : b,field>0 ? b : a,blue,null,[],{width:thin,head:10,alpha:.46})
    }
  }
  const tail = {x:0,y:entry.y}
  arrow(tail,{x:entry.x-Math.min(15,.055*o.h),y:entry.y},blue)
  text({x:entry.x*.42,y:entry.y-18},'v₀',{color:blue})
  segments.push([tail,entry])
  if (p.showGuides) {
    line(entry,{x:right,y:entry.y},dashed)
    if (y) line({x:ball.x,y:entry.y},ball,dashed)
  }
  if (p.showTrack) {
    g.quadratic(entry.x,entry.y,(entry.x+end.x)/2,entry.y,end.x,end.y,{color:gold})
    for (let i=0;i<12;i++) segments.push([point(i/12),point((i+1)/12)])
  }
  if (p.showExit && !hit) {
    const extension = along(end,exitDirection,6*unit)
    line(end,extension,{...dashed,color:gold})
    segments.push([end,extension])
  }
  const vectors = []
  if (p.showVelocity) vectors.push([along(ball,direction,4.6*unit),green,'v'])
  if (p.showForce && field) vectors.push([{x:ball.x,y:ball.y+3.7*unit*Math.sign(acceleration)},red,'F'])
  for (const [tip] of vectors) segments.push([ball,tip])
  for (const [tip,color,label] of vectors) arrow(ball,tip,color,label,segments)
  particlePoint(o,g,ball)
  if (p.showValues) {
    const offset = n => n ? (n>0 ? '下偏 ' : '上偏 ')+reading(Math.abs(n))+' cm' : '无偏移'
    const outcome = hit ? '碰'+(shift>0 ? '下' : '上')+'板    x '+measured(reach)+' cm' : '出射    '+offset(shift)
    g.readings('E '+measured(Math.abs(field)/1000)+' kV/m    t '+measured(time*1e6)+' μs',
      'x '+measured(x)+' cm    '+offset(y)+'    v '+measured(speed/1e5,3)+' ×10⁵ m/s',
      '终点   '+outcome+'    t '+measured(flight*1e6)+' μs')
  }
}

function hint(o,tab) {
  if (tab==='极板') return '左右拖右端调板长，上下拖左上端调间距。忽略边缘效应，板间场强大小 E = U/d。'
  if (tab==='显示') return '碰到极板即停止，刚好碰到板端也算碰板。箭头仅指示方向，出射后沿切线匀速运动。'
  return '粒子从中线水平入射，忽略重力。拖粒子选择时刻，终点为离开电场或首次碰板。'
}

export const deflectionModel = {normalize,fields,edit,controls,sites,drag,draw,hint}
