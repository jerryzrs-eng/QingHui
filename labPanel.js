import { icon, esc } from './ui.js'
import { drawAxes } from './curveAxes.js'
import { drawLab } from './labPaint.js'
import { cachedFit } from './labFit.js'
import { labPlot } from './labData.js'
import { labNumber, maxRows, parseLab } from './labParse.js'

const models = [
  ['none', '散点', 'M5 18h.1 M9 12h.1 M15 14h.1 M19 6h.1'],
  ['manual', '手绘', 'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4 M13 20h8'],
  ['line', '直线', 'M3 18L21 6'],
  ['origin', '过原点', 'M4 4v16h16 M4 20L20 4'],
  ['quadratic', '二次', 'M3 4Q12 35 21 4'],
  ['inverse', '反比例', 'M5 3C6 17 8 18 21 19'],
  ['sine', '正弦', 'M2 12Q7 -3 12 12T22 12'],
]
const palette = dark => dark
  ? ['#58b6ff', '#ffd05b', '#ff7679', '#45dfaa', '#c3a0ff', '#ffffff']
  : ['#1469c6', '#dc581b', '#c8214e', '#00815d', '#8240cc', '#202b39']
const example = {
  labels: { xName: 't', xUnit: 's', yName: 'v', yUnit: 'm/s' },
  points: [[0, .4], [1, 1.6], [2, 2.6], [3, 4.1], [4, 5], [5, 6.4]],
}
const keyNames = ['xName', 'xUnit', 'yName', 'yUnit']
function axis(key, label) {
  const field = (suffix, title, placeholder, limit) =>
    '<input data-lab-key="' + key + suffix + '" maxlength="' + limit + '" aria-label="' +
    label + title + '" placeholder="' + placeholder + '" spellcheck="false">'
  return '<div><span>' + label + '</span><div>' +
    field('Name','名称',key,8) + '/' + field('Unit','单位','单位',12) + '</div></div>'
}
function row([x = '', y = ''], i) {
  const input = (key, value, axis) =>
    '<input data-col="' + key + '" aria-label="第 ' + (i+1) + ' 行' + axis +
    '" inputmode="decimal" autocomplete="off" spellcheck="false" value="' + esc(value) + '">'
  return '<div class="lab-row"><span>' + (i+1) + '</span>' +
    input('x',x,'横轴') + input('y',y,'纵轴') +
    button('remove', 'X', '', '删除第 ' + (i+1) + ' 行') + '</div>'
}
function button(id, glyph, label, title = label) {
  return '<button type="button" data-lab="' + id + '" title="' + title + '" aria-label="' + title + '">' +
    (glyph ? icon(glyph, 19) : '') + label + '</button>'
}
function ink(key, label) {
  return '<button type="button" data-lab="' + key + '" aria-expanded="false" title="' + label +
    '颜色" aria-label="' + label + '颜色"><b></b><span>' + label + '</span>' + icon('ChevronDown', 15) + '</button>'
}
function shell(owner) {
  const editing = !!owner?.plot.lab
  const ticks = (key, label) => '<button type="button" data-lab="' + key + '"><b>' + icon('Check',15) + '</b>' +
    label + '</button>'
  const fits = models.map(([key, label, path]) =>
    '<button data-fit="' + key + '" type="button"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24">' +
    '<path d="' + path + '"/></svg>' + label + '</button>').join('')
  return '<div class="lab-panel" tabindex="-1" autofocus><div class="lab-heading">' + icon('ChartScatter',23) +
    '<h2 id="labTitle">实验数据</h2><span class="lab-count"></span><div class="grow"></div>' +
    button('example', 'LayoutTemplate', '示例') + button('paste', 'Clipboard', '粘贴两列') + '</div>' +
    '<div class="lab-content"><div class="lab-data">' +
    '<div class="lab-axes">' + axis('x','横轴') + axis('y','纵轴') + '</div>' +
    '<div class="lab-grid"></div><div class="lab-rows">' +
    button('add', 'Plus', '添加一行') + '<div class="grow"></div>' +
    button('undo', 'Undo2', '', '撤销表格操作') + button('clear', 'Trash2', '清空') + '</div></div>' +
    '<div class="lab-paste" hidden><label for="labPaste">粘贴两列数据</label>' +
    '<textarea id="labPaste" spellcheck="false" placeholder="t/s&#9;v/(m/s)&#10;0&#9;0.4&#10;1&#9;1.6"></textarea>' +
    '<span>用制表符、逗号或空格分列。首行可含轴名和单位。</span><div>' +
    button('back','','返回') + button('pasteApply','','填入表格') + '</div></div>' +
    '<div class="lab-chart"><div class="lab-switches"><div class="lab-colors">' +
    ink('color','散点') + ink('fitColor','拟合线') + '<div class="lab-palette" hidden></div></div>' +
    '<div class="grow"></div>' + ticks('connect','连线') + ticks('equation','方程') +
    (owner ? ticks('autoRange','自动范围') : '') + '</div>' +
    '<div class="lab-preview"><canvas aria-label="实验数据预览"></canvas>' +
    '<div class="lab-empty">' + icon('ChartScatter', 42) + '输入数据后预览</div></div>' +
    '<div class="lab-fits" role="group" aria-label="拟合方式">' + fits + '</div></div></div>' +
    '<div class="lab-bottom">' + (editing ? button('delete','Trash2','移除数据') : '') +
    '<span class="lab-status" role="status"></span>' + button('cancel','','取消') +
    button('apply','', editing ? '应用' : '插入') + button('confirm','', '确认移除') + '</div></div>'
}

