import { curvePath, isAxesOnly } from './curves.js'
import { graphCurve, graphLocalFrame, plotOrigin } from './plot.js'
import { applyCuts } from './cuts.js'

// A tick is an integer multiple of its step, so rounding errors never accumulate.
export function tickStep(min, max, pixels, gap) {
  const target = (max - min) / Math.max(1, Math.min(48, pixels / gap))
  const unit = 10 ** Math.floor(Math.log10(target))
  return [1, 2, 5, 10].find((n) => n * unit >= target) * unit
}
export const axisFontSize = (w,h) => Math.min(24, Math.max(12, Math.min(w / 22, h / 12)), w / 6, h / 5)
function ticks(min, max, pixels, gap, visit) {
  const step = tickStep(min, max, pixels, gap)
  const digits = Math.max(0, -Math.floor(Math.log10(step)))
  const first = Math.ceil(min / step)
  for (let i = first; i < first + 50 && i * step <= max; i++) {
    if (!i) continue
    const text = String(Number((i * step).toFixed(digits))).replace('-', '−')
    visit(((i * step - min) / (max - min)) * pixels, text)
  }
}

// Probe one bounded mask per layout instead of stroking every curve again
// for each candidate label. A continuous stroke reserves dash gaps as well.
let probe
function graphOverlap(o) {
  if (!probe) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    probe = canvas.getContext('2d', { willReadFrequently: true })
    probe.lineJoin = probe.lineCap = 'round'
  }
  const w = Math.min(probe.canvas.width, Math.ceil(o.w))
  const h = Math.min(probe.canvas.height, Math.ceil(o.h))
  const sx = w / o.w, sy = h / o.h
  probe.setTransform(sx, 0, 0, sy, 0, 0)
  probe.clearRect(0, 0, o.w, o.h)
  o.plot.curves.forEach((_, i) => {
    const curve = graphCurve(o, i)
    const { x, y } = graphLocalFrame(o, i)
    probe.save()
    probe.translate(x, y)
    applyCuts(probe, curve)
    probe.lineWidth = curve.sw + 2
    probe.stroke(curvePath(curve))
    probe.restore()
  })
  const pixels = probe.getImageData(0, 0, w, h).data
  return (left, top, right, bottom) => {
    const x0 = Math.floor(left * sx), x1 = Math.ceil(right * sx)
    const y0 = Math.floor(top * sy), y1 = Math.ceil(bottom * sy)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++)
        if (pixels[4 * (y * w + x) + 3]) return true
    return false
  }
}

// Drawing and picking share the same paths and label boxes, including on export.
const layouts = new WeakMap()
// Drawn annotations can reserve tick and title rectangles without another
// measurement pass. This is used after the axes have already been painted.
export const axisLabels = o => o.plot.axes && layouts.get(o.plot)?.labels || []

