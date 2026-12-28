import { rad, dir, along, diff, dot, angle, norm, round, handle, port, range, check, show,
  flags, reader, ratios, divisions, direction, magnet, feedback, palette, tools } from './mechanics.js'

const visible = { showAngle:'倾角', showGravity:'重力', showSupport:'支持力', showFriction:'摩擦力',
  showParallel:'沿面分量', showNormal:'法向分量', showGuides:'分解虚线', showLabels:'力的符号' }
const linked = o => o.type === 'phyRampBlock'
const defaultSlope = o => linked(o) ? 30 : Math.atan(1/1.8) / rad
const scale = o => o.h / (100 * Math.sin(defaultSlope(o) * rad))

function normalize(o, raw) {
  const n = reader(raw)
  const length = n('length',100,25,220)
  const p = { length, tilt:n('tilt',defaultSlope(o),0,90), showAngle: !!raw?.showAngle }
  if (!linked(o)) return p
  const size = n('size',21,6,Math.min(54,length*.8))
  const edge = 50*size/length
  return { ...p, size, position:n('position',54,edge,100-edge),
    gravityLocked: raw?.gravityLocked !== false, gravityOffset:n('gravityOffset',0,-180,180),
    gravity:n('gravity',31,5,100), support:n('support',27,5,100), friction:n('friction',23,5,100),
    downhill: raw?.downhill === true, ...flags(raw,visible,{ showGuides:true, showLabels:true }) }
}

export function rampGeometry(o) {
  const p = o.physics, u = scale(o)
  const t = dir(p.tilt), normal = dir(p.tilt + 90), foot = { x:0, y:o.h }
  const top = along(foot,t,p.length*u), base = { x:top.x, y:foot.y }
  const geom = { u,t,normal,foot,top,base }
  if (!linked(o)) return geom
  const half = p.size*u/2, height = half*1.24
  const contact = along(foot,t,p.length*u*p.position/100)
  const center = along(contact,normal,height/2)
  const block = [-1,1,1,-1].map((k,i) => along(along(contact,t,k*half),normal,i < 2 ? 0 : height))
  const down = dir((o.angle || 0) - 90 + (p.gravityLocked ? 0 : p.gravityOffset))
  const gravity = along(center,down,u*p.gravity)
  const parallel = along(center,t,u*p.gravity*dot(t,down))
  const perpendicular = along(center,normal,u*p.gravity*dot(normal,down))
  return { ...geom, half, height, contact, center, block, gravity, parallel, perpendicular,
    support:along(center,normal,p.support*u), friction:along(center,t,(p.downhill ? -1 : 1)*p.friction*u) }
}

