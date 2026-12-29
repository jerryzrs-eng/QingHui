import { exportImage } from './export.js'
import { paintedRect } from './infinite.js'
import { renderExport } from './model.js'

// Keep the selection's native size when possible. Clipboard encoders can
// temporarily hold several copies of the pixels, so budget less than export.
function selectionPNG(list, assets) {
  const objects = structuredClone(list.filter((o) => !o.hidden && o.opacity > 0))
  if (!objects.length) throw new Error('请先选择可见内容')
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const o of objects) {
    const r = paintedRect(o)
    // Canvas strokeRect uses mitered corners, unlike ordinary round joins.
    const angle = o.angle * Math.PI / 180
    const extra = (o.type === 'image' || o.cover) && o.stroke !== 'none'
      ? (Math.abs(Math.sin(angle)) + Math.abs(Math.cos(angle)) - 1) * o.sw / 2 : 0
    x = Math.min(x, r.x - extra)
    y = Math.min(y, r.y - extra)
    right = Math.max(right, r.x + r.w + extra)
    bottom = Math.max(bottom, r.y + r.h + extra)
  }
  const w = right - x, h = bottom - y
  const limit = 12_000_000
  let scale = Math.min(1, 8192 / Math.max(w, h), Math.sqrt(limit / (w * h)))
  if (Math.round(w * scale) * Math.round(h * scale) > limit)
    scale = Math.min(Math.floor(w * scale) / w, Math.floor(h * scale) / h)
  return exportImage({ w, h, objects, infinite: true }, 'png', scale, true, (ctx, page) => {
    ctx.translate(-x, -y)
    return renderExport(ctx, page, assets)
  })
}

async function writePNG(png) {
  try {
    // Start the write during the tap, before an offscreen image decode or
    // PNG encoding can consume the browser's transient user activation.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    return true
  } catch {
    return false
  }
}

let busy = false
export async function copySelectionImage(list, assets) {
  if (busy) throw new Error('正在复制图片，请稍候')
  busy = true
  try {
    const png = Promise.resolve().then(() => selectionPNG(list, assets))
    const [blob, system] = await Promise.all([png, writePNG(png)])
    // The touch Paste button never needs permission to read the OS clipboard.
    const file = new File([blob], '轻绘选区.png', { type: 'image/png' })
    return { file, system }
  } finally {
    busy = false
  }
}
