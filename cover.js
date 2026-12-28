// A cover is a normal rectangular layer. Only its opaque face belongs to
// the document. The eye button and the return target are screen controls.
export function initCover(o, bg = '#0f1b27') {
  const hex = bg.length === 4 ? bg.slice(1).replace(/./g, '$&$&') : bg.slice(1)
  const [r, g, b] = hex.match(/../g).map(s => parseInt(s, 16))
  const dark = r * .21 + g * .72 + b * .07 < 135
  delete o.autoInk
  return Object.assign(o, {
    cover: true, revealed: false, name: '遮挡板', opacity: 100, sw: 2, dash: 'solid',
    fill: dark ? '#253f58' : '#e2eefb', stroke: dark ? '#82c4ff' : '#2567ad',
  })
}

export function paintCover(ctx, o) {
  if (o.revealed) return
  ctx.globalAlpha = 1
  ctx.fillStyle = o.fill
  ctx.fillRect(0, 0, o.w, o.h)
  ctx.strokeStyle = o.stroke
  ctx.lineWidth = o.sw
  ctx.strokeRect(0, 0, o.w, o.h)
}

// Work in the layer's rotated coordinate system. The handle stays finger
// sized on zooming, but remains centered inside very small covers.
const tabX = (o, z) => o.w - Math.min(21 / z, o.w / 2)
const tabY = (o, z) => Math.min(21 / z, o.h / 2)
export function hitCover(o, x, y, z) {
  if (!o.revealed) return x >= 0 && y >= 0 && x <= o.w && y <= o.h
  return Math.hypot(x - tabX(o, z), y - tabY(o, z)) * z <= 21
}

function contact(o, p, z) {
  const a = o.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  const dx = p.x - o.x - o.w / 2, dy = p.y - o.y - o.h / 2
  const x = dx * c + dy * s + o.w / 2, y = dy * c - dx * s + o.h / 2
  if (!hitCover(o, x, y, z)) return
  return o.revealed || Math.hypot(x - tabX(o,z), y - tabY(o,z)) * z <= 21 ? 'eye' : 'face'
}

export function coverAt(objects, p, z, hit) {
  // Avoid a full hit-test over an ink-heavy page on every pen contact.
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i]
    if (!o.cover || o.hidden) continue
    const part = contact(o, p, z)
    if (!part) continue
    if (o.locked) return
    // The eye is rendered above annotation strokes, even on an open cover.
    if (part === 'eye') return o
    if (hit) for (let j = objects.length - 1; j > i; j--) {
      const other = objects[j]
      if (other.hidden || !other.opacity) continue
      if (hit(other.locked ? { ...other, locked: false } : other, p, z)) return
    }
    return o
  }
}

export function drawCoverTabs(ctx, objects, z) {
  const covers = objects.filter(o => o.cover && !o.hidden)
  for (const o of covers) {
    if (o.locked) continue
    const a = o.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
    const dx = tabX(o, z) - o.w / 2, dy = tabY(o, z) - o.h / 2
    const x = o.x + o.w / 2 + dx * c - dy * s
    const y = o.y + o.h / 2 + dx * s + dy * c
    if (coverAt(covers, { x, y }, z) !== o) continue
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1 / z, 1 / z)
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.lineWidth = 1.5
    ctx.strokeStyle = o.stroke
    ctx.fillStyle = o.fill
    ctx.beginPath()
    ctx.arc(0, 0, 14, 0, Math.PI * 2)
    ctx.fill()
    if (o.revealed) ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-9, 0)
    ctx.bezierCurveTo(-4, -8, 4, -8, 9, 0)
    ctx.bezierCurveTo(4, 8, -4, 8, -9, 0)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, 2.4, 0, Math.PI * 2)
    ctx.fillStyle = o.stroke
    ctx.fill()
    if (!o.revealed) {
      ctx.beginPath()
      ctx.moveTo(-7, -7)
      ctx.lineTo(7, 7)
      ctx.strokeStyle = o.fill
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.strokeStyle = o.stroke
      ctx.lineWidth = 1.7
      ctx.stroke()
    }
    ctx.restore()
  }
}
