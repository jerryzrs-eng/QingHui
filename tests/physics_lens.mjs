import assert from 'node:assert/strict'
import test from 'node:test'
import { lensModel as model, lensGeometry as geometry } from '../physicsLens.js'

function make(raw) {
  const o = { type:'phyLens',w:680,h:300,angle:0,stroke:'#ecf4ff',sw:3 }
  return { ...o,physics:model.normalize(o,raw) }
}
const edit = (o,key,value) => ({ ...o,physics:model.edit(o,key,value) })
const reopen = o => make(JSON.parse(JSON.stringify(o.physics)))
const near = (a,b) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),a+' ≠ '+b)

test('透镜成像默认只给出物体、透镜、焦点和二倍焦距位置', () => {
  const o = make(), p = o.physics
  assert.equal(p.mode,'convex')
  assert.equal(p.focal,10)
  assert.equal(p.distance,30)
  assert.equal(p.height,5)
  assert.equal(p.showFoci,true)
  assert.equal(p.showDouble,true)
  for (const key of ['showImage','showParallel','showCenter','showExtensions','showValues','showNature','showLabels'])
    assert.equal(p[key],false,key)
  const a = geometry(o)
  assert.equal(a.state,'real')
  near(a.v,15)
  near(a.m,-.5)
})

test('成像点同时位于过光心的直线和过像方焦点的直线上，符合薄透镜公式与横向放大率', () => {
  for (const mode of ['convex','concave']) for (const focal of [4,7.51,10,15]) {
    const f = mode === 'convex' ? focal : -focal
    for (const distance of [1,focal-.01,focal,focal+.01,2*focal-.01,2*focal,2*focal+.01,45]) {
      for (const height of [1,4.53,9]) {
        const o = make({ mode,focal,distance,height })
        const a = geometry(o), { center,scale,base,tip,imageBase,imageTip,u,v,m,state } = a
        near(a.f,f)
        near(u,distance)
        near(scale,o.w/68)
        near(base.x,center.x-distance*scale)
        near(base.y,center.y)
        near(tip.x,base.x)
        near(tip.y,base.y-height*scale)
        // Project the two construction lines independently in canvas coordinates.
        // Their slopes coincide only when the object lies in the front focal plane.
        const throughCenter = (center.y-tip.y)/(center.x-tip.x)
        const throughFocus = (center.y-tip.y)/(f*scale)
        if (distance === f) {
          near(throughCenter,throughFocus)
          assert.equal(state,'infinite')
          for (const key of ['v','m','imageBase','imageTip']) assert.equal(a[key],null,key)
          continue
        }
        assert.equal(state,mode==='convex' && distance>focal ? 'real' : 'virtual')
        near(1/distance+1/v,1/f)
        near(m,-v/distance)
        near(imageBase.x,center.x+v*scale)
        near(imageBase.y,center.y)
        near(imageTip.x,imageBase.x)
        near(imageTip.y,center.y-m*height*scale)
        near(imageTip.y,center.y+throughCenter*(imageTip.x-center.x))
        near(imageTip.y,tip.y+throughFocus*(imageTip.x-center.x))
        if (mode === 'concave') {
          assert.ok(v<0 && v>f && v>-distance)
          assert.ok(m>0 && m<1)
        }
      }
    }
  }
})

test('凸透镜跨越焦点时像距变号，焦点处没有有限像，二倍焦距处倒立等大', () => {
  const o = make({focal:10,showImage:true,showNature:true,showValues:true})
  const at = distance => geometry(reopen(edit(o,'distance',distance)))
  const inside = at(9.99), outside = at(10.01)
  assert.equal(inside.state,'virtual')
  near(inside.v,-9990)
  near(inside.m,1000)
  assert.equal(at(10).state,'infinite')
  assert.equal(outside.state,'real')
  near(outside.v,10010)
  near(outside.m,-1000)
  assert.ok(at(19.99).m < -1 && at(19.99).v > 20)
  near(at(20).m,-1)
  near(at(20).v,20)
  assert.ok(at(20.01).m > -1 && at(20.01).v < 20)
})

test('快捷物距跟随焦距，换型保留物距与物高，凹透镜在一倍焦距处仍成正立缩小虚像', () => {
  for (const focal of [4,7.52,10,15]) {
    const o = make({focal,height:3.21})
    for (const [key,factor,expected] of [
      ['half',.5,2],['one',1,null],['middle',1.5,-2],['two',2,-1],['three',3,-.5],
    ]) {
      const convex = edit(o,key,true), concave = edit(convex,'mode','concave')
      near(convex.physics.distance,factor*focal)
      if (expected === null) assert.equal(geometry(convex).state,'infinite')
      else near(geometry(convex).m,expected)
      assert.deepEqual(concave.physics,{...convex.physics,mode:'concave'})
      assert.equal(geometry(concave).state,'virtual')
      near(geometry(concave).m,1/(factor+1))
      assert.deepEqual(edit(concave,'mode','convex').physics,convex.physics)
    }
  }
})

test('沿主光轴拖物体可吸附到一倍与二倍焦距，关闭吸附可自由跨越焦点', () => {
  const o = make({focal:11.23})
  const { center,scale } = geometry(o)
  const drag = (u,snap) => model.drag(o,'distance',{x:center.x-u*scale,y:center.y+93},snap)
  for (const distance of [11.23,22.46]) for (const delta of [-.05,.05]) {
    const result = drag(distance+delta,true)
    assert.ok(result.snapped)
    assert.deepEqual(result.physics,{...o.physics,distance})
    near(drag(distance+delta,false).physics.distance,distance+delta)
  }
  near(drag(-2,false).physics.distance,1)
  near(drag(65,false).physics.distance,45)
})

