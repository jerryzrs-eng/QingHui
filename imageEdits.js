import { check, number, record } from './validateValues.js'
import { maxPixels, maxSide } from './export.js'

const full = { x: 0, y: 0, w: 1, h: 1 }

export function readImageEdits(o, obj) {
  if (o.crop !== undefined) {
    check(record(o.crop))
    const { x, y, w, h } = o.crop
    obj.crop = { x: number(x, 0, 1), y: number(y, 0, 1), w: number(w, 1e-8, 1), h: number(h, 1e-8, 1) }
    check(x + w <= 1 + 1e-10 && y + h <= 1 + 1e-10, '图片裁剪范围超出原图')
  }
  if (o.effects !== undefined) {
    check(record(o.effects))
    obj.effects = {}
    for (const k of ['gray', 'invert', 'white', 'dark']) {
      if (o.effects[k] === undefined) continue
      check(typeof o.effects[k] === 'boolean')
      obj.effects[k] = o.effects[k]
    }
    for (const k of ['brightness', 'contrast']) {
      if (o.effects[k] !== undefined) obj.effects[k] = number(o.effects[k], -100, 100)
    }
  }
}

// Crop coordinates always refer to the unmodified source. Translate the
// new centre in local axes first so a retained mark stays under its annotations.
export function setImageCrop(o, crop) {
  const a = o.crop || full, b = crop || full
  const w = o.w / a.w, h = o.h / a.h
  const dx = (b.x - a.x + (b.w - a.w) / 2) * w * (o.flipX ? -1 : 1)
  const dy = (b.y - a.y + (b.h - a.h) / 2) * h * (o.flipY ? -1 : 1)
  const rad = o.angle * Math.PI / 180, s = Math.sin(rad), c = Math.cos(rad)
  const width = Math.max(0.01, w * b.w), height = Math.max(0.01, h * b.h)
  o.x += (o.w - width) / 2 + dx * c - dy * s
  o.y += (o.h - height) / 2 + dx * s + dy * c
  o.w = width
  o.h = height
  if (b.w === 1 && b.h === 1) delete o.crop
  else o.crop = { ...b }
  return o
}

// Remove the white contribution instead of thresholding grey, preserving
// partial ink coverage along antialiased text and the source alpha channel.
// On a dark board lift the ink without changing red annotations to cyan.
export function removePaper(data, dark) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const low = Math.min(r, g, b), coverage = 255 - low
    if (coverage <= 4) {
      data[i + 3] = 0
      continue
    }
    const k = (dark ? 145 : 255) / coverage
    const offset = dark ? 255 - Math.max(r, g, b) * k : -low * k
    data[i] = r * k + offset
    data[i + 1] = g * k + offset
    data[i + 2] = b * k + offset
    data[i + 3] *= coverage / 255
  }
}

// Keep only a bounded display cache, keyed by the decoded bitmap (an asset
// ID alone could collide across projects). Never pin the original image.
const cache = []
const budget = 4_194_304
function paperImage(ctx, o, img, rect, dark, target) {
  const { a, b, c, d } = ctx.getTransform()
  // A little headroom avoids recomputing the pixels at each intermediate zoom.
  const grow = target ? 1 : 1.2
  const w = Math.min(Math.max(1, Math.round(rect[2])), Math.ceil(o.w * Math.hypot(a, b) * grow))
  const h = Math.min(Math.max(1, Math.round(rect[3])), Math.ceil(o.h * Math.hypot(c, d) * grow))
  const limit = target === 'thumbnail' ? 65536 : target === 'export' ? maxPixels : budget
  const scale = Math.min(1, Math.sqrt(limit / (w * h)), maxSide / Math.max(w, h))
  const width = Math.max(1, Math.floor(w * scale)), height = Math.max(1, Math.floor(h * scale))
  const key = [dark, ...rect].join(',')
  if (!target) {
    const index = cache.findIndex((item) => item.key === key && item.image.deref() === img &&
      item.canvas.width * grow >= width && item.canvas.height * grow >= height)
    if (index !== -1) {
      const [item] = cache.splice(index, 1)
      cache.unshift(item)
      return item.canvas
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const copy = canvas.getContext('2d', { willReadFrequently: true })
  copy.imageSmoothingQuality = 'high'
  copy.drawImage(img, ...rect, 0, 0, width, height)
  // Bound readback memory to about 1 MiB even on a full-size export.
  const step = Math.max(1, Math.floor(262144 / width))
  for (let y = 0; y < height; y += step) {
    const strip = copy.getImageData(0, y, width, Math.min(step, height - y))
    removePaper(strip.data, dark)
    copy.putImageData(strip, 0, y)
  }
  if (!target) {
    cache.unshift({ image: new WeakRef(img), canvas, key })
    let pixels = 0
    for (let i = 0; i < cache.length; i++) {
      const item = cache[i]
      const size = item.canvas.width * item.canvas.height
      const source = item.image.deref()
      if (i >= 16 || pixels + size > budget || !source || (i && item.key === key && source === img)) {
        item.canvas.width = item.canvas.height = 0
        cache.splice(i--, 1)
      } else pixels += size
    }
  }
  return canvas
}

// Called in the object's local frame from the board, thumbnail, selection
// copy, export and image editor. Never replace the source in project.assets.
export function paintImage(ctx, o, img, target) {
  const { w, h, flipX, flipY, effects: e = {} } = o
  if (!o.crop && !flipX && !flipY && !o.effects) {
    ctx.drawImage(img, 0, 0, w, h)
    return
  }
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height
  const crop = o.crop || full
  const rect = [crop.x * iw, crop.y * ih, crop.w * iw, crop.h * ih]
  const paper = e.white || e.dark ? paperImage(ctx, o, img, rect, !!e.dark, target) : null
  ctx.save()
  if (flipX || flipY) {
    ctx.translate(flipX ? w : 0, flipY ? h : 0)
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1)
  }
  const filters = []
  if (e.gray) filters.push('grayscale(1)')
  if (e.invert) filters.push('invert(1)')
  if (e.brightness) filters.push('brightness(' + (100 + e.brightness) + '%)')
  if (e.contrast) filters.push('contrast(' + (100 + e.contrast) + '%)')
  if (filters.length) ctx.filter = filters.join(' ')
  if (paper) ctx.drawImage(paper, 0, 0, w, h)
  else ctx.drawImage(img, ...rect, 0, 0, w, h)
  ctx.restore()
  if (paper && target) paper.width = paper.height = 0
}
