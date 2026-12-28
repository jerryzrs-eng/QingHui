import { dir, along, diff, dot, angle, norm, round, handle, port, range, check, show,
  flags, reader, ratios, direction, magnet, feedback, palette, tools } from './mechanics.js'

// Coordinates are relative to the reference frame, never to the stretched
// length. Moving a cart must not change the spring's diameter or rest length.
const visible = { showGhost:'原长虚影', showDelta:'形变量 Δx', showLength:'当前长度' }
const unit = o => o.w/100
const pinned = (o,first) => first ? o.startLink || o.physics.pinA : o.endLink || o.physics.pinB
export const bothEndsFixed = o => o.type === 'phySpring' && !!pinned(o,true) && !!pinned(o,false)
function normalize(o,raw) {
  const n = reader(raw)
  return { ax:n('ax',0,-1e12,1e12), ay:n('ay',50/3.8,-1e12,1e12),
    bx:n('bx',100,-1e12,1e12), by:n('by',50/3.8,-1e12,1e12),
    coils:Math.round(n('coils',o.coils ?? 7,3,16)), diameter:n('diameter',100/3.8,3,70),
    rest:n('rest',100,5,500), pinA:raw?.pinA === true, pinB:raw?.pinB === true,
    fromEnd:raw?.fromEnd === true, ...flags(raw,visible) }
}
export function springGeometry(o) {
  const p = o.physics, u = unit(o)
  const a = { x:p.ax*u, y:p.ay*u }, b = { x:p.bx*u, y:p.by*u }
  const v = diff(b,a), len = norm(v)
  const t = len > 1e-9 ? {x:v.x/len,y:v.y/len} : { x:1,y:0 }
  const normal = {x:t.y,y:-t.x}
  const reverse = pinned(o,true) && !pinned(o,false) ? false :
    pinned(o,false) && !pinned(o,true) ? true : p.fromEnd
  const rest = reverse ? along(b,t,-p.rest*u) : along(a,t,p.rest*u)
  const mid = along(a,t,len/2)
  return { u,a,b,t,normal,mid,rest,reverse,len,length:len/u,diameter:p.diameter*u }
}

function fields(o) {
  const { length } = springGeometry(o)
  const list = [{ ...range('length','当前长度',1,Math.max(500,Math.ceil(length))),value:length,
    disabled:bothEndsFixed(o) },
    range('rest','原长',5,500), range('diameter','直径',3,70),range('coils','圈数',3,16)]
  for (const [link,pin,label] of [['startLink','pinA','起点'],['endLink','pinB','终点']]) {
    list.push(o[link] ? { ...check(link,label+'已连接','参数'),value:true } : check(pin,'固定'+label,'参数'))
  }
  if (!!pinned(o,true) === !!pinned(o,false)) list.push(check('fromEnd','从终点量原长','参数'))
  return [...list,...show(visible)]
}
function controls(o) {
  const { a,b,mid,normal,diameter } = springGeometry(o)
  return [{ ...handle('a',a,'起点'), pinned:!!pinned(o,true) },
    { ...handle('b',b,'终点'), pinned:!!pinned(o,false) },
    handle('diameter',along(mid,normal,diameter/2),'直径')]
}

function edit(o,key,value) {
  const p = o.physics
  if (key === 'length') {
    if (bothEndsFixed(o)) return p
    const { a,b,t,u } = springGeometry(o)
    const moveA = !!pinned(o,false)
    const pt = along(moveA ? b : a,t,(moveA ? -1 : 1)*Math.max(1,value)*u)
    return moveA ? { ...p,ax:pt.x/u,ay:pt.y/u } : { ...p,bx:pt.x/u,by:pt.y/u }
  }
  return normalize(o,{ ...p,[key]:value })
}
function drag(o,id,point,snap) {
  const p = o.physics
  const { a,b,u,normal,mid } = springGeometry(o)
  if (id === 'diameter') {
    const result = magnet(2*dot(diff(point,mid),normal)/u,snap,ratios.map(k => p.diameter*k),.7)
    const physics = edit(o,id,result.value)
    return feedback(physics,'直径',physics.diameter,result)
  }
  const first = id === 'a'
  if (pinned(o,first)) return {physics:p,hint:'端点已固定 · 在调节中解除'}
  const fixed = first ? b : a, v = diff(point,fixed)
  const size = magnet(norm(v)/u,snap,ratios.map(k => k*p.rest))
  const turn = direction(angle(v),snap)
  const length = Math.max(1,size.value)
  const pt = along(fixed,dir(turn.value),length*u)
  const physics = { ...p,[id+'x']:pt.x/u,[id+'y']:pt.y/u }
  return {physics,hint:'长度 ' + round(length) + ' · Δx = ' + round(length-p.rest) + (size.value<1 ? ' · 已到限位' : ''),
    snapped:size.snapped || turn.snapped}
}

function draw(o,g) {
  const p = o.physics
  const { a,b,u,t,normal,rest,reverse,diameter,len,length,mid } = springGeometry(o)
  const { line,text,dot,dashed,thin } = tools(o,g)
  const [accent,ghost] = palette(o)
  const offset = diameter/2 + 16
  function winding(start,end,distance,style) {
    if (distance < 1e-8) return
    const step = distance*.76/p.coils
    let last = start
    const to = pt => { line(last,pt,style); last = pt }
    to(along(start,t,distance*.12))
    for (let i = 0; i < p.coils; i++) {
      for (const k of [.25,.75]) to(along(along(start,t,distance*.12 + (i+k)*step),normal,
        (k < .5 ? 1 : -1)*diameter/2))
    }
    to(along(start,t,distance*.88))
    to(end)
  }
  if (p.showGhost) {
    winding(reverse ? rest : a,reverse ? b : rest,p.rest*u,{...dashed,color:ghost,alpha:.45})
    line(along(rest,normal,-diameter*.61),along(rest,normal,diameter*.61),{...dashed,color:ghost})
  }
  winding(a,b,len,{})
  for (const [point,first] of [[a,true],[b,false]]) {
    if (pinned(o,first)) {
      line(along(point,normal,-diameter*.35),along(point,normal,diameter*.35),{width:thin})
      dot(point,accent)
    } else dot(point)
  }
  if (p.showLength) text(along(mid,normal,-offset),'L = '+round(length))
  if (p.showDelta) {
    const actual = reverse ? a : b
    const here = along(actual,normal,offset), there = along(rest,normal,offset)
    const change = round(length-p.rest)
    line(rest,there,dashed)
    line(actual,here,dashed)
    if (change) g.arrow(there.x,there.y,here.x,here.y,{color:accent,width:thin,head:10})
    const value = (change > 0 ? '+' : '')+change
    text(along(along(there,diff(here,there),.5),normal,17),'Δx = '+value,{color:accent})
  }
}

function sites(o) {
  const { a,b,mid } = springGeometry(o)
  return [port('w',a),port('e',b),port('center',mid)]
}
export const springModel = { normalize,fields,controls,edit,drag,draw,sites }
