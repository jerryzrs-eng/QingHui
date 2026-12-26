import { clamp, unit, units } from './model.js'
import { paintedRect } from './infinite.js'
import { btn, esc, icon, toolName } from './ui.js'

// A locked member protects the entire group, including old imported projects
// with mixed visibility. Pen-like geometry created by smart ink is a shape.
export function cleanupPlan(board, mode, view) {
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
