import { clamp, paint } from './model.js'
import { paintedRect } from './infinite.js'
import { icon } from './ui.js'

// The overview never requests a bitmap. Keep a recognizable picture symbol
// and simplify pen strokes instead of duplicating long paths.
function paintMark(ctx, o, scale) {
  if (o.hidden || !o.opacity || o.revealed) return
  const px = 1 / scale
  if (o.type === 'image') {
    const { x, y, w, h } = o
    ctx.save()
    ctx.translate(x + w / 2, y + h / 2)
    ctx.rotate(o.angle * Math.PI / 180)
    ctx.globalAlpha = o.opacity / 100
    ctx.fillStyle = '#7495bd'
    const sw = Math.max(w, 3 * px), sh = Math.max(h, 2 * px)
    ctx.fillRect(-sw / 2, -sh / 2, sw, sh)
    if (w >= 9 * px && h >= 7 * px) {
      ctx.strokeStyle = '#eaf4ff'
      ctx.lineWidth = px
      ctx.beginPath()
      ctx.moveTo(-w * .4, h * .34)
      ctx.lineTo(-w * .1, -h * .2)
      ctx.lineTo(w * .1, h * .12)
      ctx.lineTo(w * .23, 0)
      ctx.lineTo(w * .4, h * .34)
      ctx.stroke()
    }
    ctx.restore()
    return
  }
  if (o.type === 'pen' && !o.cuts) {
    ctx.globalAlpha = o.opacity / 100
    if (Math.max(o.w, o.h, o.sw) < px) {
      ctx.fillStyle = o.stroke
      ctx.fillRect(o.x - px / 2, o.y - px / 2, px, px)
    } else {
      ctx.save()
      ctx.translate(o.x + o.w / 2, o.y + o.h / 2)
      if (o.angle) ctx.rotate(o.angle * Math.PI / 180)
      ctx.strokeStyle = o.stroke
      ctx.lineWidth = Math.max(px, o.sw)
      ctx.beginPath()
      const n = o.points.length - 1, steps = Math.min(20, Math.max(1, n))
      for (let j = 0; j <= steps; j++) {
        const [x, y] = o.points[Math.round(j * n / steps)]
        ctx.lineTo((x - .5) * o.w, (y - .5) * o.h)
      }
      ctx.stroke()
      ctx.restore()
    }
    ctx.globalAlpha = 1
    return
  }
  // Use the same paths, masks and layer order as the page. Keep very thin
  // lines legible, but never change the dimensions of a formula or a model.
  paint(ctx, o.sw > 0 && o.sw < px && !o.plot && !o.physics ? { ...o, sw: Math.min(px, o.sw * 4) } : o)
}

function extend(r, x, y, w, h) {
  r.left = Math.min(r.left, x)
  r.top = Math.min(r.top, y)
  r.right = Math.max(r.right, x + w)
  r.bottom = Math.max(r.bottom, y + h)
}

function projection(board, area, view, w, h) {
  const r = { ...area }
  for (const p of board.bookmarks || []) extend(r, p.x, p.y, 0, 0)
  // Leave space to navigate beyond today's last stroke.
  extend(r, view.x - view.w / 4, view.y - view.h / 4, view.w * 1.5, view.h * 1.5)
  const scale = Math.min((w - 14) / (r.right - r.left), (h - 14) / (r.bottom - r.top))
  return { x: (r.left + r.right - w / scale) / 2, y: (r.top + r.bottom - h / scale) / 2, scale }
}

