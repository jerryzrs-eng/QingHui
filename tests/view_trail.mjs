import test from 'node:test'
import assert from 'node:assert/strict'
import { createViewTrail, nextScreen, centeredView } from '../viewTrail.js'

const at = (ox, id = 'page') => ({ id, ox, oy: 10, zoom: 2 })

test('quick move uses screen distances, leaving the area covered by the dock visible', () => {
  const step = dir => nextScreen(at(0), dir, 1280, 720, 65)
  assert.deepEqual(step('right'), { ox: -1280, oy: 10 })
  assert.deepEqual(step('left'), { ox: 1280, oy: 10 })
  assert.deepEqual(step('up'), { ox: 0, oy: 665 })
  assert.deepEqual(step('down'), { ox: 0, oy: -645 })
})

test('bookmarks locate the same point at different magnifications and obey pan bounds', () => {
  const board = { w: 1280, h: 720, infinite: true }
  assert.deepEqual(centeredView(board, -360, 560, 2), { ox: 2000, oy: -400, zoom: 2 })
  assert.deepEqual(centeredView(board, -360, 560, .5), { ox: 500, oy: -100, zoom: .5 })
  assert.equal(centeredView(board, -1e8, 0, .5).ox, 4850000)
})

test('wheel bursts are one stop and deleted pages and duplicate cameras are skipped', () => {
  const t = createViewTrail()
  const pages = [at(0)]
  t.record(at(0), at(1), true, 0)
  t.record(at(1), at(2), true, 60)
  t.record(at(2), at(3), true, 500)
  t.record(at(3), at(4, 'deleted'))
  t.record(at(4, 'deleted'), at(3))
  assert.deepEqual(t.previous(pages, at(3)), at(2))
  assert.deepEqual(t.previous(pages, at(3), true), at(2))
  assert.deepEqual(t.previous(pages, at(2), true), at(0))
  assert.equal(t.previous(pages, at(0)), null)
})

test('only the most recent 32 views are retained', () => {
  const t = createViewTrail()
  for (let i = 0; i < 64; i++) t.record(at(i), at(i + 1))
  for (let i = 64; i > 32; i--) assert.deepEqual(t.previous([at(0)], at(i), true), at(i - 1))
  assert.equal(t.previous([at(0)], at(32)), null)
})
