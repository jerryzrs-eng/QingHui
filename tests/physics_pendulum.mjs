import assert from 'node:assert/strict'
import test from 'node:test'
import { pendulumLegacy, pendulumModel as model } from '../physicsPendulum.js'

const rad = Math.PI / 180
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b)
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const ctrl = (o, id) => model.controls(o).find((item) => item.id === id)
const field = (o, key) => model.fields(o).find((item) => item.key === key)
const edit = (o, key, value) => ({ ...o, physics: model.normalize(o, model.edit(o, key, value)) })
const point = (p, n, a) => ({ x: p.x + n * Math.sin(a * rad), y: p.y + n * Math.cos(a * rad) })
const vec = ([x, y, u, v]) => ({ x: u - x, y: v - y })
const norm = (v) => Math.hypot(v.x, v.y)
const dot = (a, b) => a.x * b.x + a.y * b.y
const arrow = (scene, i) => vec(scene.arrow[i])

function pendulum(raw, angle = 0) {
  const o = { type: 'phyPendulum', x: 80, y: 50, angle, w: 130, h: 200, sw: 3, stroke: '#ecf4ff' }
  return { ...o, physics: model.normalize(o, raw) }
}

// Record the exact primitives used for presentation, hit testing and export.
function draw(o) {
  const scene = { arc: [], circle: [], line: [], arrow: [], text: [] }
  model.draw(o, Object.fromEntries(Object.keys(scene).map((key) => [key, (...args) => {
    for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n))
    scene[key].push(args)
  }])))
  return scene
}

test('默认只画悬点、摆线、平衡线、摆角弧和摆球', () => {
  const o = pendulum()
  const s = draw(o)
  assert.equal(s.circle.length, 2)
  assert.equal(s.line.length, 3)
  assert.equal(s.arc.length, 1)
  assert.deepEqual(s.arrow, [])
  assert.deepEqual(s.text, [])
  const [pivot, bob, mid] = model.controls(o)
  assert.equal(pivot.kind, 'move')
  close(length(mid, pivot), length(mid, bob))
  close(s.circle[1][0], bob.x)
  close(s.circle[1][1], bob.y)
  close(norm(vec(s.line[1])) + s.circle[1][2], length(pivot, bob))
  const hidden = model.fields(o).filter((f) => f.group === '显示')
    .reduce((obj, f) => edit(obj, f.key, false), o)
  for (const parts of Object.values(draw(edit(hidden, 'swing', -32)))) assert.deepEqual(parts, [])
})

test('拖动球心只调摆角，拖中点只调摆长，调半径不移动球心', () => {
  const o = pendulum()
  const pivot = ctrl(o, 'pivot'), bob = ctrl(o, 'swing')
  const original = structuredClone(o)
  const rotation = model.drag(o, 'swing', point(pivot, 370, -48), false)
  const swung = { ...o, physics: rotation.physics }
  close(field(swung, 'swing').value, -48)
  close(length(ctrl(swung, 'swing'), pivot), length(bob, pivot))
  const to = point(point(pivot, 1.4 * length(ctrl(swung, 'length'), pivot), -48), 50, 42)
  const stretched = { ...o, physics: model.drag(swung, 'length', to, false).physics }
  close(stretched.physics.length, 140)
  close(stretched.physics.swing, swung.physics.swing)
  for (const obj of [swung, stretched]) {
    close(draw(obj).circle[1][2], draw(o).circle[1][2])
    close(length(ctrl(obj, 'pivot'), pivot), 0)
  }
  const larger = edit(stretched, 'radius', 22)
  close(length(ctrl(stretched, 'swing'), ctrl(larger, 'swing')), 0)
  close(draw(larger).circle[1][2], 2 * draw(o).circle[1][2])
  const shortest = edit(larger, 'length', 1)
  assert.equal(shortest.physics.radius, 22)
  assert.equal(shortest.physics.length, field(larger, 'length').min)
  assert.deepEqual(o, original)
})

test('吸附平衡点、对称位置、常用角及长度比，可脱离、可关闭', () => {
  const o = pendulum({ swing: 28 }, 5)
  const pivot = ctrl(o, 'pivot')
  for (const [a, expected] of [[0.8, 0], [-22.5, -23], [36.2, 37], [126, 127], [-150.5, -150]]) {
    const end = point(pivot, 200, a + o.angle)
    const snapped = model.drag(o, 'swing', end, true)
    assert.ok(snapped.snapped)
    close(snapped.physics.swing - o.angle, expected)
    const raw = model.drag(o, 'swing', end, false)
    assert.ok(!raw.snapped)
    close(raw.physics.swing - o.angle, a)
  }
  assert.ok(!model.drag(o, 'swing', point(pivot, 200, 5 + 25), true).snapped)
  const r = length(pivot, ctrl(o, 'length'))
  const change = model.drag(o, 'length', point(pivot, r * 0.751, 28), true)
  assert.ok(change.snapped)
  close(change.physics.length, 75)
  assert.deepEqual(model.drag(o, 'swing', pivot, false).physics, o.physics)
})

