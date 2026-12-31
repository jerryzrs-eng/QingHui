// Quick curves use the function tool's native formula, trim and marker data.
// Only the affordances for editing them on the board differ.
import { waveField, waveFrequency } from './waveCount.js'
import { fitQuickCurve } from './quickRange.js'
import { featureLabel, hasAsymptotes } from './curveGuides.js'
import { curvePresets, curveVisible } from './curves.js'
import { changePlot, defaultPlot, readPlot } from './plot.js'

const spec = (type) => curvePresets.find((item) => item.type === type)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const tau = 2 * Math.PI
const rad = tau / 360
const period = (p) => tau / Math.abs(p.w)
const deg = (p) => ((p.p / rad + 180) % 360 + 360) % 360 - 180
const minPeriod = (p) => Math.max(tau / 1000, (p.xMax - p.xMin) / 64)
const hyperbola = (type) => type === 'fnReciprocal' || type === 'fnHyperbola'
const fractions = { quarter: .25, half: .5, period: 1 }

export function initMath(o) {
  const plot = defaultPlot(spec(o.type))
  // Show two complete periods and keep the first positive half-wave clear
  // of the trim tabs. Both signs of the quadratic open into the same window.
  if (o.type === 'fnSin')
    Object.assign(plot, { start: -Math.PI, xMin: -Math.PI, end: 3 * Math.PI, xMax: 3 * Math.PI, yMin: -1.25, yMax: 1.25 })
  if (o.type === 'fnQuadratic')
    Object.assign(plot, { a: .3, yMin: -3, yMax: 3 })
  return Object.assign(o, { quickCurve: true, plot })
}

function map(o, point, inverse = false) {
  const { xMin, xMax, yMin, yMax } = o.plot
  const sx = o.w / (xMax - xMin), sy = o.h / (yMin - yMax)
  const angle = (o.angle || 0) * rad, cos = Math.cos(angle), sin = Math.sin(angle)
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2
  if (inverse) {
    const x = point.x - cx, y = point.y - cy
    return { x: xMin + (cos * x + sin * y + o.w / 2) / sx, y: yMax + (cos * y - sin * x + o.h / 2) / sy }
  }
  const x = (point.x - xMin) * sx - o.w / 2, y = (point.y - yMax) * sy - o.h / 2
  return { x: cx + cos * x - sin * y, y: cy + sin * x + cos * y }
}

function nearestCycle(o, x, phase) {
  const p = o.plot, t = period(p), base = (phase - p.p) / p.w
  return base + Math.round((x - base) / t) * t
}

function controls(o) {
  const p = o.plot, { start, end, h, k, a, b } = p
  const points = []
  function add(id, label, x, y) {
    if (x >= p.xMin - 1e-8 && x <= p.xMax + 1e-8 && y >= p.yMin - 1e-8 && y <= p.yMax + 1e-8)
      points.push({ id, label, x, y })
  }
  if (o.type === 'fnSin') {
    // Choose grips near different portions of the visible trace. A short
    // clip may have no maximum or zero crossing: use the endpoint instead.
    const at = (f) => start + f * (end - start)
    const wave = (x) => k + a * Math.sin(p.w * x + p.p)
    const x = clamp(nearestCycle(o, at(.24), 0), start, at(.33))
    const peak = clamp(nearestCycle(o, at(.5), tau / 4), start, end)
    const t = clamp(nearestCycle(o, at(.78), 0), at(.67), end)
    const visible = (y) => clamp(y, p.yMin, p.yMax)
    add('phase', '相位 φ', x, visible(wave(x)))
    add('a', '振幅 A', peak, visible(k + a))
    add('period', '周期 T', t, visible(wave(t)))
    return points
  }
  add('center', o.type === 'fnQuadratic' ? '顶点' : '中心', h, k)
  const side = end - h >= h - start ? 1 : -1
  const span = side > 0 ? end - h : h - start
  const room = (sign) => sign > 0 ? p.yMax - k : k - p.yMin
  if (o.type === 'fnQuadratic') {
    const dx = Math.min(span, Math.sqrt(Math.max(0, room(a) / Math.abs(a)))) * .8
    add('a', '开口方向与宽窄', h + side * dx, k + a * dx ** 2)
  } else if (o.type === 'fnReciprocal') {
    const low = Math.abs(a) / room(a * side)
    const dx = Math.sqrt(Math.max(0, low * span))
    if (dx > 0) add('a', '开口方向与宽窄', h + side * dx, k + a * side / dx)
  } else if (o.type === 'fnHyperbola') {
    add('a', '实半轴与方向', h + side * a, k)
    const dy = Math.min(room(1) * .7, b * Math.sqrt(Math.max(0, (span / a) ** 2 - 1)) * .75)
    add('b', '虚半轴 b', h + side * a * Math.hypot(1, dy / b), k + dy)
  }
  return points
}

