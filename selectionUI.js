import { inkBounds, clamp, unit } from './model.js'
import { btn, icon } from './ui.js'
import { strokeOnly } from './shapes.js'
import { isCurve, isAxesOnly } from './curves.js'
import { boardColors, stylePresets } from './whiteboard.js'

// Offer a style only when the whole selection can use it. A text object's
// "fill" means glyph color, so it isn't interchangeable with a shape fill.
function quickTools(list) {
  if (list.every((o) => o.type === 'text')) return ['fill', 'size', 'format']
  if (list.some((o) => o.type === 'text')) return []
  const keys = ['stroke', 'sw']
  if (list.every((o) => o.type !== 'image' && !strokeOnly(o.type))) keys.unshift('fill')
  if (list.every((o) => o.type !== 'image' && o.type !== 'pen')) keys.push('dash')
  return keys
}

function common(list, key) {
  const first = list[0][key]
  return list.every((o) => o[key] === first) ? first : null
}

const glyph = (paths) =>
  '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
  'stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>'
const bucket = glyph('<path d="m3 11 8-8 9 9-8 8a2 2 0 0 1-3 0l-6-6a2 2 0 0 1 0-3ZM5 2l6 7M3 13h16"/>' +
  '<path d="M21 16q-4 6 0 6t0-6Z" fill="currentColor" stroke="none"/>')
const weights = glyph('<path d="M3 5h18" stroke-width="1"/><path d="M3 11h18" stroke-width="2.5"/>' +
  '<path d="M3 19h18" stroke-width="4"/>')
const dashes = glyph('<path d="M3 5h18"/><path d="M3 12h18" stroke-dasharray="3 4.5"/>' +
  '<path d="M3 19h18" stroke-dasharray=".1 4.4"/>')

function styleButton(key, text, line) {
  const sample = '<span class="quick-sample"></span>'
  switch (key) {
    case 'fill': return btn('quick:fill', text ? 'Type' : '', text ? '文字颜色' : '填充颜色',
      'quick-color', (text ? '' : bucket) + sample)
    case 'stroke': return btn('quick:stroke', 'Pencil', line ? '线条颜色' : '边框颜色', 'quick-color', sample)
    case 'sw': return btn('quick:sw', '', '粗细', '', weights)
    case 'dash': return btn('quick:dash', '', '线型', '', dashes)
    case 'size': return btn('quick:size', '', '字号', 'quick-size')
    case 'format': return btn('quick:format', '', '文字格式与对齐', 'quick-format', 'Aa')
  }
}

const extraButtons = {
  group: ['Group', '组合'],
  ungroup: ['Ungroup', '取消组合'],
  edit: ['FilePenLine', '编辑文字'],
}

