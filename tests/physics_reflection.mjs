import assert from 'node:assert/strict'
import test from 'node:test'
import { reflectionModel as model, reflectionGeometry as geometry } from '../physicsReflection.js'
import { along, angle, diff, dir, dot, norm, rad, wrap } from '../mechanics.js'

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b)
const same = (a,b) => near(norm(diff(a,b)),0)
const unit = v => ({ x:v.x/norm(v), y:v.y/norm(v) })
const edit = (o,key,value) => ({ ...o,physics:model.edit(o,key,value) })
const visible = { showNormal:true, showReflected:true, showAngles:true, showValues:true, showLabels:true }
function make(raw) {
  const o = { type:'phyReflection',w:406,h:280,angle:0,stroke:'#ecf4ff',sw:3 }
  return { ...o,physics:model.normalize(o,raw) }
}

function draw(o) {
  const ink = {}, api = {}
  for (const name of ['circle','line','polygon','arc','text','readings','arrow']) {
    ink[name] = []
    api[name] = (...args) => ink[name].push(args)
  }
  model.draw(o,api)
  assert.doesNotMatch(JSON.stringify(ink,(_,v) =>
    typeof v==='number' && !Number.isFinite(v) ? 'NaN' : v),/NaN|Infinity|undefined/)
  return ink
}

test('默认只给入射条件，按需显示法线、角弧、反射光线和读数', () => {
  const o = make(), p = o.physics
  assert.equal(p.incidence,40)
  assert.equal(p.position,50)
  assert.equal(p.tilt,0)
  assert.equal(p.fromRight,false)
  for (const key of Object.keys(visible)) assert.equal(p[key],false,key)
  const base = draw(o)
  assert.deepEqual(base.arc,[])
  assert.deepEqual(base.text,[])
  assert.deepEqual(base.readings,[])
  const angles = edit(o,'showAngles',true)
  assert.ok(angles.physics.showNormal)
  assert.equal(draw(angles).arc.length,1)
  const hidden = draw(edit(edit(angles,'showValues',true),'showLabels',true))
  assert.equal(hidden.polygon.length,1)
  assert.match(hidden.readings.flat().join(' '),/入射角.*40°/)
  assert.doesNotMatch(hidden.readings.flat().join(' '),/反射角|反射光线/)
  assert.ok(!hidden.text.some(([, ,label]) => label==='B' || label==='r'))
  assert.equal(edit(angles,'showNormal',false).physics.showAngles,false)
  const both = edit(angles,'showReflected',true)
  assert.equal(draw(both).arc.length,2)
  const shown = draw(edit(both,'showValues',true))
  assert.match(shown.readings.flat().join(' '),/40°/)
})

test('入射点在镜面上，法线垂直，反射仅反转传播方向的法向分量', () => {
  for (const tilt of [-90,-53,0,37,90]) for (const position of [0,29,50,100]) {
    for (const incidence of [0,.5,40,60,89]) for (const fromRight of [false,true]) {
      const o = make({tilt,position,incidence,fromRight})
      const { left,right,origin,source,target,normal,tangent } = geometry(o)
      same(tangent,dir(tilt))
      same(normal,dir(tilt+90))
      same(origin,along(left,diff(right,left),position/100))
      near(dot(normal,diff(right,left)),0)
      const incoming = unit(diff(origin,source)), outgoing = unit(diff(target,origin))
      near(dot(incoming,normal),-Math.cos(incidence*rad))
      near(dot(incoming,tangent),(fromRight ? -1 : 1)*Math.sin(incidence*rad))
      same(outgoing,along(incoming,normal,-2*dot(incoming,normal)))
    }
  }
})

test('垂直入射沿原路返回，两个传播方向相反，临近掠入射仍可绘制', () => {
  for (const tilt of [-90,0,30,90]) {
    const o = make({...visible,tilt,incidence:0})
    const { origin,source,target,normal } = geometry(o)
    same(unit(diff(source,origin)),normal)
    same(unit(diff(target,origin)),normal)
    const ink = draw(o)
    assert.deepEqual(ink.arc,[])
    assert.match(ink.readings.flat().join(' '),/入射角.*0°.*反射角.*0°/)
    const arrows = ink.polygon.map(([[tip,b,c]]) => {
      const base = along(b,diff(c,b),.5)
      return { direction:unit(diff(tip,base)),mid:along(base,diff(tip,base),.5) }
    })
    assert.equal(arrows.length,2)
    near(dot(arrows[0].direction,normal),-1)
    near(dot(arrows[1].direction,normal),1)
    assert.ok(norm(diff(arrows[0].mid,arrows[1].mid))>18)
    draw(make({...visible,tilt,incidence:89,position:100}))
  }
})

