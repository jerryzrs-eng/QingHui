import test from 'node:test'
import assert from 'node:assert/strict'
import { axesPreset, curvePresets, markerPoint } from '../curves.js'
import { defaultPlot, readPlot, graphCurve, insertGraphCurve, addGraphCurve,
  editGraphCurve, setGraphTransform, changePlot, moveOrigin } from '../plot.js'
import { snapshotReference, referenceCurve, drawReferences } from '../graphReference.js'
import { coordinateLabel } from '../graphReadout.js'
import { drawMarkers } from '../curveMarkers.js'
import { inkPadding } from '../cuts.js'

globalThis.Path2D = class {
  moveTo() {}
  lineTo() {}
  arc() {}
  rect() {}
  closePath() {}
  addPath() {}
}
globalThis.DOMMatrix = class {}

const style = { stroke: '#ecf4ff', sw: 3, dash: 'solid' }
const spec = name => curvePresets.find(c => c.type === name)
const plot = (s = axesPreset) => ({
  ...style, type: s.type, x: 20, y: 40, w: 600, h: 320, angle: 0, plot: defaultPlot(s)
})

function context() {
  const cards = [], strokes = []
  const noop = () => {}
  return {
    cards, strokes, save: noop, restore: noop, resetTransform: noop, rotate: noop, translate: noop,
    setLineDash(dash) { this.dash = dash },
    globalAlpha: 1, beginPath: noop, arc: noop, fill: noop, roundRect: noop,
    stroke(path) { if (path) strokes.push({ path, color:this.strokeStyle, dash:this.dash }) },
    moveTo: noop, lineTo: noop, measureText: text => ({width: text.length * 8}),
    isPointInStroke: () => false, isPointInPath: () => true,
    fillText(text) { cards.push(text) },
  }
}
function labels(owner) {
  const ctx = context()
  drawMarkers(ctx, owner)
  return ctx.cards
}

test('The original coefficients and manual domain survive all 12 parameterized formulas', () => {
  for (const fn of curvePresets) {
    const owner = plot(fn)
    const original = snapshotReference(owner)
    const data = changePlot(fn, owner.plot, { reference: original, a: 1.4 })
    const loaded = readPlot(fn, JSON.parse(JSON.stringify(data)))
    assert.deepEqual(loaded.reference, original)
    assert.equal(referenceCurve(owner, loaded.reference).curve.plot.a, owner.plot.a)
    assert.equal(changePlot(fn, loaded, {reference:undefined}).reference, undefined)
  }
  const owner = plot(spec('fnSin'))
  const original = snapshotReference({ ...owner, plot: { ...owner.plot, start: 1, end: 2 } })
  owner.plot = moveOrigin(owner, {x:owner.w, y:0}, 0, {x:0, y:0}).plot
  assert.equal(referenceCurve(owner, original), undefined)
  owner.plot = defaultPlot(spec('fnSin'))
  assert.equal(referenceCurve(owner, original).curve.plot.start, 1)
  assert.equal(referenceCurve(owner, original).curve.plot.end, 2)
})

test('A moved child retains a separate dashed reference at its old position, with original masks', () => {
  const graph = plot()
  graph.plot = addGraphCurve(graph.plot, spec('fnLinear'), '#4facff', 4)
  graph.plot = setGraphTransform(graph, 0, { x:1, y:1, sx:1.5, sy:.75 })
  graph.plot.curves[0].cuts = [{w:900,h:240,r:3,points:[[150,200]]}]
  const ref = snapshotReference(graph, 0)
  graph.plot.curves[0].cuts[0].points[0][0] = 70
  assert.equal(ref.entry.cuts[0].points[0][0], 150)
  graph.plot = editGraphCurve(graph.plot, 0, { reference: ref, a:2, stroke:'#ffd370' })
  graph.plot = setGraphTransform(graph, 0, { x:-2, y:1, sx:1, sy:1 })
  const loaded = readPlot(axesPreset, graph.plot)
  const before = referenceCurve(graph, loaded.curves[0].plot.reference)
  assert.equal(before.curve.w, 900)
  assert.equal(before.curve.plot.a, 1)
  assert.equal(graphCurve(graph, 0).plot.a, 2)
  const noMask = { ...ref, entry: { ...ref.entry } }
  delete noMask.entry.cuts
  graph.plot = editGraphCurve(graph.plot, 0, { reference:noMask })
  const ctx = context()
  drawReferences(ctx, graph)
  assert.equal(ctx.strokes.length, 1)
  assert.equal(ctx.strokes[0].dash.length, 2)
  assert.notEqual(ctx.strokes[0].color, graph.plot.curves[0].stroke)
  graph.plot = editGraphCurve(graph.plot, 0, {reference:undefined})
  assert.ok(!('reference' in graph.plot.curves[0].plot))
})

