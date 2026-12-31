import { inkLevels } from './ink.js'
import { isMeter } from './circuitParts.js'
import {
  Ellipsis,
  ChartSpline, ChartLine, ChartScatter, DraftingCompass,
  Fullscreen, Minimize, Menu, Eraser, CirclePlus, ChevronLeft, ChevronRight, PenLine,
  MousePointerSquareDashed,
  Lasso,
  WandSparkles,
  MousePointer2,
  Hand,
  Shapes,
  Type,
  Minus,
  MoveUpRight,
  Pencil,
  Image,
  Undo2,
  Redo2,
  Save,
  Download,
  ChevronDown,
  Plus,
  Maximize,
  Maximize2,
  Minimize2,
  Check,
  CheckCheck,
  FilePlus2,
  FolderOpen,
  Files,
  Settings2,
  Layers,
  Trash2,
  Copy,
  Clipboard,
  Scissors,
  ClipboardCopy,
  Group,
  Ungroup,
  RotateCw,
  LockKeyhole,
  LockKeyholeOpen,
  Eye,
  EyeOff,
  Keyboard,
  Grip,
  Magnet,
  ScanLine,
  SlidersHorizontal,
  BringToFront,
  SendToBack,
  ArrowUp,
  ArrowDown,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Underline,
  Italic,
  Bold,
  Square,
  Search,
  PanelsTopLeft,
  X,
  LogOut,
  Pipette,
  ArrowRightLeft,
  PanelRightClose,
  PanelRightOpen,
  FileImage,
  FilePenLine,
  CircleHelp,
  SquareDashed,
  SquarePlus,
  SquareStack,
  Ratio,
  Palette,
  Ruler,
  BetweenVerticalStart,
  MousePointerClick,
  HardDrive,
  CheckCircle2,
  Replace,
  Expand,
  RefreshCw,
  FileDown,
  Paintbrush,
  Slash,
  Link2,
  Unlink2,
  RectangleHorizontal,
  LayoutTemplate,
  PanelTop,
  CopyPlus, Repeat2, Timer, Pause, Play, ZoomIn, RotateCcw, Highlighter, Zap,
  Focus,
  FlipHorizontal2,
  Crop, FlipVertical2, Contrast, Sun, Moon, Blend, Scan, BookMarked,
  ArrowLeft, ArrowRight, Map as MapIcon, BookmarkPlus, Bookmark, Presentation, CornerUpLeft,
} from 'lucide'
import { meta, round, units } from './model'
import { iconPath, strokeOnly } from './shapes'
import { featureLabel, hasAsymptotes } from './curveGuides'
import { curvePresets, isAxesOnly, isPlot } from './curves'
import { waveField } from './waveCount'
import { graphCurve, graphTransform, plotNumber } from './plot'
import { lineOffset, snapAngle } from './angles'
const icons = {
  fnPolyline: ChartLine,
  fnPiecewise: ChartLine,
  cover: RectangleHorizontal,
  Ellipsis,
  ChartSpline, ChartLine, ChartScatter, DraftingCompass,
  Fullscreen, Minimize, Menu, Eraser, CirclePlus, ChevronLeft, ChevronRight, PenLine,
  MousePointerSquareDashed,
  Lasso,
  WandSparkles,
  MousePointer2,
  Hand,
  Shapes,
  Type,
  Minus,
  MoveUpRight,
  Pencil,
  Image,
  Undo2,
  Redo2,
  Save,
  Download,
  ChevronDown,
  Plus,
  Maximize,
  Maximize2,
  Minimize2,
  Check,
  CheckCheck,
  FilePlus2,
  FolderOpen,
  Files,
  Settings2,
  Layers,
  Trash2,
  Copy,
  Clipboard,
  Scissors,
  ClipboardCopy,
  Group,
  Ungroup,
  RotateCw,
  LockKeyhole,
  LockKeyholeOpen,
  Eye,
  EyeOff,
  Keyboard,
  Grip,
  Magnet,
  ScanLine,
  SlidersHorizontal,
  BringToFront,
  SendToBack,
  ArrowUp,
  ArrowDown,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  Underline,
  Italic,
  Bold,
  Square,
  Search,
  PanelsTopLeft,
  X,
  LogOut,
  Pipette,
  ArrowRightLeft,
  PanelRightClose,
  PanelRightOpen,
  FileImage,
  FilePenLine,
  CircleHelp,
  SquareDashed,
  SquarePlus,
  SquareStack,
  Ratio,
  Palette,
  Ruler,
  BetweenVerticalStart,
  MousePointerClick,
  HardDrive,
  CheckCircle2,
  Replace,
  Expand,
  RefreshCw,
  FileDown,
  Paintbrush,
  Slash,
  Link2,
  Unlink2,
  RectangleHorizontal,
  LayoutTemplate,
  PanelTop,
  CopyPlus, Repeat2, Timer, Pause, Play, ZoomIn, RotateCcw, Highlighter, Zap,
  Focus,
  FlipHorizontal2,
  Crop, FlipVertical2, Contrast, Sun, Moon, Blend, Scan, BookMarked,
  ArrowLeft, ArrowRight, Map: MapIcon, BookmarkPlus, Bookmark, Presentation, CornerUpLeft,
}
export const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
export const icon = (name, size = 18) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  (icons[name]
    ? icons[name]
        .map(
          ([tag, atts]) =>
            '<' +
            tag +
            ' ' +
            Object.entries(atts)
              .map(([k, v]) => k + '="' + v + '"')
              .join(' ') +
            '/>',
        )
        .join('')
    : iconPath(name)) +
  '</svg>'
