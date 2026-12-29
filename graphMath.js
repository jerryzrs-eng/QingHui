// Quantities live in the mathematical frame of the parent axes. Never derive a
// slope, a distance or an area from the screen samples of a rotated path.
const identity = { x: 0, y: 0, sx: 1, sy: 1 }
const halfPi = Math.PI / 2
const finite = Number.isFinite
const number = v => finite(v) ? v : null
const close = (x, y) => x === y || finite(x) && finite(y) &&
  Math.abs(x - y) <= 32 * Number.EPSILON * Math.max(1, Math.abs(x), Math.abs(y))
const crosses = (x, y) => x < 0 && y > 0 || x > 0 && y < 0

// Decompose into monotone intervals at every turning point, corner and pole.
// One-sided limits are used for bracketing only. The actual value at an open
// endpoint is supplied by an adjacent closed piece, if there is one.
function split(type, p, branch, lo, hi, add, axis, piecewise) {
  const { a, b, h, k, n, w } = p
  // A piece's open boundary belongs to its assigned interval, even if a
  // radical becomes defined later. Match curveEndpoints for standalone roots.
  const first = !piecewise && (type === 'fnRoot' || (type === 'fnPower' && n > 0 && !Number.isInteger(n)))
    ? Math.max(p.start, h) : p.start
  function emit(l, r, y, slope, primitive, pole) {
    l = Math.max(l, lo)
    r = Math.min(r, hi)
    if (!(l < r)) return
    const left = pole?.(l, 1), right = pole?.(r, -1)
    add({
      l, r, y, slope, primitive, left, right,
      openL: left != null || (l === first && p.leftEnd === 'open' && !(p.cutStart < l)),
      openR: right != null || (r === p.end && p.rightEnd === 'open' && !(p.cutEnd > r)),
    })
  }
  function eitherSide(y, slope, primitive, pole) {
    emit(lo, h, y, slope, primitive, pole)
    emit(h, hi, y, slope, primitive, pole)
  }
  switch (type) {
    case 'fnLinear':
      return emit(lo, hi, x => a * x + b, () => a)
    case 'fnQuadratic':
    case 'fnPower':
    case 'fnRoot':
    case 'fnReciprocal': {
      const d = type === 'fnQuadratic' ? 2 : type === 'fnRoot' ? .5 : type === 'fnReciprocal' ? -1 : n
      if (Number.isInteger(d) && d !== 0 && d % 2 === 0) axis(h)
      const y = x => a * (x - h) ** d + k
      const slope = x => !d ? 0 : a * d * (x - h) ** (d - 1)
      const primitive = x => a * (d === -1 ? Math.log(Math.abs(x - h)) :
        (x - h) ** (d + 1) / (d + 1)) + k * (x - h)
      const pole = (x, side) => {
        if (d < 0 && x === h) return Math.sign(a) * (d % 2 ? side : 1) * Infinity
      }
      if (Number.isInteger(d)) return eitherSide(y, slope, primitive, pole)
      return emit(h, hi, y, slope, primitive, pole)
    }
    case 'fnAbs':
      axis(h)
      return eitherSide(x => a * Math.abs(x - h) + k, x => x === h ? NaN : a * Math.sign(x - h))
    case 'fnHyperbola': {
      axis(h)
      const offset = x => {
        const d = x < h ? h - a - x : x - (h + a)
        return Math.sqrt(Math.max(0, d) * (2 * a + d))
      }
      const scale = branch * b / a
      const y = x => k + scale * offset(x)
      const slope = x => scale * (x - h) / offset(x)
      const primitive = x => {
        const t = x - h
        return k * t + scale / 2 * (t * offset(x) -
          Math.sign(t) * a * a * Math.acosh(Math.max(1, Math.abs(t) / a)))
      }
      emit(lo, h - a, y, slope, primitive)
      return emit(h + a, hi, y, slope, primitive)
    }
    case 'fnExp':
      return emit(lo, hi, x => a * b ** (x - h) + k, x => a * Math.log(b) * b ** (x - h),
        x => a * b ** (x - h) / Math.log(b) + k * (x - h))
    case 'fnLog': {
      const c = a / Math.log(b)
      return emit(h, hi, x => c * Math.log(x - h) + k, x => c / (x - h),
        x => (x - h) * (c * (Math.log(x - h) - 1) + k), x => x === h ? -Math.sign(c) * Infinity : undefined)
    }
    case 'fnSin':
    case 'fnCos':
    case 'fnTan': {
      const tan = type === 'fnTan', cos = type === 'fnCos'
      const phase = x => w * x + p.p
      const f = tan ? Math.tan : cos ? Math.cos : Math.sin
      const quarter = x => {
        const i = Math.round(phase(x) / halfPi)
        return close(x,(i * halfPi - p.p) / w) ? i : null
      }
      const y = x => {
        const i = quarter(x)
        return k + a * (i === null ? f(phase(x)) : tan ? 0 : Math.round(f(i * halfPi)))
      }
      const slope = x => {
        const derivative = tan ? 1 / Math.cos(phase(x)) ** 2 :
          cos ? -Math.sin(phase(x)) : Math.cos(phase(x))
        return a * w * (quarter(x) === null ? derivative : Math.round(derivative))
      }
      const primitive = x => k * x + a / w * (tan ? -Math.log(Math.abs(Math.cos(phase(x)))) :
        cos ? Math.sin(phase(x)) : -Math.cos(phase(x)))
      const pole = (x, side) => {
        if (tan && quarter(x) % 2) return -Math.sign(w * a) * side * Infinity
      }
      const first = Math.floor(Math.min(phase(lo), phase(hi)) / halfPi)
      const last = Math.ceil(Math.max(phase(lo), phase(hi)) / halfPi)
      // A validated graph has at most 128π radians across its window.
      if (!(last - first <= 260)) return
      let left = lo
      for (let n = 0; n <= last - first; n++) {
        const i = w < 0 ? last - n : first + n
        const x = (i * halfPi - p.p) / w
        if (!tan && (i % 2 !== 0) !== cos && x >= lo && x <= hi) axis(x)
        if (x <= lo || x >= hi || close(x,lo) || close(x,hi)) continue
        emit(left,x,y,slope,primitive,pole)
        left = x
      }
      emit(left,hi,y,slope,primitive,pole)
    }
  }
}

