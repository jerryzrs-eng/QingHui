import { btn, esc, icon } from './ui.js'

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

export function pageMenu(doc, board) {
  const root = document.createElement('div')
  root.className = 'wb-page-menu'
  const single = doc.boards.length === 1
  root.innerHTML = '<div class="wb-list" role="list" aria-label="画布列表">' +
    doc.boards.map((page, i) =>
      '<div class="wb-page" role="listitem"><button type="button" ' +
        (page === board ? 'class="wb-page-name active" aria-current="page"' : 'class="wb-page-name"') +
        ' aria-expanded="false" data-act="tab:' + page.id +
        '" title="' + esc(page.name) + '" aria-label="' + esc(page.name) + '" aria-keyshortcuts="ArrowLeft Shift+F10">' +
        '<b>' + (i + 1) + '</b><span>' + esc(page.name) + '</span>' +
        (page === board ? icon('Check', 18) : '') + '</button></div>'
    ).join('') + '</div><div class="wb-page-footer">' +
    btn('add', 'Plus', '新建画布  Ctrl+T', '', '', 24) + '</div>'
  const list = root.firstElementChild
  const collapse = () => closePageSlide(root)
  function expand(row) {
    if (!row.classList.contains('open')) {
      collapse()
      actionsFor(row, single)
      settle(row, true)
    }
  }

  let drag, swiped = false
  // Chromium can swallow the first tap after a fast swipe as a fling stop.
  // Intercept only an established horizontal drag and keep vertical scrolling native.
  list.addEventListener('touchmove', (e) => {
    if (drag?.width && e.cancelable) e.preventDefault()
  }, { passive: false })
  list.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || drag) return
    swiped = false
    const row = e.target.closest('.wb-page')
    if (!row) return
    drag = { row, id: e.pointerId, x: e.clientX, y: e.clientY, open: row.classList.contains('open') }
    // Keep taps on the original button even if a drag ends over an action.
    const button = e.target.closest('button') || row
    if (e.isTrusted) button.setPointerCapture(e.pointerId)
  }
  list.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return
    const { row, x, y, open } = drag
    const dx = x - e.clientX, dy = Math.abs(y - e.clientY)
    if (!drag.width) {
      if (Math.max(Math.abs(dx), dy) < 8) return
      swiped = true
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
  function end(e) {
    if (e.pointerId !== drag?.id) return
    const { row, width, reveal, open } = drag
    drag = null
    if (!row.classList.contains('sliding')) return
    const keep = e.type === 'pointerup' ? reveal > width * (open ? 0.75 : 0.25) : open
    settle(row, keep)
  }
  list.onpointerup = list.onpointercancel = list.onlostpointercapture = end
  list.oncontextmenu = (e) => {
    e.preventDefault()
    e.stopPropagation()
    const row = e.target.closest('.wb-page')
    if (!row || row.classList.contains('open')) collapse()
    else expand(row)
  }
  root.onclick = (e) => {
    const actions = e.target.closest('.wb-page-actions')
    const onTitle = e.target.closest('.wb-page-name')
    // A horizontal swipe can still be followed by a browser-generated click.
    if ((swiped && e.detail && list.contains(e.target)) || actions?.inert ||
        (onTitle?.getAttribute('aria-expanded') === 'true')) {
      e.stopPropagation()
      if (!swiped || !e.detail) collapse()
    } else if (!e.target.closest('button')) collapse()
    swiped = false
  }
  root.onkeydown = (e) => {
    if (e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return
    e.stopPropagation()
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
