import { curvePresets, curveBounds } from './curves.js'
import { graphCurve, editGraphCurve, insertGraphCurve, maxPieces } from './plot.js'
import { drawShape } from './shapes.js'
import { icon, esc } from './ui.js'

const presets = curvePresets.filter(spec => spec.type !== 'fnHyperbola')
const preset = type => presets.find(spec => spec.type === type)
const round = x => +x.toPrecision(12)

// At the initial jump, y is defined by the horizontal leg on the right.
function initialPieces({ xMin, xMax, yMin, yMax }) {
  const mid = round((xMin + xMax) / 2)
  const center = (yMin + yMax) / 2
  const a = +Math.min(1, (yMax - yMin) / (xMax - xMin) * .7).toPrecision(1)
  const intercept = n => +Math.max(-10000, Math.min(10000, n)).toPrecision(3)
  return [
    { type: 'fnLinear', plot: { start: xMin, end: mid, leftEnd: 'solid', rightEnd: 'open',
      a, b: intercept(center - mid * a) } },
    { type: 'fnLinear', plot: { start: mid, end: xMax, leftEnd: 'solid', rightEnd: 'solid',
      a: 0, b: intercept(center + (yMax - yMin) / 6) } },
  ]
}

function field(key, label, value, end) {
  const input = '<input type="number" step="any" aria-label="' + label + '" data-piece-key="' + key +
    '" value="' + (Number.isFinite(value) ? value : '') + '">'
  const step = (amount, title, glyph) => '<button type="button" data-step="' + amount +
    '" aria-label="' + title + label + '">' + icon(glyph, 17) + '</button>'
  const toggle = end && '<button type="button" data-piece-end="' + (key === 'start' ? 'leftEnd' : 'rightEnd') +
    '" aria-label="' + label + '实心" title="' + label + '空心或实心" aria-pressed="' + (end === 'solid') +
    '"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="6"/></svg></button>'
  return '<div class="piece-field"><span>' + label + '</span><div>' +
    (toggle ? input + toggle : step(-1, '减小', 'Minus') + input + step(1, '增大', 'Plus')) + '</div></div>'
}

function row({ type, plot }, i, count) {
  const spec = preset(type)
  const formula = esc(spec.formula).replace(/\^\((.+)\)/, '<sup>$1</sup>').replace('logᵦ', 'log<sub>b</sub>')
  return '<div class="piece-row" data-index="' + i + '" role="group" aria-label="第 ' + (i + 1) + ' 段">' +
    '<div class="piece-title"><b>' + (i + 1) + '</b><select data-piece-type aria-label="第 ' + (i + 1) + ' 段函数">' +
    presets.map(s => '<option value="' + s.type + '"' + (s === spec ? ' selected' : '') + '>' + s.name + '</option>').join('') +
    '</select><span>' + formula + '</span>' +
    '<button type="button" data-piece="delete" title="删除本段" aria-label="删除本段"' +
    (count === 1 ? ' disabled' : '') + '>' + icon('Trash2') + '</button></div>' +
    field('start', '起点', plot.start, plot.leftEnd) + field('end', '终点', plot.end, plot.rightEnd) +
    spec.coeffs.map(({ key, label }) => field(key, label, plot[key])).join('') + '</div>'
}

// Show the same clipped curves, endpoint masks and transforms as the final drawing.
// The preview is isolated from the actual board, its history and its eraser masks.
function preview(canvas, plot, index) {
  const width = canvas.clientWidth, height = canvas.clientHeight
  if (width < 70 || height < 70) return
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const w = Math.round(width * dpr), h = Math.round(height * dpr)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const css = getComputedStyle(canvas)
  const { transform, plot: { pieces } } = plot.curves[index]
  const curve = { type: 'fnPiecewise', plot: { pieces }, transform,
    stroke: css.getPropertyValue('--blue').trim(), sw: 3, dash: 'solid' }
  const graph = { x: 0, y: 0, w: width - 48, h: height - 48, angle: 0, type: 'fnAxes', sw: 1.8,
    stroke: css.getPropertyValue('--sub').trim(), fill: 'none', dash: 'solid',
    plot: { ...plot, curves: [curve], ticks: true, numbers: true } }
  ctx.translate(24, 24)
  drawShape(ctx, graph)
  return !!curveBounds(graphCurve(graph, 0))
}

