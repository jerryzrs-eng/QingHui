import { rad, dir, along, angle, diff, norm, wrap, round, range, check, show, flags, reader,
  handle, port, divisions, magnet, direction, feedback, palette, tools } from './mechanics.js'
import { opticalRay } from './opticalRay.js'

const overlays = { showIndices:'折射率', showNormal:'法线', showResult:'出射光路', showReflected:'反射光线',
  showAngles:'角弧', showValues:'角度读数', showCritical:'临界角', showLabels:'字母标注' }
const maxAngle = 89.99
const criticalAngle = p => p.n1 > p.n2 ? Math.asin(p.n2/p.n1)/rad : null
const signed = p => p.fromRight ? -1 : 1
const presets = [['空气',1],['水',1.333],['玻璃',1.5],['金刚石',2.42]]
const criticalSteps = c => c === null ? {} : {below:c-5,critical:c,above:Math.min(c+5,maxAngle)}

function normalize(o,raw) {
  const n = reader(raw)
  const index = (key,value) => Math.round(n(key,value,1,3)*1000)/1000
  const p = { n1:index('n1',1), n2:index('n2',1.5), incidence:n('incidence',40,0,maxAngle),
    position:n('position',50,0,100), fromRight:raw?.fromRight === true,
    ...flags(raw,overlays,{showIndices:true}) }
  if (p.showAngles) p.showNormal = true
  return p
}

// Keep the decision in angle space. Neither the printed C nor a sine
// clamped to one can distinguish a grazing ray from total reflection.
export function refractionGeometry(o) {
  const p = o.physics, critical = criticalAngle(p)
  const delta = critical === null ? -Infinity : p.incidence-critical
  const state = Math.abs(delta) < 1e-10 ? 'critical' : delta > 0 ? 'total' : 'transmit'
  const sine = p.n1/p.n2*Math.sin(p.incidence*rad)
  const refraction = state === 'total' ? null : state === 'critical' ? 90 :
    p.n1 === p.n2 ? p.incidence : Math.asin(Math.min(1,sine))/rad
  const origin = {x:o.w*p.position/100,y:o.h/2}
  const sign = signed(p), length = o.h*.45
  const source = along(origin,dir(90+sign*p.incidence),length)
  const reflected = along(origin,dir(90-sign*p.incidence),length)
  const target = refraction === null ? null : along(origin,dir(-90+sign*refraction),length)
  return { origin,source,reflected,target,critical,refraction,state,length,
    left:{x:0,y:origin.y},right:{x:o.w,y:origin.y} }
}

function fields(o) {
  const p = o.physics
  const steps = criticalSteps(criticalAngle(p))
  const list = [
    {...range('incidence','入射角',0,maxAngle,'参数','°',.01),exact:true},
    {type:'actions',group:'参数',disabled:p.n1<=p.n2,
      active:Object.keys(steps).find(k => Math.abs(steps[k]-p.incidence)<1e-10),
      options:[['below','临界前'],['critical','临界角'],['above','临界后']]},
    check('fromRight','右侧入射','参数'),check('showResult','出射光路','参数'),
    range('position','入射点位置',0,100,'参数','%'),
  ]
  for (const [key,name] of [['n1','入射侧 n₁'],['n2','另一侧 n₂']]) {
    const preset = presets.find(([,index]) => p[key]===index)
    list.push({...range(key,name,1,3,'介质','',.001),digits:3},
      {type:'actions',group:'介质',active:preset && key+preset[0],options:presets.map(([title])=>[key+title,title])})
  }
  list.push({type:'actions',group:'介质',options:[['swap','互换两侧介质']]})
  return [...list,...show(overlays).map(f => f.key === 'showReflected' ? {...f,disabled:p.n1===p.n2} : f)]
}

function edit(o,key,value) {
  const p = o.physics
  if (key === 'swap') return {...p,n1:p.n2,n2:p.n1}
  const step = criticalSteps(criticalAngle(p))[key]
  if (typeof step === 'number') return {...p,incidence:step}
  if (key.startsWith('n1') || key.startsWith('n2')) {
    const preset = presets.find(([name]) => name === key.slice(2))
    if (preset) return {...p,[key.slice(0,2)]:preset[1]}
  }
  const next = {...p,[key]:value}
  if (key === 'showNormal' && !value) next.showAngles = false
  return normalize(o,next)
}

function controls(o) {
  const {source,origin} = refractionGeometry(o), p = o.physics
  const ray = handle('incidence',source,'入射角','angle')
  if (p.showAngles) ray.arc = {origin,radius:o.h*.12,start:90,span:signed(p)*p.incidence}
  return [ray,handle('position',origin,'入射点')]
}
function drag(o,id,q,snap) {
  if (id === 'position') {
    const r = magnet(q.x*100/o.w,snap,divisions)
    const next = edit(o,id,r.value)
    return feedback(next,'入射点',next.position,r,'%')
  }
  const {origin,critical} = refractionGeometry(o)
  const v = diff(q,origin)
  if (norm(v)<o.h*.01) return {physics:o.physics}
  const a = wrap(angle(v)-90)
  if (snap && o.physics.showCritical && critical !== null && Math.abs(Math.abs(a)-critical)<1.5)
    return {physics:{...o.physics,incidence:critical,fromRight:a<0},snapped:true,hint:'临界角 ≈ '+round(critical)+'°'}
  const r = direction(Math.abs(a),snap,[maxAngle])
  const next = edit(o,id,r.value)
  next.fromRight = a<0
  return feedback(next,'入射角',next.incidence,r,'°')
}

