import { curveParamError, curvePresets } from './curves.js'
import { waveCount, waveField, waveFrequency } from './waveCount.js'
import { esc, icon } from './ui.js'

const button = (attributes, label, content) =>
  '<button type="button" ' + attributes + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' + content + '</button>'

function ends(key, title) {
  const side = key === 'rightEnd' ? ' transform="translate(28 0) scale(-1 1)"' : ''
  const options = [['none','无标记'], ['open','空心'], ['solid','实心']]
  return '<div role="group" aria-label="' + title + '"><span>' + title + '</span>' +
    options.map(([style, name]) => {
      const line = style === 'none' ? 'M4 10H25' : 'M13 10H25'
      const dot = style === 'none' ? '' :
        '<circle cx="8" cy="10" r="5" fill="' + (style === 'open' ? 'none' : 'currentColor') + '"/>'
      return button('data-end="' + key + '" data-style="' + style + '"', title + ' · ' + name,
        '<svg aria-hidden="true" width="28" height="20" fill="none" stroke="currentColor" stroke-width="2">' +
        '<g' + side + '><path d="' + line + '"/>' + dot + '</g></svg>')
    }).join('') + '</div>'
}

// Use classroom-sized ranges for dragging. Exact entry still accepts the full
// domain of each coefficient, and expands the slider to fit a larger value.
function bounds(field, plot) {
  const { key } = field
  if (key==='cycles') return field
  let step = key === 'n' ? 1 : field.step, max = field.max
  if (key === 'w') {
    max = Math.min(max, 128 * Math.PI / (plot.xMax - plot.xMin))
    step = Math.min(step, 10 ** Math.floor(Math.log10(max / 4)))
  }
  const size = Math.max(Math.abs(plot[key]), key === 'n' ? 8 : key === 'p' ? 2 * Math.PI : 5)
  const hi = Math.min(max, size)
  return { min: Math.max(field.min, -hi), max: hi, step, limit: max }
}

const precision = n => +n.toPrecision(12)
function adjust(field, plot, type, direction, raw) {
  const { key } = field
  if (key==='cycles') {
    const { min, max, step, value, limit } = field
    const n = raw==null ? precision(value+direction*step) : Math.round(raw/step)*step
    return Math.max(min,Math.min(raw==null?limit:max,n))
  }
  const { step, min, max, limit } = bounds(field, plot)
  const lower = raw != null ? min : Math.max(field.min, -limit)
  let n = raw == null ? precision(plot[key] + direction * step) : precision(Math.round(raw / step) * step)
  // Let a single step reach the opposite sign, skipping forbidden values.
  if (!n && (key === 'w' || (key === 'a' && type !== 'fnLinear'))) n = direction * step
  if (key === 'b' && (type === 'fnExp' || type === 'fnLog') && n === 1)
    n = precision(1 + direction * step)
  return Math.min(raw == null ? limit : max, Math.max(lower, n))
}

function row({ key, label }) {
  const phase = key === 'p' ? button('data-phase="-1"', '相位减 π/2', '−π/2') +
    button('data-phase="1"', '相位加 π/2', '+π/2') : ''
  return '<div class="model-range" data-row="' + key + '"><div><span>' + esc(label) + '</span>' + phase +
    button('data-number="' + key + '"', '输入' + label, '') + '</div><div>' +
    button('data-step="-1"', '减小' + label, '−') +
    '<input type="range" step="any" aria-label="' + esc(label) + '" data-coeff="' + key + '">' +
    button('data-step="1"', '增大' + label, '＋') + '</div></div>'
}

