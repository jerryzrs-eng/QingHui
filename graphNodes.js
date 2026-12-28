import { icon, btn } from './ui.js'
import { mapGraphPoint, unmapGraphPoint, graphTransform } from './plot.js'
import { tickStep, axisFontSize } from './curveAxes.js'

const clean = n => +n.toPrecision(12)
const limit = (n, a, b) => Math.max(a, Math.min(b, n))
const near = (a, b) => Math.hypot(a.x-b.x, a.y-b.y)
export const displayedNode = (o, i, [x,y]) => {
  const t = graphTransform(o,i)
  return [clean(x*t.sx+t.x), clean(y*t.sy+t.y)]
}

// Edits and labels use the parent axes. The saved coordinates remain in
// the trace's own frame so resetting a transform stays reversible.
function original(o, i, [x,y]) {
  const t = graphTransform(o,i)
  return [clean((x-t.x)/t.sx), clean((y-t.y)/t.sy)]
}
function steps(o) {
  const {xMin,xMax,yMin,yMax,numbers} = o.plot
  const size = axisFontSize(o.w,o.h)
  return [tickStep(xMin,xMax,o.w,size*(numbers ? 2.5 : 1.4)),
    tickStep(yMin,yMax,o.h,size*(numbers ? 1.8 : 1.4))]
}

export function pickNode(o,i,p,z,snap,neighbors=[],strict=false) {
  const {xMin,xMax,yMin,yMax} = o.plot
  const local = unmapGraphPoint(o,i,p.x,p.y)
  const pixels = [z*o.w/(xMax-xMin),z*o.h/(yMax-yMin)]
  if (strict && (Math.abs(local.x-limit(local.x,xMin,xMax))*pixels[0] > 15 ||
      Math.abs(local.y-limit(local.y,yMin,yMax))*pixels[1] > 15)) return null
  const ticks = steps(o)
  const xy = displayedNode(o,i,[local.x,local.y]).map((value,axis) => {
    const step = ticks[axis]
    if (snap) {
      const candidates = [Math.round(value/step)*step, ...neighbors.map(n=>displayedNode(o,i,n)[axis])]
      const best = candidates.reduce((a,b)=>Math.abs(b-value) <= Math.abs(a-value) ? b : a)
      if (Math.abs(best-value)*pixels[axis] <= 10) return clean(best)
    }
    const unit = 10 ** Math.floor(Math.log10(Math.min(step/10, 1/pixels[axis])))
    return clean(Math.round(value/unit)*unit)
  })
  const [x,y] = original(o,i,xy)
  return [limit(x,xMin,xMax),limit(y,yMin,yMax)]
}

export function draftBar() {
  const el = document.createElement('div')
  el.id = 'nodeDraft'
  el.role = 'toolbar'
  el.setAttribute('aria-label','逐点折线')
  el.hidden = true
  el.innerHTML = '<b>'+icon('ChartLine',19)+'<span>0</span></b>'+
    btn('points:snap','Magnet','吸附刻度和相邻节点')+btn('points:undo','Undo2','撤销上一个节点')+
    btn('points:cancel','X','取消折线')+btn('points:finish','Check','完成折线','','完成')
  document.querySelector('main').append(el)
  return el
}

function dot(ctx,p,z,active=false) {
  ctx.fillStyle = active ? '#ffb638' : '#2281fa'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.8/z
  ctx.beginPath()
  ctx.arc(p.x,p.y,(active ? 7.5 : 6)/z,0,Math.PI*2)
  ctx.fill()
  ctx.stroke()
}

