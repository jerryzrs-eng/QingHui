import assert from 'node:assert/strict'
import test from 'node:test'
import { refractionModel as model, refractionGeometry as geometry } from '../physicsRefraction.js'

const rad = Math.PI/180
const near = (a,b) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<1e-8,a+' ≠ '+b)
function make(raw) {
  const o = { type:'phyRefraction',w:360,h:360,angle:0,stroke:'#ecf4ff',sw:3 }
  return { ...o,physics:model.normalize(o,raw) }
}
const edit = (o,key,value) => ({ ...o,physics:model.edit(o,key,value) })
const reopen = o => make(JSON.parse(JSON.stringify(o.physics)))
const length = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)

function render(o) {
  const ink = {}, api = {}
  for (const kind of ['line','circle','arc','polygon','text','readings']) {
    ink[kind] = []
    api[kind] = (...args) => ink[kind].push(args)
  }
  model.draw(o,api)
  assert.doesNotMatch(JSON.stringify(ink,(_,v) =>
    typeof v === 'number' && !Number.isFinite(v) ? 'NaN' : v), /NaN/)
  return ink
}

test('隐藏结论不泄露折射、临界或全反射状态，关法线收起角弧', () => {
  const o = make({n1:1.5,n2:1,showValues:true,showLabels:true,showAngles:true})
  assert.ok(o.physics.showNormal)
  for (const step of ['below','critical','above']) {
    const hidden = edit(o,step)
    const ink = render(hidden)
    assert.equal(ink.polygon.length,1)
    assert.equal(ink.arc.length,1)
    assert.doesNotMatch(ink.readings.flat().join(''),/全反射|临界|折射角/)
    assert.ok(!ink.text.some(([, ,label])=>['B','D','r'].includes(label)))
    assert.deepEqual(render(edit(hidden,'showNormal',false)).arc,[])
  }
})

test('临界光线沿界面，超过临界角无透射箭头、角弧和折射角，折射率相同不画反射', () => {
  const o = make({n1:1.5,n2:1,showValues:true,showLabels:true,showResult:true,showAngles:true,showCritical:true})
  const before = render(edit(o,'below')), at = render(edit(o,'critical')), after = render(edit(o,'above'))
  assert.match(before.readings.flat().join(' '),/折射角.*i < C/)
  assert.match(at.readings.flat().join(' '),/折射角 r = 90°.*i = C/)
  assert.match(after.readings.flat().join(' '),/全反射.*i > C/)
  assert.doesNotMatch(after.readings.flat().join(' '),/折射角/)
  for (const [ink,side] of [[before,1],[at,0],[after,-1]]) {
    assert.equal(ink.polygon.length,2)
    assert.equal(ink.arc.length,2)
    const [[tip]] = ink.polygon[1]
    assert.equal(Math.sign(tip.y-o.h/2),side)
    assert.ok(tip.x>o.w/2)
  }
  const same = render(edit(edit(o,'showReflected',true),'n2',1.5))
  assert.equal(same.polygon.length,2)
  assert.match(same.readings.flat().join(' '),/无全反射临界角/)
  const normal = render(edit(edit(o,'showReflected',true),'incidence',0))
  assert.equal(normal.polygon.length,3)
  assert.deepEqual(normal.arc,[])
})

test('折射光路默认给出两侧折射率，隐藏光路结论、辅助线和角度读数', () => {
  const o = make(), p = o.physics
  assert.equal(p.n1,1)
  assert.equal(p.n2,1.5)
  assert.equal(p.incidence,40)
  assert.equal(p.position,50)
  assert.equal(p.showIndices,true)
  for (const k of ['fromRight','showNormal','showResult','showReflected','showAngles',
    'showLabels','showValues','showCritical']) assert.equal(p[k],false,k)
  assert.equal(geometry(o).critical,null)
  near(edit(o,'critical').physics.incidence,40)
})

test('光线方向满足斯涅尔定律，反射关于法线对称，换侧和移动入射点保持几何关系', () => {
  for (const [n1,n2] of [[1,1.5],[1.333,1.5],[1.5,1],[2.42,1.333],[3,1],[1,3]]) {
    for (const incidence of [0,.1,15,30,40,45,60,89.99]) {
      for (const fromRight of [false,true]) for (const position of [0,33,50,100]) {
        const o = make({n1,n2,incidence,fromRight,position})
        const { origin,source,target,reflected,refraction,state } = geometry(o)
        near(origin.x,o.w*position/100)
        near(origin.y,o.h/2)
        const l = length(source,origin)
        near(l,o.h*.45)
        const sin = (origin.x-source.x)/l
        near(sin,(fromRight ? -1 : 1)*Math.sin(incidence*rad))
        near((origin.y-source.y)/l,Math.cos(incidence*rad))
        near(reflected.x,2*origin.x-source.x)
        near(reflected.y,source.y)
        if (n1*Math.abs(sin)>n2) {
          assert.equal(state,'total')
          assert.equal(target,null)
          assert.equal(refraction,null)
          continue
        }
        assert.equal(state,'transmit')
        assert.ok(target.y>origin.y)
        near(length(target,origin),l)
        near(n1*sin,n2*(target.x-origin.x)/l)
        near(refraction,Math.atan2(Math.abs(target.x-origin.x),target.y-origin.y)/rad)
      }
    }
  }
})

