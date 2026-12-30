import { readDraft } from './drafts.js'
import { archive, archiveWarning, copyKey, forgetRecord, indexKey, records } from './recoveryStore.js'
import { icon, esc } from './ui.js'
import { validate } from './validate.js'
import { queueThumbnail } from './thumbnails.js'

export function rememberFile(db, doc, filename) {
  if (db) return archive(db, doc, 'file', filename)
}

const labels = { file: '工程副本', switch: '切换前', manual: '手动', timer: '定时' }
const symbols = { file: 'FilePenLine', switch: 'ArrowRightLeft', manual: 'Bookmark', timer: 'HardDrive' }
const name = (row) => row.filename || row.name || '未命名工程'

function details(row) {
  const when = new Date(row.time).toLocaleString('zh-CN', { hour12: false })
  const count = Number.isInteger(row.objects) ? ' · ' + row.objects + ' 项' : ''
  return '<span class="recovery-summary"><strong>' + esc(name(row)) + '</strong><small>' +
    esc(when) + '　' + labels[row.kind] + '　' + row.pages + ' 页' + count + '</small></span>'
}

function entry(row, index) {
  return '<div class="recovery-item"><button type="button" data-restore="' + index + '" title="' +
    esc(name(row)) + '">' + icon(symbols[row.kind], 22) + details(row) + '</button>' +
    '<button type="button" data-forget="' + index + '" aria-label="移除 ' + esc(name(row)) +
    '" title="移除记录">' + icon('Trash2', 19) + '</button></div>'
}

async function loadCopy(db, row) {
  const blob = await readDraft(db, copyKey(row.id))
  if (!(blob instanceof Blob) || blob.size !== row.size) throw Error()
  const doc = JSON.parse(await blob.text())
  return { doc: validate(doc), view: doc.boardView }
}

