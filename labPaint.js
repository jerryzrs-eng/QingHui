import { axisFontSize, axisLabels } from './curveAxes.js'
import { curvePath } from './curves.js'
import { plotOrigin } from './plot.js'
import { cachedFit, labEquation } from './labFit.js'
import { maxRows } from './labParse.js'

const limit = 100000
const valid = v => Number.isFinite(v) && Math.abs(v) <= limit
const observations = points => points.slice(0, maxRows)
  .filter(p => Array.isArray(p) && p.length === 2 && valid(p[0]) && valid(p[1]))

function extent(values) {
  if (!values.length) return [-1, 1]
  const low = Math.min(...values), high = Math.max(...values)
  // Include a nearby origin, but retain detail for short samples far from zero.
  const span = high - low || Math.abs(low) / 2 || 2
  const margin = Math.max(.002, span * .1)
  const step = 10 ** Math.floor(Math.log10(margin))
  let from = Math.floor((low - margin) / step) * step
  // Leave room by the positive arrowheads for the quantity and its unit.
  let to = Math.ceil((high + margin * 1.6) / step) * step
  if (low <= span) from = Math.min(from, 0)
  if (-high <= span) to = Math.max(to, 0)
  return [Math.max(-limit, +from.toPrecision(12)), Math.min(limit, +to.toPrecision(12))]
}

export function labRange(points) {
  const rows = observations(points)
  const [xMin, xMax] = extent(rows.map(p => p[0]))
  const [yMin, yMax] = extent(rows.map(p => p[1]))
  return { xMin, xMax, yMin, yMax }
}

function path(o, nodes) {
  return curvePath({ type:'fnPolyline', w:o.w, h:o.h, plot:{ ...o.plot, nodes } })
}

function fitPath(o, fit, points) {
  const { w, h, plot } = o
  const { xMin, xMax } = plot
  const [a,b] = fit.coeffs
  if (fit.kind === 'inverse') {
    // Use the graph renderer's analytic clipping on both sides of the pole.
    // A zero numerator still excludes x = 0. Avoid evaluating 0/0 there.
    const pieces = a ? [{ type:'fnReciprocal', plot:{ a, h:0, k:0, start:xMin, end:xMax } }] : [
      { type:'fnLinear', plot:{ a:0, b:0, start:xMin, end:0 } },
      { type:'fnLinear', plot:{ a:0, b:0, start:0, end:xMax } },
    ]
    return curvePath({ type:'fnPiecewise', w, h, plot:{ ...plot, pieces } })
  }
  let left = xMin, right = xMax, steps = 1
  if (fit.kind === 'sine') {
    // A short recording may cover only a tiny fraction of a manually edited
    // window. Never draw a low-frequency alias over thousands of periods.
    if ((right-left)*b > 256*Math.PI) {
      const xs = points.map(p => p[0])
      left = Math.max(left, Math.min(...xs))
      right = Math.min(right, Math.max(...xs))
      if (!(left < right)) return null
    }
    steps = Math.ceil(Math.min(4096, Math.max(64, w, 32*(right-left)*b/(2*Math.PI))))
  } else if (fit.kind === 'quadratic' && a) {
    steps = Math.ceil(Math.min(2048, Math.max(64, w)))
  }
  // Evaluate in the fit's centred frame rather than expanding the polynomial.
  const nodes = []
  const vertex = fit.kind === 'quadratic' && a ? -b/(2*a) : NaN
  for (let i=0; i<=steps; i++) {
    const x = i === steps ? right : left + (right-left)*i/steps
    if (i && nodes.at(-1)[0] < vertex && vertex < x) nodes.push([vertex, fit.at(vertex)])
    nodes.push([x, fit.at(x)])
  }
  return nodes.every(p => Number.isFinite(p[1])) ? path(o, nodes) : null
}