function compile(owner, index, branch) {
  const entry = index < 0 ? owner : owner.plot.curves?.[index]
  const { xMin, xMax } = owner.plot
  const spans = [], symmetry = []
  const graph = { spans, symmetry, domain: [xMin, xMax] }
  if (!entry) return graph
  const { type, plot } = entry
  const { x, y, sx, sy } = entry.transform || identity
  const X = u => x + sx * u
  function add(s) {
    const l = X(s.l), r = X(s.r)
    if (!(l < r)) return
    // Avoid round-off on poles, joint coordinates and square-root endpoints.
    const local = u => u === l ? s.l : u === r ? s.r : (u - x) / sx
    const value = u => y + sy * s.y(local(u))
    const slope = u => sy / sx * s.slope(local(u))
    const integral = s.primitive
      ? (u, v) => y * (v - u) + sx * sy * (s.primitive(local(v)) - s.primitive(local(u)))
      : (u, v) => (v - u) * (value(u) + value(v)) / 2
    spans.push({ l, r, openL: s.openL, openR: s.openR, value, slope, integral,
      left: s.left ?? value(l), right: s.right ?? value(r), linear: !s.primitive })
  }
  if (type === 'fnPolyline') {
    let nodes = plot.nodes
    if (nodes[0][0] > nodes.at(-1)[0]) nodes = nodes.slice().reverse()
    const reverse = nodes !== plot.nodes
    for (let i = 1; i < nodes.length; i++) {
      const [u,v] = nodes[i-1], [t,q] = nodes[i]
      if (!(u < t)) return { ...graph, spans: [], invalid: true }
      const l = Math.max(xMin, u), r = Math.min(xMax, t)
      if (!(l < r)) continue
      const m = (q - v) / (t - u)
      add({ l, r, slope: () => m, y: z => z === t ? q : v + m * (z - u),
        openL: i === 1 && l === u && (reverse ? plot.rightEnd : plot.leftEnd) === 'open',
        openR: i === nodes.length-1 && r === t && (reverse ? plot.leftEnd : plot.rightEnd) === 'open' })
    }
  } else {
    const axis = u => { if (type !== 'fnPiecewise') symmetry.push(X(u)) }
    for (const piece of plot.pieces || [entry]) {
      const p = piece.plot
      const lo = Math.max(p.start,xMin), hi = Math.min(p.end,xMax)
      if (lo < hi) split(piece.type, p, branch, lo, hi, add, axis, type === 'fnPiecewise')
    }
    spans.sort((a,b) => a.l - b.l)
    symmetry.sort((a,b) => a - b)
  }
  if (spans.length) graph.domain = [spans[0].l, spans.at(-1).r]
  return graph
}