export const btn = (act, name, title, cls = '', label = '', size = 18, disabled = false) =>
  '<button type="button" data-act="' +
  act +
  '" aria-label="' +
  esc(title) +
  '" title="' +
  esc(title) +
  '" class="' +
  cls +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  (name ? icon(name, size) : '') +
  label +
  '</button>'
export const tools = [
  ['select', 'MousePointer2', '选择', 'V'],
  ['lasso', 'Lasso', '套索', 'Q'],
  ['hand', 'Hand', '抓手', 'H'],
  null,
  ['shapes', 'Shapes', '形状', 'R'],
  ['text', 'Type', '文本', 'T'],
  ['image', 'Image', '图片', 'I'],
  null,
  ['line', 'Slash', '直线', 'L'],
  ['arrow', 'MoveUpRight', '箭头', 'A'],
  ['pen', 'Pencil', '画笔', 'P'],
]
export const toolName = (t) => t === 'cover' ? '遮挡板' : tools.find((s) => s?.[0] === t)?.[2] || meta(t)?.name
export function shell(logo) {
  return `<header>
 <div id="brand">${logo}轻绘</div><i></i>
 <button data-act="file">文件 ${icon('ChevronDown', 14)}</button><i></i>
 ${btn('undo', 'Undo2', '撤销  Ctrl+Z')}${btn('redo', 'Redo2', '重做  Ctrl+Y')}
 <button id="doc" data-act="renameDoc" title="重命名工程"></button>
 <span class="grow"></span><div id="saved"></div>
 ${btn('whiteboard', 'Fullscreen', '全屏白板  F11', 'enter-board', '<span>白板</span>', 17)}
 ${btn('save', 'Save', '保存工程副本  Ctrl+S')}<i></i>${btn('export', 'Download', '导出图片或 PDF  Ctrl+E', 'primary', '导出', 17)}
 </header>
 <nav>${tools.map((t) => (t ? btn('tool:' + t[0], t[1], t[2] + '  ' + t[3], 'tool', t[2], 22) : '<hr>')).join('')}<div class="grow"></div>${btn('help', 'CircleHelp', '使用帮助与快捷键  ?', 'help', '', 21)}</nav>
 <main><div id="paper"></div><canvas id="surface" tabindex="0"></canvas>
 <div id="quickBar" role="toolbar" aria-label="选区快捷操作" hidden></div>
 <output id="angleBadge" aria-live="off" hidden></output>
 <div id="hint"></div><div id="toast" role="status"></div></main>
 <aside><div class="tabhead">${btn('props', 'SlidersHorizontal', '属性', '', '属性', 16)}${btn('layers', 'Layers', '图层', '', '图层', 16)}</div><div id="panel"></div>${btn('help', 'Keyboard', '查看快捷键', 'foot', '快捷键 <span class="grow"></span><kbd>?</kbd>', 17)}</aside>
 <footer><div id="tabs"></div>${btn('add', 'Plus', '新建画布  Ctrl+T', 'add')}<div class="grow"></div>
 <div id="zoom">${btn('minus', 'Minus', '缩小')}<button data-act="zoomMenu" id="percent"></button>${btn('plus', 'Plus', '放大')}<i></i>${btn('fit', 'Maximize', '适应窗口  Ctrl+0')}${btn('focus', 'PanelRightClose', '收起属性栏  Tab')}</div></footer>
 <input id="pdfFile" type="file" accept=".pdf,application/pdf" hidden>
 <input id="file" type="file" accept=".qinghui" hidden><input id="picture" type="file" accept="image/png,image/jpeg,image/webp,image/bmp" hidden multiple>
 <div id="menu" hidden></div><dialog></dialog>`
}
export const section = (name, content, extra = '') =>
  '<section><h3>' + esc(name) + '<span class="grow"></span>' + extra + '</h3>' + content + '</section>'
