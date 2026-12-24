import { catalog, shapes } from './shapes'
import { btn, esc, icon } from './ui'

const historyKey = 'qinghui.recentShapes'
const recentLimit = 12
function loadRecent() {
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey))
    if (Array.isArray(saved)) return [...new Set(saved)].filter((type) => catalog.has(type)).slice(0, recentLimit)
  } catch {
    // Storage may be blocked in a standalone browser tab.
  }
  return []
}
let recent = loadRecent()

// Called after a shape is placed, never on picking a tool or loading a project.
export function rememberShape(type) {
  if (!catalog.has(type) || recent[0] === type) return
  recent = [type, ...recent.filter((t) => t !== type)].slice(0, recentLimit)
  try {
    localStorage.setItem(historyKey, JSON.stringify(recent))
  } catch {
    // Keep the per-session list even if the preference cannot be persisted.
  }
}

const groups = new Map()
for (const shape of shapes) {
  if (!groups.has(shape.category)) groups.set(shape.category, [])
  groups.get(shape.category).push(shape)
}
// The same primitives serve as flowchart symbols. Show them once in All.
const flowNames = {
  rect: '处理过程',
  diamond: '判断',
  parallelogram: '输入或输出',
  roundRect: '可选过程',
  ellipse: '连接符',
  hexagon: '准备',
  triangle: '提取',
  cylinder: '数据库',
}
const flowSymbols = shapes
  .filter((s) => Object.hasOwn(flowNames, s.type))
  .map((s) => ({ ...s, name: flowNames[s.type] }))

// Build the gallery only while it is open. Search always spans all categories.
export function shapeLibrary(initialCategory = '全部') {
  const root = document.createElement('div')
  root.id = 'shapeLibrary'
  if (initialCategory === '函数曲线') root.className = 'curve-shortcut'
  const whiteboard = document.body.classList.contains('whiteboard')
  const categories = ['全部', ...(recent.length ? ['最近'] : []), ...groups.keys()]
  root.innerHTML = `
    <div class="library-head">
      <b>形状库</b><span role="status"></span>
      <label>${icon('Search', 16)}
        <input type="search" id="shapeSearch" placeholder="搜索形状" aria-label="搜索形状" autocomplete="off">
      </label>
    </div>
    <div class="shape-categories" role="group" aria-label="形状分类">
      ${categories.map((name) => '<button type="button">' + esc(name) + '</button>').join('')}
    </div>
    <div class="shape-results"></div>`
  const search = root.querySelector('input')
  const counter = root.querySelector('[role=status]')
  const results = root.querySelector('.shape-results')
  const tabs = root.querySelectorAll('.shape-categories button')
  function highlight(index) {
    if (tabs[index].getAttribute('aria-pressed') === 'true') return
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)))
    if (root.isConnected) tabs[index].scrollIntoView({ block: 'nearest' })
  }
  // Scrolling only changes the highlight. Keep the full list, search text
  // and keyboard focus intact until the user explicitly chooses a category.
  function followSections() {
    const headings = results.querySelectorAll('h4')
    const firstTile = results.querySelector('button')
    if (!headings.length) return null
    return () => {
      const { scrollTop, clientHeight, scrollHeight } = results
      if (scrollTop <= 0) return highlight(0)
      // The last section may be too short to reach the top of the panel.
      let i = headings.length - 1
      if (scrollTop + clientHeight < scrollHeight - 1) {
        const marker = results.getBoundingClientRect().top + Math.min(firstTile.offsetHeight, clientHeight / 3)
        while (i > 0 && headings[i].getBoundingClientRect().top > marker) i--
      }
      highlight(categories.indexOf(headings[i].textContent))
    }
  }
  function section(category, matches) {
    const curves = category === '函数曲线'
    const action = category === '最近' ? 'recent:' : 'tool:'
    const buttons = matches.map(({ type, name }) => {
      const label = whiteboard || curves ? '<span>' + esc(name) + '</span>' : ''
      return btn(action + type, type, name, '', label, whiteboard ? 32 : 25)
    })
    return '<h4>' + esc(category) + '</h4><div class="shapegrid' + (curves ? ' curves' : '') + '">' +
      buttons.join('') + '</div>'
  }
  function show(index) {
    const query = search.value.trim().toLowerCase()
    let count = 0
    let html = ''
    highlight(index)
    if (!query && recent.length && (!index || categories[index] === '最近')) {
      html += section('最近', recent.map((type) => catalog.get(type)))
      if (index) count = recent.length
    }
    for (const [category, list] of groups) {
      if (index && categories[index] !== category) continue
      let matches = list
      if (index && category === '流程图') matches = [...flowSymbols, ...list]
      if (query) {
        matches = list.filter(({ name, type, keywords = '' }) =>
          [category, name, type, keywords, flowNames[type] || ''].some((v) => v.toLowerCase().includes(query)),
        )
      }
      if (!matches.length) continue
      count += matches.length
      html += section(category, matches)
    }
    counter.textContent = count + ' 种'
    results.innerHTML = html || '<div class="empty">没有找到匹配的形状</div>'
    results.onscroll = index ? null : followSections()
    results.scrollTop = 0
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => {
      search.value = ''
      show(i)
    }
  })
  search.oninput = () => show(0)
  root.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.target === search && (e.key === 'Enter' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const first = results.querySelector('button')
      if (e.key === 'Enter') first?.click()
      else first?.focus()
    }
    if (results.contains(e.target) && e.key.startsWith('Arrow')) {
      e.preventDefault()
      const items = [...results.querySelectorAll('button')]
      const columns = getComputedStyle(e.target.parentElement).gridTemplateColumns.split(' ').length
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key]
      const next = items.indexOf(e.target) + delta
      if (next < 0) search.focus()
      else items[next]?.focus()
    }
    if (e.key !== 'Escape') e.stopPropagation()
  }
  show(Math.max(0, categories.indexOf(initialCategory)))
  return root
}
