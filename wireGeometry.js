// Keep bindings on the two existing connector endpoints. The middle run is
// positioned between them, plus an optional manual offset in drawing units.
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
const other = axis => axis === 'x' ? 'y' : 'x'
const clamp = (v,min,max) => Math.max(min,Math.min(max,v))

export function wirePoints(o) {
  const {axis,bend=.5,shift=0} = o.wire
  const a = {x:o.flipX?o.w:0,y:!!o.flipX!==!!o.flipY?o.h:0}
  const b = {x:o.w-a.x,y:o.h-a.y}
  // setEnds keeps a minimum box dimension for a perfectly straight line.
  if (o.w<=.01) a.x=b.x=o.w/2
  if (o.h<=.01) a.y=b.y=o.h/2
  const at = a[axis]+(b[axis]-a[axis])*bend+shift
  return [a,{...a,[axis]:at},{...b,[axis]:at},b]
}

function world(o,q) {
  const t = o.angle*Math.PI/180, c = Math.cos(t), s = Math.sin(t)
  const x = q.x-o.w/2, y = q.y-o.h/2
  return {x:o.x+o.w/2+x*c-y*s,y:o.y+o.h/2+x*s+y*c}
}

export function wireBounds(o) {
  const points = wirePoints(o).map(q=>world(o,q))
  const xs = points.map(q=>q.x), ys = points.map(q=>q.y)
  const x=Math.min(...xs), y=Math.min(...ys)
  return {x,y,w:Math.max(.01,Math.max(...xs)-x),h:Math.max(.01,Math.max(...ys)-y)}
}

export function wirePath(o) {
  const points=wirePoints(o), path=new Path2D()
  for (const p of points) path.lineTo(p.x,p.y)
  if (!o.wire.direction) return {path}
  let a,b,len=0
  for (let i=1;i<points.length;i++) {
    const d=dist(points[i-1],points[i])
    if (d>len) { a=points[i-1]; b=points[i]; len=d }
  }
  if (len<.01) return {path}
  const size=Math.min(len*.8,Math.max(12,o.sw*4.6))
  const x=(a.x+b.x)/2, y=(a.y+b.y)/2
  const dx=(b.x-a.x)*size*o.wire.direction/len, dy=(b.y-a.y)*size*o.wire.direction/len
  const head=new Path2D()
  head.moveTo(x+dx*.5,y+dy*.5)
  head.lineTo(x-dx*.5-dy*.42,y-dy*.5+dx*.42)
  head.lineTo(x-dx*.5+dy*.42,y-dy*.5-dx*.42)
  head.closePath()
  return {path,head}
}

// A straight run can also be pulled sideways, introducing two elbows. For
// an L both legs have handles. Keep fixed leads when dragging a U or Z.
export function wireGrips(o) {
  const [a,p,q,b] = wirePoints(o)
  const result=[]
  function add(l,r,id) {
    if (dist(l,r)<.01) return
    result.push({...world(o,{x:(l.x+r.x)/2,y:(l.y+r.y)/2}),id,label:'移动线段'})
  }
  const {axis} = o.wire
  if (dist(p,q)<.01) add(a,b,other(axis))
  else {
    add(p,q,axis)
    if (dist(a,p)<.01) add(q,b,other(axis))
    if (dist(q,b)<.01) add(a,p,other(axis))
  }
  return result
}

// On an attached lead, dragging the movable run itself is equivalent to
// pulling its grip. Keep ordinary move and Ctrl-drag for free wires.
export function wireRunAt(o,p,tolerance) {
  const t=o.angle*Math.PI/180, c=Math.cos(t), s=Math.sin(t)
  const [a,,,b]=wirePoints(o)
  return wireGrips(o).find(g=>{
    const dx=p.x-g.x,dy=p.y-g.y
    const x=c*dx+s*dy, y=c*dy-s*dx
    return g.id==='x' ? Math.abs(x)<=tolerance && Math.abs(y)<=Math.abs(a.y-b.y)/2+tolerance
      : Math.abs(y)<=tolerance && Math.abs(x)<=Math.abs(a.x-b.x)/2+tolerance
  })
}

export function bendWire(o,axis,target,snap) {
  const [a,,,b]=wirePoints(o), t=o.angle*Math.PI/180
  const dx=target.x-o.x-o.w/2,dy=target.y-o.y-o.h/2
  let at=axis==='x'?o.w/2+dx*Math.cos(t)+dy*Math.sin(t):o.h/2+dy*Math.cos(t)-dx*Math.sin(t)
  const span=b[axis]-a[axis]
  for (const pos of [a[axis],b[axis],(a[axis]+b[axis])/2]) {
    if (Math.abs(at-pos)<snap) { at=pos; break }
  }
  const bend=span?clamp((at-a[axis])/span,0,1):.5
  const shift=clamp(at-a[axis]-span*bend,-1e7,1e7)
  return {...o,wire:{...o.wire,axis,bend,shift}}
}

// Choose terminal exit axes in the board frame, including rotated meters.
export function routeWire(o,objects) {
  function terminal(link) {
    if (!link || link.site==='center') return
    const part=objects.find(v=>v.id===link.id)
    if (!part) return
    let angle=part.angle+({w:180,e:0,n:-90,s:90}[link.site]??0)
    angle=(angle-o.angle)*Math.PI/180
    const x=Math.cos(angle),y=Math.sin(angle)
    const size=Math.hypot(part.w,part.h)/2
    return Math.abs(x)>Math.abs(y)?{axis:'x',sign:Math.sign(x),size}:{axis:'y',sign:Math.sign(y),size}
  }
  const first=terminal(o.startLink), last=terminal(o.endLink)
  const axis=first?.axis || last?.axis || (o.w>=o.h?'x':'y')
  const wire={axis}
  if (first && last) {
    // With both posts facing outward a midpoint bend would run back
    // through both symbols. Route the return leg outside the pair instead.
    const [a,,,b]=wirePoints(o)
    if (first.axis===last.axis && first.sign!==last.sign && (b[axis]-a[axis])*first.sign<0) {
      return {axis:other(axis),bend:.5,shift:Math.max(first.size,last.size)+Math.abs(b[other(axis)]-a[other(axis)])/2+24}
    }
    if (first.axis!==last.axis) wire.bend=1
    else if (first.sign===last.sign) {
      wire.bend=(b[axis]-a[axis])*first.sign>0?1:0
      wire.shift=first.sign*28
    }
  }
  return wire
}
