import { createTrace, editTrace, centerTrace } from './lineGeometry.js'
import { initMath } from './lineMath.js'
import { dockIcon } from './lineMenu.js'

const arrows = ['arrow', 'double', 'ray', 'arcArrow', 'dimension']
export const lineFamily = (kind) => arrows.includes(kind) ? 'arrow' : 'line'
export const lineTypeFor = (kind) => kind === 'poly' ? 'polyPath'
  : kind.startsWith('fn') ? kind : lineFamily(kind)

export function initialLine(kind, inherited = {}) {
  return {
    kind, stroke: inherited.stroke || 'auto', sw: inherited.sw || 3, dash: 'solid',
    snap: true, pin: kind === 'line', arrowSize: 16, label: 'd', guides: false, offset: 0, showCenter: false,
  }
}

export function previewTools(dock, presets) {
  for (const [slot, state] of Object.entries(presets)) {
    const btn = dock.querySelector('[data-act="tool:' + slot + '"]')
    const key = [state.kind, state.stroke, state.sw, state.dash, state.arrowSize, state.pin].join('/')
    if (!btn || btn.dataset.preview === key) continue
    btn.dataset.preview = key
    btn.querySelector('svg').outerHTML = dockIcon(state)
    btn.toggleAttribute('data-pinned', state.pin)
  }
}

export function lineState(o, snap) {
  const kind = o.trace?.kind || (o.midArrow ? 'ray' : o.type === 'polyPath' ? 'poly'
    : o.type === 'arrow' && o.heads === 2 ? 'double'
    : o.type === 'fnHyperbola' ? 'fnReciprocal' : o.type)
  return { ...initialLine(kind), stroke: o.autoInk ? 'auto' : o.stroke, sw: o.sw,
    dash: o.dash, arrowSize: o.arrowSize ?? 16, snap, showCenter: !!o.showCenter,
    ...(kind === 'dimension' ? o.trace : {}) }
}

// Only write the fields actually touched. A style change must not reset the
// geometry, endpoints or links, even when converting one straight line type.
export function modifyLine(source, patch, auto) {
  let o = { ...source }
  if (patch.kind && ['line', 'arrow', 'double', 'ray'].includes(patch.kind)) {
    o.type = lineTypeFor(patch.kind)
    if (patch.kind === 'ray') o.midArrow = true
    else delete o.midArrow
    if (o.type === 'arrow') {
      o.arrowSize = patch.arrowSize ?? o.arrowSize ?? 16
      o.heads = patch.kind === 'double' ? 2 : 1
    } else {
      delete o.arrowSize
      delete o.heads
    }
  }
  if (patch.stroke) {
    if (patch.stroke === 'auto') {
      o.autoInk = true
      o.stroke = auto
    } else {
      delete o.autoInk
      o.stroke = patch.stroke
    }
  }
  if (patch.sw) o.sw = patch.sw
  if (patch.dash) o.dash = patch.dash
  if (o.type === 'arrow' && patch.arrowSize) o.arrowSize = patch.arrowSize
  if (centerTrace(o.trace?.kind) && patch.showCenter != null) {
    if (patch.showCenter) o.showCenter = true
    else delete o.showCenter
  }
  if (o.trace?.kind === 'dimension') {
    o.trace = { ...o.trace }
    for (const key of ['label', 'offset', 'guides'])
      if (patch[key] != null) o.trace[key] = patch[key]
  } else if (o.trace) {
    for (const [key, value] of Object.entries(patch))
      if (!['kind','stroke','sw','dash','arrowSize','snap','pin','label','guides','offset','showCenter'].includes(key))
        o = editTrace(o, key, value)
  }
  return o
}

export function startLine(o, state, auto) {
  o.fill = 'none'
  if (['arc','semi','free','arcArrow','dimension'].includes(state.kind))
    o.trace = createTrace(state.kind)
  if (state.kind === 'dimension') o.heads = 2
  if (state.kind.startsWith('fn')) initMath(o)
  Object.assign(o, modifyLine(o, state, auto))
  return o
}
