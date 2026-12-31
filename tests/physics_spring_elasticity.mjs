import test from 'node:test'
import assert from 'node:assert/strict'
import {springModel as model, springGeometry, springElasticity} from '../physicsSpring.js'
import {along, dir, dot, diff, norm} from '../mechanics.js'

const near = (x,y) => assert.ok(Number.isFinite(x) && Math.abs(x-y)<1e-8, x+' ≠ '+y)
function make(raw) {
  const o = {type:'phySpring', w:285,h:75,angle:0,sw:3,stroke:'#edf5ff'}
  return {...o,physics:model.normalize(o,raw)}
}
const edit = (o,key,value) => ({...o,physics:model.normalize(o,model.edit(o,key,value))})
function render(o) {
  const ink = {}, g = {}
  for (const kind of ['line','arrow','text','circle','readings']) {
    ink[kind] = []
    g[kind] = (...args) => {
      for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n))
      ink[kind].push(args)
    }
  }
  model.draw(o,g)
  return ink
}

test('原有弹簧示意保持不变，启用弹力计算后仍可隐藏所有答案', () => {
  const old = make({bx:125,coils:8})
  assert.ok(!('hookeMode' in old.physics))
  const enabled = edit(old,'hookeMode',true)
  assert.equal(enabled.physics.stiffness,100)
  assert.deepEqual(render(enabled),render(old))
  const shown = edit(edit(edit(enabled,'showForce',true),'showEnergy',true),'showForceValues',true)
  assert.equal(render(shown).arrow.length,2)
  assert.deepEqual(render(edit(shown,'hookeMode',false)),render(old))
  assert.deepEqual(make(JSON.parse(JSON.stringify(shown.physics))).physics,shown.physics)
  assert.deepEqual(render(edit(edit(shown,'hookeMode',false),'hookeMode',true)),render(shown))
  assert.equal(make({hookeMode:true,stiffness:-2}).physics.stiffness,1)
  assert.equal(make({hookeMode:true,stiffness:1e8}).physics.stiffness,1000)
  assert.equal(make({hookeMode:true,stiffness:Infinity}).physics.stiffness,100)
})

test('弹簧在任意方向的两端弹力等大反向，伸长和压缩时方向相反，弹性势能相等', () => {
  for (const k of [1,12.5,100,1000]) for (const angle of [0,35,90,-130,180]) {
    for (const change of [-20,-10,0,10,20]) {
      const t = dir(angle), b = along({x:9,y:27},t,100+change)
      const o = make({ax:9,ay:27,bx:b.x,by:b.y,hookeMode:true,showForce:true,stiffness:k})
      const data = springElasticity(o)
      near(data.delta,change)
      near(data.force,Math.abs(change)*k/100)
      near(data.energy,data.force*Math.abs(change)/200)
      near(dot(data.onA,t),k*change/100)
      near(dot(data.onB,t),-k*change/100)
      near(norm(data.onA),data.force)
      const ink = render(o)
      assert.equal(ink.arrow.length,change ? 2 : 0)
      const projected = ink.arrow.map(([x,y,a,b]) => dot({x:a-x,y:b-y},t))
      if (change) {
        assert.equal(Math.sign(projected[0]),Math.sign(change))
        near(projected[0],-projected[1])
      }
      const scaled = springElasticity({...o,w:570,h:150,angle:41})
      near(scaled.force,data.force)
      near(scaled.energy,data.energy)
    }
  }
})

test('沿轴拖动投影到原方向，不能越过固定点，吸附原长后没有残余力', () => {
  const o = make({hookeMode:true,pinA:true,axisLocked:true,ax:0,ay:0,bx:60,by:80,showForce:true})
  const {a,t,normal,u} = springGeometry(o)
  const drag = (n,snap) => {
    const point = along(along(a,t,n*u),normal,110)
    const update = model.drag(o,'b',point,snap)
    const next = {...o,physics:update.physics}
    const geo = springGeometry(next)
    near(dot(diff(geo.b,a),normal),0)
    return {next,geo,update}
  }
  const {next,update} = drag(99.4,true)
  assert.ok(update.snapped)
  assert.equal(springElasticity(next).force,0)
  assert.equal(render(next).arrow.length,0)
  near(drag(99.4,false).geo.length,99.4)
  near(drag(-40,false).geo.length,1)
  const left = make({hookeMode:true,pinB:true,axisLocked:true})
  const end = springGeometry(left).b
  const moved = model.drag(left,'a',{x:57,y:-10},true)
  near(moved.physics.ax,20)
  near(moved.physics.ay,moved.physics.by)
  assert.deepEqual(springGeometry({...left,...moved}).b,end)
})

test('两端连接禁用快捷操作，改变原长和劲度保持端点，随目标移动重新计算', () => {
  const o = {...make({hookeMode:true,showForceValues:true,showEnergy:true,showForce:true}),
    startLink:{id:'wall',site:'e'},endLink:{id:'cart',site:'w'}}
  for (const key of ['length','compress','stretch','natural']) assert.deepEqual(edit(o,key,75),o)
  assert.ok(model.fields(o).find(f=>f.type==='actions').disabled)
  const next = edit(edit(o,'rest',80),'stiffness',50)
  for (const key of ['a','b']) assert.deepEqual(springGeometry(next)[key],springGeometry(o)[key])
  const labels = render(next).readings.flat().join(' ')
  assert.match(labels,/伸长.*20 cm.*10 N.*1 J/)
  const compressed = {...next,physics:{...next.physics,bx:60}}
  assert.match(render(compressed).readings.flat().join(' '),/压缩.*-20 cm.*10 N.*1 J/)
  const coincident = {...next,physics:{...next.physics,bx:0}}
  assert.equal(render(coincident).arrow.length,0)
  assert.match(render(coincident).readings.flat().join(' '),/两端重合/)
})

test('压缩、原长和伸长跟随标定原长并保持选定基准端', () => {
  for (const fromEnd of [true,false]) {
    const o = make({hookeMode:true,rest:55,fromEnd,coils:9,showEnergy:true})
    for (const [key,n] of [['compress',44],['natural',55],['stretch',66]]) {
      const next = edit(o,key,true), data = springGeometry(next)
      near(data.length,n)
      const side = fromEnd ? 'b' : 'a'
      assert.deepEqual(data[side],springGeometry(o)[side])
      assert.equal(next.physics.coils,9)
      assert.equal(model.fields(next).find(f=>f.type==='actions').active,key)
      assert.equal(render(next).readings[0].length,1)
    }
  }
})
