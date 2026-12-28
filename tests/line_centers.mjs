import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../validate.js'
import {
  createTrace, drawTraceGuides, editTrace, hitCenter, traceBounds, traceClipMargin, traceSites,
} from '../lineGeometry.js'

const shape = (type, extra) => ({
  id: crypto.randomUUID(), type, x: 70, y: 110, w: 200, h: 40, angle: 0, opacity: 100,
  fill: 'none', stroke: '#ffffff', sw: 3, dash: 'solid', groups: [], ...extra,
})
const arc = (kind, extra) => shape(kind === 'arcArrow' ? 'arrow' : 'line', { trace: createTrace(kind), ...extra })
function reload(objects) {
  const board = { id: crypto.randomUUID(), name: '1', w: 1280, h: 720, bg: '#fff', zoom: 0, ox: 0, oy: 0, objects }
  const doc = { version: 1, assets: {}, boards: [board], active: board.id, name: '', snap: true, grid: false, guides: true }
  return validate(JSON.parse(JSON.stringify(doc))).boards[0].objects
}

test('旧工程默认无圆心，圆、椭圆、弧及弧形箭头可独立保存圆心开关', () => {
  const list = [shape('ellipse'), shape('ring'), shape('arc'), arc('arc'), arc('arcArrow'), arc('semi')]
  assert.deepEqual(reload(list), list)
  list.forEach((o, i) => { o.showCenter = i % 2 === 0 })
  assert.deepEqual(reload(list), list)
  assert.throws(() => reload([arc('semi', { showCenter: 'false' })]))
  assert.equal(reload([shape('rect', { showCenter: true })])[0].showCenter, undefined)
})

test('小圆心角在弦框外的圆心仍可拾取并纳入导出与局部擦除范围', () => {
  for (const sweep of [-2, 2, -10, 10]) {
    const o = editTrace(arc('arcArrow'), 'sweep', sweep)
    const center = traceSites(o)[3]
    const u = center.x - o.x, v = center.y - o.y
    assert.ok(hitCenter(o, u, v, 0))
    assert.ok(!hitCenter(o, u, v + 20, 0))
    const hidden = traceBounds(o)
    assert.ok(center.y < hidden.y || center.y > hidden.y + hidden.h)
    for (const angle of [0, 45, 125]) {
      const next = { ...o, showCenter: true, angle }
      const p = traceSites(next)[3], b = traceBounds(next), pad = traceClipMargin(next)
      assert.ok(p.x - 3 > b.x && p.y - 3 > b.y && p.x + 3 < b.x + b.w && p.y + 3 < b.y + b.h)
      assert.ok(u > -pad && v > -pad && u < o.w + pad && v < o.h + pad)
    }
  }
})

function preview(o) {
  const before = structuredClone(o)
  const lines = [], dots = []
  const ctx = {
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, stroke() {}, fill() {},
    moveTo(x, y) { lines.push({ x, y }) }, lineTo(x, y) { lines.push({ x, y }) },
    arc(x, y, radius) { dots.push({ x, y, radius }) },
  }
  drawTraceGuides(ctx, o, 2)
  drawTraceGuides(ctx, shape('rect'), 2)
  assert.deepEqual(o, before)
  return { lines, dots }
}

test('拖动弧形时临时半径随翻转与旋转变化，提示不写入工程', () => {
  const o = arc('arc', { angle: 32, flipX: true })
  const [a, b, , c] = traceSites(o)
  const { lines, dots } = preview(o)
  assert.deepEqual(lines, [c, a, c, b])
  assert.deepEqual(dots, [{ ...c, radius: 2.25 }])
})

test('自由曲线临时手柄连接端点和实际贝塞尔控制点', () => {
  const o = arc('free', { angle: 71 })
  const [a, b, m] = traceSites(o)
  const { lines, dots } = preview(o)
  const [p, q] = dots.map(({ x, y }) => ({ x, y }))
  assert.deepEqual(lines, [a, p, b, q])
  for (const k of ['x', 'y'])
    assert.ok(Math.abs((a[k] + 3 * p[k] + 3 * q[k] + b[k]) / 8 - m[k]) < 1e-6)
})
