import { exportImage, exportPDF, validateSize } from './export.js'
import { contentBounds, visibleObjects, invalidateTiles, limitedScale } from './infinite.js'
import { renderExport } from './model.js'
import { esc } from './ui.js'

// Never infer an original from all non-pen objects: a teacher's answer may
// include text, drawings or an additional image. A saved lesson wins even
// when objects have since moved or disappeared from the live page.
const lockedImage = o => o.type === 'image' && o.locked && !o.hidden && o.opacity
function sourceOf(board) {
  if (board.lesson) return '课前状态'
  return board.objects.some(lockedImage) ? '锁定题图' : ''
}

function objectsFor(board, layer) {
  if (layer === 'full') return board.objects
  const original = board.lesson?.objects ?? board.objects.filter(o => lockedImage(o) || o.cover)
  if (layer === 'original') {
    // With only a locked image as the baseline, keep answers covered even
    // when the teacher has already revealed them on the live board.
    return board.lesson ? original : [
      ...original.filter(lockedImage),
      ...original.filter(o => o.cover).map(o => ({ ...o, hidden: false, revealed: false })),
    ]
  }
  const before = new Set(original.map(o => o.id))
  return board.objects.filter(o => !before.has(o.id))
}

// Keep the ink recognisable on paper. Never invert a photo or mutate the
// document, including shared nested curve/effect records.
function onPaper(color) {
  if (!color || color === 'none') return color
  const hex = color.length === 4 ? color.slice(1).replace(/./g, '$&$&') : color.slice(1)
  const [r, g, b] = hex.match(/../g).map(s => parseInt(s, 16))
  const light = r * .21 + g * .72 + b * .07
  if (light < 154) return color
  const rgb = Math.min(r,g,b) > 225 ? '1c293b' :
    [r,g,b].map(n => Math.round(n * 135 / light).toString(16).padStart(2, '0')).join('')
  return '#' + rgb + hex.slice(6)
}
function printInk(o) {
  const copy = { ...o, stroke: onPaper(o.stroke) }
  if (o.type === 'text' || !o.sw || o.stroke === 'none') copy.fill = onPaper(o.fill)
  if (o.effects?.dark) copy.effects = { ...o.effects, dark: false, white: true }
  if (o.plot?.lab) {
    const lab = o.plot.lab
    copy.plot = { ...o.plot, lab: { ...lab, color: onPaper(lab.color), fitColor: onPaper(lab.fitColor) } }
  }
  if (o.plot?.curves) copy.plot = { ...copy.plot, curves: o.plot.curves.map(c => ({ ...c, stroke: onPaper(c.stroke) })) }
  return copy
}

const layers = { full: '课堂版（含批注）', original: '原题版', notes: '仅批注' }
const multiple = scope => scope === 'pages' || scope === 'bookmarks'

function options(page, selection, hasMarks) {
  return '<div id="printOptions">' +
    '<div class="print-fields">' +
    '<label>导出范围<select id="printScope">' +
    '<option value="page">当前画布</option>' +
    '<option value="selection"' + (selection ? '' : ' disabled') + '>选中对象</option>' +
    '<option value="pages">多页 PDF</option>' +
    '<option value="bookmarks"' + (hasMarks ? '' : ' disabled') + '>书签分页 PDF</option>' +
    '</select></label>' +
    '<label>文件格式<select id="format"><option value="png">PNG 图片</option>' +
    '<option value="jpg">JPG 图片</option><option value="pdf">PDF 文档</option></select></label>' +
    '<label>导出内容<select id="printLayer">' +
    Object.entries(layers).map(([k,v]) => '<option value="' + k + '">' + v + '</option>').join('') +
    '</select></label><label>导出比例<select id="scale">' +
    [0.1, 0.25, 0.5, 1, 2, 3, 4].map(n =>
      '<option ' + (n === 1 ? 'selected' : '') + ' value="' + n + '">' + n + '×</option>').join('') +
    '</select></label></div>' +
    '<label id="printView">无限画布<select id="exportRange"><option value="view">当前视野</option>' +
    '<option value="all">全部内容</option></select></label>' +
    '<div class="print-flags"><label><input id="printWhite" type="checkbox">白底打印</label>' +
    '<label id="alphaLabel"><input type="checkbox" id="alpha">透明背景</label></div>' +
    '<div id="printBoards" hidden><label><input type="checkbox" id="printAll">全选' +
    '<span id="printCount"></span></label><div class="print-list"></div></div>' +
    '<div id="printCurrent">' + esc(page.name) + '</div>' +
    '<p id="printNote"></p><p id="dimension" role="status"></p></div>'
}

