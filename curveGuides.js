// A guide belongs to the formula, not to the screen. The caller sets up the
// same local origin and rotation as the sampled curve (also for graph traces).
const pi = Math.PI
const names = {
  fnLinear: '坐标轴交点', fnQuadratic: '顶点与对称轴', fnAbs: '顶点与对称轴',
  fnSin: '特征点与中线', fnCos: '特征点与中线', fnTan: '中心点',
  fnReciprocal: '中心与特征点', fnHyperbola: '中心与顶点',
  fnRoot: '端点与特征点', fnLog: '特征点', fnExp: '特征点', fnPower: '特征点',
}

export function featureLabel(type) {
  return names[type] || '特征点'
}

export function hasAsymptotes(type, p) {
  return ['fnHyperbola', 'fnReciprocal', 'fnExp', 'fnLog', 'fnTan'].includes(type) ||
    (type === 'fnPower' && p?.n < 0)
}

function geometry(o, features, asymptotes, zoom) {
  const { type, plot: p } = o
  const { a, b, k, h, xMin, xMax, yMin, yMax, start, end } = p
  const sx = o.w / (xMax - xMin), sy = o.h / (yMax - yMin)
  const px = x => (x - xMin) * sx, py = y => (yMax - y) * sy
  const lines = [], points = []
  const vertical = (x, lo = yMin, hi = yMax) => {
    lo = Math.max(yMin, lo)
    hi = Math.min(yMax, hi)
    if (x >= xMin && x <= xMax && lo < hi) lines.push([px(x), py(hi), px(x), py(lo)])
  }
  const horizontal = (y, lo = xMin, hi = xMax) => {
    if (y >= yMin && y <= yMax) lines.push([px(lo), py(y), px(hi), py(y)])
  }
  // A center is a property of the conic even when only one branch is drawn.
  // Actual points on a trace, however, must follow the user's trim tabs.
  function point(x, y, center = false) {
    if (!features || (!center && (x < start || x > end))) return
    if (x >= xMin && x <= xMax && y >= yMin && y <= yMax) points.push([px(x), py(y)])
  }
  if (!(start < end)) return { lines, points }
  if (asymptotes) {
    if (type === 'fnLog' || type === 'fnReciprocal' || type === 'fnPower') vertical(h)
    if (type === 'fnExp' || type === 'fnReciprocal' || type === 'fnPower') horizontal(k)
    if (type === 'fnHyperbola') {
      // Intersect y = k ± b(x-h)/a with the plot before converting to pixels.
      // Computing slopes in canvas units would skew non-square plots.
      for (const m of [b / a, -b / a]) {
        const u = h + (yMin - k) / m, v = h + (yMax - k) / m
        const left = Math.max(xMin, Math.min(u, v)), right = Math.min(xMax, Math.max(u, v))
        const ordinate = x => Math.min(yMax, Math.max(yMin, k + m * (x - h)))
        if (left < right) lines.push([px(left), py(ordinate(left)), px(right), py(ordinate(right))])
      }
    }
  }
  if (type === 'fnSin' || type === 'fnCos' || type === 'fnTan') {
    const tan = type === 'fnTan', quarter = pi / 2
    if (features && !tan) horizontal(k, start, end)
    const step = quarter * sx * zoom / Math.abs(p.w)
    const first = (p.w * start + p.p) / quarter, last = (p.w * end + p.p) / quarter
    // Enumerate exact quarter turns, including negative frequencies and
    // endpoints such as π/2 rounded by manual trimming.
    const lo = Math.ceil(Math.min(first, last) - 1e-10), hi = Math.floor(Math.max(first, last) + 1e-10)
    for (let i = lo; i <= hi; i++) {
      const x = Math.max(start, Math.min(end, (i * quarter - p.p) / p.w))
      if (tan && i % 2) {
        if (asymptotes) vertical(x)
        continue
      }
      const n = (i + (type === 'fnCos' ? 1 : 0)) % 4
      const sign = n % 2 ? (n === 1 || n === -3 ? 1 : -1) : 0
      const y = k + sign * a
      // On dense waves avoid a continuous row of overlapping dots.
      if (step >= (sign || tan ? 5 : 10)) point(x, y)
      if (features && sign && step >= 18 && y >= yMin && y <= yMax)
        vertical(x, Math.min(k, y), Math.max(k, y))
    }
  } else if (features) {
    switch (type) {
      case 'fnQuadratic':
      case 'fnAbs':
        vertical(h)
        point(h, k)
        break
      case 'fnReciprocal': {
        point(h, k, true)
        const d = Math.sqrt(Math.abs(a))
        point(h - d, k - a / d)
        point(h + d, k + a / d)
        break
      }
      case 'fnHyperbola':
        point(h, k, true)
        point(h - a, k)
        point(h + a, k)
        break
      case 'fnLinear':
        point(0, b)
        if (a && b) point(-b / a, 0)
        break
      case 'fnExp':
        point(h, k + a)
        point(h + 1, k + a * b)
        break
      case 'fnLog':
        point(h + 1, k)
        point(h + b, k + a)
        break
      case 'fnRoot':
      case 'fnPower':
        if (type === 'fnRoot' || p.n > 0) point(h, k)
        point(h + 1, k + a)
        if (Number.isInteger(p.n)) point(h - 1, k + (p.n % 2 ? -a : a))
        break
    }
  }
  return { lines, points }
}

