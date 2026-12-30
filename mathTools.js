import { icon } from './ui.js'
import { make } from './model.js'
import { setEnds } from './connections.js'

export const instruments = {ruler:'直尺',protractor:'量角器',triangle45:'45° 三角板',triangle30:'30° 三角板',compass:'圆规'}
const rad = Math.PI/180
const clamp = (x,a,b)=>Math.max(a,Math.min(x,b))
const polar = (r,a) => ({x:r*Math.cos(a*rad),y:r*Math.sin(a*rad)})
function at(t,dx,dy=0) {
  const u = polar(1,t.angle)
  return {x:t.x+dx*u.x-dy*u.y,y:t.y+dx*u.y+dy*u.x}
}

// All geometry is in page units. One division matches the board's 24-unit
// dot spacing, independent of DPI. Only the traced strokes enter the document.
export function traceInstrument(t,stroke) {
  const {size:r,kind,angle} = t
  const props = {stroke,fill:'none',sw:2.6,autoInk:true}
  if (kind==='compass') return [make('ellipse',t.x-r,t.y-r,2*r,2*r,props)]
  const a = at(t,0), b = at(t,r)
  const segment = (p,q) => {
    const o = make('line',0,0,1,1,props)
    setEnds(o,p,q)
    return o
  }
  const lines = [segment(a,b)]
  if (kind==='protractor') {
    const u = polar(r,angle-t.deg)
    if (t.deg) lines.push(segment(a,{x:a.x+u.x,y:a.y+u.y}))
  } else if (kind.startsWith('triangle')) {
    const c = at(t,0,kind==='triangle45'?-r:-r/Math.sqrt(3))
    lines.push(segment(b,c),segment(c,a))
  }
  return lines
}

function snap(value,free) {
  const nearest = Math.round(value/90)*90
  if (!free) for (const a of [0,30,-30,37,-37,45,-45]) {
    if (Math.abs(value-nearest-a)<2.5) return nearest+a
  }
  return Math.round(value)
}

function instrumentSvg(t,z) {
  const r = t.size*z, kind = t.kind
  const line = (a,b,cls='')=>'<line class="'+cls+'" x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'"/>'
  const label = (p,s)=>'<text x="'+p.x+'" y="'+p.y+'">'+s+'</text>'
  const body = d=>'<path data-grip="move" class="mt-glass" d="'+d+'"/>'
  let svg = ''
  if (kind==='protractor') {
    svg += body('M-'+r+' 0a'+r+' '+r+' 0 0 1 '+2*r+' 0Z')
    const every = r>225?10:r>128?30:45
    for (let i=0;i<=180;i+=(r>164?1:5)) {
      svg += line(polar(r,-i),polar(Math.max(0,r-(i%10===0?14:i%5===0?10:5)),-i))
      if (i%every===0 && i && i!==180 && r>60) svg += label(polar(r-29,-i),i)
    }
    const p = polar(r,-t.deg), s = Math.min(51,r*.44), q = polar(s,-t.deg)
    svg += '<path class="mt-sweep" d="M0 0H'+s+'A'+s+' '+s+' 0 0 0 '+q.x+' '+q.y+'Z"/>'
    svg += line({x:0,y:0},p,'mt-edge')
  } else if (kind==='compass') {
    const joint = {x:r/2,y:-Math.min(r*.67,145)}
    svg += '<circle r="'+r+'" class="mt-guide"/>'
    svg += line({x:0,y:0},{x:r,y:0},'mt-guide')
    svg += line({x:0,y:0},joint,'mt-arm')+line({x:r,y:0},joint,'mt-arm')
    svg += '<circle data-grip="move" cx="'+joint.x+'" cy="'+joint.y+'" r="13" class="mt-joint"/>'
  } else {
    const straight = kind==='ruler', h = straight ? 64 : kind==='triangle45'?r:r/Math.sqrt(3)
    svg += body(straight?'M-18 0V'+h+'H'+(r+18)+'V0Z':'M0 0V-'+h+'L'+r+' 0Z')
    const step = 24*z, skip = Math.max(1,Math.ceil(24/step)), sign = straight?1:-1
    for (let i=0;i<=r/step;i+=skip) {
      const x = i*step, space = straight?h:(r-x)*h/r
      if (space<20) continue
      svg += line({x,y:0},{x,y:16*sign})
      if (space>50 && x>14) svg += label({x,y:33*sign},i)
      if (step>20) for (let j=1;j<4;j++) {
        const u=x+j*step/4
        if (u<r && (straight || (r-u)*h/r>12)) svg += line({x:u,y:0},{x:u,y:(j===2?10:5)*sign})
      }
    }
    if (!straight && h>75) {
      svg += '<path d="M0 -17H17V0" fill="none"/>'
      svg += label({x:24,y:-h+52},kind==='triangle45'?'45°':'60°')+label({x:r*.56,y:-h*.24},kind==='triangle45'?'45°':'30°')
    }
  }
  return svg+line({x:0,y:0},{x:r,y:0},'mt-edge')
}

