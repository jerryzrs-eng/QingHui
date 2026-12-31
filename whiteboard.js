import { btn, icon, esc, toolName, inkToggle } from './ui.js'
import { nib, brushChoices } from './brushes.js'
import { isPlot } from './curves.js'
import { clamp } from './model.js'
export { pageMenu, closePageSlide } from './pageList.js'

export const slate = '#0f1b27'
export function darkPaper(bg) {
  const hex = bg.length === 4 ? bg.slice(1).split('').map((s) => s + s).join('') : bg.slice(1)
  const [r, g, b] = hex.match(/../g).map((s) => parseInt(s, 16))
  return r * 0.21 + g * 0.72 + b * 0.07 < 135
}

export function boardSize() {
  return { w: clamp(innerWidth, 64, 20000), h: clamp(innerHeight, 64, 20000), bg: slate }
}

const tile = (act, glyph, label, title = label) => btn(act, glyph, title, 'wb-tile', '<span>' + label + '</span>', 21)
const group = (name, content) => '<div class="wb-group" role="group" aria-label="' + name + '">' + content + '</div>'
const grid = (items) => '<div class="wb-grid">' + items.map((v) => tile(...v)).join('') + '</div>'

export function dockMarkup(native) {
  return group('窗口',
    tile('close', 'LogOut', '退出', '退出轻绘') +
    (native ? tile('minimize', 'Minimize', '最小化') : '') + '<i></i>' +
    tile('boardMenu', 'Menu', '菜单')) +
    '<div class="wb-center">' +
    group('书写与编辑',
      tile('tool:pen', 'PenLine', '书写', '书写  P · 再点调笔') +
      tile('tool:eraser', 'Eraser', '擦除', '擦除  E · 再点切换橡皮') +
      tile('tool:select', 'MousePointerSquareDashed', '选择', '选择  V · 再点切换套索') +
      tile('tool:hand', 'Hand', '抓手', '抓手  H · 再点打开视野导航') + '<i></i>' +
      tile('undo', 'Undo2', '撤销', '撤销  Ctrl+Z') + tile('redo', 'Redo2', '恢复', '恢复  Ctrl+Y')) +
    group('绘图与工具',
      tile('tool:line', 'Slash', '线条', '线条  L · 再点设置') +
      tile('tool:arrow', 'MoveUpRight', '箭头', '箭头  A · 再点设置') +
      tile('tool:shapes:curves', 'ChartSpline', '函数', '函数曲线与坐标系') + '<i></i>' +
      tile('more', 'Shapes', '更多', '更多工具与形状库')) +
    '</div>' +
    group('画布',
      btn('prev', 'ChevronLeft', '上一页  Page Up') +
      btn('pages', '', '管理画布', 'wb-pages') +
      btn('next', 'ChevronRight', '下一页  Page Down', 'wb-forward'))
}

