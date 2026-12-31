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
      ${btn('circuit','Zap','电学工具','lab-entry','电学',19)}
      ${btn('demo','Presentation','课堂演示','lab-entry','演示',19)}
      ${btn('math:open','DraftingCompass','数学工具','lab-entry math-entry','数学',19)}
      ${btn('lab:new','ChartScatter','实验数据','lab-entry','实验数据',19)}
      ${whiteboard ? '' : btn('shortcut:force', 'phyForce', '受力分析', '', '受力分析')}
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
  let slide, railFrame, railGoal = 0
  let active, headings, jumpTop, frame, filtered = false
  let jumpTarget, beforeRecent
  const headingFor = (index) => headings.find((h) => h.textContent === categories[index])
  // The grid stays in normal flow even when its heading is pinned.
  const groupTop = (heading) => heading.nextElementSibling.offsetTop - heading.offsetHeight
  function stopSlide() {
    if (!slide) return
    if (railFrame != null) cancelAnimationFrame(railFrame)
    railFrame = null
    slide.onfinish = null
    slide.cancel()
    slide = null
    marker.remove()
    rail.onscroll = null
  }
  // Clicks keep the targets under the pointer. Only browsing the results
  // centers a row; search and shortcuts just reveal offscreen matches.
  function railOffset(tab, align) {
    if (!tab || !root.isConnected || align === 'keep') return rail.scrollTop
    if (tab === tabs[0]) return align === 'center' ? 0 : rail.scrollTop
    const bounds = rail.getBoundingClientRect()
    const to = tab.getBoundingClientRect()
    const delta = align === 'center'
      ? to.top - bounds.top + (to.height - bounds.height) / 2
      : Math.min(0, to.top - bounds.top) + Math.max(0, to.bottom - bounds.bottom)
    return Math.max(0, Math.min(Math.round(rail.scrollTop + delta), rail.scrollHeight - rail.clientHeight))
  }
  function slideTo(from, tab, goal) {
    const to = tab.getBoundingClientRect()
    const start = rail.scrollTop
    railGoal = goal
    const travel = railGoal - start
    const top = tab === tabs[0] ? to.top : to.top - travel
    const dy = (from ?? top) - top
    const distance = Math.max(Math.abs(dy), Math.abs(travel))
    if (from == null || distance < 1) {
      if (travel) rail.scrollTop = railGoal
      return
    }
    const pane = categoriesPane.getBoundingClientRect()
    Object.assign(marker.style, {
      left: to.left - pane.left + 'px', top: top - pane.top + 'px',
      width: to.width + 'px', height: to.height + 'px',
    })
    categoriesPane.prepend(marker)
    slide = marker.animate(
      [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
      { duration: Math.min(260, 145 + distance * 0.22), easing: 'cubic-bezier(.22,.72,.24,1)', fill: 'both' },
    )
    // Share the marker's easing so the label and background arrive together,
    // even when the background stays centered and only the rows move.
    let expected = start
    function moveRail() {
      const progress = slide.effect.getComputedTiming().progress
      rail.scrollTop = start + travel * progress
      expected = rail.scrollTop
      railFrame = requestAnimationFrame(moveRail)
    }
    if (travel) railFrame = requestAnimationFrame(moveRail)
    rail.onscroll = () => {
      if (rail.scrollTop !== expected) stopSlide()
    }
    slide.onfinish = () => {
      if (travel) rail.scrollTop = railGoal
      stopSlide()
    }
  }
  function highlight(index, { animate = true, align = 'keep' } = {}) {
    // Before the first insertion, Recent still takes us to the first real group.
    if (index === 0) index = categories.indexOf(headings[0]?.textContent)
    const goal = railOffset(tabs[index], align)
    if (active === index && Math.abs((slide ? railGoal : rail.scrollTop) - goal) < 1) return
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
    if (tabs[index] && root.isConnected) slideTo(from, tabs[index], goal)
  }
  categoriesPane.addEventListener('pointerdown', () => {
    if (railFrame != null) stopSlide()
  })
  rail.addEventListener('wheel', stopSlide, { passive: true })
  rail.addEventListener('touchmove', stopSlide, { passive: true })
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
    jumpTop = results.scrollTop
  }
  results.addEventListener('wheel', interruptJump, { passive: true })
  results.addEventListener('pointerdown', interruptJump)
  function followScroll(align = 'keep') {
    const { scrollTop } = results
    // Keep both labels on the destination throughout a smooth jump.
    if (scrollTop === jumpTop || !headings.length) return
    stopJump()
    jumpTop = null
    // Follow the heading that occupies most of the pinned row during a push.
    const midpoint = scrollTop + headings[0].offsetHeight / 2
    let i = headings.length - 1
    while (i > 0 && groupTop(headings[i]) > midpoint) i--
    highlight(categories.indexOf(headings[i].textContent), { align })
    if (align === 'center' && !filtered && active > 0) beforeRecent = undefined
  }
  results.onscroll = () => followScroll('center')

  // Recent shapes can gain a row after the menu closes. Anchor the position
  // to a heading or the first visible tile, not the whole list's pixel offset.
  function capturePosition() {
    if (frame == null) followScroll()
    const category = categories[active]
    const heading = headingFor(active)
    if (!heading) return { category }
    const top = groupTop(heading)
    const y = frame == null ? results.scrollTop : jumpTarget
    let tile
    if (category !== '最近' && y !== top) {
      const visibleTop = y + heading.offsetHeight
      tile = Array.from(heading.nextElementSibling.children).find((el) => el.dataset.act && el.offsetTop + el.offsetHeight > visibleTop)
    }
    return { category, item: tile?.dataset.act, offset: (tile?.offsetTop ?? top) - y }
  }
  function positionFor(heading, saved) {
    if (!Number.isFinite(saved?.offset)) return groupTop(heading)
    const tile = saved.item && Array.from(heading.nextElementSibling.children).find((el) => el.dataset.act === saved.item)
    // Older versions left a positive gap above a section after a jump.
    const offset = tile ? saved.offset : Math.min(0, saved.offset)
    return (tile?.offsetTop ?? groupTop(heading)) - offset
  }
  function remember() {
    if (filtered || root.classList.contains('curve-shortcut')) return
    const railPosition = slide ? railGoal : rail.scrollTop
    savePosition(positionKey, { ...capturePosition(), rail: railPosition, beforeRecent })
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
    beforeRecent = saved.beforeRecent
    highlight(index, { animate: false })
    const heading = headingFor(index)
    if (heading && Number.isFinite(saved.offset)) {
      results.scrollTop = positionFor(heading, saved)
      followScroll()
      jumpTop = results.scrollTop
    }
    // Restore manual browsing without changing where the next follow should land.
    rail.scrollTop = saved.rail
    if (active > 0 && !beforeRecent) tabs[active].scrollIntoView({ block: 'nearest' })
  }
  function section(category, matches) {
    const curves = category === '函数曲线'
    const physics = category === '物理'
    const action = category === '最近' ? 'recent:' : 'tool:'
    const buttons = matches.map(({ type, name, flowAlias, topic }, i) => {
      const heading = physics && matches[i - 1]?.topic !== topic ? '<h5>' + esc(topic) + '</h5>' : ''
      const label = whiteboard || curves || physics ? '<span>' + esc(name) + '</span>' : ''
      return heading + btn((flowAlias ? 'flow:' : action) + type, type, name, '', label, whiteboard ? 32 : 25)
    })
    return '<div class="shape-section"><h4>' + esc(category) + '</h4><div class="shapegrid' +
      (curves ? ' curves' : physics ? ' physics' : '') + '">' + buttons.join('') + '</div></div>'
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
        matches = list.filter(({ name, type, keywords = '', topic = '' }) =>
          [category, name, type, topic, keywords, flowNames[type] || ''].some((v) => v.toLowerCase().includes(query)),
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
    position(0)
    highlight(0, { align: 'nearest' })
  }
  function jump(index, { animate = true, align = 'keep' } = {}) {
    // Recent is a detour. Only the group we just left can resume mid-list.
    if (index === 0 && !filtered && active > 0) beforeRecent ??= capturePosition()
    const resume = beforeRecent?.category === categories[index] ? beforeRecent : undefined
    if (index > 0) beforeRecent = undefined
    stopJump()
    if (search.value) {
      search.value = ''
      renderResults()
    }
    highlight(index, { animate, align })
    const heading = index ? headingFor(index) : null
    const from = results.scrollTop
    const top = heading ? positionFor(heading, resume) : 0
    const target = Math.max(0, Math.min(top, results.scrollHeight - results.clientHeight))
    const distance = target - from
    if (!animate || Math.abs(distance) < 1 || reducedMotion.matches)
      return position(target)

    results.classList.add('jumping')
    jumpTarget = target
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
  root.goToCategory = (name) => jump(Math.max(0, categories.indexOf(name)), { animate: false, align: 'nearest' })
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
