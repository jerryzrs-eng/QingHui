import test from 'node:test'
import assert from 'node:assert/strict'
import { projectileModel as model, projectileGeometry as geometry } from '../physicsProjectile.js'

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7,a+' ≠ '+b)
function make(raw) {
  const o = { type:'phyProjectile', w:360, h:240, sw:3, stroke:'#ecf4ff', angle:0 }
  return { ...o, physics:model.normalize(o,raw) }
}
function draw(o) {
  const parts = {}, api = {}
  for (const name of ['line','arrow','circle','quadratic','text','readings']) {
    parts[name] = []
    api[name] = (...args) => {
      for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg))
      parts[name].push(args)
    }
  }
  model.draw(o,api)
  return parts
}

test('平抛以抛出点为原点，向下为正，横纵等比例，落地时间与初速度无关', () => {
  const o = make()
  const { flight, reach, time, x, y, vx, vy, speed, ball, landing } = geometry(o)
  near(flight,2)
  near(reach,30)
  near(time,1)
  near(x,15)
  near(y,5)
  near(vx,15)
  near(vy,10)
  near(speed,Math.sqrt(325))
  near(ball.x,o.w/2)
  near(ball.y,o.h/4)
  near(landing.x,o.w)
  near(landing.y,o.h)
  for (const v of [1,5,10,25]) {
    const a = geometry(make({speed:v,height:19.6,g:9.8,position:100}))
    near(a.flight,2)
    near(a.reach,2*v)
    near(a.ball.x,a.reach*a.u)
    near(a.ball.y,19.6*a.u)
    near(a.speed**2,v*v+2*9.8*19.6)
  }
})

test('拖动落点只改初速度，升降地面只改高度，跟踪点始终约束在抛物线上', () => {
  const o = make(), p = o.physics
  const { u, flight, point } = geometry(o)
  const fast = model.drag(o,'speed',{x:20*u*flight,y:-100},false)
  assert.deepEqual(fast.physics,{...p,speed:20})
  const low = model.drag(o,'height',{x:1000,y:10*u},false)
  assert.deepEqual(low.physics,{...p,height:10})
  const snapped = model.drag(o,'position',point(.749),true)
  near(snapped.physics.position,75)
  assert.ok(snapped.snapped)
  for (const f of [0,.001,.1,.749,1]) {
    const d = model.drag(o,'position',point(f),false)
    near(d.physics.position,100*f)
  }
  const outside = model.drag(o,'position',{x:9999,y:9999},false)
  near(outside.physics.position,100)
  const steep = make({height:30,speed:1})
  const a = geometry(steep)
  const d = model.drag(steep,'position',{x:a.ball.x,y:a.landing.y*.81},false)
  assert.ok(d.physics.position>89 && d.physics.position<91)
})

test('默认隐藏辅助线、读数和矢量，等时点横向等距、竖向位移成奇数比', () => {
  const o = make(), basic = draw(o)
  assert.equal(basic.quadratic.length,1)
  assert.deepEqual(basic.quadratic[0].slice(0,6),[0,0,180,0,360,240])
  assert.ok(!basic.arrow.length && !basic.text.length && !basic.readings.length)
  assert.ok(!basic.line.some(row=>row[4]?.dash==='dash'))
  const marks = draw(make({showPoints:true,showValues:true,showTrack:false,intervals:4,position:30}))
  assert.equal(marks.quadratic.length,0)
  assert.match(marks.readings[0][0],/Δt ≈ 0\.5 s/)
  for (let i=1;i<4;i++) {
    assert.ok(marks.circle.some(([x,y])=>x===i*90 && y===i*i*15))
  }
})

test('合速度与轨迹相切，分量合成速度，起点不重复绘制重合或零矢量', () => {
  const all = {showGuides:true,showComponents:true,showVelocity:true,showInitial:true,showValues:true}
  const parts = draw(make(all))
  assert.equal(parts.arrow.length,4)
  assert.match(parts.readings.flat().join(' '),/18\.03 m\/s/)
  const arrows = parts.arrow.filter(([x,y])=>x===180 && y===60)
  const [,,a,b] = arrows.find(([,,x,y])=>x>180 && y>60)
  near((b-60)/(a-180),10/15)
  assert.ok(arrows.some(([,,x,y])=>x===a && y===60))
  assert.ok(arrows.some(([,,x,y])=>x===180 && y===b))
  assert.equal(draw(make({...all,position:0})).arrow.length,1)
})

test('平抛参数校验、重开、缩放与连接点跟随', () => {
  const o = make({height:-5,g:Infinity,speed:NaN,intervals:9.7,position:120,showTrack:'no',bogus:true})
  assert.equal(o.physics.g,10)
  assert.equal(o.physics.position,100)
  assert.ok(Number.isInteger(o.physics.intervals))
  assert.ok(o.physics.showTrack && !('bogus' in o.physics))
  assert.deepEqual(model.normalize(o,JSON.parse(JSON.stringify(o.physics))),o.physics)
  const scaled = {...o,w:o.w*2,h:o.h*2,angle:51}
  for (const h of model.controls(o)) {
    const k = model.controls(scaled).find(k=>h.id===k.id)
    near(k.x,h.x*2)
    near(k.y,h.y*2)
  }
  const {ball} = geometry(o)
  assert.deepEqual(model.sites(o).find(([key])=>key==='center'),['center',ball.x,ball.y])
  draw(scaled)
})