export function updateDock(dock, tool, doc, board, ink, eraseMode, undo, redo, brush, scratch) {
  const control = (action) => dock.querySelector('[data-act="' + action + '"]')
  const i = doc.boards.indexOf(board)
  control('prev').disabled = !i
  const forward = dock.querySelector('.wb-forward')
  const last = i === doc.boards.length - 1
  const action = last ? 'add' : 'next'
  if (forward.dataset.act !== action) {
    forward.dataset.act = action
    forward.title = last ? '新建画布  Ctrl+T' : '下一页  Page Down'
    forward.setAttribute('aria-label', forward.title)
    forward.innerHTML = last ? icon('Plus', 20) : icon('ChevronRight')
  }
  control('pages').innerHTML = scratch ? '草稿板' : '<b>' + (i + 1) + '</b> / ' + doc.boards.length
  control('pages').title = board.name
  control('undo').disabled = !undo
  control('redo').disabled = !redo
  const eraser = control('tool:eraser'), mode = eraseMode === 'pixel' ? '像素擦' : '对象擦'
  eraser.title = mode + ' · 再点切换'
  eraser.querySelector('span').textContent = tool === 'eraser' ? mode : '擦除'
  const direct = ['tool:pen', 'tool:eraser', 'tool:select', 'tool:hand', 'tool:line', 'tool:arrow']
  const choice = control('tool:select')
  const lasso = tool === 'lasso'
  if (choice.hasAttribute('data-lasso') !== lasso) {
    choice.toggleAttribute('data-lasso', lasso)
    choice.title = lasso ? '套索  Q · 再点切换框选' : '选择  V · 再点切换套索'
    choice.setAttribute('aria-label', choice.title)
    choice.querySelector('svg').outerHTML = icon(lasso ? 'Lasso' : 'MousePointerSquareDashed', 21)
    choice.querySelector('span').textContent = lasso ? '套索' : '选择'
  }
  const current = lasso ? 'tool:select' : direct.includes('tool:' + tool) ? 'tool:' + tool
    : isPlot(tool) ? 'tool:shapes:curves' : 'more'
  const more = control('more')
  const name = tool === 'force' ? '受力分析' : toolName(tool)
  const glyph = current !== 'more' ? 'Shapes' : tool === 'force' ? 'phyForce' : tool === 'text' ? 'Type' : tool
  if (more.dataset.glyph !== glyph) {
    more.dataset.glyph = glyph
    more.querySelector('svg').outerHTML = icon(glyph, 21)
    more.title = current === 'more' ? '更多 · ' + name : '更多工具与形状库'
    more.setAttribute('aria-label', more.title)
  }
  const caption = more.querySelector('span')
  const label = tool === 'wire' ? '导线' : tool === 'force' ? '受力' : tool === 'cover' ? '遮挡' : '更多'
  if (caption.textContent !== label) caption.textContent = label
  const pen = control('tool:pen')
  if (pen.dataset.slot !== brush.id) {
    pen.dataset.slot = brush.id
    pen.querySelector('span').textContent = brush.normal ? '书写' : brush.name.slice(0,2)
    pen.title = brush.name + ' · 再点调笔'
    pen.setAttribute('aria-label',brush.normal ? '书写 · ' + pen.title : pen.title)
    pen.querySelector('svg').outerHTML = brush.normal ? icon('PenLine',21) : nib(brush,21)
  }
  dock.style.setProperty('--ink-color', ink)
  for (const action of [...direct, 'tool:shapes:curves', 'more']) {
    const active = action === current
    control(action).classList.toggle('active', active)
    control(action).setAttribute('aria-pressed', active)
  }
  fitDock(dock)
}

// WebView2 has already converted the monitor's DPI into CSS pixels. Use
// actual group widths, including the native minimize button and page count.
export function fitDock(dock) {
  if (!dock.isConnected) return
  const [left, middle, right] = dock.children
  const digits = right.querySelector('.wb-pages').textContent.length
  const key = [innerWidth, innerHeight, devicePixelRatio, digits, left.childElementCount].join('/')
  if (dock.dataset.fit === key) return
  dock.dataset.fit = key
  // Use a compact single row on short displays (1080p at 150% = 1280×720).
  // At higher DPI a narrower target still covers at least 55 physical pixels.
  const min = clamp(Math.ceil(55 / devicePixelRatio), 38, 44)
  const max = clamp(Math.round(innerHeight * 0.075), 54, 64)
  const size = (width) => dock.style.setProperty('--tile', Math.max(min, Math.min(max, Math.floor(width))) + 'px')
  const width = (el) => el.getBoundingClientRect().width
  const count = (el) => el.querySelectorAll('.wb-tile').length
  dock.dataset.rows = 1
  size(max)
  const gap = parseFloat(getComputedStyle(dock).columnGap)
  const room = width(dock) - 2 // Subpixel rounding at fractional DPI.
  const centerCount = count(middle), sideCount = count(left)
  const midTrim = width(middle) - centerCount * max
  const sideTrim = width(left) - sideCount * max
  const free = room - midTrim - 2 * gap
  // Keep both central groups centered. At the minimum button size Grid
  // may borrow slack from the narrower side before wrapping.
  size(Math.min((free - 2 * sideTrim) / (centerCount + 2 * sideCount),
    (free - 2 * width(right)) / centerCount))
  if (width(middle) + width(left) + width(right) + 2 * gap > room) {
    const rows = centerCount * min + midTrim <= room ? 2 : 3
    dock.dataset.rows = rows
    const span = rows === 2 ? middle : middle.firstElementChild
    const n = count(span), trim = width(span) - n * min
    const sideLimit = (room - gap - sideTrim - width(right)) / sideCount
    size(Math.min((room - trim) / n, sideLimit))
    if (width(left) + width(right) + gap > room) dock.dataset.rows = 4
  }
  // Reserve the rendered height for page notices, menus and the selection bar.
  document.body.style.setProperty('--dock-base', Math.ceil(dock.getBoundingClientRect().height) + 16 + 'px')
}

