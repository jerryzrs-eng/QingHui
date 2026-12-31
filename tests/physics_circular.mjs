import assert from 'node:assert/strict'
import test from 'node:test'
import { circularModel as model, circularGeometry } from '../physicsCircular.js'
import { along, dir, diff, dot, norm, rad } from '../mechanics.js'

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b)
const same = (a,b) => near(norm(diff(a,b)),0)
const edit = (o,key,value) => ({ ...o,physics:model.edit(o,key,value) })
function make(raw) {
  const o = { type:'phyCircular',w:300,h:300,angle:0,stroke:'#ecf4ff',sw:3 }
  return { ...o,physics:model.normalize(o,raw) }
}
function draw(o) {
  const ink = {}, api = {}
  for (const key of ['circle','polygon','arc','line','arrow','text','readings']) {
    ink[key] = []
    api[key] = (...args) => {
      for (const n of args) if (typeof n==='number') assert.ok(Number.isFinite(n))
      ink[key].push(args)
    }
  }
  model.draw(o,api)
  return ink
}

test('圆周运动默认仅显示轨迹、转向、圆心和小球，辅助线和读数可分别开启', () => {
  const o = make(), s = draw(o), a = circularGeometry(o)
  assert.equal(s.circle.length,3)
  assert.equal(s.polygon.length,1)
  for (const k of ['line','arc','text','arrow','readings']) assert.deepEqual(s[k],[])
  near(a.radius,150)
  const hidden = draw(edit(o,'showTrack',false))
  assert.equal(hidden.circle.length,2)
  assert.equal(hidden.polygon.length,0)
  const guided = edit(o,'showGuides',true), d = draw(guided)
  assert.equal(d.line.length,2)
  near(d.arc[0][4],-45*rad)
  assert.equal(d.arc[0][5].ccw,true)
  assert.equal(model.controls(guided).find(q=>q.id==='position').arc.span,45)
  assert.deepEqual(d.readings,[])
  const values = draw(edit(o,'showValues',true))
  assert.deepEqual(values.arc,[])
  assert.match(values.readings[0].join(' '),/ω = 2 rad\/s.*aₙ = 12 m\/s².*T ≈ 3.14 s/)
  assert.doesNotMatch(values.readings[0].join(' '),/Δt/)
})

test('沿圆周拖小球时半径和圆心不变，吸附常用角和打点，半径沿直径调节', () => {
  const o = make({showPoints:true,intervals:10}), { center,radial,radius } = circularGeometry(o)
  const saved = structuredClone(o)
  for (const [deg,target] of [[.8,0],[37.4,37],[144.3,144],[180.9,180],[315.7,315],[359,0]]) {
    const point = along(center,dir(deg),275)
    const result = model.drag(o,'position',point,true)
    assert.ok(result.snapped)
    near(result.physics.position,target)
    const obj = { ...o,physics:result.physics }, moved = circularGeometry(obj)
    same(moved.center,center)
    same(moved.bob,along(center,dir(target),radius))
    const [,x,y] = model.sites(obj).find(([id])=>id==='ne')
    same({x,y},moved.bob)
    near(model.drag(o,'position',point,false).physics.position,deg)
  }
  assert.deepEqual(model.drag(o,'position',center,false).physics,o.physics)
  const stretched = model.drag(o,'radius',along(center,radial,-radius*1.49),true)
  near(stretched.physics.radius,4.5)
  near(stretched.physics.position,o.physics.position)
  assert.ok(stretched.snapped)
  assert.match(model.drag(o,'radius',center,true).hint,/限位/)
  assert.deepEqual(o,saved)
})

test('轨迹标记与切向速度随转向一起翻转，向心加速度恒指向圆心', () => {
  for (const position of [0,37,90,145,180,250,315,360]) {
    const o = make({position,showVelocity:true,showAcceleration:true})
    const { center, radial, bob } = circularGeometry(o)
    for (const clockwise of [false,true]) {
      const s = draw(edit(o,'clockwise',clockwise))
      const [v,a] = s.arrow.map(([x,y,u,w])=>{
        same({x,y},bob)
        return {x:u-x,y:w-y}
      })
      const sign = clockwise ? -1 : 1
      near(dot(v,radial),0)
      near(dot(v,dir(position+90)),sign*norm(v))
      near(dot(a,radial),-norm(a))
      const [[tip,l,r]] = s.polygon[0]
      const back = along(l,diff(r,l),.5)
      const width = diff(l,r), marker = diff(tip,back), mid = along(back,marker,.5)
      near(dot(width,marker),0)
      near(dot(diff(mid,center),marker),0)
      near(dot(marker,radial),-sign*norm(marker))
    }
  }
})

test('调高速率，两箭头均变长，极小半径下加速度箭头仍朝向圆心且不穿过圆心', () => {
  for (const radius of [.5,1,3,10]) {
    let lastV = 0, lastA = 0
    for (const speed of [.5,1,3,6,12,20,30]) {
      const o = make({radius,speed,showVelocity:true,showAcceleration:true})
      const { center, radius:r, bob, inward } = circularGeometry(o)
      const [v,a] = draw(o).arrow.map(([x,y,u,w])=>Math.hypot(x-u,y-w))
      assert.ok(v>lastV && a>lastA)
      near(norm(diff(inward,bob))+norm(diff(inward,center)),r)
      assert.ok(a<.8*r && a>draw(o).circle.at(-1)[2])
      const larger = circularGeometry({...o,w:600,h:600})
      near(norm(diff(larger.velocity,larger.bob)),v*2)
      near(norm(diff(larger.inward,larger.bob)),a*2)
      lastV = v
      lastA = a
    }
  }
})

test('等时点、周期、角速度和向心加速度由 SI 参数决定，整体缩放与旋转不改读数', () => {
  const o = make({radius:2,speed:5,showValues:true,showPoints:true,intervals:8})
  const { center, radius, period, omega, acceleration, interval } = circularGeometry(o)
  near(omega,2.5)
  near(period,.8*Math.PI)
  near(acceleration,12.5)
  near(interval,period/8)
  const s = draw(o)
  assert.match(s.readings[0].at(-1),/Δt ≈ 0.31 s/)
  assert.equal(s.circle.length,11)
  for (let i=0;i<8;i++) {
    const [x,y] = s.circle[i+1]
    same({x,y},along(center,dir(i*45),radius))
  }
  const scaled = { ...o,w:600,h:600,angle:125 }
  near(circularGeometry(scaled).radius,radius*2)
  assert.deepEqual(draw(scaled).readings,s.readings)
  const faster = circularGeometry(edit(o,'speed',10))
  near(faster.period,period/2)
  near(faster.acceleration,acceleration*4)
  const larger = circularGeometry(edit(o,'radius',4))
  near(larger.period,period*2)
  near(larger.acceleration,acceleration/2)
})

test('异常参数清洗、极限值和保存重开', () => {
  const o = make({radius:-1,speed:Infinity,position:NaN,clockwise:'false',intervals:50,unknown:true,
    showPoints:true,showGuides:true,showValues:true,showVelocity:true,showAcceleration:true})
  assert.equal(o.physics.clockwise,false)
  assert.ok(!('unknown' in o.physics))
  for (const field of model.fields(o)) if (field.type==='range')
    assert.ok(o.physics[field.key]>=field.min && o.physics[field.key]<=field.max)
  assert.deepEqual(model.normalize(o,JSON.parse(JSON.stringify(o.physics))),o.physics)
  const fast = draw(edit(o,'speed',30))
  assert.match(fast.readings[0].at(-1),/Δt ≈ 0.0044 s/)
  assert.equal(fast.circle.length,27)
})
