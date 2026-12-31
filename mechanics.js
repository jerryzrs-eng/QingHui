// Model-local distances scale with the reference frame. Angles are measured
// counterclockwise from the positive x-axis, even in Canvas coordinates.
export const rad = Math.PI / 180
export const wrap = a => ((a + 180) % 360 + 360) % 360 - 180
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
export const round = v => Math.round(v * 100) / 100
export const reading = v => String(Math.abs(v) < .1 && v !== 0 ? Number(v.toPrecision(2)) : round(v))
export const dir = a => ({ x: Math.cos(a * rad), y: -Math.sin(a * rad) })
export const along = (a, v, d) => ({ x: a.x + d * v.x, y: a.y + d * v.y })
export const diff = (a, b) => ({ x: a.x - b.x, y: a.y - b.y })
export const dot = (a, b) => a.x * b.x + a.y * b.y
export const norm = a => Math.hypot(a.x, a.y)
export const angle = a => Math.atan2(-a.y, a.x) / rad
export const port = (key, at) => [key, at.x, at.y]
export const handle = (id, at, label, kind = 'length') => ({ ...at, id, label, kind })
export const range = (key, label, min, max, group = '参数', unit = '', step = 1) =>
  ({ type: 'range', key, label, min, max, group, unit, step })
export const check = (key, label, group = '显示') => ({ key, label, group, type: 'check' })
export const show = labels => Object.entries(labels).map(([key,label]) => check(key,label))
export const flags = (raw, labels, defaults = {}) => Object.fromEntries(
  Object.keys(labels).map(key => [key, typeof raw?.[key] === 'boolean' ? raw[key] : !!defaults[key]]))
export const reader = raw => (key, fallback, min = -1e6, max = 1e6) =>
  clamp(Number.isFinite(raw?.[key]) ? raw[key] : fallback, min, max)
export const ratios = [0.5, 2/3, .75, 1, 4/3, 1.5, 2]
export const divisions = [0, 20, 25, 100/3, 40, 50, 60, 200/3, 75, 80, 100]
const angles = [0,15,30,37,45,53,60,75,90,105,120,127,135,143,150,165,180]
export function magnet(n, snap, values, tolerance = 1.6) {
  if (snap) {
    const nearest = values.reduce((a,b) => Math.abs(n-a) < Math.abs(n-b) ? a : b)
    if (Math.abs(n-nearest) <= tolerance) return { value: nearest, snapped: true }
  }
  return { value: n, snapped: false }
}
export function direction(n, snap, relative = []) {
  const sign = n < 0 ? -1 : 1
  return magnet(n, snap, [...relative, ...angles.map(a => a*sign)], 2)
}
export function feedback(physics, label, value, result, unit = '') {
  const limit = Math.abs(result.value - value) > 1e-6
  return { physics, hint: label + ' ' + round(value) + unit + (limit ? ' · 已到限位' : ''),
    snapped: !limit && result.snapped }
}
export function palette(o) {
  const rgb = parseInt(o.stroke?.slice(1), 16)
  return (rgb >> 16)*.3 + ((rgb >> 8)&255)*.59 + (rgb&255)*.11 > 140
    ? ['#ffcc63','#62d4ff','#65e2b2','#ff959e','#cbb1ff']
    : ['#aa5000','#0066b5','#007956','#c33443','#7346c0']
}
export function tools(o, g) {
  const thin = Math.max(1, (o.sw || 2)*.55)
  const dashed = { width: thin, dash: 'dash', alpha: .68 }
  const line = (a,b,style) => g.line(a.x,a.y,b.x,b.y,style)
  const text = (p,label,style) => g.text(p.x,p.y,label,style)
  const mark = (p, color = o.stroke) => g.circle(p.x,p.y,3,{ color, fill: color, dash:'solid', width:1 })
  const labels = []
  // Test possible label locations against finite segments, including the
  // extensions of a force. Keep labels upright after whole-model rotation.
  function caption(choices,label,color,segments) {
    const half = Math.max(14,label.length*5.3), high = 12
    const axis = dir(o.angle || 0), vertical = dir((o.angle || 0)-90)
    let best, score = Infinity
    for (const at of choices) {
      let cost = labels.some(q => Math.abs(dot(diff(at,q),axis)) < q.half+half &&
        Math.abs(dot(diff(at,q),vertical)) < 2*high) ? 10 : 0
      for (const [a,b] of segments) {
        const v = diff(b,a), delta = diff(at,a)
        // Intersect the segment's two parameter intervals in label space.
        // A long caption can cross an oblique edge far from its center.
        let lo = 0, hi = 1
        for (const [basis,margin] of [[axis,half],[vertical,high]]) {
          const start = dot(delta,basis), step = dot(v,basis)
          if (Math.abs(step) < 1e-9) {
            if (Math.abs(start) > margin) { hi = -1; break }
          } else {
            const s = (start-margin)/step, t = (start+margin)/step
            lo = Math.max(lo,Math.min(s,t))
            hi = Math.min(hi,Math.max(s,t))
          }
        }
        if (lo <= hi) cost++
      }
      if (cost < score) { best = at; score = cost }
      if (!score) break
    }
    labels.push({...best,half})
    text(best,label,{color})
  }
  function arrow(a,b,color,label,segments = [],style = {}) {
    const v = diff(b,a), n = norm(v)
    if (n < 1e-6) return
    g.arrow(a.x,a.y,b.x,b.y,{ color, dash:'solid', ...style })
    if (!label) return
    const u = { x:v.x/n, y:v.y/n }
    const side = {x:u.y,y:-u.x}
    const options = [along(b,u,20)]
    for (const d of [19,32,46]) {
      for (const sign of [1,-1]) options.push(along(along(b,u,8),side,sign*d))
      options.push(along(b,u,20+d))
    }
    caption(options,label,color,segments)
  }
  return { thin, dashed, line, text, dot:mark, arrow, caption }
}
