import { range, check, show, flags, reader, handle, port, magnet, reading, round,
  palette, tools } from './mechanics.js'
import { opticalRay } from './opticalRay.js'

const overlays = {
  showFoci:'焦点 F', showDouble:'二倍焦距 2F', showParallel:'平行主轴光线', showCenter:'过光心光线',
  showFocus:'焦点光线', showExtensions:'延长线', showImage:'显示像', showLabels:'字母标注',
  showNature:'成像性质', showValues:'物像读数',
}
const stops = [['half',.5],['one',1],['middle',1.5],['two',2],['three',3]]
const thousandths = value => Math.round(value*1000)/1000

function normalize(o,raw) {
  const n = reader(raw)
  return {
    mode:raw?.mode === 'concave' ? 'concave' : 'convex',
    focal:round(n('focal',10,4,15)), height:round(n('height',5,1,9)),
    // Half of a focal length such as 7.51 cm needs a third decimal place.
    distance:thousandths(n('distance',30,1,45)),
    ...flags(raw,overlays,{showFoci:true,showDouble:true}),
  }
}

function fields(o) {
  const p = o.physics
  const active = stops.find(([,k]) => p.distance === thousandths(k*p.focal))
  return [
    {type:'select',key:'mode',label:'透镜',group:'参数',options:[['convex','凸透镜'],['concave','凹透镜']]},
    {...range('distance','物距 u',1,45,'参数',' cm',.01),digits:3},
    {type:'actions',group:'参数',active:active?.[0],options:stops.map(([id,k])=>[id,k+'f'])},
    check('showImage','显示像','参数'),check('showNature','成像性质','参数'),
    range('focal',p.mode === 'convex' ? '焦距 f' : '焦距大小 |f|',4,15,'参数',' cm',.01),
    range('height','物高 h',1,9,'参数',' cm',.01),
    ...show(overlays),
  ]
}

function edit(o,key,value) {
  const stop = stops.find(([id]) => id === key)
  if (stop) return normalize(o,{...o.physics,distance:stop[1]*o.physics.focal})
  return normalize(o,{...o.physics,[key]:value})
}

// Distances are in cm. Light travels left to right, v is negative on
// the object's side, and positive heights point up (decreasing canvas y).
export function lensGeometry(o) {
  const p = o.physics, scale = o.w/68, u = p.distance
  const f = p.mode === 'convex' ? p.focal : -p.focal
  const v = u === f ? null : f*u/(u-f)
  const m = v === null ? null : -v/u
  const state = v === null ? 'infinite' : v > 0 ? 'real' : 'virtual'
  const at = (x,y=0) => ({x:o.w/2+x*scale,y:o.h/2-y*scale})
  const center = at(0), base = at(-u), tip = at(-u,p.height)
  const imageBase = v === null ? null : at(v)
  const imageTip = v === null ? null : at(v,m*p.height)
  // Keep a constant scale as u crosses f. Bound ink, selection and exports
  // independently of the true (potentially very distant) image position.
  const right = Math.max(34,3*p.focal+2), left = Math.max(right,u+2)
  const inFrame = v !== null && v >= -left && v <= right && Math.abs(m*p.height) <= 14
  return {center,base,tip,imageBase,imageTip,f,u,v,m,state,scale,at,left,right,inFrame}
}

function controls(o) {
  const {center,base,tip,at} = lensGeometry(o)
  return [handle('distance',base,'物距'),handle('height',tip,'物高'),
    handle('focal',at(o.physics.focal),'焦距大小'),handle('lens',center,'移动透镜')]
}

function sites(o) {
  const {center,base,tip,at} = lensGeometry(o)
  return [port('center',center),port('nw',tip),port('w',base),port('n',at(0,12)),port('s',at(0,-12))]
}

