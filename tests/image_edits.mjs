import test from 'node:test'
import assert from 'node:assert/strict'
import { readImageEdits, removePaper, setImageCrop } from '../imageEdits.js'

const crop = { x: 0.2, y: 0.1, w: 0.7, h: 0.6 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b)

function anchor(o, u, v) {
  const r = o.crop || { x: 0, y: 0, w: 1, h: 1 }
  const x = ((u - r.x) / r.w - 0.5) * o.w * (o.flipX ? -1 : 1)
  const y = ((v - r.y) / r.h - 0.5) * o.h * (o.flipY ? -1 : 1)
  const a = o.angle * Math.PI / 180
  return [o.x + o.w / 2 + x * Math.cos(a) - y * Math.sin(a),
    o.y + o.h / 2 + x * Math.sin(a) + y * Math.cos(a)]
}

test('repeated crops keep annotations registered through rotation, mirroring and reset', () => {
  for (const angle of [0, 37, 90, 180, 270, 315]) {
    for (const flipX of [true, false]) for (const flipY of [true, false]) {
      const original = { x: -50, y: 21, w: 920, h: 570, angle, flipX, flipY, src: 'poster' }
      const o = { ...original }
      const [x, y] = anchor(o, 0.52, 0.4)
      for (const area of [crop, { x: 0.45, y: 0.19, w: 0.22, h: 0.42 }, null]) {
        setImageCrop(o, area)
        const mark = anchor(o, 0.52, 0.4)
        near(mark[0], x)
        near(mark[1], y)
      }
      assert.ok(!Object.hasOwn(o, 'crop'))
      for (const k of ['x', 'y', 'w', 'h']) near(o[k], original[k])
      assert.equal(o.src, original.src)
    }
  }
})

test('paper removal preserves antialiasing, colored ink and existing transparency', () => {
  const pixels = [255,255,255,255, 0,0,0,150, 127,127,127,255, 255,0,0,255]
  const light = new Uint8ClampedArray(pixels), dark = light.slice()
  removePaper(light, false)
  removePaper(dark, true)
  assert.deepEqual([...light.slice(3)], [0, 0,0,0,150, 0,0,0,128, 255,0,0,255])
  assert.deepEqual([...dark.slice(3)], [0, 255,255,255,150, 255,255,255,128, 255,110,110,255])
})

test('image edit fields round-trip with old files and reject malformed crops or effects', () => {
  const read = (value) => {
    const saved = {}
    readImageEdits(value, saved)
    return saved
  }
  assert.deepEqual(read({}), {})
  const effects = { white: true, gray: false, dark: false, invert: true, brightness: -100, contrast: 100 }
  assert.deepEqual(read({ crop, effects: { ...effects, extra: 42 } }), { crop, effects })
  for (const value of [null, { ...crop, x: -1 }, { ...crop, y: 0.8 }, { ...crop, h: 0 }, { ...crop, w: NaN }])
    assert.throws(() => read({ crop: value }))
  for (const value of [null, { white: 1 }, { brightness: 101 }, { contrast: '-12' }])
    assert.throws(() => read({ effects: value }))
})
