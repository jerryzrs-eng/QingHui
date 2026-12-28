import { dir, along, diff, dot, angle, norm, round, wrap, handle, port, range, check, show,
  flags, reader, ratios, divisions, direction, magnet, feedback, palette, tools } from './mechanics.js'

const visible = { showF1:'动力 F₁', showF2:'阻力 F₂', showLines:'作用线', showExtension:'延长线',
  showArms:'力臂', showSquare:'直角记号', showLabels:'力臂标注', showValues:'力臂数值' }
const forces = [1,2]
function normalize(o,raw) {
  const n = reader(raw)
  const p = { length:n('length',100,30,220), tilt:n('tilt',0,-90,90), pivot:n('pivot',o.pivot ?? 42,0,100),
    x:n('x',0), y:n('y',0), ...flags(raw,visible,{ showExtension:true, showSquare:true, showLabels:true }) }
  for (const i of forces) {
    p['at'+i] = n('at'+i, i===1 ? 14 : 86,0,100)
    p['dir'+i] = n('dir'+i, i===1 ? -68 : -90,-180,180)
    p['size'+i] = n('size'+i, i===1 ? 32 : 24,5,120)
  }
  return p
}
export function leverGeometry(o) {
  const p = o.physics, u = o.w/100, axis = dir(p.tilt)
  const start = { x:p.x*u, y:p.y*u }, at = percent => along(start,axis,p.length*u*percent/100)
  const pivot = at(p.pivot)
  const arrows = forces.map(i => {
    const origin = at(p['at'+i]), vector = dir(p['dir'+i])
    const length = p['size'+i]*u, tip = along(origin,vector,length)
    const distance = dot(diff(pivot,origin),vector)
    const foot = along(origin,vector,distance)
    const arm = norm(diff(pivot,foot))
    return { i,origin,vector,tip,length,distance,foot,arm:arm < 1e-7 ? 0 : arm }
  })
  return { u,axis,start,end:at(100),pivot,arrows }
}

function fields(o) {
  const list = [range('length','杆长',30,220),range('tilt','倾角',-90,90,'参数','°'),
    range('pivot','支点位置',0,100,'参数','%')]
  for (const i of forces) {
    const name = i === 1 ? '动力' : '阻力'
    list.push(check('showF'+i,'显示'+name,name),range('at'+i,'作用点',0,100,name,'%'),
      range('dir'+i,'方向',-180,180,name,'°'),range('size'+i,'箭长',5,120,name))
  }
  return [...list,...show(visible)]
}
function controls(o) {
  const { pivot,start,end,arrows } = leverGeometry(o)
  const list = [handle('pivot',pivot,'支点位置'),handle('tilt',end,'倾角','angle'),handle('length',start,'杆长')]
  for (const a of arrows) if (o.physics['showF'+a.i]) {
    list.push(handle('at'+a.i,a.origin,'作用点'),handle('dir'+a.i,a.tip,'力的方向与箭长','angle'))
  }
  return list
}

function edit(o,key,value) {
  const p = normalize(o,{ ...o.physics,[key]:value })
  if (key === 'tilt' || key === 'length') {
    // Rotate or resize about the current fulcrum. Sliding the fulcrum itself
    // leaves the beam, the two forces and their points of application still.
    const { pivot,u } = leverGeometry(o)
    const start = along(pivot,dir(p.tilt),-u*p.length*p.pivot/100)
    p.x = start.x/u
    p.y = start.y/u
  }
  return p
}
function drag(o,id,point,snap) {
  const { u,axis,pivot,start,arrows } = leverGeometry(o)
  const p = o.physics
  let result, label, unit = ''
  if (id === 'pivot' || id.startsWith('at')) {
    const targets = id === 'pivot' ? [...divisions,p.at1,p.at2] : [...divisions,p.pivot]
    result = magnet(dot(diff(point,start),axis)*100/(p.length*u),snap,targets)
    label = id === 'pivot' ? '支点' : '作用点'
    unit = '%'
  } else if (id === 'length') {
    const k = p.pivot/100
    if (k < 1e-6) {
      result = magnet(p.length - dot(diff(point,start),axis)/u,snap,ratios.map(r => r*p.length))
    } else result = magnet(dot(diff(pivot,point),axis)/(k*u),snap,ratios.map(r => r*p.length))
    label = '杆长'
  } else if (id === 'tilt') {
    const v = diff(point,p.pivot === 100 ? start : pivot)
    if (norm(v) < u) return { physics:p }
    result = direction(angle(v),snap)
    label = '倾角'
    unit = '°'
  } else {
    const i = Number(id.at(-1)), v = diff(point,arrows[i-1].origin)
    const other = 3-i, b = p['dir'+other]
    const a = direction(angle(v),snap,[p.tilt,wrap(p.tilt+180),wrap(p.tilt+90),wrap(p.tilt-90),b,wrap(b+180)])
    const size = magnet(norm(v)/u,snap,ratios.map(k => k*p['size'+other]),1)
    const physics = normalize(o,{ ...p,[id]:norm(v) < u ? p[id] : a.value,['size'+i]:size.value })
    const response = feedback(physics,'箭长',physics['size'+i],size)
    response.hint = round(physics[id]) + '° · ' + response.hint
    response.snapped ||= a.snapped
    return response
  }
  const physics = edit(o,id,result.value)
  return feedback(physics,label,physics[id],result,unit)
}

