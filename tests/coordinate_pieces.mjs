import test from 'node:test'
import assert from 'node:assert/strict'
import { axesPreset, curveBounds, curveEndpoints, curvePath, curvePresets, isCurve, nearestMarker } from '../curves.js'
import { defaultPlot, graphCurve, insertGraphCurve, changePlot, editGraphCurve,
  maxPieces, moveOrigin, readPlot, setGraphTransform, trimGraphCurve } from '../plot.js'

globalThis.Path2D = class {
  paths = []
  moveTo(x, y) { this.paths.push([[x, y]]) }
  lineTo(x, y) { this.paths.at(-1).push([x, y]) }
}

const line = (start, end, b = 1, rightEnd = 'open', leftEnd = 'solid') => ({
  type: 'fnLinear', plot: { start, end, a: 0, b, leftEnd, rightEnd },
})
const entry = pieces => ({ type: 'fnPiecewise', plot: {pieces}, stroke: '#1254ab', sw: 4, dash: 'dash' })
const graph = pieces => ({
  type: axesPreset.type, x: 0, y: 0, w: 800, h: 300,
  plot: insertGraphCurve(defaultPlot(axesPreset), entry(pieces)),
})
const curve = (...pieces) => graphCurve(graph(pieces), 0)

test('分段函数在跳跃处和空区间内不连线，重合端点以实心为准', () => {
  const c = curve(line(-3, 0), line(0, 1, -1), line(2, 3, -1, 'solid'))
  assert.deepEqual(curvePath(c).paths, [
    [[100, 100], [400, 100]], [[400, 200], [500, 200]], [[600, 200], [700, 200]],
  ])
  assert.equal(curveEndpoints(c).length, 6)
  assert.deepEqual(curveEndpoints(c).slice(1, 3),
    [{ x: 400, y: 100, style: 'open' }, { x: 400, y: 200, style: 'solid' }])
  assert.deepEqual(curveBounds(c), { x: 100, y: 100, w: 600, h: 100 })
  assert.equal(nearestMarker(c, 400, 100), null)
  const joined = curve(line(-4, 0), line(0, 4))
  assert.equal(curveEndpoints(joined).length, 3)
  assert.equal(curveEndpoints(joined)[1].style, 'solid')
  const hole = curve(line(-4, 0), line(0, 4, 1, 'solid', 'open'))
  assert.equal(curveEndpoints(hole)[1].style, 'open')
})

test('每段独立裁剪，三角函数按分段宽度校验，不在视野边缘或极点补端点', () => {
  const c = curve(line(-7, -2), {
    type: 'fnReciprocal', plot: { start: -2, end: 2, leftEnd: 'solid', rightEnd: 'open', a: 1, h: 0, k: 0 },
  }, line(2, 9))
  const paths = curvePath(c).paths
  assert.equal(paths.length, 4)
  assert.ok(paths[1].at(-1)[0] < 400 && paths[2][0][0] > 400)
  assert.equal(curveEndpoints(c).length, 4)
  const s = curve({ type: 'fnSin', plot: {
    start: .1, end: .2, leftEnd: 'open', rightEnd: 'solid', a: 1, w: 100, p: 0, k: 0,
  } })
  assert.ok(curveBounds(s).w > 9)
  assert.equal(curveBounds(curve(line(-20, -10))), null)
  const root = curve({ type: 'fnRoot', plot: {
    start: -2, end: 1, leftEnd: 'open', rightEnd: 'solid', a: 1, h: 0, k: 0,
  } })
  assert.deepEqual(curveEndpoints(root)[0], { x: 400, y: 150, style: 'solid' })
})

test('预设参数、独立端点、缩放和位置可保存，移动原点不改定义域，跨图粘贴不共用数据', () => {
  const pieces = curvePresets.filter(s => s.type !== 'fnHyperbola').map((spec, i) => {
    const plot = line(i - 4, i - 3).plot
    const { start, end, leftEnd, rightEnd } = plot
    return { type: spec.type, plot: { start, end, leftEnd, rightEnd,
      ...Object.fromEntries(spec.coeffs.map(c => [c.key, c.default])) } }
  })
  const owner = graph(pieces)
  assert.equal(isCurve(owner.plot.curves[0].type), false)
  owner.plot = setGraphTransform(owner, 0, { x: 1, y: .25, sx: .5, sy: 2 })
  owner.plot = editGraphCurve(owner.plot, 0, { readout: true, sw: 7 })
  const data = owner.plot.curves[0]
  assert.deepEqual(data.plot.pieces, pieces)
  const moved = moveOrigin(owner, { x: 70, y: 10 }, 0).plot
  const narrow = changePlot(axesPreset, moved, { xMin: .5, xMax: 2 })
  assert.deepEqual(narrow.curves[0], data)
  const copy = insertGraphCurve(narrow, data, owner.plot)
  assert.deepEqual(copy.curves[1], data)
  assert.notEqual(copy.curves[1].plot.pieces[0].plot, data.plot.pieces[0].plot)
  assert.deepEqual(readPlot(axesPreset, JSON.parse(JSON.stringify(copy))), copy)
  assert.equal(trimGraphCurve(owner, 0, 'end', 40), owner.plot)
})

test('拒绝双实心重复定义、重叠、逆序、过密、嵌套和非法分段，允许至多 16 段', () => {
  const list = Array.from({ length: maxPieces }, (_, i) => line(i, i + 1))
  assert.equal(graph(list).plot.curves[0].plot.pieces.length, 16)
  for (const pieces of [
    null, [], [...list, line(16, 17)], [line(1, 1)], [line(-1, -2)], [line(-1, 1), line(0, 3)],
    [line(-1, 0, 1, 'solid'), line(0, 1)], [line(NaN, 0)], [line(0, 1, NaN)],
    [line(0, 1, 1, 'none')], [entry(list)], [{ type: 'fnHyperbola', plot: {} }],
    [{ type: 'fnLinear', plot: { ...line(0,1).plot, markers: [] } }],
    [{ type: 'fnLinear', plot: { ...line(0,1).plot, study: {} } }],
    [-1, 0].map(i => ({ type:'fnCos', plot:{ start:i, end:i+1, leftEnd:'solid', rightEnd:'open',
      a:1, w:350, p:0, k:0 } })),
  ]) assert.throws(() => graph(pieces))
})
