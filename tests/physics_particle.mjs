import test from 'node:test'
import assert from 'node:assert/strict'
import { deflectionModel as plate, deflectionGeometry as electric } from '../physicsDeflection.js'
import { magneticModel as magnet, magneticGeometry as magnetic } from '../physicsMagnetic.js'
import { dot, norm, diff, rad } from '../mechanics.js'

const near = (a,b,eps=1e-8) => assert.ok(Math.abs(a-b)<eps,a+' ≠ '+b)
const same = (a,b) => { near(a.x,b.x); near(a.y,b.y) }
const make = (model,raw={}) => ({
  ...(model===plate ? {type:'phyDeflection',w:480,h:240} : {type:'phyMagnetic',w:420,h:280}),
  physics:model.normalize(null,raw),angle:0,stroke:'#edf5ff',sw:3,
})
const electricAt = raw => electric(make(plate,raw))
const magneticAt = raw => magnetic(make(magnet,raw))
function draw(model,o) {
  const ink = {}, api = {}
  for (const key of ['circle','arc','quadratic','arrow','line','text','readings']) {
    ink[key] = []
    api[key] = (...args)=>ink[key].push(args)
  }
  model.draw(o,api)
  JSON.stringify(ink,(_,v)=>{
    if (typeof v==='number') assert.ok(Number.isFinite(v))
    return v
  })
  return ink
}

test('两组实验默认隐藏轨迹和结论，共用粒子参数、进度和球心连接点',()=>{
  for (const [model,geometry] of [[plate,electric],[magnet,magnetic]]) {
    const o = make(model), ink = draw(model,o)
    assert.equal(o.physics.speed,1)
    assert.equal(o.physics.ratio,1)
    assert.equal(o.physics.negative,false)
    assert.equal(ink.readings.length+ink.quadratic.length+ink.arc.length,0)
    assert.equal(ink.arrow.length,1)
    for (const [key,progress] of [['start',0],['half',50],['end',100]]) {
      const a = {...o,physics:model.edit(o,key,true)}, g = geometry(a)
      assert.equal(a.physics.position,progress)
      same(model.controls(a)[0],g.ball)
      assert.deepEqual(model.sites(a)[0],['center',g.ball.x,g.ball.y])
      assert.deepEqual(model.normalize(a,JSON.parse(JSON.stringify(a.physics))),a.physics)
    }
    for (const negative of [true,false]) {
      const a = make(model,{negative})
      assert.equal(model.controls(a)[0].kind,negative ? 'negative' : 'positive')
      assert.equal(draw(model,a).text.at(-1)[2],negative ? '−' : '+')
    }
  }
})

test('板间电场按 SI 单位计算，水平匀速、竖直匀加速，动能增量等于电场力做功',()=>{
  for (const negative of [false,true]) for (const reverse of [false,true]) {
    const sign = negative===reverse ? 1 : -1
    for (const position of [0,25,50,75,100]) {
      const g = electricAt({position,negative,reverse}), f = position/100
      assert.equal(g.hit,false)
      near(g.field,reverse ? -1e4 : 1e4)
      near(g.time*1e6,2*f)
      near(g.x,20*f)
      near(g.y,sign*2*f*f)
      near(g.vx,1e5)
      near(g.vy,sign*2e4*f)
      near((g.speed**2-g.vx**2)/2,g.acceleration*g.y/100,1e-5)
      near(g.direction.y/g.direction.x,g.vy/g.vx)
      near(g.exitDirection.y/g.exitDirection.x,sign*.2)
    }
  }
  near(electricAt({speed:2}).shift,.5)
  near(electricAt({length:10}).shift,.5)
  near(electricAt({ratio:2}).shift,4)
  near(electricAt({gap:5,voltage:500}).shift,2)
})

test('恰好碰到板端也截止，提前碰板不画出射线，无电场保持直线',()=>{
  for (const negative of [false,true]) for (const voltage of [0,2499.99,2500,2500.01,4000]) {
    const o = make(plate,{voltage,negative,position:100,showTrack:true,showExit:true,showValues:true,showForce:true})
    const g = electric(o), ink = draw(plate,o)
    const hit = voltage>=2500
    assert.equal(g.hit,hit)
    assert.equal(ink.line.length,hit ? 2 : 3)
    assert.equal(ink.arrow.length,voltage ? 2 : 1)
    assert.equal(ink.quadratic.length,1)
    same(g.ball,g.end)
    near(ink.quadratic[0][4],g.end.x)
    near(ink.quadratic[0][5],g.end.y)
    if (hit) {
      near(g.end.y,negative ? g.top : g.bottom)
      near(g.reach,20*Math.sqrt(2500/voltage))
      assert.match(ink.readings[0].at(-1),negative ? /碰上板/ : /碰下板/)
    } else {
      near(g.end.x,g.right)
      near(g.shift,(negative ? -1 : 1)*voltage/500)
      assert.match(ink.readings[0].at(-1),/出射/)
    }
  }
})