function valueAt(spans, x) {
  if (!finite(x)) return null
  for (const s of spans) {
    if (close(x,s.l) && !s.openL) return number(s.left)
    if (close(x,s.r) && !s.openR) return number(s.right)
    if (x > s.l && x < s.r && !close(x,s.l) && !close(x,s.r)) return number(s.value(x))
  }
  return null
}

export function functionAt(owner, index, x, branch = 1) {
  return valueAt(compile(owner, index, branch).spans, x)
}

export function functionSampler(owner, index, branch = 1) {
  const { spans } = compile(owner, index, branch)
  return x => valueAt(spans, x)
}

export function functionDomain(owner, index = -1) {
  return compile(owner,index,1).domain
}

function tangentAt(spans, {x,y}) {
  if (y == null) return null
  let slope = null
  for (const s of spans) {
    const u = close(x,s.l) ? s.l : close(x,s.r) ? s.r : x
    if (u < s.l || u > s.r) continue
    const m = s.slope(u)
    if (!finite(m) || !close(s.value(u),y) || (slope !== null && !close(m,slope))) return null
    slope = m
  }
  return slope
}

// Only call on a single continuous interval with an actual sign change.
function bisect(fn, l, r, left) {
  for (let i = 0; i < 64; i++) {
    const mid = (l + r) / 2
    if (mid === l || mid === r) break
    const y = fn(mid)
    if (y === 0) return mid
    if ((left < 0) === (y < 0)) l = mid
    else r = mid
  }
  return (l + r) / 2
}

function limit(s, u) {
  return u === s.l ? s.left : u === s.r ? s.right : s.value(u)
}

function addPoint(points, x, y) {
  if (!finite(x) || !finite(y)) return
  const last = points.at(-1)
  if (last && close(x,last.x) && close(y,last.y)) return
  points.push({x,y})
}

// A bounded polyline has at most one vertical reflection axis. Checking the
// original knots against the reflected interpolation covers both sets of
// breakpoints, including paths with extra collinear intermediate nodes.
function polylineAxis(spans) {
  const first = spans[0], last = spans.at(-1)
  if (first.openL !== last.openR || !close(first.left,last.right)) return []
  const sum = first.l + last.r
  for (const s of spans.slice(1))
    if (!close(s.left,valueAt(spans,sum - s.l))) return []
  return [sum / 2]
}

