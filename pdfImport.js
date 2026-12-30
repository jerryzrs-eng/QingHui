import { esc, icon } from './ui.js'
import { blank, clamp, make, uid } from './model.js'
import { pageContent } from './lesson.js'

// A single native document and at most one rendered page are held at a time.
// The file itself stays on disk. Never persist the path or a whole exam for
// a clipped question. Discard replies to a cancelled request.
let serial = 0, previousSession
const whole = [0, 0, 10000, 10000]
function pdfSession(web) {
  let pending
  const fail = message => {
    pending?.reject(new Error(message))
    pending = null
  }
  const message = ({ data }) => {
    if (typeof data !== 'string' || !data.startsWith('pdf:')) return
    const [, kind, id, count] = data.split(':')
    if (!pending || +id !== pending.id) return
    if (kind !== 'ready' || !Number.isInteger(+count) || +count < 1)
      return fail('无法读取 PDF，请检查文件是否损坏或需要密码。')
    pending.resolve(+count)
    pending = null
  }
  const receive = e => {
    const buffer = e.getBuffer()
    try {
      if (!pending || e.additionalData?.pdf !== pending.id) return
      pending.resolve(new Blob([buffer], { type: 'image/png' }))
      pending = null
    } catch {
      fail('无法读取页面，请缩小范围重试。')
    } finally {
      web.releaseBuffer(buffer)
    }
  }
  web.addEventListener('message', message)
  web.addEventListener('sharedbufferreceived', receive)
  function send(file, args) {
    return new Promise((resolve, reject) => {
      const id = ++serial
      pending = { id, resolve, reject }
      try {
        if (file) web.postMessageWithAdditionalObjects('pdf:open:' + id, [file])
        else web.postMessage(['pdf', 'render', id, ...args].join(':'))
      } catch {
        fail('请从本机磁盘选择 PDF，或更新 WebView2 后重试。')
      }
    })
  }
  return {
    open: file => send(file),
    render: (n, side, rect = whole) => send(null, [n - 1, side, ...rect]),
    close() {
      fail('已取消导入')
      web.removeEventListener('message', message)
      web.removeEventListener('sharedbufferreceived', receive)
      web.postMessage('pdf:close')
    },
  }
}

// Build a bounded plan before rasterizing anything, even for input like 1-9999999.
function pageNumbers(input, count, remaining) {
  const pages = new Set()
  for (const token of input.trim().split(/[,，、]/)) {
    const match = /^\s*(\d+)(?:\s*[-–—至]\s*(\d+))?\s*$/.exec(token)
    if (!match) throw Error('页码示例　1, 3-5')
    const first = +match[1], last = +(match[2] || first)
    if (first < 1 || last < first || last > count) throw Error('请输入 1 到 ' + count + ' 之间的递增页码')
    for (let i = first; i <= last; i++) {
      pages.add(i)
      if (pages.size > remaining) throw Error('画布剩余容量不足')
      if (pages.size > 40) throw Error('单次最多导入 40 页，请分批选择')
    }
  }
  return [...pages].sort((a,b) => a - b)
}