export function mathControls(o) {
  return controls(o).map((point) => ({ ...point, ...map(o, point) }))
}

// Keep an intentional half-branch anchored at its moving vertex or pole.
// Ordinary cuts stay at their mathematical abscissae.
function changed(o, changes) {
  const p = o.plot
  const patch = changePlot(spec(o.type), p, changes)
  if ('h' in changes && p.xMin < p.h && p.h < p.xMax) {
    if (p.start === p.h) patch.start = changes.h
    if (p.end === p.h) patch.end = changes.h
  }
  const next = fitQuickCurve(o, patch)
  if (next.plot.start < next.plot.xMin || next.plot.end > next.plot.xMax)
    throw Error('截取区间超出坐标范围')
  if (!curveVisible(o.type, next.plot)) throw Error('曲线超出显示范围')
  return next
}

function turn(o, delta) {
  const { h, k } = o.plot
  const before = map(o, { x: h, y: k })
  const next = { ...o, angle: (((o.angle || 0) + delta) % 360 + 360) % 360 }
  const after = map(next, { x: h, y: k })
  next.x += before.x - after.x
  next.y += before.y - after.y
  return next
}

export function dragMath(o, id, worldPoint, snap = true) {
  const q = controls(o).find((item) => item.id === id)
  if (!q) return o
  const p = o.plot, { h, k, w } = p
  const { x, y } = map(o, worldPoint, true)
  const dx = x - q.x, dy = y - q.y
  if (Math.hypot(dx, dy) < 1e-10) return o
  const near = (n, step, tolerance = .13) => {
    const nearest = Math.round(n / step) * step
    return snap && Math.abs(n - nearest) < step * tolerance ? nearest : n
  }
  const signed = (n) => (Math.sign(n) || Math.sign(p.a)) * clamp(Math.abs(n), .001, 10000)
  const update = () => {
    if (id === 'center') return changed(o, {
      h: p.axes ? clamp(near(x, 1), p.xMin, p.xMax) : near(x, 1),
      k: p.axes ? clamp(near(y, 1), p.yMin, p.yMax) : near(y, 1),
    })
    if (o.type === 'fnSin') {
      if (id === 'phase') return changed(o, { p: near(p.p - w * dx, Math.PI / 6) })
      if (id === 'period') {
        const t = clamp(near(period(p) + dx, tau / 4), minPeriod(p), 4 * (p.xMax - p.xMin))
        return changed(o, { w: Math.sign(w) * tau / t })
      }
      return changed(o, { a: signed(near(p.a + dy, .5)) })
    }
    if (o.type === 'fnQuadratic') {
      const delta = Math.max(Math.abs(x - h), 1e-5)
      return changed(o, { a: signed(near((y - k) / delta ** 2, .1)) })
    }
    if (o.type === 'fnReciprocal')
      return changed(o, { a: signed(near((y - k) * (x - h), .5)) })
    if (id === 'b') {
      const divisor = Math.sqrt(Math.max(1e-8, ((x - h) / p.a) ** 2 - 1))
      return changed(o, { b: clamp(near(Math.abs(y - k) / divisor, .5), .001, 10000) })
    }
    // Dragging a vertex rotates the transverse axis around the true center,
    // including when the curve's plot window itself is off center.
    const center = map(o, { x: h, y: k }), vertex = map(o, q)
    const angle = (t) => Math.atan2(t.y - center.y, t.x - center.x) / rad
    const delta = near(angle(worldPoint) - angle(vertex), 15)
    const a = Math.hypot(worldPoint.x - center.x, worldPoint.y - center.y) * (p.xMax - p.xMin) / o.w
    return turn(changed(o, { a: clamp(near(a, .5), .001, 10000) }), delta)
  }
  try { return update() } catch { return o }
}

