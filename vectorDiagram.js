import { forceBounds, symbolParts } from './force.js'

// Geometry is expressed in page directions relative to the first tail.
// It is shared by the screen, file export, bounds and hit-testing.
const origin = { x:0, y:0 }
const add = (a,b) => ({ x:a.x+b.x, y:a.y+b.y })
const scale = (v,n) => ({ x:v.x*n, y:v.y*n })
const sub = (a,b) => ({ x:a.x-b.x, y:a.y-b.y })
const normal = ({x,y}) => ({ x:-y, y:x })
const length = a => Math.hypot(a.x,a.y)
const dot = (a,b) => a.x*b.x + a.y*b.y
const cross = (a,b) => a.x*b.y - a.y*b.x
const direction = a => ({ x:Math.cos(a), y:Math.sin(a) })
const unit = a => scale(a,1/(length(a)||1))
const near = n => Math.abs(n) < 1e-8
const font = (em,plain) => (plain ? '600 '+em+'px "Segoe UI", Arial' :
  'italic 600 '+em+'px Cambria, "Times New Roman", "Microsoft YaHei", serif')
const palette = { parallel:'#21ad95', normal:'#5495f4', sum:'#ee627c', angle:'#ed9c31' }
const EPS = .011

function angleAt(a,b,offset,lines,directed) {
  let center = origin, u = unit(a), v = unit(b)
  const la = length(a), lb = length(b)
  const det = cross(u,v)
  const sign = !directed && dot(u,v)<0 ? -1 : 1
  let room = Math.min(la,lb)
  if (lines && !near(det)) {
    const t = cross(offset,v)/det, s = cross(offset,u)/det
    // An arc belongs at the crossing of two finite segments, not at a
    // distant extrapolated intersection of nearly parallel lines.
    if (t>=-EPS && t<=la+EPS && s>=-EPS && s<=lb+EPS) {
      center = scale(u,t)
      const right = Math.abs(dot(u,v)) < 1e-6
      const atB = sign>0 ? s : lb-s
      const toward = Math.min(la-t,lb-atB), away = Math.min(t,atB)
      v = scale(v,sign)
      if (right) {
        if (t>la/2) u = scale(u,-1)
        if (atB>lb/2) v = scale(v,-1)
        room = Math.min(Math.max(t,la-t),Math.max(s,lb-s))
      } else {
        if (away>toward) { u = scale(u,-1); v = scale(v,-1) }
        room = Math.max(toward,away)
      }
    } else v = scale(v,sign)
  } else v = scale(v,sign)
  const start = Math.atan2(u.y,u.x)
  const sweep = near(cross(u,v)) ? (dot(u,v)<0 ? (u.x>=0 ? -Math.PI : Math.PI) : 0)
    : Math.atan2(cross(u,v), dot(u,v))
  return { center,u,v,start,sweep,room,degrees:Math.abs(sweep)*180/Math.PI }
}

export function vectorGeometry(o) {
  const rad = o.angle*Math.PI/180
  // The document format gives perfectly vertical/horizontal arrows a
  // minimum extent of .01. Do not turn that into a fake component.
  const dx = o.w<=.01 ? 0 : o.flipX ? -o.w : o.w
  const dy = o.h<=.01 ? 0 : !!o.flipX !== !!o.flipY ? -o.h : o.h
  const a = { x:dx*Math.cos(rad)-dy*Math.sin(rad), y:dx*Math.sin(rad)+dy*Math.cos(rad) }
  const p = o.analysis
  const geometry = { a, rad }
  if (!p || length(a)<EPS) return geometry
  const b = { x:p.dx, y:p.dy }, offset = { x:p.ox, y:p.oy }
  if (length(b)<EPS) return geometry
  const axis = unit(b), parallel = scale(axis,dot(a,axis)), perpendicular = sub(a,parallel)
  const directed = o.type==='arrow' && p.directed
  const arc = p.angle && angleAt(a,b,offset,o.type==='line' && !p.directed,directed)
  if (arc && p.ref==null && length(b)<=1 && !directed) arc.room = length(a)
  const sum = add(a,b)
  return { ...geometry, b,offset,axis,parallel,perpendicular,arc,
    resultant: p.sum && directed && length(sum)>=EPS ? sum : null }
}

