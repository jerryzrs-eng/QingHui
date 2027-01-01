import { isMeter, isSwitch } from './circuitParts.js'
import { inkBounds, clamp, unit, meta } from './model.js'
import { lineEnds } from './connections.js'
import { btn, icon, forceButtons } from './ui.js'
import { strokeOnly } from './shapes.js'
import { isCurve, isAxesOnly } from './curves.js'
import { boardColors, stylePresets } from './whiteboard.js'
import { hasCircleCenter } from './lineGeometry.js'

// Offer a style only when the whole selection can use it. A text object's
// "fill" means glyph color, so it isn't interchangeable with a shape fill.
function quickTools(list) {
  if (list.every((o) => o.type === 'text')) return ['fill', 'size', 'format']
  if (list.some((o) => o.type === 'text' || o.cover)) return []
  if (list.some(o=>o.type==='mathFormula')) return ['stroke']
  const keys = ['stroke', 'sw']
  if (list.every((o) => o.type !== 'image' && !strokeOnly(o.type))) keys.unshift('fill')
  if (list.every((o) => !['image','pen','mathGrid','mathAxis'].includes(o.type))) keys.push('dash')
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

function populateBar(bar, list, curveIndex, whiteboard, repeat) {
  const first = unit(list[0])
  const graph = list.length === 1 && isAxesOnly(list[0].type) && !list[0].groups.length
  const curves = graph && list[0].plot.curves
  const curve = curves?.[curveIndex]
  const extra = list.some((o) => unit(o) !== first) ? 'group'
    : list[0].groups.length ? 'ungroup' : list[0].type === 'text' ? 'edit' : ''
  const keys = quickTools(list)
  const force = list.length === 1 && list[0].force != null
  const part = list.length===1 && !list[0].groups.length ? list[0] : null
  const wires = list.every(o=>o.wire)
  const source = part?.type==='phyCell' || part?.type==='phyBattery'
  const circuit = source ? 'source' : isSwitch(part) ? part.type : isMeter(part) ? 'meter' : wires ? 'wire' : ''
  const model = !isMeter(part) && list.length === 1 && !list[0].groups.length &&
    (list[0].physics ? 'interactive' : meta(list[0].type)?.category === '物理' && meta(list[0].type).params.length ? 'static' : '')
  const text = keys.includes('format'), line = list.some((o) => strokeOnly(o.type))
  const single = list.length === 1 && !list[0].groups.length && !force
  const photo = single && list[0].type === 'image'
  const style = single && (['line', 'arrow', 'polyPath'].includes(list[0].type) || !!list[0].quickCurve)
  const math = single && !!list[0].quickCurve
  const direct = o => !o.groups.length && !o.trace &&
    (o.type==='line' || o.type==='arrow' && o.heads!==2 || o.type==='phyRamp' || o.type==='phyRampBlock')
  const diagram = list.length<=2 && list.every(direct) &&
    (list.length===1 || list.some(o=>['line','arrow'].includes(o.type)))
    ? list.some(o=>o.type==='arrow') ? '矢量' : '几何' : ''
  const adjustableGraph = single && (curve || isCurve(list[0].type))
  const circle = single && hasCircleCenter(list[0])
  const cover = list.every(o => o.cover) ? (list.every(o => o.revealed) ? 'open' : 'closed') : ''
  const teaching = single && list[0].math && list[0].type
  const layout = [whiteboard, circuit, !!part, repeat!=null, teaching, photo, diagram, cover, style, math, !!adjustableGraph, circle, model, extra, line, ...keys, force, graph, !!list[0]?.plot?.lab, !!curves?.length, curveIndex, curve?.type, !!curve?.transform].join(':')
  if (bar.dataset.layout !== layout) {
    bar.dataset.layout = layout
    const graphButtons = graph ? btn('graph:add', 'ChartSpline', '添加曲线', 'graph-add', icon('Plus', 12)) +
      (curves?.length ? btn('graph:manage', curve?.type || 'fnAxes', '曲线与坐标轴属性', 'graph-target',
        curve ? String(curveIndex + 1) : '', 16) : '') : ''
    bar.classList.toggle('force-bar', force)
    const actions = (repeat!=null ? btn('repeatInsert','Repeat2','连续插入同类图形','graph-start','连画') : '') +
      btn('copy', 'Copy', curve ? '复制这条曲线' : graph ? '复制整个坐标系' : '复制') +
      btn('copyImage', 'FileImage', '复制为图片') +
      (curve ? '' : btn('materials:save', 'BookmarkPlus', '收藏为素材')) +
      (source ? btn('circuit:flow','Zap','预览直流通路','graph-start','通路') : '') +
      (isSwitch(part) ? btn('circuit:switch', part.type==='phyOpenSwitch'?'phyClosedSwitch':'phyOpenSwitch',
        part.type==='phyOpenSwitch'?'闭合开关':'断开开关','graph-start',part.type==='phyOpenSwitch'?'闭合':'断开') : '') +
      (isMeter(part) ? btn('circuit:polarity','ArrowRightLeft','显示、反转或隐藏电表极性','graph-start','极性') : '') +
      (wires ? btn('circuit:highlight','Highlighter','高亮所选导线','graph-start','高亮') +
        btn('circuit:direction','ArrowRight','正向、反向或隐藏方向','graph-start','方向') +
        (part ? btn('circuit:route','wire','切换横向或纵向走线') : '') : '') +
      (photo ? btn('imageEdit', 'Crop', '裁剪与调色') : '') +
      (teaching ? btn('math:edit',teaching==='mathFormula'?'Type':'DraftingCompass','编辑数学对象','graph-start',
        ({mathFormula:'公式',mathGrid:'网格',mathAxis:'数轴'})[teaching] || '作图') : '') +
      graphButtons +
      (graph && !curve ? btn('lab:edit','ChartScatter','实验数据','graph-start','数据') +
        (list[0].plot.lab ? btn('lab:fit','ChartSpline','拟合与显示','graph-start','拟合') : '') : '') +
      (graph && !curve ? btn('graph:points', 'ChartLine', '逐点折线', 'graph-start', '折线') : '') +
      (adjustableGraph ? btn('graph:adjust', 'SlidersHorizontal', curve?.plot.pieces ? '编辑分段函数' :
        curve?.plot.nodes ? '编辑节点与端点' : '函数调参、对比与读数',
        'graph-adjust', curve?.plot.pieces ? '分段' : curve?.plot.nodes ? '节点' : '调参') +
        btn('graph:study', 'ChartSpline', '图像定量分析', 'graph-adjust', '分析') : '') +
      (cover ? btn('toggle:revealed', cover === 'open' ? 'EyeOff' : 'Eye',
        cover === 'open' ? '重新遮住' : '揭示内容') : '') +
      (style ? btn('lineStyle', 'Settings2', '线条与箭头样式') : '') +
      (math ? btn('lineMath', 'ChartSpline', '曲线调节与截取') : '') +
      (circle ? btn('toggle:showCenter', 'centerDot', '显示圆心') : '') +
      (model ? btn('modelPanel', 'Settings2', '模型调节', 'model-open', '调节') : '') +
      (model === 'interactive' ? btn('modelSnap', '', '模型吸附', 'model-snap', '吸附') : '') +
      (diagram ? btn('diagram','DraftingCompass',diagram+'与作图','diagram-open',force ? '' : diagram) : '') +
      (curve?.transform ? btn('graph:reset', 'RefreshCw', '还原曲线位置和缩放') : '') +
      (extra ? btn(extra, ...extraButtons[extra]) : '') +
      (whiteboard && !curve ? btn('lock', 'LockKeyhole', '锁定选区') : '') + '<i></i>' +
      keys.map((key) => styleButton(key, text, line)).join('') +
      (keys.length ? '<i></i>' : '') + (curve ? btn('graph:remove', 'Trash2', '删除这条曲线')
        : graph && curves?.length
          ? btn('delete', 'Trash2', '选择删除曲线或整个坐标系', '', icon('ChevronDown', 13))
          : btn('delete', 'Trash2', graph ? '删除整个坐标系' : '删除'))
    bar.innerHTML = force ? '<span class="force-grip" title="拖动快捷栏"></span><div>' +
      forceButtons() + btn('toggle:components', 'phyComponents', '正交分解') +
      '</div><div>' + actions + '</div>' : actions
  }
  if (wires) {
    const high=bar.querySelector('[data-act="circuit:highlight"]')
    high.setAttribute('aria-pressed',list.every(o=>o.wire.highlight))
    const direction=bar.querySelector('[data-act="circuit:direction"]')
    direction.setAttribute('aria-pressed',list.every(o=>o.wire.direction))
    direction.querySelector('svg').style.transform=list[0].wire.direction===-1?'rotate(180deg)':''
  }
  if (repeat!=null) bar.querySelector('[data-act=repeatInsert]').setAttribute('aria-pressed',repeat)
  // Preserve the active menu's anchor and keyboard focus during redraws.
  if (adjustableGraph) bar.querySelector('[data-act="graph:study"]').setAttribute('aria-pressed',
    !!(curve || list[0]).plot.study)
  if (diagram) bar.querySelector('[data-act=diagram]').setAttribute('aria-pressed',
    list.some(o=>!!(o.analysis || o.construction || o.vector)))
  if (circle) bar.querySelector('[data-act="toggle:showCenter"]').setAttribute('aria-pressed', !!list[0].showCenter)
  if (force) {
    bar.querySelector('[data-act="toggle:components"]').setAttribute('aria-pressed', !!(list[0].analysis?.resolve || list[0].components))
    for (const button of bar.querySelectorAll('.force-symbol'))
      button.setAttribute('aria-pressed', button.dataset.act === 'paint:force:' + list[0].force)
  }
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
    content = '<div class="wb-row quick-lines">' + ['solid', 'dash', 'dot', 'dashdot'].map((dash, i) =>
      btn('dash:' + dash, '', ['实线', '虚线', '点线', '点划线'][i], value === dash ? 'active' : '',
        i === 3 ? '<svg width="34" height="8"><path d="M2 4H32" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="9 5 0 5"/></svg>' :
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

// Keep the drag override local to this selection. It is never part of the document.
function forcePosition(bar, o, objects, frame, view, clear) {
  const { left, top, right, bottom, cx, cy } = frame
  const { ox, oy, z, w, h, edge, gap, maxX, maxY } = view
  const limit = (x, y) => [clamp(x, edge, maxX), clamp(y, edge, maxY)]
  const grip = bar.querySelector('.force-grip')
  if (grip.ownerId !== o.id) {
    grip.ownerId = o.id
    grip.manual = null
    grip.dragging = null
  }
  grip.onpointerdown = e => {
    if (e.button !== 0 || grip.dragging) return
    e.preventDefault()
    grip.setPointerCapture(e.pointerId)
    grip.dragging = { id: e.pointerId, dx: bar.offsetLeft - e.clientX, dy: bar.offsetTop - e.clientY }
  }
  grip.onpointermove = e => {
    const d = grip.dragging
    if (d?.id !== e.pointerId) return
    const [x, y] = grip.manual = limit(e.clientX + d.dx, e.clientY + d.dy)
    bar.style.left = Math.round(x) + 'px'
    bar.style.top = Math.round(y) + 'px'
  }
  grip.onlostpointercapture = e => {
    if (grip.dragging?.id === e.pointerId) grip.dragging = null
  }
  if (grip.manual) return limit(...grip.manual)

  const [tail] = lineEnds(o)
  const x0 = ox + tail.x * z, y0 = oy + tail.y * z
  const obstacles = []
  let body
  for (const other of objects) {
    if (other.hidden || other === o) continue
    const r = inkBounds(other)
    const x = ox + r.x * z, y = oy + r.y * z
    if (other.id === o.startLink?.id) body = { x, y, right: x + r.w*z, bottom: y + r.h*z }
    obstacles.push([x - 7, y - 7, x + r.w * z + 7, y + r.h * z + 7,
      other.force != null || other.id === o.startLink?.id ? 6 : 1])
  }
  // Prefer an unobstructed path down from the shared tail for drawing weight.
  const path = [x0 - 55, y0 - 38, x0 + 55, y0 + 300]
  const overlap = (x, y, [l,t,r,b]) =>
    Math.max(0, Math.min(x+w,r) - Math.max(x,l)) * Math.max(0, Math.min(y+h,b) - Math.max(y,t))
  let best, score = Infinity
  function tryAt(x, y) {
    if (!clear([x,y])) return
    let cost = Math.hypot(x - cx, 2 * (y - bottom - gap))
    if (overlap(x,y,path)) cost += 50000
    if (overlap(x,y,[left-6,top-6,right+6,bottom+6])) cost += 100000
    if (cost >= score) return
    for (const rect of obstacles) {
      const area = overlap(x,y,rect)
      if (area) cost += rect[4] * (2000 + 6000 * area / (w*h))
      if (cost >= score) return
    }
    best = [x,y]
    score = cost
  }
  const xs = [cx, x0+56, x0-56-w, right+gap, left-gap-w, edge, maxX]
  const ys = [bottom+gap, top-gap-h, top-gap-h-26, cy, maxY, edge]
  if (body) {
    xs.push(body.right + gap, body.x - gap - w)
    ys.push(body.bottom + gap, body.y - gap - h)
  }
  for (const y of ys) for (const x of xs) tryAt(x,y)
  // Look for gaps between adjacent drawings when the preferred slots are busy.
  if (score >= 2000) {
    for (let y = edge; y <= maxY; y += Math.max(36, maxY/18))
      for (let x = edge; x <= maxX; x += Math.max(60, maxX/24)) tryAt(x,y)
  }
  return best || limit(cx, bottom + gap)
}

// Keep the controls in screen pixels. A large selection can fill the viewport,
// so try outer edges before falling back to visible space inside the frame.
export function placeQuickBar(bar, list, handles, objects, { W, H, ox, oy, z, whiteboard, drawing, copying, curveIndex, curveFrame, repeat }) {
  if (!list.length) {
    const grip = bar.querySelector('.force-grip')
    if (grip && !drawing) grip.manual = null
    bar.hidden = true
    return
  }
  // Selecting a whole infinite page can include thousands of offscreen objects.
  // Accumulate visible ink extents without allocating arrays for each edge.
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const o of list) {
    const r = curveFrame && !o.plot.curves[curveIndex].plot.study ? inkBounds(curveFrame) : inkBounds(o)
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
  populateBar(bar, list, curveIndex, whiteboard, repeat)
  const copy = bar.querySelector('[data-act=copy]')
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
  // Force labels are edited immediately, even in continuous drawing mode.
  const force = list.length === 1 && list[0].force != null
  if (force) {
    const [x,y] = forcePosition(bar, list[0], objects, { left, top, right, bottom, cx, cy },
      { ox, oy, z, w, h, edge, gap, maxX, maxY }, clear)
    bar.style.left = Math.round(x) + 'px'
    bar.style.top = Math.round(y) + 'px'
    return { left, top, right, bottom }
  }
  const corners = drawing ? [[maxX, maxY], [edge, maxY], [maxX, edge], [edge, edge]]
    .filter(([x, y]) => x + w + gap < left || x > right + gap || y + h + gap < top || y > bottom + gap) : []
  // Reserve room for the coordinate labels just outside a trace.
  const readings = curveIndex >= 0 ? list[0].plot?.curves?.[curveIndex]?.plot.readout : list[0].plot?.readout
  const above = [[cx, top - gap - h], [cx, top - gap - h - 26]]
  if (readings) above.reverse()
  const below = [[cx, bottom + gap], [cx, bottom + gap + 20]]
  if (list.length === 1 && ['phyReflection','phyRefraction','phyLens','phySpring','phyPendulum','phyPulleyGroup','phyDeflection','phyMagnetic','phyTravelingWave'].includes(list[0].type)) {
    // On short screens the rotation handle can block both near placements.
    if (edge + h + gap <= top) above.push([cx,edge])
    if (maxY >= bottom + gap) below.push([cx,maxY])
  }
  const outside = [
    ...corners,
    ...above, ...below,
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
  const bar = anchor.closest('#quickBar').getBoundingClientRect()
  const gap = 8
  menu.style.maxHeight = bottom - 2 * gap + 'px'
  // Leave the trajectory in sight during live adjustment. Keep this position
  // across tab changes and scroll only the controls below the tab strip.
  const motion = menu.querySelector('.motion-panel')
  if (motion && innerWidth >= 720) {
    const left = stage.left + bounds.left, right = innerWidth - stage.left - bounds.right
    const side = Math.max(left,right)
    motion.style.width = clamp(side - 40,280,352) + 'px'
    const x = left > right ? gap : innerWidth - menu.offsetWidth - gap
    let y = gap, end = bottom - gap
    if (x < bar.right && x + menu.offsetWidth > bar.left) {
      if (bar.top > bottom - bar.bottom) end = bar.top - gap
      else y = bar.bottom + gap
    }
    if (end - y >= 240) {
      const top = clamp(stage.top + bounds.top, y, Math.max(y,end - 560))
      motion.style.setProperty('--motion-height', (end - top - 20) + 'px')
      menu.style.left = x + 'px'
      menu.style.top = top + 'px'
      return
    }
  }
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
  badge.textContent = typeof angle === 'string' ? angle : angle + '°'
  const dock = whiteboard ? parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base')) : 0
  const x = pointer.x + 18, y = pointer.y - 46
  const w = badge.offsetWidth, h = badge.offsetHeight
  badge.style.left = clamp(x + w + 6 < innerWidth ? x : pointer.x - w - 18, 6, innerWidth - w - 6) + 'px'
  badge.style.top = clamp(y > 6 ? y : pointer.y + 18, 6, innerHeight - dock - h - 6) + 'px'
}