function draw(o,g) {
  const p = o.physics, { u,start,end,pivot,arrows } = leverGeometry(o)
  const { line,dot,caption,arrow,thin,dashed } = tools(o,g), colors = palette(o)
  const side = 10*u
  const base = along(pivot,dir(-90),21.5*u)
  const l = {x:base.x-side,y:base.y}, r = {x:base.x+side,y:base.y}
  const segments = [[pivot,l],[pivot,r],[l,r],[start,end]]
  g.polygon([pivot,l,r],{fill:'transparent'})
  g.line(base.x-side*1.4,base.y+3*u,base.x+side*1.4,base.y+3*u)
  line(start,end)
  dot(pivot)
  for (const a of arrows) {
    const { i,origin,vector,tip,length,distance,foot,arm } = a
    if (!p['showF'+i]) continue
    const color = colors[i-1], normal = {x:vector.y, y:-vector.x}
    const style = { ...dashed,color }
    // A perpendicular can meet either extension of the finite force arrow.
    const extend = p.showExtension && p.showArms
    const before = Math.min(p.showLines ? -14*u : 0,extend ? distance : 0)
    const after = Math.max(p.showLines ? length+14*u : length,extend ? distance : length)
    if (before < -1e-6) line(origin,along(origin,vector,before),style)
    if (after > length+1e-6) line(tip,along(origin,vector,after),style)
    segments.push([along(origin,vector,before),along(origin,vector,after)])
    if (p.showArms) segments.push([foot,pivot])
    arrow(origin,tip,color,i===1 ? 'F₁' : 'F₂',segments)
    dot(origin,color)
    if (!p.showArms) continue
    if (arm) {
      line(foot,pivot,{ color,width:thin,dash:'solid' })
      if (p.showSquare) {
        const side = Math.min(arm*.38,length*.3,11)
        const v = along(foot,diff(pivot,foot),side/arm)
        const d = distance > length/2 ? -side : side
        const corner = along(v,vector,d)
        line(v,corner,{color,width:thin})
        line(corner,along(foot,vector,d),{color,width:thin})
      }
    }
    if (p.showLabels || p.showValues) {
      const name = p.showLabels ? (i===1 ? 'L₁' : 'L₂') : ''
      const value = !arm || p.showValues ? (name ? ' = ' : '') + round(arm/u) : ''
      const options = []
      for (const d of [18,30,45,60]) {
        if (arm) for (const t of [.5,.32,.68]) {
          const at = along(foot,diff(pivot,foot),t)
          options.push(along(at,vector,-d),along(at,vector,d))
        }
        else options.push(along(pivot,normal,i===1 ? d : -d),along(pivot,normal,i===1 ? -d : d))
      }
      const mid = along(pivot,diff(foot,pivot),.5)
      for (const d of [22,40,60,85]) {
        options.push({ x:mid.x,y:mid.y-d },{ x:mid.x,y:mid.y+d })
      }
      caption(options,name+value,color,segments)
    }
  }
}
function sites(o) {
  const { pivot,start,end,arrows } = leverGeometry(o)
  return [port('w',start),port('e',end),port('center',pivot),port('nw',arrows[0].origin),port('ne',arrows[1].origin)]
}
export const leverModel = {normalize,fields,controls,edit,drag,draw,sites}
