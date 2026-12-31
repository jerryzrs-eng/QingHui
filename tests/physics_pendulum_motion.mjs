import test from 'node:test'
import assert from 'node:assert/strict'
import { pendulumModel as model, pendulumMotion as motion } from '../physicsPendulum.js'

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b)
const rad = Math.PI/180
function make(raw={},angle=0) {
  const o = {type:'phyPendulum',w:162.5,h:250,angle,stroke:'#eef2ff',sw:3}
  return {...o,physics:model.normalize(o,raw)}
}
const edit = (o,key,value=true) => ({...o,physics:model.normalize(o,model.edit(o,key,value))})
const field = (o,key) => model.fields(o).find(f => f.key===key)
const grip = (o,key) => model.controls(o).find(h=>h.id===key)
function draw(o) {
  const ink = {}, api = {}
  for (const name of ['line','arc','circle','arrow','text','readings']) {
    ink[name] = []
    api[name] = (...args) => {
      for (const n of args) if (typeof n==='number') assert.ok(Number.isFinite(n))
      ink[name].push(args)
    }
  }
  model.draw(o,api)
  return ink
}
const size = ([x,y,u,v]) => Math.hypot(x-u,y-v)

test('手动单摆保持原参数和画法，静止释放按需显示物理读数',()=>{
  const o = make({showTension:true,tensionLength:80})
  assert.equal(motion(o),null)
  assert.ok(!('releaseMode' in o.physics))
  assert.ok(field(o,'tensionLength'))
  const released = edit(o,'releaseMode')
  assert.equal(released.physics.amplitude,30)
  assert.equal(motion(released).angle,20)
  assert.ok(!field(released,'tensionLength'))
  assert.equal(field(released,'length').unit,' cm')
  assert.deepEqual(draw(released).readings,[])
  assert.deepEqual(draw(edit(released,'releaseMode',false)),draw(o))
  const shown = edit(edit(released,'showMotionValues'),'leftEnd')
  assert.match(draw(shown).readings.flat().join(' '),/速率 = 0 m\/s.*拉力.*周期/)
  assert.deepEqual(draw(edit(shown,'releaseMode',false)).readings,[])
})

test('端点速度为零，最低点拉力含向心项，运动轨迹只覆盖可达角度',()=>{
  const o = make({releaseMode:true,amplitude:60,showVelocity:true,showTrack:true,showGravity:true,showTension:true})
  for (const [name,angle] of [['leftEnd',-60],['rightEnd',60],['bottom',0]]) {
    const pose = edit(o,name), {speed,tension} = motion(pose)
    const {arrow,arc} = draw(pose)
    near(motion(pose).angle,angle)
    near(speed,angle ? 0 : Math.sqrt(10))
    near(tension,angle ? 5 : 20)
    near(size(arrow[1])/size(arrow[0]),tension/10)
    near(arc[0][4]-arc[0][3],120*rad)
    assert.equal(arrow.length,angle ? 2 : 3)
  }
  const middle = edit(o,'bottom')
  const [, ,velocity] = draw(middle).arrow
  assert.ok(velocity[2]<velocity[0])
  near(velocity[1],velocity[3])
  const reverse = edit(middle,'reverseVelocity',false)
  const v = draw(reverse).arrow[2]
  near(v[2]-v[0],velocity[0]-velocity[2])
  assert.deepEqual(motion(reverse),motion(middle))
})

test('能量守恒、径向平衡、有限振幅周期，球质量和画面缩放不改变周期',()=>{
  // Independent midpoint quadrature of the transformed quarter-period.
  for (const amplitude of [1,15,37.5,60,85]) {
    let sum = 0
    for (let i=0;i<256;i++) {
      const sine = Math.sin(amplitude*rad/2)*Math.sin((i+.5)*Math.PI/512)
      sum += 1/Math.sqrt(1-sine*sine)
    }
    for (const length of [12,100,250]) for (const mass of [.1,1,10])
      for (const k of [-1,-.6,0,.6,1]) {
        const g=9.81, swing=k*amplitude, L=length/100
        const o=make({releaseMode:true,amplitude,length,mass,swing,g})
        const {period,speed,tension} = motion(o)
        near(period,2*Math.PI*Math.sqrt(L/g)*sum/256)
        near(speed*speed/2,g*L*(Math.cos(swing*rad)-Math.cos(amplitude*rad)))
        near(tension/mass-g*Math.cos(swing*rad),speed*speed/L)
        assert.deepEqual(motion({...o,w:o.w*2,h:o.h*2}),motion(o))
      }
  }
})

test('球心拖动受振幅限制，缩小振幅、锁定角度和摆长不会越界',()=>{
  const o = make({releaseMode:true,amplitude:42,swing:31})
  const pivot = grip(o,'pivot')
  const drag = (o,a,snap=true) => model.drag(o,'swing',{
    x:pivot.x+225*Math.sin(a*rad),y:pivot.y+225*Math.cos(a*rad)},snap)
  near(drag(o,41).physics.swing,42)
  near(drag(o,41,false).physics.swing,41)
  near(drag(o,-89,false).physics.swing,-42)
  near(drag(o,90).physics.swing,42)
  near(drag(o,-.9).physics.swing,0)
  const reduced = edit(o,'amplitude',15)
  near(motion(reduced).angle,15)
  near(motion(reduced).speed,0)
  const locked = edit(edit(o,'lockAngle'),'lockLength')
  assert.equal(field(locked,'amplitude').min,31)
  assert.equal(model.fields(locked).find(f=>f.type==='actions').disabled,true)
  assert.deepEqual(drag(locked,-20).physics,locked.physics)
  assert.deepEqual(edit(locked,'leftEnd'),locked)
  assert.deepEqual(edit(locked,'length',60),locked)
  near(edit(locked,'amplitude',2).physics.amplitude,31)
  const bad = make({swing:90,lockAngle:true})
  assert.ok(field(bad,'releaseMode').disabled)
  assert.deepEqual(edit(bad,'releaseMode'),bad)
})

test('旋转、摆动和调长后，球心与悬点连接坐标保持一致，保存重开不漂移',()=>{
  const o = edit(make({swing:-165,showMotionValues:true},170),'releaseMode')
  near(motion(o).angle,25)
  for (const angle of [-90,31,278]) {
    const turned = {...o,angle}
    assert.deepEqual(motion(turned),motion(o))
    for (const stop of ['leftEnd','bottom','rightEnd']) {
      const pose=edit(edit(turned,stop),'length',150)
      const sites=model.sites(pose)
      for (const [name,id] of [['center','swing'],['n','pivot']]) {
        const [,x,y] = sites.find(([key])=>key===name)
        near(x,grip(pose,id).x)
        near(y,grip(pose,id).y)
      }
      const reopened = make(JSON.parse(JSON.stringify(pose.physics)),angle)
      assert.deepEqual(draw(reopened),draw(pose))
      assert.deepEqual(reopened.physics,pose.physics)
    }
  }
})

test('清理异常输入并在最大摆角和极小速度时保持绘图有限',()=>{
  const o=make({releaseMode:true,amplitude:100,mass:-1,g:Infinity,swing:-150,showMotionValues:true,
    showGravity:true,showTension:true,showTrack:true,showVelocity:true,showTangential:true,showRadial:true})
  near(o.physics.mass,.1)
  near(o.physics.g,10)
  near(o.physics.amplitude,85)
  near(motion(o).angle,-85)
  near(motion(o).speed,0)
  for (const sw of [-85,-84.999999,0,84.999999,85]) draw(edit(o,'swing',sw))
})