const field = (key, label, value, min = 0, max = 20000, step = 1) =>
  `<label class="field"><span>${label}</span><input type="number" data-prop="${key}" aria-label="${label}" value="${round(value)}" min="${min}" max="${max}" step="${step}"></label>`
const row = (...cells) => '<div class="row">' + cells.join('') + '</div>'
const dropdown = (key, value, choices) =>
  `<label class="dropdown"><select data-prop="${key}" aria-label="${key}">${choices
    .map((c) => {
      const [v, n] = Array.isArray(c) ? c : [c, c]
      return (
        '<option value="' + esc(v) + '" ' + (v === value ? 'selected' : '') + '>' + esc(n) + '</option>'
      )
    })
    .join('')}</select>${icon('ChevronDown', 14)}</label>`
export const palette = [
  '#ffffff',
  '#e8ecf3',
  '#192737',
  '#ff5959',
  '#ffaf37',
  '#ffd642',
  '#31bb88',
  '#3882f6',
  '#8855ea',
]
const colorField = (k, c, none = true) =>
  `<div class="colorline"><label class="swatch ${c === 'none' ? 'none' : ''}" style="background-color:${c === 'none' ? 'white' : c}"><input aria-label="选择颜色" type="color" value="${c === 'none' ? '#ffffff' : c}" data-color="${k}"></label><input aria-label="色值" type="text" maxlength="7" data-hex="${k}" value="${c === 'none' ? '无' : c.toUpperCase()}">${none ? btn('none:' + k, 'Slash', '无颜色', c === 'none' ? 'active' : '', '', 15) : ''}${btn('picker:' + k, 'Pipette', '吸取颜色', '', '', 16)}</div>`
const colorPresets = (k) =>
  '<div class="colors">' +
  palette
    .map((c) => `<button data-act="paint:${k}:${c}" title="${c}" style="background:${c}"></button>`)
    .join('') +
  '</div>'
const toggle = (k, n, i, v, action = 'switch') =>
  `<button role="switch" aria-checked="${v}" data-act="${action}:${k}" class="switch">${icon(i, 17)}${n}<span class="grow"></span><b></b></button>`
function inkSetting(level) {
  return '<div class="ink-level" role="group" aria-label="书写防抖"><span>书写防抖</span>' +
    Object.entries(inkLevels).map(([key,item]) =>
      '<button type="button" data-act="inkLevel:'+key+'" aria-pressed="'+(key===level)+'">'+item.title+'</button>'
    ).join('') + '</div>'
}
export const inkToggle = (enabled,level) => '<div class="ink-option">' +
  inkSetting(level) +
  toggle('smart', '智能书写', 'WandSparkles', enabled, 'inkOption') +
  '<div class="ink-example">' + icon('line', 16) + icon('ellipse', 16) + icon('rect', 16) +
  '<span>停笔规整，蓝点出现后拖动调整</span></div></div>'

