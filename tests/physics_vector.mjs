// Run directly with node tests/physics_vector.mjs. The recording canvas uses
// the same primitives as physics.js, without a browser dependency.
import assert from 'node:assert/strict'
import test from 'node:test'
import { vectorModel as model, vectorLegacy } from '../physicsVector.js'

const rad = Math.PI / 180
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b)
function make(physics, type = 'phyResultant') {
  const o = { type, w: type === 'phyComponents' ? 270 : 290, h: 200,
    angle: 0, sw: 3, stroke: '#334155', dash: 'solid' }
  return { ...o, physics: model.normalize(o, physics) }
}
const set = (o, key, value) => ({ ...o, physics: model.normalize(o, model.edit(o, key, value)) })
const field = (o, key) => model.fields(o).find((v) => v.key === key)
function drag(o, id, len, dir, snap = true) {
  const { ox, oy } = o.physics
  return model.drag(o, id, {
    x: (ox + len * Math.cos(dir * rad)) * o.h / 100,
    y: (oy - len * Math.sin(dir * rad)) * o.h / 100,
  }, snap)
}
function record(o) {
  const ink = { line: [], arrow: [], arc: [], text: [], circle: [] }
  model.draw(o, Object.fromEntries(Object.keys(ink).map((key) => [key, (...args) => {
    for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n))
    ink[key].push(args)
  }])))
  return ink
}
const end = ([x, y, u, v]) => [u - x, v - y]
const length = (arrow) => Math.hypot(...end(arrow))
function closes(o) {
  const arrows = record(o).arrow
  assert.equal(arrows.length, 3)
  const [a, b, r] = arrows.map(end)
  for (const i of [0, 1]) near(a[i] + b[i], r[i])
}

test('旧图转换保留拉伸过的端点，参数再次读取不重复转换', () => {
  for (const type of ['phyComponents', 'phyResultant']) {
    const o = make(undefined, type)
    for (const [w, h] of [[630, 200], [o.w, 540]]) {
      const old = { ...o, w, h, angle: 51 }
      const physics = vectorLegacy(old, o)
      const arrows = record({ ...o, physics }).arrow
      const [x, y, u, v] = arrows[2]
      const orth = type === 'phyComponents'
      near(x - o.w / 2, (orth ? -0.47 : -0.50) * w)
      near(y - o.h / 2, (orth ? 0.47 : 0.46) * h)
      near(u - o.w / 2, (orth ? 0.45 : 0.49) * w)
      near(v - o.h / 2, (orth ? -0.45 : -0.46) * h)
      assert.deepEqual(model.normalize(o, JSON.parse(JSON.stringify(physics))), physics)
    }
  }
})

test('分步揭示、个别显隐与样式在重读后保留，缩放仅改变杆长', () => {
  let o = make({ guides: false, showR: false, aColor: '#0369a1', aDash: 'dot', labels: true, aName: '速度' })
  assert.equal(record(o).line.length, 0)
  assert.equal(record(o).arrow.length, 2)
  assert.equal(record(o).text.length, 2)
  assert.equal(record(o).text[0][2], '速度')
  assert.equal(record(o).arrow[0][4].color, '#0369a1')
  assert.equal(record(o).arrow[0][4].dash, 'dot')
  o = set(o, 'guides', true)
  assert.equal(record(o).line.length, 2)
  assert.equal(make(JSON.parse(JSON.stringify(o.physics))).physics.showR, false)
  o = set(o, 'showR', true)
  closes(o)
  const a = record(o), b = record({ ...o, h: o.h * 2, w: o.w * 2 })
  for (let i = 0; i < 3; i++) {
    near(length(b.arrow[i]), 2 * length(a.arrow[i]))
    assert.equal(b.arrow[i][4].head, a.arrow[i][4].head)
    assert.equal(b.text[i][3].size, a.text[i][3].size)
  }
})

test('等大反向时合量过零，恢复后尊重原显隐设置', () => {
  let o = set(make(), 'mode', 'equal')
  o = set(o, 'aLen', 90)
  assert.equal(o.physics.bLen, 90)
  const almost = set(o, 'angle', 179)
  assert.ok(length(record(almost).arrow[2]) < 4)
  const opposite = set(almost, 'angle', 180)
  assert.equal(record(opposite).arrow.length, 2)
  assert.equal(opposite.physics.showR, true)
  closes(set(opposite, 'angle', 120))
  const hidden = set(set(opposite, 'showR', false), 'angle', 120)
  assert.equal(record(hidden).arrow.length, 2)
  near(drag(o, 'b', 55, 75).physics.aLen, 55)
})

