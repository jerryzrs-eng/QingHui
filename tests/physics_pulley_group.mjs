import assert from 'node:assert/strict'
import test from 'node:test'
import { pulleyGroupGeometry as geometry, pulleyGroupModel as model } from '../physicsPulleyGroup.js'

const modes = ['two','three']
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b)
const make = (raw={}) => ({type:'phyPulleyGroup',w:340,h:450,angle:0,stroke:'#ecf4ff',sw:3,
  physics:model.normalize(null,raw)})
const edit = (o,key,value) => ({...o,physics:model.edit(o,key,value)})
const same = (a,b) => { near(a.x,b.x); near(a.y,b.y) }
const display = {showRope:true,showPieces:true,showTravel:true,showArrows:true,showForce:true,showWork:true}

function render(o) {
  const ink = {}, api = {}
  for (const kind of ['polygon','line','arc','circle','arrow','text','readings']) {
    ink[kind] = []
    api[kind] = (...args) => ink[kind].push(args)
  }
  model.draw(o,api)
  JSON.stringify(ink,(_,v)=>{
    if (typeof v === 'number') assert.ok(Number.isFinite(v))
    return v
  })
  return ink
}

test('两种绕法全行程中绳段竖直相切、绕向连续、绳长固定且不穿轮', () => {
  for (const mode of modes) for (const lift of [0,.01,2.67,9,12,17.99,18]) {
    const o = make({mode,lift}), a = geometry(o)
    const n = mode==='two' ? 2 : 3
    assert.equal(a.runs.length,n+1)
    assert.equal(a.wheels.length,n)
    same(a.runs[0][0],a.anchor)
    same(a.runs[n][1],a.free)
    let length = 0
    for (const [start,end] of a.runs) {
      near(start.x,end.x)
      assert.ok(Math.abs(start.y-end.y)>0)
      length += Math.abs(start.y-end.y)
      for (const {center,r} of a.wheels) {
        const minY = Math.min(start.y,end.y), maxY = Math.max(start.y,end.y)
        const y = Math.max(minY,Math.min(center.y,maxY))
        assert.ok(Math.hypot(center.x-start.x,center.y-y)>=r-1e-8)
      }
    }
    for (const [i,{center,r,begin,end,ccw,lower}] of a.wheels.entries()) {
      const at = t=>({x:center.x+r*Math.cos(t),y:center.y+r*Math.sin(t)})
      same(at(begin),a.runs[i][1])
      same(at(end),a.runs[i+1][0])
      assert.equal(at((begin+end)/2).y > center.y,lower)
      for (const [j,t] of [[i,begin],[i+1,end]]) {
        const [s,e] = a.runs[j]
        near(Math.cos(t)*(ccw ? -1 : 1),Math.sign(e.y-s.y))
      }
      length += r*Math.abs(end-begin)
    }
    near(length/a.unit,a.length)
    near(a.length,n===2 ? 106+15*Math.PI : 127+20*Math.PI)
    near(a.weight.y-a.moving.y,20*a.unit)
    same(a.anchor,n===2 ? a.at(16,2) : a.at(26,43-lift))
    const {arc} = render(o)
    assert.deepEqual(arc.map(v=>v[5].ccw),n===2 ? [true,false] : [true,true,false])
  }
})

test('拖自由端、重物或动轮都只改变升高量，可吸附、取消吸附及限制行程', () => {
  for (const mode of modes) {
    const o = make({mode,lift:6,load:85,...display})
    const {n,unit} = geometry(o)
    const controls = model.controls(o)
    for (const id of ['moving','weight','free']) {
      const point = controls.find(h=>h.id===id)
      same(point,geometry(o)[id])
      const drag = (lift,snap) => model.drag(o,id,{x:point.x+50,
        y:point.y+(lift-6)*unit*(id==='free' ? n : -1)},snap)
      assert.deepEqual(drag(9.21,false).physics,{...o.physics,lift:9.21})
      assert.equal(drag(9.21,true).snapped,true)
      near(drag(9.21,true).physics.lift,9)
      for (const height of [-45,50]) {
        const result = drag(height,true)
        near(result.physics.lift,height<0 ? 0 : 18)
        assert.match(result.hint,/限位/)
      }
    }
    for (const [id,lift] of [['start',0],['half',9],['end',18]]) {
      const preset = edit(o,id,true)
      near(preset.physics.lift,lift)
      assert.equal(model.fields(preset).find(f=>f.type==='actions').active,id)
    }
    const other = edit(o,'mode',mode==='two' ? 'three' : 'two')
    same(geometry(other).weight,geometry(o).weight)
    near(Math.abs(geometry(other).free.y-geometry(o).free.y),6*unit)
  }
})

