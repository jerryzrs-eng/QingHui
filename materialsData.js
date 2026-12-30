import { blank, cloneList, paint, readBitmap, uid, units } from './model.js'
import { strokeOnly } from './shapes.js'
import { validate } from './validate.js'
import { check, list, record } from './validateValues.js'
import { syncConnections } from './connections.js'
import { contentBounds } from './infinite.js'

const maxFile = 64 * 1024 * 1024
const maxItems = 4096
const format = 'qinghui-materials'
export const uncategorized = '未分类'

function label(value, length) {
  check(typeof value === 'string' && value.trim() && value.length <= length &&
    !/[\u0000-\u001f\u007f]/.test(value), '素材名称或分类无效')
  return value.trim()
}

// Make one bounded local preview at capture/import time. Browsing a full
// shelf of large, scanned questions never needs their original sources.
// Also verify actual image decoding, not just the raster signature.
async function thumbnail(objects, assets, bg) {
  const canvas = document.createElement('canvas')
  const { x, y, w, h } = contentBounds(objects)
  canvas.width = 336
  canvas.height = 192
  const scale = Math.min(canvas.width / w, canvas.height / h)
  const ctx = canvas.getContext('2d')
  try {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.translate((canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2)
    ctx.scale(scale, scale)
    ctx.translate(-x, -y)
    let start = performance.now()
    for (const o of objects) {
      if (performance.now() - start > 12) {
        await new Promise(requestAnimationFrame)
        start = performance.now()
      }
      if (o.type !== 'image') {
        const thin = o.sw > 0 && o.sw * scale < 2 && strokeOnly(o.type)
        paint(ctx, thin ? { ...o, sw: Math.min(5 * o.sw, 2 / scale) } : o)
        continue
      }
      const bitmap = await readBitmap(assets[o.src]).catch(() => {
        throw Error('素材中有损坏或过大的图片')
      })
      try {
        paint(ctx, o, bitmap, 'thumbnail')
      } finally {
        bitmap.removeAttribute('src')
      }
    }
    const image = await new Promise(resolve => canvas.toBlob(resolve))
    check(image, '无法生成预览，请重试')
    return image
  } finally {
    canvas.width = canvas.height = 0
  }
}

// Use the project validator for every kind of object and all its references.
// Only objects and embedded rasters survive. Never import a page, lesson,
// camera or project flags from a material pack.
async function material(data) {
  check(record(data) && data.bg, '素材格式无效')
  const board = { ...blank(), bg: data.bg, objects: data.objects }
  const doc = validate({ version: 1, name: '', active: board.id, boards: [board],
    assets: data.assets, snap: false, grid: false, guides: false })
  const page = doc.boards[0]
  syncConnections(page)
  const { objects, bg } = page
  check(objects.length && objects.every(o => !o.hidden && !o.locked) && objects.some(o => o.opacity),
    '素材须包含可见对象，且不能有隐藏或锁定对象')
  if (units(objects).length > 1) {
    const group = uid()
    for (const o of objects) {
      check(o.groups.length < 256, '组合层级过多')
      o.groups.unshift(group)
    }
  }
  // A pack may use the same source keys as the active board. Keep thumbnail
  // lookups independent from the editor bitmap cache, even for "poster".
  const assets = {}, ids = new Map()
  for (const o of objects) if (o.type === 'image') {
    if (!ids.has(o.src)) {
      const id = uid()
      ids.set(o.src, id)
      assets[id] = doc.assets[o.src]
    }
    o.src = ids.get(o.src)
  }
  check(ids.size === Object.keys(doc.assets).length, '素材中有未引用的图片')
  const body = new Blob([JSON.stringify({ bg, objects, assets })])
  check(body.size <= maxFile - 1024, '单份素材过大，请缩小图片或拆分收藏')
  return { body, bg, preview: await thumbnail(objects, assets, bg) }
}

export function capture(list, bg, assets) {
  const sources = {}
  for (const o of list) if (o.type === 'image') sources[o.src] = assets[o.src]
  // cloneList also drops dangling references to unselected objects.
  return material({ objects: cloneList(list), assets: sources, bg })
}

export async function place(entry, area, page, assets) {
  const data = JSON.parse(await entry.body.text())
  check(page.objects.length + data.objects.length <= 50000, '当前画布对象过多，请换一页插入')
  const objects = cloneList(data.objects)
  const bounds = contentBounds(objects)
  const dx = area.x + (area.w - bounds.w) / 2 - bounds.x
  const dy = area.y + (area.h - bounds.h) / 2 - bounds.y
  const added = {}, ids = new Map()
  if (Object.keys(data.assets).length) {
    // Repeated pastes of one photograph should still save just one raster.
    const sources = new Map(Object.entries(assets).map(([k, url]) => [url, k]))
    for (const [src, url] of Object.entries(data.assets)) {
      if (!sources.has(url)) {
        const key = uid()
        sources.set(url, key)
        added[key] = url
      }
      ids.set(src, sources.get(url))
    }
  }
  for (const o of objects) {
    o.x += dx
    o.y += dy
    check(Math.abs(o.x) <= 1e7 && Math.abs(o.y) <= 1e7, '超出画布坐标范围，请返回画布中心')
    if (o.type === 'image') o.src = ids.get(o.src)
  }
  return { objects, added }
}

// Bodies stay as immutable Blob handles while browsing, renaming and
// exporting. The cached preview never enters a migration file.
export function pack(rows) {
  check(rows.length && rows.length <= maxItems, '请选择分类分批导出，每包最多 4096 份素材')
  const parts = ['{"format":"' + format + '","version":1,"items":[']
  rows.forEach(({ name, category, body }, i) => {
    if (i) parts.push(',')
    parts.push('{"name":', JSON.stringify(name), ',"category":', JSON.stringify(category), ',"data":', body, '}')
  })
  parts.push(']}')
  const blob = new Blob(parts, { type: 'application/octet-stream' })
  check(blob.size <= maxFile, '素材包超过 64 MB，请按分类或单项分批导出')
  return blob
}

export async function unpack(file, progress) {
  check(file.size <= maxFile, '素材包超过 64 MB，请在原设备上分批导出')
  let data
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw Error('请选择有效的 .qhlib 素材包')
  }
  check(data?.format === format && data.version === 1, '无法识别此版本的素材包')
  const rows = []
  for (const entry of list(data.items, maxItems, 1)) {
    progress(rows.length + 1, data.items.length)
    check(record(entry))
    const name = label(entry.name, 64), category = label(entry.category, 24)
    rows.push({ name, category, ...await material(entry.data) })
    entry.data = null
  }
  return rows
}