test('正交分解跨过轴线时分量从零反向，负分量转合成时构图不跳', () => {
  const base = make({ rLen: 100, rDir: 20 }, 'phyComponents')
  near(end(record(base).arrow[1])[1], -200 * Math.sin(20 * rad))
  const zero = set(base, 'rDir', 0)
  assert.equal(record(zero).arrow.length, 2)
  assert.equal(zero.physics.showB, true)
  const negative = set(zero, 'rDir', -20)
  near(end(record(negative).arrow[1])[1], 200 * Math.sin(20 * rad))
  const sum = set(negative, 'mode', 'sum')
  for (const i of [0, 1, 2])
    for (const j of [0, 1, 2, 3])
      near(record(negative).arrow[i][j], record(sum).arrow[i][j])
  closes(set(sum, 'mode', 'oblique'))
})

test('任意斜交轴保持矢量和，近共线提示，不画截断或不唯一的解', () => {
  for (const aDir of [-150, -20, 0, 71, 168]) {
    for (const angle of [-128, -31, 48, 133]) {
      for (const rDir of [-84, 12, 94, 152]) {
        const o = make({ mode: 'oblique', aDir, bDir: aDir + angle, rDir })
        closes(o)
      }
    }
  }
  for (const bDir of [-180, -1, 0, 1, 180]) {
    const o = make({ mode: 'oblique', aDir: 0, bDir, rDir: 90 })
    assert.equal(record(o).arrow.length, 1)
    assert.equal(record(o).line.length, 0)
    assert.match(field(o, 'angle').label, /共线|平行/)
    assert.match(drag(o, 'axisB', 120, bDir, false).hint, /共线|平行/)
    closes(set(o, 'bDir', 67))
  }
})

test('角度、方向、长度锁定同时约束面板和拖动，待求量不响应端点编辑', () => {
  const o = make({ aLen: 100, aDir: 15, bLen: 130, bDir: 75, lockALen: true, lockAngle: true })
  const turned = drag(o, 'a', 50, 45).physics
  near(turned.aLen, 100)
  near(turned.aDir, 45)
  near(turned.bDir, 105)
  assert.ok(field(o, 'angle').disabled)
  assert.ok(field(o, 'aLen').disabled)
  assert.deepEqual(set(o, 'angle', 45), o)
  assert.deepEqual(set(o, 'aLen', 70), o)
  const locked = set(o, 'lockBDir', true)
  assert.ok(!model.controls(locked).some((v) => v.id === 'a'))
  assert.deepEqual(drag(locked, 'a', 35, 90).physics, locked.physics)
  assert.deepEqual(drag(o, 'r', 40, 56).physics, o.physics)
  assert.deepEqual(set(o, 'rLen', 200), o)
  const d = make({ mode: 'oblique', lockRDir: true })
  assert.deepEqual(drag(d, 'a', 10, 0).physics, d.physics)
  assert.deepEqual(set(d, 'aLen', 15), d)
  assert.equal(drag(d, 'r', 60, 42).physics.rDir, d.physics.rDir)
})

test('角度和比例独立吸附，离开和关闭时恢复自由拖动，夹角弧保持长度', () => {
  const o = make({ aDir: 0, aLen: 120, bDir: 51, bLen: 94 })
  for (const a of [0, 15, 30, 37, 45, 53, 60, 75, 90, 127, 143, 180]) {
    const snap = drag(o, 'angle', 90, a - 0.7)
    assert.ok(snap.snapped)
    near(Math.abs(snap.physics.bDir), a)
    near(snap.physics.bLen, o.physics.bLen)
  }
  for (const n of [60, 80, 90, 120, 160, 180, 240]) {
    const snap = drag(o, 'b', n + 0.6, 42)
    assert.ok(snap.snapped)
    near(snap.physics.bLen, n)
    near(snap.physics.bDir, 42)
  }
  const free = drag(o, 'b', 91, 44.5, false)
  assert.equal(free.snapped, false)
  near(free.physics.bLen, 91)
  near(free.physics.bDir, 44.5)
  assert.equal(drag(o, 'b', 110, 42).snapped, false)
})

test('几何标注由构图决定，直角和等长不成立时自动隐藏', () => {
  const o = make({ aDir: 150, bDir: -120, aLen: 80, bLen: 80, equalMark: true, rightMark: true,
    guides: false, degrees: true, arc: true })
  const view = record(o)
  assert.equal(view.line.length, 4)
  assert.equal(view.arc.length, 1)
  assert.equal(view.arc[0][5].ccw, true)
  assert.equal(view.text[0][2], '90°')
  assert.equal(record(set(set(o, 'bDir', -110), 'aLen', 90)).line.length, 0)
})

