import { icon, esc, toolName } from './ui.js'
import { capture, openShelf, pack, place, shelf, uncategorized, unpack } from './materialsData.js'

function button(key, glyph, title, label = '', attr = '') {
  return '<button type="button" data-material="' + key + '" title="' + esc(title) +
    '" aria-label="' + esc(title) + '" ' + attr + '>' + (glyph ? icon(glyph, 20) : '') + label + '</button>'
}

function suggested(objects, rows, category) {
  const o = objects[0]
  const title = objects.length > 1 ? '组合' : (o.name || o.text || toolName(o.type) || '素材')
  const prefix = title.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 48) || '素材'
  const existing = new Set(rows.filter(row => row.category === category).map(row => row.name))
  let name = prefix
  for (let n = 2; existing.has(name); n++) name = prefix + ' ' + n
  return name
}

// Queue only the cards in view and release buffers immediately when hidden.
// Even if decoding completes after filtering or closing, it cannot paint.
function previews(root, entries) {
  const visible = new Map()
  let closed = false
  function release(el) {
    const canvas = visible.get(el)
    if (canvas) canvas.width = canvas.height = 0
    visible.delete(el)
    el.replaceChildren()
  }
  async function show(el) {
    if (visible.has(el)) return
    const canvas = document.createElement('canvas')
    visible.set(el, canvas)
    let bitmap
    try {
      const entry = entries[+el.dataset.card]
      bitmap = await createImageBitmap(entry.preview)
      if (visible.get(el) !== canvas) return
      el.style.backgroundColor = entry.bg
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      el.append(canvas)
    } catch {
      if (visible.get(el) === canvas) el.textContent = '预览不可用'
    } finally {
      bitmap?.close()
    }
  }
  const observer = new IntersectionObserver(changes => {
    if (closed) return
    for (const change of changes) {
      if (change.intersectionRatio > 0) show(change.target)
      else release(change.target)
    }
  }, { root, threshold: .001 })
  for (const el of root.querySelectorAll('[data-card]')) observer.observe(el)
  return () => {
    closed = true
    observer.disconnect()
    for (const el of visible.keys()) release(el)
  }
}