// A plot is replaced on edit. Reuse its local paths while moving, zooming,
// printing or testing for a hit; no extra canvas is needed per experiment.
const layouts = new WeakMap()
function layout(ctx, o, fit) {
  const { w, h, plot } = o
  const { xMin, xMax, yMin, yMax, lab } = plot
  if (!Array.isArray(lab?.points) || !lab.points.length) return
  const cached = layouts.get(plot)
  if (cached && cached.w === w && cached.h === h && cached.sw === o.sw && cached.lab === lab &&
      (fit === undefined || fit === cached.fit)) return cached
  const rows = observations(lab.points)
  if (fit === undefined) {
    // A malformed or degenerate import must not prevent the page opening.
    try { fit = cachedFit(lab) } catch { fit = null }
  }
  const dots = rows.filter(([x,y]) => x >= xMin && x <= xMax && y >= yMin && y <= yMax)
    .map(([x,y]) => [(x-xMin)*w/(xMax-xMin), (yMax-y)*h/(yMax-yMin)])
  const size = axisFontSize(w,h)
  const spacing = Math.sqrt(w*h/Math.max(1, dots.length))
  const item = {
    w, h, sw:o.sw, lab, fit, dots,
    radius:Math.min(Math.max(3.5, size*.29), Math.max(2.5, spacing*.17)),
    connect:lab.connect && rows.length > 1 ? path(o, rows) : null,
    line:fit && rows.length ? fitPath(o, fit, rows) : null,
    width:Math.max(2.5, size*.16),
  }
  if (item.line && lab.equation && size >= 7) item.key = legend(ctx, o, item, size)
  layouts.set(plot, item)
  return item
}

const font = size => size + 'px "Segoe UI", "Microsoft YaHei", sans-serif'
function legend(ctx, o, { w, h, lab, fit, dots, radius, line, connect }, base) {
  const equation = labEquation(fit, lab.xName, lab.yName)
  const units = [lab.xUnit && (lab.xName || 'x') + ' (' + lab.xUnit + ')',
    lab.yUnit && (lab.yName || 'y') + ' (' + lab.yUnit + ')'].filter(Boolean).join('    ')
  const origin = plotOrigin(o), labels = axisLabels(o)
  ctx.save()
  ctx.resetTransform()
  ctx.setLineDash([])
  let best = Infinity, key
  // Try the corners and edges first, then fit the legend into a gap in the
  // graph. A smaller equation is better than obscuring measurements.
  const positions = [0, 1, .5, .15, .85, .25, .75, .4, .6, .32, .68]
  place: for (const scale of [1, .83, .68]) {
    const size = Math.max(Math.min(base, 10), base*scale)
    const pad = size*.48, height = size*(units ? 2.8 : 1.8)
    ctx.font = font(size)
    let width = ctx.measureText(equation).width
    ctx.font = font(.82*size)
    if (units) width = Math.max(width, ctx.measureText(units).width)
    width = Math.min(width + 2*pad, w - 2*pad)
    ctx.lineWidth = height
    for (const v of positions) for (const u of positions) {
      const x = pad + u*(w - width - 2*pad), y = pad + v*(h - height - 2*pad)
      const right = x + width, bottom = y + height
      let score = 0
      if (o.plot.axes && ((origin.x >= x && origin.x <= right) ||
          (origin.y >= y && origin.y <= bottom))) score += 8
      for (const r of labels)
        if (r.right >= x && r.left <= right && r.bottom >= y && r.top <= bottom) score += 16
      if (score >= best) continue
      for (const [a,b] of dots) {
        if (a+radius >= x && a-radius <= right && b+radius >= y && b-radius <= bottom) score += 20
        if (score >= best) break
      }
      if (score >= best) continue
      for (let p = x+pad; p < right; p += height*.6) {
        if (ctx.isPointInStroke(line, p, y+height/2) ||
            (connect && ctx.isPointInStroke(connect, p, y+height/2))) {
          score += 2
          break
        }
      }
      if (score < best) {
        key = { x, y, width, height, size, pad, equation, units }
        best = score
        if (!best) break place
      }
    }
    if (size <= 10) break
  }
  ctx.restore()
  return key
}