// Shortcuts write real start/end coordinates, so both trim tabs and the
// existing function inspector keep editing exactly the same interval.
export function mathSpan(o, name) {
  const p = o.plot
  let { xMin: start, xMax: end } = p
  if (name === 'left') end = p.h
  if (name === 'right') start = p.h
  if (o.type === 'fnSin' && fractions[name]) {
    const len = fractions[name] * period(p)
    if (len > end - start + 1e-10) throw Error('当前范围不足，请缩短周期')
    const anchor = nearestCycle(o, 0, 0)
    start = clamp(anchor, start, Math.max(start, end - len))
    end = Math.min(end, start + len)
  }
  return changed(o, { start, end })
}

export function switchMath(o, type) {
  if (!hyperbola(o.type) || !hyperbola(type) || o.type === type) return o
  const old = o.plot, next = { ...old, a: Math.abs(old.a) }
  const width = old.xMax - old.xMin, height = old.yMax - old.yMin
  // a in the reciprocal is an area; the two conic parameters are lengths.
  if (type === 'fnHyperbola') {
    next.a = clamp(width / 5, .001, 10000)
    next.b = clamp(height / 5, .001, 10000)
  } else {
    delete next.b
    next.a = clamp(width * height / 48, .001, 10000)
    if (old.markers) next.markers = old.markers.map(({ branch, ...marker }) => marker)
  }
  const plot = readPlot(spec(type), next)
  const result = fitQuickCurve({ ...o, type }, plot)
  if (!curveVisible(type, result.plot)) throw Error('请先恢复完整曲线')
  return result
}


// Short labels and sampled curve silhouettes leave room for finger controls.
const paths = {
  left: 'M4 4Q10 20 18 20', right: 'M18 20Q26 20 32 4',
  full: 'M4 4Q18 36 32 4',
  half: 'M3 19C11 0 25 0 33 19', quarter: 'M6 19Q15 5 29 5',
  period: 'M2 12C7 0 13 0 18 12S29 24 34 12',
  wave: 'M2 12Q6 -1 10 12T18 12T26 12T34 12',
  reciprocal: 'M3 14Q13 14 14 21M22 3Q23 10 33 10',
  conic: 'M6 3Q21 12 6 21M30 3Q15 12 30 21',
  flip: 'M8 5V19M3 10L8 5L13 10 M28 19V5M23 14L28 19L33 14',
  rotate: 'M27 10A9 9 0 1 0 26 17M27 4V10H21',
  close: 'M12 6L24 18M12 18L24 6',
}
const svg = (d) => '<svg viewBox="0 0 36 24" width="36" height="24" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'
const button = (attr, name, content, active) => '<button type="button" title="' + name + '" aria-label="' + name +
  '" ' + attr + (active == null ? '' : ' aria-pressed="' + !!active + '"') + '>' + content + '</button>'
const rounded = (n) => +n.toPrecision(7)
function fields(o) {
  const p = o.plot, list = []
  const range = (key, label, value, min, max, step, unit = '') =>
    list.push({ key, label, value, min: Math.min(min, value), max: Math.max(max, value), step, unit })
  const base = o.quickRange || p
  const y = base.yMax - base.yMin
  if (o.type === 'fnSin') {
    range('a', '振幅 A', Math.abs(p.a), .01, Math.max(2, y / 2), .1)
    const count = waveField(o.type,p)
    if (count) list.push({ ...count, unit:'' })
    range('period', '周期 T', period(p), minPeriod(p), (p.xMax - p.xMin) * 2, .1)
    range('phase', '相位 φ', deg(p), -180, 180, 15, '°')
  } else {
    const conic = o.type === 'fnHyperbola'
    range('a', conic ? '实半轴 a' : '系数 a', p.a, conic ? .001 : -3, conic ? (base.xMax - base.xMin) / 2 : 3, .1)
    if (conic) range('b', '虚半轴 b', p.b, .001, y / 2, .1)
    range('h', '横移 h', p.h, base.xMin, base.xMax, .1)
  }
  range('k', '纵移 k', p.k, base.yMin, base.yMax, .1)
  return list
}