test('文件字段白名单和默认值，拒绝非数值及无效选项', () => {
  const p = make({ mode: 'other', aName: 42, bLen: Infinity, aDir: NaN, aDash: 1,
    bColor: 'url(http://example.com)', axes: 'true', junk: {}, lockAngle: false }).physics
  assert.deepEqual(p, make().physics)
  for (const mode of ['sum', 'equal', 'orthogonal', 'oblique']) {
    const o = make({ mode })
    for (const f of model.fields(o)) assert.notEqual(f.value ?? o.physics[f.key], undefined)
    assert.deepEqual(model.normalize(o, o.physics), o.physics)
  }
})

test('夹角收至零或展开至平角再调回保持原侧，跨过两端后可主动换侧', () => {
  for (const side of [1, -1]) {
    for (const lockBDir of [false, true]) {
      for (const aDir of [-176, -32, 0, 39, 154]) {
        const original = make({ aDir, bDir: aDir + side * 60, arc: true, lockBDir })
        for (const boundary of [0, 180]) {
          const atLimit = set(original, 'angle', boundary)
          const reopened = make(JSON.parse(JSON.stringify(atLimit.physics)))
          assert.equal(reopened.physics.side, side)
          if (boundary === 180) assert.equal(record(reopened).arc[0][5].ccw, side > 0)
          const restored = set(reopened, 'angle', 60)
          near(restored.physics.aDir, original.physics.aDir)
          near(restored.physics.bDir, original.physics.bDir)
          assert.equal(record(restored).arc[0][5].ccw, side > 0)
        }
      }
    }
  }
  const old = make({ aDir: 130, bDir: 74 })
  const { side, ...legacy } = old.physics
  assert.equal(side, -1)
  assert.equal(make(legacy).physics.side, -1)
  const o = make({ aDir: 55, bDir: 35 })
  assert.equal(drag(o, 'angle', 23, 55).physics.side, -1)
  assert.equal(drag(o, 'angle', 23, 66).physics.side, 1)
  assert.equal(drag(o, 'angle', 23, -113).physics.side, -1)
})

test('夹角控制点吸附相对夹角，端点仍可吸附绝对方向', () => {
  const o = make({ aDir: 37, bDir: 80 })
  const arc = drag(o, 'angle', 42, 52.8)
  assert.ok(arc.snapped)
  near(arc.physics.bDir, 52)
  assert.equal(arc.hint, '夹角 15°')
  const end = drag(o, 'b', 42, 52.8)
  assert.ok(end.snapped)
  near(end.physics.bDir, 53)
  const mirror = make({ aDir: -80, bDir: -37, lockBDir: true })
  near(drag(mirror, 'angle', 42, -52.8).physics.aDir, -52)
})

test('方向锁和夹角锁限制冲突模式，解锁即可切换，面板和命令一致', () => {
  const reason = (o, mode) => field(o, 'mode').options.find(([key]) => key === mode)[2]
  const o = make({ aDir: 25, bDir: 85, aLen: 70, bLen: 110 })
  const angleLock = set(o, 'lockAngle', true)
  assert.match(reason(angleLock, 'orthogonal'), /夹角/)
  assert.deepEqual(set(angleLock, 'mode', 'orthogonal'), angleLock)
  const bLock = set(o, 'lockBDir', true)
  const orth = set(bLock, 'mode', 'orthogonal')
  near(orth.physics.bDir, 85)
  near(orth.physics.aDir, -5)
  assert.equal(orth.physics.mode, 'orthogonal')
  const both = set(bLock, 'lockADir', true)
  assert.match(reason(both, 'orthogonal'), /方向/)
  assert.deepEqual(set(both, 'mode', 'orthogonal'), both)
  const lengths = set(set(o, 'lockALen', true), 'lockBLen', true)
  assert.match(reason(lengths, 'equal'), /长度/)
  assert.deepEqual(set(lengths, 'mode', 'equal'), lengths)
  const equal = set(set(lengths, 'lockBLen', false), 'mode', 'equal')
  assert.equal(equal.physics.aLen, 70)
  assert.equal(equal.physics.bLen, 70)
  const negative = make({ mode: 'oblique', aDir: 0, bDir: 60, rDir: -20, lockBDir: true })
  assert.match(reason(negative, 'sum'), /反向/)
  assert.deepEqual(set(negative, 'mode', 'sum'), negative)
  const sum = set(set(negative, 'lockBDir', false), 'mode', 'sum')
  assert.equal(sum.physics.mode, 'sum')
  near(sum.physics.bDir, -120)
  closes(sum)
  for (const start of ['sum', 'equal', 'orthogonal', 'oblique']) {
    for (const end of ['sum', 'equal', 'orthogonal', 'oblique']) {
      const model = make({ mode: start, aDir: 87, bDir: 87 })
      assert.equal(reason(model, end), undefined)
      assert.equal(set(model, 'mode', end).physics.mode, end)
    }
  }
})