const forceSymbols = [['F', '力'], ['G', '重力'], ['F_N', '支持力'], ['F_f', '摩擦力'],
  ['F_T', '拉力'], ['mg', '重力'], ['qE', '电场力']]
export function forceButtons(current) {
  return forceSymbols.map(([label, name]) => {
    const text = label.replace(/_(.)/, '<sub>$1</sub>')
    return btn('paint:force:' + label, '', name + '  ' + label.replace('_','') + ' · 再点隐藏',
      'force-symbol' + (current === label ? ' active' : ''), '<span>' + text + '</span>')
  }).join('')
}
function forceControls(o) {
  return '<div class="force-controls"><div class="force-presets">' + forceButtons(o.force) + '</div>' +
    '<label class="field"><span>标注</span><input data-prop="force" type="text" maxlength="12" ' +
    'aria-label="力的标注" placeholder="留空隐藏" value="' + esc(o.force) + '"></label>' +
    toggle('components', '正交分解', 'phyComponents', !!(o.components || o.analysis?.resolve), 'toggle') + '</div>'
}

export function graphPicker() {
  return '<div class="graph-picker"><h3>添加曲线' +
    btn('graph:piece', 'fnPiecewise', '添加分段函数', 'graph-start', '分段函数') +
    btn('graph:points', 'ChartLine', '逐点折线', 'graph-start', '逐点折线') + '</h3><div>' +
    curvePresets.map(({ type, name }) =>
      btn('graph:new:' + type, type, name, '', '<span>' + name + '</span>', 26)
    ).join('') + '</div></div>'
}

function graphRows(curves, row) {
  return curves.map(({ type, stroke, sw, dash, plot }, i) => {
    const { name, coeffs } = meta(type)
    const values = plot.pieces ? plot.pieces.length + ' 段' : plot.nodes ? plot.nodes.length + ' 个节点' : coeffs.map(({ key, label }) =>
      label.split(' ').at(-1) + '=' + plotNumber(plot, key)).join('  ')
    const sample = `<span class="graph-line" style="border-color:${stroke};border-width:${Math.min(5, Math.max(2, sw))}px;border-top-style:${{ solid: 'solid', dash: 'dashed', dot: 'dotted', dashdot: 'dashed' }[dash]}"></span>`
    return row(i, '曲线 ' + (i + 1) + ' · ' + name + '  ' + values,
      sample + '<b>' + (i + 1) + '</b>' + name + '<small>' + esc(values) + '</small>')
  }).join('')
}

export function graphDeleteMenu(o) {
  const rows = graphRows(o.plot.curves, (i, label, content) =>
    btn('graph:remove:' + i, '', '删除' + label, '', content + icon('Trash2', 17)))
  return '<div class="graph-delete" data-owner="' + esc(o.id) + '"><h3>删除一条曲线</h3>' +
    '<div class="graph-rows">' + rows + '</div><hr>' +
    btn('delete:graph', 'Trash2', '删除整个坐标系和所有曲线', '', '删除整个坐标系') + '</div>'
}

function graphList(o, index) {
  const pick = (i, label, content) =>
    `<button data-act="graph:pick:${i < 0 ? 'axis' : i}" aria-pressed="${i === index}"
        aria-label="${esc(label)}" title="${esc(label)}">${content}</button>`
  const rows = graphRows(o.plot.curves || [], pick)
  return '<div class="graph-list"><div class="graph-head">' +
    pick(-1, '坐标轴', icon('fnAxes', 17) + '坐标轴') +
    btn('graph:add', 'Plus', '添加曲线', '', '添加曲线', 16) + '</div>' +
    (rows ? '<div class="graph-rows">' + rows + '</div>' : '') + '</div>'
}

