import { esc, icon } from './ui.js'
import { centerTrace } from './lineGeometry.js'

const lines = ['line', 'poly', 'arc', 'fnQuadratic', 'fnSin', 'free', 'fnReciprocal', 'semi']
const arrows = ['arrow', 'double', 'ray', 'dimension']
const straight = ['line', 'arrow', 'double', 'ray']
const switches = ['snap', 'pin', 'guides', 'showCenter']
const labels = {
  line: '直线', poly: '折线', arc: '圆弧', fnQuadratic: '抛物线', fnSin: '正弦曲线',
  free: '自由曲线', fnReciprocal: '反比例函数与双曲线', semi: '半圆',
  arrow: '单向箭头', double: '双向箭头', ray: '光路箭头', dimension: '尺寸标注',
}
const samples = {
  line: 'M6 23L42 5',
  poly: 'M5 22L16 7L29 21L43 6',
  arc: 'M4 20A23 23 0 0 1 44 20',
  fnQuadratic: 'M7 4Q24 45 41 4',
  fnSin: 'M3 14C10 0 17 0 24 14S38 28 45 14',
  free: 'M4 22C11 9 25 31 25 15S42 3 44 10',
  fnReciprocal: 'M3 16Q20 16 21 26M27 2Q28 12 45 12',
  semi: 'M6 23A18 18 0 0 1 42 23',
  arrow: 'M4 14H40', double: 'M8 14H40',
  ray: 'M3 14H45',
  dimension: 'M8 14H15M33 14H40',
}
const dashNames = { solid: '实线', dash: '虚线', dot: '点线', dashdot: '点划线' }
const dashArray = { solid: '', dash: '8 6', dot: '.1 6', dashdot: '10 5 .1 5' }
const colors = [
  ['auto', '自动黑白 · 随画布背景切换'], ['#ff615f', '红色'], ['#ffcf45', '黄色'],
  ['#38cf91', '绿色'], ['#539dff', '蓝色'],
]
const palette = [
  'eef2f9 ffd6d6 ffdfbb fff3b3 cff4ac b6f1ff dbd0ff ffcfea',
  'cad3de ff9595 ffb46c ffe572 94df68 69e1c5 82baff ff94c9',
  '8fa2b4 fa424a ff7439 f7b516 4eca53 13b6af 3677fb b177f5',
  '4c6071 c91d37 d94c11 cf8a00 218331 038a75 164bc2 6a2cbb',
  '0f1b27 78172a 83320c 795305 1d5024 0d4e45 0e2e73 422074',
].join(' ').split(' ')

function svg(content, box = '0 0 48 28', size = '') {
  return '<svg aria-hidden="true" ' + size + ' viewBox="' + box + '" fill="none" stroke="currentColor" ' +
    'stroke-linecap="round" stroke-linejoin="round" stroke-width="2">' + content + '</svg>'
}
function mark(kind, dash = 'solid', width = 2, size = 8, dock = false) {
  if (kind === 'fnHyperbola') kind = 'fnReciprocal'
  const path = dock && kind === 'line' ? 'M4 14H44' : samples[kind] || samples.line
  const style = dashArray[dash] ? ' stroke-dasharray="' + dashArray[dash] + '"' : ''
  const shaft = '<path d="' + path + '" stroke-width="' + width + '"' + style + '/>'
  const tip = (x, y, a) => '<path transform="translate(' + x + ' ' + y + ') rotate(' + a + ') scale(' + size +
    ')" stroke="none" fill="currentColor" d="M0 0L-1 -.48V.48Z"/>'
  if (kind === 'ray') return shaft + tip(24 + size/2, 14, 0)
  if (!arrows.includes(kind)) return shaft
  return shaft + tip(46, 14, 0) + (kind !== 'arrow' ? tip(2, 14, 180) : '') +
    (kind === 'dimension' ? '<path d="M30 5l-4 17M27 17c3-8-7-9-8-1s6 7 8 1"/>' : '')
}

// Use the full square on the compact dock, keeping the fixed chevron clear.
export function dockIcon(state) {
  const { kind, dash, sw, stroke } = state
  const color = /^#[0-9a-f]{6}$/i.test(stroke) ? stroke : 'currentColor'
  const width = Math.min(7, 2.7 + (sw || 2) * .45)
  const size = Math.min(14, 8 + (state.arrowSize || 16) / 6)
  const rotate = straight.includes(kind) ? ' transform="rotate(-40 24 14)"' : ''
  const art = mark(kind, dash, width, size, true)
  return svg('<g color="' + color + '"' + rotate + '>' + art + '</g>', '0 -10 48 48', 'width="21" height="21"')
}
const button = (attrs, name, html) =>
  '<button type="button" ' + attrs + ' aria-label="' + esc(name) + '" title="' + esc(name) + '">' + html + '</button>'
