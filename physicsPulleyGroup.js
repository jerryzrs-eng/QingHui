import { flags, reader, round, range, show, handle, port, magnet, feedback, palette, tools } from './mechanics.js'

const overlays = {
  showPieces:'承重绳段', showTravel:'位移对比', showRope:'绳长',
  showForce:'拉力读数', showArrows:'力箭头', showWork:'做功对比',
}
const positions = [['start','起点',0],['half','一半',9],['end','终点',18]]
const wheelY = 55, weightY = 75, tailY = 22

function normalize(o,raw) {
  const n = reader(raw)
  return {
    mode:raw?.mode === 'three' ? 'three' : 'two',
    lift:round(n('lift',0,0,18)), load:round(n('load',60,3,300)),
    ...flags(raw,overlays),
  }
}

function fields(o) {
  const active = positions.find(([, ,h])=>h===o.physics.lift)
  return [
    {group:'参数',key:'mode',label:'绕绳方式',type:'select',options:[['two','两段承重'],['three','三段承重']]},
    range('lift','重物上升 h',0,18,'参数',' cm',.1),
    {type:'actions',group:'参数',active:active?.[0],options:positions.map(([id,name])=>[id,name])},
    range('load','物重 G',3,300,'参数',' N'),
    ...show(overlays),
  ]
}

function edit(o,key,value) {
  const target = positions.find(([id])=>id===key)
  return normalize(o,{...o.physics,...(target ? {lift:target[2]} : {[key]:value})})
}

// Lengths are in cm. A new reeving selects a different rope. Within it
// each supporting run shortens by h and the free end descends by n*h.
export function pulleyGroupGeometry(o) {
  const p = o.physics, unit = o.w/68
  const at = (x,y) => ({x:x*unit,y:y*unit})
  const n = p.mode === 'three' ? 3 : 2
  const lift = p.lift, travel = round(n*lift), force = p.load/n
  const y = wheelY-lift
  const support = at(31,2), moving = at(26,y), weight = at(26,weightY-lift)
  const free = at(46,tailY+travel)
  // In the three-run system the rope starts on an eye above the moving
  // axle. The extra fixed wheel redirects it onto the left side of that axle.
  const anchor = n===3 ? at(26,y-12) : at(16,2)
  const wheels = [], runs = []
  let start = anchor, length = 0
  function run(end) {
    runs.push([start,end])
    length += Math.abs(end.y-start.y)/unit
  }
  function wrap(center,radius,fromRight,lower) {
    const r = radius*unit, dx = fromRight ? r : -r
    run({x:center.x+dx,y:center.y})
    const begin = fromRight ? 0 : Math.PI
    const ccw = lower !== fromRight
    wheels.push({center,r,begin,end:begin+(ccw ? -Math.PI : Math.PI),ccw,lower})
    length += Math.PI*radius
    start = {x:center.x-dx,y:center.y}
  }
  if (n===3) wrap(at(21,12),5,true,false)
  wrap(moving,10,false,true)
  wrap(at(41,12),5,false,false)
  run(free)
  // Two decimal places each for N and cm give at most six places in joules.
  const pullWork = Number((force*travel/100).toFixed(6))
  const liftWork = Number((p.load*lift/100).toFixed(6))
  return {unit,at,n,lift,travel,force,length,pullWork,liftWork,support,anchor,moving,weight,free,wheels,runs}
}

function controls(o) {
  const {support,moving,weight,free} = pulleyGroupGeometry(o)
  return [handle('support',support,'移动滑轮组','move'),handle('free',free,'自由端'),
    handle('moving',moving,'动滑轮'),handle('weight',weight,'重物')]
}

function sites(o) {
  const {support,anchor,moving,free,weight,unit} = pulleyGroupGeometry(o)
  return [port('n',support),port('nw',anchor),port('center',moving),
    port('e',free),port('s',{x:weight.x,y:weight.y+5*unit})]
}

