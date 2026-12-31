import { rad, dir, angle, along, diff, norm, dot, wrap, clamp, round, reader, flags, range,
  check, show, handle, port, direction, feedback, magnet, divisions, tools, palette } from './mechanics.js'

const overlays = { showNormal:'法线', showReflected:'反射光线', showAngles:'角弧', showValues:'角度读数',
  showLabels:'字母标注', showBack:'镜背斜线' }
const signed = p => p.fromRight ? -p.incidence : p.incidence
// Direction from the incidence point back to the light source, measured
// counterclockwise from the unturned normal. Only the front face reflects.
const bearing = p => p.tilt + signed(p)
const limits = p => [Math.max(-90,bearing(p)-89),Math.min(90,bearing(p)+89)]

function normalize(o,raw) {
  const n = reader(raw)
  const p = { incidence:n('incidence',40,0,89), fromRight:raw?.fromRight === true,
    tilt:n('tilt',0,-90,90), position:n('position',50,0,100),
    x:n('x',0,-100,100), y:n('y',0,-100,100),
    ...flags(raw,overlays,{showBack:true}) }
  if (p.showAngles) p.showNormal = true
  p.compare = p.showReflected && raw?.compare === true
  if (p.compare) p.referenceTilt = n('referenceTilt',p.tilt,...limits(p))
  return p
}

export function reflectionGeometry(o) {
  const p = o.physics, tangent = dir(p.tilt), normal = dir(90+p.tilt)
  const center = { x:(.5+p.x)*o.w, y:.9*o.h+p.y*o.w }, length = .96*o.h
  const left = along(center,tangent,-o.w/2), right = along(center,tangent,o.w/2)
  const origin = along(center,tangent,o.w*(p.position/100-.5))
  const incident = dir(90+bearing(p)), reflected = dir(90+p.tilt-signed(p))
  const source = along(origin,incident,length), target = along(origin,reflected,length)
  const tip = along(origin,normal,o.h*(p.incidence < 10 ? 1.13 : .9))
  return { center,origin,left,right,normal,tangent,incident,reflected,source,target,tip,length }
}

function fields(o) {
  const p = o.physics
  return [range('incidence','入射角',0,89,'参数','°'),check('fromRight','右侧入射','参数'),
    range('tilt','镜面转角',...limits(p),'参数','°',.1),
    range('position','入射点位置',0,100,'参数','%'),
    ...show(overlays),{...check('compare','转镜对比'),disabled:!p.showReflected}]
}

function edit(o,key,value) {
  const p = o.physics, next = { ...p,[key]:value }
  if (key === 'tilt') {
    next.tilt = clamp(value,...limits(p))
    // Pivot about the hit point even when it is off centre. Store the
    // mirror's displacement in units of frame width to preserve scaling.
    const change = diff(dir(p.tilt),dir(next.tilt))
    next.x += change.x*(p.position/100-.5)
    next.y += change.y*(p.position/100-.5)
    const delta = bearing(p)-next.tilt
    next.fromRight = delta < 0
    next.incidence = Math.abs(delta)
  }
  if (key === 'showNormal' && !value) next.showAngles = false
  if (key === 'incidence' || key === 'fromRight') next.compare = false
  if (key === 'compare' && value) next.referenceTilt = p.tilt
  return normalize(o,next)
}

function controls(o) {
  const { origin,source,left,right } = reflectionGeometry(o)
  const p = o.physics
  const sourceHandle = handle('incidence',source,'入射角','angle')
  if (p.showAngles) sourceHandle.arc = { origin,radius:o.h*.19,start:90+p.tilt,span:signed(p) }
  return [sourceHandle,handle('position',origin,'入射点'),
    handle('tilt',p.position > 75 ? left : right,'转动镜面','angle')]
}

function drag(o,id,q,snap) {
  const { origin,left,tangent } = reflectionGeometry(o), p = o.physics
  if (id === 'position') {
    const r = magnet(dot(diff(q,left),tangent)*100/o.w,snap,divisions)
    const next = edit(o,id,r.value)
    return feedback(next,'入射点',next.position,r,'%')
  }
  const v = diff(q,origin)
  if (norm(v)<o.h*.01) return {physics:p}
  if (id === 'tilt') {
    const r = direction(p.position > 75 ? wrap(angle(v)-180) : angle(v),snap,[bearing(p)])
    const next = edit(o,id,r.value)
    return feedback(next,'镜面转角',next.tilt,r,'°')
  }
  const r = direction(wrap(angle(v)-90-p.tilt),snap,[-89,89])
  const next = edit(o,id,Math.abs(r.value))
  next.fromRight = r.value < 0
  return feedback(next,'入射角',next.incidence,{...r,value:Math.abs(r.value)},'°')
}

