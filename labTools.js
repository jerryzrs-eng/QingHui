import { btn, icon } from './ui.js'
import { pickNode } from './graphNodes.js'
import { mapGraphPoint } from './plot.js'
import { cachedFit } from './labFit.js'

const choices = [
  ['none','仅散点',''], ['line','直线','ax + b'], ['origin','过原点','kx'],
  ['quadratic','二次','ax² + bx + c'], ['inverse','反比例','k / x'], ['sine','正弦','sin'],
]

export function labMenu(lab) {
  const item = (action,label,on,symbol,disabled=false) =>
    '<button type="button" data-act="lab:'+action+'" aria-pressed="'+on+'"'+(disabled?' disabled':'')+'>'+
    symbol+'<span>'+label+'</span></button>'
  const manual = lab.kind==='manual'
  return '<div class="lab-tools"><div>' +
    choices.map(([kind,name,formula]) => item(kind,kind==='none' && lab.connect ? '无拟合' : name,lab.kind===kind,
      formula ? '<b>'+formula+'</b>' : icon('ChartScatter',21))).join('') +
    '</div><div class="lab-options">' +
    item('manual','手绘',manual,icon('Pencil',20)) +
    item('connect','连线',lab.connect,icon('ChartLine',20)) +
    item('equation','方程',lab.equation && lab.kind!=='none','<b>ƒ</b>',lab.kind==='none') +
    '</div>' + (manual ? btn('lab:draw','Pencil','重新手绘拟合线','','重新手绘') : '') + '</div>'
}

export function labHint() {
  const el = document.createElement('div')
  el.id = 'labHint'
  el.hidden = true
  el.innerHTML = icon('Pencil',19)+'在坐标系内拖画拟合直线'+btn('lab:cancel','X','取消手绘')
  document.querySelector('main').append(el)
  return el
}

export function drawLabHandles(ctx,o,handles,z,whiteboard) {
  const {lab} = o.plot
  if (lab?.kind!=='manual') return
  const {xMin,xMax,yMin,yMax} = o.plot
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = lab.fitColor
  ctx.lineWidth = 3/z
  lab.manual.forEach(([u,v],slot) => {
    if (u<xMin || u>xMax || v<yMin || v>yMax) return
    const {x,y} = mapGraphPoint(o,-1,u,v)
    handles.unshift({k:'labHandle', x,y,slot,radius:whiteboard ? 16 : 10})
    ctx.beginPath()
    ctx.arc(x,y,(whiteboard ? 7 : 5)/z,0,2*Math.PI)
    ctx.fill()
    ctx.stroke()
  })
  ctx.restore()
}

// Handle drags are relative to the initial grab. Always derive the preview
// from the original two points, so cancel/pinch and undo cost one snapshot.
export function manualLab(drag,p,z,snap) {
  const {list:[o],slot,start} = drag
  const {lab} = o.plot
  const manual = start ? [start] : lab.manual.slice()
  if (!start) {
    const base = mapGraphPoint(o,-1,...manual[slot])
    p = {x:base.x+p.x-drag.p.x,y:base.y+p.y-drag.p.y}
  }
  manual[slot] = pickNode(o,-1,p,z,snap)
  const next = {...lab,kind:'manual',manual}
  cachedFit(next)
  return {...o,plot:{...o.plot,lab:next}}
}