function readouts(p,a) {
  const lines = []
  if (p.showValues) {
    let line = '入射角 i '+angleText(p.incidence)
    if (p.showResult) {
      if (a.state === 'total') line += '    全反射'
      else if (a.state === 'critical') line += '    折射角 r = 90°'
      else line += '    折射角 r '+angleText(a.refraction)
    }
    lines.push(line)
  }
  if (p.showCritical) {
    if (a.critical === null) lines.push('n₁ ≤ n₂    无全反射临界角')
    else {
      const relation = {transmit:'i < C',critical:'i = C',total:'i > C'}[a.state]
      lines.push('临界角 C ≈ '+round(a.critical)+'°'+(p.showResult ? '    '+relation : ''))
    }
  }
  return lines
}

function angleText(value) {
  const rounded = round(value)
  if (rounded===90 && value<90) return '< 90°'
  return (Math.abs(rounded-value)<1e-10 ? '= ' : '≈ ')+rounded+'°'
}

function draw(o,g) {
  const a = refractionGeometry(o), p = o.physics, sign = signed(p)
  const { origin,source,reflected,target,left,right,critical,length } = a
  const {line,thin,dashed,dot:mark,text,caption} = tools(o,g)
  const [incoming,outgoing,guide,bounce,limit] = palette(o)
  const showBounce = p.n1 !== p.n2 && (p.showReflected || (p.showResult && a.state === 'total'))
  const showTransmission = p.showResult && target !== null
  const segments = [[left,right],[origin,source]]
  line(left,right,{dash:'solid'})
  const top = along(origin,dir(90),o.h*.5), bottom = along(origin,dir(-90),o.h*.5)
  if (p.showNormal) {
    line(top,bottom,{...dashed,color:guide,alpha:.95})
    segments.push([top,bottom])
  }
  if (p.showCritical && critical !== null && a.state !== 'critical') {
    const point = along(origin,dir(90+sign*critical),length)
    line(origin,point,{...dashed,dash:'dot',color:limit,alpha:1,width:Math.max(2,thin)})
    segments.push([origin,point])
  }
  const stagger = showBounce && p.incidence<9
  opticalRay(g,origin,source,incoming,{incoming:true,stagger})
  if (showBounce) {
    opticalRay(g,origin,reflected,bounce,{stagger,shared:p.incidence===0})
    segments.push([origin,reflected])
  }
  if (showTransmission) {
    opticalRay(g,origin,target,outgoing)
    segments.push([origin,target])
  }
  mark(origin)
  if (p.showAngles) {
    const radius = o.h*.12
    function arc(start,span,color,name) {
      if (!span) return
      g.arc(origin.x,origin.y,radius,-start*rad,-(start+span)*rad,
        {color,width:thin,ccw:span>0,dash:'solid'})
      if (name && p.showLabels && (radius+16)*Math.sin(Math.abs(span)*rad/2)>11)
        text(along(origin,dir(start+span/2),radius+16),name,{color})
    }
    arc(90,sign*p.incidence,incoming,'i')
    if (showBounce) arc(90,-sign*p.incidence,bounce)
    if (showTransmission) arc(-90,sign*a.refraction,outgoing,'r')
  }
  if (p.showLabels) {
    function label(at,name,color,side,vertical) {
      const x = 20*side, y = 20*vertical
      caption([[x,0],[0,y],[x,y],[-x,y],[x,2*y]].map(([dx,dy])=>({x:at.x+dx,y:at.y+dy})),
        name,color,segments)
    }
    label(source,'A',incoming,-sign,-1)
    if (showBounce) label(reflected,'B',bounce,sign,-1)
    if (showTransmission) label(target,'D',outgoing,sign,1)
    caption([{x:origin.x-20*sign,y:origin.y+20},{x:origin.x-38*sign,y:origin.y+20}],'O',o.stroke,segments)
  }
  if (p.showIndices) {
    const side = p.position < 50 ? -1 : 1
    const edge = side===1 ? left : right
    for (const k of [-1,1]) {
      const label = k===-1 ? 'n₁ = '+p.n1 : 'n₂ = '+p.n2
      const choices = [28,56,84,112].map(y=>({x:edge.x+side*49,y:edge.y+k*y}))
      choices.push({x:edge.x-side*49,y:edge.y+k*28})
      caption(choices,label,o.stroke,segments)
    }
  }
  const lines = readouts(p,a)
  if (lines.length) g.readings(...lines)
}

function sites(o) {
  const {origin,source,left,right} = refractionGeometry(o)
  return [port('center',origin),port('nw',source),port('w',left),port('e',right)]
}
function hint(o,tab) {
  if (tab === '介质') return '预设为教学近似值。可点数字输入折射率，互换两侧介质时保持入射角。'
  if (tab === '显示') return '出射光路显示折射或全反射。开启临界角后，紫色点线标出临界入射方向。'
  return o.physics.n1 > o.physics.n2 ? '拖光线端点改变入射角。点「临界角」可精确定位，前后两档用于对比。'
    : '拖光线端点改变入射角。要演示全反射，请在「介质」中设置 n₁ > n₂。'
}
export const refractionModel = {normalize,fields,edit,controls,drag,draw,sites,hint}