// Keep the readout horizontal and within the viewport even if the enlarged
// curve now reaches beyond the top of the board. Never draw it on exports.
function readout(ctx, o, zoom) {
  const { type, plot: p } = o
  const val = n => String(+n.toPrecision(4)).replace('-', '−')
  let text
  if (type === 'fnSin' || type === 'fnCos') {
    const phase = ((p.p * 180 / pi + 180) % 360 + 360) % 360 - 180
    const period = 2 / Math.abs(p.w)
    const t = Number.isInteger(period * 4) ? (period === 1 ? '' : val(period)) + 'π' : val(period * pi)
    text = 'A ' + val(Math.abs(p.a)) + '    T ' + t + '    φ ' + val(phase) + '°    k ' + val(p.k)
  } else if (type === 'fnQuadratic' || type === 'fnReciprocal' || type === 'fnHyperbola') {
    text = (type === 'fnQuadratic' ? '顶点' : '中心') + ' (' + val(p.h) + ', ' + val(p.k) + ')    a ' + val(p.a)
    if (type === 'fnHyperbola') text += '    b ' + val(p.b)
  } else return
  const { a, b, c, d, e, f } = ctx.getTransform()
  const scale = Math.hypot(a, b) / zoom
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.font = 'bold 14px "Segoe UI", "Microsoft YaHei", sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const w = Math.ceil(ctx.measureText(text).width) + 22
  const left = (e + Math.min(0, a * o.w) + Math.min(0, c * o.h)) / scale
  const top = (f + Math.min(0, b * o.w) + Math.min(0, d * o.h)) / scale
  const x = Math.round(Math.max(8, Math.min(ctx.canvas.width / scale - w - 8, left)))
  const y = Math.round(Math.max(8, Math.min(ctx.canvas.height / scale - 38, top - 48)))
  ctx.fillStyle = '#26354cf5'
  ctx.beginPath()
  ctx.roundRect(x, y, w, 29, 7)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillText(text, x + 11, y + 14)
}

// Live guides belong exclusively to the interaction layer. If a persistent
// guide has already been painted in drawShape, do not paint over it again.
export function drawCurveGuides(ctx, o, live = false, zoom = 1) {
  const p = o.plot
  const features = live ? !p.features : p.features
  const asymptotes = (live ? !p.asymptotes : p.asymptotes) && hasAsymptotes(o.type, p)
  if (!live && !features && !asymptotes) return
  ctx.save()
  if (features || asymptotes) {
    const { lines, points } = geometry(o, features, asymptotes, zoom)
    const unit = live ? 1 / zoom : 1
    const alpha = ctx.globalAlpha
    ctx.lineCap = 'round'
    if (lines.length) {
      ctx.setLineDash([6 * unit, 5 * unit])
      ctx.strokeStyle = live ? '#399aff' : o.stroke
      ctx.lineWidth = 1.6 * unit
      ctx.globalAlpha = alpha * (live ? .95 : .68)
      ctx.beginPath()
      for (const [x1, y1, x2, y2] of lines) {
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
      }
      ctx.stroke()
      ctx.globalAlpha = alpha
    }
    ctx.setLineDash([])
    ctx.fillStyle = live ? '#ffca49' : o.stroke
    ctx.strokeStyle = live ? '#664506' : '#102a4870'
    ctx.lineWidth = 1.2 * unit
    const radius = live ? 4.5 * unit : 3.25 + o.sw / 2
    for (const [x, y] of points) {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * pi)
      ctx.fill()
      ctx.stroke()
    }
  }
  if (live) readout(ctx, o, zoom)
  ctx.restore()
}
