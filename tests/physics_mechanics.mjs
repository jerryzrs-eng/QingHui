import assert from 'node:assert/strict'
import test from 'node:test'
import { presets } from '../shapePresets.js'
import { initPhysics, teachingModel, setModelField as set, applyModel } from '../physics.js'
import { rampGeometry, rampMotion } from '../physicsRamp.js'
import { leverGeometry } from '../physicsLever.js'
import { springGeometry } from '../physicsSpring.js'
import { pulleyGeometry, ropeLength } from '../physicsPulley.js'
import { diff,dot,norm,dir,along,rad } from '../mechanics.js'

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' ≠ '+b)
const same = (p,q) => near(norm(diff(p,q)),0)
function make(type,physics,angle=0) {
  const spec = presets.find(s => s.type === type)
  const o = { type,x:0,y:0,w:spec.aspect*200,h:200,angle,stroke:'#ecf4ff',sw:3 }
  return initPhysics(o,spec,{...o,physics})
}
function drag(o,id,q,snap=true) {
  const update = teachingModel(o).drag(o,id,q,snap)
  return { ...update,o:applyModel(o,update) }
}
function render(o) {
  const all = {}
  const api = {}
  for (const kind of ['polygon','line','arrow','arc','circle','text','readings']) {
    all[kind] = []
    api[kind] = (...args) => {
      for (const n of args) if (typeof n === 'number') assert.ok(Number.isFinite(n))
      all[kind].push(args)
    }
  }
  teachingModel(o).draw(o,api)
  return all
}
test('斜面坡脚与长度固定，滑块底面始终共线，转动画面重力仍竖直', () => {
  const o = make('phyRampBlock',{showGravity:true,showParallel:true,showNormal:true})
  const {foot,u} = rampGeometry(o)
  for (const a of [0,15,30,37,45,53,60,75,90]) {
    const target = along(foot,dir(a+.5),92*u)
    const result = drag(o,'tilt',target)
    assert.ok(result.snapped)
    near(result.physics.tilt,a)
    same(rampGeometry(result.o).foot,foot)
    for (const angle of [0,29,93,175,270]) {
      const { top,center,t,normal,block,gravity,parallel,perpendicular } = rampGeometry({...result.o,angle})
      near(norm(diff(top,foot)),100*u)
      near(dot(diff(center,foot),t),54*u)
      for (const q of block.slice(0,2)) near(dot(diff(q,foot),normal),0)
      near(dot(diff(gravity,center),dir(angle-90)),31*u)
      near(dot(diff(parallel,center),normal),0)
      near(dot(diff(perpendicular,center),t),0)
      same(along(parallel,diff(perpendicular,center),1),gravity)
    }
  }
  const free = drag(o,'tilt',along(foot,dir(37.6),92*u),false)
  near(free.physics.tilt,37.6)
  const turned = set(set(o,'gravityLocked',false),'gravityOffset',42)
  const {gravity,center} = rampGeometry(turned)
  near(dot(diff(gravity,center),dir(-48)),31*u)
})
test('斜边、滑块和摩擦力分别调节，越界提示，独立斜面没有滑块', () => {
  const o = make('phyRampBlock',{showFriction:true})
  const {foot,t,u} = rampGeometry(o)
  const n = drag(o,'length',along(foot,t,75*u))
  near(n.physics.length,150)
  near(n.physics.tilt,o.physics.tilt)
  const edge = drag(n.o,'position',along(foot,t,185*u))
  assert.match(edge.hint,/限位/)
  same(rampGeometry(edge.o).block[1],rampGeometry(edge.o).top)
  const a = rampGeometry(n.o), b = rampGeometry(set(n.o,'downhill',true))
  same(a.center,b.center)
  near(dot(diff(a.friction,a.center),diff(b.friction,b.center)), -((23*u)**2))
  const single = make('phyRamp')
  assert.equal(rampGeometry(single).center,undefined)
  same(rampGeometry(single).top,{x:single.w,y:0})
})
test('光滑斜面保留手动受力，支持力抵消重力法向分量，转图不改变物理量', () => {
  const original = make('phyRampBlock',{gravityLocked:false,gravityOffset:45,showFriction:true,support:70})
  assert.ok(!('motion' in original.physics))
  const o = set(original,'motion',true)
  assert.equal(render(o).arrow.length,0)
  assert.equal(render(o).readings.length,0)
  for (const tilt of [0,30,45,90]) {
    const model = set(o,'tilt',tilt)
    const { center,gravity,parallel,support,perpendicular } = rampGeometry({...model,angle:45})
    same(along(support,diff(perpendicular,center),1),center)
    same(along(gravity,diff(support,center),1),parallel)
    near(gravity.x,center.x)
    near(rampMotion(model.physics).a,10*Math.sin(tilt*rad))
  }
  const restored = set(o,'motion',false)
  assert.deepEqual(rampGeometry(restored),rampGeometry(original))
  assert.deepEqual(render(restored),render(original))
})
test('从坡顶起算实际行程，等时点按匀加速分布，拖动可吸附，缩放不改变读数', () => {
  let o = make('phyRampBlock',{motion:true,showPoints:true,showValues:true})
  o = set(set(set(o,'meters',12),'widthMeters',2),'distance',2.5)
  const {s,a,time,v,duration,points} = rampMotion(o.physics)
  near(s,2.5)
  near(a,5)
  near(time,1)
  near(v,5)
  near(duration,2)
  assert.equal(points.length,7)
  const {center,t,u} = rampGeometry(o)
  for (const [i,d] of points.entries()) {
    near(d,10*(i/6)**2)
    const moved = drag(o,'position',along(center,t,(s-d)*10*u+.1))
    assert.ok(moved.snapped)
    near(rampMotion(moved.physics).time,i/3)
  }
  const readings = render(o).readings
  assert.deepEqual(readings,[['s = 2.5 m    t = 1 s','v = 5 m/s    a = 5 m/s²']])
  assert.deepEqual(render({...o,w:o.w*2,h:o.h*2}).readings,readings)
  assert.deepEqual(make(o.type,JSON.parse(JSON.stringify(o.physics))).physics,o.physics)
})
test('水平静止不绘制虚假行程，给初速度后匀速，斜面初速度与重力加速度可调', () => {
  const o = make('phyRampBlock',{motion:true,tilt:0,showPoints:true,showVelocity:true})
  const still = rampMotion(o.physics)
  near(still.time,0)
  near(still.s,0)
  assert.deepEqual(still.points,[])
  assert.equal(render(o).arrow.length,0)
  const uniform = set(set(o,'speed',3),'distance',6)
  near(rampMotion(uniform.physics).time,2)
  const vertical = set(set(uniform,'tilt',90),'g',9.8)
  const {s,v,time} = rampMotion(vertical.physics)
  near(v,Math.sqrt(9+2*9.8*6))
  near(s,3*time+4.9*time*time)
})
test('弹簧经过伸长、原长、压缩，直径和圈数不变，固定端不能拖走', () => {
  const o = make('phySpring',{pinA:true,coils:11,diameter:17,showDelta:true})
  const {a,u} = springGeometry(o)
  for (const [len,s] of [[140,'+40'],[100,'0'],[46,'-54']]) {
    const {o:next} = drag(o,'b',along(a,dir(37),len*u))
    const result = springGeometry(next)
    same(a,result.a)
    near(result.length,len)
    near(result.diameter,u*17)
    near(norm(diff(result.rest,a)),100*u)
    assert.equal(next.coils,11)
    assert.equal(render(next).text[0][2],'Δx = '+s)
  }
  assert.deepEqual(drag(o,'a',{x:230,y:105}).physics,o.physics)
  const linked = {...o,endLink:{id:'cart',site:'w'}}
  assert.deepEqual(set(linked,'length',175).physics,o.physics)
  same(springGeometry(set(linked,'rest',62)).b,springGeometry(linked).b)
  assert.equal(set(linked,'endLink',false).endLink,undefined)
  const anchored = set(linked,'pinA',false)
  const compressed = set(anchored,'length',88)
  same(springGeometry(compressed).b,springGeometry(anchored).b)
  same(springGeometry(compressed).rest,springGeometry(anchored).a)
  const [start,,end] = render(compressed).arrow[0]
  near(start,springGeometry(anchored).a.x)
  near(end,springGeometry(compressed).a.x)
})
test('杠杆转动和改变杆长时支点不动，移动支点和作用点互不干扰', () => {
  const o = make('phyLever',{showF1:true,showF2:true})
  const a = leverGeometry(o)
  const moved = drag(o,'pivot',along(a.start,a.axis,50.5*a.u))
  assert.ok(moved.snapped)
  near(moved.physics.pivot,50)
  same(leverGeometry(moved.o).arrows[0].origin,a.arrows[0].origin)
  const turn = set(set(moved.o,'tilt',37),'length',155)
  same(leverGeometry(turn).pivot,leverGeometry(moved.o).pivot)
  const {o:next} = drag(o,'at2',along(a.start,a.axis,a.u*33))
  near(next.physics.at2,100/3)
  near(next.physics.at1,o.physics.at1)
})
test('力臂垂足在箭头之前、之后或恰好过支点，延长线与零力臂标注正确', () => {
  const o = make('phyLever',{pivot:50,at1:10,size1:12,showF1:true,showArms:true,showExtension:true})
  const a = leverGeometry(o)
  for (const deg of [30,90,150,0,180]) {
    const {o:next} = drag(o,'dir1',along(a.arrows[0].origin,dir(deg),a.u*12))
    const {arrows:[f],pivot} = leverGeometry(next)
    same(f.origin,a.arrows[0].origin)
    near(dot(diff(pivot,f.foot),f.vector),0)
    near(f.arm/a.u,Math.abs(40*Math.sin(deg*rad)))
    const scene = render(next)
    if (deg===30 || deg===150) {
      const from = deg===30 ? f.tip : f.origin
      assert.ok(scene.line.some(([x,y,u,v,s]) => s?.dash==='dash' && Math.hypot(x-from.x,y-from.y,u-f.foot.x,v-f.foot.y)<1e-6))
    }
    if (!f.arm) assert.ok(scene.text.some(row => row[2]==='L₁ = 0'))
  }
})
for (const type of ['phyPulley','phyMovingPulley']) {
  test(type+' 绳段相切，绕轮弧与两切点吻合，绳长包含弧段', () => {
    for (const exit of [-75,-45,0,37,60,90]) {
      const o = make(type,{exit})
      const {center,a,b,left,right,u,r} = pulleyGeometry(o)
      for (const [q,end] of [[a,left],[b,right]]) {
        near(norm(diff(q,center)),r)
        near(dot(diff(q,center),diff(q,end)),0)
      }
      const [x,y,radius,start,end,style] = render(o).arc.find(row => row[2]===r)
      same({x,y},center)
      same(along(center,dir(-start/rad),radius),a)
      same(along(center,dir(-end/rad),radius),b)
      const arc = ((end-start)*(style.ccw ? -1 : 1)+Math.PI*2)%(Math.PI*2)
      near(norm(diff(left,a))+norm(diff(right,b))+arc*r,ropeLength(o.physics)*u)
      const middle = teachingModel(o).controls(o).find(h=>h.id==='exit')
      near(drag(o,'exit',middle,false).physics.exit,exit)
    }
  })
  test(type+' 定长绳位移、半程关系、行程限位、改变轮径和解锁', () => {
    const o = make(type,{fixedLength:true})
    const a = pulleyGeometry(o), mobile = type==='phyMovingPulley'
    for (const dy of [-40,30,-1000,1000]) {
      const result = drag(o,'right',{x:a.right.x,y:a.right.y+dy},false)
      const b = pulleyGeometry(result.o)
      near(ropeLength(result.physics),ropeLength(o.physics))
      if (Math.abs(dy)>100) assert.match(result.hint,/限位/)
      else near(b.right.y-a.right.y,dy)
      if (mobile) {
        same(a.left,b.left)
        near(b.center.y-a.center.y,(b.right.y-a.right.y)/2)
      } else {
        same(a.center,b.center)
        near(b.left.y-a.left.y,-(b.right.y-a.right.y))
      }
    }
    for (const r of [6,27,47,64]) {
      const changed = set(o,'radius',r)
      near(ropeLength(changed.physics),ropeLength(o.physics))
      if (mobile) same(a.anchor,pulleyGeometry(changed).anchor)
      assert.ok(changed.physics.left>=5 && changed.physics.right>=5)
    }
    assert.equal(set(o,'exit',30).physics.exit,0)
    const unlocked = set(set(o,'fixedLength',false),'exit',30)
    near(unlocked.physics.exit,30)
    assert.notEqual(ropeLength(unlocked.physics),ropeLength(o.physics))
  })
}
test('参数清洗、重开幂等、显示选项和画面缩放', () => {
  for (const type of ['phyRamp','phyRampBlock','phyLever','phySpring','phyPulley','phyMovingPulley']) {
    const o = make(type,{ length:Infinity, radius:-10, tilt:NaN, fake:'123',size:1e88,position:4,showLabels:1 })
    const model = teachingModel(o)
    assert.ok(!('fake' in o.physics))
    assert.deepEqual(model.normalize(o,JSON.parse(JSON.stringify(o.physics))),o.physics)
    render(o)
    const scaled = {...o,w:o.w*2,h:o.h*2}
    for (const [i,h] of model.controls(o).entries()) {
      const q = model.controls(scaled)[i]
      near(q.x,h.x*2)
      near(q.y,h.y*2)
    }
    for (const f of model.fields(o)) if (f.type==='range') {
      assert.ok(f.min<=f.max && Number.isFinite(f.value ?? o.physics[f.key]),type+' '+f.key)
    }
  }
})
