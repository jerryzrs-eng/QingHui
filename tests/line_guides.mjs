import assert from 'node:assert/strict'
import test from 'node:test'
import { curvePresets, axesPreset } from '../curves.js'
import { defaultPlot, readPlot, insertGraphCurve, graphCurve } from '../plot.js'
import { drawCurveGuides, hasAsymptotes } from '../curveGuides.js'

const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b)
function curve(type, fields = {}) {
  const plot = { ...defaultPlot(curvePresets.find(s => s.type === type)), ...fields }
  return { type, plot, w: 480, h: 180, sw: 3, stroke: '#fff', dash: 'solid' }
}

function paint(o, live = false) {
  const lines = [], points = [], labels = []
  let from
  const ctx = {
    globalAlpha: 1, canvas: { width: 1200, height: 720 },
    save() {}, restore() {}, beginPath() {}, stroke() {}, fill() {}, setLineDash() {},
    getTransform: () => ({ a: 0, b: 3, c: -3, d: 0, e: 600, f: 300 }),
    setTransform() {}, measureText: t => ({ width: t.length * 8 }), roundRect() {},
    fillText(text) { labels.push(text) },
    moveTo(x, y) { from = [x, y] },
    lineTo(x, y) { lines.push([...from, x, y]) },
    arc(x, y) { points.push([x, y]) },
  }
  drawCurveGuides(ctx, o, live, live ? 2 : 1)
  return { lines, points, labels }
}

test('默认不绘制辅助层，调节时临时显示且不重复叠画手动开启的项目', () => {
  for (const { type } of curvePresets)
    assert.deepEqual(paint(curve(type)), { lines: [], points: [], labels: [] })
  const o = curve('fnReciprocal', { h: 1, k: -1, a: -1, asymptotes: true })
  const snapshot = structuredClone(o)
  const saved = paint(o)
  assert.deepEqual(saved.lines, [[300, 0, 300, 180], [0, 120, 480, 120]])
  assert.deepEqual(saved.labels, [])
  assert.deepEqual(saved.points, [])
  const live = paint(o, true)
  assert.deepEqual(live.points, [[300, 120], [240, 90], [360, 150]])
  assert.deepEqual(live.lines, [])
  assert.match(live.labels[0], /中心/)
  assert.deepEqual(o, snapshot)
})

test('非等比的标准双曲线渐近线满足真实斜率，单支不显示另一顶点', () => {
  const o = curve('fnHyperbola', { h: 1, k: -.5, a: 1, b: 3, end: 1, features: true })
  assert.deepEqual(paint(o).points, [[288, 101.25], [240, 101.25]])
  const { lines } = paint(o, true)
  assert.equal(lines.length, 2)
  for (const [index, line] of lines.entries()) {
    for (const [x, y] of [line.slice(0, 2), line.slice(2)]) {
      assert.ok(x >= 0 && x <= o.w && y >= 0 && y <= o.h)
      approx(4 - y / 22.5 + .5, (index ? -3 : 3) * (x / 48 - 6))
    }
  }
})

test('负频率和相位变化保留真实波峰、中线与精确截断端点', () => {
  const o = curve('fnSin', { w: -2, p: Math.PI / 2, start: 0, end: Math.PI / 2, features: true })
  const { points, lines } = paint(o)
  assert.deepEqual(points.sort((a, b) => a[0] - b[0]), [[240, 45], [270, 90], [300, 135]])
  assert.deepEqual(lines[0], [240, 90, 300, 90])
  assert.equal(lines.length, 3)
  assert.equal(paint(o, true).points.length, 0)
  assert.equal(paint(curve('fnCos', { features: true })).points.length, 9)
})

test('抛物线对称轴、负幂函数与正切函数渐近线随参数变化', () => {
  const parabola = paint(curve('fnQuadratic', { features: true, h: -1, k: 2 }))
  assert.deepEqual(parabola.points, [[160, 90]])
  assert.deepEqual(parabola.lines, [[160, 0, 160, 180]])
  assert.equal(hasAsymptotes('fnPower', { n: 2 }), false)
  assert.equal(paint(curve('fnPower', { n: -.5, asymptotes: true })).lines.length, 2)
  assert.equal(paint(curve('fnExp', { asymptotes: true })).lines.length, 1)
  assert.equal(paint(curve('fnLog', { asymptotes: true })).lines.length, 1)
  const tan = paint(curve('fnTan', { asymptotes: true }))
  assert.deepEqual(tan.lines, [[120, 0, 120, 180], [360, 0, 360, 180]])
})

test('坐标系中平移缩放后的曲线单独保存辅助层设置并拒绝无效开关', () => {
  const o = curve('fnReciprocal', { features: true, asymptotes: true })
  const { w, h, plot: { a, h: cx, k, start, end }, ...entry } = o
  const g = insertGraphCurve(defaultPlot(axesPreset), {
    ...entry, transform: { x: 1, y: 2, sx: .5, sy: 2 },
    plot: { a, h: cx, k, start, end, features: true, asymptotes: true },
  })
  const plot = readPlot(axesPreset, JSON.parse(JSON.stringify(g)))
  const t = graphCurve({ x: 0, y: 0, w, h, plot, angle: 45 }, 0)
  assert.deepEqual(paint(t).lines, [[120, 0, 120, 360], [0, 180, 240, 180]])
  assert.equal(paint(t).points.length, 3)
  g.curves[0].plot.asymptotes = 'true'
  assert.throws(() => readPlot(axesPreset, g))
})