function distance(point,a,b) {
  const d = sub(b,a)
  const fraction = Math.max(0,Math.min(1,dot(sub(point,a),d)/(dot(d,d)||1)))
  return length(sub(point,add(a,scale(d,fraction))))
}

let measure
const cache = new WeakMap()
function layout(o) {
  const p = o.analysis, v = o.vector
  const keys = [o.w,o.h,o.angle,o.flipX,o.flipY,o.stroke,o.sw,o.arrowSize,o.force,v?.name,v?.over,
    p?.dx,p?.dy,p?.ox,p?.oy,p?.angle,p?.projection,p?.resolve,p?.sum,p?.guides,p?.labels,p?.directed]
  const old = cache.get(o)
  if (old && keys.every((key,i)=>key===old.keys[i])) return old
  const g = vectorGeometry(o)
  const { a,b,offset,parallel,perpendicular,resultant,arc } = g
  const parts = [], labels = [], reserved = []
  const stroke = Math.min(8,Math.max(2,o.sw*.8)), thin = Math.min(3,Math.max(1.4,o.sw*.42))
  let left = Math.min(0,a.x), right = Math.max(0,a.x)
  let top = Math.min(0,a.y), bottom = Math.max(0,a.y)
  function include(q,r=0) {
    left = Math.min(left,q.x-r)
    right = Math.max(right,q.x+r)
    top = Math.min(top,q.y-r)
    bottom = Math.max(bottom,q.y+r)
  }
  function line(from,to,color,width=thin,dash=false,pick=false) {
    if (length(sub(to,from))<EPS) return
    parts.push({from,to,color,width,dash,pick})
    include(from,width/2)
    include(to,width/2)
  }
  function arrow(to,color,head=true,dash=false) {
    const d = length(to)
    if (d<EPS) return
    const size = head ? Math.min(d*.45,Math.max((o.arrowSize||16)*.9,stroke*2.2,10)) : 0
    const u = unit(to), back = scale(u,d-size)
    line(origin,back,color,Math.min(stroke,d*.22),dash,!dash)
    if (!size) return
    const wing = scale(normal(u),size*.42)
    const l = add(back,wing), r = sub(back,wing)
    parts.push({tip:to,l,r,color,pick:!dash})
    include(to)
    include(l)
    include(r)
  }
  function square(q,u,v,size,color) {
    if (size<3) return
    const r = add(q,scale(u,size)), s = add(q,scale(v,size))
    const corner = add(r,scale(v,size))
    line(r,corner,color)
    line(corner,s,color)
  }
  const obstacles = [[origin,a]]
  if (b) obstacles.push([offset,add(offset,b)])
  const em = Math.min(36,20+o.sw*1.35)
  function label(name,suffix,q,dir,color,over=false,plain=false) {
    if (!name) return
    const [main,index] = symbolParts(name)
    const subscript = index+suffix
    const size = em*(plain ? .75 : suffix ? .84 : 1)
    function width(text,h) {
      if (!text) return 0
      if (typeof document==='undefined') return text.length*h*.7
      measure ??= document.createElement('canvas').getContext('2d')
      measure.font = font(h,plain)
      return measure.measureText(text).width
    }
    const baseWidth = width(main,size)
    const total = baseWidth + (subscript ? size*.06+width(subscript,.68*size) : 0)
    const w = total + size*.3, h = size*(1.1 + (over ? .30 : 0) + (subscript ? .24 : 0))
    // Try both sides of the ink. A name must stay clear of the tip,
    // adjacent projected shafts and any labels already placed.
    const start = Math.atan2(dir.y,dir.x)
    let place, best=Infinity
    const arcLabel = plain && arc?.sweep
    const candidates = arcLabel
      ? [0,15,32].flatMap(extra=>[.5,.33,.67,.24,.76].map(f=>{
        const e=direction(arc.start+arc.sweep*f)
        const distance=(Math.abs(arc.degrees-90)<1e-4 ? 25 : Math.min(47,arc.room*.32+10)) +
          Math.max(w,h)*.6+extra
        return { center:add(arc.center,scale(e,distance)), cost:Math.abs(.5-f)*4+extra*.08 }
      }))
      : [0,-.72,.72,-Math.PI/2,Math.PI/2,-2.25,2.25,Math.PI].map(rotate=>{
        const e = direction(start+rotate)
        const center = {x:q.x+e.x*(w/2+8+stroke), y:q.y+e.y*(h/2+7+stroke)}
        return { center, cost:Math.abs(rotate) }
      })
    for (const candidate of candidates) {
      const {center} = candidate
      const r={x:center.x-w/2,y:center.y-h/2,w,h}
      let cost = candidate.cost
      for (const o of reserved)
        if (r.x<o.x+o.w && r.x+r.w>o.x && r.y<o.y+o.h && r.y+r.h>o.y) cost+=40
      for (const [s,t] of obstacles) {
        const d = unit(sub(t,s))
        const extent = Math.abs(d.y)*w/2+Math.abs(d.x)*h/2
        if (distance(center,s,t)<extent+stroke) cost+=10
      }
      if (cost<best) { best=cost; place=r }
      if (!cost) break
    }
    reserved.push(place)
    include(place)
    include({x:place.x+w,y:place.y+h})
    labels.push({ ...place, size, baseWidth, over, main, subscript, plain, color })
  }

  if (b) {
    const coinitial = length(offset)<.5
    const u = unit(parallel), n = unit(perpendicular)
    const la = length(parallel), ln = length(perpendicular)
    const collinear = Math.abs(cross(unit(a),unit(b))) < 1e-6
    if ((p.resolve || p.projection) && la>=EPS && ln>=EPS) {
      if (p.guides) {
        line(parallel,a,palette.parallel,thin,true)
        if (p.resolve) line(perpendicular,a,palette.normal,thin,true)
        square(parallel,scale(u,-1),n,Math.min(13,la*.22,ln*.22),palette.parallel)
      }
      arrow(parallel,palette.parallel,o.type==='arrow')
      obstacles.push([origin,parallel])
      if (p.resolve) {
        arrow(perpendicular,palette.normal,o.type==='arrow')
        obstacles.push([origin,perpendicular])
      }
    }
    if (p.sum && p.directed && o.type==='arrow') {
      if (!coinitial) {
        arrow(b,palette.normal,true,true)
        obstacles.push([origin,b])
      }
      if (resultant) {
        if (p.guides && !collinear) {
          line(a,resultant,palette.sum,thin,true)
          line(b,resultant,palette.sum,thin,true)
        }
        arrow(resultant,palette.sum)
        obstacles.push([origin,resultant])
      }
    }
    if (arc) {
      const {center,u,v,start,sweep,room,degrees} = arc
      const rightAngle = Math.abs(degrees-90)<1e-4
      const size = Math.min(rightAngle ? 16 : 39,Math.max(6,room*.32))
      // Extend an angle arm just enough to meet the arc when the original
      // segment is on a different line or faces the opposite direction.
      for (const [ray,from,to] of [[u,origin,a],[v,offset,add(offset,b)]]) {
        const tip = add(center,scale(ray,size+10))
        if (distance(tip,from,to)>1 && !(ray===v && p.sum && dot(v,b)>0))
          line(center,tip,palette.angle,thin,true)
      }
      if (rightAngle) square(center,u,v,size,palette.angle)
      else if (Math.abs(sweep)>.003) {
        parts.push({center,start,sweep,size,color:palette.angle,width:thin,pick:true})
        include(center,size+thin)
      }
    }
  }

  for (const item of parts) if (item.dash) obstacles.push([item.from,item.to])
  if (o.force) {
    const r = forceBounds(o)
    reserved.push({ ...r, x:r.x-o.x-(o.w-a.x)/2, y:r.y-o.y-(o.h-a.y)/2 })
  }
  if (v?.name) label(v.name,'',a,unit(a),o.stroke,v.over)
  if (b) {
    const name = o.force ?? v?.name ?? 'a'
    if (arc) {
      const ray = normal(arc.u)
      const radius = 15
      label(+(arc.degrees.toFixed(1))+'°','',add(arc.center,scale(ray,radius)),ray,palette.angle,false,true)
    }
    if (p.labels && (p.resolve || p.projection) && length(parallel)>=EPS && length(perpendicular)>=EPS) {
      label(name,'∥',parallel,unit(parallel),palette.parallel,v?.over)
      if (p.resolve) label(name,'⊥',perpendicular,unit(perpendicular),palette.normal,v?.over)
    }
    if (resultant && p.labels) label(o.force != null ? 'F_合' : 'R','',resultant,unit(resultant),palette.sum,v?.over)
  }
  const record = { keys, ...g, parts,labels,left,right,top,bottom }
  cache.set(o,record)
  return record
}