export function createMiniMap({ jump, close }) {
  const root = document.createElement('div')
  root.id = 'miniMap'
  root.setAttribute('role', 'group')
  root.setAttribute('aria-label', '小地图')
  root.innerHTML = '<div class="map-heading">' + icon('Map', 18) + '小地图<span></span>' +
    '<button type="button" class="map-close" aria-label="关闭小地图" title="关闭小地图">' + icon('X', 18) +
    '</button></div><div class="map-surface" title="轻点定位，拖动蓝框平移">' +
    '<canvas></canvas><div class="map-viewport"></div></div>'
  const surface = root.querySelector('.map-surface'), mark = root.querySelector('.map-viewport')
  const canvas = root.querySelector('canvas'), percent = root.querySelector('span')
  const ctx = canvas.getContext('2d')
  let board, view, scene, frame, width, height, queued, dirty = true, drag
  let count = 0, previous, last, drawing = 0, framingWidth, marksPending = false, motion
  const schedule = () => { queued ||= requestAnimationFrame(flush) }
  const resize = new ResizeObserver(() => { frame = null; schedule() })
  resize.observe(surface)
  root.querySelector('button').onclick = () => { cancel(); close() }

  function locate() {
    if (!frame) return
    const { x, y, scale } = frame
    const w = view.w * scale, h = view.h * scale
    Object.assign(mark.style, {
      left: ((view.x + view.w / 2 - x) * scale) + 'px',
      top: ((view.y + view.h / 2 - y) * scale) + 'px',
      width: Math.max(6, w) + 'px', height: Math.max(6, h) + 'px',
    })
  }

  // Reuse the existing canvas for plain appended ink. Navigation can update
  // just the viewport until it runs out of space. Never make a world-size canvas.
  function flush() {
    queued = 0
    if (!board || !surface.isConnected) return
    const w = surface.clientWidth, h = surface.clientHeight
    if (w < 20 || h < 20) return
    const z = root.parentElement.clientWidth / view.w
    percent.textContent = z < .01 ? '<1%' : Math.round(z * 100) + '%'
    if (drag && frame && drawing === count && !marksPending) return locate()
    const list = board.objects
    const appended = frame && previous === list && count < list.length &&
      (count === 0 || list[count - 1] === last) && list.at(-1).type === 'pen'
    const rebuild = dirty && !appended
    if (rebuild || !scene) {
      scene = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
      if (!board.infinite) extend(scene, 0, 0, board.w, board.h)
    }
    if (board.infinite && dirty) {
      for (let i = appended ? count : 0; i < list.length; i++) {
        const o = list[i]
        if (o.hidden || !o.opacity || o.revealed) continue
        const r = paintedRect(o)
        extend(scene, r.x, r.y, r.w, r.h)
      }
    }
    const outside = !frame || (view.x - frame.x) * frame.scale < 3 || (view.y - frame.y) * frame.scale < 3 ||
      (view.x + view.w - frame.x) * frame.scale > w - 3 || (view.y + view.h - frame.y) * frame.scale > h - 3
    const renew = rebuild || !frame || (!drag && outside) || w !== width || h !== height || view.w < framingWidth / 2
    if (renew) {
      frame = projection(board, scene, view, w, h)
      framingWidth = view.w
      width = w
      height = h
      canvas.width = w * 2
      canvas.height = h * 2
      const s = frame.scale * 2
      ctx.setTransform(s, 0, 0, s, -frame.x * s, -frame.y * s)
      ctx.fillStyle = board.bg
      ctx.lineCap = ctx.lineJoin = 'round'
      if (board.infinite) ctx.fillRect(frame.x, frame.y, w / frame.scale, h / frame.scale)
      else ctx.fillRect(0, 0, board.w, board.h)
      drawing = 0
    }
    marksPending ||= renew || appended
    dirty = false
    previous = list
    count = list.length
    last = list.at(-1)
    locate()
    if (drawing === count && !marksPending) return
    const start = performance.now()
    ctx.save()
    if (!board.infinite) {
      ctx.beginPath()
      ctx.rect(0, 0, board.w, board.h)
      ctx.clip()
    }
    while (drawing < count) {
      paintMark(ctx, list[drawing++], frame.scale)
      if (drawing % 64 === 0 && performance.now() - start > 4) {
        ctx.restore()
        // Do not briefly expose a covered answer in an unfinished layer stack.
        canvas.style.visibility = 'hidden'
        return schedule()
      }
    }
    ctx.restore()
    canvas.style.visibility = ''
    if (board.bookmarks?.length && marksPending) {
      for (const p of board.bookmarks) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 3 / frame.scale, 0, Math.PI * 2)
        ctx.fillStyle = '#ffcb50'
        ctx.fill()
        ctx.strokeStyle = '#7c5004'
        ctx.lineWidth = 1 / frame.scale
        ctx.stroke()
      }
    }
    marksPending = false
  }

  // Freeze the projection for the whole gesture. A grab inside the frame
  // keeps the point under the finger, a tap elsewhere recentres the view.
  function position(e, phase) {
    const movement = Math.hypot(e.clientX - drag.px, e.clientY - drag.py)
    drag.moved ||= movement >= (e.pointerType === 'touch' ? 5 : 2)
    if (!drag.moved && drag.inside && phase === 'move') return
    const { left, top, scale, x, y, sx, sy } = drag
    const mx = x + clamp((e.clientX - left) * sx, 0, width) / scale
    const my = y + clamp((e.clientY - top) * sy, 0, height) / scale
    if (drag.moved) return jump(mx + drag.dx, my + drag.dy, phase)
    // At extreme distances a single map pixel may cover several screens.
    // A tap near a bookmark snaps to its centre without changing the zoom.
    let pin, distance = 7 / scale
    for (const p of board.bookmarks || []) {
      const d = Math.hypot(mx - p.x, my - p.y)
      if (d < distance) { pin = p; distance = d }
    }
    jump(pin?.x ?? mx, pin?.y ?? my, phase)
  }
  surface.onpointerdown = e => {
    if (!frame || drag || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    const rect = surface.getBoundingClientRect()
    const { left, top } = rect, sx = width / rect.width, sy = height / rect.height
    const { x, y, scale } = frame
    const cx = view.x + view.w / 2, cy = view.y + view.h / 2
    const dx = cx - x - (e.clientX - left) * sx / scale, dy = cy - y - (e.clientY - top) * sy / scale
    const inside = Math.abs(dx) <= Math.max(view.w / 2, 7 / scale) &&
      Math.abs(dy) <= Math.max(view.h / 2, 7 / scale)
    if (jump(cx, cy, 'start') === false) return
    drag = { id: e.pointerId, px: e.clientX, py: e.clientY, inside, cx, cy, left, top, x, y, sx, sy, scale,
      dx: inside ? dx : 0, dy: inside ? dy : 0 }
    surface.setPointerCapture(e.pointerId)
    surface.classList.add('moving')
    if (!inside) position(e, 'move')
  }
  surface.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    drag.latest = e
    motion ||= requestAnimationFrame(() => {
      motion = 0
      if (drag?.latest) position(drag.latest, 'move')
    })
  }
  surface.onpointerup = e => {
    if (drag?.id !== e.pointerId) return
    position(e, 'end')
    drag = null
    surface.classList.remove('moving')
    schedule()
  }
  function cancel(e = {}) {
    if (!drag || (e.pointerId != null && drag.id !== e.pointerId)) return
    const { cx, cy } = drag
    drag = null
    surface.classList.remove('moving')
    jump(cx, cy, 'cancel')
    schedule()
  }
  surface.onpointercancel = surface.onlostpointercapture = cancel
  window.addEventListener('blur', cancel)
  function stop(e) {
    if (e.key === 'Escape' && drag) {
      e.preventDefault()
      e.stopImmediatePropagation()
      cancel(e)
    }
  }
  window.addEventListener('keydown', stop, true)
  return {
    update(page, viewport, stage, changed) {
      if (root.parentElement !== stage) stage.append(root)
      if (page.id !== board?.id) {
        drag = frame = null
        surface.classList.remove('moving')
      }
      dirty ||= changed || !frame || previous !== page.objects || count !== page.objects.length ||
        board.bg !== page.bg || board.w !== page.w || board.h !== page.h
      board = page
      view = viewport
      schedule()
    },
    dispose() {
      resize.disconnect()
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', stop, true)
      cancelAnimationFrame(queued)
      cancelAnimationFrame(motion)
      canvas.width = canvas.height = 0
      root.remove()
    },
  }
}
