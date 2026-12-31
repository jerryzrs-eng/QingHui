import { addArrows } from './shapeArrows.js'
import { addDiagrams } from './shapeDiagrams.js'
import { addDecorations } from './shapeDecorations.js'
import { addPhysics } from './shapePhysics.js'
import { fieldModel, magneticPath } from './physicsField.js'

// Presets share a 100 × 100 viewBox. The same outlines drive Canvas rendering,
// hit testing, and SVG previews. Detail lines are stroked but never filled.
export const categories = [
  '矩形', '基本形状', '线条与连接符', '函数曲线', '物理', '箭头', '公式', '流程图', '星与旗帜', '标注', '动作按钮', '符号与图示',
]
export const presets = []
let category
const param = (key, label, min, max, value) => ({ key, label, min, max, step: 1, default: value })
function add(type, name, body, options = {}) {
  presets.push({ category, type, name, body, aspect: 1, params: [], ...options })
}

// Keep one recent normalized path per preset. Resizing and recoloring reuse it.
const cache = new WeakMap()
function paths(spec, values) {
  const body = typeof spec.body === 'function' ? spec.body(values) : spec.body
  const detail = typeof spec.detail === 'function' ? spec.detail(values) : spec.detail
  const vectors = typeof spec.vectors === 'function' ? spec.vectors(values) : spec.vectors
  return { body, detail, vectors }
}

// Transform the shaft first. Its true direction and length determine a
// symmetric, solid tip in the final frame, including mid-line arrows.
function vectorPaths(spec, vectors, w, h, icon = false) {
  let shafts = '', tips = ''
  for (const [x, y, u, v, size = 14, t = 1] of vectors) {
    const ax = x * w / 100, ay = y * h / 100
    const dx = (u - x) * w / 100, dy = (v - y) * h / 100
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) continue
    const px = ax + t * dx, py = ay + t * dy
    const n = Math.min(icon ? 3.6 : size, len * t * .72) / len
    const a = dx * n, b = dy * n
    const cx = px - a, cy = py - b
    tips += 'M' + px + ' ' + py +
      'L' + (cx + b * .43) + ' ' + (cy - a * .43) +
      'L' + (cx - b * .43) + ' ' + (cy + a * .43) + 'Z'
    if (!spec.tipsOnly) {
      const k = t === 1 ? 1 - .9 * n : 1
      shafts += 'M' + ax + ' ' + ay + 'L' + (ax + dx * k) + ' ' + (ay + dy * k)
    }
  }
  return { shafts, tips }
}

export function presetPaths(spec, values, w, h, o) {
  if (spec.lattice) {
    const { rows, cols } = fieldModel.normalize(o, o.physics)
    return { path: magneticPath(w, h, rows, cols, spec.type === 'phyMagneticOut') }
  }
  let item = cache.get(spec)
  if (!item || spec.params.some(({ key }) => values[key] !== item.values[key])) {
    const { body, detail, vectors } = paths(spec, values)
    item = { values, outline: new Path2D(body), lines: detail && new Path2D(detail), vectors }
    cache.set(spec, item)
  }
  // Keep angle annotations geometrically accurate in a stretched frame.
  const side = Math.min(w, h)
  const transform = spec.equalScale
    ? new DOMMatrix().translateSelf(0, h - side).scaleSelf(side / 100)
    : new DOMMatrix().scaleSelf(w / 100, h / 100)
  if (spec.route) {
    if (o.flipY) transform.translateSelf(0, 100).scaleSelf(1, -1)
    if (o.flipX) transform.translateSelf(100, 100).scaleSelf(-1, -1)
  }
  if (spec.turn) transform.translateSelf(50, 50).rotateSelf(spec.turn).translateSelf(-50, -50)
  const path = new Path2D()
  path.addPath(item.outline, transform)
  spec.marks?.(path, o)
  const lines = item.lines && new Path2D()
  if (lines) lines.addPath(item.lines, transform)
  if (item.vectors) {
    if (item.w !== w || item.h !== h) {
      const { shafts, tips } = vectorPaths(spec, item.vectors, w, h)
      item.shafts = new Path2D(shafts)
      item.tips = new Path2D(tips)
      item.w = w
      item.h = h
    }
    // A filled object (e.g. the weight block) keeps its interior untouched.
    if (spec.strokeOnly) path.addPath(item.shafts)
    else lines.addPath(item.shafts)
    return { path, lines, head: item.tips }
  }
  const head = spec.heads && connectorHeads(spec, values, w, h, o)
  return { path, lines, head }
}

