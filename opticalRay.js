import { along, diff, norm } from './mechanics.js'

// Keep the shaft intact on both sides of the arrow. Stagger opposing
// arrows near normal incidence so a returning ray remains distinguishable.
export function opticalRay(g,origin,end,color,incoming=false,stagger=false,shared=false) {
  const v = diff(end,origin), length = norm(v)
  if (!length) return
  if (!shared) g.line(origin.x,origin.y,end.x,end.y,{color})
  const unit = {x:v.x/length,y:v.y/length}
  const axis = {x:-unit.y,y:unit.x}
  const mid = along(origin,unit,length*(stagger ? (incoming ? .68 : .35) : .55))
  const size = Math.min(9,length*.085), sign = incoming ? -1 : 1
  const base = along(mid,unit,-sign*size)
  g.polygon([along(mid,unit,sign*size),along(base,axis,size*.8),along(base,axis,-size*.8)],
    {dash:'solid',color,fill:color,width:1})
}
