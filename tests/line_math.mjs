import test from 'node:test'
import assert from 'node:assert/strict'
import { initMath, mathControls, dragMath, mathSpan, setMathValue, switchMath } from '../lineMath.js'
import { curvePresets, curveVisible, curveBounds, axesPreset, markerPoint } from '../curves.js'
import { defaultPlot, readPlot, insertGraphCurve, trimPlot } from '../plot.js'

globalThis.Path2D = class {
  moveTo() {}
  lineTo() {}
}
const approx = (x, y, eps = 1e-8) => assert.ok(Math.abs(x - y) < eps, x + ' ≠ ' + y)
const create = (type, angle = 0) => initMath({ type, x: 70, y: 130, w: 480, h: 300, angle })
const control = (o, id) => mathControls(o).find((p) => p.id === id)
function check(o) {
  const spec = curvePresets.find((v) => v.type === o.type)
  assert.deepEqual(readPlot(spec, JSON.parse(JSON.stringify(o.plot))), o.plot)
  assert.ok(curveVisible(o.type, o.plot))
  return o
}
function move(o, id, dx, dy, snap = false) {
  const p = control(o, id), theta = o.angle * Math.PI / 180
  assert.ok(p, id)
  return check(dragMath(o, id, {
    x: p.x + dx * Math.cos(theta) - dy * Math.sin(theta),
    y: p.y + dx * Math.sin(theta) + dy * Math.cos(theta),
  }, snap))
}

test('快捷预设隐藏坐标轴，金点在旋转后仍可命中，松手不移动不会改图', () => {
  for (const type of ['fnSin', 'fnQuadratic', 'fnReciprocal', 'fnHyperbola']) {
    const o = check(create(type, 307))
    assert.equal(o.plot.axes, false)
    assert.equal(o.quickCurve, true)
    for (const p of mathControls(o)) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y))
      assert.equal(dragMath(o, p.id, p), o)
    }
  }
})

test('平抛轨迹拖动改变开口和顶点，截取右半支时左端跟随顶点', () => {
  const o = create('fnQuadratic', 33)
  const down = move(o, 'a', 0, 180)
  assert.ok(down.plot.a < 0)
  const right = mathSpan(down, 'right')
  assert.equal(right.plot.start, 0)
  const shifted = move(right, 'center', 80, 50)
  approx(shifted.plot.h, 1)
  approx(shifted.plot.k, -1)
  approx(shifted.plot.start, shifted.plot.h)
  approx(shifted.plot.a, down.plot.a)
  const restored = check(mathSpan(shifted, 'full'))
  assert.equal(restored.plot.start, o.plot.xMin)
  assert.equal(o.plot.a, .3)
})

test('正弦曲线调幅、调频、移相分别独立，常用区间可再截断', () => {
  const o = create('fnSin', -24)
  const a = move(o, 'a', 17, 60)
  approx(a.plot.a, .5)
  approx(a.plot.w, 1)
  approx(a.plot.p, 0)
  const t = move(a, 'period', -120, 25, true)
  approx(t.plot.w, 2)
  approx(t.plot.a, .5)
  const phase = move(t, 'phase', -30, 0, true)
  approx(phase.plot.p, Math.PI / 2)
  approx(phase.plot.w, 2)
  for (const [name, part] of [['period', 1], ['half', .5], ['quarter', .25]]) {
    const cut = check(mathSpan(phase, name))
    approx(cut.plot.end - cut.plot.start, Math.PI * part)
  }
  const half = mathSpan(o, 'half')
  const quarter = { ...o, plot: trimPlot(half, 'end', -60) }
  check(quarter)
  approx(quarter.plot.end, Math.PI / 2)
  approx(trimPlot(half, 'start', 60).start, Math.PI / 2)
  assert.equal(trimPlot(half, 'end', -60, false).end, 1.6)
  assert.equal(trimPlot({ ...half, quickCurve: false }, 'end', -60).end, 1.6)
  const first = control(quarter, 'phase'), last = control(quarter, 'period')
  assert.ok(Math.hypot(first.x - last.x, first.y - last.y) > 30)
  assert.deepEqual(mathSpan(quarter, 'full'), o)
})

test('周期和相位精调使用原数学参数，拒绝无效的过密周期或负振幅', () => {
  const o = create('fnSin')
  const t = check(setMathValue(o, 'period', 4))
  approx(t.plot.w, Math.PI / 2)
  const q = check(setMathValue(t, 'phase', -30))
  approx(q.plot.p, -Math.PI / 6)
  assert.throws(() => setMathValue(q, 'period', .00001))
  assert.throws(() => setMathValue(q, 'a', 0))
  assert.throws(() => setMathValue(q, 'a', -1))
})

