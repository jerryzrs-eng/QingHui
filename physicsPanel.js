import { esc, icon } from './ui.js'
import { modelFields, setModelField, teachingModel } from './physics.js'
import { clamp, round } from './model.js'

const valueOf = (o, field) => field.value ?? o.physics?.[field.key]
const displayNumber = (value, field) => field.digits ? Number(value.toFixed(field.digits)) : round(value)
const button = (attrs, label, text) =>
  '<button type="button" ' + attrs + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' + text + '</button>'

function row(o, f, lock) {
  const { key, label, type, min, max, step = 1, unit = '' } = f
  const value = valueOf(o, f)
  const id = 'data-model="' + key + '" aria-label="' + esc(label) + '"'
  const disabled = f.disabled ? ' disabled' : ''
  const title = '<span>' + esc(label) + '</span>'
  if (type === 'actions')
    return '<div class="model-modes model-actions">' + f.options.map(([id,name]) =>
      button('data-action="' + id + '"' + (f.active === id ? ' aria-current="true"' : '') + disabled,name,esc(name))).join('') + '</div>'
  if (type === 'range') {
    const limits = ' min="' + min + '" max="' + max + '" step="' + step + '"'
    const locked = lock && valueOf(o, lock)
    const toggle = lock ? button('data-lock="' + lock.key + '" aria-pressed="' + locked + '"', lock.label,
      icon(locked ? 'LockKeyhole' : 'LockKeyholeOpen', 16)) : ''
    return '<div class="model-range" data-row="' + key + '"><div>' + title + toggle +
      button('data-number="' + key + '"' + disabled, '输入' + label, displayNumber(value,f) + unit) +
      '</div><div>' + button('data-step="-1"' + disabled, '减小' + label, '−') +
      '<input type="range" ' + id + limits + ' value="' + value + '"' + disabled + '>' +
      button('data-step="1"' + disabled, '增大' + label, '＋') + '</div></div>'
  }
  if (type === 'check')
    return button('class="model-check" data-model="' + key + '" aria-pressed="' + !!value + '"' + disabled,
      label, icon('Check', 16) + title)
  if (type === 'select' && key === 'mode')
    return '<div class="model-modes">' + f.options.map(([v, name, reason]) =>
      button('data-mode="' + v + '" aria-pressed="' + (v === value) + '"' + (reason ? ' disabled' : ''),
        reason || name, name)).join('') + '</div>'
  const control = type === 'select'
    ? '<select ' + id + disabled + '>' + f.options.map(([v, name]) =>
      '<option value="' + esc(v) + '"' + (value === v ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select>'
    : '<input type="' + type + '" ' + id + ' value="' + esc(value) + '" maxlength="16"' + disabled + '>'
  return '<label class="model-value">' + title + control + '</label>'
}

// Keep the popover alive while adjusting multiple settings. A slider starts
// from one snapshot, previews on input, then records one undo on change.
export function physicsPanel(initial, spec, apply, close) {
  const root = document.createElement('div')
  root.className = 'model-panel'
  if (['phyRampBlock','phyCircular','phyProjectile','phyReflection','phyRefraction','phyLens',
    'phySpring','phyPendulum','phyPulleyGroup','phyDeflection','phyMagnetic','phyTravelingWave'].includes(initial.type)) root.classList.add('motion-panel')
  if (['phySpring','phyPendulum','phyPulleyGroup','phyDeflection','phyMagnetic','phyTravelingWave'].includes(initial.type))
    root.style.maxWidth = 'clamp(280px, 50vw - 238px, 352px)'
  let o = initial, fields, tab = '参数'
  const get = (key) => fields.find((f) => f.key === key)
  const wave = initial.type === 'phyTravelingWave'
  let playback
  function playButton() {
    const label = playback ? '暂停' : o.physics.time>=get('time').max ? '重播' : '播放'
    return button('data-play',label,icon(playback ? 'Pause' : 'Play',16)+label)
  }
  // Like a slider gesture, the entire run is one preview and one undo entry.
  // Keep the playhead out of the saved model until pause, dismissal or end.
  function pause() {
    if (!playback) return
    cancelAnimationFrame(playback.frame)
    playback = null
    root.previewing = false
    apply(o,false)
    root.querySelector('[data-play]').outerHTML = playButton()
  }
  function play() {
    const max = get('time').max
    const from = o.physics.time>=max ? 0 : o.physics.time
    const start = performance.now()
    function tick(now) {
      const time = Math.min(max,from+Math.max(0,now-start)/1000)
      o = setModelField(o,'time',Math.round(time*1000)/1000)
      if (tab==='参数') {
        root.querySelector('[data-model=time]').value = o.physics.time
        root.querySelector('[data-number=time]').textContent = o.physics.time+' s'
        root.querySelector('[data-action=reset]').setAttribute('aria-current',o.physics.time===0)
      }
      if (time===max) return pause()
      apply(o,true)
      playback.frame = requestAnimationFrame(tick)
    }
    root.previewing = true
    playback = {frame:requestAnimationFrame(tick)}
    root.querySelector('[data-play]').outerHTML = playButton()
  }
  if (wave) root.onpointerdown = e => {
    if (!e.target.closest('[data-play]')) pause()
  }
  function render(reset) {
    const scroll = reset ? 0 : root.querySelector('.model-list')?.scrollTop || 0
    fields = modelFields(o, spec)
    const tabs = [...new Set(fields.map((f) => f.group))]
    const current = fields.filter((f) => f.group === tab)
    const list = []
    for (let i = 0; i < current.length; i++) {
      const f = current[i], next = current[i + 1]
      const lock = f.type === 'range' && next?.type === 'check' && next.key.startsWith('lock') ? next : null
      list.push(row(o, f, lock))
      if (lock) i++
    }
    const name = ['phyComponents', 'phyResultant'].includes(o.type) ? '矢量合成与分解' : spec.name
    const hint = teachingModel(o)?.hint?.(o, tab)
    root.innerHTML = '<div class="model-title">' + icon('Settings2') + '<strong>' + esc(name) + '</strong>' +
      (wave ? playButton() : '') +
      button('data-close', '关闭调节面板', icon('X')) + '</div>' +
      (tabs.length > 1 ? '<div class="model-tabs">' + tabs.map((t) =>
        button('data-tab="' + esc(t) + '" aria-pressed="' + (tab === t) + '"', t, t)).join('') + '</div>' : '') +
      '<div class="model-list">' + (hint ? '<div class="model-hint">' + esc(hint) + '</div>' : '') +
      list.join('') + '</div>'
    root.querySelector('.model-list').scrollTop = scroll
  }
  function update(key, value, live = false) {
    pause()
    const f = get(key)
    if (!f || f.disabled) return
    if (f.type === 'range') {
      if (!Number.isFinite(value)) return render()
      value = clamp(value, f.min, f.max)
    }
    const next = setModelField(o, key, value)
    apply(next, live)
    root.previewing = live
    if (live) {
      const updated = modelFields(next, spec)
      for (const field of updated) {
        if (field.type === 'actions') {
          for (const [id] of field.options) {
            const action = root.querySelector('[data-action="' + id + '"]')
            if (action) action.setAttribute('aria-current',id === field.active)
          }
        }
        if (field.type === 'check') {
          root.querySelector('[data-model="' + field.key + '"]')?.setAttribute('aria-pressed', !!valueOf(next,field))
        }
        if (field.type !== 'range') continue
        const button = root.querySelector('[data-number="' + field.key + '"]')
        if (!button) continue
        const n = valueOf(next, field)
        button.textContent = displayNumber(n,field) + (field.unit || '')
        button.parentNode.firstElementChild.textContent = field.label
        if (field.key !== key) root.querySelector('[data-model="' + field.key + '"]').value = n
      }
    } else {
      o = next
      render()
    }
  }
  root.onclick = (event) => {
    const target = event.target.closest('button')
    if (!target) return
    const a = target.dataset
    if ('play' in a) return playback ? pause() : play()
    pause()
    if ('close' in a) return close()
    if (a.tab) {
      tab = a.tab
      return render(true)
    }
    if (a.mode) return update('mode', a.mode)
    if (a.action) {
      const group = fields.find(f => f.type === 'actions' && f.options.some(([id]) => id === a.action))
      if (group && !group.disabled) {
        o = setModelField(o,a.action,true)
        apply(o,false)
        render()
      }
      return
    }
    if (a.lock || a.model) {
      const key = a.lock || a.model
      return update(key, !valueOf(o, get(key)))
    }
    if (a.step) {
      const key = target.closest('[data-row]').dataset.row, f = get(key)
      return update(key, displayNumber(valueOf(o, f) + Number(a.step) * (f.step || 1), f))
    }
    if (a.number) {
      const f = get(a.number), input = document.createElement('input')
      input.type = 'number'
      input.step = 'any'
      input.min = f.min
      input.max = f.max
      input.value = f.exact ? valueOf(o, f) : displayNumber(valueOf(o, f),f)
      input.dataset.exact = f.key
      input.setAttribute('aria-label', f.label)
      target.replaceWith(input)
      input.focus()
      input.select()
      input.onblur = () => {
        if (input.isConnected) update(f.key, input.valueAsNumber)
      }
    }
  }
  root.oninput = (e) => {
    const t = e.target
    if (t.type === 'range') update(t.dataset.model, t.valueAsNumber, true)
  }
  root.onchange = (e) => {
    const t = e.target
    if (!t.dataset.model) return
    update(t.dataset.model, t.type === 'range' ? t.valueAsNumber : t.value)
  }
  root.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Enter' && e.target.matches('input')) e.target.blur()
    if (e.key === 'Escape' && e.target.dataset.exact) {
      e.stopPropagation()
      e.target.onblur = null
      render()
    }
  }
  root.onpointercancel = () => {
    if (playback) return
    if (root.previewing) {
      root.previewing = false
      apply(o, true)
      render()
    }
  }
  root.dispose = () => {
    pause()
    if (root.contains(document.activeElement)) document.activeElement.blur()
    if (root.previewing) apply(o, true)
  }
  render()
  return root
}