test('旋转和等比缩放不改变物像关系，工程重开保留各项显示设置', () => {
  for (const mode of ['convex','concave']) {
    const o = make({mode,focal:8.75,distance:14.62,height:4.1,showImage:true,showParallel:true,
      showCenter:true,showExtensions:true,showValues:true,showNature:true,showLabels:true})
    assert.deepEqual(reopen(o).physics,o.physics)
    const a = geometry(o), b = geometry({...o,w:1360,h:600,angle:117})
    for (const key of ['center','base','tip','imageBase','imageTip']) {
      near(b[key].x,2*a[key].x)
      near(b[key].y,2*a[key].y)
    }
    for (const key of ['u','v','f','m']) near(b[key],a[key])
  }
})

test('非法字段回退到默认值，物距可精确定位到焦距的一半，尺寸限幅至教学范围', () => {
  const dirty = make({mode:'unknown',focal:Infinity,distance:'3',height:NaN,
    showParallel:'true',showImage:1,showFoci:null,bogus:1})
  assert.deepEqual(dirty.physics,make().physics)
  near(edit(make({focal:7.51}),'half').physics.distance,3.755)
  for (const [value,focal,distance,height] of [[-1,4,1,1],[999,15,45,9],[5.678,5.68,5.678,5.68]]) {
    const o = make({focal:value,distance:value,height:value})
    assert.equal(o.physics.focal,focal)
    assert.equal(o.physics.distance,distance)
    assert.equal(o.physics.height,height)
    assert.deepEqual(reopen(o).physics,o.physics)
    for (const field of model.fields(o)) if (field.type==='range') {
      const n = field.value ?? o.physics[field.key]
      assert.ok(Number.isFinite(n) && n>=field.min && n<=field.max,field.key)
    }
  }
})

function render(o) {
  const ink = {}, api = {}
  for (const kind of ['line','circle','quadratic','polygon','arrow','text','readings']) {
    ink[kind] = []
    api[kind] = (...args) => ink[kind].push(args)
  }
  model.draw(o,api)
  const numbers = JSON.stringify(ink,(_,v) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v) && Math.abs(v)<1200,String(v))
    return v
  })
  assert.doesNotMatch(numbers,/NaN|Infinity/)
  return {...ink,summary:ink.readings.flat().join(' ')}
}

test('隐藏答案时只保留物体，显示像、作图光线、辅助虚线和结论可分开操作', () => {
  const o = make({distance:5,showLabels:true})
  const initial = render(o)
  assert.equal(initial.arrow.length,1)
  assert.equal(initial.polygon.length,0)
  assert.equal(initial.summary,'')
  assert.ok(!initial.text.some(([, ,s]) => s.includes('′')))
  const rays = edit(edit(o,'showParallel',true),'showCenter',true)
  const drawn = render(rays)
  assert.equal(drawn.arrow.length,1)
  assert.equal(drawn.polygon.length,4)
  assert.ok(drawn.line.every(l => l[4].dash === 'solid'))
  const extended = render(edit(rays,'showExtensions',true))
  assert.equal(extended.line.filter(l => l[4].dash==='dash').length,2)
  assert.equal(extended.polygon.length,4)
  const result = render(edit(o,'showImage',true))
  assert.equal(result.polygon.length,0)
  assert.equal(result.arrow.filter(a => a[4].dash==='dash').length,1)
  assert.equal(result.summary,'')
  assert.match(render(edit(o,'showNature',true)).summary,/正立、放大的虚像/)
})

test('各区间给出正确像的性质，焦点处无像，近焦点处绘图有界且像距保留正负', () => {
  const p = {showImage:true,showValues:true,showNature:true,showParallel:true,showCenter:true,
    showFocus:true,showExtensions:true,showLabels:true}
  for (const [distance,pattern] of [[30,/倒立、缩小的实像/],[20,/倒立、等大的实像/],
    [15,/倒立、放大的实像/],[5,/正立、放大的虚像/]]) {
    const ink = render(make({...p,distance}))
    assert.match(ink.summary,pattern)
    assert.equal(ink.arrow.length,2)
    assert.equal(ink.polygon.length,6)
    assert.match(render(make({...p,distance,mode:'concave'})).summary,/正立、缩小的虚像/)
  }
  const focal = render(make({...p,distance:10}))
  assert.equal(focal.arrow.length,1)
  assert.equal(focal.polygon.length,4)
  assert.match(focal.summary,/出射光线平行/)
  assert.doesNotMatch(focal.summary,/像距|放大率|虚像|实像/)
  for (const distance of [9.999,10.001]) {
    const far = render(make({...p,distance}))
    assert.equal(far.arrow.length,1)
    assert.equal(far.polygon.length,4)
    assert.match(far.summary,/像超出图幅/)
    assert.match(far.summary,distance < 10 ? /-99990 cm/ : /100010 cm/)
  }
})

test('拖透镜保留物体位置，移动、焦距、物高分别吸附和限位', () => {
  const o = make({distance:15})
  const {base,at} = geometry(o)
  for (const x of [-20,-5.1,5.1,38]) {
    const move = model.drag(o,'lens',at(x,4),true)
    const after = geometry({...o,physics:move.physics})
    near(after.base.x+move.shiftX,base.x)
    near(after.base.y,base.y)
    if (Math.abs(x)<6) {
      assert.ok(move.snapped)
      near(after.u,x < 0 ? 10 : 20)
    } else assert.match(move.hint,/已到限位/)
  }
  near(model.drag(o,'focal',at(7.48),true).physics.focal,7.5)
  near(model.drag(o,'height',at(-5,7.09),true).physics.height,7)
  near(model.drag(o,'height',at(-5,7.09),false).physics.height,7.09)
})