test('单支反比例函数和标准双曲线互换，保留分支、中心、旋转和曲线标记', () => {
  const o = create('fnReciprocal', 75)
  const left = move(mathSpan(o, 'left'), 'center', 60, -25)
  approx(left.plot.end, 1)
  approx(left.plot.h, 1)
  approx(left.plot.k, .5)
  const conic = check(switchMath(left, 'fnHyperbola'))
  assert.equal(conic.angle, o.angle)
  approx(conic.plot.end, conic.plot.h)
  const bb = curveBounds(conic)
  assert.ok(bb.x + bb.w < (conic.plot.h - conic.plot.xMin) * 60)
  const point = { x: -2, branch: -1, guides: false }
  conic.plot.markers = [point]
  assert.ok(markerPoint(conic, point))
  const restored = check(switchMath(conic, 'fnReciprocal'))
  assert.deepEqual(restored.plot.markers, [{ x: -2, guides: false }])
  assert.equal(conic.plot.markers[0].branch, -1)
  assert.ok(markerPoint(restored, restored.plot.markers[0]))
})

test('标准双曲线绕中心转向，实半轴与虚半轴独立', () => {
  const o = move(create('fnHyperbola', 30), 'center', 48, 0, true)
  const center = control(o, 'center'), vertex = control(o, 'a')
  const distance = Math.hypot(vertex.x - center.x, vertex.y - center.y)
  const q = move(o, 'a', distance, -distance, true)
  approx(q.angle, 120)
  approx(q.plot.a, 2)
  approx(q.plot.b, 1.5)
  const next = control(q, 'center')
  approx(next.x, center.x)
  approx(next.y, center.y)
  const adjusted = move(q, 'b', 0, -18)
  assert.ok(adjusted.plot.b > q.plot.b)
  approx(adjusted.plot.a, q.plot.a)
})

test('坐标系点划线支持存档和重开，拒绝无效线型', () => {
  const p = defaultPlot(axesPreset)
  const entry = { type: 'fnQuadratic', plot: { a: 1, h: 0, k: 0, start: -4, end: 4 }, stroke: '#ff615f', sw: 3, dash: 'dashdot' }
  const curves = insertGraphCurve(p, entry)
  assert.deepEqual(readPlot(axesPreset, curves), curves)
  assert.throws(() => insertGraphCurve(p, { ...entry, dash: 'broken' }))
})

test('框外正弦波峰与波谷保持原比例，旋转后拖点跟手，缩小恢复初始框', () => {
  for (const angle of [0, 39, 90, 233]) {
    const o = create('fnSin', angle)
    const peak = control(o, 'a'), phase = control(o, 'phase')
    const q = move(o, 'a', 0, -180)
    const rad = angle * Math.PI / 180
    approx(q.plot.a, 2.5)
    approx(q.h / (q.plot.yMax - q.plot.yMin), 120)
    approx(control(q, 'a').x, peak.x + 180 * Math.sin(rad))
    approx(control(q, 'a').y, peak.y - 180 * Math.cos(rad))
    approx(control(q, 'phase').x, phase.x)
    approx(control(q, 'phase').y, phase.y)
    for (let i = -1; i <= 5; i += 2) assert.ok(markerPoint(q, { x: i * Math.PI / 2 }))
    approx(curveBounds(q).h, 600)
    const reduced = setMathValue(q, 'a', 1)
    for (const key of ['x','y','w','h']) approx(reduced[key], o[key])
    assert.equal(reduced.quickRange, undefined)
  }
})

test('纵移、调幅、截取不重排坐标，已有擦痕保留原数学范围', () => {
  const s = create('fnSin')
  s.cuts = [{ w: s.w, h: s.h, r: 10, points: [[120,150]] }]
  const moved = setMathValue(s, 'k', -3)
  const quarter = mathSpan(setMathValue(moved, 'a', 4), 'quarter')
  check(quarter)
  assert.ok(quarter.plot.yMin <= -7 && quarter.plot.yMax >= 1)
  assert.ok(markerPoint(quarter, { x: Math.PI / 2 }))
  assert.equal(markerPoint(quarter, { x: Math.PI }), null)
  assert.equal(quarter.cuts[0].range.yMin, -1.25)
  assert.equal(quarter.cuts[0].range.yMax, 1.25)
  assert.equal(s.cuts[0].range, undefined)
  const fixed = setMathValue({ ...s, plot: { ...s.plot, axes: true } }, 'a', 2)
  assert.equal(fixed.h, s.h)
  assert.equal(fixed.plot.yMin, s.plot.yMin)
})

test('半支抛物线顶点可拖出原框，双曲线放大后两支与中心仍可见', () => {
  const initial = create('fnQuadratic', 21)
  const q = move(mathSpan(initial, 'right'), 'center', 320, -230)
  approx(q.plot.h, 4)
  approx(q.plot.k, 4.6)
  approx(q.plot.start, q.plot.h)
  assert.ok(markerPoint(q, { x: q.plot.start }) && markerPoint(q, { x: q.plot.end }))
  for (const type of ['fnHyperbola', 'fnReciprocal']) {
    const o = create(type, 60)
    const c = control(o, 'center')
    const large = check(setMathValue(o, 'a', type === 'fnHyperbola' ? 7 : 36))
    approx(control(large, 'center').x, c.x)
    approx(control(large, 'center').y, c.y)
    assert.ok(control(large, 'a'))
    for (const x of [large.plot.start, large.plot.end]) assert.ok(markerPoint(large, { x }))
  }
})
