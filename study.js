import { functionSampler, functionDomain, analyzeGraph } from './graphMath.js'
import { readStudy, studyFlags } from './studyData.js'
import { mapGraphPoint } from './plot.js'

export const traceAt = (owner, index) => index < 0 ? owner : owner.plot.curves[index]
export const velocityTime = plot => /^v($|[\s/(（])/i.test(plot.yLabel) && /^t($|[\s/(（])/i.test(plot.xLabel)
export const formatStudy = n => Number.isFinite(n)
  ? (Math.abs(n) < 1e-12 ? '0' : String(+n.toPrecision(7))).replace('-', '−') : '—'

export function studies(owner) {
  const out = []
  const add = (trace, index) => {
    if (trace.plot.study) out.push({ index, settings: trace.plot.study, color: trace.stroke })
  }
  if (owner.plot?.curves) owner.plot.curves.forEach(add)
  else if (owner.plot) add(owner, -1)
  return out
}

// Cache by the immutable whole plot, since any sibling can affect intersections.
// Resizing or rotating an object doesn't change its mathematical coordinates.
const analyses = new WeakMap()
export function studyResult(owner, index) {
  let rows = analyses.get(owner.plot)
  if (!rows) analyses.set(owner.plot, rows = new Map())
  if (!rows.has(index)) rows.set(index, analyzeGraph(owner, index, traceAt(owner, index).plot.study))
  return rows.get(index)
}

export function cursorKeys(s) {
  return s.secant || s.area ? ['a', 'b'] : s.cursor || s.tangent || s.link ? ['a'] : []
}

export function addStudyHandles(owner, selected, handles, board) {
  for (const { index, settings } of studies(owner)) {
    if (selected >= 0 && selected !== index) continue
    const { xMin, xMax, yMin, yMax } = owner.plot
    for (const key of cursorKeys(settings)) {
      const { x, y } = studyResult(owner, index)[key]
      if (!Number.isFinite(y) || x < xMin || x > xMax || y < yMin || y > yMax) continue
      handles.unshift({ ...mapGraphPoint(owner, -1, x, y), k:'study', radius:board ? 17 : 10, index, key })
    }
  }
}

const round = x => +x.toPrecision(12)
export function initialStudy(owner, index, branch = 1) {
  const [lo, hi] = functionDomain(owner, index)
  const { yMin, yMax } = owner.plot
  // Give both handles a visible start even when the window clips the curve.
  const usable = []
  const atX = functionSampler(owner, index, branch)
  for (let i = 0; i <= 64; i++) {
    const x = Math.max(lo, Math.min(hi, round(lo + (hi - lo) * i / 64)))
    const y = atX(x)
    if (Number.isFinite(y) && y >= yMin && y <= yMax) usable.push(x)
  }
  const at = f => usable[Math.round(f * (usable.length - 1))] ?? round(lo + (hi - lo) * f)
  return { a: at(.25), b: at(.75), branch }
}

export function activeStudy(settings) {
  return studyFlags.some(key => key !== 'values' && settings[key])
}

function assignStudy(plot, settings) {
  const next = { ...plot }
  if (settings && activeStudy(settings)) next.study = readStudy(settings)
  else delete next.study
  return next
}

export function linkedTraces(objects) {
  const traces = []
  for (const owner of objects) {
    if (!owner.plot || owner.locked || owner.hidden || owner.groups?.length) continue
    for (const item of studies(owner)) if (item.settings.link) traces.push({ owner, ...item })
  }
  return traces
}

// Use one replacement per affected owner, even when several linked curves
// share axes. B is independent. An out-of-domain A stays out of domain.
export function studyChanges(objects, owner, index, settings) {
  const changed = new Map()
  function apply(o, i, value) {
    const old = changed.get(o.id) ?? o
    let plot
    if (i < 0) plot = assignStudy(old.plot, value)
    else {
      const curves = old.plot.curves.slice()
      const entry = curves[i]
      curves[i] = { ...entry, plot: assignStudy(entry.plot, value) }
      plot = { ...old.plot, curves }
    }
    changed.set(o.id, { ...old, plot })
  }
  apply(owner, index, settings)
  if (settings?.link) {
    for (const peer of linkedTraces(objects)) {
      if ((peer.owner.id !== owner.id || peer.index !== index) && peer.settings.a !== settings.a)
        apply(peer.owner, peer.index, { ...peer.settings, a: settings.a })
    }
  }
  return [...changed.values()]
}
