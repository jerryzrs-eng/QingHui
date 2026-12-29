import { clamp, rotate } from './model.js'
import { paintImage, setImageCrop } from './imageEdits.js'
import { icon } from './ui.js'

const full = { x: 0, y: 0, w: 1, h: 1 }
const tones = ['gray', 'invert', 'white', 'dark', 'brightness', 'contrast']
const sameCrop = (a, b) => Object.keys(full).every(k => Math.abs(a[k] - b[k]) < 1e-10)
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

function panelMarkup() {
  const button = (key, glyph, label, cls = '') =>
    '<button type="button" data-photo="' + key + '" class="' + cls + '">' +
    (glyph ? icon(glyph, 20) : '') + label + '</button>'
  const slider = (key, glyph, label) =>
    '<label>' + icon(glyph) + label + '<output></output>' +
    '<input type="range" name="' + key + '" aria-label="' + label + '" min="-100" max="100"></label>'
  return '<div class="image-panel">' +
    '<div class="image-heading">' + icon('Crop', 21) + '<h2 id="imageTitle">裁剪与调色</h2>' +
    '<span class="image-size"></span><span class="grow"></span>' + button('full', 'Expand', '恢复全图') + '</div>' +
    '<div class="image-stage" tabindex="0" aria-label="裁剪范围" title="拖动框选，拖动蓝点调整范围。方向键移动，Shift 加方向键调整大小">' +
      '<div class="image-source"><canvas></canvas><div class="image-shade"></div>' +
      '<div class="image-frame">' + handles.map(k => '<span data-handle="' + k + '"></span>').join('') +
      '</div></div></div>' +
    '<div class="image-tools"><div>' +
      button('left', 'RotateCw', '左转 90°') + button('right', 'RotateCw', '右转 90°') +
      button('flipX', 'FlipHorizontal2', '水平翻转') + button('flipY', 'FlipVertical2', '垂直翻转') +
    '</div><div>' +
      button('gray', 'Blend', '黑白') + button('invert', 'Contrast', '反色') +
      button('white', 'Scan', '白底透明') + button('dark', 'Moon', '深色适配') +
    '</div><div>' +
      slider('brightness', 'Sun', '亮度') + slider('contrast', 'Contrast', '对比度') +
    '</div></div>' +
    '<div class="image-actions">' + button('reset', 'RefreshCw', '重置') +
      '<span class="image-hint grow" role="status"></span>' +
      button('cancel', '', '取消') + button('apply', 'Check', '应用', 'primary') +
    '</div></div>'
}