export function openPiecewise(dialog, owner, index, stroke, apply) {
  const editing = index >= 0
  const pieces = editing ? structuredClone(owner.plot.curves[index].plot.pieces) : initialPieces(owner.plot)
  const at = editing ? index : owner.plot.curves?.length ?? 0
  dialog.innerHTML = '<div class="piece-panel">' +
    '<div class="piece-heading">' + icon('ChartSpline', 23) + '<h2 id="pieceTitle">分段函数</h2>' +
    '<span></span><button type="button" data-piece="add">' + icon('Plus', 20) + '添加一段</button></div>' +
    '<div class="piece-preview"><canvas aria-label="分段函数预览"></canvas></div>' +
    '<div class="piece-list"></div><div class="piece-actions"><span role="status"></span>' +
    '<button type="button" data-piece="cancel">取消</button><button type="button" class="primary" data-piece="apply">' +
    (editing ? '应用' : '插入') + '</button></div></div>'
  dialog.classList.add('piece-modal')
  dialog.setAttribute('aria-labelledby', 'pieceTitle')
  const panel = dialog.firstElementChild
  const list = panel.querySelector('.piece-list')
  const canvas = panel.querySelector('canvas')
  const note = panel.querySelector('[role=status]')
  const save = panel.querySelector('[data-piece=apply]')
  const add = panel.querySelector('[data-piece=add]')
  let next, raf
  function draw() {
    if (!next) return
    const visible = preview(canvas, next, at)
    note.textContent = visible === false ? '当前视野没有图线，可调整参数或坐标范围' :
      next.curves[at].transform ? '按原公式输入，预览包含平移与缩放' : ''
  }
  function update() {
    cancelAnimationFrame(raf)
    try {
      next = editing ? editGraphCurve(owner.plot, index, { pieces }) :
        insertGraphCurve(owner.plot, { type: 'fnPiecewise', stroke, sw: 3, dash: 'solid', plot: { pieces } })
      note.textContent = ''
      raf = requestAnimationFrame(draw)
    } catch (error) {
      next = null
      note.textContent = error.message
    }
    save.disabled = !next
    add.disabled = !next || pieces.length >= maxPieces
    note.classList.toggle('invalid', !next)
  }
  function render(focus) {
    panel.querySelector('.piece-heading span').textContent = pieces.length + ' 段'
    list.innerHTML = pieces.map((part, i) => row(part, i, pieces.length)).join('')
    if (focus != null) list.children[focus]?.scrollIntoView({ block: 'nearest' })
    update()
  }

  list.oninput = e => {
    const el = e.target, i = +el.closest('.piece-row').dataset.index
    const { plot } = pieces[i]
    if (el.matches('select')) {
      const { start, end, leftEnd, rightEnd } = plot
      const coeffs = preset(el.value).coeffs.map(c => [c.key, c.default])
      pieces[i] = { type: el.value, plot: { start, end, leftEnd, rightEnd, ...Object.fromEntries(coeffs) } }
      render(i)
      list.children[i].querySelector('select').focus({ preventScroll: true })
      return
    }
    if (el.dataset.pieceKey) {
      plot[el.dataset.pieceKey] = el.valueAsNumber
      update()
    }
  }
  panel.onclick = e => {
    const btn = e.target.closest('button')
    if (!btn || btn.disabled) return
    if (btn.dataset.piece === 'cancel') return dialog.close()
    if (btn === save && next) {
      dialog.close()
      apply(next)
      return
    }
    if (btn === add) {
      const last = pieces.at(-1)
      const copy = structuredClone(last)
      // Use available space beyond the last interval, or split that interval
      // in two without changing its formula or the outer endpoint choices.
      if (last.plot.end < owner.plot.xMax) {
        copy.plot.start = last.plot.end
        copy.plot.leftEnd = last.plot.rightEnd === 'solid' ? 'open' : 'solid'
        copy.plot.end = owner.plot.xMax
        copy.plot.rightEnd = 'solid'
      } else {
        copy.plot.start = last.plot.end = round((last.plot.start + last.plot.end) / 2)
        last.plot.rightEnd = 'open'
        copy.plot.leftEnd = 'solid'
      }
      pieces.push(copy)
      return render(pieces.length - 1)
    }
    const i = +btn.closest('.piece-row').dataset.index
    if (btn.dataset.piece === 'delete') {
      pieces.splice(i, 1)
      return render(Math.min(i, pieces.length - 1))
    }
    const { plot, type } = pieces[i]
    const end = btn.dataset.pieceEnd
    if (end) {
      plot[end] = plot[end] === 'solid' ? 'open' : 'solid'
      // A shared boundary may be included by either side but not by both.
      const left = end === 'leftEnd'
      const neighbor = pieces[i + (left ? -1 : 1)]?.plot
      if (plot[end] === 'solid' && neighbor && plot[left ? 'start' : 'end'] === neighbor[left ? 'end' : 'start'])
        neighbor[left ? 'rightEnd' : 'leftEnd'] = 'open'
      return render(i)
    }
    if (btn.dataset.step) {
      const input = btn.parentNode.querySelector('input')
      const key = input.dataset.pieceKey
      const { step, min, max } = preset(type).coeffs.find(c => c.key === key)
      const delta = +btn.dataset.step * (key === 'n' ? 1 : step)
      let v = round((plot[key] || 0) + delta)
      if ((!v && (key === 'w' || key === 'a' && type !== 'fnLinear')) ||
          (v === 1 && key === 'b' && ['fnLog','fnExp'].includes(type))) v = round(v + delta)
      input.value = plot[key] = Math.min(max, Math.max(min, v))
      update()
    }
  }
  panel.onkeydown = e => {
    if (e.key === 'Enter' && e.target.matches('input') && !e.isComposing) save.click()
  }
  const observer = new ResizeObserver(draw)
  dialog.addEventListener('close', function release() {
    // A close event may arrive after another editor has reused this dialog.
    if (panel.isConnected && dialog.open) return
    dialog.removeEventListener('close', release)
    observer.disconnect()
    cancelAnimationFrame(raf)
    canvas.width = canvas.height = 0
    panel.remove()
    if (!dialog.querySelector('.piece-panel')) {
      dialog.classList.remove('piece-modal')
      if (dialog.getAttribute('aria-labelledby') === 'pieceTitle') dialog.removeAttribute('aria-labelledby')
    }
  })
  render()
  dialog.showModal()
  observer.observe(canvas)
}
