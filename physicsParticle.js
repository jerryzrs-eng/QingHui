import { reader, range, check, round, reading, palette, handle } from './mechanics.js'

// The numeric controls use the units printed beside them. Convert to SI in
// one place so that a particle can be compared between the two experiments.
export function particleParams(raw) {
  const n = reader(raw)
  return {
    position:round(n('position',0,0,100)), speed:round(n('speed',1,.2,5)),
    ratio:round(n('ratio',1,.1,10)), negative:raw?.negative === true,
  }
}

export function particleSI(p) {
  return { speed:p.speed*1e5, specificCharge:(p.negative ? -1 : 1)*p.ratio*1e6 }
}

const stops = [['start','入射',0],['half','中途',50],['end','终点',100]]
export function particleFields(o) {
  return [
    range('position','运动进度',0,100,'参数','%'),
    {type:'actions',group:'参数',active:stops.find(([, ,v])=>v===o.physics.position)?.[0],options:stops},
    range('speed','入射速率',.2,5,'参数',' ×10⁵ m/s',.1),
    range('ratio','比荷大小',.1,10,'参数',' ×10⁶ C/kg',.1),
    check('negative','负电荷','参数'),
  ]
}

export function particleStops(key,value) {
  const stop = stops.find(([id])=>id===key)
  return stop ? {position:stop[2]} : {[key]:value}
}

export const particleHandle = (o,at) =>
  handle('position',at,'运动进度',o.physics.negative ? 'negative' : 'positive')

export function measured(n,digits) {
  const text = digits ? String(Number(n.toFixed(digits))) : reading(n)
  return (Math.abs(Number(text)-n)<1e-9 ? '= ' : '≈ ')+text
}

export function particlePoint(o,g,at) {
  const colors = palette(o), negative = o.physics.negative
  const color = negative ? colors[1] : colors[3]
  const r = Math.min(13,Math.max(5,o.h*.044))
  g.circle(at.x,at.y,r,{color,fill:color,width:1,dash:'solid'})
  // Use upright glyphs even when the apparatus is rotated.
  g.text(at.x,at.y,negative ? '−' : '+',{color:colors[0]==='#ffcc63' ? '#101c2b' : '#ffffff',size:1.85*r})
}