function drag(o,id,q,snap) {
  const {center,scale,u} = lensGeometry(o), p = o.physics
  const x = (q.x-center.x)/scale
  const key = id === 'lens' ? 'distance' : id
  const value = {distance:-x,lens:u+x,height:(center.y-q.y)/scale,focal:x}[id]
  const targets = key === 'distance' ? stops.map(([,k])=>k*p.focal) :
    key === 'focal' ? [u,u/2].filter(n=>n>=4 && n<=15 && round(n)===n) : [Math.round(value)]
  const r = magnet(value,snap && targets.length,targets,key === 'height' ? .2 : .55)
  const request = r.snapped || key === 'distance' ? thousandths(r.value) : round(value)
  const next = edit(o,key,request)
  const label = {distance:'物距',height:'物高',focal:'焦距大小'}[key]
  const limit = next[key] !== request
  const result = {physics:next,snapped:r.snapped && !limit,
    hint:label+' '+next[key]+' cm'+(limit ? ' · 已到限位' : '')}
  if (id === 'lens') result.shiftX = (next.distance-u)*scale
  return result
}

function hint(o,tab) {
  if (tab === '显示') return '实像用实线，虚像和光线延长线用虚线。像距在透镜左侧为负，放大率为负表示倒立。'
  return '拖物体底端调物距，顶端调物高。拖光心移动透镜，拖右焦点调焦距。'
}

function readouts(p,a,focusMissing) {
  const {f,u,v,m,state,inFrame} = a
  const lines = []
  if (p.showValues) {
    lines.push('物距 u = '+u+' cm    焦距 f = '+f+' cm    物高 h = '+p.height+' cm')
    if (v !== null) {
      const value = n => {
        const s = reading(n)
        return (Math.abs(Number(s)-n)<1e-8 ? '= ' : '≈ ')+s
      }
      lines.push('像距 v '+value(v)+' cm    像高 |h′| '+value(Math.abs(m)*p.height)+' cm    放大率 m '+value(m))
    }
  }
  if (state === 'infinite') {
    if (p.showImage || p.showNature || p.showValues) lines.push('出射光线平行，不成有限远像')
    else if (focusMissing) lines.push('物体在焦点处，请改画平行主轴和过光心的光线')
  } else {
    const parts = []
    if (p.showNature) {
      const size = u === round(2*f) ? '等大' : Math.abs(m)>1 ? '放大' : '缩小'
      parts.push((state === 'real' ? '倒立、' : '正立、')+size+'的'+(state === 'real' ? '实像' : '虚像'))
    }
    if (p.showImage && !inFrame) parts.push('像超出图幅')
    if (parts.length) lines.push(parts.join('    '))
    if (focusMissing) lines.push('焦点光线超出透镜范围')
  }
  return lines
}