// Crop in original image coordinates. The preview transforms the entire frame,
// including the eight handles, so re-opening always exposes the discarded area.
export function openImagePanel(dialog, o, bitmap, bg, apply) {
  const draft = { ...o, effects: { ...o.effects } }
  const original = o.crop || full
  const W = o.w / original.w, H = o.h / original.h
  const pw = bitmap.naturalWidth, ph = bitmap.naturalHeight
  let crop = original, width, height, drag, raf
  dialog.innerHTML = panelMarkup()
  dialog.classList.add('image-modal')
  dialog.setAttribute('aria-labelledby', 'imageTitle')
  const panel = dialog.firstElementChild
  const find = s => panel.querySelector(s)
  const stage = find('.image-stage'), source = find('.image-source')
  const canvas = find('canvas'), size = find('.image-size')
  const hint = find('.image-hint')
  const button = key => find('[data-photo="' + key + '"]')
  const inputs = panel.querySelectorAll('input')
  source.style.backgroundColor = bg
  canvas.style.opacity = o.opacity / 100
  const signX = () => draft.flipX ? -1 : 1
  const signY = () => draft.flipY ? -1 : 1

  function showCrop() {
    for (const key of Object.keys(full)) source.style.setProperty('--crop-' + key, crop[key] * 100 + '%')
    size.textContent = Math.max(1, Math.round(pw * crop.w)) + ' × ' + Math.max(1, Math.round(ph * crop.h)) + ' px'
    const all = sameCrop(crop, full)
    button('full').disabled = all
    hint.textContent = all ? '拖动框选，拖动蓝点微调' : '框内拖动可平移，框外拖动可重选'
    stage.classList.toggle('cropped', !all)
  }

  // Repaint only when the effects or the preview resolution change. Dragging
  // the crop handles just updates the mask, even on a full-page scan.
  function draw() {
    raf = 0
    const scale = Math.min(devicePixelRatio, 1800 / width, 1800 / height, Math.sqrt(1_800_000 / (width * height)))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    paintImage(canvas.getContext('2d'), { ...draft, w: canvas.width, h: canvas.height,
      flipX: false, flipY: false, crop: null }, bitmap)
  }
  function redraw() {
    if (!raf) raf = requestAnimationFrame(draw)
  }
  function fit() {
    const a = draft.angle * Math.PI / 180
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
    const scale = Math.min(Math.max(1, stage.clientWidth - 48) / (W*c + H*s),
      Math.max(1, stage.clientHeight - 48) / (H*c + W*s))
    width = W * scale
    height = H * scale
    source.style.width = width + 'px'
    source.style.height = height + 'px'
    source.style.transform = 'translate(-50%,-50%) rotate(' + draft.angle + 'deg) scale(' + signX() + ',' + signY() + ')'
    redraw()
  }

  function controls() {
    for (const key of ['flipX', 'flipY']) button(key).setAttribute('aria-pressed', !!draft[key])
    for (const key of tones.slice(0, 4)) button(key).setAttribute('aria-pressed', !!draft.effects[key])
    for (const input of inputs) {
      input.value = draft.effects[input.name] || 0
      input.previousElementSibling.value = input.value
    }
    showCrop()
    fit()
  }

  function submit() {
    const changed = !sameCrop(crop, original)
    if (!changed && draft.angle === o.angle && !!o.flipX === !!draft.flipX && !!o.flipY === !!draft.flipY &&
      tones.every(k => (o.effects?.[k] || 0) === (draft.effects[k] || 0))) return dialog.close()
    const next = { ...draft }
    if (!next.flipX) delete next.flipX
    if (!next.flipY) delete next.flipY
    if (!Object.keys(next.effects).length) delete next.effects
    if (changed) setImageCrop(next, sameCrop(crop, full) ? null : crop)
    if ([next.x, next.y, next.w, next.h].some(n => !Number.isFinite(n) || Math.abs(n) > 1e7)) {
      hint.textContent = '图幅过大，请先缩小图片'
      return
    }
    dialog.close()
    apply(next)
  }
  // Chromium can drop the synthesized click immediately after a touch crop.
  // Act on a completed tap and ignore its duplicate click if one arrives.
  let tap, handled
  panel.onpointerdown = e => {
    const target = e.target.closest('button[data-photo]')
    tap = e.isPrimary && e.pointerType === 'touch' && target && !target.disabled && !drag
      ? { target, id: e.pointerId, x: e.clientX, y: e.clientY } : null
    handled = null
  }
  panel.onpointercancel = () => { tap = null }
  panel.onpointerup = e => {
    const start = tap
    tap = null
    if (!start || e.pointerId !== start.id || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 14 ||
        !start.target.contains(document.elementFromPoint(e.clientX, e.clientY))) return
    handled = start.id
    start.target.click()
  }
  panel.onclick = e => {
    if (e.pointerType === 'touch' && e.pointerId === handled) return
    const key = e.target.closest('[data-photo]')?.dataset.photo
    if (!key || drag) return
    if (key === 'apply') return submit()
    if (key === 'cancel') return dialog.close()
    if (key === 'full') crop = full
    else if (key === 'reset') {
      crop = full
      Object.assign(draft, { angle: 0, flipX: false, flipY: false, effects: {} })
    } else if (key === 'left' || key === 'right') {
      draft.angle = (draft.angle % 360 + (key === 'left' ? 270 : 450)) % 360
    } else if (key === 'flipX' || key === 'flipY') draft[key] = !draft[key]
    else if (draft.effects[key]) delete draft.effects[key]
    else {
      // Dark adaptation already removes white paper and lifts the ink.
      if (key === 'dark') delete draft.effects.white
      if (key === 'white') delete draft.effects.dark
      draft.effects[key] = true
    }
    controls()
  }
  for (const input of inputs) input.oninput = () => {
    input.previousElementSibling.value = input.value
    if (input.valueAsNumber) draft.effects[input.name] = input.valueAsNumber
    else delete draft.effects[input.name]
    redraw()
  }

  function local(dx, dy) {
    const p = rotate({ x: dx, y: dy }, { x: 0, y: 0 }, -draft.angle)
    return { x: p.x * signX() / width, y: p.y * signY() / height }
  }
  function point(e) {
    const r = stage.getBoundingClientRect()
    const p = local(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2)
    return { x: p.x + .5, y: p.y + .5 }
  }
  function pick(p, radius) {
    let handle, distance = radius
    for (const key of handles) {
      const x = crop.x + crop.w * (key.includes('w') ? 0 : key.includes('e') ? 1 : .5)
      const y = crop.y + crop.h * (key.includes('n') ? 0 : key.includes('s') ? 1 : .5)
      const d = Math.hypot((p.x - x) * width, (p.y - y) * height)
      if (d < distance) { handle = key; distance = d }
    }
    if (handle) return handle
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return ''
    return !sameCrop(crop, full) && p.x > crop.x && p.x < crop.x + crop.w &&
      p.y > crop.y && p.y < crop.y + crop.h ? 'move' : 'draw'
  }

  // Snap to source pixels, not preview pixels. Keep the opposite edge fixed.
  function change(start, key, p, delta) {
    const x = n => Math.round(clamp(n, 0, 1) * pw) / pw
    const y = n => Math.round(clamp(n, 0, 1) * ph) / ph
    const minW = Math.min(1, Math.max(1 / pw, .01 / W))
    const minH = Math.min(1, Math.max(1 / ph, .01 / H))
    let l = start.x, t = start.y, r = l + start.w, b = t + start.h
    if (key === 'move') {
      crop = { ...start, x: clamp(x(l + delta.x), 0, 1 - start.w), y: clamp(y(t + delta.y), 0, 1 - start.h) }
    } else {
      if (key === 'draw') {
        l = x(Math.min(p.x, p.x + delta.x))
        r = x(Math.max(p.x, p.x + delta.x))
        t = y(Math.min(p.y, p.y + delta.y))
        b = y(Math.max(p.y, p.y + delta.y))
        if (r - l + 1e-10 < minW || b - t + 1e-10 < minH) return
      } else {
        if (key.includes('w')) l = Math.max(0, Math.min(r - minW, x(l + delta.x)))
        if (key.includes('e')) r = Math.min(1, Math.max(l + minW, x(r + delta.x)))
        if (key.includes('n')) t = Math.max(0, Math.min(b - minH, y(t + delta.y)))
        if (key.includes('s')) b = Math.min(1, Math.max(t + minH, y(b + delta.y)))
      }
      crop = { x: l, y: t, w: r - l, h: b - t }
    }
    showCrop()
  }

  stage.onpointerdown = e => {
    if (e.button !== 0 || drag || !e.isPrimary) return
    const p = point(e)
    const key = pick(p, e.pointerType === 'touch' ? 23 : 13)
    if (!key) return
    e.preventDefault()
    stage.focus({ preventScroll: true })
    stage.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, start: crop, key, p }
    stage.classList.add('adjusting')
  }
  stage.onpointermove = e => {
    if (e.pointerId !== drag?.id) return
    const { p, key, start } = drag
    const q = point(e), delta = { x: q.x - p.x, y: q.y - p.y }
    if (!drag.moved && Math.hypot(delta.x * width, delta.y * height) < (e.pointerType === 'touch' ? 6 : 2)) return
    drag.moved = true
    change(start, key, p, delta)
  }
  stage.onpointerup = e => {
    if (e.pointerId !== drag?.id) return
    stage.onpointermove(e)
    drag = null
    stage.classList.remove('adjusting')
  }
  stage.onlostpointercapture = stage.onpointercancel = e => {
    if (e.pointerId !== drag?.id) return
    crop = drag.start
    drag = null
    stage.classList.remove('adjusting')
    showCrop()
  }
  stage.onkeydown = e => {
    if (drag || !e.key.startsWith('Arrow')) return
    e.preventDefault()
    const d = local(Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
      Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'))
    const dx = Math.round(d.x * width), dy = Math.round(d.y * height)
    change(crop, e.shiftKey ? 'se' : 'move', null, { x: dx / pw, y: dy / ph })
  }

  const observer = new ResizeObserver(fit)
  dialog.addEventListener('close', () => {
    observer.disconnect()
    cancelAnimationFrame(raf)
    canvas.width = canvas.height = 0
    panel.remove()
    dialog.classList.remove('image-modal')
    dialog.removeAttribute('aria-labelledby')
  }, { once: true })
  dialog.showModal()
  observer.observe(stage)
  controls()
}