function drag(o,id,q,snap) {
  const {unit,n} = pulleyGroupGeometry(o)
  const y = q.y/unit
  const height = id==='free' ? (y-tailY)/n : (id==='weight' ? weightY : wheelY)-y
  const result = magnet(round(height),snap,[0,3,6,9,12,15,18],.35)
  const next = edit(o,'lift',result.value)
  return feedback(next,'重物上升',next.lift,result,' cm')
}

function draw(o,g) {
  const p = o.physics
  const {unit,at,n,lift,travel,force,length,pullWork,liftWork,anchor,moving,weight,free,wheels,runs} = pulleyGroupGeometry(o)
  const {line,text,dot,arrow,thin,dashed} = tools(o,g)
  const [gold,blue,green,red] = palette(o)
  const rope = {color:gold,dash:'solid'}, frame = {dash:'solid'}
  const support = {width:thin,dash:'solid'}
  line(at(10,2),at(52,2),frame)
  for (let x=10;x<52;x+=3) line(at(x,2),at(x+2,0),support)
  for (const {center,r,lower} of wheels) {
    const {x,y} = center
    if (!lower) line({x,y:2*unit},center,frame)
    g.circle(x,y,r,{...frame,fill:'transparent'})
    g.circle(x,y,r*.73,{...support,alpha:.55})
    g.circle(x,y,Math.min(r*.2,5),{...support,fill:o.stroke})
  }
  if (n===3) line(moving,anchor,frame)
  const top = weightY-lift-5
  line(moving,at(26,top),frame)
  g.polygon([at(18,top),at(34,top),at(34,top+10),at(18,top+10)],
    {...frame,color:blue,fill:blue+'24'})
  for (const [a,b] of runs) line(a,b,rope)
  for (const {center,r,begin,end,ccw} of wheels)
    g.arc(center.x,center.y,r,begin,end,{...rope,ccw})
  dot(anchor,gold)
  dot(free,gold)

  if (p.showPieces) {
    // Labels sit on a common horizontal cut through all supporting runs.
    for (const [i,x] of (n===3 ? [16,26,36] : [16,36]).entries())
      text(at(x-3.5,21),String(i+1),{color:gold})
  }
  if (p.showTravel && lift>0) {
    function displacement(x,edge,initial,current,label) {
      const start = at(x,initial), end = at(x,current)
      for (const y of [initial,current]) line(at(x,y),at(edge,y),{...dashed,color:green})
      arrow(start,end,green,null,[],{width:thin,head:11})
      text({x:start.x+(x<edge ? -15 : 15),y:(start.y+end.y)/2},label,{color:green})
    }
    displacement(9,18,weightY,weightY-lift,'h')
    displacement(54,46,tailY,tailY+travel,'s')
  }
  if (p.showArrows) {
    const gravity = unit*14
    arrow(weight,{x:weight.x,y:weight.y+gravity},red)
    text({x:weight.x+18,y:weight.y+gravity},'G',{color:red})
    arrow(free,{x:free.x,y:free.y+gravity/n},green)
    text({x:free.x,y:free.y+gravity/n+17},'F',{color:green})
  }
  const lines = []
  const ropeInfo = []
  if (p.showPieces) ropeInfo.push('承重绳段 n = '+n)
  if (p.showRope) ropeInfo.push('绳长 L ≈ '+round(length)+' cm')
  if (ropeInfo.length) lines.push(ropeInfo.join('    '))
  if (p.showTravel) lines.push('重物上升 h = '+lift+' cm    自由端下降 s = '+travel+' cm')
  if (p.showForce) lines.push('物重 G = '+p.load+' N    拉力 F '+(round(force)===force ? '=' : '≈')+' '+round(force)+' N')
  if (p.showWork) lines.push('Fs = '+pullWork+' J    Gh = '+liftWork+' J')
  if (lines.length) g.readings(...lines)
}

const hint = (o,tab) => tab==='显示'
  ? '轻绳、轻轮，忽略摩擦，匀速提升。绳长包含绕过轮缘的弧长。'
  : '向下拉自由端或向上拖重物。每种绕法的绳长固定，切换绕法时保持重物位置。'

export const pulleyGroupModel = {normalize,fields,edit,controls,sites,drag,draw,hint}
