import { btn, icon } from './ui.js'
import { clamp } from './model.js'

const tools = [
  ['spot','Focus','聚光灯'],
  ['lens','ZoomIn','放大镜'],
  ['timer','Timer','倒计时'],
]
const control = (key, glyph, label, text = '') =>
  '<button type="button" data-demo="'+key+'" title="'+label+'" aria-label="'+label+'">'+
    (glyph ? icon(glyph,20) : '')+text+'</button>'

// These widgets live over the stage. They never replace a drawing tool, enter
// the document or render back into the source canvas.
export function createDemo({surface,toast}) {
  const stage = surface.parentElement
  let view, timer

  function menu() {
    return '<div class="demo-options">'+tools.map(([key,glyph,label]) =>
      btn('demo:'+key,glyph,label,(key==='timer'?timer:view?.kind===key)?'active':'',label,25)
    ).join('')+'</div>'
  }
  function escape() {
    if (!view) return false
    view.close()
    view = null
    return true
  }
  function closeTimer() {
    timer?.close()
    timer = null
  }
  function act(kind) {
    if (kind==='timer') {
      if (timer) closeTimer()
      else timer = countdown(stage,toast,closeTimer)
      return
    }
    const same = view?.kind===kind
    escape()
    if (!same && (kind==='spot' || kind==='lens')) view = optics(stage,surface,kind,escape)
  }
  return {
    menu, act, escape,
    update() { view?.update() },
    reset() { escape(); closeTimer() },
  }
}

function optics(stage,surface,kind,close) {
  const lens = kind==='lens'
  const paper = stage.querySelector('#paper')
  const layer = document.createElement('div')
  layer.id = 'demoOverlay'
  layer.className = kind
  layer.innerHTML = '<div class="demo-disc">'+(lens?'<canvas></canvas>':'')+'</div>'+
    '<div class="demo-panel" role="toolbar" aria-label="'+(lens?'放大镜':'聚光灯')+'">'+
    (lens?control('factor','ZoomIn','切换倍率','2×'):control('shade','Contrast','切换暗度','75%'))+
    '<i></i>'+control('smaller','Minus','缩小范围')+control('larger','Plus','扩大范围')+
    '<i></i>'+control('closeView','X','关闭演示工具')+'</div>'
  stage.insertBefore(layer, stage.querySelector('#toast'))
  const bar = layer.querySelector('.demo-panel')
  const disc = layer.querySelector('.demo-disc')
  const canvas = layer.querySelector('canvas')
  const ctx = canvas?.getContext('2d')
  const setting = layer.querySelector('button').lastChild
  const min = 72, max = 320
  let radius = lens?144:176, factor = 2, shade = 75
  let x = stage.clientWidth / 2, y = stage.clientHeight * .42
  let frame, drag

  function render() {
    frame = null
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    x = clamp(x,0,w)
    y = clamp(y,0,h)
    const r = Math.min(radius,Math.floor(Math.min(w,h)/2))
    const size = 2*r
    // Keep the controls above the dock without covering a question near
    // the bottom edge. Move them to the far side only on overlap.
    const half = bar.offsetWidth / 2
    const overlaps = y+r+8 > bar.offsetTop && Math.abs(x-w/2) < half+r+8
    const edge = half+8
    bar.style.left = overlaps && w>2*edge ? (x<w/2?w-edge:edge)+'px' : ''
    layer.style.setProperty('--cx',x+'px')
    layer.style.setProperty('--cy',y+'px')
    layer.style.setProperty('--radius',r+'px')
    if (!lens) return

    // Restrict the backing store to the magnifier (4 MiB maximum). Sample
    // only the requested source rectangle, using the actual backing scale.
    const px = Math.min(1024,Math.round(size*surface.width/w))
    if (canvas.width!==px) canvas.width = canvas.height = px
    const dx = surface.width/w, dy = surface.height/h
    ctx.fillStyle = paper.style.backgroundColor
    ctx.fillRect(0,0,px,px)
    ctx.drawImage(surface,(x-r/factor)*dx,(y-r/factor)*dy,size*dx/factor,size*dy/factor,0,0,px,px)
  }
  function update() {
    if (frame==null) frame = requestAnimationFrame(render)
  }
  layer.onpointerdown = e => {
    if (e.button!==0 || drag || e.target.closest('.demo-panel')) return
    layer.setPointerCapture(e.pointerId)
    const rect = layer.getBoundingClientRect()
    const a = e.clientX-rect.left, b = e.clientY-rect.top
    // Keep the pointer offset on a grab; taps elsewhere jump to the target.
    const inside = Math.hypot(a-x,b-y) <= disc.clientWidth/2
    drag = {id:e.pointerId,dx:rect.left+(inside?a-x:0),dy:rect.top+(inside?b-y:0)}
    move(e)
  }
  function move(e) {
    if (drag?.id!==e.pointerId) return
    x = e.clientX-drag.dx
    y = e.clientY-drag.dy
    update()
  }
  layer.onpointermove = layer.onpointerup = move
  layer.onlostpointercapture = e => { if (drag?.id===e.pointerId) drag = null }
  layer.onclick = e => {
    const key = e.target.closest('button')?.dataset.demo
    if (!key) return
    if (key==='closeView') return close()
    if (key==='factor') {
      factor = factor===4 ? 2 : factor+1
      setting.nodeValue = factor+'×'
    } else if (key==='shade') {
      shade = shade===90 ? 60 : shade+15
      setting.nodeValue = shade+'%'
      layer.style.setProperty('--shade',shade+'%')
    } else {
      radius = clamp(radius+(key==='larger'?32:-32),min,max)
      layer.querySelector('[data-demo=smaller]').disabled = radius===min
      layer.querySelector('[data-demo=larger]').disabled = radius===max
    }
    update()
  }
  layer.oncontextmenu = e => { e.preventDefault(); e.stopPropagation() }
  render()
  return {
    kind, update,
    close() {
      cancelAnimationFrame(frame)
      if (canvas) canvas.width = canvas.height = 0
      layer.remove()
    },
  }
}