function features(spans, options, result) {
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i], prev = spans[i-1]
    if (options.zeros) {
      // A rounded decimal coefficient may put a boundary root a fraction
      // of an ulp outside the segment. Do not treat a tiny asymptotic value
      // as a root unless its horizontal correction is also negligible.
      const zero = (x,y) => {
        if (y === 0) return true
        if (!close(y,0)) return false
        const slope = s.slope(x)
        return finite(slope) && slope !== 0 && close(x,x-y/slope)
      }
      const left = zero(s.l,s.left), right = zero(s.r,s.right)
      if (left && right) result.warning ||= '有区间与横轴重合'
      else if (left || right) {
        if (left && !s.openL) addPoint(result.zeros, s.l, 0)
        if (right && !s.openR) addPoint(result.zeros, s.r, 0)
      } else if (crosses(s.left,s.right)) addPoint(result.zeros,bisect(s.value,s.l,s.r,s.left),0)
    }
    if (!options.extrema || !prev || prev.r !== s.l || prev.openR && s.openL) continue
    const y = prev.openR ? s.left : prev.right
    if (!finite(y)) continue
    const side = (near, far) => Math.sign((close(near,y) ? far : near) - y)
    const left = side(prev.right,prev.left), right = side(s.left,s.right)
    if (left && left === right) result.extrema.push({ x:s.l, y, kind: left < 0 ? 'max' : 'min' })
  }
}

function between(spans, options, result) {
  const {a,b} = result
  // A cursor value entered as 0.3 may correspond to a transformed endpoint
  // at 0.30000000000000004. Use the same endpoint policy as valueAt.
  const snap = x => {
    for (const s of spans) {
      if (close(s.l,x)) return s.l
      if (close(s.r,x)) return s.r
    }
    return x
  }
  const lo = snap(Math.min(a.x,b.x)), hi = snap(Math.max(a.x,b.x))
  if (lo === hi) {
    if (options.area && a.y !== null) result.area = result.distance = 0
    if (options.secant) result.warning ||= '请选择不同的横坐标'
    return
  }
  let last = null, total = 0, distance = 0, continuous = true, end = lo
  const regions = []
  for (const s of spans) {
    const l = Math.max(lo,s.l), r = Math.min(hi,s.r)
    if (!(l < r)) continue
    const left = limit(s,l), right = limit(s,r)
    if (l !== end || !finite(left) || !finite(right)) break
    if (last && ((last.openR && s.openL) || !close(last.right,left))) continuous = false
    if (l === lo && !close(left, a.x < b.x ? a.y : b.y)) continuous = false
    if (r === hi && !close(right, a.x > b.x ? a.y : b.y)) continuous = false
    if (options.area) {
      const xs = crosses(left,right) ? [l,bisect(s.value,l,r,left),r] : [l,r]
      for (let i = 1; i < xs.length; i++) {
        const u = xs[i-1], v = xs[i], sign = Math.sign(s.value((u+v)/2))
        if (u === v || !sign) continue
        const area = s.integral(u,v)
        total += area
        distance += Math.abs(area)
        const count = s.linear ? 1 : Math.max(6,Math.ceil(192 * (v-u)/(hi-lo)))
        const points = []
        for (let j = 0; j <= count; j++) {
          const x = !j ? u : j === count ? v : u + (v-u) * j/count
          points.push({x, y: x === l ? left : x === r ? right : j === 0 || j === count ? 0 : s.value(x)})
        }
        regions.push({sign,points})
      }
    }
    last = s
    end = r
  }
  if (end !== hi || !finite(distance) || !finite(total)) {
    result.warning ||= '区间越界、缺段或含奇点'
    return
  }
  if (options.area) {
    result.area = a.x < b.x ? total : -total
    result.distance = distance
    result.regions = regions
  }
  if (options.secant) {
    if (!continuous) result.warning ||= '区间有间断，不连割线'
    else if (result.dy !== null) result.secant = number(result.dy / result.dx)
  }
}

