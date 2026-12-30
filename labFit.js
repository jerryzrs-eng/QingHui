// All fits are in physical data coordinates, never canvas or screen pixels.
// Keep the order of the measurements intact, including repeat observations.
const finite = Number.isFinite
const tau = 2 * Math.PI
const fits = new WeakMap()
const fail = message => { throw Error(message) }
const clean = (n, scale) => Math.abs(n) <= scale * 1e-13 ? 0 : n

export function cachedFit(lab) {
  if (!lab || lab.kind === 'none' || (lab.kind === 'manual' && !lab.manual)) return null
  if (!fits.has(lab)) fits.set(lab, fitLab(lab.points, lab.kind, lab.manual))
  return fits.get(lab)
}

function validate(points) {
  if (!Array.isArray(points) || points.length > 512) fail('每组实验最多支持 512 个点')
  for (const p of points) {
    if (!Array.isArray(p) || p.length !== 2 || !finite(p[0]) || !finite(p[1]))
      fail('请检查数据，每行需填两个有效数值')
    if (Math.abs(p[0]) > 100000 || Math.abs(p[1]) > 100000)
      fail('实验数据请设在 ±100000 以内')
  }
}

function manualLine(manual) {
  if (!Array.isArray(manual) || manual.length !== 2) fail('请拖动画出拟合直线')
  validate(manual)
  const [[x1,y1],[x2,y2]] = manual
  if (x1 === x2) fail('手动直线的两个端点不能有相同的横坐标')
  const k = (y2-y1)/(x2-x1)
  return { coeffs:[k, clean(y1-k*x1, Math.abs(y1))], at:x => y1+k*(x-x1) }
}

// One-parameter least squares in u=x or u=1/x. Normalize before taking
// products so a very small nonzero x cannot overflow the reciprocal sum.
function throughZero(points, inverse) {
  const abs = points.map(([x]) => Math.abs(x))
  const scale = inverse ? Math.min(...abs) : Math.max(...abs)
  if (!scale) fail(inverse ? '反比例拟合不允许横坐标为 0' : '过原点拟合至少需要一个非零横坐标')
  let uu = 0, uy = 0
  for (const [x,y] of points) {
    const u = inverse ? scale/x : x/scale
    uu += u*u
    uy += u*y
  }
  const k = inverse ? uy/uu * scale : uy/uu / scale
  return { coeffs:[k], at:inverse ? x => x === 0 ? NaN : k/x : x => k*x }
}

// Fit in an orthogonal basis 1, u, u²−mean(u²)−p·u with centred, scaled u.
// Keep that frame for evaluation even when the expanded equation has large
// compensating terms, e.g. a 0.01 s sample window late in an experiment.
function polynomial(t, dy, left, span, mean, quadratic) {
  const n = t.length
  const mid = t.reduce((s,x) => s+x, 0) / n
  const u = t.map(x => x-mid)
  let uu = 0, uy = 0, cube = 0
  for (let i=0; i<n; i++) {
    uu += u[i]**2
    uy += u[i]*dy[i]
    cube += u[i]**3
  }
  const p = cube/uu
  let a = 0
  const scale = Math.max(...dy.map(Math.abs))
  if (quadratic) {
    let qq = 0, qy = 0
    for (let i=0; i<n; i++) {
      const q = u[i]**2 - uu/n - p*u[i]
      qq += q*q
      qy += q*dy[i]
    }
    if (qq < 1e-24) fail('横坐标过于集中，无法稳定拟合二次曲线')
    a = clean(qy/qq, scale)
  }
  const b = clean(uy/uu - a*p, scale), c = mean - a*uu/n
  const at = x => {
    const v = (x-left)/span - mid
    return (a*v+b)*v+c
  }
  const z = -left/span-mid
  const slope = clean(b+2*a*z, Math.abs(b)+Math.abs(2*a*z))/span
  const offset = clean(at(0), Math.abs(a*z*z)+Math.abs(b*z)+Math.abs(c)+scale)
  const model = { coeffs:quadratic ? [a/span/span,slope,offset] : [slope,offset], at }
  // A 6-digit equation such as y=10000x²−2e9x+1e14 can erase the
  // variation entirely. In that case print an equivalent translated form.
  if (Math.abs(left) > 32*span) {
    const localSlope = clean(b-2*a*mid, Math.abs(b)+Math.abs(2*a*mid))/span
    const localY = clean(at(left), scale)
    model.local = { left, coeffs:quadratic ? [a/span/span,localSlope,localY] : [localSlope,localY] }
  }
  return model
}