function paint(canvas, plot, dark, fit) {
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (w < 75 || h < 75) return
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const width = Math.round(w*dpr), height = Math.round(h*dpr)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr,0,0,dpr,0,0)
  ctx.clearRect(0,0,w,h)
  if (!plot) return
  const inset = Math.min(26, Math.round(Math.min(w,h) * .08))
  const axes = { type:'fnAxes', w:w-2*inset, h:h-2*inset, x:0, y:0, angle:0,
    stroke:dark ? '#e6eef9' : '#293c52', sw:1.8, dash:'solid', fill:'none', plot }
  ctx.save()
  ctx.translate(inset,inset)
  drawAxes(ctx,axes)
  drawLab(ctx,axes,fit)
  ctx.restore()
}

export function openLab(dialog, { owner, dark, apply }) {
  const existing = owner?.plot.lab
  const colors = palette(dark)
  let lab = existing ? structuredClone(existing) : {
    points: [], kind: 'none', connect: false, equation: false, color: colors[0], fitColor: colors[1],
    xName:'x', xUnit:'', yName:'y', yUnit:'',
  }
  if (owner && !existing) {
    for (const axis of ['x','y']) {
      const [name, ...unit] = (owner.plot[axis+'Label'] || '').split('/')
      if (name.trim() && name.trim().length <= 8) lab[axis+'Name'] = name.trim()
      const value = unit.join('/').trim().replace(/^\((.+)\)$/, '$1')
      if (value.length <= 12) lab[axis+'Unit'] = value
    }
  }
  let auto = !owner || (!existing && !owner.plot.curves?.length)
  let plot, fit, next, raf, confirm = false, backup, colorKey
  dialog.innerHTML = shell(owner)
  dialog.classList.add('lab-modal')
  dialog.setAttribute('aria-labelledby','labTitle')
  const panel = dialog.firstElementChild
  const find = selector => panel.querySelector(selector)
  const btn = key => find('[data-lab="' + key + '"]')
  const names = Object.fromEntries(keyNames.map(key => [key, find('[data-lab-key="' + key + '"]')]))
  const grid = find('.lab-grid'), canvas = find('canvas'), note = find('.lab-status')
  const paste = find('.lab-paste'), field = find('#labPaste'), tones = find('.lab-palette')
  const save = btn('apply'), remove = btn('confirm')
  save.className = 'primary'
  remove.className = 'primary destructive'
  find('.lab-preview').classList.toggle('dark', dark)
  const open = () => dialog.open && panel.isConnected
  const rows = () => Array.from(grid.children, r => [r.children[1].value, r.children[2].value])
  const labels = () => Object.fromEntries(keyNames.map(k => [k, names[k].value.trim()]))
  function message(text, invalid = false) {
    note.textContent = text
    note.classList.toggle('invalid',invalid)
  }
  function draw() {
    if (open()) paint(canvas, plot, dark, fit)
  }
  function controls() {
    for (const button of panel.querySelectorAll('[data-fit]'))
      button.setAttribute('aria-pressed',button.dataset.fit === lab.kind)
    btn('connect').setAttribute('aria-pressed',lab.connect)
    btn('equation').setAttribute('aria-pressed',lab.equation && lab.kind !== 'none')
    btn('equation').disabled = lab.kind === 'none'
    btn('autoRange')?.setAttribute('aria-pressed',auto)
    for (const key of ['color','fitColor']) btn(key).style.setProperty('--sample',lab[key])
    btn('add').disabled = grid.children.length >= maxRows
    btn('undo').disabled = !backup
    btn('paste').setAttribute('aria-pressed',!paste.hidden)
    save.hidden = confirm
    remove.hidden = !confirm
    if (btn('delete')) btn('delete').hidden = confirm || !paste.hidden
    save.disabled = !next || !paste.hidden
    btn('cancel').textContent = confirm ? '返回' : '取消'
    btn('cancel').setAttribute('aria-label',btn('cancel').title = btn('cancel').textContent)
  }
  function update() {
    confirm = false
    next = plot = fit = null
    let problem
    const points = []
    for (const [i, r] of Array.from(grid.children).entries()) {
      const x = r.children[1], y = r.children[2]
      x.removeAttribute('aria-invalid')
      y.removeAttribute('aria-invalid')
      if (!x.value.trim() && !y.value.trim()) continue
      let cell = x
      try {
        const a = labNumber(x.value,i+1,0)
        cell = y
        points.push([a,labNumber(y.value,i+1,1)])
      } catch (e) {
        cell.setAttribute('aria-invalid','true')
        problem ||= e.message
      }
    }
    find('.lab-count').textContent = points.length + ' 组'
    find('.lab-empty').hidden = !!points.length
    const data = { ...lab, points, ...labels() }
    let info = ''
    if (points.length) {
      try {
        if (!data.xName || !data.yName) throw Error('请填写横轴和纵轴名称')
        plot = labPlot(data, owner, auto)
        fit = cachedFit(plot.lab)
        if (!problem) next = data
        const outside = points.filter(([x,y]) => x < plot.xMin || x > plot.xMax || y < plot.yMin || y > plot.yMax)
        if (outside.length) info = outside.length + ' 个点在坐标范围外，可开启自动范围'
        else if (data.kind === 'manual' && !data.manual) info = '确认后在图上拖出一条拟合线'
        else if (data.equation && Number.isFinite(fit?.r2)) info = 'R² = ' + +fit.r2.toPrecision(5)
      } catch (e) {
        problem ||= e.message
        // A failed fit must not hide the valid observations.
        fit = null
        try {
          const fallback = { ...data, kind:'none', equation:false, xName:data.xName || 'x', yName:data.yName || 'y' }
          plot = labPlot(fallback, owner, auto)
        } catch { /* The axis range itself is invalid. Keep the first error. */ }
      }
    } else if (data.kind !== 'none') info = '请先输入实验数据'
    controls()
    message(problem || info, !!problem)
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(draw)
  }
  function load(points, fields, focus) {
    if (fields) for (const k of keyNames) names[k].value = fields[k]
    const source = points.length ? points : Array.from({length:6}, () => [])
    grid.innerHTML = source.map(row).join('')
    grid.scrollTop = 0
    if (focus != null) {
      const cell = grid.children[focus]?.children[1]
      cell?.focus({preventScroll:true})
      cell?.scrollIntoView({block:'nearest'})
    }
    update()
  }
  function remember() {
    backup = { points:rows(), labels:labels(), options:{ ...lab }, auto }
  }
  function togglePaste(show) {
    paste.hidden = !show
    find('.lab-data').hidden = show
    if (show) {
      confirm = false
      field.value = ''
      controls()
      message('')
      field.focus()
    } else update()
  }
  function importData(text, from = 0) {
    try {
      const { points, labels: fields } = parseLab(text)
      if (fields) from = 0
      const data = from ? rows() : []
      if (points.length + from > maxRows) throw Error('最多输入 512 组数据')
      data.splice(from, points.length, ...points)
      remember()
      paste.hidden = true
      find('.lab-data').hidden = false
      load(data, fields, from || null)
    } catch (e) { message(e.message, true) }
  }
  function showColors(key) {
    if (colorKey) btn(colorKey).setAttribute('aria-expanded','false')
    colorKey = colorKey === key ? null : key
    tones.hidden = !colorKey
    if (!colorKey) return
    btn(key).setAttribute('aria-expanded','true')
    tones.innerHTML = colors.map((c,i) =>
      '<button type="button" aria-label="' + ['蓝','橙','红','绿','紫',dark ? '白' : '黑'][i] +
      '色" data-ink="' + c + '" style="--sample:' + c + '" aria-pressed="' +
      (c === lab[key]) + '"><b></b></button>').join('')
  }
  panel.onpaste = e => {
    const text = e.clipboardData.getData('text/plain')
    if (!text || !paste.hidden || e.target.dataset.labKey) return
    if (e.target.dataset.col && !/[\t,，;；\r\n]|\S\s+\S/.test(text.replace(/[\r\n]+$/, ''))) return
    e.preventDefault()
    const r = e.target.closest('.lab-row')
    importData(text, r ? Array.prototype.indexOf.call(grid.children,r) : 0)
  }
  panel.oninput = e => {
    if (e.target === field) message('')
    else update()
  }
  panel.onkeydown = e => {
    if (e.isComposing) return
    if (e.key === 'Escape' && (colorKey || !paste.hidden || confirm)) {
      e.preventDefault()
      if (colorKey) showColors()
      else if (!paste.hidden) togglePaste(false)
      else update()
    }
    if (e.key !== 'Enter') return
    if (e.ctrlKey) {
      e.preventDefault()
      return (paste.hidden ? save : btn('pasteApply')).click()
    }
    const row = e.target.closest('.lab-row')
    if (!row || !e.target.dataset.col) return
    e.preventDefault()
    if (e.target.dataset.col === 'x') row.children[2].select()
    else if (row.nextElementSibling) row.nextElementSibling.children[1].select()
    else btn('add').click()
  }
  panel.onclick = e => {
    const target = e.target.closest('button')
    if (colorKey && !target?.dataset.ink) {
      const same = colorKey === target?.dataset.lab
      showColors()
      if (same) return
    }
    if (!target || target.disabled) return
    const { lab: action, fit: type, ink: color } = target.dataset
    if (action === 'cancel') {
      if (confirm) return update()
      return dialog.close()
    }
    if (action === 'apply' || action === 'confirm') {
      try {
        if (confirm) apply(null)
        else if (next) apply(next, auto)
        else return
        dialog.close()
      } catch (e) { message(e.message,true) }
      return
    }
    if (action === 'delete') {
      confirm = true
      controls()
      message('移除本组实验数据？坐标轴与其他曲线会保留。')
      return
    }
    if (action === 'paste') return togglePaste(paste.hidden)
    if (action === 'back') return togglePaste(false)
    if (action === 'pasteApply') return importData(field.value)
    if (action === 'example' || action === 'clear') {
      remember()
      paste.hidden = true
      find('.lab-data').hidden = false
      if (action === 'clear') return load([])
      lab = { ...lab, kind:'none', connect:false, equation:false }
      auto = true
      return load(example.points, example.labels)
    }
    if (action === 'undo' && backup) {
      const before = backup
      backup = null
      lab = before.options
      auto = before.auto
      return load(before.points,before.labels)
    }
    if (action === 'add') {
      const i = grid.children.length
      grid.insertAdjacentHTML('beforeend', row([],i))
      const cell = grid.lastElementChild.children[1]
      cell.focus()
      cell.scrollIntoView({block:'nearest'})
    }
    if (action === 'remove') {
      remember()
      const data = rows()
      const i = Array.prototype.indexOf.call(grid.children,target.closest('.lab-row'))
      data.splice(i,1)
      return load(data.length ? data : [[]], null, Math.min(i, data.length-1))
    }
    if (action === 'color' || action === 'fitColor') return showColors(action)
    if (color && colorKey) {
      lab[colorKey] = color
      showColors()
    }
    if (type) lab.kind = type
    if (action === 'connect' || action === 'equation') lab[action] = !lab[action]
    if (action === 'autoRange') auto = !auto
    update()
  }
  const observer = new ResizeObserver(draw)
  dialog.addEventListener('close', function release() {
    if (open()) return
    dialog.removeEventListener('close',release)
    observer.disconnect()
    cancelAnimationFrame(raf)
    canvas.width = canvas.height = 0
    panel.remove()
    if (!dialog.querySelector('.lab-panel')) {
      dialog.classList.remove('lab-modal')
      if (dialog.getAttribute('aria-labelledby') === 'labTitle') dialog.removeAttribute('aria-labelledby')
    }
  })
  load(lab.points,lab)
  dialog.showModal()
  observer.observe(canvas)
}