// Arrowheads are constructed after scaling so a wide or tall connector
// retains a symmetric tip and an absolute, configurable head length.
function connectorHeads(spec, values, w, h, o) {
  const head = new Path2D()
  const sx = o.flipX ? -1 : 1
  const sy = o.flipY ? -sx : sx
  function tip(side) {
    // A connector dragged flat still needs an arrowhead along the remaining axis.
    const axis = w < 1 && h >= 1 ? 'v' : h < 1 && w >= 1 ? 'h' : spec.route[side]
    const dir = side ? 1 : -1
    const x = sx * dir > 0 ? w : 0, y = sy * dir > 0 ? h : 0
    const dx = axis === 'v' ? 0 : sx * dir * w
    const dy = axis === 'h' ? 0 : sy * dir * h
    const l = Math.hypot(dx, dy) || 1
    const length = Math.min(Math.max(values.arrowSize, (o.sw ?? 1) * 2), l * 0.45)
    const u = dx * length / l, v = dy * length / l
    head.moveTo(x, y)
    head.lineTo(x - u - v * 0.45, y - v + u * 0.45)
    head.lineTo(x - u + v * 0.45, y - v - u * 0.45)
    head.closePath()
  }
  if (spec.heads === 2) tip(0)
  tip(1)
  return head
}
export function presetIcon(spec) {
  const values = Object.fromEntries(spec.params.map((s) => [s.key, s.default]))
  const { body, detail, vectors } = paths(spec, { ...values, ...spec.iconParams })
  const physics = spec.category === '物理'
  const a = spec.iconAspect || (physics ? spec.aspect : Math.min(1.5, Math.max(2 / 3, spec.aspect)))
  const w = 20 * Math.min(1, a), h = 20 * Math.min(1, 1 / a)
  const rotate = spec.turn ? ` rotate(${spec.turn} 50 50)` : ''
  if (physics) {
    const arrow = vectors && vectorPaths(spec, vectors, w, h, true)
    const width = (spec.iconStroke ?? 7) / 4
    return `<g transform="translate(${12 - w / 2} ${12 - h / 2})" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
      `<path d="${body}${detail || ''}" transform="scale(${w / 100} ${h / 100})" vector-effect="non-scaling-stroke"/>` +
      (arrow ? `<path d="${arrow.shafts}" vector-effect="non-scaling-stroke"/><path d="${arrow.tips}" stroke="none" fill="currentColor"/>` : '') + '</g>'
  }
  const transform = `translate(${12 - w / 2} ${12 - h / 2}) scale(${w / 100} ${h / 100})${rotate}`
  return `<path d="${body}${detail || ''}${spec.ends || ''}" transform="${transform}" stroke-width="${spec.iconStroke ?? 7}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
}

const ringPath = (x, y, r, sweep = 1) =>
  `M${x-r} ${y}a${r} ${r} 0 1 ${sweep} ${2*r} 0a${r} ${r} 0 1 ${sweep} ${-2*r} 0Z`
const disc = ringPath(50, 50, 50)
const rect = 'M0 0H100V100H0Z'
const pct = (n) => Math.round(n * 100) / 100

// Normalize to the actual vertex bounds, including odd-sided figures.
function radial(count, radii = [1], offset = 0) {
  const points = Array.from({ length: count * radii.length }, (_, i) => {
    const a = ((i + offset) * Math.PI * 2) / (count * radii.length)
    const r = radii[i % radii.length]
    return [Math.sin(a) * r, -Math.cos(a) * r]
  })
  for (const axis of [0, 1]) {
    const values = points.map((p) => p[axis])
    const lo = Math.min(...values), hi = Math.max(...values)
    for (const p of points) p[axis] = pct((100 * (p[axis] - lo)) / (hi - lo))
  }
  return 'M' + points.map((p) => p.join(' ')).join('L') + 'Z'
}

category = '矩形'
const corners = [param('cut', '切角大小 %', 0, 50, 23)]
const rounding = [param('round', '圆角大小 %', 0, 50, 28)]
const box = { aspect: 1.55, params: corners }
const roundedBox = { aspect: 1.55, params: rounding }
add('snip1Rect', '单切角矩形', ({ cut: c }) => `M0 0H${100-c}L100 ${c}V100H0Z`, {
  ...box, keywords: '斜角 剪角',
})
add('snip2SameRect', '同侧切角矩形', ({ cut: c }) =>
  `M${c} 0H${100-c}L100 ${c}V100H0V${c}Z`, box)
add('snip2DiagRect', '对角切角矩形', ({ cut: c }) =>
  `M0 0H${100-c}L100 ${c}V100H${c}L0 ${100-c}Z`, box)
add('snipRoundRect', '切角圆角矩形', ({ cut: c }) =>
  `M${c} 0H${100-c}L100 ${c}V100H0V${c}Q0 0 ${c} 0Z`, box)
add('snip4Rect', '四切角矩形', ({ cut: c }) =>
  `M${c} 0H${100-c}L100 ${c}V${100-c}L${100-c} 100H${c}L0 ${100-c}V${c}Z`, box)
add('round1Rect', '单圆角矩形', ({ round: c }) =>
  `M0 0H${100-c}Q100 0 100 ${c}V100H0Z`, roundedBox)
add('round2SameRect', '同侧圆角矩形', ({ round: c }) =>
  `M${c} 0H${100-c}Q100 0 100 ${c}V100H0V${c}Q0 0 ${c} 0Z`, roundedBox)
add('round2DiagRect', '对角圆角矩形', ({ round: c }) =>
  `M0 0H${100-c}Q100 0 100 ${c}V100H${c}Q0 100 0 ${100-c}Z`, roundedBox)
add('plaque', '内凹角矩形', ({ cut: c }) =>
  `M${c} 0H${100-c}Q${100-c} ${c} 100 ${c}V${100-c}Q${100-c} ${100-c} ${100-c} 100H${c}Q${c} ${100-c} 0 ${100-c}V${c}Q${c} ${c} ${c} 0Z`, {
    ...box, keywords: '铭牌 碑形 证书',
  })
add('ticket', '票券', 'M0 0H100V33C80 33 80 67 100 67V100H0V67C20 67 20 33 0 33Z', {
  aspect: 1.9, detail: 'M72 0V15M72 26V43M72 57V74M72 85V100', keywords: '门票 优惠券',
})
add('bevel', '棱台矩形', rect, {
  aspect: 1.5, detail: 'M0 0L16 20H84L100 0M16 20V80L0 100M100 100L84 80V20M16 80H84', keywords: '棱台 斜面',
})
add('foldedCorner', '折角纸张', ({ cut: c }) => `M0 0H100V${100-c}L${100-c} 100H0Z`, {
  aspect: .8, params: corners, detail: ({ cut: c }) => `M100 ${100-c}H${100-c}V100`, keywords: '便签 文档 折角矩形',
})

category = '基本形状'
add('rightTriangle', '直角三角形', 'M0 0L100 100H0Z')
add('rightTrapezoid', '直角梯形', ({ inset }) => `M0 0H${100-inset}L100 100H0Z`, {
  aspect: 1.45, params: [param('inset', '缩进 %', 1, 80, 28)],
})
add('kite', '风筝形', ({ peak }) => `M50 0L100 ${peak}L50 100L0 ${peak}Z`, {
  params: [param('peak', '宽边位置 %', 5, 95, 32)], aspect: .72,
})
for (const [n, name] of [[5, '五'], [7, '七'], [8, '八'], [9, '九'], [10, '十'], [12, '十二']])
  add('poly' + n, '正' + name + '边形', radial(n, [1], n % 2 ? 0 : .5), { keywords: `多边形 ${n}边形` })
add('halfCircle', '半圆', 'M0 100A50 100 0 0 1 100 100Z', { aspect: 2 })
add('quarterCircle', '四分之一圆', 'M0 0A100 100 0 0 1 100 100H0Z')
add('semiRing', '半圆环', 'M0 100A50 100 0 0 1 100 100H82A32 64 0 0 0 18 100Z', { aspect: 2 })
function sector(angle, pie) {
  const a = angle * Math.PI / 180
  return `M50 0A50 50 0 ${angle > 180 ? 1 : 0} 1 ${pct(50 + 50 * Math.sin(a))} ${pct(50 - 50 * Math.cos(a))}${pie ? 'L50 50' : ''}Z`
}
add('pie', '饼形', ({ sweep }) => sector(sweep, true), {
  params: [param('sweep', '角度 °', 5, 359, 270)], keywords: '扇形 饼图',
})
add('chord', '弦形', ({ sweep }) => sector(sweep, false), {
  params: [param('sweep', '角度 °', 5, 359, 230)], keywords: '弓形',
})
add('teardrop', '泪滴形', 'M100 0V50A50 50 0 1 1 50 0Z')
add('waterDrop', '水滴', 'M50 0C70 25 100 44 100 64C100 112 0 112 0 64C0 44 30 25 50 0Z', { aspect: .77 })
add('lens', '梭形', 'M0 50C25 -16.667 75 -16.667 100 50C75 116.667 25 116.667 0 50Z', { aspect: 1.8 })
add('leaf', '树叶', 'M0 100Q-4 -4 100 0Q104 104 0 100Z', { detail: 'M0 100L72 28M34 66V40M50 50H76' })
add('moon', '新月', 'M79 0A50 50 0 1 0 100 89C40 86 30 24 79 0Z', { keywords: '月亮 月牙' })
add('sun', '太阳', ringPath(50, 50, 27) + 'M50 0L58 15H42ZM100 50L85 58V42ZM50 100L42 85H58ZM0 50L15 42V58ZM14 14L32 19L19 32ZM86 14L81 32L68 19ZM86 86L68 81L81 68ZM14 86L19 68L32 81Z')
add('lightning', '闪电', 'M40 0H89L63 37H100L23 100L39 56H0Z', { aspect: .72 })
add('smiley', '笑脸', disc, { detail: ringPath(33, 37, 4) + ringPath(67, 37, 4) + 'M23 60Q50 93 77 60' })
add('noSmoking', '禁止符', disc + 'M19 29A37.45 37.45 0 0 0 71 81ZM81 71A37.45 37.45 0 0 0 29 19Z', { keywords: '禁止 通行' })
add('cube', '立方体', 'M0 23L24 0H100V77L76 100H0Z', { detail: 'M0 23H76L100 0M76 23V100', keywords: '立体 正方体 长方体' })
add('prism', '三棱柱', 'M0 34L64 0L100 67L35 100H0Z', { detail: 'M0 34L35 100M35 100L100 67', keywords: '立体' })
add('pyramid', '四棱锥', 'M50 0L100 75L47 100L0 75Z', { detail: 'M50 0L47 100', keywords: '立体 金字塔' })
add('cone', '圆锥', 'M50 0L100 82A50 18 0 0 1 0 82Z', { detail: 'M0 82A50 18 0 0 1 100 82', aspect: .8, keywords: '立体' })
add('sphere', '球体', disc, { detail: 'M0 50C0 77 100 77 100 50M50 0C14 0 14 100 50 100', keywords: '立体' })
add('frame', '矩形框', ({ thickness: a }) => `${rect}M${a} ${a}V${100-a}H${100-a}V${a}Z`, {
  params: [param('thickness', '边框厚度 %', 1, 49, 17)], aspect: 1.5, keywords: '相框',
})
add('halfFrame', '半闭框', 'M0 0H100L75 25H25V75L0 100Z', { aspect: 1.4 })
add('corner', '直角形', 'M0 0H28V72H100V100H0Z', { keywords: 'L 形' })
add('stripedFrame', '角框', 'M0 0H32V10H10V32H0ZM68 0H100V32H90V10H68ZM100 68V100H68V90H90V68ZM0 68H10V90H32V100H0Z', { keywords: '取景 截图' })
const bracket = 'M100 0H0V100H100V92H32V8H100Z'
const brace = 'M100 0C14 0 75 46 0 46V54C75 54 14 100 100 100V92C61 92 98 61 42 50C98 39 61 8 100 8Z'
for (const [type, name, data] of [['bracket', '中括号', bracket], ['brace', '大括号', brace]]) {
  add(type + 'Left', '左' + name, data, { aspect: .26 })
  add(type + 'Right', '右' + name, data, { aspect: .26, turn: 180 })
}
add('bracketPair', '双中括号', 'M25 0H0V100H25V92H8V8H25ZM75 0H100V100H75V92H92V8H75Z')
add('bracePair', '双大括号', 'M30 0C4 0 22 46 0 46V54C22 54 4 100 30 100V92C18 92 29 61 13 50C29 39 18 8 30 8ZM70 0C96 0 78 46 100 46V54C78 54 96 100 70 100V92C82 92 71 61 87 50C71 39 82 8 70 8Z')

addArrows((type, name, body, options) => {
  add(type, name, body, { category: options.route ? '线条与连接符' : '箭头', ...options })
}, param)
addDiagrams(add, param, radial, ringPath)
addDecorations(add, param, radial, ringPath)
addPhysics(add, param, ringPath)
