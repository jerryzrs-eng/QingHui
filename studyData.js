import { check, number, record } from './validateValues.js'

export const studyFlags = ['cursor', 'secant', 'tangent', 'area', 'zeros', 'extrema',
  'symmetry', 'intersections', 'values', 'link']

// A and B are x coordinates in the *parent* system. No sampled geometry,
// answers or page-global object references are written to the document.
export function readStudy(data) {
  const invalid = '图像分析设置无效'
  check(record(data) && Object.keys(data).every(k =>
    ['a', 'b', 'branch', 'other'].includes(k) || studyFlags.includes(k)), invalid)
  const out = { a: number(data.a, -100100000, 100100000), b: number(data.b, -100100000, 100100000) }
  if (data.branch !== undefined) {
    check(data.branch === 1 || data.branch === -1, invalid)
    out.branch = data.branch
  }
  if (data.other !== undefined) {
    check(Number.isInteger(data.other) && data.other >= 0 && data.other < 128, invalid)
    out.other = data.other
  }
  for (const key of studyFlags) if (data[key] !== undefined) {
    check(typeof data[key] === 'boolean', invalid)
    out[key] = data[key]
  }
  check(!out.intersections || out.other !== undefined, invalid)
  return out
}

export function withoutPeer(settings) {
  const next = { ...settings }
  delete next.other
  delete next.intersections
  return next
}

// Removing a trace must never silently reassign an intersection to its
// former neighbour. Child curves are immutable, including in undo history.
export function removeTrace(curves, index) {
  return curves.filter((_, i) => i !== index).map(entry => {
    const { study } = entry.plot
    if (study?.other == null || study.other < index) return entry
    const next = study.other === index ? withoutPeer(study) : { ...study, other: study.other - 1 }
    return { ...entry, plot: { ...entry.plot, study: next } }
  })
}