function controls(o) {
  const { foot, top, t, u, center, block } = rampGeometry(o)
  const p = o.physics
  const list = [handle('tilt',top,'倾角','angle'),
    handle('length',along(foot,t,p.length*u*.5),'斜面长')]
  if (center) list.push(handle('position',center,'滑块位置'),handle('size',block[2],'滑块宽'))
  return list
}
function fields(o) {
  const p = o.physics
  const list = [range('tilt','倾角',0,90,'参数','°'), range('length','斜面长', Math.max(25,(p.size||0)/.8),220)]
  if (!linked(o)) return [...list,check('showAngle','倾角')]
  const edge = 50*p.size/p.length
  list.push(range('position','滑块位置',edge,100-edge,'参数','%'), range('size','滑块宽',6,Math.min(54,p.length*.8)),
    ...show(visible), check('gravityLocked','重力竖直向下','受力'),
    check('downhill','摩擦力沿坡向下','受力'))
  if (!p.gravityLocked) list.push(range('gravityOffset','重力偏角',-180,180,'受力','°'))
  list.push(range('gravity','重力箭长',5,100,'受力'),range('support','支持力箭长',5,100,'受力'),
    range('friction','摩擦力箭长',5,100,'受力'))
  return list
}
function edit(o,key,value) {
  const p = o.physics
  if (key === 'gravityOffset' && p.gravityLocked) return p
  if (key === 'length' && p.size) value = Math.max(p.size/.8,value)
  return normalize(o,{ ...p, [key]:value })
}
function drag(o,id,point,snap) {
  const { foot, t, u, contact, normal } = rampGeometry(o), p = o.physics
  const v = diff(point,foot)
  let result, label, unit = ''
  if (id === 'tilt') {
    if (norm(v) < u) return { physics:p }
    result = direction(angle(v),snap)
    label = '倾角'
    unit = '°'
  } else if (id === 'length') {
    result = magnet(2*dot(v,t)/u,snap,ratios.map(k => p.length*k))
    label = '斜面长'
  } else if (id === 'position') {
    result = magnet(100*dot(v,t)/(p.length*u),snap,divisions)
    label = '滑块位置'
    unit = '%'
  } else {
    const corner = along({x:t.x*.5,y:t.y*.5},normal,.62)
    result = magnet(dot(diff(point,contact),corner)/dot(corner,corner)/u,snap,ratios.map(k => p.size*k),.6)
    label = '滑块宽'
  }
  const physics = edit(o,id,result.value)
  return feedback(physics,label,physics[id],result,unit)
}
function draw(o,g) {
  const p = o.physics, a = rampGeometry(o)
  const { foot, top, base, center, t, u, block } = a
  const { thin, line, text, arrow, dashed, dot:mark } = tools(o,g)
  const colors = palette(o)
  g.polygon([foot,top,base],{ fill:o.fill === 'none' ? 'transparent' : o.fill })
  const r = p.length*u*.17
  if (p.tilt > 0) g.arc(foot.x,foot.y,r,-p.tilt*rad,0,{ width:thin })
  if (p.showAngle) {
    const at = along(foot,dir(p.tilt/2),r + 24)
    text(p.tilt < 28 || r < 21 ? { x:at.x, y:foot.y+16 } : at,round(p.tilt)+'°')
  }
  const d = Math.min(14,(base.x-foot.x)*.13,(base.y-top.y)*.13)
  if (d > 1) {
    const q = { x:base.x-d,y:base.y-d }
    line(q,{x:q.x,y:base.y},{width:thin})
    line(q,{x:base.x,y:q.y},{width:thin})
  }
  if (!center) return
  g.polygon(block,{ fill:'transparent', dash:'solid' })
  if (p.showGuides && p.showParallel && p.showNormal &&
      norm(diff(a.parallel,center)) > .01 && norm(diff(a.perpendicular,center)) > .01) {
    line(a.parallel,a.gravity,dashed)
    line(a.perpendicular,a.gravity,dashed)
  }
  const segments = [[foot,top],[top,base],[base,foot],...block.map((q,i) => [q,block[(i+1)%4]])]
  for (const [key,tip] of [['showGravity',a.gravity],['showSupport',a.support],['showFriction',a.friction],
    ['showParallel',a.parallel],['showNormal',a.perpendicular]]) if (p[key]) segments.push([center,tip])
  function force(tip,color,label,component) {
    // A projection can lie on top of friction or support. Keep the force
    // visible under a thinner, dashed projection, without moving its origin.
    const v = diff(tip,center)
    const overlap = component && segments.some(([q,r]) => q === center && r !== tip &&
      dot(v,diff(r,q)) > norm(v)*norm(diff(r,q))*.999)
    arrow(center,tip,colors[color],p.showLabels && label,segments,
      overlap ? { dash:'dash',width:thin,head:10 } : {})
  }
  if (p.showGravity) force(a.gravity,0,'G')
  if (p.showSupport) force(a.support,1,'F_N')
  if (p.showFriction) force(a.friction,3,'F_f')
  if (p.showParallel) force(a.parallel,2,'G₁',true)
  if (p.showNormal) force(a.perpendicular,4,'G₂',true)
  if (p.showGravity || p.showSupport || p.showFriction || p.showParallel || p.showNormal) mark(center)
}
function sites(o) {
  const { foot,top,base,t,center,half,normal,height } = rampGeometry(o)
  if (center) return [port('center',center),port('w',along(center,t,-half)),port('e',along(center,t,half)),
    port('n',along(center,normal,height/2)),port('s',along(center,normal,-height)),port('sw',foot),port('ne',top)]
  return [port('w',foot),port('e',base),port('n',top),port('nw',along(foot,diff(top,foot),.5))]
}
export const rampModel = { normalize,controls,fields,edit,drag,draw,sites }