function crosshair(ctx,o,i,node,z,area) {
  const p = mapGraphPoint(o,i,...node)
  const [x,y] = displayedNode(o,i,node)
  const {xMin,xMax,yMin,yMax} = o.plot
  const ptX = mapGraphPoint(o,-1,x,limit(0,yMin,yMax))
  const ptY = mapGraphPoint(o,-1,limit(0,xMin,xMax),y)
  ctx.save()
  ctx.strokeStyle = '#5ba4ff'
  ctx.setLineDash([4/z,4/z])
  ctx.lineWidth = 1.4/z
  ctx.beginPath()
  ctx.moveTo(ptY.x,ptY.y)
  ctx.lineTo(p.x,p.y)
  ctx.lineTo(ptX.x,ptX.y)
  ctx.stroke()
  const text = '(' + [x,y].map(n=>+n.toPrecision(6)).join(', ') + ')'
  ctx.scale(1/z,1/z)
  ctx.font = '600 16px "Segoe UI", sans-serif'
  const w = ctx.measureText(text).width + 22
  const u = limit(p.x*z - w/2, 5-area.ox, area.W-area.ox-w-5)
  const v = p.y*z + area.oy < 63 ? p.y*z+20 : p.y*z-55
  ctx.fillStyle = '#1455ac'
  ctx.beginPath()
  ctx.roundRect(u,v,w,31,7)
  ctx.fill()
  ctx.fillStyle = 'white'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text,u+w/2,v+15)
  ctx.restore()
}