export function openMaterials({ dialog, download, toast, save, list, page, assets, area, insert }) {
  if (dialog.open) return
  dialog.classList.add('materials-modal')
  dialog.setAttribute('aria-labelledby', 'materialsTitle')
  dialog.innerHTML = '<div class="materials"><div class="materials-head">' +
    icon('SquareStack', 24) + '<h2 id="materialsTitle">素材库</h2><div class="grow"></div>' +
    '<div class="materials-tools"></div>' + button('close', 'X', '关闭') +
    '</div><div class="materials-main"></div><div class="materials-foot">' +
    '<span role="status">正在打开素材库…</span><div class="materials-tools"></div></div>' +
    '<input type="file" accept=".qhlib" hidden></div>'
  const panel = dialog.firstElementChild
  const title = panel.querySelector('h2')
  const main = panel.querySelector('.materials-main')
  const [head, foot] = panel.querySelectorAll('.materials-tools')
  const note = panel.querySelector('[role=status]')
  const file = panel.querySelector('[type=file]')
  let db, rows = [], filtered = [], current, cleanup
  let category = '', query = '', busy = false, checking = false, scroll = 0
  const active = () => dialog.open && panel.isConnected

  function status(text, error = false) {
    note.classList.toggle('invalid', error)
    note.textContent = text
  }
  async function run(fn) {
    if (busy) return
    busy = true
    panel.setAttribute('aria-busy', 'true')
    try {
      await fn()
    } catch (error) {
      if (active()) status(error.name === 'Error' ? error.message : '无法读写素材，请检查本机存储', true)
    } finally {
      busy = false
      panel.removeAttribute('aria-busy')
    }
  }
  function exportRows(items, name) {
    download(pack(items), '轻绘素材-' + name + '.qhlib')
  }
  function categories() {
    const counts = new Map()
    for (const o of rows) counts.set(o.category, (counts.get(o.category) || 0) + 1)
    return [...counts].sort(([a], [b]) => a.localeCompare(b, 'zh-CN'))
  }

  function filter() {
    cleanup?.()
    const grid = main.querySelector('.materials-grid')
    filtered = rows.filter(o => (!category || o.category === category) &&
      (o.name + ' ' + o.category).toLowerCase().includes(query.toLowerCase())).reverse()
    grid.innerHTML = filtered.map(({ name, category }, i) =>
      '<div class="material-item" data-index="' + i + '">' +
      button('insert', '', '插入 ' + name, '<span class="material-preview" data-card="' + i + '"></span>' +
        '<span class="material-label">' + esc(name) + '</span>', 'class="material-insert"') +
      button('edit', 'Ellipsis', '管理 ' + name + ' · ' + category) + '</div>').join('') ||
      '<div class="materials-empty">' + icon(rows.length ? 'Search' : 'BookmarkPlus', 35) +
      (rows.length ? '没有匹配的素材' : '选中画布上的对象后，可以在这里收藏。') + '</div>'
    cleanup = previews(grid, filtered)
    const caption = query ? '导出结果' : category ? '导出分类' : '导出全部'
    foot.innerHTML = button('export', 'Download', caption, caption, filtered.length ? '' : 'disabled')
    status('本机素材 · ' + filtered.length + ' 份')
    grid.scrollTop = scroll
  }

  function browse() {
    main.inert = false
    current = null
    dialog.classList.remove('material-editing')
    title.textContent = '素材库'
    head.innerHTML = button('import', 'FolderOpen', '导入素材包', '导入') +
      button('new', 'BookmarkPlus', '收藏选区', '收藏选区', list.length ? 'class="primary"' : 'disabled')
    if (!rows.some(o => o.category === category)) category = ''
    const tabs = [['', rows.length], ...categories()]
    main.innerHTML = '<div class="materials-categories">' + tabs.map(([name, count]) =>
      '<button type="button" data-category="' + esc(name) + '" aria-pressed="' + (name === category) +
      '" title="' + esc(name || '全部') + '"><span>' + esc(name || '全部') + '</span><small>' +
      count + '</small></button>').join('') + '</div><div class="materials-page">' +
      '<label class="materials-find">' + icon('Search', 18) +
      '<input aria-label="搜索素材" placeholder="搜索素材" type="search" value="' + esc(query) +
      '"></label><div class="materials-grid"></div></div>'
    main.querySelector('.materials-find input').oninput = e => {
      query = e.target.value.trim()
      scroll = 0
      filter()
    }
    main.querySelector('[aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'nearest' })
    filter()
  }

  async function edit(entry) {
    const folder = category || uncategorized
    current = entry || { name: suggested(list, rows, folder), category: folder, ...await capture(list, page.bg, assets) }
    scroll = main.querySelector('.materials-grid')?.scrollTop || 0
    cleanup?.()
    dialog.classList.add('material-editing')
    title.textContent = entry ? '管理素材' : '收藏素材'
    head.innerHTML = entry ? button('exportItem', 'Download', '导出此素材', '导出') : ''
    status('')
    const names = new Set([uncategorized, ...categories().map(([name]) => name)])
    main.innerHTML = '<div class="material-fields"><div class="material-preview" data-card="0"></div>' +
      '<label>名称<input type="text" name="materialName" maxlength="64" value="' + esc(current.name) + '"></label>' +
      '<label>分类<input type="text" name="materialCategory" maxlength="24" placeholder="输入新分类" value="' +
      esc(current.category) + '"></label><div class="material-choices">' + [...names].map(name =>
        '<button type="button" data-category="' + esc(name) + '" aria-pressed="' + (current.category === name) +
        '">' + esc(name) + '</button>').join('') + '</div></div>'
    const input = main.querySelector('[name=materialCategory]')
    input.oninput = () => {
      for (const el of main.querySelectorAll('[data-category]'))
        el.setAttribute('aria-pressed', el.dataset.category === input.value.trim())
    }
    input.onfocus = () => input.select()
    foot.innerHTML = (entry ? button('remove', 'Trash2', '删除素材') : '') + button('back', '', '取消', '取消') +
      button('apply', 'Check', entry ? '保存修改' : '收藏素材', entry ? '保存' : '收藏', 'class="primary"')
    cleanup = previews(main, [current])
    if (!entry) main.querySelector('[name=materialName]').select()
  }

  async function apply() {
    const name = main.querySelector('[name=materialName]').value.trim()
    const folder = main.querySelector('[name=materialCategory]').value.trim() || uncategorized
    if (!name) return status('请填写素材名称', true)
    rows = (await shelf(db, 'save', [{ ...current, name, category: folder }])).rows
    if (!active()) return
    if (save) {
      dialog.close()
      return toast('已收藏到「' + folder + '」')
    }
    category = folder
    query = ''
    scroll = 0
    browse()
    status('已保存到「' + folder + '」')
  }

  panel.onclick = e => {
    const el = e.target.closest('button')
    if (checking && el?.dataset.material === 'close') return dialog.close()
    if (!el || el.disabled || busy) return
    const action = el.dataset.material
    const row = filtered[el.closest('[data-index]')?.dataset.index]
    run(async () => {
      if (el.hasAttribute('data-category')) {
        if (current) {
          const input = main.querySelector('[name=materialCategory]')
          input.value = el.dataset.category
          return input.oninput()
        }
        category = el.dataset.category
        scroll = 0
        for (const tab of el.parentNode.children) tab.setAttribute('aria-pressed', el === tab)
        return filter()
      }
      switch (action) {
        case 'close': return dialog.close()
        case 'import': return file.click()
        case 'export': return exportRows(filtered, query ? '搜索结果' : category || '全部')
        case 'exportItem': return exportRows([current], current.name)
        case 'new': return edit()
        case 'edit': return edit(row)
        case 'apply': return apply()
        case 'back': return save ? dialog.close() : browse()
        case 'remove':
          main.inert = true
          head.innerHTML = ''
          status('从素材库删除「' + current.name + '」？')
          foot.innerHTML = button('back', '', '取消', '取消') +
            button('delete', 'Trash2', '确认删除', '删除', 'class="primary destructive"')
          return
        case 'delete':
          rows = (await shelf(db, 'delete', [current])).rows
          browse()
          status('已从素材库删除')
          return
        case 'insert': {
          const { objects, added } = await place(row, area, page, assets)
          if (!active()) return
          dialog.close()
          return insert(objects, added)
        }
      }
    })
  }
  panel.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && current && e.target.matches('input'))
      foot.querySelector('[data-material=apply]')?.click()
  }
  file.onchange = () => {
    const chosen = file.files[0]
    file.value = ''
    if (!chosen) return
    run(async () => {
      status('正在检查素材包…')
      checking = true
      let items
      try {
        items = await unpack(chosen, (i, count) => {
          if (!active()) throw Error('已取消导入')
          status('正在检查素材 · ' + i + ' / ' + count)
        })
      } finally {
        checking = false
      }
      if (!active()) return
      const result = await shelf(db, 'import', items)
      rows = result.rows
      category = query = ''
      scroll = 0
      browse()
      status('已导入 ' + items.length + ' 份' + (result.renamed ? '，' + result.renamed + ' 份同名素材已改名' : ''))
    })
  }
  const cancel = e => { if (busy && !checking) e.preventDefault() }
  dialog.addEventListener('cancel', cancel)
  dialog.addEventListener('close', function release() {
    if (active()) return
    dialog.removeEventListener('close', release)
    dialog.removeEventListener('cancel', cancel)
    cleanup?.()
    db?.close()
    panel.remove()
    if (!dialog.querySelector('.materials')) {
      dialog.classList.remove('materials-modal', 'material-editing')
      if (dialog.getAttribute('aria-labelledby') === 'materialsTitle') dialog.removeAttribute('aria-labelledby')
    }
  })
  dialog.showModal()
  run(async () => {
    db = await openShelf()
    if (!active()) return db.close()
    rows = (await shelf(db)).rows
    if (save && list.length) return edit()
    else browse()
  })
}