// For each trial frequency, solve y = u·sin + v·cos + b by least squares.
// No uniform sample spacing is assumed. Compute residuals directly to retain
// accuracy near a perfect fit; reuse the scratch arrays for every trial.
function sinusoid(t, dy, left, span, mean, distinct) {
  const n = t.length
  const s = new Float64Array(n), c = new Float64Array(n)
  const unstable = '正弦拟合不稳定，请增加采样点并尽量覆盖一个完整周期'
  if (Math.max(...dy.map(Math.abs)) <= 64*Number.EPSILON*Math.abs(mean))
    fail('纵坐标没有变化，无法确定正弦周期')
  function trial(cycles) {
    const angle = cycles*tau
    let ms = 0, mc = 0
    for (let i=0; i<n; i++) {
      const phase = angle*t[i]
      ms += s[i] = Math.sin(phase)
      mc += c[i] = Math.cos(phase)
    }
    ms /= n
    mc /= n
    let ss = 0, sc = 0, cc = 0, sy = 0, cy = 0
    for (let i=0; i<n; i++) {
      const a = s[i]-ms, b = c[i]-mc
      ss += a*a
      sc += a*b
      cc += b*b
      sy += a*dy[i]
      cy += b*dy[i]
    }
    const det = ss*cc-sc*sc
    if (det < 1e-10*n*n) return { cycles, error:Infinity }
    const u = (sy*cc-cy*sc)/det, v = (cy*ss-sy*sc)/det
    const base = -u*ms-v*mc
    let error = 0
    for (let i=0; i<n; i++) error += (u*s[i]+v*c[i]+base-dy[i])**2
    return { cycles, error, u, v, base, det }
  }

  // Cap search cost and avoid higher-frequency aliases. Check the most
  // promising local minima individually, not just the nearest Fourier bin.
  const max = Math.min(64, (distinct-1)/2)
  const grid = []
  for (let i=2; i<=max*8; i++) grid.push(trial(i/8))
  const candidates = grid.filter(({error},i) => finite(error) &&
    error <= (grid[i-1]?.error ?? Infinity) && error <= (grid[i+1]?.error ?? Infinity))
  if (!candidates.length) fail(unstable)
  candidates.sort((a,b) => a.error-b.error)
  let best = candidates[0]
  const ratio = (Math.sqrt(5)-1)/2
  for (const {cycles} of candidates.slice(0,3)) {
    let l = Math.max(.25, cycles-.125), r = Math.min(max, cycles+.125)
    let p = trial(r-ratio*(r-l)), q = trial(l+ratio*(r-l))
    for (let i=0; i<72; i++) {
      if (q.cycles === p.cycles) break
      if (p.error < best.error) best = p
      if (q.error < best.error) best = q
      if (p.error < q.error) {
        r = q.cycles
        q = p
        p = trial(r-ratio*(r-l))
      } else {
        l = p.cycles
        p = q
        q = trial(l+ratio*(r-l))
      }
    }
  }
  const { cycles, u, v, base } = best
  const amplitude = Math.hypot(u,v), omega = cycles*tau/span
  if (!amplitude || best.det < 1e-8*n*n || (cycles === .25 && best.error > 1e-16*amplitude**2*n))
    fail(unstable)
  const start = Math.atan2(v,u)
  const phase = start - omega*left
  const phi = Math.atan2(Math.sin(phase), Math.cos(phase))
  const offset = clean(mean+base,amplitude)
  const model = {
    coeffs:[amplitude, omega, clean(phi,10), offset],
    at:x => amplitude*Math.sin(omega*(x-left)+start)+offset,
  }
  if (Math.abs(omega*left) > 1000)
    model.local = { left, coeffs:[amplitude, omega, clean(start,10), offset] }
  return model
}

export function fitLab(points, kind, manual) {
  if (kind === 'none') return null
  validate(points)
  const n = points.length
  if (n < (kind === 'manual' ? 1 : 2)) fail(kind === 'manual' ? '请先输入实验数据' : '拟合至少需要 2 个数据点')
  const y0 = points[0][1]
  const mean = y0 + points.reduce((s,p) => s + (p[1]-y0), 0)/n
  let model
  if (kind === 'manual') model = manualLine(manual)
  else if (kind === 'inverse' || kind === 'origin') model = throughZero(points, kind === 'inverse')
  else {
    const required = kind === 'line' ? 2 : kind === 'quadratic' ? 3 : kind === 'sine' ? 5 : 0
    if (!required) fail('不支持此拟合类型')
    const xs = points.map(p => p[0]), distinct = new Set(xs).size
    if (distinct < required) {
      const name = kind === 'line' ? '直线' : kind === 'quadratic' ? '二次' : '正弦'
      fail(name + '拟合至少需要 ' + required + ' 个不同的横坐标')
    }
    const left = Math.min(...xs), span = Math.max(...xs)-left
    const t = xs.map(x => (x-left)/span), dy = points.map(p => p[1]-mean)
    model = kind === 'sine' ? sinusoid(t,dy,left,span,mean,distinct)
      : polynomial(t,dy,left,span,mean,kind === 'quadratic')
  }
  let total = 0, residual = 0
  for (const [x,y] of points) {
    total += (y-mean)**2
    residual += (y-model.at(x))**2
  }
  // A poor manual or constrained model can legitimately have a negative R².
  const r2 = total ? 1-residual/total : null
  if (!model.coeffs.every(finite) || !finite(residual) || (r2 !== null && !finite(r2)))
    fail('数值范围过大，请调整数据单位后再试')
  return { kind, ...model, r2 }
}

const magnitude = n => String(+Math.abs(n).toPrecision(6)).replace('e-', 'e−')
function term(n, suffix, first = true) {
  if (!n) return ''
  const sign = first ? n < 0 ? '−' : '' : n < 0 ? ' − ' : ' + '
  const number = magnitude(n)
  return sign + (suffix && number === '1' ? '' : number) + suffix
}

export function labEquation(fit, xName = 'x', yName = 'y') {
  if (!fit) return ''
  const [a,b,c,d] = fit.local?.coeffs ?? fit.coeffs
  let x = xName || 'x'
  if (fit.local) {
    const { left } = fit.local
    x = '(' + x + (left < 0 ? ' + ' : ' − ') + Math.abs(left) + ')'
  } else if (x.length > 1 && /[^\p{L}\p{N}_]|[²³]/u.test(x)) x = '(' + x + ')'
  let result
  if (fit.kind === 'sine') {
    result = term(a,'sin(') + term(b,x) + term(c,'',false) + ')' + term(d,'',false)
  } else if (fit.kind === 'inverse') {
    result = (a < 0 ? '−' : '') + magnitude(a) + '/' + x
  } else if (fit.kind === 'quadratic') {
    result = term(a,x+'²') + term(b,x,!a) + term(c,'',!a && !b)
  } else {
    result = term(a,x) + term(b,'',!a)
  }
  return (yName || 'y') + ' = ' + (result || '0')
}
