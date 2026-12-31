import { make, uid, center, rotate } from './model.js'
import { setEnds } from './connections.js'
import { wirePoints } from './wireGeometry.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const cross=(a,b)=>a.x*b.y-a.y*b.x
const diff=(a,b)=>({x:a.x-b.x,y:a.y-b.y})
const along=(a,v,t)=>({x:a.x+v.x*t,y:a.y+v.y*t})

function nearSegments(objects,p,radius,skip) {
  const hits=[]
  for (const o of objects) {
    if (!o.wire || o.id===skip || o.locked || o.hidden || o.cuts?.length || o.groups.length) continue
    const points=wirePoints(o).map(q=>rotate({x:o.x+q.x,y:o.y+q.y},center(o),o.angle))
    for (let i=0;i<3;i++) {
      const a=points[i], b=points[i+1], v=diff(b,a), len2=v.x*v.x+v.y*v.y
      if (len2<.00001) continue
      const t=Math.max(0,Math.min(1,((p.x-a.x)*v.x+(p.y-a.y)*v.y)/len2))
      const point=along(a,v,t), d=distance(point,p)
      if (d>radius || (o.startLink && distance(point,points[0])<.02) ||
          (o.endLink && distance(point,points[3])<.02)) continue
      hits.push({o,points,i,a,v,point,d})
    }
  }
  return hits.sort((a,b)=>a.d-b.d)
}

// Only the explicit junction tap joins crossing paths. A new lead ending
// near two wires attaches to just one; crossing through never creates links.
export function wireFoot(objects,p,radius,skip,intersection=false) {
  const hits=nearSegments(objects,p,radius,skip)
  const first=hits[0]
  if (!first) return
  if (intersection) {
    let best=radius, point
    for (const h of hits) {
      const det=cross(first.v,h.v)
      if (h.o===first.o || Math.abs(det)<1e-8) continue
      const delta=diff(h.a,first.a)
      const t=cross(delta,h.v)/det, u=cross(delta,first.v)/det
      if (t<0 || t>1 || u<0 || u>1) continue
      const q=along(first.a,first.v,t)
      if (distance(q,p)<=best) { best=distance(q,p); point=q }
    }
    if (point) return point
  }
  return first.point
}

// Split in the original lead's local frame. Retain its far links, style and
// bend, even if it was dragged outside its original endpoint rectangle.
function splitAt(hit,point,node) {
  const {o,points,i}=hit
  const link={id:node.id,site:'center'}
  const atStart=distance(point,points[0])<.02, atEnd=distance(point,points[3])<.02
  if (atStart || atEnd) return [{...o,[atStart?'startLink':'endLink']:link}]
  function part(first) {
    const next={...o,wire:{...o.wire}}
    const a=first?points[0]:point, b=first?point:points[3]
    if (first) next.endLink=link
    else { next.id=uid(); next.startLink=link }
    setEnds(next,a,b)
    const axis=o.wire.axis
    const value=q=>rotate(q,center(o),-o.angle)[axis]
    const pos=value((first && i===0)||(!first && i===2)?point:points[1])
    const span=value(b)-value(a)
    const bend=Math.abs(span)<.01 ? .5 : Math.max(0,Math.min(1,(pos-value(a))/span))
    next.wire.bend=bend
    next.wire.shift=pos-value(a)-bend*span
    return next
  }
  return [part(true),part(false)]
}

export function addJunction(board,point,wire,z,all) {
  const found=board.objects.find(o=>o.junction && !o.hidden && !o.locked && distance(center(o),point)*z<3)
  const hits=new Map()
  for (const hit of nearSegments(board.objects,point,.02,wire.id)) {
    if (!hits.has(hit.o)) hits.set(hit.o,hit)
    if (!all) break
  }
  if (!hits.size && !all) return found
  if (board.objects.length+hits.size+1>50000) return
  const r=Math.max(5/z,wire.sw*1.7)
  const node=found || make('ellipse',point.x-r,point.y-r,2*r,2*r,
    {junction:true,fill:wire.stroke,stroke:wire.stroke,sw:0})
  board.objects=board.objects.flatMap(o=>hits.has(o)?splitAt(hits.get(o),point,node):[o])
  if (!found) board.objects.push(node)
  return node
}