export function boardMenu(d, zoom, lesson, scratch) {
  if (scratch) return '<div class="wb-file"><div class="wb-title"><strong>临时草稿板</strong></div>' +
    grid([['scratch:keep', 'SquarePlus', '转为新页'], ['export', 'Download', '导出'],
      ['manageLocks', 'LockKeyhole', '管理锁定'], ['scratch:discard', 'Trash2', '丢弃']]) +
    '<hr>' + btn('nav:open', 'Map', '视野导航', 'wb-wide', '视野导航') + '</div>'
  return '<div class="wb-file"><div class="wb-title"><strong>' + esc(d.name) + '</strong>' +
    btn('renameDoc', 'FilePenLine', '重命名工程') + '</div>' +
    '<div class="save-labels"><span></span><span></span></div>' +
    grid([
      ['new', 'FilePlus2', '新建工程'], ['open', 'FolderOpen', '打开工程'],
      ['save', 'Save', '保存工程'], ['export', 'Download', '导出'],
      ['pdf', 'FileDown', '导入 PDF'], ['materials', 'SquareStack', '素材库'],
      ['recovery', 'Files', '最近与历史'], ['nav:open', 'Map', '视野导航'],
      ['boardSetup', 'Settings2', '画布设置'], ['sample', 'LayoutTemplate', '示例'],
      ['help', 'CircleHelp', '帮助'], ['whiteboard', 'PanelsTopLeft', '编辑布局', '返回编辑布局  F11'],
    ]) + '<hr>' +
    btn('lesson', 'BookMarked', '课前状态', 'wb-wide lesson-entry',
      '课前状态<span class="grow"></span><span>' + (lesson ? '恢复或更新' : '设定本页') + '</span>' + icon('ChevronRight', 16)) +
    '<div class="wb-row wb-manage">' +
    btn('previousDraft', 'Undo2', '上一份草稿', '', '上一份草稿') +
    btn('manageLocks', 'LockKeyhole', '管理锁定内容', '', '管理锁定内容') +
    '</div><hr><div class="wb-row">' +
    btn('minus', 'Minus', '缩小') + btn('zoomMenu', '', '缩放比例', '', Math.round(zoom * 100) + '%') +
    btn('plus', 'Plus', '放大') + btn('fit', 'Maximize', '适应窗口') + '</div></div>'
}

export function insertMenu() {
  // Keep the shortcuts next to the dock while the gallery scrolls independently.
  return '<div class="wb-more" role="group" aria-label="常用工具">' + grid([
    ['tool:text', 'Type', '文本'], ['tool:image', 'Image', '图片'],
    ['shortcut:fnAxes', 'fnAxes', '坐标系', '直角坐标系'],
    ['tool:force', 'phyForce', '受力分析'],
    ['tool:cover', 'cover', '遮挡板', '拖出遮挡板，点按揭示'],
    ['boardProps', 'SlidersHorizontal', '属性', '属性  Tab'],
  ]) + '</div>'
}

export function selectionTools(selected, copied) {
  return '<div class="wb-row wb-edit">' +
    btn('all', 'SquareDashed', '全选') +
    btn('cut', 'Scissors', '剪切', '', '', 18, !selected) +
    btn('copy', 'Copy', '复制', '', '', 18, !selected) +
    btn('paste', 'Clipboard', '粘贴对象', '', '', 18, !copied) +
    btn('duplicate', 'CopyPlus', '创建副本', '', '', 18, !selected) +
    btn('boardProps', 'X', '关闭属性') + '</div>'
}

const quick = [
  ['#ffffff', '白色'], ['#1c293b', '墨黑'], ['#ff615f', '红色'],
  ['#ffcf45', '黄色'], ['#38cf91', '绿色'], ['#539dff', '蓝色'],
]
const tones = [
  'ffffff ffd6d6 ffdfbb fff3b3 cff4ac b2f6e4 b6f1ff c7e1ff dbd0ff ffcfea',
  'cad3de ff9595 ffb46c ffe572 94df68 69e1c5 6edcfa 82baff b699ff ff94c9',
  '8796a6 f04751 ff842c ffc300 50bd47 1fc39b 13b8e3 347afa 9253f3 f553a4',
  '4c6071 c91d37 d94c11 cf8a00 218331 038a75 087baf 164bc2 6a2cbb b71c69',
  '0f1b27 78172a 83320c 795305 1d5024 0d4e45 09415c 0e2e73 422074 791d4b',
].join(' ').split(' ')

