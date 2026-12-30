import { construction } from './mathFigure.js'
import { formulaBox } from './formula.js'

const font = size => size+'px "Cambria Math", "Microsoft YaHei", sans-serif'
function drawGrid(ctx,{math:m,w,h,sw}) {
  // Cap the number of strokes even after extreme vertical stretching.
  const pitch = Math.max(w/m.columns,h/200)
  const alpha = ctx.globalAlpha
  for (const major of [false,true]) {
    ctx.globalAlpha = alpha*(major ? .52 : .21)
    ctx.lineWidth = sw*(major?1:.55)
    ctx.beginPath()
    for (const vertical of [true,false]) {
      const limit = vertical?w:h, base = m.axes?limit/2:0
      for (let i=-Math.floor(base/pitch); i<=(limit-base)/pitch; i++) {
        if ((i%m.major===0)!==major) continue
        const v = base+i*pitch
        if (v<=0 || v>=limit) continue
        if (vertical) {
          ctx.moveTo(v,0)
          ctx.lineTo(v,h)
        } else {
          ctx.moveTo(0,v)
          ctx.lineTo(w,v)
        }
      }
    }
    ctx.stroke()
  }
  ctx.globalAlpha = alpha*.7
  ctx.strokeRect(0,0,w,h)
  if (m.axes) {
    ctx.beginPath()
    ctx.moveTo(w/2,0)
    ctx.lineTo(w/2,h)
    ctx.moveTo(0,h/2)
    ctx.lineTo(w,h/2)
    ctx.lineWidth = sw*1.6
    ctx.stroke()
  }
}

function drawAxis(ctx,{math:m,w,h}) {
  const y = h*.48, size = Math.min(w*.039,h*.22)
  ctx.font = font(size)
  ctx.beginPath()
  ctx.moveTo(w*.023,y)
  ctx.lineTo(w*.985,y)
  for (const s of [-1,1]) {
    ctx.moveTo(w*.985,y)
    ctx.lineTo(w*.985-size*.53,y+s*size*.24)
  }
  const ticks = [], delta = m.max-m.min, step = w*.85*m.step/delta
  // Center tick positions on zero even for asymmetric ranges.
  for (let i=Math.ceil(m.min/m.step-1e-8);i<=Math.floor(m.max/m.step+1e-8);i++) {
    const x = w*(.06+.85*(i*m.step-m.min)/delta)
    ctx.moveTo(x,y)
    ctx.lineTo(x,y-size*(i===0 ? .54 : .33))
    const s = String(+(i*m.step).toFixed(6))
    ticks.push({x,i,s,width:ctx.measureText(s).width})
  }
  ctx.stroke()
  if (m.labels) {
    const skip = Math.max(1,Math.ceil(Math.max(...ticks.map(t=>t.width+size*.4))/step))
    for (const {x,i,s} of ticks) if (!(i%skip)) ctx.fillText(s,x,y+size*.92,Math.min(2*x,w*.155))
  }
  ctx.fillText(m.name,w*.94,y-size*.99,w*.11)
}

function drawFigure(ctx,o,hit) {
  const {w,h,stroke,sw,math:m} = o, size = Math.min(w,h)
  const {lines,arcs,dots,labels} = construction(o)
  const axis = m.kind==='axis'
  const r = axis?Math.min(h*.066,w*.013):size*.013
  const fs = axis?Math.min(h*.22,w*.039):size*.068
  const accent = /^#(?:[a-f]|[89])/i.test(stroke)?'#55d6c2':'#1373ce'
  if (axis && !hit) drawAxis(ctx,o)
  let found = false
  for (const style of ['', 'guide', 'mark']) {
    ctx.lineWidth = hit?Math.max(sw,2*hit.radius):style==='guide'?sw*.78:sw
    ctx.strokeStyle = style?accent:stroke
    ctx.setLineDash(!hit && style==='guide'?[size*.024,size*.019]:!style?o.pattern:[])
    ctx.beginPath()
    for (const {a,b,style:s} of lines) if (s===style) {
      ctx.moveTo(a.x,a.y)
      ctx.lineTo(b.x,b.y)
    }
    for (const {c,r,start,sweep,style:s} of arcs) if (s===style) {
      ctx.moveTo(c.x+r*Math.cos(start),c.y+r*Math.sin(start))
      ctx.arc(c.x,c.y,r,start,start+sweep,sweep<0)
    }
    if (hit) found ||= ctx.isPointInStroke(hit.x,hit.y)
    else ctx.stroke()
  }
  for (const p of dots) {
    if (hit) {
      found ||= Math.hypot(hit.x-p.x,hit.y-p.y)<=r+hit.radius
      continue
    }
    ctx.fillStyle = p.accent?accent:stroke
    ctx.beginPath()
    ctx.arc(p.x,p.y,r,0,2*Math.PI)
    ctx.fill()
  }
  ctx.font = font(fs)
  ctx.fillStyle = axis?accent:stroke
  for (const {x,y,dy,name} of labels) {
    const width = Math.min(ctx.measureText(name).width,w*.23)
    const tx = Math.max(width/2,Math.min(w-width/2,x))
    const ty = Math.max(fs*.55,Math.min(h-fs*.55,y+dy*fs*(axis?1.27:1.03)))
    if (hit) found ||= Math.abs(hit.x-tx)<=width/2 && Math.abs(hit.y-ty)<=fs*.55
    else ctx.fillText(name,tx,ty,w*.23)
  }
  return found
}

export function hitMath(ctx,o,x,y,radius) {
  if (x < -radius || x>o.w+radius || y < -radius || y>o.h+radius) return false
  if (o.type!=='mathFigure') return true
  ctx.save()
  const found = drawFigure(ctx,{...o,pattern:[]},{x,y,radius})
  ctx.restore()
  return found
}

export function paintMath(ctx,o,pattern=[]) {
  ctx.save()
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.fillStyle = ctx.strokeStyle = o.stroke
  ctx.lineWidth = o.sw
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.setLineDash([])
  if (o.type==='mathFormula') formulaBox(ctx,o.math.source).draw(o.w,o.h)
  else if (o.type==='mathGrid') drawGrid(ctx,o)
  else drawFigure(ctx,{...o,pattern})
  ctx.restore()
}
