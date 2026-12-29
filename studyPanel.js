import { icon, esc } from './ui.js'
import { meta } from './model.js'
import { functionDomain } from './graphMath.js'
import { formatStudy as value, initialStudy, studyResult, activeStudy, traceAt, cursorKeys, velocityTime } from './study.js'

const tools = [
  ['cursor','游标','M3 17Q9 3 21 8M13 11V21M10 9a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
  ['secant','割线','M2 6Q12 34 22 3M2 15L22 9M4 14h3M17 10h3'],
  ['tangent','切线','M2 20Q18 20 21 2M7 22L22 7'],
  ['area','面积','M2 20H22M4 17V4M4 15Q12 2 20 8V20M8 12V20M12 10V20M16 10V20'],
  ['zeros','零点','M2 12H22M3 19L20 4M8.1 12a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0-5.8 0'],
  ['extrema','极值','M2 19Q6 7 10 7M14 7Q18 7 22 19M9 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
  ['symmetry','对称轴','M2 5Q12 32 22 5M12 2V6M12 10V14M12 18V22'],
  ['intersections','交点','M3 3L9 9M15 15L21 21M3 21L9 15M15 9L21 3M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
]
const button = (key, label, content) => '<button type="button" data-study="' + key +
  '" title="' + label + '" aria-label="' + label + '">' + content + '</button>'
const point = p => '(' + value(p.x) + ', ' + value(p.y) + ')'

function readings(s, r, plot) {
  const lines = []
  const add = (name, digits) => lines.push('<div><span>' + name + '</span><b>' + digits + '</b></div>')
  const velocity = velocityTime(plot)
  if (s.values) {
    for (const key of cursorKeys(s)) add(key.toUpperCase(), point(r[key]))
    if (s.secant) {
      add(velocity ? 'Δt' : 'Δx', value(r.dx))
      add(velocity ? 'Δv' : 'Δy', value(r.dy))
      add('割线斜率', value(r.secant))
    }
    if (s.tangent) add('切线斜率', value(r.tangent))
    if (s.area) {
      add(velocity ? '位移 · 有向面积' : '有向面积', value(r.area))
      add(velocity ? '路程 · 绝对面积' : '绝对面积', value(r.distance))
    }
    for (const [key,name] of [['zeros','零点'], ['extrema','极值点'], ['symmetry','对称轴'], ['intersections','交点']]) {
      if (!s[key]) continue
      const results = r[key]
      const list = results.slice(0,24).map(p => key === 'symmetry' ? 'x = ' + value(p)
        : (p.kind === 'max' ? '极大 ' : p.kind === 'min' ? '极小 ' : '') + point(p))
      add(name + (results.length && r.approximate && ['zeros','intersections'].includes(key) ? ' ≈' : ''),
        list.length ? list.join('　') + (results.length > list.length ? ' …' : '') : '—')
    }
  }
  let warning = r.warning
  if (!warning && cursorKeys(s).length && r.a.y === null) warning = 'A 在当前曲线范围外或无定义'
  if (warning) lines.push('<p>' + esc(warning) + '</p>')
  return lines.join('')
}

export function studyPanel(owner, index, { update, cancel, close, peers }) {
  const root = document.createElement('div')
  root.className = 'model-panel study-panel'
  root.setAttribute('aria-label','图像定量分析')
  const query = selector => root.querySelector(selector)
  const control = key => query('[data-study="' + key + '"]')
  const trace = traceAt(owner,index)
  const [lo,hi] = functionDomain(owner,index)
  const others = (owner.plot.curves || []).flatMap((c,i) => i === index ? [] :
    ['<option value="' + i + '">' + (i+1) + ' · ' + esc(meta(c.type).name) + '</option>'])
  const defaults = initialStudy(owner,index)
  let saved = trace.plot.study || defaults
  let pending
  const slider = k => '<div class="study-parameter" data-key="' + k + '"><b>' + k.toUpperCase() +
    '</b><input type="range" data-slide="' + k + '" aria-label="移动 ' + k.toUpperCase() +
    '" min="' + lo + '" max="' + hi + '" step="any"><input type="number" data-exact="' + k +
    '" step="any" aria-label="' + k.toUpperCase() + ' 横坐标"></div>'
  root.innerHTML = '<div class="model-title">' + icon('ChartSpline',20) +
    '<strong>图像分析</strong>' + button('clear','清除本曲线分析',icon('RefreshCw',16)+'清除') +
    button('close','关闭分析面板',icon('X',20)) + '</div><div class="study-scroll">' +
    '<div class="study-tools">' + tools.map(([key,label,path]) => button(key,label,
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>' + label)).join('') +
    '</div><div class="study-options">' +
    button('values','显示分析读数',icon('Focus')+'读数') +
    button('link','联动本页游标 A',icon('Link2')+'联动 A') +
    button('full','取完整区间',icon('Maximize',16)+'全段') + '</div>' +
    (trace.type === 'fnHyperbola' ? '<label>分析分支<select data-branch><option value="1">上支</option><option value="-1">下支</option></select></label>' : '') +
    '<label hidden>相交曲线<select data-other>' + others.join('') + '</select></label>' +
    slider('a') + slider('b') + '<div class="study-tip"></div><div class="study-result" role="status"></div></div>'
  if (!others.length) {
    control('intersections').disabled = true
    control('intersections').title = '在同一坐标系内添加第二条曲线'
  }

  function display(o, s) {
    owner = o
    for (const el of root.querySelectorAll('[data-study]')) {
      const k = el.dataset.study
      if (!['close','clear','full'].includes(k)) el.setAttribute('aria-pressed',!!s[k])
    }
    control('clear').disabled = !activeStudy(s)
    const other = query('[data-other]')
    other.parentElement.hidden = !s.intersections
    if (s.other != null) other.value = s.other
    if (query('[data-branch]')) query('[data-branch]').value = s.branch ?? 1
    for (const k of ['a','b']) {
      const el = query('[data-slide="' + k + '"]')
      if (!pending) el.value = s[k]
      query('[data-exact="' + k + '"]').value = +s[k].toPrecision(12)
    }
    const tips = []
    if (s.link) tips.push(peers().length ? '已联动 ' + (peers().length + 1) + ' 条曲线' : '在另一张图也开启「联动 A」')
    if (s.area) tips.push('青绿为正，橙红为负')
    query('.study-tip').textContent = tips.join(' · ')
    query('.study-result').innerHTML = activeStudy(s) ? readings(s,studyResult(o,index),o.plot) : ''
  }

  function change(patch, live = false) {
    const s = { ...saved, ...patch }
    if ('branch' in patch && !activeStudy(s))
      Object.assign(s, initialStudy(owner,index,patch.branch), { cursor:true })
    if (('a' in patch && !cursorKeys(s).length) || (patch.values && !activeStudy(s))) s.cursor = true
    if ('b' in patch && !s.secant && !s.area) s.secant = true
    if (patch.link) {
      const first = peers()[0]
      if (first) s.a = first.settings.a
    }
    if (s.intersections && s.other == null) s.other = +query('[data-other]').value
    if (!s.intersections) delete s.other
    root.previewing = live
    const next = activeStudy(s) ? s : defaults
    const o = update(activeStudy(s) ? s : null,live)
    if (!live) saved = next
    display(o,next)
  }

  root.onclick = e => {
    const k = e.target.closest('[data-study]')?.dataset.study
    if (!k || pending) return
    if (k === 'close') return close()
    if (k === 'clear') {
      saved = defaults
      return display(update(null,false),saved)
    }
    if (k === 'full') return change({a:lo,b:hi, ...(!saved.secant && !saved.area ? {area:true} : {})})
    change({[k]:!saved[k]})
  }
  root.oninput = e => {
    const k = e.target.dataset.slide
    if (!k) return
    const n = e.target.valueAsNumber
    pending = { [k]:Math.max(lo,Math.min(hi,+n.toPrecision(10))) }
    change(pending,true)
  }
  function finish() {
    if (!pending) return
    const patch = pending
    pending = null
    change(patch)
  }
  root.onchange = e => {
    const el = e.target
    if (el.dataset.slide) return finish()
    const k = el.dataset.exact
    if (k) {
      const x = el.valueAsNumber
      if (!Number.isFinite(x)) return display(owner,saved)
      return change({ [k]:Math.max(lo,Math.min(hi,x)) })
    }
    if (el.matches('[data-other]')) change({ other:+el.value })
    if (el.matches('[data-branch]')) change({ branch:+el.value })
  }
  root.onpointerup = e => { if (e.target.dataset.slide) finish() }
  root.onkeydown = e => {
    if (e.target.dataset.exact && e.key === 'Enter') {
      e.preventDefault()
      e.target.blur()
    }
  }
  function discard() {
    if (!pending) return false
    const slider = query('[data-slide="' + Object.keys(pending)[0] + '"]')
    root.previewing = false
    pending = null
    // Removing a live native slider may synchronously emit change.
    slider.replaceWith(slider.cloneNode())
    display(cancel(),saved)
    return true
  }
  root.cancelGesture = root.onpointercancel = root.dispose = discard
  display(owner,saved)
  return root
}
