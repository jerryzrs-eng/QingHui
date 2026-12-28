import { btn, icon, esc } from './ui.js'
import { axisOf, isVector, analysisFor, throughPoint } from './construction.js'
import { clamp, hit, make } from './model.js'
import { setEnds } from './connections.js'

const glyphs = {
  angle:'M3 20H26M3 20L22 3M13 20A10 10 0 0 0 10.5 13.4',
  projection:'M2 20H27M3 19L20 4L15 4M20 4V9M16 19V15H20M20 11V13M20 15V17M3 20H20L16 18',
  resolve:'M3 20L24 5L18 5M24 5L22 10M3 20V5L6 10M3 20H24L19 17M9 5H12M15 5H17M24 13V16',
  sum:'M3 20L10 6L6 9M10 6V11M3 20H20L16 17M3 20L27 6L21 6M27 6L25 11M13 6H16M18 6H19M22 17L23 15',
  parallel:'M2 15L21 3M7 21L26 9M10 7L14 7L13 11M15 13L19 13L18 17',
  perpendicular:'M2 19H26M12 3V22M12 13H18V19',
}
const names = {angle:'夹角', projection:'投影', resolve:'分解', sum:'合成', parallel:'平行线', perpendicular:'垂线'}
const plotKeys = ['angle','projection','resolve','sum']
const symbol = key => '<svg width="30" height="24" viewBox="0 0 29 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+glyphs[key]+'"/></svg>'
const isRamp = o => o.type==='phyRamp' || o.type==='phyRampBlock'
export const isThrough = key => key==='parallel' || key==='perpendicular'
export function analysisChange(o,key,ref) {
  const old = o.analysis
  const same = old && (ref===undefined || old.ref===(ref?.id || null))
  const data = ref===undefined ? {...old} : analysisFor(o,ref,old || {})
  if (!data) return o
  if (key!=='reference') {
    data[key] = !same || !old[key]
    if (data[key] && ['sum','resolve','projection'].includes(key))
      for (const other of ['sum','resolve','projection']) if (key!==other) data[other] = false
  }
  if (!data.directed) data.sum = false
  const next = {...o}
  if (plotKeys.some(k=>data[k])) next.analysis = data
  else delete next.analysis
  if (key==='resolve' || key==='projection' || key==='sum') delete next.components
  return next
}

const symbols = ['a','b','v','v_0','Δv','p','E','AB']
const nameHtml = value => value.replace(/^(.+?)_(.+)$/, '$1<sub>$2</sub>')
function nameControls(vector) {
  const over = vector?.over ?? true
  return '<div class="vector-marks">'+symbols.map(n=>'<button data-label="'+n+
    '" aria-pressed="'+(vector?.name===n)+'"><span>'+nameHtml(n)+'</span></button>').join('')+
    '</div><div class="vector-name"><button data-diagram="over" aria-pressed="'+over+
    '" title="矢量顶标" aria-label="矢量顶标"><span>v</span></button>'+
    '<input aria-label="矢量名称" placeholder="标注" maxlength="12" value="'+esc(vector?.name || '')+'">'+
    '<button data-diagram="clearName" aria-label="隐藏标注" title="隐藏标注">'+icon('EyeOff')+'</button></div><hr>'
}

// Buttons operate on a single primary line. When two items are selected,
// prefer a directed vector as the source and use the other item as its axis.
export function diagramTargets(list,selection) {
  if (!list.length || list.length>2 || list.some(o=>o.groups.length || !axisOf(o))) return []
  const score = o => (isVector(o)?4:isRamp(o)?0:2)+(o.id===selection[0]?1:0)
  return list.slice().sort((a,b)=>score(b)-score(a))
}