const accents = {
  marker: ['#ffcf45','#9dea52','#3de6ba','#64c8ff','#ff79b1'],
  laser: ['#ff374c','#ffad28','#39e58a','#38d3ff','#bd80ff'],
}
export function boardColors(key, current, none = true, variant) {
  const pick = key === 'ink' ? 'ink:' : 'paint:' + key + ':'
  const chip = (hex, name, value = hex) =>
    '<button class="wb-chip" data-act="' + pick + value + '" aria-label="' + name + '" title="' + name +
    '" aria-pressed="' + (hex === current) + '" style="--chip:' + hex + '"></button>'
  const special = accents[variant]
  const pens = key === 'ink' && !special
  const active = current === '#ffffff' || current === '#1c293b'
  const primary = pens
    ? chip(active ? current : '#ffffff', '自动黑白 · 随画布背景切换', 'auto') : ''
  const extra = tones.map((s, i) =>
    chip(pens && !i ? '#ebeff5' : '#' + s, ['灰', '红', '橙', '黄', '绿', '青', '天蓝', '蓝', '紫', '粉'][i % 10] + ' ' + (1 + Math.floor(i / 10)))
  ).join('')
  const firstRow = special ? special.map((c,i) =>
    chip(c,(variant==='marker' ? ['黄','绿','薄荷','蓝','粉'] : ['红','橙','绿','蓝','紫'])[i]+'色')).join('')
    : primary + quick.slice(pens ? 2 : 0).map(([c, name]) => chip(c, name)).join('')
  const custom = current !== 'none' && !(special ? special.includes(current) : quick.some(([hex]) => hex === current))
  const sample = custom ? '<span class="wb-sample" style="background:' + current + '"></span>' : ''
  return '<div class="wb-colors"><div class="wb-row">' + firstRow +
    (none ? btn('none:' + key, 'Slash', '无颜色', current === 'none' ? 'active' : '') : '') +
    btn('palette', 'Palette', '更多颜色', 'wb-palette', sample) + '</div><div class="wb-tones" hidden>' + extra +
    '</div></div>'
}

function sizes(action, values, current, dots) {
  return '<div class="wb-row wb-sizes">' + values.map((v) =>
    btn(action + ':' + v, '', v + ' 像素', current === v ? 'active' : '',
      '<span style="--size:' + (dots ? Math.round(v * 0.45) : v) + 'px"></span>')
  ).join('') + '</div>'
}

export function selectionMenu(tool) {
  return '<div><div class="wb-selection wb-row">' +
    btn('tool:select', 'MousePointerSquareDashed', '框选  V', tool === 'select' ? 'active' : '', '框选', 22) +
    btn('tool:lasso', 'Lasso', '套索  Q', tool === 'lasso' ? 'active' : '', '套索', 22) + '</div><hr>' +
    btn('manageLocks', 'LockKeyholeOpen', '管理锁定内容', 'wb-wide', '管理锁定内容') + '</div>'
}
export function penMenu(brushes, auto, smart, level) {
  const brush = brushes.current
  return '<div class="wb-pen" data-slot="' + brush.id + '"><div class="brushes">' +
    brushChoices(brushes, brush.id, auto, true) + '</div><hr>' +
    boardColors('ink', brush.color || auto, false, brush.id) + '<hr>' +
    sizes('penSize',brush.widths,brush.width,false) + '<hr>' +
    (brush.normal ? inkToggle(smart,level) + '<hr>' : '') +
    '<div class="ink-option"><button role="switch" aria-checked="' + brushes.floating +
    '" data-act="railToggle" class="switch">' + icon('Palette',17) +
    '浮动画笔栏<span class="grow"></span><b></b></button></div></div>'
}
export function stylePresets(key, current) {
  if (key === 'sw') return sizes('lineSize', [1, 2, 4, 7, 11], current, false)
  return '<div class="wb-row wb-type">' + [20, 28, 40, 56, 72].map((n) =>
    btn('typeSize:' + n, '', '字号 ' + n, current === n ? 'active' : '', n)
  ).join('') + '</div>'
}
export function eraserMenu(mode, diameter) {
  return '<div class="wb-rubber"><div class="wb-row">' +
    btn('eraseMode:pixel', 'Eraser', '局部擦除，保留文字、图片和参数化模型', mode === 'pixel' ? 'active' : '', '像素擦') +
    btn('eraseMode:object', 'SquareDashed', '擦除碰到的整个对象', mode === 'object' ? 'active' : '', '对象擦') +
    '</div><hr>' + sizes('eraseSize', [16, 32, 56], diameter, true) + '<hr>' +
    '<div class="clear-scope">清理本页 · 可撤销</div>' +
    btn('clearPage:ink', 'PenLine', '只清除本页未锁定的独立手写笔迹', 'wb-wide', '只清手写') +
    btn('clearPage:view', 'Scan', '清理当前视野', 'wb-wide', '清理当前视野…') +
    btn('clearPage:free', 'LockKeyhole', '清除本页未锁定内容', 'wb-wide', '清除未锁定内容') +
    btn('clearPage:all', 'Trash2', '清空整页，包含锁定内容', 'wb-wide danger-link', '清空整页…') + '</div>'
}