function fieldRow({ key, label, value, min, max, unit }) {
  return '<div class="model-range" data-row="' + key + '"><div><span>' + label + '</span>' +
    button('data-number="' + key + '"', '输入' + label, rounded(value) + unit) + '</div><div>' +
    button('data-step="-1"', '减小' + label, '−') +
    '<input type="range" step="any" min="' + min + '" max="' + max + '" aria-label="' + label +
    '" data-math="' + key + '" value="' + value + '">' +
    button('data-step="1"', '增大' + label, '＋') + '</div></div>'
}

function actions(o) {
  const p = o.plot, type = o.type
  const trig = type === 'fnSin', conic = type === 'fnHyperbola'
  const both = p.start === p.xMin && p.end === p.xMax
  const row = (content) => '<div class="model-modes">' + content + '</div>'
  const mode = (type, label, icon) => button('data-curve="' + type + '"', label, svg(paths[icon]) + label, o.type === type)
  const span = (key, name, path, active) => button('data-span="' + key + '"', name, svg(path), active)
  let controls = ''
  if (hyperbola(type)) controls += row(mode('fnReciprocal', '反比例', 'reciprocal') + mode('fnHyperbola', '标准式', 'conic'))
  if (trig) {
    const unit = (p.end - p.start) / period(p)
    controls += row(span('quarter', '四分之一周期', paths.quarter, Math.abs(unit - .25) < 1e-7) +
      span('half', '半周期', paths.half, Math.abs(unit - .5) < 1e-7) +
      span('period', '一周期', paths.period, Math.abs(unit - 1) < 1e-7) +
      span('full', '完整区间', paths.wave, both))
  } else {
    const full = conic ? paths.conic : hyperbola(type) ? paths.reciprocal : paths.full
    const [left, right] = hyperbola(type) ? full.match(/M[^M]+/g) : [paths.left, paths.right]
    controls += row(span('left', '左半支', left, p.end === p.h && p.start === p.xMin) +
      span('full', '完整区间', full, both) + span('right', '右半支', right, p.start === p.h && p.end === p.xMax) +
      button('data-flip', conic ? '绕中心旋转 90°' : '反转开口', svg(conic ? paths.rotate : paths.flip)))
  }
  const toggle = (key, title, path) => button('data-guide="' + key + '"', title, svg(path) + title, !!p[key])
  const features = trig ? 'M2 12H34 M10 5V12M26 12V19 M7 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M23 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'
    : hyperbola(type) ? 'M5 5Q13 12 5 19 M31 5Q23 12 31 19 M16 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'
    : 'M5 3Q18 33 31 3 M18 2V6 M18 10V13 M15 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0'
  return controls + row(toggle('features', featureLabel(type), features) +
    (hasAsymptotes(type, p) ? toggle('asymptotes', '渐近线', conic
      ? 'M4 4L10 7 M14 10L22 14 M26 17L32 20 M4 20L10 17 M14 14L22 10 M26 7L32 4'
      : 'M4 12H10 M15 12H21 M26 12H32 M18 2V7 M18 17V22') : ''))
}

export function setMathValue(o, key, n) {
  const p = o.plot
  if (!Number.isFinite(n)) throw Error('请输入数值')
  if (key==='cycles') return changed(o,{ w:waveFrequency(o.type,p,n) })
  if (key === 'period') {
    if (n < minPeriod(p)) throw Error('周期过短')
    return changed(o, { w: Math.sign(p.w) * tau / n })
  }
  if (key === 'phase') return changed(o, { p: n * rad })
  if (key === 'a' && o.type === 'fnSin') {
    if (n <= 0) throw Error('振幅应大于 0')
    return changed(o, { a: Math.sign(p.a) * n })
  }
  return changed(o, { [key]: n })
}

