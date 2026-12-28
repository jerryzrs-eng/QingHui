// Exercise the geometry independently of editor state and display DPI.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createTrace, readTrace, dragTrace, traceControls, editTrace, traceFields, traceSites,
  traceBounds, traceClipMargin, tracePath, drawTrace, hitLabel,
} from '../lineGeometry.js'

globalThis.Path2D = class {
  arcs = []
  lines = []
  cubics = []
  moveTo(x, y) { this.lines.push([{ x, y }]) }
  lineTo(x, y) { this.lines.at(-1).push({ x, y }) }
  bezierCurveTo(...args) { this.cubics.push(args) }
  arc(...args) { this.arcs.push(args) }
  closePath() {}
  addPath(other) { this.lines.push(...other.lines) }
}

const make = (kind, props) => ({
  x: 10, y: 150, w: 200, h: 0.01, angle: 0, sw: 3, stroke: '#fff', trace: createTrace(kind), ...props,
})
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
function world(o, p) {
  const r = o.angle * Math.PI / 180, s = Math.sin(r), c = Math.cos(r)
  const x = p.x - o.w / 2, y = p.y - o.h / 2
  return { x: o.x + o.w / 2 + x * c - y * s, y: o.y + o.h / 2 + x * s + y * c }
}
const contains = (r, p) => assert.ok(p.x >= r.x - 1e-6 && p.x <= r.x + r.w + 1e-6 &&
  p.y >= r.y - 1e-6 && p.y <= r.y + r.h + 1e-6, JSON.stringify({ r, p }))
const arcAt = ([x, y, r, a, b], t) =>
  ({ x: x + r * Math.cos(a + (b - a) * t), y: y + r * Math.sin(a + (b - a) * t) })

test('圆弧两端和弧中点共圆，正反、大小弧、翻转和旋转均保留端点', () => {
  for (const angle of [0, 53, 180, 294])
    for (const flipX of [false, true])
      for (const flipY of [false, true])
        for (const sweep of [-285, -210, -90, -2, 2, 90, 180, 250, 285]) {
          const o = editTrace(make('arc', { h: 140, angle, flipX, flipY }), 'sweep', sweep)
          const [a, b, mid, center] = traceSites(o)
          const arc = tracePath(o).arcs[0]
          near(dist(a, center), dist(mid, center))
          near(dist(b, center), dist(mid, center))
          near(dist(a, world(o, arcAt(arc, 0))), 0)
          near(dist(b, world(o, arcAt(arc, 1))), 0)
          near(dist(mid, world(o, arcAt(arc, 0.5))), 0)
          assert.equal(arc[5], sweep < 0)
          const bounds = traceBounds(o)
          for (let i = 0; i <= 36; i++) contains(bounds, world(o, arcAt(arc, i / 36)))
          for (const pt of traceControls(o)) near(dragTrace(o, pt.id, pt, false).trace.sweep, sweep)
        }
})

test('拖圆心或弧高能穿越半圆，吸附可关闭，精调与拖动一致', () => {
  const o = make('arc')
  const center = dragTrace(o, 'arcCenter', { x: 110, y: 150 })
  assert.equal(center.trace.sweep, 180)
  assert.equal(dragTrace(o, 'arcCenter', { x: 110, y: 50 }).trace.sweep, 270)
  const point = { x: 110, y: 192 }
  assert.equal(dragTrace(o, 'arcBend', point).trace.sweep, -90)
  assert.notEqual(dragTrace(o, 'arcBend', point, false).trace.sweep, -90)
  assert.deepEqual(editTrace(o, 'sweep', -90), dragTrace(o, 'arcBend', point))
  assert.equal(traceFields(center)[0].value, 180)
  assert.equal(o.trace.sweep, 90)
})

test('半圆只能翻转，两端始终为直径', () => {
  const o = make('semi')
  const next = dragTrace(o, 'arcBend', { x: 100, y: 170 })
  assert.deepEqual(next, editTrace(o, 'side', 1))
  assert.equal(next.trace.sweep, -180)
  const [a, b, mid, center] = traceSites(next)
  near(2 * dist(mid, center), dist(a, b))
  assert.equal(traceControls(next).length, 1)
})

test('弧形箭头尖沿切线，缩短箭杆不改变顶角，箭头未超出导出范围', () => {
  for (const w of [2, 160, 380]) for (const heads of [1, 2]) for (const sweep of [90, -90, 250, -220]) {
    const o = editTrace(make('arcArrow', { w, heads, arrowSize: 18, angle: 40 }), 'sweep', sweep)
    const [a, b, , center] = traceSites(o)
    const path = tracePath(o)
    assert.equal(path.lines.length, heads)
    path.lines.forEach((triangle, i) => {
      const [tip, left, right] = triangle.map((p) => world(o, p))
      const base = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
      near(dist(tip, i ? a : b), 0)
      near((base.x - tip.x) * (center.x - tip.x) + (base.y - tip.y) * (center.y - tip.y), 0)
      near(dist(left, right) / dist(base, tip), 0.84)
      if (w > 100) near(dist(base, tip), 18)
      const bounds = traceBounds(o)
      for (const p of [tip, left, right]) contains(bounds, p)
    })
  }
})

