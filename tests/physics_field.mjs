// Run with node --test tests/physics_field.mjs. Record the exact geometry
// sent to the Canvas API, independent of rasterization and display scale.
import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldModel as model } from '../physicsField.js'
import { presets, presetIcon, presetPaths } from '../shapePresets.js'
import { applyModel, initPhysics, setModelField } from '../physics.js'

globalThis.Path2D = class {
  constructor(d = '') {
    this.d = d
    this.arcs = []
    this.points = []
  }
  addPath(path) { this.d += path.d }
  moveTo(x, y) { this.points.push([x, y]) }
  lineTo(x, y) { this.points.push([x, y]) }
  arc(...args) { this.arcs.push(args) }
  closePath() {}
}
globalThis.DOMMatrix = class {
  translateSelf() { return this }
  scaleSelf() { return this }
}
const catalog = presets.filter((s) => s.category === '物理')
const spec = (type) => catalog.find((s) => s.type === type)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' ≠ ' + b)
function make(type = 'phyUniformField', extra = {}) {
  const o = { type, w: 290, h: 200, angle: 0, x: 60, y: 80, ...extra }
  return initPhysics(o, spec(type), { ...o })
}
function render(o) {
  const s = spec(o.type)
  const values = Object.fromEntries(s.params.map((p) => [p.key, o[p.key] ?? p.default]))
  return presetPaths(s, values, o.w, o.h, o)
}

// Each triangle is a tip point followed by the two base corners.
function triangles(o) {
  return render(o).head.d.split('Z').filter(Boolean).map((d) => {
    const [x, y, a, b, c, e] = d.slice(1).split(/[ L]/).map(Number)
    const dx = x - (a+c)/2, dy = y - (b+e)/2
    near((a-c)*dx + (b-e)*dy, 0)
    return { x, y, dx, dy, length: Math.hypot(dx, dy), width: Math.hypot(a-c, b-e) }
  })
}

test('旧场区保留尺寸和原有数量，重开不丢独立列数', () => {
  const e = make('phyUniformField', { density: 8 })
  assert.deepEqual(e.physics, { auto: false, density: 8 })
  const m = make('phyMagneticOut', { rows: 5, w: 470, h: 120 })
  assert.deepEqual(m.physics, { auto: false, rows: 5, cols: 5 })
  const changed = setModelField(m, 'cols', 9)
  assert.deepEqual(make(m.type, JSON.parse(JSON.stringify(changed))), changed)
  assert.equal(changed.w, 470)
  assert.equal(changed.h, 120)
  assert.deepEqual(model.normalize(m, { rows: 0, cols: 1e8, auto: 'yes' }),
    { auto: false, rows: 1, cols: 24 })
})

test('拖场区宽度和整体缩放均保持箭头尺寸、顶角及场线数', () => {
  const o = make()
  const wider = applyModel(o, model.drag(o, 'width', { x: 580, y: -20 }, false))
  assert.equal(wider.w, 580)
  assert.equal(wider.h, 200)
  for (const item of [o, wider, { ...wider, w: 1160, h: 400 }]) {
    const tips = triangles(item)
    assert.equal(tips.length, 5)
    tips.forEach((tip, i) => {
      near(tip.x, item.w * .62)
      near(tip.y, item.h * (i + .5) / 5)
      near(tip.dy, 0)
      near(tip.dx, 14)
      near(tip.width, 14 * .86)
    })
  }
  const short = triangles({ ...o, w: 16 })[0]
  assert.ok(short.length < 14 && short.length > 0)
  near(short.width / short.length, .86)
})

test('开启自动增减后按垂直于场线的尺寸重排，微调与直接输入一致', () => {
  const auto = setModelField(make(), 'auto', true)
  assert.equal(setModelField(auto, 'width', 580).density, 5)
  let stepped = auto
  for (let h = 201; h <= 400; h++) stepped = setModelField(stepped, 'height', h)
  assert.equal(stepped.density, 10)
  assert.equal(stepped.density, setModelField(auto, 'height', 400).density)
  assert.equal(triangles(stepped).length, 10)
  const manual = setModelField(stepped, 'auto', false)
  assert.equal(setModelField(manual, 'height', 120).density, 10)
  assert.equal(setModelField(stepped, 'density', 1).density, 1)
  near(triangles(setModelField(stepped, 'density', 1))[0].y, 200)
})

