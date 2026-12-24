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
// Common shapes also have flowchart shortcuts. Count each shape only once.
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
  .map((s) => ({ ...s, name: flowNames[s.type], flowAlias: true }))

// Build the gallery only while it is open. Search always spans all categories.
export function shapeLibrary() {
  const root = document.createElement('div')
  root.id = 'shapeLibrary'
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
  let headings, firstTile, jumpTop
  results.onscroll = () => {
    const { scrollTop, clientHeight, scrollHeight } = results
    // Several short sections can share the same bottom scroll position.
    // Keep the clicked label until the user actually scrolls away.
    if (scrollTop === jumpTop || !headings.length) return
    jumpTop = null
    if (scrollTop <= 0) return highlight(0)
    let i = headings.length - 1
    if (scrollTop + clientHeight < scrollHeight - 1) {
      const marker = results.getBoundingClientRect().top + Math.min(firstTile.offsetHeight, clientHeight / 3)
      while (i > 0 && headings[i].getBoundingClientRect().top > marker) i--
    }
    highlight(categories.indexOf(headings[i].textContent))
  }
  function section(category, matches) {
    const curves = category === '函数曲线'
    const action = category === '最近' ? 'recent:' : 'tool:'
    const buttons = matches.map(({ type, name, flowAlias }) => {
      const label = whiteboard || curves ? '<span>' + esc(name) + '</span>' : ''
      return btn((flowAlias ? 'flow:' : action) + type, type, name, '', label, whiteboard ? 32 : 25)
    })
    return '<h4>' + esc(category) + '</h4><div class="shapegrid' + (curves ? ' curves' : '') + '">' +
      buttons.join('') + '</div>'
  }
  function show() {
    const query = search.value.trim().toLowerCase()
    let count = 0
    let html = ''
    if (!query && recent.length) {
      html += section('最近', recent.map((type) => catalog.get(type)))
    }
    for (const [category, list] of groups) {
      let matches = list
      if (query) {
        matches = list.filter(({ name, type, keywords = '' }) =>
          [category, name, type, keywords, flowNames[type] || ''].some((v) => v.toLowerCase().includes(query)),
        )
      }
      if (!matches.length) continue
      count += matches.length
      html += section(category, !query && category === '流程图' ? [...flowSymbols, ...matches] : matches)
    }
    counter.textContent = count + ' 种'
    results.innerHTML = html || '<div class="empty">没有找到匹配的形状</div>'
    headings = results.querySelectorAll('h4')
    firstTile = results.querySelector('button')
    jumpTop = null
    results.scrollTop = 0
    highlight(0)
  }
  function jump(index) {
    if (search.value) {
      search.value = ''
      show()
    }
    // Without a search, the headings follow the rail exactly except for All.
    const heading = headings[index - 1]
    results.scrollTop = heading
      ? results.scrollTop + heading.getBoundingClientRect().top - results.getBoundingClientRect().top - 8
      : 0
    jumpTop = results.scrollTop
    highlight(index)
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => jump(i)
  })
  root.goToCategory = (name) => jump(Math.max(0, categories.indexOf(name)))
  search.oninput = show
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
  show()
  return root
}