function draw(o,g) {
  const p = o.physics, a = lensGeometry(o)
  const {center,base,tip,at,f,u,v,m,state,left,right,scale,imageBase,imageTip,inFrame} = a
  const {line,arrow,thin,dashed,dot,caption} = tools(o,g)
  const [objectColor,parallel,guide,imageColor,central] = palette(o)
  const segments = [], solid = {dash:'solid'}
  const axis = [at(-left),at(right)]
  line(...axis,{...solid,width:thin,alpha:.8})
  segments.push(axis,[base,tip],[at(0,12),at(0,-12)])
  const lensStyle = {...solid,color:guide,width:Math.max(1.6,thin)}
  const half = Math.min(13,scale*1.2), h = scale*12
  const {x,y} = center
  for (const sign of [-1,1]) {
    const r = sign*half
    if (f > 0) g.quadratic(x,y-h,x+2*r,y,x,y+h,lensStyle)
    else {
      g.quadratic(x+r,y-h,x-.45*r,y,x+r,y+h,lensStyle)
      line({x:x-half,y:y+sign*h},{x:x+half,y:y+sign*h},lensStyle)
    }
  }
  line(at(0,12),at(0,-12),{...lensStyle,alpha:.42,width:1})

  // Work in physical coordinates up to the last step. Never use the
  // magnified image as an endpoint outside the diagram's drawing area.
  const shaft = {...solid,width:Math.max(1.5,thin)}
  const avoid = [at(f),at(-f)]
  if (inFrame) avoid.push(imageTip)
  function beam(start,end,color,position) {
    // Stagger markers on nearly parallel rays. Choose the clearest fallback
    // when a very short segment cannot provide a full marker's clearance.
    let best = 0, mark
    for (const t of [position,.34,.72,.22,.84]) {
      const x = start.x+(end.x-start.x)*t, y = start.y+(end.y-start.y)*t
      const gap = Math.min(...avoid.map(q=>Math.hypot(q.x-x,q.y-y)))
      if (gap > best) {
        best = gap
        position = t
        mark = {x,y}
      }
      if (gap >= 20) break
    }
    if (mark) avoid.push(mark)
    opticalRay(g,start,end,color,{shaft,position,size:6})
    segments.push([start,end])
  }
  function extension(start,end,color) {
    if (!p.showExtensions) return
    line(start,end,{...dashed,color,alpha:.9})
    segments.push([start,end])
  }
  function limit(height,slope,dx) {
    const dy = slope*dx
    if (Math.abs(height+dy)>14) dx = (Math.sign(dy)*14-height)/slope
    return at(dx,height+slope*dx)
  }
  const virtual = state === 'virtual'
  if (p.showParallel) {
    const hit = at(0,p.height), slope = -p.height/f
    beam(tip,hit,parallel,.55)
    beam(hit,limit(p.height,slope,right),parallel,.74)
    if (virtual) extension(hit,limit(p.height,slope,Math.max(-left,Math.min(v,f))),parallel)
  }
  if (p.showCenter) {
    const slope = -p.height/u
    beam(tip,center,central,.68)
    beam(center,limit(0,slope,right),central,.34)
    // The concave lens image already lies on the incident ray.
    if (virtual && v < -u) extension(tip,limit(0,slope,Math.max(-left,v)),central)
  }
  const focusMissing = p.showFocus && (m === null || Math.abs(m*p.height)>12)
  if (p.showFocus && !focusMissing) {
    const hit = at(0,m*p.height)
    beam(tip,hit,guide,.37)
    beam(hit,at(right,m*p.height),guide,.55)
    if (virtual) {
      extension(hit,at(Math.max(-left,v),m*p.height),guide)
      if (f < 0) extension(hit,at(-f),guide)
      else extension(tip,at(-f),guide)
    }
  }
  const foci = []
  for (const sign of [-1,1]) {
    if (p.showFoci) foci.push([at(sign*p.focal),'F'])
    if (p.showDouble) foci.push([at(sign*2*p.focal),'2F'])
  }
  dot(center,guide)
  for (const [point] of foci) dot(point)
  const image = p.showImage && inFrame
  if (image) {
    segments.push([imageBase,imageTip])
    const size = Math.abs(m*p.height)*scale
    const width = virtual ? Math.max(1.4,Math.min(o.sw,size/14)) : o.sw
    arrow(imageBase,imageTip,imageColor,null,segments,{dash:virtual ? 'dash' : 'solid',width,head:virtual ? Math.min(14,size*.35) : 14})
  }
  arrow(base,tip,objectColor)
  function label(point,name,color,dy) {
    const offsets = [[0,dy],[0,-dy],[-23,dy],[23,dy],[-23,-dy],[23,-dy],[0,2.4*dy],[0,-2.4*dy]]
    caption(offsets.map(([dx,dy])=>({x:point.x+dx,y:point.y+dy})),name,color,segments)
  }
  for (const [point,name] of foci) {
    // A focus label must line up with its tick even when a ray crosses it.
    caption([19,-19,34,-34].map(d=>({x:point.x,y:point.y+d})),name,o.stroke,segments)
  }
  if (p.showLabels) {
    label(center,'O',o.stroke,20)
    label(tip,'A',objectColor,-20)
    label(base,'B',objectColor,20)
    if (image) {
      label(imageTip,'A′',imageColor,virtual ? -20 : 20)
      label(imageBase,'B′',imageColor,virtual ? 20 : -20)
    }
  }
  const lines = readouts(p,a,focusMissing)
  if (lines.length) g.readings(...lines)
}

export const lensModel = {normalize,fields,edit,controls,sites,drag,draw,hint}
