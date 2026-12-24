import { btn, esc, icon } from './ui.js'
import { previewOrder } from './pageOrder.js'
import { pageThumbnails } from './thumbnails.js'

// Build only the controls the user reveals. A project can contain thousands of pages.
function actionsFor(row, single) {
  if (row.children.length === 1) {
    const id = row.firstElementChild.dataset.act.split(':')[1]
    const actions = document.createElement('div')
    actions.className = 'wb-page-actions'
    actions.inert = true
    actions.innerHTML = [
      ['renameTab', 'FilePenLine', '重命名'],
      ['cloneTab', 'Files', '复制'],
      ['removeTab', 'Trash2', '删除'],
    ].map(([key, glyph, label]) =>
      btn(key + ':' + id, glyph, label + '画布', '', '<span>' + label + '</span>', 20, single && key === 'removeTab')
    ).join('')
    row.append(actions)
    // Establish the offscreen start position before the first transition.
    actions.getBoundingClientRect()
  }
  return row.lastElementChild
}

function settle(row, open) {
  const title = row.firstElementChild, actions = row.lastElementChild
  if (!open && actions.contains(document.activeElement)) title.focus({ preventScroll: true })
  actions.inert = !open
  title.setAttribute('aria-expanded', open)
  row.classList.remove('sliding')
  row.style.removeProperty('--reveal')
  row.classList.toggle('open', open)
}

export function closePageSlide(menu) {
  const row = menu.querySelector('.wb-page.open, .wb-page.sliding')
  if (row) settle(row, false)
  return !!row
}

export function pageMenu(doc, board, movePage, previewArea) {
  const root = document.createElement('div')
  root.className = 'wb-page-menu'
  const single = doc.boards.length === 1
  root.innerHTML = '<div class="wb-list" role="list" aria-label="画布列表">' +
    doc.boards.map((page, i) =>
      '<div class="wb-page" role="listitem"><button type="button" ' +
        (page === board ? 'class="wb-page-name active" aria-current="page"' : 'class="wb-page-name"') +
        ' aria-expanded="false" data-act="tab:' + page.id +
        '" title="' + esc(page.name) + '" aria-label="' + esc(page.name) + '" aria-keyshortcuts="ArrowLeft Shift+F10">' +
        '<b>' + (i + 1) + '</b><i class="wb-preview" aria-hidden="true"></i><span>' + esc(page.name) + '</span>' +
        (page === board ? icon('Check', 18) : '') + '</button></div>'
    ).join('') + '</div><div class="wb-page-footer">' +
    btn('add', 'Plus', '新建画布  Ctrl+T', '', '', 24) + '</div>'
  const list = root.firstElementChild
  const previews = pageThumbnails(list, doc, previewArea)
  root.refreshPreview = previews.refresh
  root.dispose = () => {
    root.cancelGesture()
    previews.dispose()
  }
  const collapse = () => closePageSlide(root)
  function expand(row) {
    if (!row.classList.contains('open')) {
      collapse()
      actionsFor(row, single)
      settle(row, true)
    }
  }

  let drag, suppressClick = false
  function startOrder() {
    collapse()
    suppressClick = true
    drag.order = previewOrder(list, drag.row, drag.y, movePage)
  }
  // Leave vertical panning native until the hold wins. Changing touch-action
  // after pointerdown would be too late to prevent Chromium taking the drag.
  list.addEventListener('touchmove', (e) => {
    if ((drag?.width || drag?.order) && e.cancelable) e.preventDefault()
  }, { passive: false })
  list.onscroll = () => {
    if (drag?.order) drag.order.render()
    else if (drag && list.scrollTop !== drag.scroll) root.cancelGesture()
  }
  list.onpointerdown = (e) => {
    if (drag) return root.cancelGesture()
    if (e.button !== 0 || !e.isPrimary) return
    suppressClick = false
    const row = e.target.closest('.wb-page')
    if (!row) return
    const button = e.target.closest('button') || row
    const sortable = !single && button === row.firstElementChild
    const mouse = e.pointerType === 'mouse'
    drag = {
      row, id: e.pointerId, x: e.clientX, y: e.clientY, scroll: list.scrollTop,
      open: row.classList.contains('open'), sortable, mouse,
    }
    if (sortable && !mouse) drag.timer = setTimeout(startOrder, 450)
    // Keep taps on the original button even if a drag ends over an action.
    if (e.isTrusted) button.setPointerCapture(e.pointerId)
  }
  list.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return
    if (drag.order) return drag.order.move(e.clientY)
    const { row, x, y, open } = drag
    const dx = x - e.clientX, dy = Math.abs(y - e.clientY)
    if (!drag.width) {
      if (Math.max(Math.abs(dx), dy) < 8) return
      clearTimeout(drag.timer)
      suppressClick = true
      if (dy >= Math.abs(dx) && drag.sortable && drag.mouse) {
        startOrder()
        return drag.order.move(e.clientY)
      }
      if (Math.abs(dx) <= dy || (!open && dx < 0)) {
        collapse()
        drag = null
        return
      }
      if (!open) collapse()
      drag.width = actionsFor(row, single).offsetWidth
      row.classList.add('sliding')
    }
    const reveal = Math.max(0, Math.min(drag.width, (open ? drag.width : 0) + dx))
    row.style.setProperty('--reveal', reveal + 'px')
    drag.reveal = reveal
  }
  function finish(drop) {
    const { row, width, reveal, open, order, timer } = drag
    clearTimeout(timer)
    drag = null
    if (order) order.finish(drop)
    else if (width) settle(row, drop ? reveal > width * (open ? 0.75 : 0.25) : open)
  }
  root.cancelGesture = () => {
    if (!drag) return false
    suppressClick = true
    finish(false)
    return true
  }
  list.onpointerup = list.onpointercancel = list.onlostpointercapture = (e) => {
    if (e.pointerId === drag?.id) finish(e.type === 'pointerup')
  }
  list.oncontextmenu = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (drag || e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents) return
    const row = e.target.closest('.wb-page')
    if (!row || row.classList.contains('open')) collapse()
    else expand(row)
  }
  root.onclick = (e) => {
    const actions = e.target.closest('.wb-page-actions')
    const onTitle = e.target.closest('.wb-page-name')
    // Chromium may synthesize a click after a swipe or a completed drop.
    if ((suppressClick && e.detail && list.contains(e.target)) || actions?.inert ||
        (onTitle?.getAttribute('aria-expanded') === 'true')) {
      e.stopPropagation()
      if (!suppressClick || !e.detail) collapse()
    } else if (!e.target.closest('button')) collapse()
    suppressClick = false
  }
  root.onkeydown = (e) => {
    // A native fullscreen change may arrive after the pointer is released.
    if (e.key === 'F11') {
      root.cancelGesture()
      return
    }
    if (e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return
    e.stopPropagation()
    if (drag?.order) return e.preventDefault()
    const row = e.target.closest('.wb-page')
    if (e.key === 'ArrowLeft' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault()
      if (row) {
        expand(row)
        row.lastElementChild.firstElementChild.focus()
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      collapse()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      collapse()
      const next = e.key === 'ArrowDown' ? row?.nextElementSibling : row ? row.previousElementSibling : list.lastElementChild
      if (next) next.firstElementChild.focus()
      else if (e.key === 'ArrowDown') root.lastElementChild.firstElementChild.focus()
    }
  }
  return root
}