// Pair only overlapping intervals. In addition to crossings bracket the
// zeros of the derivative difference, so a touching point is not lost just
// because the two curves have the same order on both sides of it.
function meet(first, second, result) {
  let i = 0, j = 0
  const hits = []
  while (i < first.length && j < second.length) {
    const f = first[i], g = second[j]
    const l = Math.max(f.l,g.l), r = Math.min(f.r,g.r)
    // At a shared breakpoint the left piece can own one function's value
    // while the right piece owns the other's. Neither adjacent pair sees it.
    if (f.r === g.r && f.openR !== g.openR) {
      const right = f.openR ? first[i + 1] : second[j + 1]
      const left = f.openR ? g : f
      if (right && right.l === r && !right.openL && close(left.right,right.left))
        addPoint(hits,r,left.right)
    }
    if (f.r <= g.r) i++
    if (g.r <= f.r) j++
    if (l > r) continue
    const gap = x => limit(f,x) - limit(g,x)
    const slope = x => f.slope(x) - g.slope(x)
    const contains = (s,x) => !(s.openL && close(s.l,x) || s.openR && close(s.r,x))
    function add(x) {
      if (contains(f,x) && contains(g,x) && finite(limit(g,x))) addPoint(hits,x,limit(f,x))
    }
    if (l === r) {
      if (close(limit(f,l),limit(g,l))) add(l)
      continue
    }
    const match = x => close(limit(f,x),limit(g,x))
    if ([.2,.4,.6,.8].every(t => {
      const x = l + t * (r-l)
      return match(x) && close(f.slope(x),g.slope(x))
    })) {
      result.warning ||= '存在重合区间'
      continue
    }
    let u = l, value = gap(l), derivative = slope(l)
    if (match(u)) add(u)
    const steps = f.linear && g.linear ? 1 : 16
    for (let n = 1; n <= steps; n++) {
      const v = n === steps ? r : l + n/steps * (r-l)
      const m = slope(v), w = gap(v)
      if (crosses(derivative,m)) {
        const t = bisect(slope,u,v,derivative)
        const d = gap(t)
        if (match(t)) add(t)
        else {
          if (crosses(value,d)) add(bisect(gap,u,t,value))
          if (crosses(d,w)) add(bisect(gap,t,v,d))
        }
      } else if (crosses(value,w)) add(bisect(gap,u,v,value))
      if (match(v)) add(v)
      u = v
      derivative = m
      value = w
    }
  }
  return hits
}

export function analyzeGraph(owner, index, settings) {
  const {spans, invalid, symmetry} = compile(owner,index,settings.branch ?? 1)
  const point = x => ({ x, y:valueAt(spans,x) })
  const a = point(settings.a), b = point(settings.b)
  const result = {
    a, b, dx: number(b.x - a.x), dy:a.y === null || b.y === null ? null : number(b.y - a.y),
    secant:null, tangent:null, area:null, distance:null, regions:[],
    zeros:[], extrema:[], symmetry:[], intersections:[], approximate:false, warning:'',
  }
  if (!spans.length) {
    result.warning = invalid ? '折线横坐标须严格递增或递减' : '当前区间无定义'
    return result
  }
  if (settings.tangent) {
    result.tangent = tangentAt(spans,a)
    if (result.tangent === null) result.warning = 'A 点没有有限斜率'
  }
  if (settings.area || settings.secant) between(spans,settings,result)
  if (settings.zeros || settings.extrema) features(spans,settings,result)
  if (settings.symmetry) result.symmetry = owner.plot.curves?.[index]?.type === 'fnPolyline'
    ? polylineAxis(spans) : symmetry
  const other = owner.plot.curves?.[settings.other]
  if (settings.intersections && other && index !== settings.other) {
    const hits = []
    for (const branch of other.type === 'fnHyperbola' ? [1,-1] : [1]) {
      const graph = compile(owner,settings.other,branch)
      if (graph.invalid) result.warning ||= '另一条折线不满足单值条件'
      hits.push(...meet(spans,graph.spans,result))
    }
    hits.sort((a,b) => a.x - b.x || a.y - b.y)
    for (const {x,y} of hits) addPoint(result.intersections,x,y)
  }
  result.approximate = result.zeros.length > 0 || result.intersections.length > 0
  return result
}
