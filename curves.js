// The picker, inspector and file reader share this list. Formulas are for display only.
const coeff = (key, label, value, min = -10000, max = 10000, step = 0.1) =>
  ({ key, label, default: value, min, max, step })
const a = coeff('a', '系数 a', 1)
const h = coeff('h', '横移 h', 0)
const k = coeff('k', '纵移 k', 0)
const base = coeff('b', '底数 b', 2, 0.001, 1000)
const trig = [a, coeff('w', '角频率 ω', 1, -1000, 1000), coeff('p', '相位 φ', 0), k]
const pi = Math.PI
const period = [-2 * pi, 2 * pi, -2, 2]
const curve = (type, name, keywords, formula, coeffs, range, icon) =>
  ({ type, name, keywords, category: '函数曲线', params: [], formula, coeffs, range, icon })

export const axesPreset = {
  type: 'fnAxes', name: '直角坐标系', category: '函数曲线', params: [],
  keywords: '平面直角坐标系 坐标轴 原点 横轴 纵轴 xy 物理',
  range: [-4, 4, -3, 3],
  icon: 'M2 13H22M18 9L22 13L18 17M10 22V2M6 6L10 2L14 6',
}

// A manually plotted trace belongs to a coordinate system. It need not
// pass the vertical-line test, so it is not one of the formula presets.
export const polylineSpec = {
  type: 'fnPolyline', name: '逐点折线', category: '函数曲线', params: [], coeffs: [], strokeOnly: true,
}

export const piecewiseSpec = {
  type: 'fnPiecewise', name: '分段函数', category: '函数曲线', params: [], coeffs: [], strokeOnly: true,
}

export const curvePresets = [
  curve('fnLinear', '直线', '一次函数 正比例 斜率 截距 匀速', 'y = ax + b',
    [coeff('a', '斜率 a', 1), coeff('b', '截距 b', 0)], [-4, 4, -3, 3], 'M2 19L22 5'),
  curve('fnQuadratic', '抛物线', '二次函数 顶点 匀变速 平抛', 'y = a(x − h)² + k',
    [a, h, k], [-3, 3, -1, 5], 'M3 3Q12 39 21 3'),
  curve('fnReciprocal', '反比例函数', '双曲线 倒数 1/x', 'y = a/(x − h) + k',
    [a, h, k], [-4, 4, -3, 3], 'M2 14C8 15 9 16 10 22M14 2C15 8 16 9 22 10'),
  curve('fnHyperbola', '双曲线', '圆锥曲线 双支 焦点', '(x − h)²/a² − (y − k)²/b² = 1',
    [coeff('a', '实半轴 a', 2, 0.001), coeff('b', '虚半轴 b', 1.5, 0.001), h, k],
    [-5, 5, -4, 4], 'M2 3Q16 12 2 21M22 3Q8 12 22 21'),
  curve('fnPower', '幂函数', '三次函数 立方 平方 负幂', 'y = a(x − h)ⁿ + k',
    [a, coeff('n', '幂次 n', 3, -20, 20), h, k], [-2, 2, -4, 4], 'M3 22C6 2 18 22 21 2'),
  curve('fnRoot', '根号函数', '平方根 开方 根式 sqrt', 'y = a√(x − h) + k',
    [a, h, k], [-1, 8, -1, 4], 'M3 20Q3 8 21 4'),
  curve('fnAbs', '绝对值函数', '折线 abs', 'y = a|x − h| + k',
    [a, h, k], [-4, 4, -1, 5], 'M2 3L12 21L22 3'),
  curve('fnExp', '指数函数', 'exponential exp 增长 衰减', 'y = a·b^(x − h) + k',
    [a, base, h, k], [-4, 4, -1, 6], 'M2 20C15 20 18 16 21 2'),
  curve('fnLog', '对数函数', 'log ln lg 自然对数', 'y = a·logᵦ(x − h) + k',
    [a, base, h, k], [-1, 7, -4, 4], 'M3 22C4 9 8 6 22 3'),
  curve('fnSin', '正弦曲线', '三角函数 sin 简谐振动 波动', 'y = a·sin(ωx + φ) + k',
    trig, period, 'M2 12C5 1 9 1 12 12S19 23 22 12'),
  curve('fnCos', '余弦曲线', '三角函数 cos 简谐振动 波动', 'y = a·cos(ωx + φ) + k',
    trig, period, 'M2 4C7 4 7 20 12 20S17 4 22 4'),
  curve('fnTan', '正切曲线', '三角函数 tan', 'y = a·tan(ωx + φ) + k',
    trig, [-pi, pi, -3, 3], 'M2 12Q5 10 5 3M8 21C9 10 15 14 16 3M19 21Q19 14 22 12'),
]