test('粒子拖动投影到抛物线，调板长和间距不改变比荷或入射速率',()=>{
  for (const raw of [{},{negative:true},{gap:16,speed:.2,ratio:10,voltage:5000},{voltage:0}]) {
    const o = make(plate,raw), g = electric(o)
    for (const f of [0,.1125,.5,.9999,1])
      near(plate.drag(o,'position',g.point(f),false).physics.position,f*100)
    assert.equal(plate.drag(o,'position',g.point(.49),true).physics.position,50)
    const len = plate.drag(o,'length',{x:g.entry.x+12.3*g.unit},false)
    assert.deepEqual(len.physics,{...o.physics,length:12.3})
    const gap = plate.drag(o,'gap',{y:g.entry.y-3.52*g.unit},true)
    assert.deepEqual(gap.physics,{...o.physics,gap:7})
  }
})

test('向里磁场中的正电荷向上偏转，反向单独改变旋向，速率及半径不变',()=>{
  for (const mode of ['in','out']) for (const negative of [true,false]) {
    const g = magneticAt({mode,negative,position:50})
    const turn = negative===(mode==='out') ? 1 : -1
    assert.equal(g.turn,turn)
    near(g.radius,20)
    near(g.flight,2*Math.PI)
    near(g.time,Math.PI)
    near(g.speed,1e5)
    near(g.ball.x,g.entry.x+g.r)
    near(g.ball.y,g.entry.y-turn*g.r)
    near(g.tangent.y,-turn)
    near(g.exit.y,g.entry.y-2*turn*g.r)
    near(g.outgoing.x,-1)
  }
  near(magneticAt({field:1}).radius,10)
  near(magneticAt({field:1}).flight,Math.PI)
  near(magneticAt({speed:2}).radius,40)
  near(magneticAt({speed:2}).flight,2*Math.PI)
  near(magneticAt({ratio:2}).radius,10)
})

test('磁场斜入射的优弧和劣弧都在磁场内，速度沿切线，力始终指向圆心',()=>{
  for (const mode of ['in','out']) for (const angle of [-75,-60,-30,0,30,60,75]) {
    const o = make(magnet,{mode,angle}), g = magnetic(o)
    near(g.span/rad,180-(mode==='in' ? 2 : -2)*angle)
    near(g.flight*g.speed*1e-6,g.radius/100*g.span)
    same(g.point(0),g.entry)
    same(g.point(1),g.exit)
    same(magneticAt({mode,angle,position:100}).tangent,g.outgoing)
    for (let position=0;position<=100;position++) {
      const a = magneticAt({mode,angle,position}), toCenter = diff(a.center,a.ball)
      if (position>0 && position<100) assert.ok(a.ball.x>g.entry.x)
      near(norm(toCenter),g.r)
      near(dot(toCenter,a.tangent),0)
      near(dot(toCenter,a.inward),g.r)
      near(norm(a.tangent),1)
      near(magnet.drag(o,'position',a.ball,false).physics.position,position)
    }
    near(magnet.drag(o,'angle',g.tail,false).physics.angle,angle)
    assert.deepEqual(magnet.drag(o,'position',g.center,true).physics,o.physics)
  }
})

test('零磁场不生成圆心、半径、出射点和力，沿入射方向拖动 40 cm',()=>{
  for (const angle of [-75,0,75]) {
    const o = make(magnet,{field:0,angle,position:50,showTrack:true,showForce:true,showRadius:true,showExit:true,showValues:true})
    const g = magnetic(o), ink = draw(magnet,o)
    for (const key of ['center','radius','exit']) assert.equal(g[key],null)
    near(g.flight,4)
    near(g.time,2)
    same(g.tangent,g.initial)
    assert.equal(ink.arc.length,0)
    assert.equal(ink.arrow.length,1)
    assert.match(ink.readings[0][0],/直线运动/)
    near(magnet.drag(o,'position',g.ball,false).physics.position,50)
    near(magnet.drag(o,'position',g.end,false).physics.position,100)
  }
})

test('异常字段归一化，极端参数的标记与箭头有限，旋转和缩放不改变物理读数',()=>{
  for (const model of [plate,magnet]) {
    const o = make(model,{speed:NaN,position:Infinity,negative:1,ratio:'9',mode:'bad',angle:null})
    assert.deepEqual(o.physics,make(model).physics)
    const display = Object.fromEntries(model.fields(o).filter(f=>f.group==='显示').map(f=>[f.key,true]))
    for (const speed of [.2,5]) for (const ratio of [.1,10]) for (const field of [.01,2]) {
      const a = make(model,{...display,speed,ratio,field,position:50,angle:75,voltage:5000})
      const ink = draw(model,a)
      assert.deepEqual(ink.readings,draw(model,{...a,w:a.w*2,h:a.h*2,angle:105}).readings)
      if (model===magnet) {
        const g = magnetic(a)
        near(g.radius,10*speed/ratio/field)
        assert.ok(g.r<=.38*a.h)
        assert.equal(ink.readings[0].includes('轨道已缩放，请按半径读数比较'),g.fitted)
      }
    }
  }
})