test('自由曲线穿过拖动点，保留另一控制点，旋转后曲线完整', () => {
  const original = make('free', { h: 120, angle: 35, flipY: true })
  const target = { x: 88, y: 133 }
  const o = dragTrace(original, 'freeA', target, false)
  const [p, q] = traceControls(o)
  near(dist(p, target), 0)
  near(dist(q, traceControls(original)[1]), 0)
  const [a, b, m] = traceSites(o)
  const [x1, y1, x2, y2] = tracePath(o).cubics[0]
  const c = world(o, { x: x1, y: y1 }), d = world(o, { x: x2, y: y2 })
  const point = (t) => {
    const v = 1 - t
    const dim = (k) => a[k]*v**3 + 3*c[k]*v*v*t + 3*d[k]*v*t*t + b[k]*t**3
    return { x: dim('x'), y: dim('y') }
  }
  near(dist(point(1 / 3), p), 0)
  near(dist(point(2 / 3), q), 0)
  near(dist(point(0.5), m), 0)
  const bounds = traceBounds(o)
  for (let i = 0; i <= 100; i++) contains(bounds, point(i / 100))
  assert.equal(editTrace(o, 'ay', -35).trace.ay, -0.35)
})

test('尺寸标注箭头朝外、文字居中留白，界线独立于虚线，旋转后可拾取', () => {
  const o = make('dimension', { angle: 217 })
  o.trace.label = '2.5 m'
  o.trace.guides = true
  const events = []
  const ctx = {
    setLineDash(pattern) { this.pattern = pattern },
    fill(path) { this.heads = path.lines },
    stroke(path) { events.push([this.pattern, path.lines]) },
    save() {}, restore() {}, rotate(angle) { this.direction = angle },
    translate(x, y) { this.center = world(o, { x, y }) },
    fillText(text) { this.text = text },
  }
  drawTrace(ctx, o, [4, 3])
  assert.equal(ctx.text, o.trace.label)
  assert.ok(Math.cos(ctx.direction + o.angle * Math.PI / 180) > 0)
  assert.ok(hitLabel(o, ctx.center))
  assert.equal(ctx.heads.length, 2)
  near(ctx.heads[0][0].x, 0)
  near(ctx.heads[1][0].x, o.w)
  assert.deepEqual(events[0][0], [4, 3])
  assert.deepEqual(events[1][0], [])
  assert.equal(events[1][1].length, 2)
  for (const shaft of events[0][1]) for (const p of shaft) assert.ok(Math.abs(p.x - o.w / 2) > 35)
  const up = dragTrace(o, 'labelOffset', world(o, { x: 100, y: -79 }))
  near(up.trace.offset, 50, 0.01)
  assert.ok(!hitLabel(up, ctx.center))
  assert.ok(hitLabel(up, world(up, { x: 100, y: -50 })))
  assert.ok(traceClipMargin(up) > 50)
  contains(traceBounds(up), world(up, { x: 100, y: -50 }))
})

test('短尺寸线自动让出文字，拉长还原中间断线，不改标注参数', () => {
  const o = make('dimension', { w: 18 })
  const [, , m] = traceSites(o)
  assert.ok(!hitLabel(o, m))
  assert.equal(tracePath(o).lines.length, 3)
  const [grip] = traceControls(o)
  assert.equal(dragTrace(o, grip.id, grip).trace.offset, 0)
  const longer = { ...o, w: 200 }
  assert.equal(tracePath(longer).lines.length, 4)
  assert.equal(o.trace.offset, 0)
})

test('保存与读取保留参数，拒绝越界值和无效类型', () => {
  for (const kind of ['arc', 'arcArrow', 'semi', 'free', 'dimension']) {
    const trace = createTrace(kind)
    assert.deepEqual(readTrace({ ...JSON.parse(JSON.stringify(trace)), unknown: true }), trace)
  }
  for (const raw of [null, { kind: 'other' }, { kind: 'arc', sweep: Infinity }, { kind: 'semi', sweep: 87 },
    { ...createTrace('free'), bx: -4 }, { ...createTrace('dimension'), label: 'x'.repeat(25) },
    { ...createTrace('dimension'), offset: NaN }]) assert.throws(() => readTrace(raw))
})
