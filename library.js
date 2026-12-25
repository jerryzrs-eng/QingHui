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
const positions = new Map()

function loadPosition(key) {
  if (positions.has(key)) return positions.get(key)
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

function savePosition(key, value) {
  positions.set(key, value)
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The in-memory copy still works if browser storage is unavailable.
  }
}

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
// Common shapes also have flowchart shortcuts.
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
  const positionKey = 'qinghui.shapeLibrary.' + (whiteboard ? 'whiteboard' : 'editor')
  const categories = ['最近', ...groups.keys()]
  const categoryButton = (name) => '<button type="button">' + esc(name) + '</button>'
  root.innerHTML = `
    <div class="library-head">
      <b>形状库</b>
      <label>${icon('Search', 16)}
        <input type="search" id="shapeSearch" placeholder="搜索形状" aria-label="搜索形状" autocomplete="off">
      </label>
    </div>
    <div class="shape-categories" role="group" aria-label="形状分类">
      <div class="shape-recent">${categoryButton(categories[0])}</div>
      <div class="shape-groups">${categories.slice(1).map(categoryButton).join('')}</div>
    </div>
    <div class="shape-results"></div>`
  const search = root.querySelector('input')
  const results = root.querySelector('.shape-results')
  const categoriesPane = root.querySelector('.shape-categories')
  const rail = root.querySelector('.shape-groups')
  const tabs = categoriesPane.querySelectorAll('button')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const marker = document.createElement('span')
  marker.className = 'shape-highlight'
  marker.setAttribute('aria-hidden', 'true')
  let slide
  let active, headings, jumpTop, frame, filtered = false
  const headingFor = (index) => headings.find((h) => h.textContent === categories[index])
  // The grid stays in normal flow even when its heading is pinned.
  const groupTop = (heading) => heading.nextElementSibling.offsetTop - heading.offsetHeight
  function stopSlide() {
    if (!slide) return
    slide.onfinish = null
    slide.cancel()
    slide = null
    marker.remove()
    rail.onscroll = null
  }
  // Move one background across both the pinned and scrollable rows. Once
  // settled, the button paints its own background and scrolls normally.
  function slideTo(from, tab) {
    const pane = categoriesPane.getBoundingClientRect()
    const to = tab.getBoundingClientRect()
    const dy = from - to.top
    if (Math.abs(dy) < 1) return
    Object.assign(marker.style, {
      left: to.left - pane.left + 'px', top: to.top - pane.top + 'px',
      width: to.width + 'px', height: to.height + 'px',
    })
    categoriesPane.prepend(marker)
    slide = marker.animate(
      [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
      { duration: Math.min(245, 145 + Math.abs(dy) * 0.22), easing: 'cubic-bezier(.22,.72,.24,1)' },
    )
    slide.onfinish = stopSlide
    const scrollTop = rail.scrollTop
    rail.onscroll = () => {
      if (tab !== tabs[0] && rail.scrollTop !== scrollTop) stopSlide()
    }
  }
  function highlight(index, animate = true) {
    // Before the first insertion, Recent still takes us to the first real group.
    if (index === 0) index = categories.indexOf(headings[0]?.textContent)
    if (active === index) return
    let from
    if (animate && index >= 0 && !reducedMotion.matches) {
      // Retarget a moving marker from its current position. A tab scrolled
      // out of sight starts at the nearest edge of the scrollable rows.
      const source = slide ? marker : categoriesPane.querySelector('[aria-pressed="true"]')
      from = source?.getBoundingClientRect().top
      if (source?.parentElement === rail) {
        const bounds = rail.getBoundingClientRect()
        from = Math.max(bounds.top, Math.min(from, bounds.bottom - source.offsetHeight))
      }
    }
    stopSlide()
    headingFor(active)?.removeAttribute('aria-current')
    active = index
    headingFor(active)?.setAttribute('aria-current', 'true')
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)))
    if (index > 0 && root.isConnected) tabs[index].scrollIntoView({ block: 'nearest' })
    if (from != null) slideTo(from, tabs[index])
  }
  function stopJump() {
    if (frame == null) return
    cancelAnimationFrame(frame)
    frame = null
    results.classList.remove('jumping')
  }
  function position(y) {
    results.scrollTop = y
    // Read back the browser's actual offset after pixel rounding.
    jumpTop = results.scrollTop
  }
  function interruptJump() {
    if (frame == null) return
    jumpTop = null
    followScroll()
  }
  results.addEventListener('wheel', interruptJump, { passive: true })
  results.addEventListener('pointerdown', interruptJump)
  function followScroll() {
    const { scrollTop } = results
    // Keep both labels on the destination throughout a smooth jump.
    if (scrollTop === jumpTop || !headings.length) return
    stopJump()
    jumpTop = null
    // Follow the heading that occupies most of the pinned row during a push.
    const midpoint = scrollTop + headings[0].offsetHeight / 2
    let i = headings.length - 1
    while (i > 0 && groupTop(headings[i]) > midpoint) i--
    highlight(categories.indexOf(headings[i].textContent))
  }
  results.onscroll = followScroll

  // Recent shapes can gain a row after the menu closes. Anchor the position
  // to a heading or the first visible tile, not the whole list's pixel offset.
  function remember() {
    if (filtered || root.classList.contains('curve-shortcut')) return
    if (frame == null) followScroll()
    const category = categories[active]
    const saved = { category, rail: rail.scrollTop }
    const heading = headingFor(active)
    if (heading) {
      const top = groupTop(heading)
      const y = frame == null ? results.scrollTop : top
      let tile
      if (category !== '最近' && y !== top) {
        const visibleTop = y + heading.offsetHeight
        tile = Array.from(heading.nextElementSibling.children).find((el) => el.offsetTop + el.offsetHeight > visibleTop)
      }
      saved.item = tile?.dataset.act
      saved.offset = (tile?.offsetTop ?? top) - y
    }
    savePosition(positionKey, saved)
  }
  root.dispose = () => {
    remember()
    stopSlide()
    stopJump()
  }
  root.restorePosition = () => {
    const saved = loadPosition(positionKey)
    const index = categories.indexOf(saved?.category)
    if (index < 0 || !Number.isFinite(saved.rail)) return
    rail.scrollTop = saved.rail
    highlight(index, false)
    const heading = headingFor(index)
    if (!heading || !Number.isFinite(saved.offset)) return
    const tile = saved.item && Array.from(heading.nextElementSibling.children).find((el) => el.dataset.act === saved.item)
    // Older versions left a positive gap above a section after a jump.
    const offset = tile ? saved.offset : Math.min(0, saved.offset)
    results.scrollTop = (tile?.offsetTop ?? groupTop(heading)) - offset
    followScroll()
  }
  function section(category, matches) {
    const curves = category === '函数曲线'
    const action = category === '最近' ? 'recent:' : 'tool:'
    const buttons = matches.map(({ type, name, flowAlias }) => {
      const label = whiteboard || curves ? '<span>' + esc(name) + '</span>' : ''
      return btn((flowAlias ? 'flow:' : action) + type, type, name, '', label, whiteboard ? 32 : 25)
    })
    return '<div class="shape-section"><h4>' + esc(category) + '</h4><div class="shapegrid' +
      (curves ? ' curves' : '') + '">' + buttons.join('') + '</div></div>'
  }
  function renderResults() {
    const query = search.value.trim().toLowerCase()
    filtered = !!query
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
      html += section(category, !query && category === '流程图' ? [...flowSymbols, ...matches] : matches)
    }
    results.innerHTML = html || '<div class="empty" role="status">没有找到匹配的形状</div>'
    // Let the last title finish its push, but don't make short searches scroll.
    results.classList.remove('align-last')
    if (!filtered || results.scrollHeight > results.clientHeight) results.classList.add('align-last')
    headings = Array.from(results.querySelectorAll('h4'))
    active = undefined
  }
  function show() {
    // Searches are temporary. Preserve where browsing left off before filtering.
    if (search.value.trim() && !filtered) remember()
    stopJump()
    renderResults()
    jumpTop = null
    results.scrollTop = 0
    highlight(0)
  }
  function jump(index, animate = true) {
    stopJump()
    if (search.value) {
      search.value = ''
      renderResults()
    }
    highlight(index, animate)
    if (!index) rail.scrollTop = 0
    const heading = index ? headingFor(index) : null
    const from = results.scrollTop
    const top = heading ? groupTop(heading) : 0
    const target = Math.max(0, Math.min(top, results.scrollHeight - results.clientHeight))
    const distance = target - from
    if (!animate || Math.abs(distance) < 1 || reducedMotion.matches)
      return position(target)

    results.classList.add('jumping')
    jumpTop = from
    const duration = Math.min(360, 160 + 3 * Math.sqrt(Math.abs(distance)))
    let start
    function step(now) {
      start ??= now
      const t = Math.min(1, (now - start) / duration)
      position(from + distance * t * t * (3 - 2 * t))
      if (t < 1) frame = requestAnimationFrame(step)
      else stopJump()
    }
    frame = requestAnimationFrame(step)
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => jump(i)
  })
  // The dock shortcut opens directly at its category.
  root.goToCategory = (name) => jump(Math.max(0, categories.indexOf(name)), false)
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