test('等折射率时光线不偏折，无临界角，接近掠入射也不触发全反射', () => {
  for (const n of [1,1.333,1.5,3]) for (const incidence of [0,42,89.99]) {
    const o = make({n1:n,n2:n,incidence,showCritical:true})
    const { origin,source,target,refraction,state,critical } = geometry(o)
    assert.equal(critical,null)
    assert.equal(state,'transmit')
    near(refraction,incidence)
    near(target.x+source.x,2*origin.x)
    near(target.y+source.y,2*origin.y)
    near(edit(o,'critical').physics.incidence,incidence)
  }
})

test('跳到精确临界角后沿界面传播，重开仍在临界状态，两侧相差千万分之一度也能区分', () => {
  for (const [n1,n2] of [[1.5,1],[1.333,1],[2,1],[2.42,1.5],[3,2.999]]) {
    const c = Math.atan2(n2,Math.sqrt((n1-n2)*(n1+n2)))/rad
    for (const fromRight of [false,true]) {
      const o = edit(make({n1,n2,fromRight}),'critical')
      assert.equal(geometry(edit(o,'below')).state,'transmit')
      assert.equal(geometry(edit(o,'above')).state,'total')
      near(o.physics.incidence,c)
      const { origin,target,critical,refraction,state } = geometry(o)
      near(critical,c)
      assert.equal(state,'critical')
      near(refraction,90)
      near(target.y,origin.y)
      assert.equal(target.x<origin.x,fromRight)
      assert.deepEqual(reopen(o).physics,o.physics)
      assert.equal(geometry(reopen(o)).state,'critical')
      const below = geometry(edit(o,'incidence',c-1e-7))
      assert.equal(below.state,'transmit')
      assert.ok(below.refraction<90 && below.target.y>origin.y)
      const above = geometry(edit(o,'incidence',c+1e-7))
      assert.equal(above.state,'total')
      assert.equal(above.refraction,null)
      assert.equal(above.target,null)
    }
  }
})

test('交换介质保持入射角，折射与全反射随折射率更新，不保留上一次的临界状态', () => {
  const o = make({incidence:50,fromRight:true,n1:1,n2:1.5})
  const preset = edit(edit(o,'n1玻璃'),'n2空气')
  const swapped = edit(o,'swap')
  assert.deepEqual(preset.physics,swapped.physics)
  near(swapped.physics.n1,1.5)
  near(swapped.physics.n2,1)
  near(swapped.physics.incidence,50)
  assert.deepEqual(geometry(swapped).source,geometry(o).source)
  assert.equal(geometry(swapped).state,'total')
  assert.equal(geometry(edit(swapped,'swap')).state,'transmit')
  const c = edit(swapped,'critical')
  assert.equal(geometry(edit(c,'n1',1.6)).state,'total')
  assert.equal(geometry(edit(c,'n2',1.2)).state,'transmit')
  assert.equal(geometry(edit(c,'n2',1.5)).critical,null)
})

test('临界角吸附优先于邻近常用角，取消吸附可自由拖动，入射点只能沿界面移动', () => {
  const o = make({n1:1.414,n2:1,showCritical:true})
  const { origin,critical,source } = geometry(o)
  const handles = model.controls(o)
  near(length(handles.find(h=>h.id==='incidence'),source),0)
  near(length(handles.find(h=>h.id==='position'),origin),0)
  for (const sign of [-1,1]) {
    const q = { x:origin.x+sign*90,y:origin.y-90 }
    const result = model.drag(o,'incidence',q,true)
    assert.ok(result.snapped)
    near(result.physics.incidence,critical)
    assert.equal(result.physics.fromRight,sign>0)
    assert.equal(geometry({...o,physics:result.physics}).state,'critical')
    near(model.drag(o,'incidence',q,false).physics.incidence,45)
  }
  for (const x of [-30,81,400]) {
    const p = model.drag(o,'position',{x,y:12},false).physics
    near(p.position,Math.min(100,Math.max(0,x*100/o.w)))
    near(p.incidence,o.physics.incidence)
    near(geometry({...o,physics:p}).origin.y,origin.y)
  }
})

test('输入清洗、保存重开和整体等比缩放不改变折射率及光路状态', () => {
  const o = make({n1:1.333,n2:1.52,incidence:51.25,position:31,showAngles:true,showResult:true})
  const a = geometry(o), b = geometry({...o,w:720,h:720,angle:145})
  for (const key of ['origin','source','target','reflected']) {
    near(b[key].x,2*a[key].x)
    near(b[key].y,2*a[key].y)
  }
  near(a.refraction,b.refraction)
  near(o.physics.n1,1.333)
  const dirty = make({n1:NaN,n2:Infinity,incidence:-Infinity,position:1e8,fromRight:'false',bogus:true})
  assert.equal(dirty.physics.fromRight,false)
  assert.ok(!('bogus' in dirty.physics))
  const p = make({n1:.5,n2:5,incidence:100,position:-2}).physics
  near(p.n1,1)
  near(p.n2,3)
  near(p.incidence,89.99)
  near(p.position,0)
  for (const item of [o,dirty]) {
    assert.deepEqual(reopen(item).physics,item.physics)
    for (const f of model.fields(item)) if (f.type==='range') {
      const v = f.value ?? item.physics[f.key]
      assert.ok(Number.isFinite(v) && v >= f.min && v <= f.max,f.key)
    }
  }
})
