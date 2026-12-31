// Wave count is a view of ω on the current uncut interval, never a second
// stored coefficient. A negative frequency keeps its direction when edited.
const turn = type => type==='fnTan' ? Math.PI : 2*Math.PI

export function waveCount(type, p) {
  return (p.end-p.start)*Math.abs(p.w)/turn(type)
}

export function waveField(type,p) {
  if (!['fnSin','fnCos','fnTan'].includes(type) || !(p.end>p.start)) return
  const limit = Math.min(1000,128*Math.PI/(p.xMax-p.xMin))
  const max = (p.end-p.start)*limit/turn(type)
  const value = waveCount(type,p)
  const step = max<1 ? 10**Math.floor(Math.log10(max/4)) : .25
  return { key:'cycles', label:'波数', value, step, min:Math.min(value,step),
    max:Math.min(max,Math.max(8,Math.ceil(value))), limit:max }
}

export function waveFrequency(type,p,count) {
  const field = waveField(type,p)
  if (!field || !Number.isFinite(count) || count<=0) throw Error('波数应大于 0')
  if (count>field.limit*(1+1e-12)) throw Error('波数过多，请扩大截断区间或减少波数')
  const w = count*turn(type)/(p.end-p.start)
  return Math.sign(p.w)*Math.min(1000,w)
}
