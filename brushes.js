import { btn, icon } from './ui.js'
import { clamp } from './model.js'

const key = 'qinghui.brushes.v1'
const normal = [2,4,7,11,16]
const presets = [
  ['one','常用笔 1',null,4,normal],
  ['two','常用笔 2','#ff615f',4,normal],
  ['three','常用笔 3','#539dff',4,normal],
  ['marker','荧光笔','#ffcf45',24,[12,18,24,32,44]],
  ['laser','激光笔','#ff374c',4,[2,4,6,9,12]],
]
const valid = (s) => typeof s === 'string' && /^#[a-f0-9]{6}$/i.test(s)
export function createBrushes() {
  let saved
  try { saved = JSON.parse(localStorage.getItem(key)) } catch {}
  let common = presets.slice(0,3).some(([id]) => id===saved?.common) ? saved.common : 'one'
  let active = common
  const items = presets.map(([id,name,color,width,widths]) => {
    const old = saved?.items?.[id]
    return { id, name, widths, normal: widths===normal,
      color: valid(old?.color) || (widths===normal && old?.color===null) ? old.color : color,
      width: widths.includes(old?.width) ? old.width : width }
  })
  const get = id => items.find(item => item.id === id)
  let floating = saved?.floating === true
  const point = saved?.position
  let position = Number.isFinite(point?.x) && Number.isFinite(point?.y) ? point : null
  function save() {
    const values = Object.fromEntries(items.map(({id,color,width}) => [id,{color,width}]))
    try { localStorage.setItem(key,JSON.stringify({common,items:values,floating,position})) } catch {}
  }
  return {
    items, get current() { return get(active) },
    get floating() { return floating }, get position() { return position },
    move(x,y) { position = {x,y}; save() },
    toggle() { floating = !floating; save() },
    use(id) {
      const brush = get(id)
      if (!brush) return
      active = id
      if (brush.normal && common !== active) { common = active; save() }
    },
    reset() { active = common },
    setColor(value) {
      const brush = get(active)
      if (brush.normal && ['auto','#ffffff','#1c293b'].includes(value)) brush.color = null
      else if (valid(value)) brush.color = value
      save()
    },
    setWidth(width) {
      const brush = get(active)
      if (brush.widths.includes(width)) brush.width = width
      save()
    },
  }
}

const paths = {
  pen: '<path d="m5 16 1-4 10-10 4 4-10 10-5 1zM14 4l4 4M6 12l4 4"/>' ,
  marker: '<path d="m11 5-6 6 7 7 9-9M11 5l3-3M6 12l-2 4 3 2 4-2"/><path d="M4 16 2 19h5v-1" fill="currentColor"/>',
  laser: '<path d="m3 16 9-9 4 4-9 9a2 2 0 0 1-3 0l-1-1a2 2 0 0 1 0-3ZM9 10l4 4M17 6l3-3M19 9h3M14 4V1"/>',
}
export function nib(brush, size = 23) {
  const path = paths[brush.normal ? 'pen' : brush.id]
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+
    path + '<path d="M3 22h18" stroke="var(--nib)" stroke-width="3"/></svg>'
}

export function brushChoices(brushes, selected, auto, labels) {
  return brushes.items.map((brush,i) => {
    const name = brush.normal ? '笔 '+(i+1) : brush.name.slice(0,2)
    return '<button type="button" class="brush-choice" data-act="brush:'+brush.id+'" aria-label="'+brush.name+
      '" title="'+brush.name+' · '+brush.width+' 像素" aria-pressed="'+(selected===brush.id)+
      '" style="--nib:'+(brush.color || auto)+'">'+nib(brush)+(labels ? '<span>'+name+'</span>' : '')+'</button>'
  }).join('')
}

// Anchors are stored as fractions of the usable area so a change of screen
// resolution or system scale cannot strand the toolbar below the dock.
export function penRail(brushes, bottom) {
  const rail = document.createElement('div')
  rail.id = 'penRail'
  rail.role = 'toolbar'
  rail.setAttribute('aria-label','浮动画笔栏')
  rail.hidden = true
  rail.innerHTML = '<div class="rail-grip" title="拖动画笔栏">'+icon('Grip',20)+'</div><div class="rail-tools"></div>'+
    btn('railOff','X','关闭浮动画笔栏')
  document.body.append(rail)
  const grip = rail.firstElementChild, row = rail.querySelector('.rail-tools')
  const span = () => [Math.max(0,innerWidth - rail.offsetWidth - 16), Math.max(0,innerHeight-bottom()-rail.offsetHeight-16)]
  function place(x,y) {
    rail.style.left = Math.round(8+x)+'px'
    rail.style.top = Math.round(8+y)+'px'
  }
  function fit() {
    if (rail.hidden) return
    const [w,h] = span()
    const { x,y } = brushes.position || {x:.5,y:0}
    place(clamp(x,0,1)*w,clamp(y,0,1)*h)
  }
  let held
  grip.onpointerdown = e => {
    if (held || e.button !== 0) return
    e.preventDefault()
    grip.setPointerCapture(e.pointerId)
    held = {id:e.pointerId,x:e.clientX-rail.offsetLeft+8,y:e.clientY-rail.offsetTop+8}
  }
  grip.onpointermove = e => {
    if (held?.id !== e.pointerId) return
    const [w,h] = span()
    place(clamp(e.clientX-held.x,0,w),clamp(e.clientY-held.y,0,h))
  }
  grip.onpointerup = e => {
    if (held?.id !== e.pointerId) return
    grip.onpointermove(e)
    const [w,h] = span()
    brushes.move((rail.offsetLeft-8)/(w||1),(rail.offsetTop-8)/(h||1))
    held = null
  }
  grip.onlostpointercapture = e => {
    if (held?.id === e.pointerId) { held = null; fit() }
  }
  let layout
  function update(whiteboard, tool, auto) {
    rail.hidden = !whiteboard || !brushes.floating
    if (rail.hidden) return
    const markup = brushChoices(brushes,tool==='pen' ? brushes.current.id : '',auto,false) +
      btn('tool:eraser','Eraser','擦除',tool==='eraser'?'active':'','',22) +
      btn('tool:cover','cover','遮挡板',tool==='cover'?'active':'','',22)
    if (layout !== markup) {
      row.innerHTML = markup
      for (const button of row.querySelectorAll('[data-act^="tool:"]'))
        button.setAttribute('aria-pressed',button.classList.contains('active'))
      layout = markup
    }
    if (!held) fit()
  }
  return {rail,fit,update}
}