function populateBar(bar, list, curveIndex, whiteboard) {
  const first = unit(list[0])
  const graph = list.length === 1 && isAxesOnly(list[0].type) && !list[0].groups.length
  const curves = graph && list[0].plot.curves
  const curve = curves?.[curveIndex]
  const extra = list.some((o) => unit(o) !== first) ? 'group'
    : list[0].groups.length ? 'ungroup' : list[0].type === 'text' ? 'edit' : ''
  const keys = quickTools(list)
  const force = list.length === 1 && list[0].force != null
  const text = keys.includes('format'), line = list.some((o) => strokeOnly(o.type))
  const layout = [whiteboard, extra, line, ...keys, force, graph, !!curves?.length, curveIndex, curve?.type, !!curve?.transform].join(':')
  if (bar.dataset.layout !== layout) {
    bar.dataset.layout = layout
    const graphButtons = graph ? btn('graph:add', 'ChartSpline', '添加曲线', 'graph-add', icon('Plus', 12)) +
      (curves?.length ? btn('graph:manage', curve?.type || 'fnAxes', '曲线与坐标轴属性', 'graph-target',
        curve ? String(curveIndex + 1) : '', 16) : '') : ''
    bar.innerHTML = btn('copy', 'Copy', curve ? '复制这条曲线' : graph ? '复制整个坐标系' : '复制') +
      graphButtons +
      (force ? btn('quick:force', 'phyForce', '标注力与分解') +
        btn('toggle:components', 'phyComponents', '正交分解') : '') +
      (curve?.transform ? btn('graph:reset', 'RefreshCw', '还原曲线位置和缩放') : '') +
      (extra ? btn(extra, ...extraButtons[extra]) : '') +
      (whiteboard && !curve ? btn('lock', 'LockKeyhole', '锁定选区') : '') + '<i></i>' +
      keys.map((key) => styleButton(key, text, line)).join('') +
      (keys.length ? '<i></i>' : '') + (curve ? btn('graph:remove', 'Trash2', '删除这条曲线')
        : btn('delete', 'Trash2', graph ? '删除整个坐标系' : '删除'))
  }
  // Preserve the active menu's anchor and keyboard focus during redraws.
  if (force) bar.querySelector('[data-act="toggle:components"]').setAttribute('aria-pressed', !!list[0].components)
  for (const key of ['fill', 'stroke']) {
    if (!keys.includes(key)) continue
    const sample = bar.querySelector('[data-act="quick:' + key + '"] .quick-sample')
    const color = (curve ? curve[key] : common(list, key)) ?? 'mixed'
    if (sample.dataset.color !== color) {
      sample.dataset.color = color
      sample.style.backgroundColor = color === 'none' || color === 'mixed' ? '' : color
    }
  }
  if (text) {
    const size = bar.querySelector('.quick-size')
    const n = common(list, 'size')
    const value = n == null ? 'T↕' : String(n < 100 ? Math.round(n * 10) / 10 : Math.round(n))
    if (size.textContent !== value) size.textContent = value
    const format = bar.querySelector('.quick-format')
    for (const key of ['bold', 'italic', 'underline']) format.classList.toggle(key, !!common(list, key))
  }
}

function formatChoices(list) {
  const current = common(list, 'align')
  const row = (items) => '<div class="wb-row">' + items.join('') + '</div>'
  return row(['bold', 'italic', 'underline'].map((key, i) =>
    btn('toggle:' + key, ['Bold', 'Italic', 'Underline'][i], ['加粗', '斜体', '下划线'][i],
      common(list, key) ? 'active' : ''))) + '<hr>' +
    row(['left', 'center', 'right'].map((align, i) =>
      btn('justify:' + align, ['AlignLeft', 'AlignCenter', 'AlignRight'][i], ['左对齐', '居中', '右对齐'][i],
        current === align ? 'active' : '')))
}

export function quickMenu(key, list) {
  if (!list.length || !quickTools(list).includes(key)) return ''
  const value = common(list, key)
  let content
  if (key === 'fill' || key === 'stroke') {
    const none = list.every((o) => o.type !== 'text' && !strokeOnly(o.type))
    content = boardColors(key, value ?? 'transparent', none)
  } else if (key === 'dash') {
    content = '<div class="wb-row quick-lines">' + ['solid', 'dash', 'dot'].map((dash, i) =>
      btn('dash:' + dash, '', ['实线', '虚线', '点线'][i], value === dash ? 'active' : '',
        '<span style="border-top-style:' + ['solid', 'dashed', 'dotted'][i] + '"></span>')).join('') + '</div>'
  } else if (key === 'sw') {
    // Include the 3 px curve and 5 px pen/line defaults.
    content = '<div class="wb-row wb-sizes">' + [1, 2, 3, 4, 5, 7, 11, 16].map((n) =>
      btn('lineSize:' + n, '', n + ' 像素', value === n ? 'active' : '',
        '<span style="--size:' + n + 'px"></span>')).join('') + '</div>'
  } else if (key === 'size') {
    content = '<div class="wb-row wb-type">' + [10, 12, 14, 16, 18].map((n) =>
      btn('typeSize:' + n, '', '字号 ' + n, value === n ? 'active' : '', n)).join('') +
      '</div>' + stylePresets('size', value)
  } else content = formatChoices(list)
  return '<div class="quick-menu" data-style="' + key + '"' +
    (value === null ? ' data-mixed' : '') + '>' + content + '</div>'
}