// A single transient instrument, anchored to the page and kept entirely
// outside the render/export canvas, selection and undo history.
export function mathTools(stage,pos,apply) {
  const root = document.createElement('div')
  root.id = 'mathTool'
  root.hidden = true
  root.innerHTML = '<svg class="mt-face" width="1" height="1"></svg>'+
    ['move','size','angle'].map((k,i)=>'<div data-grip="'+k+'" title="'+['移动量具','调整方向和长度','调整夹角'][i]+'"></div>').join('')+
    '<div class="mt-bar"><output></output><button data-mt="reset" title="回正并居中">'+icon('Undo2')+'</button>'+
    '<button class="primary" data-mt="draw"></button><button data-mt="hide" title="隐藏量具">'+icon('X')+'</button></div>'
  stage.append(root)
  const face = root.firstElementChild, bar = root.lastElementChild
  let t, view, pointer, signature
  const hide = () => {
    t = pointer = null
    root.hidden = true
  }
  function render() {
    const {z,ox,oy,W,H} = view
    const x=ox+t.x*z, y=oy+t.y*z, r=t.size*z
    face.style.transform = 'translate('+x+'px,'+y+'px) rotate('+t.angle+'deg)'
    const next = [t.kind,t.size,z,t.deg].join(':')
    if (signature!==next) {
      signature = next
      face.innerHTML = instrumentSvg(t,z)
    }
    const grip = (i,a,d) => {
      const el = root.children[i], v = polar(d,a)
      el.style.left = x+v.x+'px'
      el.style.top = y+v.y+'px'
    }
    grip(1,0,0)
    grip(2,t.angle,r)
    const angle = t.kind==='protractor'
    root.children[3].hidden = !angle
    if (angle) grip(3,t.angle-t.deg,r+24)
    const reading = (t.kind==='compass'?'R ':'')+ +(t.size/24).toFixed(2)+' 格'
    bar.firstChild.textContent = angle?t.deg+'°':t.kind==='compass'?reading:reading+' · '+(t.angle===0?0:-t.angle)+'°'
    const mid = polar(angle?0:r/2,t.angle)
    const below = y+mid.y+(t.kind==='ruler'?81:42)
    bar.style.left = clamp(x+mid.x-bar.offsetWidth/2,6,W-bar.offsetWidth-6)+'px'
    bar.style.top = clamp(below>H-54?y+mid.y-100:below,6,H-56)+'px'
  }
  function show(kind) {
    const {z,ox,oy,W,H,page} = view
    const center = ['protractor','compass'].includes(kind)
    const size = Math.min(W*(center ? .26 : .54),H*(center ? .32 : kind==='triangle45' ? .52 : .65),kind==='ruler'?480:320)/z
    const y = H*(kind==='compass' ? .5 : kind==='ruler' ? .42 : .67)
    t = {page,kind,size,x:(W/2-ox)/z-(center?0:size/2),y:(y-oy)/z,angle:0,deg:60}
    bar.querySelector('.primary').innerHTML = icon('Pencil',17)+
      (kind==='compass'?'画圆':kind==='protractor'?'画角':kind==='ruler'?'描线':'描边')
    root.hidden = false
    render()
  }
  root.onpointerdown = e=>{
    const key = e.target.closest('[data-grip]')?.dataset.grip
    if (!key || pointer || e.button!==0) return
    e.preventDefault()
    root.setPointerCapture(e.pointerId)
    pointer = {key,id:e.pointerId,start:pos(e),original:{...t}}
  }
  root.onpointermove = e=>{
    if (pointer?.id!==e.pointerId) return
    const q=pos(e), {start,original:a,key}=pointer
    if (key==='move') {
      t.x = a.x+q.x-start.x
      t.y = a.y+q.y-start.y
    } else {
      const deg = Math.atan2(q.y-t.y,q.x-t.x)/rad
      if (key==='size') {
        t.angle = snap(deg,e.altKey)
        const d = Math.hypot(q.x-t.x,q.y-t.y)
        t.size = Math.max(54/view.z,e.altKey?d:Math.round(d/6)*6)
      } else {
        const value = (t.angle-deg+360)%360
        t.deg = clamp(snap(value>270?value-360:value,e.altKey),0,180)
      }
    }
    render()
  }
  root.onlostpointercapture = root.onpointercancel = root.onpointerup = e=>{
    if (pointer?.id!==e.pointerId) return
    if (e.type==='pointercancel') t = pointer.original
    pointer = null
    render()
  }
  bar.onclick = e=>{
    const cmd = e.target.closest('button')?.dataset.mt
    if (!t || pointer) return
    if (cmd==='draw') apply(t)
    if (cmd==='hide') hide()
    if (cmd==='reset') show(t.kind)
  }
  return {show,hide,get active(){return !!t},update(v) {
    view = v
    if (!t) return
    if (v.page!==t.page) return hide()
    render()
  }}
}