export function recoveryDialog({ db, dialog, modal, switchProject, toast, localProject, protectDraft, previewArea }) {
  if (!db) return toast('本机草稿不可用，请另存工程文件')
  let rows = [], files = true, choice = null, busy = false
  modal('最近与历史',
    '<div id="recovery"><div class="recovery-head">' +
    '<button type="button" data-show="file">最近工程</button>' +
    '<button type="button" data-show="draft">历史草稿</button>' +
    '<button type="button" id="recoveryCreate">' + icon('BookmarkPlus', 20) + '新建恢复点</button>' +
    '</div><p class="recovery-note"></p><div class="recovery-list">正在读取…</div></div>' +
    '<div id="recoveryConfirm" hidden></div><p id="recoveryStatus" role="status"></p>',
    '完成', () => {
      if (busy) return false
      if (!choice) return
      if (!choice.remove) return restore(choice.copy)
      update('delete', choice.row)
      return false
    })
  const panel = dialog.querySelector('#recovery')
  const list = panel.querySelector('.recovery-list')
  const check = dialog.querySelector('#recoveryConfirm')
  const note = dialog.querySelector('#recoveryStatus')
  const create = panel.querySelector('#recoveryCreate')
  const cancel = dialog.querySelector('[data-act=cancel]')
  const primary = dialog.querySelector('.primary')
  const heading = dialog.querySelector('h2')
  const open = () => panel.isConnected && dialog.open

  function release() {
    choice?.dispose?.()
    choice = null
  }

  function browse() {
    release()
    panel.hidden = false
    check.hidden = cancel.hidden = true
    heading.textContent = '最近与历史'
    primary.classList.remove('destructive')
    primary.textContent = '完成'
  }

  function show() {
    panel.querySelector('[data-show=file]').setAttribute('aria-pressed', files)
    panel.querySelector('[data-show=draft]').setAttribute('aria-pressed', !files)
    panel.querySelector('.recovery-note').textContent = files
      ? '打开或保存时的本机副本，不会同步原文件的后续修改。'
      : '切换工程前备份，编辑时每 5 分钟创建恢复点。'
    list.innerHTML = rows.map((row, i) => (row.kind === 'file') === files ? entry(row, i) : '').join('') ||
      '<div class="recovery-empty">' + icon(files ? 'FolderOpen' : 'Bookmark', 28) +
      (files ? '暂无最近工程' : '暂无历史草稿') + '</div>'
    note.textContent = archiveWarning
    list.scrollTop = 0
  }

  function confirm(row, remove) {
    choice = { row, remove }
    panel.hidden = true
    note.textContent = ''
    check.hidden = cancel.hidden = false
    heading.textContent = remove ? '移除这条记录？' : '恢复本机副本？'
    check.innerHTML = '<div class="draft-details">' + details(row) + '</div><p>' +
      (remove ? '当前工程、上一份草稿和已保存的文件不会改变。' :
        '当前非空工程将保留为上一份草稿。恢复后可另存为新的工程文件。') + '</p>'
    primary.classList.toggle('destructive', remove)
    primary.textContent = remove ? '移除' : '恢复'
    cancel.focus()
    if (!remove) {
      choice.copy = loadCopy(db, row).catch(() => null)
      if (previewArea) {
        const canvas = document.createElement('canvas')
        canvas.setAttribute('aria-label', '恢复预览')
        const summary = check.querySelector('.draft-details')
        summary.classList.add('recovery-preview')
        summary.prepend(canvas)
        preview(choice, canvas)
      }
    }
  }

  // Same-named classes can look identical in the list. Decode only the
  // selected copy and release the preview when cancelled or closed.
  async function preview(target, canvas) {
    const result = await target.copy
    if (!open() || target !== choice || !result) return
    const { doc } = result
    const page = doc.boards.find((board) => board.id === doc.active)
    const area = previewArea(page)
    // A later revision may have replaced an image under the same source
    // key. Do not reuse the active workspace's decoded pixels for it.
    const assets = {}
    const objects = page.objects.map((o) => {
      if (o.type !== 'image') return o
      const src = 'recovery:' + o.src
      assets[src] = doc.assets[o.src]
      return { ...o, src }
    })
    target.dispose = queueThumbnail(canvas, { objects }, area, assets)
  }

  async function update(action, row) {
    busy = true
    create.disabled = cancel.disabled = primary.disabled = true
    try {
      if (action === 'create') {
        const doc = localProject()
        validate(doc)
        if (await archive(db, doc, 'manual')) files = false
      } else if (action === 'delete') {
        await forgetRecord(db, row.id)
      }
      rows = records(await readDraft(db, indexKey))
      if (!open()) return
      if (action === 'load') files = !rows.length || rows.some((row) => row.kind === 'file')
      browse()
      show()
    } catch {
      if (open()) note.textContent = action === 'create' ? '无法创建恢复点，请另存工程文件。' :
        action === 'delete' ? '未能移除记录。' : '无法读取本机历史记录。'
    } finally {
      busy = false
      create.disabled = protectDraft
      cancel.disabled = primary.disabled = false
    }
  }

  async function restore(copy) {
    try {
      const loaded = await copy
      if (loaded) return await switchProject(loaded.doc, 'recover', loaded.view)
    } catch {
      // A corrupt or stale payload cannot replace the active board.
    }
    toast('本机副本无法打开，保留当前工程')
  }
  dialog.addEventListener('close', release, { once: true })

  cancel.onclick = (event) => {
    event.stopPropagation()
    if (!busy) browse()
  }
  panel.onclick = (event) => {
    const el = event.target.closest('button')
    if (!el || busy) return
    if (el === create) return update('create')
    if (el.dataset.show) {
      files = el.dataset.show === 'file'
      return show()
    }
    const target = rows[el.dataset.restore ?? el.dataset.forget]
    if (target) confirm(target, el.hasAttribute('data-forget'))
  }
  browse()
  update('load')
}