function drawLegend(ctx, key, ink, dark, color) {
  const { x, y, width, height, size, pad, equation, units } = key
  ctx.fillStyle = dark ? '#122231e8' : '#fffffff0'
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, pad*.75)
  ctx.fill()
  ctx.fillStyle = color
  ctx.fillRect(x, y+pad*.5, Math.max(2, size*.14), height-pad)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = '0px'
  ctx.fillStyle = ink
  ctx.font = font(size)
  ctx.fillText(equation, x+pad, y+.9*size, width-2*pad)
  if (units) {
    ctx.globalAlpha *= .78
    ctx.font = font(.82*size)
    ctx.fillText(units, x+pad, y+1.99*size, width-2*pad)
  }
}

export function drawLab(ctx, o, fit) {
  if (!o.plot?.lab) return
  const item = layout(ctx, o, fit)
  if (!item) return
  const { w, h, lab, dots, line, connect, width, radius, key } = item
  // Axes use light ink on the dark board, dark ink in a white printout.
  const ink = o.stroke || '#182634'
  const rgb = parseInt(ink.slice(1,7).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'),16)
  const dark = (rgb>>16)*.21 + ((rgb>>8)&255)*.72 + (rgb&255)*.07 > 135
  const color = lab.color || (dark ? '#58b6ff' : '#1469c6')
  const fitColor = lab.fitColor || (dark ? '#ffd05b' : '#dc581b')
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,0,w,h)
  ctx.clip()
  ctx.setLineDash([])
  ctx.lineJoin = ctx.lineCap = 'round'
  if (connect) {
    ctx.save()
    ctx.strokeStyle = color
    ctx.globalAlpha *= line ? .64 : .86
    ctx.lineWidth = width*.65
    if (line) ctx.setLineDash([width*2, width*1.5])
    ctx.stroke(connect)
    ctx.restore()
  }
  if (line) {
    ctx.strokeStyle = fitColor
    ctx.lineWidth = width
    ctx.stroke(line)
  }
  if (key) {
    ctx.save()
    drawLegend(ctx, key, ink, dark, fitColor)
    ctx.restore()
  }
  ctx.fillStyle = color
  ctx.strokeStyle = dark ? '#0f1b27' : '#ffffff'
  // Stroke the whole set first. Otherwise neighbouring outlines can cover
  // every centre in a dense row, making all of the measurements disappear.
  const rim = Math.max(1, radius*.25)
  const inner = radius - rim/2
  ctx.lineWidth = rim*2
  ctx.beginPath()
  for (const [x,y] of dots) {
    ctx.moveTo(x+inner,y)
    ctx.arc(x,y,inner,0,2*Math.PI)
  }
  ctx.stroke()
  ctx.fill()
  ctx.restore()
}

export function hitLab(ctx, o, x, y, pad = 0) {
  if (!o.plot?.lab || x < -pad || x > o.w+pad || y < -pad || y > o.h+pad) return false
  const item = layout(ctx, o)
  if (!item) return false
  const { key, dots, radius, width, line, connect } = item
  if (key && x >= key.x && y >= key.y && x <= key.x+key.width && y <= key.y+key.height) return true
  if (dots.some(([a,b]) => Math.hypot(x-a,y-b) <= radius + pad)) return true
  if (!line && !connect) return false
  ctx.save()
  ctx.resetTransform()
  ctx.setLineDash([])
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.lineWidth = width + 2*pad
  const hitFit = line && ctx.isPointInStroke(line,x,y)
  ctx.lineWidth = width*.65 + 2*pad
  const hit = hitFit || (connect && ctx.isPointInStroke(connect,x,y))
  ctx.restore()
  return !!hit
}