// Keep the controls in screen pixels. A large selection can fill the viewport,
// so try outer edges before falling back to visible space inside the frame.
export function placeQuickBar(bar, list, handles, objects, { W, H, ox, oy, z, whiteboard, copying, curveIndex, curveFrame }) {
  if (!list.length) {
    bar.hidden = true
    return
  }
  // Selecting a whole infinite page can include thousands of offscreen objects.
  // Accumulate visible ink extents without allocating arrays for each edge.
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const o of list) {
    const r = curveFrame ? inkBounds(curveFrame) : inkBounds(o)
    left = Math.min(left, ox + z * r.x)
    top = Math.min(top, oy + z * r.y)
    right = Math.max(right, ox + z * (r.x + r.w))
    bottom = Math.max(bottom, oy + z * (r.y + r.h))
  }
  const dock = whiteboard ? parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base')) : 0
  if (bottom < 0 || top > H || right < 0 || left > W) {
    bar.hidden = true
    return
  }
  populateBar(bar, list, curveIndex, whiteboard)
  const copy = bar.firstElementChild
  if (copy.getAttribute('aria-pressed') !== String(copying)) {
    copy.setAttribute('aria-pressed', String(copying))
    copy.title = copying ? '已复制 · 拖动选区创建副本，再点取消' :
      (curveIndex >= 0 ? '复制这条曲线' : '复制') + ' · 可拖动创建副本'
  }
  bar.hidden = false

  const w = bar.offsetWidth, h = bar.offsetHeight
  const edge = 7, gap = 13
  const maxX = W - w - edge, maxY = H - dock - h - edge
  const cx = clamp((left + right - w) / 2, edge, maxX)
  const cy = clamp((top + bottom - h) / 2, edge, maxY)
  const points = handles.map((p) => ({ x: ox + p.x * z, y: oy + p.y * z }))
  const clear = ([x, y]) => x >= edge && y >= edge && x <= maxX && y <= maxY &&
    !points.some((p) => p.x > x - 12 && p.x < x + w + 12 && p.y > y - 12 && p.y < y + h + 12)
  const outside = [
    [cx, top - gap - h], [cx, top - gap - h - 26],
    [cx, bottom + gap], [cx, bottom + gap + 20],
    [right + gap, cy], [left - gap - w, cy],
  ].filter(clear)
  // Avoid covering a nearby selectable shape when another edge is free.
  const available = [...outside]
  const picked = new Set(list)
  for (const o of objects) {
    if (available.length === 0) break
    if (o.hidden || o.locked || picked.has(o)) continue
    const r = inkBounds(o)
    const l = ox + r.x * z, t = oy + r.y * z
    for (let i = available.length - 1; i >= 0; i--) {
      const [x, y] = available[i]
      if (x + w > l && x < l + r.w * z && y + h > t && y < t + r.h * z) available.splice(i, 1)
    }
  }
  const inside = [
    [cx, clamp(top + gap, edge, maxY)], [cx, clamp(bottom - gap - h, edge, maxY)],
    [maxX, edge], [edge, edge], [maxX, maxY], [edge, maxY],
  ]
  const [x, y] = available[0] || outside[0] || inside.find(clear) || [cx, edge]
  bar.style.left = Math.round(x) + 'px'
  bar.style.top = Math.round(y) + 'px'
  return { left, top, right, bottom }
}