function clipTool(surface, changed) {
  const frame = surface.querySelector('.pdf-box')
  let bounds, drag
  // Do not let Edge classify a fast selection as a fling and discard
  // the teacher's first tap on Insert immediately afterwards.
  surface.addEventListener('touchstart', e => {
    if (e.cancelable && surface.classList.contains('clipping')) e.preventDefault()
  }, { passive: false })
  function draw(next) {
    bounds = next
    frame.hidden = !bounds
    if (bounds) {
      const [x, y, w, h] = bounds.map(n => n / 100 + '%')
      Object.assign(frame.style, { left: x, top: y, width: w, height: h })
    }
    changed(bounds)
  }
  function pos(e) {
    const r = surface.getBoundingClientRect()
    return [Math.round((e.clientX - r.left) / r.width * 10000),
      Math.round((e.clientY - r.top) / r.height * 10000)]
  }
  surface.onpointerdown = e => {
    if (e.button || drag || !surface.classList.contains('clipping')) return
    e.preventDefault()
    surface.setPointerCapture(e.pointerId)
    const [x,y] = pos(e)
    const corner = e.target.dataset.corner
    let anchor = [x,y]
    if (corner) {
      const [l,t,w,h] = bounds
      anchor = [corner.includes('w') ? l+w : l, corner.includes('n') ? t+h : t]
    }
    drag = { id: e.pointerId, before: bounds, anchor, move: e.target === frame }
  }
  surface.onpointermove = e => {
    if (e.pointerId !== drag?.id) return
    const [x,y] = pos(e), [u,v] = drag.anchor
    if (drag.move) {
      const [l,t,w,h] = drag.before
      return draw([clamp(l+x-u, 0, 10000-w), clamp(t+y-v, 0, 10000-h), w, h])
    }
    const a = clamp(x, 0, 10000), b = clamp(y, 0, 10000)
    draw([Math.min(u,a), Math.min(v,b), Math.abs(a-u), Math.abs(b-v)])
  }
  surface.onpointerup = e => {
    if (e.pointerId !== drag?.id) return
    if (!bounds || bounds[2] < 100 || bounds[3] < 100) draw(drag.before)
    drag = null
  }
  surface.onlostpointercapture = e => {
    if (e.pointerId !== drag?.id) return
    draw(drag.before)
    drag = null
  }
  return () => { drag = null; draw(null) }
}

function asDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('题图保存失败'))
    reader.readAsDataURL(blob)
  })
}

// Plain exam pages compress well as PNG. Re-encode photographic scans once,
// freeing the scratch bitmap immediately, before proceeding to the next page.
async function encode(blob) {
  const bitmap = await createImageBitmap(blob)
  const { width, height } = bitmap
  const canvas = document.createElement('canvas')
  try {
    if (blob.size > 1024 * 1024) {
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { alpha: false })
      ctx.fillStyle = 'white'
      ctx.fillRect(0,0,width,height)
      ctx.drawImage(bitmap,0,0)
      const jpg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94))
      if (jpg && jpg.size < blob.size) blob = jpg
    }
    return { width, height, url: await asDataUrl(blob) }
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0
  }
}

function imageAt(name, src, w, h, area, full) {
  const scale = Math.min(area.w / w, area.h / h) * (full ? 1 : .78)
  const width = w * scale, height = h * scale
  return make('image', area.x + (area.w - width)/2, area.y + (area.h - height)*(full ? .5 : .25),
    width, height, { name, src, locked: true })
}

function button(id, symbol, label, text = '') {
  return '<button type="button" data-pdf="' + id + '" title="' + label + '" aria-label="' + label + '">' +
    icon(symbol, 20) + text + '</button>'
}
function shell(file) {
  return '<div class="pdf-head">' + icon('FileDown',22) + '<h2>导入 PDF</h2><span>' + esc(file.name) +
    '</span>' + button('cancel','X','关闭') + '</div>' +
    '<div class="pdf-body"><div class="pdf-view"><div class="pdf-preview">' +
    '<div class="pdf-paper" hidden><img alt="试卷预览" draggable="false"><div class="pdf-box" hidden>' +
    ['nw','ne','sw','se'].map(c => '<div data-corner="' + c + '"></div>').join('') + '</div></div>' +
    '<div class="pdf-loading" role="status">正在打开…</div></div>' +
    '<div class="pdf-controls">' + button('prev','ChevronLeft','上一页') +
    '<input id="pdfPage" type="number" min="1" value="1" aria-label="预览页码"><span id="pdfTotal"></span>' +
    button('next','ChevronRight','下一页') + '<i></i>' + button('reset','RefreshCw','重新框选') +
    '</div></div><div class="pdf-options"><div class="pdf-modes">' +
    button('clip','Crop','框选题目','框选题目') + button('pages','Files','按页导入','按页导入') +
    '</div><div id="pdfClip"><p>在左侧拖框选题，拖动四角微调。</p>' +
    '<label>插入位置<select id="pdfTarget"><option value="current">当前画布</option>' +
    '<option value="new">新建画布</option></select></label>' +
    '<label class="pdf-dark"><input type="checkbox" id="pdfDark">深色适配</label></div>' +
    '<div id="pdfPages" hidden><label>导入页码<input type="text" id="pdfRange" maxlength="256" placeholder="1, 3-5"></label>' +
    '<div>' + button('current','Square','当前页','当前页') + button('all','CheckCheck','全部页','全部页') +
    '</div></div><div class="pdf-foot"><div class="pdf-note">' + icon('LockKeyhole',17) +
    '<span></span></div><p id="pdfStatus" role="status"></p><button type="button" class="primary" data-pdf="insert" disabled>插入题目</button></div></div></div>'
}