const row = (name, content) => '<div class="lm-' + name + '">' + content + '</div>'
const pin = svg('<path d="m14 2 8 8-5 1-4 5-1 5-9-9 5-1 5-4ZM8 16l-6 6"/>', '0 0 24 24')
const presets = (items) => row('kinds', items.map((k) =>
  button('data-kind="' + k + '"', labels[k], svg(mark(k)))).join(''))
const dashes = row('dashes', Object.entries(dashNames).map(([k, label]) =>
  button('data-dash="' + k + '"', label, svg('<path d="M3 14H45" stroke-width="2.7" stroke-dasharray="' +
    (dashArray[k] || 'none') + '"/>'))).join(''))
const widths = row('widths', [1, 2, 3, 5, 8].map((w) =>
  button('data-sw="' + w + '"', w + ' 像素', svg('<path d="M6 14H42" stroke-width="' + w + '"/>'))).join(''))
const chip = (c, label) => button('data-stroke="' + c + '" style="--chip:' +
  (c === 'auto' ? 'linear-gradient(115deg, #fff 49%, #1c293b 51%)' : c) + '"', label, '')
const colorRow = row('colors', colors.map(([c, name]) => chip(c, name)).join('') +
  button('data-palette', '更多颜色', icon('Palette', 23)))
const colorGrid = row('palette', palette.map((hex, i) =>
  chip('#' + hex, ['灰', '红', '橙', '黄', '绿', '青', '蓝', '紫'][i % 8] + ' ' + (1 + Math.floor(i / 8)))).join('')) +
  row('bottom', button('data-back', '返回样式', icon('ChevronLeft', 22)) +
    '<input type="color" aria-label="自定义颜色" title="自定义颜色" data-custom>' +
    button('data-back', '完成选色', icon('Check', 22)))

const range = (f, numeric = true) => {
  const key = esc(f.key), label = esc(f.label)
  const limits = ' min="' + f.min + '" max="' + f.max + '"'
  return '<input type="range" data-range="' + key + '" aria-label="' + label + '" title="' + label + '"' +
    limits + ' step="' + (f.step || 1) + '">' +
    (numeric ? '<input type="number" data-number="' + key + '" aria-label="输入' + label +
      '" step="any"' + limits + '>' + (f.unit ? '<span>' + esc(f.unit) + '</span>' : '') : '')
}
const heads = row('heads', [10, 16, 24].map((n, i) =>
  button('data-size="' + n + '"', ['小箭头', '中箭头', '大箭头'][i],
    svg('<path d="M5 14H33"/><path d="M42 14l-' + n + ' -' + (n * .46) + 'v' + (n * .92) + 'Z" fill="currentColor" stroke="none"/>')))
  .join('') + range({ key: 'arrowSize', label: '箭头尖大小', min: 2, max: 64 }, false))
const dimensions = row('symbols', ['L', 'd', 'h', 'r', 'Δx'].map((s) =>
  button('data-symbol="' + s + '"', '标注 ' + s, s)).join('') +
  button('data-guides', '两端界线', svg('<path d="M2 2V26M46 2V26"/>' + mark('double')))) +
  row('label', '<input data-label type="text" aria-label="尺寸标注文字" maxlength="24" placeholder="d">' +
    icon('BetweenVerticalStart', 18) + range({ key: 'offset', label: '标注位置', min: -100, max: 100 }))
const field = (f) => f.key === 'side'
  ? row('kinds', button('data-side="0"', '正向半圆', svg(mark('semi'))) +
    button('data-side="1"', '反向半圆', svg('<g transform="rotate(180 24 14)">' + mark('semi') + '</g>')))
  : row('field', '<span>' + esc(f.label) + '</span>' + range(f))
const constrain = (key, value) => key === 'sweep' && Math.abs(value) < 2 ? (value < 0 ? -2 : 2) : value

