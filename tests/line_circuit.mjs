import test from 'node:test'
import assert from 'node:assert/strict'
import { circuitFlow } from '../circuitFlow.js'

const part = (id, name) => ({ id, type: 'phy' + name })
const node = id => ({ id, type: 'ellipse', junction: true })
const pin = (s) => {
  const [id, site = 'center'] = s.split('.')
  return { id, site }
}
const lead = (id, a, b) => ({ id, type: 'wire', wire: { axis: 'x' }, startLink: pin(a), endLink: pin(b) })
const cell = part('P', 'Cell')
function check(objects, label, expected = {}) {
  const result = circuitFlow(objects, 'P')
  assert.equal(result.label, label)
  assert.deepEqual(Object.fromEntries(result.directions), expected)
}

test('方向取决于接线端和电源极性，开关通断与电表不改动原图', () => {
  const base = [cell, part('L', 'Bulb'), lead('a', 'P.w', 'L.e'),
    lead('b', 'S.e', 'L.w'), lead('c', 'P.e', 'S.w')]
  const before = structuredClone(base)
  for (const type of ['OpenSwitch', 'Voltmeter']) check([...base, part('S', type)], '断路')
  for (const type of ['ClosedSwitch', 'Ammeter', 'Resistor']) {
    const objects = [...base, { ...part('S', type), polarity: -1, angle: 180 }]
    check(objects, '通路', { a: 1, b: -1, c: -1 })
    check(objects.reverse(), '通路', { a: 1, b: -1, c: -1 })
  }
  assert.deepEqual(base, before)
})

test('两支路并联，断开一路只显示剩余通路，忽略无连接的图形和其他电源', () => {
  const base = [part('P', 'Battery'), node('A'), node('B'), part('L', 'Bulb'), part('R', 'Resistor'),
    lead('a', 'P.w', 'A'), lead('b', 'L.w', 'A'), lead('c', 'L.e', 'B'),
    lead('d', 'A', 'S.w'), lead('e', 'S.e', 'R.w'), lead('f', 'B', 'R.e'), lead('g', 'B', 'P.e'),
    lead('stub', 'A', 'J'), node('J'), part('other', 'Cell')]
  const first = { a: 1, b: -1, c: 1, g: 1 }
  check([...base, part('S', 'ClosedSwitch')], '通路', { ...first, d: 1, e: 1, f: -1 })
  check([...base, part('S', 'OpenSwitch')], '通路', first)
  check([...base, { ...part('S', 'ClosedSwitch'), hidden: true }], '通路', first)
  check([...base, lead('extra', 'other.w', 'A')], '仅支持单电源串并联')
})

test('排除悬空、隐藏、擦断和普通连接符，识别电源短路和局部旁路', () => {
  const start = lead('a', 'P.w', 'L.w')
  const base = [cell, part('L', 'Bulb'), lead('b', 'L.e', 'P.e')]
  for (const patch of [{ hidden: true }, { opacity: 0 }, { cuts: [{}] }, { endLink: undefined },
    { type: 'line', wire: undefined }]) check([...base, { ...start, ...patch }], '断路')
  check([...base, start, lead('short', 'P.w', 'P.e')], '电源短路')
  check([cell, part('A', 'Ammeter'), lead('a', 'P.w', 'A.w'), lead('b', 'A.e', 'P.e')], '电源短路')
  const bypass = [...base, start, part('R', 'Resistor'), lead('c', 'P.w', 'R.w'), lead('d', 'R.e', 'L.w')]
  check(bypass, '通路', { a: 1, b: 1 })
  check([...bypass, lead('tie', 'L.w', 'P.w')], '并联导线分流不确定')
})

test('拒绝推测桥式电路与不支持的元件', () => {
  const network = [cell, node('A'), node('B'), node('C'), node('D'), lead('a', 'P.w', 'A'), lead('b', 'D', 'P.e')]
  function add(id, a, b, type = 'Resistor') {
    network.push(part(id, type), lead(id+'-1', a, id+'.w'), lead(id+'-2', id+'.e', b))
  }
  add('L', 'A', 'B')
  add('M', 'B', 'D')
  add('N', 'A', 'C')
  add('T', 'C', 'D')
  assert.equal(circuitFlow(network, 'P').directions.size, 10)
  add('bridge', 'B', 'C')
  check(network, '仅支持单电源串并联')
  check([cell, part('D', 'Diode'), lead('a', 'P.w', 'D.w'), lead('b', 'D.e', 'P.e')], '仅支持单电源串并联')
})

test('变阻器接入两端或滑片，滑片到端点时检查旁路', () => {
  const r = part('R','Rheostat')
  const base = [cell,lead('in','P.w','R.w'),lead('out','R.n','P.e')]
  check([...base,r],'通路',{in:1,out:1})
  check([...base,{...r,slider:15}],'电源短路')
  check([...base,{...r,slider:85}],'通路',{in:1,out:1})
  check([cell,{...r,slider:15},base[1],lead('end','R.e','P.e')],'通路',{in:1,end:1})
})

test('多级串并联按拓扑归并，不枚举所有可能路径', () => {
  const circuit = [cell]
  let last = 'P.w'
  for (let i = 0; i < 1000; i++) {
    const next = 'J' + i
    circuit.push(node(next))
    for (const id of ['L' + i, 'R' + i]) {
      circuit.push(part(id, 'Bulb'), lead(id+'-1', last, id+'.w'), lead(id+'-2', id+'.e', next))
    }
    last = next
  }
  circuit.push(lead('end', last, 'P.e'))
  const { label, directions } = circuitFlow(circuit, 'P')
  assert.equal(label, '通路')
  assert.equal(directions.size, 4001)
  assert.ok([...directions.values()].every(d => d === 1))
})