export function openPdf({ file, dialog, web, toast, page, remaining, area, dark, insert }) {
  if (!web?.postMessageWithAdditionalObjects) return toast('请在 Windows 版轻绘中导入 PDF，并保持 WebView2 为最新版本')
  if (!/\.pdf$/i.test(file.name)) return toast('请选择 PDF 文件')
  previousSession?.()
  const session = pdfSession(web)
  dialog.classList.add('pdf-modal')
  dialog.innerHTML = shell(file)
  const $ = s => dialog.querySelector(s)
  const control = name => $('[data-pdf="' + name + '"]')
  const paper = $('.pdf-paper'), preview = $('.pdf-preview'), image = $('img'), loading = $('.pdf-loading')
  const target = $('#pdfTarget'), adapt = $('#pdfDark'), input = $('#pdfPage'), range = $('#pdfRange')
  const status = $('#pdfStatus'), submit = control('insert')
  let count, current = 1, pages = false, crop, busy = true, stopped = false, url
  let plan = []
  adapt.checked = dark
  const reset = clipTool(paper, rect => { crop = rect; refresh() })
  function refresh() {
    input.disabled = busy
    control('prev').disabled = busy || current <= 1
    control('next').disabled = busy || current >= count
    control('reset').disabled = busy || !crop || pages
    control('clip').classList.toggle('active', !pages)
    control('pages').classList.toggle('active', pages)
    $('#pdfClip').hidden = pages
    $('#pdfPages').hidden = !pages
    $('.pdf-dark').hidden = !dark || target.value !== 'current'
    paper.classList.toggle('clipping', !pages && !busy)
    const newPage = pages || target.value === 'new'
    $('.pdf-note span').textContent = newPage ? '每页锁定题图，自动设为课前状态。' :
      page.lesson ? '锁定题图，保留本页原有课前状态。' : '题图自动锁定，可在菜单中解锁。'
    submit.textContent = pages ? '按页导入' : '插入题目'
    submit.disabled = true
    if (busy) return
    try {
      plan = pages ? pageNumbers(range.value, count, remaining) : [current]
      if (!pages && (!crop || crop[2] < 100 || crop[3] < 100)) {
        status.textContent = ''
        return
      }
      if (newPage && !remaining) throw Error('画布数量已达上限')
      if (!newPage && page.objects.length >= 50000) throw Error('当前画布已满，请新建画布')
      if (!newPage) {
        // A legal camera can show a world much larger than a legal object.
        // Check a conservative bound including the offset above the centre.
        const { x, y, w, h } = area
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(x+w), Math.abs(y+h), w, h) > 1e7)
          throw Error('请先放大视野、返回中心，或改用新建画布')
      }
      if (pages) submit.textContent = '导入 ' + plan.length + ' 页'
      status.textContent = ''
      submit.disabled = false
    } catch (error) { status.textContent = error.message }
  }
  function fit() {
    if (paper.hidden) return
    const scale = Math.min((preview.clientWidth - 32) / image.naturalWidth, (preview.clientHeight - 32) / image.naturalHeight)
    paper.style.width = image.naturalWidth * scale + 'px'
    paper.style.height = image.naturalHeight * scale + 'px'
  }
  const observer = new ResizeObserver(fit)
  observer.observe(preview)
  function failure(error) {
    if (stopped || !dialog.open) return
    busy = true
    submit.disabled = true
    loading.hidden = false
    loading.textContent = '未能导入'
    status.textContent = error.message || '读取失败，请重新选择 PDF。'
    $('.pdf-body').inert = false
    control('cancel').focus()
  }
  async function show(n) {
    busy = true
    paper.hidden = true
    loading.hidden = false
    input.value = current = n
    if (!pages) range.value = n
    reset()
    try {
      const blob = await session.render(n, 1280)
      if (stopped) return
      if (url) URL.revokeObjectURL(url)
      image.src = url = URL.createObjectURL(blob)
      await image.decode()
      if (stopped) return
      paper.hidden = false
      loading.hidden = true
      fit()
      busy = false
      refresh()
    } catch (error) { failure(error) }
  }
  async function apply() {
    if (submit.disabled || busy) return
    busy = true
    submit.disabled = true
    $('.pdf-body').inert = true
    const batch = { assets: {}, pages: [] }
    const base = file.name.slice(0, -4).slice(0, 68)
    let bytes = 0
    try {
      for (const [i,n] of plan.entries()) {
        status.textContent = '正在导入 ' + (i+1) + ' / ' + plan.length
        const blob = await session.render(n, pages ? 2400 : 2048, pages ? whole : crop)
        if (stopped || !dialog.open) return
        const { width, height, url } = await encode(blob)
        if (stopped || !dialog.open) return
        bytes += url.length
        if (bytes > 64 * 1024 * 1024) throw Error('所选图片超过 64 MiB，请分批导入。')
        const src = uid(), name = base + ' · ' + n + (pages ? '' : ' 选题')
        batch.assets[src] = url
        if (!pages && target.value === 'current') {
          batch.question = imageAt(name, src, width, height, area, false)
          if (dark && adapt.checked) batch.question.effects = { dark: true }
        } else {
          const s = 2000 / Math.max(width, height)
          const board = pages ? blank(name, Math.max(64, Math.round(width*s)), Math.max(64, Math.round(height*s))) : blank(name)
          board.objects.push(imageAt(name, src, width, height, { x: 0, y: 0, w: board.w, h: board.h }, pages))
          board.lesson = structuredClone(pageContent(board, board))
          batch.pages.push(board)
        }
      }
      insert(batch)
      dialog.close()
      toast(pages ? '已导入 ' + plan.length + ' 页' : '已插入题目并锁定')
    } catch (error) { failure(error) }
  }
  function cleanup() {
    // A close event is queued. The shared dialog may already have reopened.
    if (stopped || (dialog.open && preview.isConnected)) return
    stopped = true
    dialog.removeEventListener('close', cleanup)
    previousSession = null
    session.close()
    observer.disconnect()
    if (url) URL.revokeObjectURL(url)
    image.removeAttribute('src')
    dialog.classList.remove('pdf-modal')
    if (preview.isConnected) dialog.replaceChildren()
  }
  previousSession = cleanup
  dialog.addEventListener('close', cleanup)
  control('cancel').onclick = () => dialog.close()
  control('prev').onclick = () => show(current-1)
  control('next').onclick = () => show(current+1)
  control('reset').onclick = reset
  input.onchange = () => {
    const n = clamp(Math.round(+input.value) || current, 1, count)
    input.value = n
    if (n !== current) show(n)
  }
  input.onkeydown = e => { if (e.key === 'Enter') input.blur() }
  control('pages').onclick = control('clip').onclick = e => {
    pages = e.currentTarget.dataset.pdf === 'pages'
    if (pages && !range.value) range.value = current
    reset()
  }
  range.oninput = target.onchange = refresh
  control('all').onclick = () => { range.value = '1-' + count; refresh() }
  control('current').onclick = () => { range.value = current; refresh() }
  submit.onclick = apply
  refresh()
  dialog.showModal()
  session.open(file).then(total => {
    if (stopped || !dialog.open) return
    count = total
    input.max = total
    $('#pdfTotal').textContent = '/ ' + total
    loading.textContent = '正在读取…'
    show(1)
  }).catch(failure)
}