function curveTransformControls(o, index) {
  const t = graphTransform(o, index)
  const input = (key, label, title, scale = false) =>
    `<label class="field" title="${title}"><span>${label}</span>
      <input type="number" data-transform="${key}" aria-label="${title}"
        value="${+(t[key] * (scale ? 100 : 1)).toPrecision(7)}" step="${scale ? 5 : 0.1}"></label>`
  return '<div class="plot-caption">平移与缩放<span class="grow"></span>' +
    btn('graph:reset', 'RefreshCw', '还原曲线位置和缩放', '', '还原', 13) + '</div>' +
    '<div class="plot-pairs">' +
      input('x', '水平', '水平偏移量') + input('y', '垂直', '垂直偏移量') +
      input('sx', '宽 %', '横向缩放百分比', true) + input('sy', '高 %', '纵向缩放百分比', true) + '</div>'
}

function plotControls(o, index = -1) {
  const shared = index >= 0
  const curve = shared ? graphCurve(o, index) : o
  const p = curve.plot
  const number = (key, label, title = label, step = 0.1) =>
    `<label class="field" title="${esc(title)}"><span>${esc(label)}</span>
      <input type="number" data-plot="${key}" aria-label="${esc(title)}"
        value="${plotNumber(p,key,curve.type)}" step="${step}"${key === 'start' || key === 'end' ? ' placeholder="自动"' : ''}></label>`
  const name = (key, label) =>
    `<label class="field"><span>${label}</span><input type="text" maxlength="24"
      data-plot="${key}" aria-label="${label}名称" value="${esc(p[key])}"></label>`
  const choice = (action, text, on) =>
    `<button type="button" class="expand" data-act="${action}" aria-pressed="${on}">${text}</button>`
  const preset = (v) => choice('axes:' + v, v.replace('-', '–'), p.yLabel + '-' + p.xLabel === v)
  const names = () => row(...['y-x', 'x-t', 'y-t', 'v-t'].map(preset)) +
    row(name('yLabel', '纵轴'), name('xLabel', '横轴'))
  const marks = () => choice('plot:ticks', '刻度', p.ticks) + choice('plot:numbers', '数字', p.numbers)
  const range = '<div class="plot-caption">显示范围</div>' +
    row(number('xMin', '横', '横轴下限'), '–', number('xMax', '', '横轴上限')) +
    row(number('yMin', '纵', '纵轴下限'), '–', number('yMax', '', '纵轴上限'))
  if (isAxesOnly(curve.type)) {
    const origin = ['O', '0', 'none'].map((v) =>
      choice('origin:' + v, v === 'none' ? '隐藏' : v, p.origin === v)).join('')
    return '<section class="plot-controls">' + graphList(o, -1) +
      row(btn('lab:edit','ChartScatter','实验数据','expand graph-adjust',p.lab ? '编辑数据' : '实验数据'),
        p.lab ? btn('lab:fit','ChartSpline','拟合与显示','expand graph-adjust','拟合') : '') + range + '<div class="plot-axes">' +
      '<div class="row plot-origin" role="group" aria-label="原点"><span>原点</span>' + origin + '</div>' +
      row(choice('plot:labels', '轴名', p.labels), marks()) + (p.labels && !p.lab ? names() : '') +
      '</div></section>'
  }
  const { formula, coeffs, name: curveName } = meta(curve.type)
  const heading = shared ? graphList(o, index) +
    '<h3 class="graph-current">曲线 ' + (index + 1) + ' · ' + curveName + '<span class="grow"></span>' +
    btn('duplicate', 'CopyPlus', '创建曲线副本', '', '', 16) +
    btn('graph:remove', 'Trash2', '删除这条曲线', '', '', 16) + '</h3>' : ''
  const adjust = row(btn('graph:adjust', 'SlidersHorizontal', p.pieces ? '编辑分段函数' : p.nodes ? '编辑节点与端点' : '调节参数与端点',
    'expand graph-adjust', p.pieces ? '分段' : p.nodes ? '节点' : '调参'),
    btn('graph:study', 'ChartSpline', '图像定量分析', 'expand graph-adjust', '分析'),
    choice('plot:readout', '读数', !!p.readout))
  if (p.nodes || p.pieces) return '<section class="plot-controls">' + heading + adjust +
    curveTransformControls(o, index) + '</section>'
  // Use the short variable before an optional unit in the inspector formula.
  const display = formula.replace(/[xy]/g, (key) =>
    (shared ? o.plot.labels : p.axes) && o.plot[key + 'Label'].match(/^[a-zA-Zα-ω](?=$|[\s/(（])/u)?.[0] || key)
  const controls =
    '<div class="plot-formula">' + esc(display).replace(/\^(\(.+?\))/, '<sup>$1</sup>').replace('logᵦ', 'log<sub>b</sub>') + '</div>' +
    '<div class="plot-pairs">' + coeffs.map(({ key, label, step }) => number(key, label, label, step)).join('') +
      (waveField(curve.type,p) ? number('cycles','波数','当前区间内的周期数',.25) : '') + '</div>' +
    row(choice('plot:features', featureLabel(curve.type), !!p.features),
      hasAsymptotes(curve.type, p) ? choice('plot:asymptotes', '渐近线', !!p.asymptotes) : '') +
    (shared ? curveTransformControls(o, index) : range) +
    '<div class="plot-caption">' + icon('Scissors', 15) + '截断<span class="grow"></span>' +
      btn('plot:full', 'RefreshCw', '恢复完整曲线', '', '还原', 13) + '</div>' +
    row(number('start', '起点'), number('end', '终点')) +
    '<div class="plot-caption" title="拖动点调整位置，轻点切换虚线，长按点删除">' +
      icon('Focus', 15) + (p.markers?.length ? '点与游标<span class="grow"></span>' +
        btn('plot:clearMarkers', 'Trash2', '清除这条曲线的全部标点', '', '清除', 13) : '长按曲线添加点与游标') + '</div>' +
    (shared ? '' : toggle('axes', '显示坐标轴', 'ChartSpline', p.axes, 'plot') +
      (p.axes ? '<div class="plot-axes">' + names() + row(marks()) + '</div>' : ''))
  return '<section class="plot-controls">' + heading + adjust + controls + '</section>'
}
export const presets = [
  ['custom', '自定义'],
  ['1600x1000', '宽屏  16∶10'],
  ['1920x1080', '高清  16∶9'],
  ['1280x960', '标准  4∶3'],
  ['1080x1080', '正方形  1∶1'],
  ['1080x1920', '竖屏  9∶16'],
  ['794x1123', 'A4  竖向'],
  ['1123x794', 'A4  横向'],
]
export function inspector(d, b, list, ratio, boardColors, stylePresets, showDots, curveIndex = -1, level) {
  const color = boardColors || colorField
  const colors = boardColors ? () => '' : colorPresets
  if (!list.length)
    return (
      (b.infinite
        ? section('无限画布', row(btn('fit', 'Maximize', '查看全部内容  Ctrl+0', 'outline', '查看全部内容', 17),
            btn('homeView', 'Focus', '回到原点', 'outline', '原点', 17)))
        : section(
        '画布尺寸',
        dropdown('preset', b.w + 'x' + b.h, presets) +
          row(field('w', '宽', b.w, 64), field('h', '高', b.h, 64)),
        btn('swap', 'ArrowRightLeft', '交换宽高', '', '', 16),
      )) +
      section('画布背景', color('bg', b.bg, false) + colors('bg')) +
      section(
        '辅助设置',
        toggle('snap', '智能吸附', 'Magnet', d.snap) +
          toggle('guides', '对齐参考线', 'ScanLine', d.guides) +
          toggle('grid', '显示点阵', 'Grip', showDots) + inkSetting(level),
      )
    )
  const n = units(list).length,
    a = list.at(-1),
    single = list.length === 1,
    same = list.every((o) => o.type === a.type)
  const group = n === 1 && a.groups.length
  const covers = list.every(o => o.cover)
  const physics = single && meta(a.type)?.category === '物理'
  const head = single
    ? (a.cover ? '遮挡板' : a.force != null ? '力矢量' : toolName(a.type))
    : group
      ? '组合 · ' + list.length + ' 个对象'
      : '已选择 ' + n + ' 项'
  const geometry = (single
      ? row(field('x', 'X', a.x, -1e7, 1e7), field('y', 'Y', a.y, -1e7, 1e7)) +
        row(
          field('w', '宽', a.w, 0.01, 1e7),
          btn('ratio', physics || ratio ? 'Link2' : 'Unlink2', physics ? '物理图形等比缩放' : '锁定宽高比',
            physics || ratio ? 'active' : '', '', 15, physics),
          field('h', '高', a.h, 0.01, 1e7),
        )
      : '') +
      row(
        single ? field('angle', '旋转 °', snapAngle(a.angle + lineOffset(a), false), -360, 360) : '',
        covers ? '' : field('opacity', '不透明 %', a.opacity, 0, 100),
      )
  let s = section(
    head,
    boardColors || (single && isPlot(a.type))
      ? '<details class="wb-details"><summary>' + (curveIndex >= 0 ? '整个坐标系的' : '') + '位置与大小</summary>' + geometry + '</details>'
      : geometry,
    curveIndex >= 0 ? '' : (boardColors ? '' : btn('lock', 'LockKeyhole', '锁定')) +
      btn('delete', 'Trash2', single && a.plot?.curves?.length ? '选择删除曲线或整个坐标系' : '删除'),
  )
  if (same && a.type === 'text') {
    const fonts = [
      '微软雅黑',
      '宋体',
      '黑体',
      '楷体',
      '等线',
      'Arial',
      'Segoe UI',
      'Georgia',
      'Times New Roman',
      'Consolas',
    ]
    if (!fonts.includes(a.font)) fonts.push(a.font)
    s += section(
      '文本',
      dropdown('font', a.font, fonts) +
        (boardColors ? stylePresets('size', a.size) : '') +
        row(field('size', '字号', a.size, 1, 2000), field('leading', '行距', a.leading, 0.5, 5, 0.1)) +
        row(
          field('spacing', '字距', a.spacing, 0, 200),
          ...['bold', 'italic', 'underline'].map((v, i) =>
            btn(
              'toggle:' + v,
              ['Bold', 'Italic', 'Underline'][i],
              ['加粗', '斜体', '下划线'][i],
              a[v] ? 'active' : '',
            ),
          ),
        ) +
        (boardColors ? color('fill', a.fill, false) : '') +
        row(
          boardColors ? '' : color('fill', a.fill, false),
          ...['left', 'center', 'right'].map((v, i) =>
            btn(
              'justify:' + v,
              ['AlignLeft', 'AlignCenter', 'AlignRight'][i],
              ['左对齐', '居中', '右对齐'][i],
              a.align === v ? 'active' : '',
            ),
          ),
        ) +
        colors('fill'),
      single ? btn('edit', 'FilePenLine', '编辑文字', '', '', 16) : '',
    )
  }
  if (covers) {
    const open = list.every(o => o.revealed)
    const action = open ? '重新遮住' : '揭示内容'
    s += section('展示', btn('toggle:revealed', open ? 'EyeOff' : 'Eye', action, 'outline', action))
  }
  if (single && isPlot(a.type)) s += plotControls(a, curveIndex)
  if (single && a.force != null) s += section('受力分析', forceControls(a))
  if (single && !group && !a.trace && (a.type==='line' || (a.type==='arrow' && a.heads!==2) ||
      a.type==='phyRamp' || a.type==='phyRampBlock'))
    s += section('矢量与几何',btn('diagram','DraftingCompass','打开矢量与几何工具','outline',
      a.type==='arrow' ? '矢量与作图' : '几何作图'))
  if (single && !group && isMeter(a))
    s += section('电表极性', btn('circuit:polarity', 'ArrowRightLeft', '切换电表极性', 'outline',
      a.polarity === 1 ? '＋　−' : a.polarity === -1 ? '−　＋' : '显示极性'))
  else if (physics && !group && (a.physics || meta(a.type).params.length))
    s += section('教学模型', btn('modelPanel', 'Settings2', '模型调节', 'model-open', '调节参数'))
  if (same && !isMeter(a) && (!a.physics || ['phyLever','phySpring'].includes(a.type)) && meta(a.type)?.params.length)
    s += section(
      '形状参数',
      meta(a.type)
        .params.filter((p) => p.key !== 'heads' || !list.some((o) => o.force != null || o.midArrow || o.trace?.kind === 'dimension'))
        .map((p) => row(field(p.key, p.label, a[p.key] ?? p.default, p.min, p.max, p.step)))
        .join(''),
    )
  const filled = list.find((o) => !o.cover && meta(o.type) && !strokeOnly(o.type))
  if (filled) s += section('填充', color('fill', filled.fill) + colors('fill'))
  const stroke = curveIndex >= 0 ? graphCurve(a, curveIndex) : list.find((o) => !o.cover && o.type !== 'text')
  if (single && a.type==='mathFormula')
    s += section('公式颜色',color('stroke',a.stroke,false)+colors('stroke'))
  else if (stroke)
    s += section(
      curveIndex >= 0 ? '曲线样式' : single && isAxesOnly(a.type) ? '坐标轴样式' : strokeOnly(stroke.type) ? '线条' : '边框',
      color('stroke', stroke.stroke, !strokeOnly(stroke.type)) +
        (boardColors ? stylePresets('sw', stroke.sw) : '') +
        row(
          field('sw', '粗细', stroke.sw, curveIndex >= 0 ? 1 : 0, 500),
          same && ['pen', 'image','mathGrid','mathAxis'].includes(a.type)
            ? ''
            : dropdown('dash', stroke.dash, [
                ['solid', '实线'],
                ['dash', '虚线'],
                ['dot', '点线'],
                ['dashdot', '点划线'],
              ]),
        ) +
        colors('stroke'),
    )
  if (single && a.type === 'image')
    s += section('图片', row(btn('imageEdit', 'Crop', '裁剪与调色', 'outline', '裁剪与调色'),
      btn('replace', 'Replace', '替换图片', 'outline', '替换图片')))
  s += section(
    '排列',
    (boardColors ? '' : row(
      ...['front', 'up', 'down', 'back'].map((v, i) =>
        btn(
          v,
          ['BringToFront', 'ArrowUp', 'ArrowDown', 'SendToBack'][i],
          ['置于顶层', '上移一层', '下移一层', '置于底层'][i],
          'expand',
        ),
      ),
    )) +
      row(
        ...['left', 'cx', 'right', 'top', 'cy', 'bottom'].map((v, i) =>
          btn(
            'align:' + v,
            [
              'AlignStartVertical',
              'AlignCenterVertical',
              'AlignEndVertical',
              'AlignStartHorizontal',
              'AlignCenterHorizontal',
              'AlignEndHorizontal',
            ][i],
            ['左对齐', '水平居中', '右对齐', '顶对齐', '垂直居中', '底对齐'][i],
            'expand',
          ),
        ),
      ) +
      (n >= 2
        ? row(
            btn(
              'align:distX',
              'AlignHorizontalDistributeCenter',
              '至少选中三项',
              'outline',
              '水平分布',
              15,
              n < 3,
            ),
            btn(
              'align:distY',
              'AlignVerticalDistributeCenter',
              '至少选中三项',
              'outline',
              '垂直分布',
              15,
              n < 3,
            ),
          )
        : '') +
      (single && !group
        ? ''
        : row(
            group
              ? btn('ungroup', 'Ungroup', '取消组合', 'outline', '取消组合')
              : btn('group', 'Group', '组合', 'outline', '组合'),
          )),
    n === 1 ? '<small>相对画布</small>' : '<small>相对选区</small>',
  )
  return s
}
