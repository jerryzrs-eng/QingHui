import test from 'node:test'
import assert from 'node:assert/strict'
import { analysisFor, axisOf, constructionOrder, isVector, syncGeometry, throughPoint } from '../construction.js'
import { validate } from '../validate.js'

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' ≠ '+b)
function line(type='line', props={}) {
  return { id:crypto.randomUUID(), type, x:40, y:100, w:200, h:.01, angle:0,
    groups:[], fill:'none', stroke:'#36c', sw:3, dash:'solid', opacity:100, ...props }
}
function direction(o) {
  const [a,b] = axisOf(o)
  return [b.x-a.x,b.y-a.y]
}
function board(objects) {
  const id = crypto.randomUUID()
  return { version:1,name:'几何',assets:{},active:id,grid:false,snap:true,guides:true,
    boards:[{id,name:'几何',w:1200,h:800,bg:'#fff',zoom:1,ox:0,oy:0,objects}] }
}
const child = (o, kind='parallel') => line('line',{construction:{kind,ref:o.id}})

test('支持旋转直线、单向矢量和两种斜面，排除弧线与双箭头', () => {
  for (const obj of [line('arrow',{heads:2}),line('arrow',{trace:{kind:'dimension'}}),
    line('line',{trace:{kind:'semi'}}),line('rect')]) {
    assert.equal(axisOf(obj),null)
    assert.equal(isVector(obj),false)
  }
  assert.equal(isVector(line('arrow',{force:'F_N'})),true)
  const [x,y] = direction(line('line',{angle:90,flipX:true,flipY:true}))
  close(x,0)
  close(y,-200)
  for (const type of ['phyRamp','phyRampBlock']) {
    const o = line(type,{h:100,angle:20,physics:{tilt:50,length:100,size:20,position:50}})
    const [u,v] = direction(o)
    close(Math.atan2(v,u)*180/Math.PI,-30)
  }
})

test('平行线和垂线通过指定点，改变参照时保持中心和长度，重复更新不漂移', () => {
  const p = {x:-57.5,y:127}
  const ref = line('line',{angle:43})
  const [dx,dy] = direction(ref)
  for (const kind of ['parallel','perpendicular']) {
    const [a,b] = throughPoint(ref,kind,p,380)
    close((a.x+b.x)/2,p.x)
    close((a.y+b.y)/2,p.y)
    close(Math.hypot(b.x-a.x,b.y-a.y),380)
    close(kind==='parallel'? (b.x-a.x)*dy-(b.y-a.y)*dx : (b.x-a.x)*dx+(b.y-a.y)*dy,0)
  }
  const one = child(ref), two = child(one,'perpendicular')
  const objects = [two,one,ref]
  for (const a of [0,43,70,90,135,180,255,270,320,359,400]) {
    ref.angle = a
    syncGeometry(objects)
    const stable = objects.slice()
    syncGeometry(objects)
    assert.ok(stable.every((o,i) => objects[i] === o))
    const [x,y] = direction(objects[0]), [u,v] = direction(objects[1])
    close(x*u+y*v,0)
    close(u,200*Math.cos(a*Math.PI/180))
    close(v,200*Math.sin(a*Math.PI/180))
    close(Math.hypot(x,y),200)
    assert.equal(objects[0].x,two.x)
    assert.equal(objects[0].y,two.y)
  }
})

test('一支力的方向变化联动另一支力的合成图，重力沿斜面分解保持竖直', () => {
  const g = line('arrow',{w:.01,h:170,force:'G'})
  const ramp = line('phyRampBlock',{h:100,physics:{length:100,tilt:30,size:24,position:50}})
  const slope = child(ramp)
  g.analysis = analysisFor(g,slope,{angle:true,resolve:true})
  const v = line('arrow',{vector:{name:'v_0',over:true}})
  v.analysis = analysisFor(v,g,{sum:true})
  const list = [g,v,slope,ramp]
  for (const tilt of [0,30,60,90]) {
    ramp.physics.tilt = tilt
    syncGeometry(list)
    const {dx,dy} = list[0].analysis
    close(dx,200*Math.cos(tilt*Math.PI/180))
    close(dy,-200*Math.sin(tilt*Math.PI/180))
    assert.deepEqual(direction(list[0]),[0,170])
  }
  list[0] = {...list[0],h:200,angle:90}
  syncGeometry(list)
  close(list[1].analysis.dx,-200)
  close(list[1].analysis.dy,0)
  assert.equal(list[1].analysis.sum,true)
  assert.equal(analysisFor(g,ramp,{sum:true}).sum,false)
})

test('删除参照解除约束，锁定的几何结果保留原样', () => {
  const ref = line('arrow')
  const arrow = line('arrow',{locked:true})
  arrow.analysis = analysisFor(arrow,ref,{sum:true})
  const locked = {...child(ref),locked:true}
  const free = child(ref)
  const list = [locked,arrow,free,ref]
  ref.angle = 45
  syncGeometry(list)
  assert.equal(list[0].construction,undefined)
  assert.equal(list[0].angle,0)
  assert.deepEqual(list[1].analysis,{...arrow.analysis,ref:null})
  assert.equal(list[2].angle,45)
  list.pop()
  list.push({...arrow,id:crypto.randomUUID(),locked:false})
  syncGeometry(list)
  assert.equal(list[2].construction,undefined)
  assert.equal(list[3].analysis,undefined)
  assert.deepEqual(validate(board(list)).boards[0].objects,list)
})

test('构造依赖按顺序迭代处理，不受图层顺序和链长影响', () => {
  const objects = [line()]
  for (let i=0;i<15000;i++) objects.push(child(objects.at(-1)))
  const map = new Map(objects.toReversed().map(o=>[o.id,o]))
  const order = constructionOrder(map)
  assert.equal(order.length,objects.length-1)
  assert.equal(order.at(-1),objects.at(-1).id)
  objects[0].construction = {kind:'parallel',ref:objects.at(-1).id}
  assert.equal(constructionOrder(map),null)
})

test('几何工程保留标注、方向和开关，拒绝断链、循环、自引用及非法目标', () => {
  const first = line('arrow',{vector:{name:'v_0',over:true}})
  const second = line('arrow',{angle:30})
  first.analysis = analysisFor(first,second,{angle:true,sum:true})
  const d = board([first,second])
  assert.deepEqual(validate(d).boards[0].objects,d.boards[0].objects)
  const invalid = (...objects)=>assert.throws(()=>validate(board(objects)))
  invalid(first)
  invalid(first,{...second,heads:2})
  invalid({...first,vector:{name:'v',over:1}},second)
  invalid({...first,vector:{name:'v'.repeat(13),over:true}},second)
  invalid({...first,analysis:{...first.analysis,ref:first.id}})
  invalid({...first,analysis:{...first.analysis,dy:NaN}},second)
  invalid({...first,analysis:{...first.analysis,dx:0,dy:0}},second)
  const a = line(), b = child(a)
  a.construction = {kind:'parallel',ref:b.id}
  invalid(a,b)
  invalid(child(first,'invalid'),first,second)
  invalid(line('rect',{analysis:first.analysis}),second)
})
