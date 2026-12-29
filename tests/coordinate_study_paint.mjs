import assert from 'node:assert/strict'
import test from 'node:test'
import { axesPreset, curvePresets } from '../curves.js'
import { defaultPlot, addGraphCurve, setGraphTransform } from '../plot.js'
import { drawStudies, drawStudyAreas } from '../studyPaint.js'

globalThis.Path2D = class { moveTo() {} lineTo() {} }
const spec = type => curvePresets.find(p => p.type === type)
function owner(type, study) {
  const plot = defaultPlot(type === axesPreset.type ? axesPreset : spec(type))
  if (study) plot.study = study
  return { type, plot, w:640, h:240, angle:0, x:0, y:0, stroke:'#fff', sw:3 }
}

function render(graph) {
  const fills = [], strokes = [], cards = [], clips = []
  const noop = () => {}
  let path = [], saves = 0
  const ctx = {
    save() { saves++ }, restore() { saves-- },
    beginPath() { path = [] }, clip() { clips.push(path) },
    rect(...r) { path.push(r) }, moveTo(...p) { path.push(p) }, lineTo(...p) { path.push(p) },
    arc(x,y,r) { path.push([x,y,r]) }, closePath:noop, setLineDash(d) { this.dash = d },
    fill() { fills.push({ path, fill:this.fillStyle }) }, stroke() { strokes.push({ path, dash:this.dash }) },
    rotate:noop, translate:noop, roundRect:noop, resetTransform:noop, isPointInStroke:() => false,
    measureText:text => ({ width:text.length * 8 }), fillText(text) { cards.push(text) },
  }
  drawStudyAreas(ctx, graph)
  const areas = fills.splice(0)
  drawStudies(ctx, graph)
  assert.equal(saves, 0)
  return { areas, strokes, cards, clips, dots:fills.filter(f => f.path[0]?.length === 3) }
}

test('Analysis stays opt-in. A signed integral paints independent positive and negative regions', () => {
  const graph = owner('fnLinear')
  assert.deepEqual(render(graph), { areas:[], strokes:[], cards:[], clips:[], dots:[] })
  graph.plot = { ...graph.plot, study:{ a:-2, b:3, area:true } }
  const { areas, clips, cards } = render(graph)
  assert.equal(areas.length, 2)
  assert.notEqual(areas[0].fill, areas[1].fill)
  assert.deepEqual(areas[0].path[0], [160,120])
  assert.deepEqual(areas[0].path.at(-1), [320,120])
  assert.deepEqual(areas[1].path[0], [320,120])
  assert.deepEqual(areas[1].path.at(-1), [560,120])
  assert.deepEqual(clips, [[[0,0,640,240]], [[0,0,640,240]]])
  assert.deepEqual(cards, ['A','B'])
  graph.plot = { ...graph.plot, study:{ ...graph.plot.study, values:true } }
  const readings = render(graph).cards
  assert.ok(readings.some(s => s.includes('有向面积') && s.includes('2.5')))
  assert.ok(readings.some(s => s.includes('绝对面积') && s.includes('6.5')))
  graph.plot = { ...graph.plot, xLabel:'t/s', yLabel:'v/(m/s)' }
  const velocity = render(graph).cards
  assert.ok(velocity.includes('位移 2.5') && velocity.includes('路程 6.5'))
})

test('Anisotropic scales project a tangent through the true point. Gaps and corners omit invalid guides', () => {
  const study = { a:0, b:2, tangent:true }
  const result = render(owner('fnLinear', study))
  assert.deepEqual(result.strokes[0].path, [[80,240], [560,0]])
  assert.ok(!render(owner('fnAbs', study)).strokes.some(s => s.dash[0] === 10))
  const broken = render(owner('fnReciprocal', { a:-2, b:2, secant:true, area:true }))
  assert.equal(broken.areas.length, 0)
  assert.ok(!broken.strokes.some(s => s.dash[0] === 8))
})

test('Transformed cursor positions use the parent frame exactly once, before owner rotation', () => {
  const root = owner(axesPreset.type)
  root.angle = 31
  root.plot = addGraphCurve({ ...root.plot, xMin:-4, xMax:4, yMin:-3, yMax:3 }, spec('fnLinear'), '#fff', 3)
  root.plot = setGraphTransform(root, 0, { x:1, y:-1, sx:2, sy:3 })
  root.plot.curves[0].plot.study = { a:3, b:1, link:true }
  const { dots, cards } = render(root)
  assert.deepEqual(dots.map(d => d.path[0].slice(0,2)), [[560,40]])
  assert.deepEqual(cards, ['A'])
})