function layout(ctx, o) {
  const { w, h, plot } = o
  const cached = layouts.get(plot)
  if (cached && cached.w === w && cached.h === h && cached.sw === o.sw) return cached
  const standalone = isAxesOnly(o.type)
  const { xMin, xMax, yMin, yMax, xLabel, yLabel, numbers } = plot
  const lines = new Path2D(), heads = new Path2D(), labels = []
  const marks = standalone && plot.ticks ? new Path2D() : lines
  const size = axisFontSize(w,h)
  const pad = standalone ? o.sw / 2 : 0
  const tip = standalone ? Math.min(w / 4, h / 4, Math.max(size * 0.85, 2.5 * o.sw)) : size * 0.72
  const wing = tip * 0.38, mark = size * 0.32 + pad
  const inset = standalone ? tip * 0.9 : tip / 2
  const { x, y } = plotOrigin(o)
  const side = x < 1.8 * size + pad ? 1 : -1
  const below = h - y < 1.5 * size + pad ? -1 : 1
  // Start at each arrowhead so dashed axes don't leave the tip detached.
  lines.moveTo(w - inset, y)
  lines.lineTo(0, y)
  lines.moveTo(x, inset)
  lines.lineTo(x, h)
  heads.moveTo(w, y)
  heads.lineTo(w - tip, y - wing)
  heads.lineTo(w - tip, y + wing)
  heads.closePath()
  heads.moveTo(x, 0)
  heads.lineTo(x - wing, tip)
  heads.lineTo(x + wing, tip)
  heads.closePath()

  const font = `${size}px "Segoe UI", "Microsoft YaHei", sans-serif`
  const path = standalone ? null : curvePath(o)
  let overlapsGraph
  function label(text, cx, cy, align = 0, titleWidth, force = false) {
    if (!text || size < 6) return
    ctx.font = titleWidth && /^[a-zA-Zα-ω]$/.test(text) ? `italic bold ${size * 1.2}px Cambria, serif`
      : text === 'O' ? `italic ${size * 1.2}px Cambria, serif` : font
    const width = Math.min(ctx.measureText(text).width, titleWidth ?? w * 0.6)
    const left = cx + ((align - 1) * width) / 2, top = cy - size * 0.6
    const right = left + width, bottom = cy + size * 0.6
    if (left < 0 || right > w || top < 0 || bottom > h || width < 0) return
    const gap = standalone ? pad + 1 : 2
    if ((left < x + gap && right > x - gap) || (top < y + gap && bottom > y - gap)) return
    const overlaps = (r) =>
      left < r.right + 3 && right > r.left - 3 && top < r.bottom + 2 && bottom > r.top - 2
    if (labels.some(overlaps)) return
    if (!force && plot.lab?.points.some(([u,v]) => {
      const px = (u-xMin)*w/(xMax-xMin), py = (yMax-v)*h/(yMax-yMin)
      const margin = Math.max(4,size*.38)
      return px > left-margin && px < right+margin && py > top-margin && py < bottom+margin
    })) return
    // Prefer the other side of the axis to printing a digit across a stroke.
    // Probe in local units so the same label positions survive zoom and export.
    if (path && !force && [0.18, 0.5, 0.82].some((f) => ctx.isPointInStroke(path, left + width * f, cy))) return
    if (plot.curves?.length && !force) {
      overlapsGraph ??= graphOverlap(o)
      if (overlapsGraph(left, top, right, bottom)) return
    }
    labels.push({ text, font: ctx.font, left, right, top, bottom })
    return true
  }

  ctx.save()
  ctx.resetTransform()
  ctx.lineWidth = size + Math.min(size, o.sw)
  ctx.letterSpacing = '0px'
  ctx.fontKerning = 'normal'
  // Reserve room for both names and the origin before filling in tick values.
  const origin = standalone ? plot.origin : numbers ? '0' : 'none'
  if (origin !== 'none' && xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0) {
    const zero = (d, v, force) =>
      label(origin, x + d * (size * 0.45 + pad), y + v * (size * 0.9 + pad), d, undefined, force)
    zero(side, below) || zero(-side, below) || zero(side, -below) || zero(-side, -below) || zero(side, below, true)
  }
  const originLabel = labels[0]
  if (!standalone || plot.labels) {
    const dir = x < w / 2 ? 1 : -1
    const titleY = y < size * 1.7 + pad ? y + size * 2.7 + pad : size * 0.8
    const yName = (d, force) =>
      label(yLabel, x + d * (size * 0.6 + pad), titleY, d, (d > 0 ? w - x : x) - size - pad, force)
    yName(dir) || yName(-dir) || yName(dir, true)
    const titleX = y < size * 3.4 + pad ? y + size + pad : y - size - pad
    const room = x < w / 2 ? w - x - 2.1 * size - pad : w
    const xName = (pos, force) => label(xLabel, w - size * 0.4, pos, -1, room, force)
    if (!xName(titleX) && !xName(2 * y - titleX) && !xName(titleX, true))
      label(xLabel, x - size * 1.6 - pad, titleX, -1, x - size * 2 - pad, true)
  }

  if (plot.ticks || numbers) {
    ticks(xMin, xMax, w, size * (numbers ? 2.5 : 1.4), (u, text) => {
      if (u < 1 || u > w - tip || Math.abs(u - x) < 2 + pad) return
      if (plot.ticks) {
        marks.moveTo(u, y)
        marks.lineTo(u, y + (y < mark ? mark : -mark))
      }
      const offset = below * (size * 0.9 + pad)
      if (numbers && !label(text, u, y + offset)) label(text, u, y - offset)
    })
    ticks(yMin, yMax, h, size * (numbers ? 1.8 : 1.4), (u, text) => {
      const v = h - u
      if (v < tip || v > h - 1 || Math.abs(v - y) < 2 + pad) return
      if (plot.ticks) {
        marks.moveTo(x, v)
        marks.lineTo(x + (w - x < mark ? -mark : mark), v)
      }
      const offset = side * (size * 0.68 + pad)
      if (numbers && !label(text, x + offset, v, side)) label(text, x - offset, v, -side)
    })
  }
  ctx.restore()
  const result = { w, h, sw: o.sw, lines, marks, heads, labels, originLabel }
  layouts.set(plot, result)
  return result
}

export function drawAxes(ctx, o, dash = []) {
  if (!o.plot.axes) return
  const { lines, marks, heads, labels } = layout(ctx, o)
  const standalone = isAxesOnly(o.type)
  ctx.save()
  // At a frame edge the axis still needs both wings of its arrowhead.
  // The function path is already clipped to the mathematical window.
  ctx.strokeStyle = ctx.fillStyle = o.stroke
  ctx.lineWidth = standalone ? o.sw : Math.max(1, Math.min(2, o.sw * 0.45))
  ctx.setLineDash(dash)
  if (dash.length) ctx.lineCap = 'round'
  const alpha = ctx.globalAlpha
  if (!standalone) ctx.globalAlpha = alpha * 0.75
  ctx.stroke(lines)
  ctx.fill(heads)
  if (marks !== lines) {
    ctx.setLineDash([])
    ctx.lineWidth = Math.min(o.sw, 2)
    ctx.stroke(marks)
  }
  ctx.globalAlpha = alpha
  ctx.letterSpacing = '0px'
  ctx.fontKerning = 'normal'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  for (const { text, font, left, right, top, bottom } of labels) {
    ctx.font = font
    ctx.fillText(text, left, (top + bottom) / 2, right - left)
  }
  ctx.restore()
}

const inLabel = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom

export function hitOrigin(ctx, o, x, y, radius) {
  const point = plotOrigin(o)
  if (Math.hypot(point.x - x, point.y - y) <= radius) return true
  const { originLabel } = layout(ctx, o)
  return !!originLabel && inLabel(originLabel, x, y)
}

export function hitAxes(ctx, o, x, y) {
  if (!o.plot.axes) return false
  const { lines, marks, heads, labels } = layout(ctx, o)
  return (
    ctx.isPointInStroke(lines, x, y) ||
    (marks !== lines && ctx.isPointInStroke(marks, x, y)) ||
    ctx.isPointInPath(heads, x, y) ||
    labels.some((r) => inLabel(r, x, y))
  )
}
