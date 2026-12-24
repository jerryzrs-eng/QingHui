import { inkBounds, clamp, units } from './model.js'
import { btn } from './ui.js'

// Keep the controls in screen pixels. A large selection can fill the viewport,
// so try outer edges before falling back to visible space inside the frame.
export function placeQuickBar(bar, list, handles, objects, { W, H, ox, oy, z, whiteboard, copying }) {
  if (!list.length) {
    bar.hidden = true
    return
  }
  const items = list.map(inkBounds)
  const left = ox + z * Math.min(...items.map((r) => r.x))
  const top = oy + z * Math.min(...items.map((r) => r.y))
  const right = ox + z * Math.max(...items.map((r) => r.x + r.w))
  const bottom = oy + z * Math.max(...items.map((r) => r.y + r.h))
  const dock = whiteboard ? parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base')) : 0
  if (bottom < 0 || top > H || right < 0 || left > W) {
    bar.hidden = true
    return
  }
  const extra = units(list).length > 1 ? 'group'
    : list[0].groups.length ? 'ungroup' : list[0].type === 'text' ? 'edit' : ''
  if (bar.dataset.extra !== extra) {
    const buttons = {
      group: ['Group', '组合'],
      ungroup: ['Ungroup', '取消组合'],
      edit: ['FilePenLine', '编辑文字'],
    }
    bar.dataset.extra = extra
    bar.innerHTML = btn('copy', 'Copy', '复制') +
      (extra ? btn(extra, ...buttons[extra]) : '') +
      '<i></i>' + btn('delete', 'Trash2', '删除')
  }
  const copy = bar.firstElementChild
  copy.setAttribute('aria-pressed', String(copying))
  copy.title = copying ? '已复制 · 拖动选区创建副本，再点取消' : '复制 · 可拖动创建副本'
  bar.hidden = false

  const w = bar.offsetWidth, h = bar.offsetHeight
  const edge = 7, gap = 13
  const maxX = W - w - edge, maxY = H - dock - h - edge
  const cx = clamp((left + right - w) / 2, edge, maxX)
  const cy = clamp((top + bottom - h) / 2, edge, maxY)
  const points = handles.map((p) => ({ x: ox + p.x * z, y: oy + p.y * z }))
  const clear = ([x, y]) => x >= edge && y >= edge && x <= maxX && y <= maxY &&
    !points.some((p) => p.x > x - 12 && p.x < x + w + 12 && p.y > y - 12 && p.y < y + h + 12)
  const outside = [
    [cx, top - gap - h], [cx, top - gap - h - 26],
    [cx, bottom + gap], [cx, bottom + gap + 20],
    [right + gap, cy], [left - gap - w, cy],
  ].filter(clear)
  // Avoid covering a nearby selectable shape when another edge is free.
  const available = [...outside]
  const picked = new Set(list)
  for (const o of objects) {
    if (available.length === 0) break
    if (o.hidden || o.locked || picked.has(o)) continue
    const r = inkBounds(o)
    const l = ox + r.x * z, t = oy + r.y * z
    for (let i = available.length - 1; i >= 0; i--) {
      const [x, y] = available[i]
      if (x + w > l && x < l + r.w * z && y + h > t && y < t + r.h * z) available.splice(i, 1)
    }
  }
  const inside = [
    [cx, clamp(top + gap, edge, maxY)], [cx, clamp(bottom - gap - h, edge, maxY)],
    [maxX, edge], [edge, edge], [maxX, maxY], [edge, maxY],
  ]
  const [x, y] = available[0] || outside[0] || inside.find(clear) || [cx, edge]
  bar.style.left = Math.round(x) + 'px'
  bar.style.top = Math.round(y) + 'px'
}

export function showAngle(badge, angle, pointer, whiteboard) {
  badge.hidden = angle == null
  if (badge.hidden) return
  badge.textContent = angle + '°'
  const dock = whiteboard ? parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base')) : 0
  const x = pointer.x + 18, y = pointer.y - 46
  const w = badge.offsetWidth, h = badge.offsetHeight
  badge.style.left = clamp(x + w + 6 < innerWidth ? x : pointer.x - w - 18, 6, innerWidth - w - 6) + 'px'
  badge.style.top = clamp(y > 6 ? y : pointer.y + 18, 6, innerHeight - dock - h - 6) + 'px'
}