const presets = new Map(curvePresets.map((spec) => [spec.type, spec]))
export const isCurve = (type) => presets.has(type)
export const isAxesOnly = (type) => type === axesPreset.type
export const isPlot = (type) => isAxesOnly(type) || isCurve(type)

export function curveParamError(type, plot) {
  const spec = presets.get(type)
  if (!spec) return '未知的函数曲线'
  for (const { key, label, min, max } of spec.coeffs) {
    const value = plot[key]
    if (!Number.isFinite(value) || value < min || value > max) return label + ' 应在 ' + min + ' 至 ' + max + ' 之间'
  }
  if (type !== 'fnLinear' && !plot.a) return '系数 a 不能为 0'
  if ((type === 'fnLog' || type === 'fnExp') && plot.b === 1) return '底数 b 不能为 1'
  if (spec.coeffs === trig) {
    if (!plot.w) return '角频率 ω 不能为 0'
    // Validate the entire window so dragging either trim handle is always reversible.
    if (Math.abs(plot.w) * (plot.xMax - plot.xMin) > 128 * pi + 1e-6)
      return '周期过密，请缩小横轴范围或降低角频率'
  }
  return ''
}

// Each piece is continuous, monotone and has no inflection. Splitting at exact
// extrema and poles keeps narrow peaks and prevents chords across asymptotes.
function branches(type, p, trace) {
  const { a, b, h, k, n, w, start, end } = p
  switch (type) {
    case 'fnLinear':
      return trace(start, end, (x) => a * x + b)
    case 'fnQuadratic':
    case 'fnAbs':
    case 'fnPower': {
      const power = type === 'fnQuadratic' ? 2 : type === 'fnAbs' ? 1 : n
      if (Number.isInteger(power)) {
        const sign = type === 'fnPower' && power % 2 ? -1 : 1
        trace(start, h, (x) => sign * a * (h - x) ** power + k)
      }
      return trace(h, end, (x) => a * (x - h) ** power + k)
    }
    case 'fnRoot':
      return trace(h, end, (x) => a * Math.sqrt(x - h) + k)
    case 'fnReciprocal':
      trace(start, h, (x) => k - a / (h - x))
      return trace(h, end, (x) => k + a / (x - h))
    case 'fnHyperbola':
      for (const side of [-1, 1]) {
        const vertex = h + side * a
        const left = side < 0 ? start : vertex
        const right = side < 0 ? vertex : end
        const offset = (x) => {
          const distance = Math.abs(x - vertex) / a
          return b * Math.sqrt(distance * (distance + 2))
        }
        // Traverse into the vertex and back out so dashed strokes remain continuous.
        trace(left, right, (x) => k + offset(x), side > 0)
        trace(left, right, (x) => k - offset(x), side < 0, -1)
      }
      return
    case 'fnExp':
      return trace(start, end, (x) => a * b ** (x - h) + k)
    case 'fnLog':
      return trace(h, end, (x) => a * Math.log(x - h) / Math.log(b) + k)
  }
  const quarter = pi / 2
  const first = (w * start + p.p) / quarter
  const last = (w * end + p.p) / quarter
  const trigFn = type === 'fnSin' ? Math.sin : type === 'fnCos' ? Math.cos : Math.tan
  for (let i = Math.floor(Math.min(first, last)); i < Math.ceil(Math.max(first, last)); i++) {
    const from = (i * quarter - p.p) / w
    const to = ((i + 1) * quarter - p.p) / w
    trace(Math.min(from, to), Math.max(from, to), (x) => {
      if (x === from || x === to) {
        const step = x === from ? i : i + 1
        if (type === 'fnTan') return step % 2 ? a * (x === from ? -Infinity : Infinity) : k
        // Round sine/cosine at multiples of π/2 to eliminate spurious gaps at zero.
        return k + a * Math.round(trigFn(step * quarter))
      }
      return k + a * trigFn(w * x + p.p)
    }, w < 0)
  }
}