export function lineMenu(initial, onChange, close, options = {}) {
  const root = document.createElement('div')
  root.className = 'line-menu'
  const state = { stroke: 'auto', sw: 3, dash: 'solid', arrowSize: 16, label: 'd', offset: 0, ...initial }
  const fields = options.fields || []
  for (const field of fields) state[field.key] = field.value
  const find = (s) => root.querySelector(s)
  let liveKey = '', expanded = false
  function render() {
    const kinds = options.edit
      ? (straight.includes(state.kind) ? straight : [])
      : (arrows.includes(state.kind) ? arrows : lines)
    root.innerHTML = expanded ? colorGrid :
      (kinds.length ? presets(kinds) : '') + dashes + widths + colorRow +
      (arrows.includes(state.kind) || state.kind === 'arcArrow' ? heads : '') + (state.kind === 'dimension' ? dimensions : '') +
      fields.map(field).join('') +
      row('bottom', button('data-snap', '几何吸附', icon('Magnet', 22)) +
        (centerTrace(state.kind) ? button('data-show-center', '显示圆心', icon('centerDot', 22)) : '') +
        (options.math ? button('data-math', '调节曲线与截取范围', icon('SlidersHorizontal', 22)) : '') +
        (options.edit ? button('data-close', '完成', icon('Check', 22)) : button('data-pin', '连续绘制', pin)))
    sync()
    if (root.isConnected) options.reposition?.()
  }
  function sync() {
    const values = { ...state, size: state.arrowSize, symbol: state.label }
    for (const b of root.querySelectorAll('button')) {
      const key = Object.keys(b.dataset)[0]
      if (switches.includes(key)) b.setAttribute('aria-pressed', !!values[key])
      else if (key in values) b.setAttribute('aria-pressed', String(values[key]) === b.dataset[key])
    }
    for (const input of root.querySelectorAll('input')) {
      const a = input.dataset
      if ('label' in a) input.value = state.label || 'd'
      else if ('custom' in a) input.value = state.stroke === 'auto' ? '#ffffff' : state.stroke
      else input.value = state[a.number || a.range]
    }
    const paletteButton = find('[data-palette]')
    if (paletteButton) {
      const custom = !colors.some(([color]) => color === state.stroke)
      paletteButton.style.setProperty('--sample', custom ? state.stroke : 'transparent')
      paletteButton.setAttribute('aria-pressed', custom)
    }
  }
  function change(key, value) {
    if (liveKey === key && state[key] === value) return cancelPreview()
    root.previewing = false
    liveKey = ''
    if (state[key] !== value) {
      state[key] = value
      const patch = { [key]: value }
      if (options.edit && key === 'kind' && arrows.includes(value)) patch.arrowSize = state.arrowSize
      Object.assign(state, onChange(patch, false))
    }
    if (key === 'kind' || expanded) {
      expanded = false
      render()
    } else sync()
  }
  function cancelPreview() {
    if (!liveKey) return
    const key = liveKey
    liveKey = ''
    root.previewing = false
    onChange({ [key]: state[key] }, true)
    sync()
  }
  root.onclick = (e) => {
    const target = e.target.closest('button')
    if (!target) return
    const a = target.dataset
    if ('close' in a) return close()
    if ('math' in a) return options.math()
    if ('palette' in a || 'back' in a) {
      expanded = 'palette' in a
      return render()
    }
    for (const key of switches) if (key in a) return change(key, !state[key])
    if (a.symbol) return change('label', a.symbol)
    if (a.size) return change('arrowSize', +a.size)
    if ('side' in a) return change('side', +a.side)
    if (a.sw) return change('sw', +a.sw)
    for (const key of ['dash', 'kind', 'stroke']) if (a[key]) return change(key, a[key])
  }
  root.oninput = (e) => {
    const t = e.target
    if (t.type !== 'range') return
    liveKey = t.dataset.range
    root.previewing = true
    const number = t.parentElement.querySelector('[data-number]')
    const value = constrain(liveKey, t.valueAsNumber)
    if (number) number.value = value
    onChange({ [liveKey]: value }, true)
  }
  root.onchange = (e) => {
    const t = e.target
    if (t.type === 'color') return change('stroke', t.value)
    if (t.type === 'text') return change('label', t.value.replace(/[\u0000-\u001f]/g, '').trim() || 'd')
    if (!Number.isFinite(t.valueAsNumber)) return sync()
    const key = t.dataset.number || t.dataset.range
    change(key, constrain(key, Math.max(+t.min, Math.min(+t.max, t.valueAsNumber))))
  }
  root.onkeydown = (e) => {
    if (e.isComposing || !e.target.matches('input[type=text],input[type=number]')) return
    if (e.key === 'Enter') e.target.blur()
    if (e.key === 'Escape') {
      e.stopPropagation()
      sync()
      e.target.blur()
    }
  }
  // A range dragged back to its initial step fires input but no change.
  // Compare the native value, since the stored sweep can be fractional.
  let rangeStart
  root.onpointerdown = ({ target }) => {
    if (target.type === 'range') rangeStart = target.value
  }
  root.onpointerup = ({ target }) => {
    if (target.type === 'range' && target.value === rangeStart) cancelPreview()
  }
  root.onpointercancel = cancelPreview
  root.dispose = () => {
    if (root.contains(document.activeElement)) document.activeElement.blur()
    cancelPreview()
  }
  render()
  if (options.focusLabel) queueMicrotask(() => {
    const label = find('[data-label]')
    label?.focus()
    label?.select()
  })
  return root
}