test('参数锁定同时约束控制点和面板，取消锁定恢复调节', () => {
  const o = pendulum({ lockAngle: true, lockLength: true })
  assert.deepEqual(model.controls(o).map((c) => c.id), ['pivot'])
  for (const key of ['length', 'swing']) {
    assert.ok(field(o, key).disabled)
    assert.deepEqual(edit(o, key, 50), o)
    assert.deepEqual(model.drag(o, key, { x: 70, y: 300 }, false).physics, o.physics)
  }
  const free = edit(edit(o, 'lockLength', false), 'lockAngle', false)
  assert.equal(model.controls(free).length, 3)
  assert.equal(edit(free, 'length', 64).physics.length, 64)
})

test('任意朝向的重力保持竖直，重力分量矢量和正确，对称虚影关于平衡线对称', () => {
  for (const a of [-123, -22, 0, 43, 270, 415]) {
    const o = pendulum({
      showGravity: true, showTangential: true, showRadial: true, showTension: true,
      showGhost: true, showVelocity: true, showTrack: true,
    }, a)
    const scene = draw(o)
    const [G, t, r, T, v] = scene.arrow.map(vec)
    const u = vec(scene.line.find((line) => !line[4]))
    close(G.x * Math.cos(a * rad) - G.y * Math.sin(a * rad), 0)
    close(G.x * Math.sin(a * rad) + G.y * Math.cos(a * rad), norm(G))
    close(t.x + r.x, G.x)
    close(t.y + r.y, G.y)
    close(dot(t, r), 0)
    close(dot(t, u), 0)
    close(dot(v, u), 0)
    close(dot(T, u), -norm(T) * norm(u))
    const [gx, gy] = scene.circle[0]
    const pivot = ctrl(o, 'pivot'), bob = ctrl(o, 'swing')
    close(Math.hypot(gx - pivot.x, gy - pivot.y), length(pivot, bob))
    close(dot({ x: gx - bob.x, y: gy - bob.y }, G), 0)
    close(scene.arc[0][2], length(pivot, bob))
    const reverse = draw(edit(o, 'reverseVelocity', true))
    close(dot(arrow(reverse, 4), v), -(norm(v) ** 2))
  }
})

test('拉力箭长独立，重力方向解除锁定后跟随模型，零分量隐藏后可恢复', () => {
  const o = pendulum({ showGravity: true, showTension: true }, 33)
  const rotated = edit(o, 'swing', -50)
  close(norm(arrow(draw(o), 1)), norm(arrow(draw(rotated), 1)))
  const adjusted = edit(o, 'tensionLength', 84)
  close(norm(arrow(draw(adjusted), 1)), 2 * norm(arrow(draw(o), 1)))
  const released = edit(o, 'gravityLocked', false)
  const free = { ...released, angle: 86 }
  assert.deepEqual(draw(free).arrow, draw(o).arrow)
  const vertical = edit(free, 'gravityLocked', true)
  assert.notDeepEqual(draw(vertical).arrow[0], draw(free).arrow[0])
  const split = pendulum({ showTangential: true, showRadial: true, showAngle: true })
  assert.equal(draw(edit(split, 'swing', 0)).arrow.length, 1)
  assert.equal(draw(edit(split, 'swing', 90)).arrow.length, 1)
  assert.equal(draw(edit(split, 'swing', -40)).arrow.length, 2)
  assert.equal(draw(edit(split, 'swing', 0)).text[0][2], '0°')
})

test('整体等比缩放同步放大摆长、球和矢量，保留箭尖、标注和参数', () => {
  const o = pendulum({ showGravity: true, showLength: true, showAngle: true })
  const a = draw(o), b = draw({ ...o, w: 2 * o.w, h: 2 * o.h })
  close(a.circle[1][2] * 2, b.circle[1][2])
  close(a.arc[0][2] * 2, b.arc[0][2])
  close(norm(arrow(a, 0)) * 2, norm(arrow(b, 0)))
  assert.equal(a.arrow[0][4].head, b.arrow[0][4].head)
  assert.deepEqual(a.text.map((t) => t.slice(2)), b.text.map((t) => t.slice(2)))
})

test('旧版按原框中心恢复悬点与球心，保存重开不重复转换', () => {
  for (const old of [{ w: 100, h: 300 }, { w: 440, h: 150 }, { w: 130, h: 200 }]) {
    const h = Math.min(old.h, old.w / 0.65), w = h * 0.65
    const o = { ...pendulum(undefined, 38), w, h }
    o.physics = pendulumLegacy(old, o)
    const pivot = ctrl(o, 'pivot'), bob = ctrl(o, 'swing')
    close(pivot.x - w / 2, -0.15 * old.w)
    close(pivot.y - h / 2, -old.h / 2)
    close(bob.x - w / 2, 0.34 * old.w)
    close(bob.y - h / 2, 0.39 * old.h)
    assert.deepEqual(model.normalize(o, JSON.parse(JSON.stringify(o.physics))), o.physics)
  }
})

test('拒绝异常参数，所有绘图坐标均为有限数', () => {
  const o = pendulum({ length: -10, swing: NaN, gravityAngle: 'abc', radius: 100, showGravity: true,
    gravityLength: Infinity, showTrack: 1, scale: null, foo: 'unsafe' })
  assert.equal(o.physics.length, 12)
  assert.ok(o.physics.radius <= o.physics.length / 3)
  assert.equal(o.physics.showTrack, false)
  assert.ok(!('foo' in o.physics))
  draw(o)
})
