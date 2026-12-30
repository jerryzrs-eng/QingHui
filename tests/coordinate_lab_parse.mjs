import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLab, labNumber } from '../labParse.js'

test('Lab clipboard reads spreadsheet headings, multiline Unicode and decimal input', () => {
  assert.deepEqual(parseLab('t / s\tv/(m/s)\r\n.1\t−3.2\r\n 1. \t ３．１ｅ－１ \n'), {
    labels: { xName: 't', xUnit: 's', yName: 'v', yUnit: 'm/s' },
    points: [[.1,-3.2],[1,.31]],
  })
  assert.deepEqual(parseLab('时间（s），加速度[m/s²]\n-2，0\n1.2, 4\n').labels,
    { xName: '时间', xUnit: 's', yName: '加速度', yUnit: 'm/s²' })
  assert.deepEqual(parseLab('x  y\n1    .5\n\n3  1e-4\r4;1').points, [[1,.5],[3,1e-4],[4,1]])
  assert.deepEqual(parseLab('2\t7\n1\t8\n2\t-2').points, [[2,7],[1,8],[2,-2]])
})

test('Lab clipboard rejects partial, malformed and out-of-range input', () => {
  assert.throws(() => parseLab('x\ty\n1\t'), /第 2 行纵轴/)
  assert.throws(() => parseLab('\t1\n2\t3'), /第 1 行横轴/)
  assert.throws(() => parseLab('t/s\tx/m'), /两列实验数据/)
  for (const text of ['0x15','1.1.1','=2+2','Infinity','NaN','3e-1000','１２００００','-100001'])
    assert.throws(() => labNumber(text, 1, 0))
  for (const text of ['1 2 3','NaN\tNaN\n3 4','1\t2\t3','1\t3\n4,,9','1;2\n3','1\t<svg>'])
    assert.throws(() => parseLab(text))
  assert.equal(parseLab('1 2\n'.repeat(512)).points.length, 512)
  assert.throws(() => parseLab('1 2\n'.repeat(513)), /512/)
})