// Try all four sides of the bar. Prefer keeping the selected ink visible,
// even if opening a large palette moves the popup to the side.
export function positionQuickMenu(menu, anchor, bounds, stage, bottom) {
  const button = anchor.getBoundingClientRect()
  const bar = anchor.parentElement.getBoundingClientRect()
  const gap = 8
  menu.style.maxHeight = bottom - 2 * gap + 'px'
  const w = menu.offsetWidth, h = menu.offsetHeight
  const cx = clamp(button.left + (button.width - w) / 2, gap, innerWidth - w - gap)
  const cy = clamp(bar.top + (bar.height - h) / 2, gap, bottom - h - gap)
  let best, min = Infinity
  for (const [x, y] of [
    [cx, bar.top - gap - h], [cx, bar.bottom + gap], [bar.left - w - gap, cy], [bar.right + gap, cy],
  ]) {
    if (x < gap || x + w > innerWidth - gap || y < gap || y + h > bottom - gap) continue
    const dx = Math.min(x + w, stage.left + bounds.right) - Math.max(x, stage.left + bounds.left)
    const dy = Math.min(y + h, stage.top + bounds.bottom) - Math.max(y, stage.top + bounds.top)
    const overlap = Math.max(0, dx) * Math.max(0, dy)
    if (overlap < min) {
      best = [x, y]
      min = overlap
    }
  }
  if (!best) {
    const above = bar.top - 2 * gap, below = bottom - bar.bottom - 2 * gap
    menu.style.maxHeight = Math.max(above, below) + 'px'
    best = [cx, above >= below ? gap : bar.bottom + gap]
  }
  menu.style.left = best[0] + 'px'
  menu.style.top = best[1] + 'px'
}

// The origin uses the exact intersection, even when it's on a resize handle.
// Move the blue square instead. Edge handles can slide along their own edge.
export function offsetResizeHandle(o, k, x, y, origin, z) {
  const shift = 24 / z
  if (k === 'n' || k === 's') return [x + Math.sign(x - origin.x || 1) * Math.min(shift, o.w / 4), y]
  if (k === 'w' || k === 'e') return [x, y + Math.sign(y - origin.y || 1) * Math.min(shift, o.h / 4)]
  // Curve trim tabs already occupy the space below the bottom corners.
  if (y && isCurve(o.type)) return [x + (x ? shift : -shift), y]
  const d = shift / Math.SQRT2
  return [x + (x ? d : -d), y + (y ? d : -d)]
}

// All of these marks are selection UI in screen pixels, never exported ink.
export function drawOriginHandle(ctx, o, point, z, whiteboard, active) {
  const x = point.x * z, y = point.y * z
  const r = whiteboard ? 8 : 6
  ctx.save()
  ctx.scale(1 / z, 1 / z)
  function dot(cx, cy, radius, color, rim) {
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    if (rim) {
      ctx.lineWidth = 1.8
      ctx.strokeStyle = rim
      ctx.stroke()
    }
  }
  if (active?.snap) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const u = i * o.w * z / 2, v = j * o.h * z / 2
      if (Math.hypot(u - x, v - y) > r + 4) dot(u, v, r * 0.58, '#fff', '#2064fa')
    }
  }
  const color = active?.snapped ? '#00865c' : '#de8100'
  if (active) dot(x, y, r + 7, color + '38')
  dot(x, y, r, active?.snapped ? '#18b783' : '#ffcb4b', '#fff')
  dot(x, y, r * 0.45, '#49340c')
  ctx.restore()
}

export function showAngle(badge, angle, pointer, whiteboard) {
  badge.hidden = angle == null
  if (badge.hidden) return
  badge.textContent = angle + '°'
  const dock = whiteboard ? parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base')) : 0
  const x = pointer.x + 18, y = pointer.y - 46
  const w = badge.offsetWidth, h = badge.offsetHeight
  badge.style.left = clamp(x + w + 6 < innerWidth ? x : pointer.x - w - 18, 6, innerWidth - w - 6) + 'px'
  badge.style.top = clamp(y > 6 ? y : pointer.y + 18, 6, innerHeight - dock - h - 6) + 'px'
}
