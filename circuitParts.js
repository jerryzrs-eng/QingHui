export const isSwitch = (o) => o?.type === 'phyOpenSwitch' || o?.type === 'phyClosedSwitch'
export const isMeter = (o) => ['phyAmmeter', 'phyVoltmeter', 'phyGalvanometer'].includes(o?.type)

// Both switch symbols have identical terminals. Keep the ID, frame, style
// and ordering so every existing link remains attached to the same post.
export function toggleSwitch(o) {
  if (!isSwitch(o)) return o
  return { ...o, type: o.type === 'phyOpenSwitch' ? 'phyClosedSwitch' : 'phyOpenSwitch' }
}

export function cyclePolarity(o) {
  if (!isMeter(o)) return o
  return { ...o, polarity: !o.polarity ? 1 : o.polarity === 1 ? -1 : 0 }
}

// The marks follow each terminal but stay upright even on a vertical branch.
// They share the symbol path for rendering, picking, copying and printing.
export function meterMarks(path, o) {
  if (!o.polarity) return
  const angle = (o.angle || 0) * Math.PI / 180
  const dx = Math.cos(angle) * o.w * .065, dy = Math.sin(angle) * o.w * .065
  const y = o.h * .2
  for (const side of [1, -1]) {
    const x = o.w * (.5 - .4 * side)
    path.moveTo(x - dx, y + dy)
    path.lineTo(x + dx, y - dy)
    if (o.polarity === side) {
      path.moveTo(x - dy, y - dx)
      path.lineTo(x + dy, y + dx)
    }
  }
}

// The three posts are fixed. Only the contact moves, along the resistive
// track from 15 to 85 in the original symbol's 100-unit coordinate space.
export function sliderControl(o) {
  return { id: 'slider', label: '移动滑片', kind: 'length',
    x: o.w * Math.round(o.slider ?? 60) / 100, y: o.h * .44 }
}

export function dragSlider(o, x, drag, snap) {
  const value = Math.min(85, Math.max(15, Math.round(x * 100 / o.w)))
  const slider = snap && Math.abs(value - 50) <= 2 ? 50 : value
  drag.snapped = slider === 15 || slider === 50 || slider === 85
  drag.hint = slider === 15 ? '左端' : slider === 85 ? '右端' : slider === 50 ? '中点' : '移动滑片'
  return { ...o, slider }
}
