import { shapes } from './shapes'
import { btn, esc, icon } from './ui'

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
export function shapeLibrary() {
  const root = document.createElement('div')
  root.id = 'shapeLibrary'
  const categories = ['全部', ...groups.keys()]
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
  function show(index) {
    const query = search.value.trim().toLowerCase()
    let count = 0
    let html = ''
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)))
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
      const curves = category === '函数曲线'
      html += '<h4>' + esc(category) + '</h4><div class="shapegrid' + (curves ? ' curves' : '') + '">'
      html += matches.map((s) => btn('tool:' + s.type, s.type, s.name, '', curves ? esc(s.name) : '', 25)).join('')
      html += '</div>'
    }
    counter.textContent = count + ' 种'
    results.innerHTML = html || '<div class="empty">没有找到匹配的形状</div>'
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
  show(0)
  return root
}