// Reuse the path's monotone branches to find finite extrema before the
// renderer clips them. A pole has no finite height. For those branches
// include a representative point instead of chasing the asymptote.
export function verticalExtent(type,p) {
  let min = Infinity, max = -Infinity
  const add = y => {
    if (!Number.isFinite(y)) return
    min = Math.min(min,y)
    max = Math.max(max,y)
  }
  if (p.start>=p.end) return null
  if (type==='fnSin' || type==='fnCos') {
    // Reserve the envelope even after a partial trim. Changing phase or
    // restoring a period should never move the frame or lose the next peak.
    add(p.k-Math.abs(p.a))
    add(p.k+Math.abs(p.a))
  } else {
    branches(type,p,(left,right,fn)=>{
      left = Math.max(p.start,left)
      right = Math.min(p.end,right)
      if (!(right>left)) return
      const a = fn(left), b = fn(right)
      add(a)
      add(b)
      if (!Number.isFinite(a) || !Number.isFinite(b)) add(fn((left+right)/2))
    })
  }
  return min<=max ? {min,max} : null
}

const cache = new WeakMap()

// Clip each segment in mathematical coordinates without sorting its ends.
// A missing interval must not become a new chord on the viewport boundary.
function traceNodes(p, visit) {
  const { nodes, xMin, xMax, yMin, yMax } = p
  for (let i = 1; i < nodes.length; i++) {
    const [x, y] = nodes[i - 1], [u, v] = nodes[i]
    const dx = u - x, dy = v - y
    let from = 0, to = 1
    if (dx) {
      const a = (xMin - x) / dx, b = (xMax - x) / dx
      from = Math.max(from, Math.min(a, b))
      to = Math.min(to, Math.max(a, b))
    } else if (x < xMin || x > xMax) continue
    if (dy) {
      const a = (yMin - y) / dy, b = (yMax - y) / dy
      from = Math.max(from, Math.min(a, b))
      to = Math.min(to, Math.max(a, b))
    } else if (y < yMin || y > yMax) continue
    if (from > to) continue
    visit(x + dx * from, y + dy * from, to === 1 ? u : x + dx * to, to === 1 ? v : y + dy * to)
  }
}

