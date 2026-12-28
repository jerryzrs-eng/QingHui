// A field has two independent edits: resize the illustrated region, or
// scale the entire model. Only the first can change the symbol count.
const limit = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const number = (v, fallback) => Number.isFinite(v) ? v : fallback
const electric = (o) => o.type === 'phyUniformField'
const counts = (o) => electric(o) ? ['density'] : ['rows', 'cols']
const count = (n) => limit(Math.round(n), 1, 24)

function normalize(o, raw) {
  const p = { auto: raw?.auto === true }
  for (const key of counts(o)) {
    // Old magnetic templates used "rows" for both dimensions.
    const initial = electric(o) ? number(o.density, 5) : number(o.rows, 3)
    p[key] = count(number(raw?.[key], initial))
    if (p.auto) {
      // Carry the fractional count through small +/- adjustments so many
      // short steps have the same result as a single long drag.
      const exact = key + 'Exact'
      const n = number(raw?.[exact], p[key])
      p[exact] = Math.round(n) === p[key] ? n : p[key]
    }
  }
  return p
}

function dimensions(o, w, h) {
  const p = normalize(o, o.physics)
  if (p.auto) for (const key of counts(o)) {
    const ratio = key === 'cols' ? w / o.w : h / o.h
    const exact = key + 'Exact'
    p[exact] = limit(p[exact] * ratio, 1, 24)
    p[key] = count(p[exact])
  }
  return { physics: p, w, h }
}

function controls(o) {
  return [
    { id: 'width', label: '场区宽度', kind: 'length', x: o.w, y: o.h / 2 },
    { id: 'height', label: '场区高度', kind: 'length', x: o.w / 2, y: o.h },
  ]
}

const ratios = [1, 1/2, 2, 2/3, 3/2, 3/4, 4/3]
function drag(o, id, point, snap) {
  const wide = id === 'width', other = wide ? o.h : o.w
  let value = limit(wide ? point.x : point.y, 16, 100000)
  const ratio = snap && ratios.find((r) => Math.abs(value - r * other) <= Math.min(5, value * .025))
  const snapped = !!ratio && ratio * other >= 16 && ratio * other <= 100000
  if (snapped) value = ratio * other
  const next = dimensions(o, wide ? value : o.w, wide ? o.h : value)
  const p = next.physics
  const hint = Math.round(next.w) + ' × ' + Math.round(next.h) + '  ·  ' +
    (electric(o) ? p.density + ' 条场线' : p.rows + ' 行 ' + p.cols + ' 列')
  return { ...next, snapped, hint }
}

function fields(o) {
  const range = (key, label, value, min, max) =>
    ({ key, label, type: 'range', group: '参数', min, max, step: 1, value })
  const items = [
    range('width', '场区宽度', o.w, 16, Math.max(1600, Math.ceil(o.w))),
    range('height', '场区高度', o.h, 16, Math.max(1200, Math.ceil(o.h))),
  ]
  const p = normalize(o, o.physics)
  if (electric(o)) items.push(range('density', '场线数', p.density, 1, 24))
  else items.push(range('rows', '行数', p.rows, 1, 24), range('cols', '列数', p.cols, 1, 24))
  items.push({ key: 'auto', label: '自动增减', type: 'check', group: '参数', value: p.auto })
  return items
}

function edit(o, key, value) {
  if (key === 'width') return dimensions(o, limit(number(+value, o.w), 16, 100000), o.h)
  if (key === 'height') return dimensions(o, o.w, limit(number(+value, o.h), 16, 100000))
  const p = normalize(o, o.physics)
  if (key === 'auto') p.auto = value === true
  else if (counts(o).includes(key)) {
    p[key] = count(number(+value, p[key]))
    delete p[key + 'Exact']
  }
  return { physics: normalize(o, p), w: o.w, h: o.h }
}

export const fieldModel = { normalize, controls, drag, fields, edit }

// Build magnetic markers in canvas units. Each cell gets one circular
// symbol or a perpendicular cross, even on a very wide or tall board.
export function magneticPath(w, h, rows, cols, outward) {
  const path = new Path2D()
  const dx = w / cols, dy = h / rows, size = Math.min(dx, dy) * 0.23
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = (col + .5) * dx, y = (row + .5) * dy
      if (outward) {
        for (const radius of [size, size / 6]) {
          path.moveTo(x + radius, y)
          path.arc(x, y, radius, 0, Math.PI * 2)
          path.closePath()
        }
      } else {
        path.moveTo(x - size, y - size)
        path.lineTo(x + size, y + size)
        path.moveTo(x - size, y + size)
        path.lineTo(x + size, y - size)
      }
    }
  }
  return path
}
