import { dir, along, diff, dot, angle, norm, round, reading, handle, port, range, check, show,
  flags, reader, ratios, direction, magnet, feedback, palette, tools } from './mechanics.js'

// Coordinates are relative to the reference frame, never to the stretched
// length. Moving a cart must not change the spring's diameter or rest length.
const visible = { showGhost:'原长虚影', showDelta:'形变量 Δx', showLength:'当前长度' }
const elastic = { axisLocked:'沿轴拖动',showForce:'两端弹力',showForceValues:'弹力读数',showEnergy:'弹性势能' }
const presets = [['compress','压缩',.8],['natural','原长',1],['stretch','伸长',1.2]]
const unit = o => o.w/100
const pinned = (o,first) => first ? o.startLink || o.physics.pinA : o.endLink || o.physics.pinB
export const bothEndsFixed = o => o.type === 'phySpring' && !!pinned(o,true) && !!pinned(o,false)
function normalize(o,raw) {
  const n = reader(raw)
  const p = { ax:n('ax',0,-1e12,1e12), ay:n('ay',50/3.8,-1e12,1e12),
    bx:n('bx',100,-1e12,1e12), by:n('by',50/3.8,-1e12,1e12),
    coils:Math.round(n('coils',o.coils ?? 7,3,16)), diameter:n('diameter',100/3.8,3,70),
    rest:n('rest',100,5,500), pinA:raw?.pinA === true, pinB:raw?.pinB === true,
    fromEnd:raw?.fromEnd === true, ...flags(raw,visible) }
  if (typeof raw?.hookeMode !== 'boolean') return p
  return {...p,hookeMode:raw.hookeMode,stiffness:round(n('stiffness',100,1,1000)),...flags(raw,elastic)}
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

// One reference unit represents one centimetre in Hooke mode. Use the
// connected endpoint positions, never the last value of the length slider.
export function springElasticity(o,geometry=springGeometry(o)) {
  const {length,t} = geometry, p = o.physics
  if (!p.hookeMode) return null
  const delta = Math.abs(length-p.rest)<1e-9 ? 0 : length-p.rest
  const x = delta/100, signed = x*p.stiffness
  const vector = s => ({x:s*t.x,y:s*t.y})
  return {delta,force:Math.abs(signed),energy:.5*p.stiffness*x*x,
    onA:length ? vector(signed) : null,onB:length ? vector(-signed) : null}
}

function fields(o) {
  const { length } = springGeometry(o)
  const p = o.physics, cm = p.hookeMode ? ' cm' : ''
  const list = [{ ...range('length','当前长度',1,Math.max(500,Math.ceil(length)),'参数',cm),value:length,
    disabled:bothEndsFixed(o) },
    range('rest','原长',5,500,'参数',cm), range('diameter','直径',3,70),range('coils','圈数',3,16)]
  for (const [link,pin,label] of [['startLink','pinA','起点'],['endLink','pinB','终点']]) {
    list.push(o[link] ? { ...check(link,label+'已连接','参数'),value:true } : check(pin,'固定'+label,'参数'))
  }
  if (!!pinned(o,true) === !!pinned(o,false)) list.push(check('fromEnd','从终点量原长','参数'))
  list.push(...show(visible),check('hookeMode','胡克定律','弹力'))
  if (p.hookeMode) {
    list.push(range('stiffness','劲度系数 k',1,1000,'弹力',' N/m'),
      {type:'actions',group:'弹力',disabled:bothEndsFixed(o),
        active:presets.find(([, ,ratio])=>Math.abs(length-ratio*p.rest)<1e-8)?.[0],options:presets},
      ...Object.entries(elastic).map(([key,title])=>check(key,title,'弹力')))
  }
  return list
}
function controls(o) {
  const { a,b,mid,normal,diameter } = springGeometry(o)
  return [{ ...handle('a',a,'起点'), pinned:!!pinned(o,true) },
    { ...handle('b',b,'终点'), pinned:!!pinned(o,false) },
    handle('diameter',along(mid,normal,diameter/2),'直径')]
}

function edit(o,key,value) {
  const p = o.physics
  const preset = presets.find(([id])=>id===key)
  if (preset) return p.hookeMode ? edit(o,'length',preset[2]*p.rest) : p
  if (key === 'length') {
    if (bothEndsFixed(o)) return p
    const { a,b,t,u,reverse } = springGeometry(o)
    const moveA = p.hookeMode ? reverse : !!pinned(o,false)
    const pt = along(moveA ? b : a,t,(moveA ? -1 : 1)*Math.max(1,value)*u)
    return moveA ? { ...p,ax:pt.x/u,ay:pt.y/u } : { ...p,bx:pt.x/u,by:pt.y/u }
  }
  return normalize(o,{ ...p,[key]:value })
}
function drag(o,id,point,snap) {
  const p = o.physics
  const { a,b,u,normal,mid,t } = springGeometry(o)
  if (id === 'diameter') {
    const result = magnet(2*dot(diff(point,mid),normal)/u,snap,ratios.map(k => p.diameter*k),.7)
    const physics = edit(o,id,result.value)
    return feedback(physics,'直径',physics.diameter,result)
  }
  const first = id === 'a'
  if (pinned(o,first)) return {physics:p,hint:'端点已固定 · 在调节中解除'}
  const fixed = first ? b : a, v = diff(point,fixed)
  const axial = p.hookeMode && p.axisLocked
  const axis = first ? {x:-t.x,y:-t.y} : t
  const targets = p.hookeMode ? [...ratios,.8,1.2] : ratios
  const size = magnet((axial ? dot(v,axis) : norm(v))/u,snap,targets.map(k => k*p.rest))
  const turn = direction(angle(v),snap && !axial)
  const length = Math.max(1,size.value)
  const pt = along(fixed,axial ? axis : dir(turn.value),length*u)
  const physics = { ...p,[id+'x']:pt.x/u,[id+'y']:pt.y/u }
  return {physics,hint:'长度 ' + round(length) + ' · Δx = ' + round(length-p.rest) + (p.hookeMode ? ' cm' : '') + (size.value<1 ? ' · 已到限位' : ''),
    snapped:size.snapped || turn.snapped}
}

function draw(o,g) {
  const p = o.physics
  const geometry = springGeometry(o)
  const { a,b,u,t,normal,rest,reverse,diameter,len,length,mid } = geometry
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
  const cm = p.hookeMode ? ' cm' : ''
  if (p.showLength) text(along(mid,normal,-offset),'L = '+round(length)+cm)
  if (p.showDelta) {
    const actual = reverse ? a : b
    const here = along(actual,normal,offset), there = along(rest,normal,offset)
    const change = p.hookeMode ? Number(reading(springElasticity(o,geometry).delta)) : round(length-p.rest)
    line(rest,there,dashed)
    line(actual,here,dashed)
    if (change) g.arrow(there.x,there.y,here.x,here.y,{color:accent,width:thin,head:10})
    const value = (change > 0 ? '+' : '')+change
    text(along(along(there,diff(here,there),.5),normal,17),'Δx = '+value+cm,{color:accent})
  }
  if (p.hookeMode) drawElasticity(o,g,geometry)
}

function drawElasticity(o,g,geometry) {
  const p = o.physics
  const {a,b,len,normal,diameter,t} = geometry
  const {delta,force,energy,onA} = springElasticity(o,geometry)
  const {line,thin,dashed,text} = tools(o,g)
  const color = palette(o)[3]
  if (p.showForce && force && onA) {
    // Offset both arrows equally so an inward force never hides the coils.
    const gap = diameter/2+(p.showLength ? 46 : 23)
    const size = Math.min(96,18+force*2,delta>0 ? len*.4 : Infinity)
    for (const [point,sign] of [[a,1],[b,-1]]) {
      const start = along(point,normal,-gap)
      const end = along(start,t,sign*Math.sign(delta)*size)
      line(point,start,{...dashed,width:thin,color})
      g.arrow(start.x,start.y,end.x,end.y,{dash:'solid',color,head:12})
      if (len>35) text(along(start,normal,-19),'F',{color})
    }
  }
  const lines = []
  if (p.showForceValues) {
    const state = !delta ? '原长' : delta>0 ? '伸长' : '压缩'
    lines.push(state+'    Δx = '+reading(delta)+' cm    k = '+reading(p.stiffness)+' N/m',
      '弹力大小 F = '+reading(force)+' N')
  }
  if (p.showEnergy) lines.push('弹性势能 Eₚ = '+reading(energy)+' J')
  if (p.showForce && !onA) lines.push('两端重合，无法确定弹力方向')
  if (lines.length) g.readings(...lines)
}

function hint(o,tab) {
  if (tab!=='弹力') return
  if (!o.physics.hookeMode) return '开启后按厘米计长。假设轻弹簧在弹性限度内，弹力与形变量大小成正比。'
  const tip = bothEndsFixed(o) ? '两端受限，请拖动连接的物体或调整原长。' :
    '三个按钮将长度设为原长的 80%、100%、120%。'
  return tip+(o.physics.axisLocked ? '沿轴拖动时暂停吸附新物体。' : '箭头表示弹簧对两端物体的力，箭长仅示意。')
}

function sites(o) {
  const { a,b,mid } = springGeometry(o)
  return [port('w',a),port('e',b),port('center',mid)]
}
export const springModel = { normalize,fields,controls,edit,drag,draw,sites,hint }
