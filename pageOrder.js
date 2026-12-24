import { clamp } from './model.js'

// Keep the captured button in place in the DOM until release. Only the rows
// crossed by the pointer need new offsets and preview page numbers.
export function previewOrder(list, row, startY, movePage) {
  const rows = list.children
  const from = Array.prototype.indexOf.call(rows, row)
  const h = row.offsetHeight, startScroll = list.scrollTop
  const { top, bottom } = list.getBoundingClientRect()
  const edge = Math.min(42, (bottom - top) / 4)
  let to = from, y = startY, frame, lastTime, speed = 0, crossedEdge = false
  list.classList.add('reordering')
  row.classList.add('moving')

  function place(next) {
    if (to === next) return
    for (let i = Math.min(to, next); i <= Math.max(to, next); i++) {
      if (i === from) continue
      const shift = i > from && i <= next ? -1 : i < from && i >= next ? 1 : 0
      rows[i].style.transform = shift ? 'translateY(' + shift * 100 + '%)' : ''
      rows[i].querySelector('b').textContent = i + shift + 1
    }
    row.querySelector('b').textContent = next + 1
    to = next
  }
  function render() {
    const scroll = list.scrollTop
    const delta = y - startY + scroll - startScroll
    const min = scroll - from * h
    row.style.transform = 'translateY(' + clamp(delta, min, min + bottom - top - h) + 'px)'
    place(clamp(from + Math.round(delta / h), 0, rows.length - 1))
  }
  function scrollEdge(now) {
    const before = list.scrollTop
    list.scrollTop += speed * clamp(now - lastTime, 1, 40)
    lastTime = now
    frame = list.scrollTop === before ? null : requestAnimationFrame(scrollEdge)
  }
  function move(clientY) {
    y = clientY
    render()
    // Grabbing a partially visible row and pulling it inward must not start
    // scrolling in the opposite direction.
    const distance = Math.min(0, y - top - edge) + Math.max(0, y - bottom + edge)
    const direction = Math.sign(distance)
    if (Math.abs(y - startY) >= edge) crossedEdge = true
    const approaching = crossedEdge || (y - startY) * direction >= 8
    speed = approaching ? direction * clamp(Math.abs(distance) / edge, 0.15, 1) * 0.8 : 0
    if (speed && !frame) {
      lastTime = performance.now() - 16
      frame = requestAnimationFrame(scrollEdge)
    }
  }
  function finish(drop) {
    cancelAnimationFrame(frame)
    if (drop) render()
    list.classList.remove('reordering')
    row.classList.remove('moving')
    row.style.transform = ''
    if (from === to) return
    if (!drop || !movePage(row.firstElementChild.dataset.act.slice(4), to)) {
      place(from)
      return
    }
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) rows[i].style.transform = ''
    list.insertBefore(row, rows[to + (to > from ? 1 : 0)] || null)
    row.firstElementChild.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'nearest' })
  }
  return { move, render, finish }
}