test('磁场自动增减按各自方向调整行列，关闭后数量固定', () => {
  const o = setModelField(make('phyMagneticIn'), 'auto', true)
  const wide = setModelField(o, 'width', 580)
  const taller = applyModel(wide, model.drag(wide, 'height', { x: 0, y: 600 }, false))
  assert.deepEqual([wide.physics.rows, wide.physics.cols], [3, 6])
  assert.deepEqual([taller.physics.rows, taller.physics.cols], [9, 6])
  const fixed = setModelField(taller, 'auto', false)
  assert.deepEqual(setModelField(fixed, 'width', 300).physics, { auto: false, rows: 9, cols: 6 })
  assert.deepEqual(model.fields(fixed).map((p) => p.key), ['width', 'height', 'rows', 'cols', 'auto'])
})

test('狭长磁场内的圆与叉保持对称，中心点均匀排列', () => {
  const extras = { w: 600, h: 80, physics: { rows: 2, cols: 5 } }
  const circles = render(make('phyMagneticOut', extras)).path.arcs
  const crosses = render(make('phyMagneticIn', extras)).path.points
  assert.equal(circles.length, 20)
  assert.equal(crosses.length, 40)
  for (let i = 0; i < 10; i++) {
    const [x, y, r, begin, end] = circles[i*2]
    near(x, 60 + 120 * (i % 5))
    near(y, 20 + 40 * Math.floor(i / 5))
    near(end - begin, 2*Math.PI)
    near(r, circles[0][2])
    near(r, 6 * circles[i*2 + 1][2])
    const [[a,b], [c,d], [e,f], [g,h]] = crosses.slice(i*4, i*4 + 4)
    near((a+c)/2, x)
    near((b+d)/2, y)
    near((e+g)/2, x)
    near((f+h)/2, y)
    near((a-c)*(e-g)+(b-d)*(f-h), 0)
    near(Math.hypot(c-a,d-b), Math.hypot(g-e,h-f))
  }
})

test('旋转后的场区拖动保持局部左上角不动，吸附可关闭或脱离', () => {
  const o = make('phyUniformField', { angle: 90 })
  const control = model.controls(o).find((p) => p.id === 'width')
  assert.deepEqual([control.x, control.y], [290, 100])
  const drag = (x, snap) => model.drag(o, control.id, { x, y: 100 }, snap)
  const u = drag(398, true)
  assert.ok(u.snapped)
  assert.equal(u.w, 400)
  assert.equal(drag(398, false).w, 398)
  assert.equal(drag(390, true).snapped, false)
  const next = applyModel(o, u)
  near(next.x + next.w/2 + next.h/2, o.x + o.w/2 + o.h/2)
  near(next.y + next.h/2 - next.w/2, o.y + o.h/2 - o.w/2)
})

test('全库图标有效，所有带箭头模板放大后箭头的尺寸与实际方向不变', () => {
  assert.equal(catalog.length, 68)
  for (const type of ['phyConvexLens','phyConcaveLens','phyLens','phyPulleyGroup','phyPlates','phyMagneticIn','phyDeflection','phyMagnetic',
    'phyWave','phyStanding','phyLongitudinal','phyTravelingWave'])
    assert.ok(catalog.some(s => s.type === type),type)
  for (const s of catalog) {
    assert.doesNotMatch(presetIcon(s), /NaN|Infinity|undefined/, s.type)
    if (!s.vectors) continue
    const o = { type: s.type, w: 600*s.aspect, h: 600 }
    const before = triangles(o), after = triangles({ ...o, w: 2*o.w, h: 2*o.h })
    assert.ok(before.length > 0)
    assert.equal(before.length, after.length)
    for (let i = 0; i < before.length; i++) {
      near(before[i].dx, after[i].dx)
      near(before[i].dy, after[i].dy)
      near(before[i].width, after[i].width)
      near(before[i].x * 2, after[i].x)
      near(before[i].y * 2, after[i].y)
    }
  }
})

test('正负电荷箭头沿半径方向，环形磁场箭头与半径垂直', () => {
  for (const outward of [true, false]) {
    const type = outward ? 'phyRadialOut' : 'phyRadialIn'
    const rays = triangles({ type, w: 400, h: 400, rays: 12 })
    assert.equal(rays.length, 12)
    for (const { x, y, dx, dy } of rays) {
      near((x - 200)*dy - (y - 200)*dx, 0)
      assert.equal((x - 200)*dx + (y - 200)*dy > 0, outward)
    }
  }
  const circular = triangles({ type: 'phyCircularField', w: 400, h: 400 })
  assert.equal(circular.length, 2)
  for (const { x, y, dx, dy } of circular) near((x - 200)*dx + (y - 200)*dy, 0)
})