export function diagramPanel(source, second, {apply,pick,close}) {
  const root = document.createElement('div')
  root.className = 'diagram-panel'
  root.setAttribute('aria-label','矢量与几何')
  let o = source
  function refresh() {
    const data = o.analysis
    const vector = isVector(o)
    const mark = vector && o.force==null && !second
    const option = key => '<button data-diagram="'+key+'" aria-pressed="'+
      !!(data?.[key] && (!second || data.ref===second.id))+'">'+symbol(key)+names[key]+'</button>'
    const command = (key,label,glyph,on) =>
      '<button data-diagram="'+key+'"'+(on===undefined?'':' aria-pressed="'+on+'"')+'>'+icon(glyph,17)+label+'</button>'
    const options = isRamp(o) ? [] : ['angle','projection',
      ...(vector ? ['resolve', ...(!second || isVector(second)?['sum']:[])] : [])]
    root.innerHTML =
      '<div class="diagram-title">'+icon('DraftingCompass',18)+'<strong>'+(vector?'矢量与几何':'几何作图')+'</strong>'+
      '<button data-diagram="close" aria-label="关闭">'+icon('X')+'</button></div>'+
      (mark?nameControls(o.vector):'')+
      (options.length ? '<div class="diagram-grid">'+options.map(option).join('')+'</div>':'')+
      (!second?'<div class="diagram-grid through">'+option('parallel')+option('perpendicular')+'</div>':'')+
      (data?'<hr><div class="diagram-row">'+command('guides','辅助线','SquareDashed',data.guides)+
        command('labels','符号','PenLine',data.labels)+'</div>'+
        '<div class="diagram-row">'+command('reference','换参照','RefreshCw')+command('remove','清除作图','Eraser')+'</div>':'')+
      (o.construction?'<hr><div class="diagram-row">'+command('free','解除'+names[o.construction.kind]+'约束','Unlink2')+'</div>':'')
    const field = root.querySelector('input')
    if (field) {
      field.onchange = ()=>rename(field.value)
      field.onkeydown = e=>{
        if (e.isComposing || !['Enter','Escape'].includes(e.key)) return
        e.stopPropagation()
        e.preventDefault()
        if (e.key==='Escape') field.value = o.vector?.name || ''
        field.blur()
      }
    }
  }
  function edit(next,rerender=true) {
    o = apply(next)
    if (rerender) refresh()
  }
  function rename(name) {
    // Pasting a range from a spreadsheet can insert tabs into the label.
    name = name.replace(/[\u0000-\u001f]/gu,'').trim()
    root.querySelector('input').value=name
    if (name===(o.vector?.name || '')) return
    const next = {...o}
    if (name) next.vector = {name,over:root.querySelector('[data-diagram=over]').getAttribute('aria-pressed')==='true'}
    else delete next.vector
    edit(next,false)
    for (const item of root.querySelectorAll('[data-label]')) item.setAttribute('aria-pressed',item.dataset.label===name)
  }
  root.onclick = e=>{
    const el = e.target.closest('button')
    if (!el) return
    const {diagram:key,label} = el.dataset
    if (label) return rename(label===o.vector?.name?'':label)
    if (key==='close') return close()
    if (key==='clearName') return rename('')
    if (key==='over') {
      const over = el.getAttribute('aria-pressed')!=='true'
      el.setAttribute('aria-pressed',over)
      if (o.vector) edit({...o,vector:{...o.vector,over}},false)
      return
    }
    if (key==='remove' || key==='free') {
      const next = {...o}
      if (key==='remove' || (o.construction && o.analysis?.ref===o.construction.ref)) delete next.analysis
      if (key==='free') delete next.construction
      return edit(next)
    }
    if (key==='labels' || key==='guides') return edit({...o,analysis:{...o.analysis,[key]:!o.analysis[key]}})
    if (isThrough(key) || key==='reference') return pick(o,key)
    if (second) return edit(analysisChange(o,key,second))
    if (!o.analysis || key==='sum' && !o.analysis.directed) return pick(o,key)
    edit(analysisChange(o,key))
  }
  refresh()
  return root
}

export function pickBar() {
  const el = document.createElement('div')
  el.id = 'geometryPick'
  el.role = 'toolbar'
  el.hidden = true
  document.querySelector('main').append(el)
  return el
}
export function startPick(bar,source,key) {
  const through = isThrough(key), vectorOnly = key==='sum'||(key==='reference' && !!source.analysis?.sum)
  const text = through ? '点选所过的点' : vectorOnly ? '点另一支箭头' : '点直线、斜面或箭头'
  bar.innerHTML = '<b>'+(through || key!=='reference'?symbol(key):icon('Focus'))+
    (names[key] || '换参照')+'</b><span>'+text+'</span>'+
    (!through && !vectorOnly ? btn('geometry:horizontal','Minus','以水平方向为参照','','水平') : '')+
    btn('geometry:cancel','X','取消作图')
  bar.hidden=false
  return {source,key,through,vectorOnly}
}
function segmentDistance(p,[a,b]) {
  const x = b.x-a.x, y = b.y-a.y
  const t = clamp(((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1),0,1)
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y)
}
export function pickReference(state,objects,p,z) {
  let target, best=16/z
  for (let i=objects.length-1; i>=0; i--) {
    const o = objects[i]
    if (o===state.source || o.id===state.source.id || o.hidden || !o.opacity ||
        (state.vectorOnly && !isVector(o))) continue
    const axis = axisOf(o)
    if (!axis) continue
    const distance = segmentDistance(p,axis)
    if (distance < best) { target=o; best=distance }
    else if (!target && isRamp(o) && hit(o,p,z)) target=o
  }
  return target
}
export function previewLine(state,z,color) {
  const {source,key,point,tip} = state
  const [a,b] = axisOf(source)
  const length = Math.hypot(b.x-a.x,b.y-a.y)
  const reach = Math.abs((point.x-a.x)*(b.y-a.y)-(point.y-a.y)*(b.x-a.x))/(length||1)
  const radius = tip && Math.hypot(tip.x-point.x,tip.y-point.y)
  const size = radius*z>14 ? 2*radius : Math.max(clamp(.9*length,180/z,520/z),
    key==='perpendicular'?2*(reach+28/z):0)
  const ends = throughPoint(source,key,point,size)
  if (!ends) return
  const line = make('line',0,0,1,1,{sw:2.5,stroke:color,construction:{ref:source.id,kind:key}})
  setEnds(line,...ends)
  if (key==='perpendicular') line.analysis=analysisFor(line,source,{angle:true})
  return line
}
export function drawPicker(ctx,state,z) {
  const stroke = (o,selected)=>{
    const [a,b]=axisOf(o)
    ctx.lineWidth=(selected?4:2.5)/z
    ctx.setLineDash(selected?[]:[6/z,5/z])
    ctx.strokeStyle = selected ? '#38ce9c' : '#539dff'
    ctx.beginPath()
    ctx.moveTo(a.x,a.y)
    ctx.lineTo(b.x,b.y)
    ctx.stroke()
  }
  ctx.save()
  stroke(state.source,false)
  if (state.target) stroke(state.target,true)
  if (state.through && state.point) {
    ctx.beginPath()
    ctx.setLineDash([])
    ctx.fillStyle='#2684f5'
    ctx.arc(state.point.x,state.point.y,5/z,0,2*Math.PI)
    ctx.fill()
    ctx.strokeStyle='#fff'
    ctx.lineWidth=1.5/z
    ctx.stroke()
  }
  ctx.restore()
}