export function graphPanel({ curve, preview, commit, cancel, close, fit }) {
  const root = document.createElement('div')
  root.className = 'model-panel graph-panel'
  const spec = curvePresets.find(s => s.type === curve.type)
  const count = () => waveField(curve.type,curve.plot)
  const field = key => key==='cycles'?count():spec.coeffs.find(f => f.key === key)
  const valueOf = (key,p) => key==='cycles'?waveCount(curve.type,p):p[key]
  const coefficients = spec.coeffs.slice()
  if (count()) {
    if (curve.type!=='fnTan') coefficients[0] = {...coefficients[0], label:'振幅系数 a'}
    coefficients.splice(1,0,count())
  }
  const params = patch => 'cycles' in patch
    ? {w:waveFrequency(curve.type,curve.plot,patch.cycles)} : patch
  const formula = esc(spec.formula).replace(/\^\((.+)\)/, '<sup>$1</sup>').replace('logᵦ', 'log<sub>b</sub>')
  root.innerHTML = '<div class="model-title">' + icon('ChartSpline') + '<strong>' + esc(spec.name) + '</strong>' +
    button('data-reset', '重置系数', icon('RefreshCw', 16) + '重置') +
    button('data-close', '关闭调节面板', icon('X')) + '</div>' +
    '<div class="graph-formula" role="status">' + formula + '</div>' +
    '<div class="model-list"><div class="graph-tools">' +
    button('data-toggle="reference"', '保留原图对比',
      '<svg width="25" height="20" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true">' +
      '<path d="M1 17Q12 17 23 2"/><path d="M1 12Q12 12 22 1" stroke-dasharray="3 2"/></svg>保留原图') +
    button('data-toggle="readout"', '显示标点坐标', icon('Focus') + '坐标读数') +
    (fit ? button('data-extend', '保持单位长度，扩展纵向显示范围', icon('Maximize2',15) + '扩框') : '') +
    '</div>' + coefficients.map(row).join('') +
    '<div class="graph-ends">' + ends('leftEnd', '起点') + ends('rightEnd', '终点') + '</div></div>'
  const status = root.querySelector('[role=status]')
  let pending
  function sync(error) {
    const p = curve.plot
    status.classList.toggle('warn', !!error)
    if (error) status.textContent = error
    else status.innerHTML = formula
    for (const el of root.querySelectorAll('[data-toggle]'))
      el.setAttribute('aria-pressed', !!p[el.dataset.toggle])
    for (const el of root.querySelectorAll('[data-end]'))
      el.setAttribute('aria-pressed', (p[el.dataset.end] || 'none') === el.dataset.style)
    for (const el of root.querySelectorAll('[data-coeff]')) {
      const key = el.dataset.coeff
      const { min, max } = bounds(field(key), p)
      el.min = min
      el.max = max
      el.value = valueOf(key,p)
      const n = root.querySelector('[data-number="' + key + '"]')
      if (n) n.textContent = +valueOf(key,p).toPrecision(7)
    }
  }
  function discard() {
    if (!pending) return false
    // End a native slider drag even when Esc arrives before pointerup.
    const slider = root.querySelector('[data-coeff="' + Object.keys(pending)[0] + '"]')
    root.previewing = false
    pending = null
    slider.replaceWith(slider.cloneNode())
    cancel()
    sync()
    return true
  }
  function apply(patch) {
    try { patch = params(patch) } catch (err) {
      discard()
      return sync(err.message)
    }
    const error = curveParamError(curve.type, { ...curve.plot, ...patch })
    if (error || Object.keys(patch).every(key => curve.plot[key] === patch[key])) {
      discard()
      return sync(error)
    }
    root.previewing = false
    pending = null
    const next = commit(patch)
    if (next) curve = next
    else cancel()
    sync()
  }
  function edit(target, key) {
    const input = document.createElement('input')
    input.type = 'number'
    input.step = 'any'
    input.value = valueOf(key,curve.plot)
    input.dataset.exact = key
    input.setAttribute('aria-label', field(key).label)
    target.replaceWith(input)
    input.focus()
    input.select()
    input.onblur = () => {
      const value = input.valueAsNumber
      input.replaceWith(target)
      if (Number.isFinite(value)) apply({ [key]: value })
    }
  }
  root.onclick = e => {
    const target = e.target.closest('button')
    if (!target) return
    const a = target.dataset
    if ('close' in a) return close()
    if (pending) return
    if ('extend' in a) {
      const next = fit()
      if (next) curve = next
      return sync()
    }
    if ('reset' in a)
      return apply(Object.fromEntries(spec.coeffs.map(f => [f.key, Math.min(f.default, bounds(f, curve.plot).limit)])))
    if (a.toggle) return apply({ [a.toggle]: !curve.plot[a.toggle] })
    if (a.end) {
      if (target.getAttribute('aria-pressed') !== 'true') apply({ [a.end]: a.style })
      return
    }
    if (a.number) return edit(target, a.number)
    if (a.phase) return apply({ p: curve.plot.p + Number(a.phase) * Math.PI / 2 })
    if (a.step) {
      const key = target.closest('[data-row]').dataset.row
      apply({ [key]: adjust(field(key), curve.plot, curve.type, Number(a.step)) })
    }
  }
  root.oninput = e => {
    const input = e.target, key = input.dataset.coeff
    if (!key) return
    const value = input.valueAsNumber
    const direction = value < valueOf(key,curve.plot) ? -1 : 1
    const patch = { [key]: adjust(field(key), curve.plot, curve.type, direction, value) }
    if (pending?.[key] === patch[key]) return
    pending = patch
    root.previewing = true
    const next = preview(params(patch))
    if (!next) return discard()
    if (status.classList.contains('warn')) {
      status.classList.remove('warn')
      status.innerHTML = formula
    }
    const related = count() && (key==='cycles' || key==='w') ? ['cycles','w'] : [key]
    for (const k of related) {
      const n = valueOf(k,next.plot)
      root.querySelector('[data-number="' + k + '"]').textContent = +n.toPrecision(7)
      if (k!==key) root.querySelector('[data-coeff="' + k + '"]').value = n
    }
  }
  // Native change normally fires on release. Returning exactly to the initial
  // value can suppress it, so pointerup also finalizes any pending preview.
  root.onchange = root.onpointerup = e => {
    if (pending && e.target.dataset.coeff in pending) apply(pending)
  }
  root.onpointercancel = discard
  root.onpointerdown = e => {
    if (pending) e.preventDefault()
  }
  root.onkeydown = e => {
    if (e.isComposing) return
    const key = e.target.dataset.coeff
    if (key && ['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key)) {
      // step=any gives native range inputs a 1% keyboard step, which can be
      // smaller than one integer exponent or larger than a useful phase step.
      e.preventDefault()
      e.stopPropagation()
      const direction = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1
      if (!pending) apply({ [key]: adjust(field(key), curve.plot, curve.type, direction) })
      return
    }
    if (!e.target.dataset.exact || !['Escape','Enter'].includes(e.key)) return
    e.stopPropagation()
    e.preventDefault()
    if (e.key === 'Escape') e.target.value = ''
    e.target.blur()
  }
  root.cancelGesture = discard
  root.dispose = () => {
    discard()
    if (root.contains(document.activeElement)) document.activeElement.blur()
  }
  sync()
  return root
}