const pad = n => String(n).padStart(2,'0')

function countdown(stage,toast,close) {
  const box = document.createElement('div')
  box.id = 'demoTimer'
  box.className = 'demo-panel'
  box.setAttribute('role','group')
  box.setAttribute('aria-label','倒计时')
  const field = label => '<input aria-label="'+label+'" inputmode="numeric" maxlength="2" autocomplete="off">'
  box.innerHTML = '<div class="demo-clock"><span class="demo-grip" title="拖动倒计时">'+icon('Grip')+'</span>'+
    '<div class="demo-time">'+field('分钟')+':'+field('秒钟')+'</div><output role="timer" hidden></output>'+
    control('start','Play','开始')+control('pause','Pause','暂停')+control('reset','RotateCcw','复位')+
    control('closeTimer','X','关闭倒计时')+'</div><div class="demo-presets">'+
    [30,60,180,300].map(n=>{const t=n===30?'30 秒':n/60+' 分';return control(n,'',t,t)}).join('')+'</div>'
  stage.append(box)
  const [minutes,seconds] = box.querySelectorAll('input')
  const readout = box.querySelector('output')
  const grip = box.querySelector('.demo-grip')
  let duration = 180000, remaining = duration, deadline = 0, task, drag

  function show() {
    const n = Math.ceil(remaining/1000)
    const m = pad(Math.floor(n/60)), s = pad(n%60)
    readout.value = m+':'+s
    if (!deadline) {
      minutes.value = m
      seconds.value = s
    }
  }
  function refresh() {
    const running = !!deadline
    box.classList.toggle('running',running)
    box.classList.toggle('done',!remaining && !!duration)
    readout.hidden = !running
    show()
  }
  function tick() {
    // Recompute from the deadline after suspension or throttled background tabs.
    remaining = Math.max(0,deadline-Date.now())
    if (!remaining) {
      deadline = 0
      refresh()
      toast('时间到')
      return
    }
    show()
    task = setTimeout(tick,remaining%1000 || 1000)
  }
  function select(ms) {
    clearTimeout(task)
    deadline = 0
    duration = remaining = ms
    refresh()
  }
  function start() {
    if (!duration) return toast('请先设置倒计时时长')
    deadline = Date.now()+(remaining || duration)
    refresh()
    tick()
  }
  for (const field of [minutes,seconds]) {
    field.onfocus = field.onclick = () => field.select()
    field.oninput = () => { field.value = field.value.replace(/[^0-9]/g,'') }
    field.onchange = () => select(1000*(60*Number(minutes.value)+Math.min(59,Number(seconds.value))))
    field.onkeydown = e => {
      if (e.key==='Enter' || e.key==='Escape') {
        e.stopPropagation()
        e.preventDefault()
        field.blur()
        if (e.key==='Enter') start()
      }
    }
  }
  box.onclick = e => {
    const key = e.target.closest('button')?.dataset.demo
    if (!key) return
    if (key==='closeTimer') return close()
    if (key==='start') return start()
    if (key==='reset') return select(duration)
    if (key==='pause') {
      clearTimeout(task)
      remaining = Math.max(0,deadline-Date.now())
      deadline = 0
      refresh()
    } else select(Number(key)*1000)
  }
  grip.onpointerdown = e => {
    if (drag || e.button!==0) return
    grip.setPointerCapture(e.pointerId)
    drag = {id:e.pointerId,dx:e.clientX-box.offsetLeft,dy:e.clientY-box.offsetTop}
  }
  grip.onpointermove = e => {
    if (drag?.id!==e.pointerId) return
    box.style.setProperty('--timer-x',e.clientX-drag.dx+'px')
    box.style.setProperty('--timer-y',e.clientY-drag.dy+'px')
  }
  grip.onlostpointercapture = e => { if (drag?.id===e.pointerId) drag = null }
  refresh()
  return { close() { clearTimeout(task); box.remove() } }
}