test('理想匀速提升时省力不省功，两种绕法全程各 1801 个高度核对位移与做功', () => {
  for (const mode of modes) {
    const zero = geometry(make({mode})), n = mode==='two' ? 2 : 3
    for (let i=0;i<=1800;i++) {
      const lift = i/100, load = [3,60,70.31,300][i%4]
      const a = geometry(make({mode,lift,load}))
      near(a.travel,n*lift)
      near((a.free.y-zero.free.y)/a.unit,a.travel)
      near((zero.weight.y-a.weight.y)/a.unit,lift)
      near(a.force*n,load)
      near(a.pullWork,a.force*a.travel/100)
      near(a.liftWork,load*lift/100)
      assert.equal(a.pullWork,a.liftWork)
      near(a.length,zero.length)
    }
    const justWork = render(make({mode,lift:9,showWork:true}))
    assert.deepEqual(justWork.readings,[['Fs = 5.4 J    Gh = 5.4 J']])
    assert.equal(justWork.arrow.length,0)
    assert.equal(justWork.text.length,0)
  }
})

test('答案默认隐藏，承重绳段、位移、拉力、功和绳长可分别展示', () => {
  for (const mode of modes) {
    const initial = render(make({mode,lift:9}))
    assert.deepEqual(initial.text,[])
    assert.deepEqual(initial.readings,[])
    assert.deepEqual(initial.arrow,[])
    const o = make({mode,lift:9,...display}), a = geometry(o)
    const ink = render(o), lines = ink.readings[0]
    assert.equal(lines.length,4)
    assert.match(lines[0],new RegExp('n = '+a.n))
    assert.match(lines[0],/绳长 L ≈/)
    assert.match(lines[1],new RegExp('h = 9 cm .*s = '+a.travel+' cm'))
    assert.match(lines[2],new RegExp('F = '+a.force+' N'))
    assert.equal(ink.arrow.length,4)
    const [h,s,G,F] = ink.arrow.map(([x,y,dx,dy])=>dy-y)
    near(s,-a.n*h)
    near(F*a.n,G)
    const noTravel = render(edit(o,'lift',0))
    assert.equal(noTravel.arrow.length,2)
    assert.match(noTravel.readings[0][3],/Fs = 0 J .*Gh = 0 J/)
  }
  const third = render(make({mode:'three',load:70,showForce:true}))
  assert.match(third.readings[0][0],/F ≈ 23.33 N/)
})

test('滑轮组输入校验、保存重开、等比缩放和整体旋转保持绳约束和读数', () => {
  assert.deepEqual(make({mode:'invalid',load:Infinity,lift:NaN,showTravel:1,extra:true}),make())
  assert.equal(make({load:800}).physics.load,300)
  assert.equal(make({load:0}).physics.load,3)
  for (const mode of modes) {
    const o = make({mode,lift:7.12,load:72.01,...display})
    assert.deepEqual(make(JSON.parse(JSON.stringify(o.physics))),o)
    const original = model.sites(o)
    for (const k of [.5,1,2]) {
      const resized = {...o,w:o.w*k,h:o.h*k,angle:137}
      assert.deepEqual(render(resized).readings,render(o).readings)
      near(geometry(resized).length,geometry(o).length)
      for (const [i,[id,x,y]] of model.sites(resized).entries()) {
        assert.equal(id,original[i][0])
        near(x,original[i][1]*k)
        near(y,original[i][2]*k)
      }
    }
  }
})