export function vectorBounds(o) {
  const {a,left,right,top,bottom} = layout(o)
  let x = o.x + (o.w-a.x)/2 + left, y = o.y+(o.h-a.y)/2+top
  let r=x+right-left, b=y+bottom-top
  if (o.force!=null) {
    const f=forceBounds(o)
    x=Math.min(x,f.x)
    y=Math.min(y,f.y)
    r=Math.max(r,f.x+f.w)
    b=Math.max(b,f.y+f.h)
  }
  return {x,y,w:r-x,h:b-y}
}

export function vectorClipMargin(o) {
  const {a,left,right,top,bottom}=layout(o)
  return Math.hypot(Math.max(right-a.x/2,a.x/2-left),Math.max(bottom-a.y/2,a.y/2-top))
}

export function hitVector(o,x,y,radius) {
  const {a,b,offset,rad,parts,labels}=layout(o)
  const dx=x-o.w/2, dy=y-o.h/2
  const q={x:dx*Math.cos(rad)-dy*Math.sin(rad)+a.x/2,y:dx*Math.sin(rad)+dy*Math.cos(rad)+a.y/2}
  // A projected segment can coincide exactly with the reference line.
  // Leave the reference selectable there and never pick construction dashes.
  if (b && distance(q,offset,add(offset,b))<=radius) return false
  if (labels.some(r=>q.x>=r.x && q.x<=r.x+r.w && q.y>=r.y && q.y<=r.y+r.h)) return true
  return parts.some(item=>{
    if (!item.pick) return false
    if (item.from) return distance(q,item.from,item.to)<=Math.max(item.width/2,radius)
    if (item.tip) {
      const v=sub(item.tip,scale(add(item.l,item.r),.5))
      const d=sub(item.tip,q), t=dot(d,unit(v))
      return t>=0 && t<=length(v) && Math.abs(cross(d,unit(v)))<=.42*t
    }
    const d=sub(q,item.center)
    if (Math.abs(length(d)-item.size)>radius) return false
    const angle=Math.atan2(d.y,d.x)-item.start
    const delta=Math.atan2(Math.sin(angle),Math.cos(angle))
    return delta*item.sweep>=0 && Math.abs(delta)<=Math.abs(item.sweep)
  })
}