test('Reject nested references, invalid coefficients, invalid transforms and wrong trace types', () => {
  const fn = spec('fnSin'), owner = plot(fn)
  for (const mutate of [
    r => { r.entry.plot.reference = r },
    r => { r.entry.plot.w = 0 },
    r => { r.entry.transform = { x:0, y:0, sx:-1, sy:1 } },
    r => { r.entry.type = 'fnPolyline' },
    r => { r.range.xMin = r.range.xMax },
  ]) {
    const reference = snapshotReference(owner)
    mutate(reference)
    assert.throws(() => readPlot(fn, { ...owner.plot, reference }))
  }
  assert.throws(() => snapshotReference(plot()))
})

test('A rotated, anisotropic graph reports transformed parent coordinates; offscreen nodes stay hidden', () => {
  const graph = plot()
  graph.angle = 168
  graph.plot = insertGraphCurve(graph.plot, {
    ...style, type:'fnPolyline', transform: { x:1, y:-.5, sx:.5, sy:1.5 },
    plot:{nodes:[[-3,-1],[0,1],[3,1],[10,1]],leftEnd:'open',rightEnd:'solid'}
  })
  assert.deepEqual(labels(graph), [])
  graph.plot = editGraphCurve(graph.plot, 0, { readout:true })
  assert.deepEqual(labels(graph), ['(−0.5, −2)', '(1, 1)', '(2.5, 1)'])
  assert.ok(inkPadding(graph, 0) >= 7.5)
  assert.equal(coordinateLabel(graph,300 + 1e-12,160), '(0, 0)')
})

test('The representative reading creates no marker and yields to real markers or endpoints', () => {
  const graph = plot(spec('fnLinear'))
  graph.plot = { ...graph.plot, readout:true }
  assert.deepEqual(labels(graph), ['(1, 1)'])
  assert.equal(graph.plot.markers, undefined)
  graph.plot = { ...graph.plot, start:-2, end:2, leftEnd:'open', rightEnd:'solid' }
  assert.deepEqual(labels(graph), ['(−2, −2)', '(2, 2)'])
  graph.plot = { ...graph.plot, markers:[{x:1}, {x:3}] }
  assert.deepEqual(labels(graph), ['(1, 1)', '(−2, −2)', '(2, 2)'])
  graph.plot = { ...graph.plot, readout:false }
  assert.deepEqual(labels(graph), [])
})

test('Both hyperbola branches and erased nodes are handled independently', () => {
  const graph = plot(spec('fnHyperbola'))
  graph.plot = { ...graph.plot, readout:true, markers:[{x:10/3},{x:10/3,branch:-1}] }
  assert.deepEqual(labels(graph), ['(3.33333, 2)', '(3.33333, −2)'])
  assert.equal(markerPoint(graph, { x:0 }), null)
  const ctx = context()
  graph.cuts = [{ w:600, h:320, r:4, points:[[500,80]] }]
  ctx.isPointInPath = (_, x, y) => y > 160
  drawMarkers(ctx, graph)
  assert.deepEqual(ctx.cards, ['(3.33333, −2)'])
})