function build(type, p, width, height, segment) {
  const path = segment ? null : new Path2D()
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity
  const result = () => ({
    type, width, height, path,
    bounds: xmin === Infinity ? null : { x: xmin, y: ymin, w: xmax - xmin, h: ymax - ymin },
  })
  const { xMin, xMax, yMin, yMax, start, end } = p
  const pixelX = (x) => (x - xMin) / (xMax - xMin) * width
  const pixelY = (y) => (yMax - y) / (yMax - yMin) * height
  const tolerance = Math.max(0.05, Math.max(width, height) / 65536)
  let penX, penY
  if (type === 'fnPolyline') {
    traceNodes(p, (x, y, u, v) => {
      const x0 = pixelX(x), x1 = pixelX(u), y0 = pixelY(y), y1 = pixelY(v)
      xmin = Math.min(xmin, x0, x1)
      xmax = Math.max(xmax, x0, x1)
      ymin = Math.min(ymin, y0, y1)
      ymax = Math.max(ymax, y0, y1)
      if (penX !== x || penY !== y) path.moveTo(x0, y0)
      path.lineTo(x1, y1)
      penX = u
      penY = v
    })
    return result()
  }
  // Restrict every monotone branch to its *own* interval before sampling.
  // Start a fresh subpath at each change of formula, including shared ends.
  let from = start, to = end
  function trace(left, right, fn, reverse, branch) {
    left = Math.max(left, from, xMin)
    right = Math.min(right, to, xMax)
    if (!(left < right)) return
    let lo = fn(left), hi = fn(right)
    if (Math.min(lo, hi) > yMax || Math.max(lo, hi) < yMin) return

    // Locate frame intersections before sampling, even for infinite endpoints.
    // This keeps all Path2D coordinates finite and inside the selection frame.
    function crossing(y) {
      let l = left, r = right
      for (let i = 0; i < 56; i++) {
        const mid = (l + r) / 2
        if (mid === l || mid === r) break
        if ((fn(mid) < y) === (lo < hi)) l = mid
        else r = mid
      }
      return (l + r) / 2
    }
    if (lo < yMin || lo > yMax) {
      const edge = lo < yMin ? yMin : yMax
      left = crossing(edge)
      lo = edge
    }
    if (hi < yMin || hi > yMax) {
      const edge = hi < yMin ? yMin : yMax
      right = crossing(edge)
      hi = edge
    }
    if (reverse) {
      ;[left, right] = [right, left]
      ;[lo, hi] = [hi, lo]
    }
    // Each clipped piece is monotone, so its endpoints bound every sample.
    const x0 = pixelX(left), x1 = pixelX(right), y0 = pixelY(lo), y1 = pixelY(hi)
    xmin = Math.min(xmin, x0, x1)
    xmax = Math.max(xmax, x0, x1)
    ymin = Math.min(ymin, y0, y1)
    ymax = Math.max(ymax, y0, y1)
    if (penX !== left || penY !== lo) path?.moveTo(x0, y0)
    penX = right
    penY = hi

    // Adapt to curvature in screen space. Near-vertical strokes do not need
    // many samples if the midpoint stays close to the chord.
    function sample(x0, y0, x1, y1, depth) {
      const x = (x0 + x1) / 2
      if (depth < 18 && x !== x0 && x !== x1) {
        const y = pixelY(Math.max(yMin, Math.min(yMax, fn(x))))
        const dx = pixelX(x1) - pixelX(x0), dy = y1 - y0
        const error = (y - (y0 + y1) / 2) * dx
        if (error * error > tolerance * tolerance * (dx * dx + dy * dy)) {
          sample(x0, y0, x, y, depth + 1)
          sample(x, y, x1, y1, depth + 1)
          return
        }
      }
      if (segment) segment(x0, y0, x1, y1, fn, branch)
      else path.lineTo(pixelX(x1), y1)
    }
    sample(left, y0, right, y1, 0)
  }
  if (type === 'fnPiecewise') {
    for (const piece of p.pieces) {
      from = piece.plot.start
      to = piece.plot.end
      if (from >= xMax || to <= xMin) continue
      penX = penY = undefined
      branches(piece.type, piece.plot, trace)
    }
  } else if (!curveParamError(type, p)) branches(type, p, trace)
  return result()
}

// Property changes replace plot. Moving or rotating the object reuses its path.
function sampledCurve(o) {
  const { type, plot, w, h } = o
  let item = cache.get(plot)
  if (!item || item.width !== w || item.height !== h || item.type !== type) {
    item = build(type, plot, w, h)
    cache.set(plot, item)
  }
  return item
}

export function curvePath(o) {
  return sampledCurve(o).path
}

// Local centerline bounds, excluding stroke width, dash gaps and pixel masks.
export function curveBounds(o) {
  return sampledCurve(o).bounds
}

export function curveVisible(type, plot) {
  const item = cache.get(plot)
  return !!(item?.type === type ? item : build(type, plot, 1, 1)).bounds
}