function draw(o,g) {
  const p = o.physics, h = o.h
  const { left,right,origin,source,target,tangent,normal,incident,reflected,tip,length } = reflectionGeometry(o)
  const { line,thin,dashed,dot:mark,caption,text } = tools(o,g)
  const [incoming,outgoing,guide] = palette(o)
  const segments = [[left,right],[origin,source]]
  const solid = {dash:'solid'}
  if (p.compare && p.tilt !== p.referenceTilt) {
    const previous = dir(p.referenceTilt)
    const oldRay = dir(90+2*p.referenceTilt-bearing(p))
    line(along(origin,previous,-o.w*.4),along(origin,previous,o.w*.4),dashed)
    line(origin,along(origin,oldRay,length),{ ...dashed,color:outgoing })
  }
  line(left,right,solid)
  let hatch = 0
  if (p.showBack) {
    const count = Math.min(48,Math.max(4,Math.round(o.w/18)))
    const step = o.w/count
    hatch = step*.68
    for (let i=0;i<count;i++) {
      const a = along(left,tangent,step*(i+.16))
      line(a,along(along(a,tangent,hatch),normal,-hatch),{...solid,width:thin})
    }
  }
  if (p.showNormal) {
    segments.push([origin,tip])
    line(origin,tip,{ ...dashed,color:guide,alpha:.95 })
    const d = Math.min(14,h*.05)
    const side = p.position > 90 ? -1 : p.position < 10 ? 1 : p.fromRight ? -1 : 1
    const a = along(origin,tangent,side*d), b = along(origin,normal,d)
    const corner = along(a,normal,d), style = {...solid,width:thin,color:guide}
    line(a,corner,style)
    line(b,corner,style)
  }
  // A mid-shaft arrow keeps both ends exact. Near normal incidence, stagger
  // the two arrows so propagation remains legible even on a shared line.
  function ray(end,unit,color,reverse) {
    const overlap = p.showReflected && p.incidence < 9
    if (!reverse || p.incidence !== 0) line(origin,end,{color})
    const axis = {x:-unit.y,y:unit.x}
    const mid = along(origin,unit,length*(overlap ? (reverse ? .35 : .68) : .55))
    const size = Math.min(9,length*.085), sign = reverse ? 1 : -1
    const base = along(mid,unit,-sign*size)
    g.polygon([along(mid,unit,sign*size),along(base,axis,size*.8),along(base,axis,-size*.8)],
      {...solid,color,fill:color,width:1})
  }
  ray(source,incident,incoming,false)
  if (p.showReflected) {
    segments.push([origin,target])
    ray(target,reflected,outgoing,true)
  }
  mark(origin)

  const label = (at,u,name,color) => {
    const side = {x:-u.y,y:u.x}
    caption([0,22,-22,42,-42].map(k => along(along(at,u,20),side,k)),name,color,segments)
  }
  if (p.showAngles && p.incidence) {
    const start = 90+p.tilt
    function arc(span,color,name) {
      const radius = h*.19
      g.arc(origin.x,origin.y,radius,-start*rad,-(start+span)*rad,{color,ccw:span>0,width:thin,...solid})
      if (p.showLabels && (radius+17)*Math.sin(p.incidence*rad/2)>12)
        text(along(origin,dir(start+span/2),radius+17),name,{color})
    }
    arc(signed(p),incoming,'i')
    if (p.showReflected) arc(-signed(p),outgoing,'r')
  }
  if (p.showLabels) {
    label(along(origin,normal,-hatch),dir(p.tilt-90),'O',o.stroke)
    if (p.showNormal) label(tip,normal,'N',guide)
    if (p.incidence < 5 && (p.showReflected || p.showNormal)) {
      const side = p.tilt + (p.fromRight ? 0 : 180)
      label(source,dir(side),'A',incoming)
      if (p.showReflected) label(target,dir(side+180),'B',outgoing)
    } else {
      label(source,incident,'A',incoming)
      if (p.showReflected) label(target,reflected,'B',outgoing)
    }
  }
  if (p.showValues) {
    const angleText = round(p.incidence)+'°'
    const lines = ['入射角 i = '+angleText+(p.showReflected ? '    反射角 r = '+angleText : '')]
    if (p.compare) {
      const delta = p.tilt-p.referenceTilt
      lines.push('镜面转过 '+round(delta)+'°    反射光线转过 '+round(2*delta)+'°')
    }
    g.readings(...lines)
  }
}

function sites(o) {
  const { origin,left,right,source } = reflectionGeometry(o)
  return [port('center',origin),port('w',left),port('e',right),port('nw',source)]
}
function hint(o,tab) {
  return tab === '参数'
    ? '拖光线端点改入射角。拖镜面端点绕入射点转动，入射方向不变。'
    : '角度从法线量起。显示反射光线后可对比转镜前后的方向，逆时针为正。'
}
export const reflectionModel = {normalize,fields,edit,controls,drag,draw,sites,hint}
