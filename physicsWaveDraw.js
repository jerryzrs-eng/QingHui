import { clamp, palette, reading, tools } from './mechanics.js'
import { waveGeometry } from './physicsTravelingWave.js'

// Fixed axes keep the same scales when comparing two different wavelengths
// or periods. The two gold markers always represent the same event (x,t).
export function drawWave(o,g) {
  const p = o.physics, {w,h} = o
  const a = waveGeometry(o), [gold,blue,green,red,violet] = palette(o)
  const {thin,dashed} = tools(o,g)
  const size = clamp(h*.05,10,19), tick = size*.24
  const plain = {width:thin,dash:'solid'}, axis = {...plain,head:size*.65,alpha:.86}
  const label = (x,y,value,color=o.stroke,k=1) => g.text(x,y,value,{size:size*k,color})
  const start = w*.1, width = w*.8, scale = h*.03

  function plot(spatial) {
    const baseline = h*(spatial ? .25 : .75), heading = baseline-.211*h
    const max = spatial ? 8 : 4, coord = u => start+u*width/max
    const color = spatial ? blue : green, current = spatial ? a.point : a.clock
    const shown = spatial ? p.showSpace : p.showTime
    const title = spatial ? '波形图    t = '+p.time+' s' : '振动图    x = '+p.x+' m'
    label(.38*w,heading,title,color,1.05)
    label(.074*w,heading,'y / cm',o.stroke,.9)
    label(.956*w,baseline,spatial ? 'x / m' : 't / s',color,.96)
    g.arrow(start,baseline+.158*h,start,baseline-.17*h,axis)
    g.arrow(start,baseline,w*.917,baseline,axis)
    for (const value of [-4,4]) {
      const y = baseline-value*scale
      g.line(start-tick,y,start,y,plain)
      label(start-size*1.04,y,value>0 ? '4' : '−4',o.stroke,.85)
    }
    for (let i=0;i<=4;i++) {
      const x = coord(i*max/4)
      if (i) {
        g.line(x,baseline,x,baseline+tick,plain)
        g.line(x,baseline-.15*h,x,baseline+.158*h,{...plain,width:1,alpha:.14})
      }
      label(x,baseline+.19*h,String(i*max/4),o.stroke,.85)
    }

    function trace(sample,style) {
      const cycles = max/(spatial ? p.wavelength : p.period)
      const count = Math.max(128,Math.ceil(cycles*80))
      g.polyline(Array.from({length:count+1},(_,i)=>{
        const u = max*i/count
        return {x:coord(u),y:baseline-sample(u)*scale}
      }),style)
    }
    if (spatial && p.showDirection) {
      const left = p.mode==='left'
      g.arrow(w*(left ? .91 : .78),heading,w*(left ? .78 : .91),heading,
        {color:blue,width:Math.max(2,thin),head:size*.7,dash:'solid'})
    }
    if (spatial && shown && p.showInitial) {
      trace(a.initial,{...dashed,color:violet})
      g.line(.595*w,heading,.645*w,heading,{...dashed,color:violet})
      label(w*.694,heading,'t = 0',violet,.85)
    }
    if (!shown) return
    if (p.showGuides) {
      g.line(current.x,baseline-.15*h,current.x,baseline+.158*h,{...dashed,color:gold})
      g.line(start,current.y,current.x,current.y,{...dashed,color:gold})
    }
    trace(spatial ? a.space : a.history,{color})
    if (spatial && p.showVelocity && a.velocity) {
      // Keep the arrow inside the plot near extrema, where it would
      // otherwise cover the caption or the tick labels.
      const dy = -Math.sign(a.velocity), length = h*.117
      const to = baseline+dy*.158*h
      const end = dy>0 ? Math.min(current.y+length,to) : Math.max(current.y-length,to)
      const x = current.x+(p.x>7.5 ? -1 : 1)*size*.87
      g.arrow(x,end-dy*length,x,end,{color:red,width:Math.max(2,thin*1.5),head:size*.7,dash:'solid'})
    }
    g.circle(current.x,current.y,size*.43,{color:gold,fill:gold,width:1,dash:'solid'})
  }
  plot(true)
  plot(false)
  if (p.showValues) {
    const direction = a.velocity>0 ? '向上' : a.velocity<0 ? '向下' : '瞬时静止'
    g.readings('位移 '+reading(a.y)+' cm    质点'+direction+'    速率 '+reading(Math.abs(a.velocity))+' cm/s',
      '波长 '+p.wavelength+' m    周期 '+p.period+' s    波速 '+reading(a.speed)+' m/s')
  }
}
