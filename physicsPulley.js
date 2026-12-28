import { rad, dir, along, diff, dot, angle, norm, clamp, round, handle, port, range, check, show,
  flags, reader, ratios, direction, magnet, feedback, palette, tools } from './mechanics.js'

const moving = o => o.type === 'phyMovingPulley'
const min = 5, max = 300
const visible = { showRope:'绳长', showPieces:'两段长度', showTangent:'切点与半径', showRadius:'轮半径' }
function normalize(o,raw) {
  const n = reader(raw)
  const radius = n('radius',32,6,64)
  const fixedLength = raw?.fixedLength === true
  return { radius, left:n('left',moving(o) ? 48 : 46,min,max), right:n('right',moving(o) ? 48 : 46,min,max),
    hanger:n('hanger',moving(o) ? 40 : 54,radius+5,180), fixedLength,
    exit: fixedLength ? 0 : n('exit',0,-75,90), ...flags(raw,visible) }
}
const arcSize = p => (180-p.exit)*rad*p.radius
export const ropeLength = p => p.left + p.right + arcSize(p)
export function pulleyGeometry(o) {
  const p = o.physics, u = o.h/100, r = p.radius*u
  const mobile = moving(o), sign = mobile ? -1 : 1
  const anchor = { x:o.w/2 - (mobile ? 32*u : 0),y:0 }
  const center = { x:anchor.x + (mobile ? r : 0), y:(mobile ? p.left : p.hanger)*u }
  const a = { x:center.x-r, y:center.y }
  const b = along(center,dir(sign*p.exit),r)
  const tangent = dir(sign*(p.exit-90))
  const left = mobile ? anchor : { x:a.x, y:a.y+p.left*u }
  const right = along(b,tangent,p.right*u)
  const hook = { x:center.x,y:center.y+p.hanger*u }
  return { u,r,anchor,center,a,b,left,right,tangent,hook,sign }
}

function limits(p) {
  if (!p.fixedLength) return [min,max]
  const sum = p.left + p.right
  return [Math.max(min,sum-max),Math.min(max,sum-min)]
}
function radiusRange(p) {
  if (!p.fixedLength) return [6,64]
  // Keep both straight runs feasible, accounting for the half-circumference.
  return [Math.max(6,(ropeLength(p)-2*max)/Math.PI),Math.min(64,(ropeLength(p)-2*min)/Math.PI)]
}
function fields(o) {
  const p = o.physics, fixed = p.fixedLength
  const [lo,hi] = limits(p)
  return [check('fixedLength','竖直定长绳','参数'),
    range('radius','轮半径',...radiusRange(p)),
    range('hanger',moving(o) ? '挂钩距离' : '悬挂距离',p.radius+5,180),
    range('left',moving(o) ? '左段（轮心高度差）' : '左段长度',lo,hi),
    range('right','自由段长度',lo,hi),
    { ...range('exit','自由端偏角',-75,90,'参数','°'),disabled:fixed },
    { ...range('total','绳总长',p.left+arcSize(p)+min,p.left+arcSize(p)+max),
      value:ropeLength(p), disabled:fixed },
    ...show(visible)]
}
function controls(o) {
  const { anchor,center,r,left,right,hook,sign,b,tangent,u } = pulleyGeometry(o)
  const list = [handle('anchor',anchor,'移动悬挂点','move'),
    handle('radius',{x:center.x,y:center.y-sign*r},'轮半径'),
    handle('hanger',moving(o) ? hook : center,'悬挂距离'),
    handle('left',moving(o) ? center : left,moving(o) ? '移动轮心' : '左绳端'),
    handle('right',right,'自由端')]
  if (!o.physics.fixedLength)
    list.push(handle('exit',along(b,tangent,o.physics.right*u*.5),'自由端方向','angle'))
  return list
}
function edit(o,key,value) {
  const p = o.physics
  if (key === 'fixedLength') return normalize(o,{ ...p,fixedLength:value,exit:value ? 0 : p.exit })
  if (p.fixedLength && (key === 'exit' || key === 'total')) return p
  if (key === 'total') return normalize(o,{ ...p,right:value-p.left-arcSize(p) })
  if (key === 'left' || key === 'right') {
    const n = clamp(value,...limits(p))
    const other = key === 'left' ? 'right' : 'left'
    return { ...p,[key]:n,[other]:p.fixedLength ? p[other]+(p[key]-n) : p[other] }
  }
  if (key === 'radius' && p.fixedLength) {
    const radius = clamp(value,...radiusRange(p))
    const runs = ropeLength(p)-Math.PI*radius
    const left = clamp(p.left, Math.max(min,runs-max), Math.min(max,runs-min))
    return normalize(o,{ ...p,radius,left,right:runs-left })
  }
  return normalize(o,{ ...p,[key]:value })
}
function drag(o,id,q,snap) {
  const p = o.physics
  const { anchor,center,u,r,sign,b,tangent,right } = pulleyGeometry(o)
  const v = diff(q,center)
  let n, label, result
  if (id === 'radius') {
    n = -sign*v.y/u
    label = '轮半径'
  } else if (id === 'hanger') {
    n = moving(o) ? v.y/u : (q.y-anchor.y)/u
    label = '悬挂距离'
  } else if (id === 'left') {
    n = moving(o) ? (q.y-anchor.y)/u : v.y/u
    label = '左段'
  } else if (id === 'right') {
    // With the left end fixed and both runs vertical the mobile center
    // travels half the distance of the free end, in the same direction.
    n = moving(o) && p.fixedLength ? p.right - (q.y-right.y)/(2*u) : dot(diff(q,b),tangent)/u
    label = '自由段'
  } else {
    if (p.fixedLength || norm(v)<u) return { physics:p, hint:'请先解除绳长约束' }
    // The handle lies halfway along the tangent, not on the radius.
    n = sign*angle(v) + Math.atan2(p.right*u/2,r)/rad
    if (n > 180) n -= 360
    result = direction(n,snap)
    label = '偏角'
  }
  if (!result) {
    const reference = id === 'right' ? p.left : id === 'left' ? p.right : p[id]
    const targets = ratios.map(k => k*reference)
    if (p.fixedLength && ['left','right'].includes(id)) targets.unshift((p.left+p.right)/2)
    result = magnet(n,snap,targets,1)
  }
  const physics = edit(o,id,result.value)
  return feedback(physics,label,physics[id],result,id === 'exit' ? '°' : '')
}

