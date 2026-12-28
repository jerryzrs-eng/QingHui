import assert from 'node:assert/strict'
import test from 'node:test'
import { createLaser } from '../laser.js'

// Drive animation frames without wall-clock waits or a real canvas.
function rig(t) {
  let time = 0, frame, layer, transform
  const dots = [], trails = [], noop = () => {}
  const ctx = {
    setTransform(...args) { transform = args },
    arc(x,y,r) { dots.push([x,y,r,this.fillStyle,this.globalAlpha]) },
    stroke() { trails.push([this.lineWidth,this.strokeStyle,this.globalAlpha]) },
    createRadialGradient: () => ({ addColorStop:noop }),
    lineTo:noop, moveTo:noop, beginPath:noop, clearRect:noop, fill:noop, fillRect:noop,
  }
  const surface = {
    width: 1920, height: 1080,
    getBoundingClientRect: () => ({ width:1280, height:720, left:80, top:40 }),
    after(node) { layer = node },
  }
  const globals = {
    performance: { now: () => time },
    requestAnimationFrame(fn) { assert.equal(frame,undefined); frame = fn; return 1 },
    cancelAnimationFrame() { frame = undefined },
    document: { createElement: () => ({
      style:{}, getContext: () => ctx, setAttribute:noop, remove() { layer = undefined },
    }) },
  }
  for (const [key,value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{ configurable:true,value })
    t.after(() => old ? Object.defineProperty(globalThis,key,old) : delete globalThis[key])
  }
  return {
    laser:createLaser(surface),
    tick(at) {
      time = at
      const callback = frame
      frame = undefined
      dots.length = trails.length = 0
      callback?.()
      return { dots, trails, layer, transform, frame }
    },
  }
}
const point = (clientX,clientY,pointerId=1) => ({ clientX,clientY,pointerId })

test('激光点按、停留及淡出。静止时暂停刷新，松手后释放覆盖层', t => {
  const {laser,tick} = rig(t)
  const p = point(100,90)
  laser.start(p,'#ff374c',4)
  const first = tick(0)
  assert.deepEqual(first.transform,[1.5,0,0,1.5,0,0])
  assert.equal(first.layer.id,'laserLayer')
  assert.deepEqual(first.dots[0],[20,50,5.6,'#ff374c',1])
  assert.equal(first.frame,undefined)
  assert.ok(tick(5000).layer)
  laser.end(p)
  assert.equal(tick(5100).dots[0][4],1)
  const alpha = tick(5700).dots[0][4]
  assert.ok(alpha > 0 && alpha < 1)
  const done = tick(6200)
  assert.equal(done.frame,undefined)
  assert.equal(done.layer,undefined)
})

test('激光拖动接收合并采样，忽略其他触点，连续笔画独立褪色，取消时立即清空', t => {
  const {laser,tick} = rig(t)
  laser.start(point(80,40),'#55ddff',7)
  laser.move({...point(150,95),getCoalescedEvents:()=>[point(120,70)]})
  laser.end(point(110,80,2))
  const drawn = tick(30)
  assert.deepEqual(drawn.dots[0].slice(0,2),[70,55])
  assert.ok(drawn.trails.some(([width,color]) => width === 7 && color === '#55ddff'))
  const held = tick(1300)
  assert.equal(held.trails.length,0)
  assert.equal(held.frame,undefined)
  laser.end(point(150,95))
  tick(1700)
  laser.start(point(200,100))
  laser.end(point(200,100))
  assert.equal(tick(1800).dots.length,4)
  assert.equal(tick(2550).dots.length,2)
  laser.clear()
  const cleared = tick(2600)
  assert.equal(cleared.frame,undefined)
  assert.equal(cleared.layer,undefined)
})