test('转镜对比保存初始方向，读数带符号，改换入射方向或隐藏反射后清除对比', () => {
  assert.equal(edit(make(),'compare',true).physics.compare,false)
  const o = edit(make({...visible,tilt:10}),'compare',true)
  for (const delta of [-20,15]) {
    const changed = edit(o,'tilt',10+delta)
    assert.equal(changed.physics.referenceTilt,10)
    assert.deepEqual(make(JSON.parse(JSON.stringify(changed.physics))).physics,changed.physics)
    const ink = draw(changed)
    assert.match(ink.readings[0][1],new RegExp('镜面转过 '+delta+'°.*反射光线转过 '+(2*delta)+'°'))
    const {origin,target} = geometry(o)
    assert.ok(ink.line.some(([x,y,u,v,style]) => style?.dash==='dash' &&
      norm(diff({x,y},origin))<1e-8 && norm(diff({x:u,y:v},target))<1e-8))
    for (const [key,value] of [['incidence',34],['fromRight',true],['showReflected',false]]) {
      const reset = edit(changed,key,value)
      assert.equal(reset.physics.compare,false)
      assert.ok(!('referenceTilt' in reset.physics))
      assert.doesNotMatch(draw(reset).readings.flat().join(' '),/转过/)
    }
    const fresh = edit(edit(changed,'compare',false),'compare',true)
    near(fresh.physics.referenceTilt,10+delta)
  }
})

test('保持入射方向转动平面镜，反射方向转过镜面转角的两倍', () => {
  const o = make(), before = geometry(o)
  const initial = angle(diff(before.target,before.origin))
  for (const tilt of [-35,-15,10,40,60]) {
    const a = geometry(edit(o,'tilt',tilt))
    same(a.origin,before.origin)
    same(unit(diff(a.source,a.origin)),unit(diff(before.source,before.origin)))
    near(wrap(angle(diff(a.target,a.origin))-initial),2*tilt)
  }
  const limited = edit(o,'tilt',-90)
  near(limited.physics.incidence,89)
  near(limited.physics.tilt,-49)
  const drag = model.drag(o,'tilt',along(before.origin,dir(30),o.w/2),false)
  near(drag.physics.tilt,30)
  near(drag.physics.incidence,10)
})

test('偏心入射时镜面绕入射点转，光源不动，到达右端仍可用左端转镜', () => {
  for (const position of [0,23,75,95,100]) {
    const o = edit(make({tilt:10}),'position',position)
    const a = geometry(o)
    const handle = model.controls(o).find(h=>h.id==='tilt')
    same(handle,position>75?a.left:a.right)
    const target = along(a.origin,dir(30),position>75?-180:180)
    const updated = model.drag(o,'tilt',target,true)
    near(updated.physics.tilt,30)
    const b = geometry({...o,physics:updated.physics})
    same(a.origin,b.origin)
    same(a.source,b.source)
    near(updated.physics.incidence,20)
  }
})

test('拖入射光线跨过法线、吸附常用角，拖入射点沿镜面投影并限位', () => {
  const o = make({tilt:15}), saved = structuredClone(o)
  const { origin,left,right,normal } = geometry(o)
  for (const sign of [-1,1]) {
    const q = along(origin,dir(105+sign*45.4),260)
    const result = model.drag(o,'incidence',q,true)
    assert.ok(result.snapped)
    near(result.physics.incidence,45)
    assert.equal(result.physics.fromRight,sign<0)
    near(model.drag(o,'incidence',q,false).physics.incidence,45.4)
  }
  for (const f of [-.4,.26,1.3]) {
    const q = along(along(left,diff(right,left),f),normal,52)
    const moved = model.drag(o,'position',q,false)
    near(moved.physics.position,100*Math.min(1,Math.max(0,f)))
    near(moved.physics.incidence,o.physics.incidence)
  }
  assert.deepEqual(o,saved)
})

test('缩放不改角度和读数，参数清洗后保存重开保持一致', () => {
  const o = make({...visible,position:31,tilt:-30,incidence:37})
  const scaled = { ...o,w:2*o.w,h:2*o.h,angle:125 }
  const a = geometry(o), b = geometry(scaled)
  for (const key of ['origin','left','right','source','target']) {
    near(b[key].x,2*a[key].x)
    near(b[key].y,2*a[key].y)
  }
  assert.deepEqual(draw(o).readings,draw(scaled).readings)
  const dirty = make({tilt:Infinity,incidence:NaN,position:1e9,fromRight:'false',unknown:true})
  assert.equal(dirty.physics.fromRight,false)
  assert.ok(!('unknown' in dirty.physics))
  for (const f of model.fields(dirty)) if (f.type==='range') {
    const v = f.value ?? dirty.physics[f.key]
    assert.ok(v >= f.min && v <= f.max,f.key)
  }
  for (const m of [o,dirty]) {
    assert.deepEqual(model.normalize(m,JSON.parse(JSON.stringify(m.physics))),m.physics)
    draw(m)
  }
})