function draw(o,g) {
  const p = o.physics, { center,anchor,r,u,a,b,left,right,hook,sign,tangent } = pulleyGeometry(o)
  const { line,dot,text,thin,dashed } = tools(o,g)
  const [color,accent] = palette(o)
  const rope = { color,dash:'solid' }
  const { x,y } = center
  const span = moving(o) ? 12*u : 24*u
  g.line(anchor.x-span,anchor.y,anchor.x+span,anchor.y)
  if (moving(o)) {
    line(center,hook)
    g.arc(hook.x+8*u,hook.y,8*u,Math.PI,0,{ccw:true})
    dot(anchor)
  } else line(anchor,center)
  g.circle(x,y,r,{fill:'transparent'})
  g.circle(x,y,Math.min(r*.25,5*u),{fill:o.stroke})
  line(left,a,rope)
  g.arc(x,y,r,Math.PI,-sign*p.exit*rad,{...rope,ccw:moving(o)})
  line(b,right,rope)
  dot(right,color)
  if (!moving(o)) dot(left,color)
  if (p.showTangent) {
    line(center,a,{...dashed,color:accent})
    line(center,b,{...dashed,color:accent})
    dot(a,accent)
    dot(b,accent)
  }
  if (p.showRadius) {
    const at = along(center,dir(sign*45),r)
    line(center,at,{width:thin,color:accent})
    text(along(at,dir(sign*45),19),'R = '+round(p.radius),{color:accent,size:16})
  }
  if (p.showRope) text({ x,y:Math.max(left.y,right.y,moving(o) ? hook.y+8*u : y+r)+21 },
    'L = '+round(ropeLength(p)),{color})
  if (p.showPieces) {
    text({x:a.x-30,y:(a.y+left.y)/2},String(round(p.left)),{color})
    text(along(along(b,tangent,p.right*u*.5),dir(sign*p.exit),30),String(round(p.right)),{color})
  }
}
function sites(o) {
  const { anchor,center,left,right,hook,u } = pulleyGeometry(o)
  return moving(o) ? [port('nw',left),port('ne',right),port('s',{x:hook.x+8*u,y:hook.y+8*u}),port('center',center)]
    : [port('n',anchor),port('sw',left),port('se',right),port('s',center),port('center',center)]
}
export const pulleyModel = { normalize, fields, controls, edit, drag, draw, sites }