export function openShelf() {
  return new Promise((resolve, reject) => {
    // Keep this independent of the versioned draft store and undo snapshots.
    const req = indexedDB.open('qinghui-materials', 1)
    req.onupgradeneeded = () =>
      req.result.createObjectStore('items', { keyPath: 'id', autoIncrement: true })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// All rows of one imported pack commit atomically. Resolve collisions in
// the same read/write transaction so a second window cannot clobber a name.
export function shelf(db, action, entries = []) {
  return new Promise((resolve, reject) => {
    let result, error
    const tx = db.transaction('items', action ? 'readwrite' : 'readonly')
    const store = tx.objectStore('items')
    const req = store.getAll()
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(error || Error('无法保存素材，请检查磁盘空间后重试'))
    req.onsuccess = () => {
      const rows = req.result
      result = { rows, renamed: 0 }
      if (!action) return
      try {
        const names = new Set(rows.map(o => o.category + '\n' + o.name)), counters = new Map()
        for (const item of entries) {
          const original = item.id && rows.find(o => o.id === item.id)
          if (item.id) {
            check(original, '素材已删除，请重新打开素材库')
            if (action === 'delete') {
              store.delete(item.id)
              rows.splice(rows.indexOf(original), 1)
              continue
            }
            names.delete(original.category + '\n' + original.name)
          }
          const name = label(item.name, 64), category = label(item.category, 24)
          const prefix = category + '\n'
          let next = name
          if (names.has(prefix + next)) {
            check(action === 'import', '此分类中已有同名素材，请更换名称')
            let n = counters.get(prefix + name) || 2
            do {
              const suffix = ' (' + n++ + ')'
              next = name.slice(0, 64 - suffix.length) + suffix
            } while (names.has(prefix + next))
            counters.set(prefix + name, n)
            result.renamed++
          }
          names.add(prefix + next)
          if (original) {
            original.name = next
            original.category = category
            store.put(original)
          } else {
            const row = { name: next, category, body: item.body, bg: item.bg, preview: item.preview }
            store.add(row).onsuccess = e => { row.id = e.target.result }
            rows.push(row)
          }
        }
      } catch (e) {
        error = e
        tx.abort()
      }
    }
  })
}