export function drawVector(ctx,o) {
  const {a,rad,parts,labels}=layout(o)
  ctx.save()
  ctx.translate(o.w/2,o.h/2)
  ctx.rotate(-rad)
  ctx.translate(-a.x/2,-a.y/2)
  for (const item of parts) {
    ctx.beginPath()
    ctx.setLineDash(item.dash ? [6,5] : [])
    if (item.tip) {
      ctx.moveTo(item.tip.x,item.tip.y)
      ctx.lineTo(item.l.x,item.l.y)
      ctx.lineTo(item.r.x,item.r.y)
      ctx.closePath()
      ctx.fillStyle=item.color
      ctx.fill()
    } else {
      if (item.from) {
        ctx.moveTo(item.from.x,item.from.y)
        ctx.lineTo(item.to.x,item.to.y)
      } else ctx.arc(item.center.x,item.center.y,item.size,item.start,item.start+item.sweep,item.sweep<0)
      ctx.strokeStyle=item.color
      ctx.lineWidth=item.width
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  ctx.textAlign='left'
  ctx.textBaseline='alphabetic'
  for (const {x,y,size,baseWidth,over,main,subscript,plain,color} of labels) {
    const l=x+size*.13, baseline=y+size*(over ? 1.15 : .87)
    ctx.fillStyle=color
    ctx.font=font(size,plain)
    ctx.fillText(main,l,baseline)
    if (subscript) {
      ctx.font=font(size*.68)
      ctx.fillText(subscript,l+baseWidth+size*.06,baseline+size*.22)
    }
    if (over) {
      const right=l+Math.max(baseWidth,size*.56), h=y+size*.15
      ctx.strokeStyle=color
      ctx.lineWidth=Math.max(1.35,size*.07)
      ctx.beginPath()
      ctx.moveTo(l,h)
      ctx.lineTo(right,h)
      ctx.lineTo(right-size*.2,h-size*.13)
      ctx.moveTo(right,h)
      ctx.lineTo(right-size*.2,h+size*.13)
      ctx.stroke()
    }
  }
  ctx.restore()
}
