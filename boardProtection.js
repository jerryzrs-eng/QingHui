import { clamp, unit, units } from './model.js'
import { paintedRect } from './infinite.js'
import { btn, esc, icon, toolName } from './ui.js'

function viewCleanup(board, view) {
  const left = board.infinite ? view.x : Math.max(view.x, 0)
  const top = board.infinite ? view.y : Math.max(view.y, 0)
  const right = Math.min(view.x + view.w, board.infinite ? Infinity : board.w)
  const bottom = Math.min(view.y + view.h, board.infinite ? Infinity : board.h)
  const protectedGroups = new Set(), groups = new Map(), references = new Map()
  function contained(o) {
    if (o.locked || o.hidden || !o.opacity || o.revealed) return false
    if (o.type !== 'image' && o.fill === 'none' && (o.stroke === 'none' || !o.sw)) return false
    const r = paintedRect(o)
    // Unlike round joins, a rotated strokeRect can extend beyond half a pen width.
    const angle = o.angle * Math.PI / 180
    const extra = (o.type === 'image' || o.cover) && o.stroke !== 'none'
      ? (Math.abs(Math.sin(angle)) + Math.abs(Math.cos(angle)) - 1) * o.sw / 2 : 0
    return r.x - extra >= left && r.y - extra >= top &&
      r.x + r.w + extra <= right && r.y + r.h + extra <= bottom
  }
  for (const o of board.objects) {
    const id = unit(o)
    if (o.groups.length) groups.set(o.id, id)
    if (!protectedGroups.has(id) && !contained(o)) protectedGroups.add(id)
    if (!o.startLink && !o.endLink && !o.construction && !o.analysis) continue
    if (!references.has(id)) references.set(id, [])
    for (const ref of [o.startLink?.id, o.endLink?.id, o.construction?.ref, o.analysis?.ref])
      if (ref) references.get(id).push(ref)
  }
  // A retained diagram must not lose its anchors or geometry. Visit added
  // groups too, without recursion or looping on reciprocal angle references.
  for (const id of protectedGroups) {
    const refs = references.get(id)
    if (refs) for (const ref of refs) protectedGroups.add(groups.get(ref) ?? ref)
  }
  const keep = board.objects.filter((o) => protectedGroups.has(unit(o)))
  return { keep, outside: false, hidden: false, count: board.objects.length - keep.length }
}

// A locked member protects the entire group, including old imported projects
// with mixed visibility. Pen-like geometry created by smart ink is a shape.
export function cleanupPlan(board, mode, view) {
  if (mode === 'view') return viewCleanup(board, view)
  const protectedGroups = new Set(board.objects.filter((o) => o.locked).map(unit))
  const keep = []
  let outside = false, hidden = false
  for (const o of board.objects) {
    const remove = mode === 'all' || (!protectedGroups.has(unit(o)) &&
      (mode === 'free' || (mode === 'ink' && o.type === 'pen' && !o.groups.length)))
    if (!remove) {
      keep.push(o)
      continue
    }
    if (o.hidden) hidden = true
    if (board.infinite && !outside) {
      const r = paintedRect(o)
      outside = r.x < view.x || r.y < view.y || r.x + r.w > view.x + view.w || r.y + r.h > view.y + view.h
    }
  }
  return { keep, outside, hidden, count: board.objects.length - keep.length }
}

// The overlay is transient DOM, not a document object. Numbered targets allow
// direct unlocking. The list also reaches overlapping, hidden and distant items.
export function lockPicker(board, camera, unlock) {
  const groups = units(board.objects.filter((o) => o.locked))
  if (!groups.length) return false
  const picker = document.createElement('dialog')
  picker.id = 'lockPicker'
  picker.setAttribute('aria-label', '管理锁定内容')
  picker.innerHTML = '<div class="lock-tools"><strong>点选解锁</strong>' +
    btn('lockList', 'Layers', '锁定列表', '', '列表 · ' + groups.length) +
    btn('lockExit', 'X', '退出解锁', '', '退出') + '</div><div class="lock-list" hidden></div>'
  const list = picker.querySelector('.lock-list')
  const targets = document.createElement('div')
  picker.prepend(targets)
  const toggle = picker.querySelector('[data-act=lockList]')
  const cancel = picker.querySelector('[data-act=lockExit]')
  cancel.autofocus = true
  let shown = 0
  const labels = groups.map((items, i) => {
    const first = items[0]
    const title = first.groups.length ? '组合 · ' + items.length + ' 项' :
      first.name || first.text || toolName(first.type) || '对象'
    const name = (i + 1) + '　' + title.slice(0, 42)
    let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
    for (const o of items) {
      if (o.hidden) continue
      const r = paintedRect(o)
      x = Math.min(x, camera.ox + r.x * camera.z)
      y = Math.min(y, camera.oy + r.y * camera.z)
      right = Math.max(right, camera.ox + (r.x + r.w) * camera.z)
      bottom = Math.max(bottom, camera.oy + (r.y + r.h) * camera.z)
    }
    const visible = right >= 0 && bottom >= 0 && x < innerWidth && y < innerHeight
    if (visible && shown < 300) {
      shown++
      const item = document.createElement('button')
      item.className = 'lock-target'
      item.dataset.unlock = i
      item.setAttribute('aria-label', '解锁 ' + name)
      const left = clamp(x - 5, 0, innerWidth - 48), top = clamp(y - 5, 0, innerHeight - 48)
      Object.assign(item.style, {
        left: left + 'px', top: top + 'px',
        width: clamp(right + 5 - left, 48, innerWidth - left) + 'px',
        height: clamp(bottom + 5 - top, 48, innerHeight - top) + 'px',
      })
      item.innerHTML = '<span>' + icon('LockKeyhole', 16) + (i + 1) + '</span>'
      targets.append(item)
    }
    return name + (visible ? '' : first.hidden ? '（隐藏）' : '（屏外）')
  })
  let offset = 0
  function nextBatch() {
    for (const label of labels.slice(offset, offset + 60)) {
      const row = document.createElement('button')
      row.dataset.unlock = offset++
      row.innerHTML = '<span>' + esc(label) + '</span>' + icon('LockKeyholeOpen', 18)
      list.append(row)
    }
    if (offset < labels.length) {
      const more = document.createElement('button')
      more.textContent = '显示更多'
      more.onclick = () => { more.remove(); nextBatch() }
      list.append(more)
    }
  }
  nextBatch()
  function showList(open) {
    list.hidden = !open
    toggle.setAttribute('aria-expanded', open)
  }
  showList(!shown)
  toggle.onclick = () => showList(list.hidden)
  cancel.onclick = () => picker.close()
  picker.onclick = (e) => {
    const target = e.target.closest('[data-unlock]')
    if (target) {
      picker.close()
      unlock(unit(groups[+target.dataset.unlock][0]))
    } else if (e.target === picker) picker.close()
  }
  const dismiss = () => picker.close()
  window.addEventListener('resize', dismiss)
  picker.onclose = () => {
    window.removeEventListener('resize', dismiss)
    picker.remove()
  }
  document.body.append(picker)
  picker.showModal()
  return true
}