export function mathPanel(initial, apply, close) {
  const root = document.createElement('div')
  root.className = 'model-panel line-math'
  let o = initial, options
  const get = (key) => options.find((field) => field.key === key)
  function render(error = '') {
    const scroll = root.querySelector('.model-list')?.scrollTop || 0
    options = fields(o)
    root.innerHTML = '<div class="model-title"><strong>' + spec(o.type).name + '</strong>' +
      '<span role="status"></span>' + button('data-close', '关闭调节面板', svg(paths.close)) + '</div>' +
      '<div class="model-list">' + actions(o) + options.map(fieldRow).join('') + '</div>'
    root.querySelector('.model-list').scrollTop = scroll
    root.querySelector('[role=status]').textContent = error
  }
  function cancel() {
    if (!root.previewing) return
    root.previewing = false
    apply(o, true)
  }
  function update(action, live = false) {
    let next
    try { next = action() } catch (error) {
      cancel()
      if (live) root.querySelector('[role=status]').textContent = error.message
      else render(error.message)
      return
    }
    root.previewing = live
    apply(next, live)
    if (live) {
      root.querySelector('[role=status]').textContent = ''
      for (const f of fields(next)) {
        root.querySelector('[data-number="' + f.key + '"]').textContent = rounded(f.value) + f.unit
        if (f.key==='cycles' || f.key==='period')
          root.querySelector('[data-math="' + f.key + '"]').value = f.value
      }
    } else {
      o = next
      render()
    }
  }
  root.onclick = (e) => {
    const a = e.target.closest('button')?.dataset
    if (!a) return
    if ('close' in a) return close()
    if ('flip' in a) return update(() => o.type === 'fnHyperbola' ? turn(o, 90) : changed(o, { a: -o.plot.a }))
    if (a.guide) return update(() => ({ ...o, plot: { ...o.plot, [a.guide]: !o.plot[a.guide] } }))
    if (a.curve) return update(() => switchMath(o, a.curve))
    if (a.span) return update(() => mathSpan(o, a.span))
    if (a.step) {
      const f = get(e.target.closest('[data-row]').dataset.row)
      return update(() => setMathValue(o, f.key, rounded(f.value + Number(a.step) * f.step)))
    }
    if (a.number) {
      const f = get(a.number), input = document.createElement('input')
      input.type = 'number'
      input.step = 'any'
      input.value = rounded(f.value)
      input.dataset.exact = f.key
      input.setAttribute('aria-label', f.label)
      e.target.closest('button').replaceWith(input)
      input.focus()
      input.select()
      input.onblur = () => {
        if (!input.isConnected) return
        const n = input.valueAsNumber
        if (n === rounded(f.value) || input.value === '') return render()
        update(() => setMathValue(o, f.key, n))
      }
    }
  }
  function change(e, live) {
    const t = e.target, key = t.dataset.math
    if (!key) return
    const f = get(key)
    const n = key==='cycles' ? clamp(Math.round(t.valueAsNumber/f.step)*f.step,f.min,f.max)
      : key === 'phase' ? Math.round(t.valueAsNumber) : +t.valueAsNumber.toFixed(3)
    update(() => setMathValue(o, key, n), live)
  }
  root.oninput = (e) => change(e, true)
  root.onchange = (e) => change(e, false)
  root.onkeydown = (e) => {
    if (e.isComposing || !e.target.dataset.exact) return
    if (e.key === 'Enter') e.target.blur()
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.target.onblur = null
      render()
    }
  }
  let rangeStart
  root.onpointerdown = ({ target }) => {
    if (target.type === 'range') rangeStart = target.value
  }
  root.onpointerup = ({ target }) => {
    // Chromium skips change if the slider returns to its initial value.
    if (target.type === 'range' && target.value === rangeStart && root.previewing) {
      cancel()
      render()
    }
  }
  root.onpointercancel = () => {
    if (root.previewing) {
      cancel()
      render()
    }
  }
  root.dispose = () => {
    if (root.contains(document.activeElement)) document.activeElement.blur()
    cancel()
  }
  render()
  return root
}