export function drawDraft(ctx,bar,draft,point,z,area) {
  const {o,nodes,color,snap} = draft
  bar.querySelector('span').textContent = nodes.length
  bar.querySelector('[data-act="points:snap"]').setAttribute('aria-pressed',snap)
  bar.querySelector('[data-act="points:undo"]').disabled = !nodes.length
  bar.querySelector('[data-act="points:finish"]').disabled = nodes.length < 2
  const corners = [[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>mapGraphPoint(o,-1,
    u?o.plot.xMax:o.plot.xMin,v?o.plot.yMax:o.plot.yMin))
  const top = Math.min(...corners.map(p=>p.y*z+area.oy))
  const bottom = Math.max(...corners.map(p=>p.y*z+area.oy))
  const space = area.H-area.dock-bottom
  bar.style.top = (top>=70 || top>=space ? 9 : area.H-area.dock-bar.offsetHeight-9)+'px'
  ctx.save()
  ctx.lineJoin = ctx.lineCap = 'round'
  const path = points=>{
    ctx.beginPath()
    points.forEach(p=>ctx.lineTo(p.x,p.y))
    ctx.stroke()
  }
  ctx.lineWidth = 1.4/z
  ctx.setLineDash([6/z,5/z])
  ctx.strokeStyle = '#63a9fd'
  path([...corners,corners[0]])
  const points = nodes.map(n=>mapGraphPoint(o,-1,...n))
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  if (point && points.length) path([points.at(-1),mapGraphPoint(o,-1,...point)])
  ctx.setLineDash([])
  path(points)
  for (const p of points) dot(ctx,p,z)
  const active = point || nodes.at(-1)
  if (active) {
    crosshair(ctx,o,-1,active,z,area)
    dot(ctx,mapGraphPoint(o,-1,...active),z,true)
  }
  ctx.restore()
}

export function drawNodes(ctx,o,i,handles,current,dragging,z,area) {
  const nodes = o.plot.curves[i].plot.nodes
  const {xMin,xMax,yMin,yMax} = o.plot
  ctx.save()
  nodes.forEach(([x,y],slot)=>{
    if (x<xMin || x>xMax || y<yMin || y>yMax) return
    const p = mapGraphPoint(o,i,x,y)
    const entry = o.plot.curves[i]
    const end = slot===0 ? entry.plot.leftEnd : slot===nodes.length-1 ? entry.plot.rightEnd : null
    if (end && end!=='none') {
      // Keep the actual open/closed dot visible inside its drag handle.
      ctx.strokeStyle = current===slot ? '#ffb638' : '#2281fa'
      ctx.lineWidth = 2/z
      ctx.beginPath()
      ctx.arc(p.x,p.y,Math.max(10/z,entry.sw/2+5+3/z),0,Math.PI*2)
      ctx.stroke()
    } else dot(ctx,p,z,current===slot)
    handles.unshift({k:'graphNode',slot,radius:area.whiteboard?15:10,...p})
  })
  if (dragging && nodes[current]) crosshair(ctx,o,i,nodes[current],z,area)
  ctx.restore()
}

export function nodePanel(owner, index, initial, change, select, close) {
  let slot = initial, plot = owner.plot.curves[index].plot
  const root = document.createElement('div')
  root.className = 'node-panel'
  const action = (key, glyph, title) => '<button title="'+title+'" aria-label="'+title+'" data-node="'+key+'">'+icon(glyph,19)+'</button>'
  const step = steps(owner)
  const symbol = key => owner.plot.labels && owner.plot[key+'Label'].match(/^[a-zA-Zα-ω](?=$|[\s/(（])/u)?.[0] || key
  root.innerHTML = '<div>'+action('prev','ChevronLeft','上一节点')+'<b></b>'+action('next','ChevronRight','下一节点')+
    action('insert','CirclePlus','插入中点')+action('remove','Trash2','移除节点')+action('close','X','关闭')+'</div>'+
    ['x','y'].map(axis=>'<div><em>'+symbol(axis)+'</em>'+action(axis+'-','Minus','减小'+axis)+
      '<input type="number" step="any" aria-label="节点'+axis+'坐标" data-axis="'+axis+'">'+
      action(axis+'+','Plus','增大'+axis)+'</div>').join('')+
    '<hr>'+['起点','终点'].map((name,i)=>'<div><span>'+name+'</span>'+
      ['none','open','solid'].map((style,j)=>'<button data-end="'+(i?'rightEnd':'leftEnd')+'" data-style="'+style+
        '" title="'+name+['无标记','空心','实心'][j]+'">'+['—','○','●'][j]+'</button>').join('')+'</div>').join('')+
    '<hr><div><button data-node="readout">'+icon('Focus')+'读数</button><button data-node="snap">'+icon('Magnet')+'吸附</button></div>'
  const button = key=>root.querySelector('[data-node="'+key+'"]')
  const fields = [...root.querySelectorAll('input')]
  function sync() {
    const n = plot.nodes.length
    root.querySelector('b').textContent = (slot+1)+' / '+n
    button('prev').disabled = slot===0
    button('next').disabled = slot===n-1
    button('remove').disabled = n<=2
    button('insert').disabled = n>=256
    const node = displayedNode(owner,index,plot.nodes[slot])
    fields.forEach((field,i)=>field.value=node[i])
    button('readout').setAttribute('aria-pressed',!!plot.readout)
    button('snap').setAttribute('aria-pressed',select(slot))
    root.querySelectorAll('[data-end]').forEach(b=>b.setAttribute('aria-pressed',
      (plot[b.dataset.end] || 'solid')===b.dataset.style))
  }
  function apply(patch, next=slot) {
    const result = change(patch)
    if (result) {
      plot = result.plot
      slot = next
    }
    sync()
  }
  function coordinate(axis,value) {
    if (!Number.isFinite(value)) return sync()
    const nodes = plot.nodes.slice()
    const pair = displayedNode(owner,index,nodes[slot])
    pair[axis]=value
    const copy = nodes[slot].slice()
    copy[axis] = original(owner,index,pair)[axis]
    nodes[slot] = copy
    apply({nodes})
  }
  fields.forEach((input,i)=>{
    input.onchange = ()=>coordinate(i,input.valueAsNumber)
    input.onkeydown = e=>{
      if (e.key==='Enter') input.blur()
      if (e.key==='Escape') { sync(); input.blur(); e.stopPropagation() }
    }
  })
  root.onclick = e=>{
    const b = e.target.closest('button')
    if (!b) return
    const {node,end,style} = b.dataset
    if (end) return apply({[end]:style})
    if (node==='close') return close()
    if (node==='readout') return apply({readout:!plot.readout})
    if (node==='snap') select(slot,true)
    if (node==='prev') slot--
    if (node==='next') slot++
    const nodes = plot.nodes.slice()
    if (node==='insert') {
      const j = Math.min(slot+1,nodes.length-1)
      nodes.splice(j,0,nodes[j].map((v,k)=>clean((v+nodes[j-1][k])/2)))
      return apply({nodes},j)
    }
    if (node==='remove') {
      nodes.splice(slot,1)
      return apply({nodes},Math.min(slot,nodes.length-1))
    }
    if (/^[xy][+-]$/.test(node)) {
      const i = node[0]==='x'?0:1
      return coordinate(i,clean(fields[i].valueAsNumber+(node[1]==='+'?1:-1)*step[i]/10))
    }
    sync()
  }
  sync()
  return root
}
