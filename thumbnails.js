import { images, paint } from './model.js'
import { paintedRect } from './infinite.js'
import { strokeOnly } from './shapes.js'

// The list displays 84 × 48 CSS pixels. Bound the backing store even at high
// DPI and never allocate a full-size page or populate the editor's tile cache.
const width = 168, height = 96
const pending = new Set()
let running = false

async function drawImage(ctx, o, source, scale, signal) {
  // Use a temporary effect buffer so opening the list never evicts a board
  // image or caches a variant for an already closed thumbnail bitmap.
  if (images.has(o.src)) return paint(ctx, o, images.get(o.src), 'thumbnail')
  if (!source?.startsWith('data:image/')) return
  // Only local, embedded rasters reach this path. The temporary bitmap is
  // owned by this draw, independent of the main canvas's decoded images.
  const response = await fetch(source, { signal })
  const blob = await response.blob()
  if (signal.aborted) return
  const image = await createImageBitmap(blob, {
    resizeWidth: Math.max(1, Math.min(width * 4, Math.ceil(o.w * scale / (o.crop?.w || 1)))),
    resizeHeight: Math.max(1, Math.min(height * 4, Math.ceil(o.h * scale / (o.crop?.h || 1)))),
    resizeQuality: 'medium',
  })
  try {
    if (!signal.aborted) paint(ctx, o, image, 'thumbnail')
  } finally {
    image.close()
  }
}

// Keep fine pen marks and curves legible after downsampling. Use temporary
// cache keys for plots and eraser paths without copying point arrays.
function previewObject(o, scale) {
  const thin = o.sw > 0 && o.sw * scale < 1.3 && strokeOnly(o.type)
  if (!thin && !o.plot && !o.cuts) return o
  const copy = { ...o }
  if (thin) copy.sw = Math.min(o.sw * 5, 1.3 / scale)
  if (o.plot) copy.plot = { ...o.plot }
  if (o.cuts) copy.cuts = o.cuts.map((cut) => ({ ...cut }))
  return copy
}

async function draw({ canvas, page, assets, area, scale, controller }) {
  const { signal } = controller
  const { x, y, w, h, bg } = area
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(canvas.width / w, canvas.height / h)
  ctx.translate(-x, -y)
  let start = performance.now()
  for (let i = 0; i < page.objects.length; i++) {
    if (i % 64 === 0 && performance.now() - start > 5) {
      await new Promise(requestAnimationFrame)
      start = performance.now()
    }
    if (signal.aborted) return
    const object = page.objects[i]
    if (object.hidden || !object.opacity) continue
    // Text layout is cached by object identity even when measuring bounds.
    const o = object.type === 'text' ? { ...object } : object
    const r = paintedRect(o)
    if (r.x + r.w < x || r.y + r.h < y || r.x > x + w || r.y > y + h) continue
    if (o.type !== 'image') paint(ctx, previewObject(o, scale))
    else {
      try {
        await drawImage(ctx, o, assets[o.src], scale, signal)
      } catch {
        // A cancelled decode or unavailable raster must not block later rows.
        if (signal.aborted) return
      }
    }
  }
}

// Serialize image decodes even across a quick close/reopen. Small pages share
// a frame and complex pages yield to scrolling and pointer input.
async function flush() {
  const start = performance.now()
  try {
    for (const job of pending) {
      pending.delete(job)
      await draw(job)
      if (performance.now() - start > 5) break
    }
  } finally {
    running = !!pending.size
    if (running) requestAnimationFrame(flush)
  }
}

// Use the same bounded decode queue for the single lesson preview. Discard
// the canvas and any pending decode as soon as the dialog changes.
export function queueThumbnail(canvas, page, area, assets) {
  const scale = Math.min(width / area.w, height / area.h)
  canvas.width = Math.max(1, Math.round(area.w * scale))
  canvas.height = Math.max(1, Math.round(area.h * scale))
  const job = { canvas, page, area, scale, assets, controller: new AbortController() }
  pending.add(job)
  if (!running) {
    running = true
    requestAnimationFrame(flush)
  }
  return () => {
    pending.delete(job)
    job.controller.abort()
    canvas.width = canvas.height = 0
  }
}

export function pageThumbnails(list, doc, previewArea) {
  const pages = new WeakMap(), visible = new Map()
  let closed = false
  function show(row) {
    if (visible.has(row)) return
    const page = pages.get(row), area = previewArea(page)
    const canvas = document.createElement('canvas')
    canvas.className = 'wb-thumbnail'
    row.querySelector('.wb-preview').append(canvas)
    visible.set(row, { canvas, page, dispose: queueThumbnail(canvas, page, area, doc.assets) })
  }
  function release(row) {
    const job = visible.get(row)
    if (!job) return
    visible.delete(row)
    job.dispose()
    job.canvas.remove()
  }
  // Observe the transformed rows themselves so dragging and edge scrolling
  // work even while the list's DOM order differs from its visible order.
  const observer = new IntersectionObserver((entries) => {
    if (closed) return
    for (const e of entries) {
      if (e.intersectionRatio > 0) show(e.target)
      else release(e.target)
    }
  }, { root: list, threshold: 0.00001 })
  for (let i = 0; i < list.children.length; i++) {
    const row = list.children[i]
    pages.set(row, doc.boards[i])
    observer.observe(row)
  }
  return {
    refresh(page) {
      for (const [row, job] of visible) if (job.page === page) {
        release(row)
        show(row)
        break
      }
    },
    dispose() {
      closed = true
      observer.disconnect()
      for (const row of visible.keys()) release(row)
    },
  }
}