// Only real endpoints get a dot. Intersections created by clipping to the
// window, including parked trim tabs, must not imply a new domain endpoint.
export function curveEndpoints(o) {
  const p = o.plot, points = []
  if (o.type === 'fnPiecewise') {
    const { xMin, xMax, yMin, yMax } = p
    for (const { type, plot } of p.pieces) {
      const part = { type, plot: { ...plot, xMin, xMax, yMin, yMax }, w: o.w, h: o.h }
      // A radical may become defined strictly inside its assigned interval.
      // In that case the interval's open left boundary does not exclude h.
      if ((type === 'fnRoot' || (type === 'fnPower' && plot.n > 0 && !Number.isInteger(plot.n))) &&
          plot.start < plot.h && plot.h <= plot.end)
        part.plot.leftEnd = plot.h === plot.end ? plot.rightEnd : 'solid'
      for (const point of curveEndpoints(part)) {
        if (point.x < 0 || point.x > o.w) continue
        // At a continuous join the included endpoint takes precedence.
        const last = points.at(-1)
        if (last && point.x === last.x && Math.abs(point.y - last.y) < 1e-8) {
          if (point.style === 'solid') last.style = 'solid'
        } else points.push(point)
      }
    }
    return points
  }
  function add(point, style) {
    if (point && !points.some(q => q.x === point.x && q.y === point.y && q.style === style))
      points.push({ ...point, style })
  }
  for (const first of [true, false]) {
    const style = first ? p.leftEnd : p.rightEnd
    if (!style || style === 'none') continue
    if (o.type === 'fnPolyline') {
      const [x, y] = p.nodes.at(first ? 0 : -1)
      if (x >= p.xMin && x <= p.xMax && y >= p.yMin && y <= p.yMax)
        add({ x: (x - p.xMin) * o.w / (p.xMax - p.xMin), y: (p.yMax - y) * o.h / (p.yMax - p.yMin) }, style)
    } else {
      let x = first ? (p.cutStart ?? p.start) : (p.cutEnd ?? p.end)
      if (first && (o.type === 'fnRoot' || (o.type === 'fnPower' && p.n > 0 && !Number.isInteger(p.n))))
        x = Math.max(x, p.h)
      add(markerPoint(o, { x }), style)
      if (o.type === 'fnHyperbola') add(markerPoint(o, { x, branch: -1 }), style)
    }
  }
  return points
}

// Store the mathematical abscissa, never a screen position. Resolve its
// height again after a parameter change. The lower hyperbola branch is
// the only case where two ordinates share one abscissa.
export function markerPoint(o, marker) {
  const p = o.plot, { x } = marker
  if (!(p.start < p.end && x >= p.start && x <= p.end)) return null
  let point = null
  branches(o.type, p, (left, right, fn, reverse, branch) => {
    if (point || marker.branch !== branch || x < left || x > right) return
    const y = fn(x)
    if (!(y >= p.yMin && y <= p.yMax)) return
    point = { x: (x - p.xMin) / (p.xMax - p.xMin) * o.w, y: (p.yMax - y) / (p.yMax - p.yMin) * o.h }
  })
  return point
}

// Inspect the very same clipped segments we draw. A vertical lookup alone
// cannot distinguish the two branches or handle a nearly vertical tangent.
export function nearestMarker(o, x, y) {
  if (o.type === 'fnPolyline' || o.type === 'fnPiecewise') return null
  const p = o.plot, sx = o.w / (p.xMax - p.xMin), sy = o.h / (p.yMax - p.yMin)
  let best, distance = Infinity
  build(o.type, p, o.w, o.h, (a, ay, b, by, fn, branch) => {
    const ax = (a - p.xMin) * sx, dx = (b - a) * sx, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    const d = Math.hypot(x - ax - dx * t, y - ay - dy * t)
    if (d < distance) {
      distance = d
      best = { a, b, fn, branch, guess: a + (b - a) * t }
    }
  })
  if (!best) return null
  const { a, b, fn, branch, guess } = best
  let result = null
  function measure(u) {
    const v = fn(u)
    if (!(v >= p.yMin && v <= p.yMax)) return Infinity
    const px = (u - p.xMin) * sx, py = (p.yMax - v) * sy
    const d = Math.hypot(px - x, py - y)
    if (!result || d < result.distance)
      result = { marker: branch ? { x: u, branch } : { x: u }, x: px, y: py, distance: d }
    return d
  }
  // Refine on this short, continuous piece only. Never span a pole.
  measure(guess)
  measure(a)
  measure(b)
  let lo = Math.min(a, b), hi = Math.max(a, b)
  for (let i = 0; i < 36 && result?.distance !== 0; i++) {
    const delta = (hi - lo) / 3
    if (measure(lo + delta) < measure(hi - delta)) hi -= delta
    else lo += delta
  }
  return result
}