export function printDialog({ doc, page, selected, previewArea, W, H, modal, download }) {
  const selection = contentBounds(selected)
  const boards = doc.boards.map(b => b.id === page.id ? page : b)
  const hasMarks = boards.some(b => b.bookmarks?.length)
  const origins = new Map()
  const origin = b => {
    if (!origins.has(b)) origins.set(b, sourceOf(b))
    return origins.get(b)
  }
  const chosen = new Set(boards)
  let listed = '', jobs = [], running = false, previousLayer = 'full'
  modal('导出', options(page, selection, hasMarks), '导出', () => {
    if (!running && jobs.length && !submit.disabled) run()
    return false
  })
  const root = document.querySelector('#printOptions')
  const find = s => root.querySelector(s)
  const dialog = root.closest('dialog')
  const submit = dialog.querySelector('.primary')
  const scope = find('#printScope'), layer = find('#printLayer'), range = find('#exportRange')
  const format = find('#format'), white = find('#printWhite'), alpha = find('#alpha')
  const all = find('#printAll'), summary = find('#dimension'), list = find('.print-list')
  const open = () => dialog.open && root.isConnected

  function refreshList(marked) {
    const pages = marked ? boards.filter(b => b.bookmarks?.length) : boards
    if (listed !== scope.value) {
      listed = scope.value
      list.innerHTML = boards.map((b,i) => marked && !b.bookmarks?.length ? '' :
        '<label><input type="checkbox" value="' + i + '"' + (chosen.has(b) ? ' checked' : '') + '>' +
        '<small>' + (i+1) + '</small><span>' + esc(b.name) + '</span><small>' +
        (marked ? b.bookmarks.length + ' 枚书签' : origin(b) || '未设原题') + '</small></label>').join('')
      list.scrollTop = 0
    }
    const picked = pages.filter(b => chosen.has(b))
    all.indeterminate = !!picked.length && picked.length < pages.length
    all.checked = picked.length === pages.length
    find('#printCount').textContent = '已选 ' + picked.length + ' / ' + pages.length + ' 张画布'
    return picked
  }

  function settings({ board, mark }, render = false) {
    const subset = scope.value === 'selection'
    const entire = scope.value !== 'bookmarks' && !subset && board.infinite && range.value === 'all'
    // Keep the original and a transparent notes PNG aligned, even after a
    // question was deleted. The classroom version uses live objects only.
    const content = entire && contentBounds(board.lesson && layer.value !== 'full'
      ? board.objects.concat(board.lesson.objects) : board.objects)
    let rect, zoom = 1
    if (mark) {
      zoom = mark.zoom
      rect = { x: mark.x - W / (2 * zoom), y: mark.y - H / (2 * zoom), w: W / zoom, h: H / zoom }
    } else if (subset || content) rect = subset ? selection : content
    else {
      rect = previewArea(board)
      if (board.infinite) zoom = W / rect.w
    }
    const bg = layer.value === 'original' && board.lesson ? board.lesson.bg : rect.bg ?? board.bg
    const output = { ...rect, bg: white.checked ? '#ffffff' : bg, infinite: !!(board.infinite || subset || mark) }
    const requested = Number(find('#scale').value) * zoom
    const scale = output.infinite || multiple(scope.value) ? limitedScale(rect, requested) : requested
    if (render) {
      let objects = subset ? selected : objectsFor(board, layer.value)
      if (mark || (board.infinite && !content && !subset)) objects = visibleObjects({ objects }, rect)
      if (mark && !board.infinite) output.clip = { w: board.w, h: board.h }
      output.objects = white.checked ? objects.map(printInk) : objects
    }
    return { output, scale, limited: scale < requested, paper: mark ? { w: W, h: H } : output }
  }

  function update() {
    const multi = multiple(scope.value), marked = scope.value === 'bookmarks'
    const subset = scope.value === 'selection'
    if (multi) format.value = 'pdf'
    format.disabled = multi
    if (subset && !layer.disabled) {
      previousLayer = layer.value
      layer.value = 'full'
    } else if (!subset && layer.disabled) layer.value = previousLayer
    layer.disabled = subset
    find('#printBoards').hidden = !multi
    find('#printCurrent').hidden = multi
    find('#alphaLabel').hidden = format.value !== 'png'
    const picked = multi ? refreshList(marked) : [page]
    find('#printView').hidden = marked || subset || !picked.some(b => b.infinite)
    const count = marked ? picked.reduce((n,b) => n + b.bookmarks.length, 0) : picked.length
    const missing = layer.value !== 'full' && picked.find(b => !origin(b))
    let error = !count ? '请选择画布。' : count > 4096 ? '一次最多导出 4096 页，请分批导出。' :
      missing ? '「' + missing.name + '」缺少原题。请设定课前状态或锁定题图。' : ''
    jobs = []
    let label = count + ' 页位图 PDF' + (marked ? ' · 每个书签一页' : ' · 按画布顺序')
    if (!error) {
      jobs = marked ? picked.flatMap(board => board.bookmarks.map(mark => ({ board, mark }))) :
        picked.map(board => ({ board }))
      if (!multi) {
        const { output, scale, limited } = settings(jobs[0])
        error = validateSize(output, scale)
        label = '输出 ' + Math.max(1, Math.round(output.w * scale)) + ' × ' +
          Math.max(1, Math.round(output.h * scale)) + ' px' + (limited ? ' · 已等比缩小' : '') +
          (format.value === 'pdf' ? ' · 单页位图 PDF' : '')
      }
    }
    find('#printNote').textContent = error ? '' : layer.value === 'original' ?
      '优先使用课前状态。未设时只保留锁定题图和遮挡板。' :
      layer.value === 'notes' ? '仅保留课前状态后新增的对象。未设时排除锁定题图和遮挡板。' :
      subset ? '只导出选中对象，自动裁边。' : ''
    summary.textContent = error || label
    summary.classList.toggle('print-error', !!error)
    submit.disabled = !!error
  }

  root.onchange = ({ target }) => {
    if (target === white && white.checked) alpha.checked = false
    if (target === alpha && alpha.checked) white.checked = false
    const check = input => {
      const board = boards[Number(input.value)]
      if (input.checked) chosen.add(board)
      else chosen.delete(board)
    }
    if (target === all) for (const input of list.querySelectorAll('input')) {
      input.checked = all.checked
      check(input)
    }
    else if (list.contains(target)) check(target)
    update()
  }

  async function run() {
    running = true
    root.inert = submit.disabled = true
    const type = format.value, mode = scope.value
    const name = (multiple(mode) ? doc.name : page.name) +
      (mode === 'selection' ? '-选区' : mode === 'bookmarks' ? '-书签' : '') +
      (layer.value === 'full' ? '' : '-' + layers[layer.value])
    const render = (ctx, output) => {
      ctx.translate(-output.x, -output.y)
      // A zoomed-out bookmark may include the desktop outside a finite
      // sheet. Match the editor's clip so off-page answers stay hidden.
      if (output.clip) {
        ctx.beginPath()
        ctx.rect(0, 0, output.clip.w, output.clip.h)
        ctx.clip()
      }
      return renderExport(ctx, output, doc.assets)
    }
    const next = i => {
      if (!open()) throw new Error('已取消导出')
      summary.textContent = '正在导出 ' + (i+1) + ' / ' + jobs.length + ' 页…'
      return settings(jobs[i], true)
    }
    try {
      let blob
      if (type === 'pdf') {
        const titles = jobs.map(({ board, mark }) => mark ? board.name + ' · ' + mark.name : board.name)
        blob = await exportPDF(titles, next, render)
      } else {
        const { output, scale } = next(0)
        blob = await exportImage(output, type, scale, alpha.checked, render)
      }
      if (open()) {
        download(blob, name + '.' + type)
        dialog.close()
      }
    } catch (e) {
      if (open()) {
        summary.classList.add('print-error')
        summary.textContent = e.message
      }
    } finally {
      invalidateTiles()
      root.inert = submit.disabled = running = false
    }
  }
  // Release references to the old project when a dialog closes. The shell
  // itself is reused for rename and other commands.
  dialog.addEventListener('close', function release() {
    if (open()) return
    dialog.removeEventListener('close', release)
    if (root.isConnected) root.closest('form').remove()
  })
  update()
}
