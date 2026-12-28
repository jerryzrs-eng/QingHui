import test from 'node:test'
import assert from 'node:assert/strict'
import {
  axesPreset, curveBounds, curveEndpoints, curvePath, curvePresets, curveVisible, isCurve,
} from '../curves.js'
import {
  changePlot, defaultPlot, editGraphCurve, graphCurve, insertGraphCurve, mapGraphPoint,
  moveOrigin, readPlot, setGraphTransform, trimGraphCurve, unmapGraphPoint,
} from '../plot.js'
import { catalog, shapes } from '../shapes.js'

globalThis.Path2D = class {
  parts = []
  moveTo(x, y) { this.parts.push([[x, y]]) }
  lineTo(x, y) { this.parts.at(-1).push([x, y]) }
}

const graph = () => ({
  x: 200, y: 150, w: 800, h: 300, angle: 0, type: 'fnAxes', plot: defaultPlot(axesPreset),
})
const line = (nodes, fields = {}) => ({
  type: 'fnPolyline', stroke: '#34bcde', sw: 4, dash: 'solid', plot: { nodes, ...fields },
})
const trace = (nodes, fields) => {
  const o = graph()
  o.plot = insertGraphCurve(o.plot, line(nodes, fields))
  return graphCurve(o, 0)
}
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)
}

test('逐点折线保持原始顺序，可折返、可竖直，不混入公式图库', () => {
  assert.equal(isCurve('fnPolyline'), false)
  assert.ok(catalog.has('fnPolyline') && !shapes.includes(catalog.get('fnPolyline')))
  const c = trace([[-3, 0], [-1, 2], [2, 2], [2, 0], [-2, -1]])
  assert.deepEqual(curvePath(c).parts, [[[100, 150], [300, 50], [600, 50], [600, 150], [200, 200]]])
  assert.deepEqual(curveBounds(c), { x: 100, y: 50, w: 500, h: 150 })
  assert.deepEqual(curveEndpoints(c), [{ x: 100, y: 150, style: 'solid' }, { x: 200, y: 200, style: 'solid' }])
})

test('移出视野再返回时分段裁剪，不会误连边界或生成假端点', () => {
  const c = trace([[-6, 0], [1, 0], [1, 6], [2, 6], [2, -6]])
  assert.deepEqual(curvePath(c).parts, [[[0, 150], [500, 150], [500, 0]], [[600, 0], [600, 300]]])
  assert.deepEqual(curveEndpoints(c), [])
  const v = trace([[5, 4], [5, -7], [6, 5]])
  assert.equal(curveVisible(v.type, v.plot), false)
  assert.equal(curveBounds(v), null)
})

test('不等长坐标轴叠加旋转、缩放、平移时屏幕与原始数据坐标互逆', () => {
  const o = graph()
  o.plot = insertGraphCurve(o.plot, line([[-2, 1], [2, -1]]))
  assert.deepEqual(mapGraphPoint(o, -1, 2, 1), { x: 800, y: 250 })
  o.plot = setGraphTransform(o, 0, { x: 1, y: -2, sx: 1.5, sy: 0.5 })
  assert.deepEqual(mapGraphPoint(o, 0, 2, 1), { x: 1000, y: 375 })
  for (const angle of [0, 30, -90, 139.3, 180, 270]) {
    o.angle = angle
    for (const i of [-1, 0]) {
      for (const [x, y] of [[2, -1], [-3.25, 1], [0, 0]]) {
        const p = mapGraphPoint(o, i, x, y)
        const q = unmapGraphPoint(o, i, p.x, p.y)
        near(q.x, x)
        near(q.y, y)
      }
    }
  }
})

test('移原点、改范围、跨坐标系粘贴和编辑保留全精度数据与独立端点', () => {
  const o = graph(), nodes = [[-1.123456789, 1.123456], [1, 2], [2, -1]]
  const item = line(nodes, { leftEnd: 'open', rightEnd: 'none', readout: true })
  o.plot = insertGraphCurve(o.plot, item)
  const original = structuredClone(o.plot)
  const shifted = moveOrigin(o, { x: 30, y: 25 }, 0).plot
  assert.deepEqual(shifted.curves[0], item)
  const range = changePlot(axesPreset, shifted, { xMin: -3, xMax: 3 })
  const pasted = insertGraphCurve(range, item, o.plot)
  assert.deepEqual(pasted.curves[1], item)
  assert.notEqual(pasted.curves[0].plot.nodes[0], pasted.curves[1].plot.nodes[0])
  const edited = editGraphCurve(pasted, 1, { nodes: [[1, 1], [2, 2]], rightEnd: 'solid', dash: 'dash' })
  assert.equal(edited.curves[1].dash, 'dash')
  assert.deepEqual(edited.curves[0], item)
  assert.deepEqual(readPlot(axesPreset, JSON.parse(JSON.stringify(edited))), edited)
  assert.equal(trimGraphCurve(o, 0, 'start', 30), o.plot)
  assert.deepEqual(o.plot, original)
})

test('公式端点按真实截断位置呈现，双曲线区分上下两支，极点不标成端点', () => {
  const make = (type, options) => {
    const spec = curvePresets.find(item => item.type === type)
    return { type, w: 600, h: 400, plot: readPlot(spec, { ...defaultPlot(spec), leftEnd: 'open', rightEnd: 'solid', ...options }) }
  }
  const sin = make('fnSin', { start: 0, end: Math.PI / 2 })
  assert.deepEqual(curveEndpoints(sin), [{ x: 300, y: 200, style: 'open' }, { x: 375, y: 100, style: 'solid' }])
  const parked = make('fnSin', { cutStart: -10, end: 0 })
  assert.deepEqual(curveEndpoints(parked), [{ x: 300, y: 200, style: 'solid' }])
  const conic = make('fnHyperbola', { start: -3, end: 2 })
  assert.equal(curveEndpoints(conic).length, 3)
  const pole = make('fnReciprocal', { start: 0, end: 2 })
  assert.deepEqual(curveEndpoints(pole).map(p => p.style), ['solid'])
})

test('拒绝无效节点、错误端点类型、非法坐标读数及折线中的公式字段', () => {
  const parent = graph().plot
  for (const nodes of [null, [[1,2]], Array(257).fill([0,1]), [[1,2],[1]],
    [[1,2],[NaN,3]], [[1,2],['1',2]], [[0,0],[1,100001]]])
    assert.throws(() => insertGraphCurve(parent, line(nodes)))
  for (const opt of [{ leftEnd: 'filled' }, { rightEnd: null }, { readout: 1 }, { a: 1 },
    { start: 0 }, { markers: [] }, { reference: { entry: {} } }])
    assert.throws(() => insertGraphCurve(parent, line([[0,0],[1,2]], opt)))
})
