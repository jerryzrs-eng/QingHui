import test from 'node:test'
import assert from 'node:assert/strict'
import { axesPreset, curveBounds, curvePresets, curvePath, verticalExtent } from '../curves.js'
import { changePlot, defaultPlot, addGraphCurve, graphCurve, graphRange, mapGraphPoint,
  setGraphTransform, editGraphCurve, readPlot } from '../plot.js'
import { extendVertical, fitAfterEdit } from '../quickRange.js'
import { waveCount, waveField, waveFrequency } from '../waveCount.js'
import { snapshotReference, referenceCurve } from '../graphReference.js'
import { initMath, setMathValue } from '../lineMath.js'

globalThis.Path2D = class {
  moves = 0
  moveTo() { this.moves++ }
  lineTo(x,y) { assert.ok(Number.isFinite(x) && Number.isFinite(y)) }
}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
const spec = type=>curvePresets.find(s=>s.type===type)
const item = type=>({type,x:140,y:200,w:558,h:179,angle:0,stroke:'#80c3ff',sw:3,dash:'solid',
  plot:defaultPlot(type==='fnAxes'?axesPreset:spec(type))})
const change = (o,patch)=>fitAfterEdit(o,changePlot(spec(o.type),o.plot,patch),patch)
function sameMapping(a,b,index=-1) {
  for (const [x,y] of [[0,0],[1,-2],[-1,1]]) {
    const p=mapGraphPoint(a,index,x,y), q=mapGraphPoint(b,index,x,y)
    near(p.x,q.x)
    near(p.y,q.y)
  }
}

test('gallery sine and cosine keep continuous peaks at the original rotated scale',()=>{
  for (const type of ['fnSin','fnCos']) for (const angle of [0,33,90,215]) {
    const o={...item(type),angle}
    const wave=change(o,{w:1.8,a:4,k:1})
    sameMapping(o,wave)
    const bounds=curveBounds(wave)
    near(bounds.h,358)
    near(bounds.w,558)
    assert.equal(curvePath(wave).moves,1)
    assert.deepEqual(wave.quickRange,graphRange(o.plot))
    const restored=change(wave,{a:1,k:0})
    assert.equal(restored.quickRange,undefined)
    for (const key of ['x','y','w','h']) near(restored[key],o[key])
  }
})

test('counts use the trimmed interval, preserve frequency sign, and respect sampling limits',()=>{
  for (const type of ['fnSin','fnCos','fnTan']) {
    const p={...item(type).plot,w:-.5,start:-1,end:2}
    const w=waveFrequency(type,p,2.25)
    assert.ok(w<0)
    near(waveCount(type,{...p,w}),2.25)
    assert.ok(waveField(type,p).max>=2.25)
    for (const n of [0,-2,NaN,1e4]) assert.throws(()=>waveFrequency(type,p,n))
    assert.equal(waveField(type,{...p,start:p.end}),undefined)
    assert.equal(waveField('fnPower',p),undefined)
  }
  const quick=initMath(item('fnSin'))
  const changed=setMathValue(quick,'cycles',3.75)
  near(waveCount(quick.type,changed.plot),3.75)
  assert.equal(changed.plot.p,quick.plot.p)
})

test('a prior comparison and erased patches keep their original math coordinates',()=>{
  const o=item('fnSin')
  o.cuts=[{w:558,h:179,r:6,points:[[10,50]]}]
  const high=change(o,{a:5})
  const compared=change(high,{reference:snapshotReference(high)})
  const low=change(compared,{a:1})
  assert.deepEqual(low.cuts[0].range,graphRange(o.plot))
  assert.equal(o.cuts[0].range,undefined)
  assert.equal(curvePath(referenceCurve(low,low.plot.reference).curve).moves,1)
  near(curveBounds(referenceCurve(low,low.plot.reference).curve).h,447.5)
  near(change(low,{reference:undefined}).h,o.h)
})

test('ordinary finite branches and a translated vertex fit without changing x or the manual trim',()=>{
  for (const [type,patch,lo,hi] of [
    ['fnLinear',{a:-2,b:1},-7,9],['fnQuadratic',{a:-2,h:1,k:8},-24,8],
    ['fnAbs',{a:2,k:-6},-6,2],['fnRoot',{a:4,h:-1},0,12],
    ['fnExp',{b:3},1/81,81],['fnPower',{a:3,n:4},0,48],
    ['fnPower',{a:5,n:.5},0,5*Math.sqrt(2)],['fnHyperbola',{a:1,b:2},-2*Math.sqrt(24),2*Math.sqrt(24)],
    ['fnLog',{start:1,end:6,a:10},0,10*Math.log2(6)],
    ['fnReciprocal',{start:1,end:3,a:9},3,9],
  ]) {
    const o=item(type), next=change(o,patch), p=next.plot
    const range=verticalExtent(type,p)
    near(range.min,lo)
    near(range.max,hi)
    assert.ok(p.yMin<=lo && p.yMax>=hi,type)
    near(p.start,patch.start??o.plot.start)
    near(p.end,patch.end??o.plot.end)
    assert.deepEqual(readPlot(spec(type),p),p)
    sameMapping(o,next)
  }
})

test('extreme but legal powers remain editable even when the whole branch cannot fit',()=>{
  const o=item('fnPower'), patch={n:20}
  let notice
  const wave=fitAfterEdit(o,changePlot(spec(o.type),o.plot,patch),patch,s=>{notice=s})
  assert.ok(notice)
  assert.equal(wave.plot.n,20)
  assert.deepEqual(graphRange(wave.plot),graphRange(o.plot))
  assert.ok(curveBounds(wave))
})

test('singularities remain separated and have finite display ranges',()=>{
  for (const type of ['fnTan','fnReciprocal','fnLog','fnPower']) {
    const o=item(type)
    const wave=change(o,{a:8,...(type==='fnPower'?{n:-1}:{})})
    assert.ok(Number.isFinite(wave.h))
    const path=curvePath(wave)
    if (type!=='fnLog') assert.ok(path.moves>=2,type)
  }
})

test('manual limits are honored, disabled cuts remain parked, and a one-shot fit is available',()=>{
  const o=item('fnSin')
  const locked=change(o,{yMax:1.5})
  const cropped=change(locked,{a:4})
  assert.equal(cropped.plot.yMax,1.5)
  assert.equal(cropped.h,o.h)
  const full=extendVertical(cropped)
  assert.equal(full.fixedY,undefined)
  near(curveBounds(full).w,558)
  sameMapping(cropped,full)
  o.plot.cutStart=-12
  const next=change(o,{a:4})
  assert.equal(next.plot.cutStart,-12)
  assert.equal(curvePath(next).moves,1)
})

test('explicitly extending shared axes preserves all projections and anchored masks',()=>{
  const o={...item('fnAxes'),angle:41}
  for (const type of ['fnSin','fnLinear']) o.plot=addGraphCurve(o.plot,spec(type),'#fff',3)
  o.plot=editGraphCurve(o.plot,0,{a:7})
  o.plot=setGraphTransform(o,0,{x:-2,y:1,sx:.8,sy:1.5})
  o.plot.curves[1].cuts=[{w:558,h:179,r:3,points:[[20,50]]}]
  const fit=extendVertical(o,0)
  assert.ok(fit.plot.yMin<-7 && fit.plot.yMax>7)
  for (const i of [-1,0,1]) sameMapping(o,fit,i)
  assert.equal(curvePath(graphCurve(fit,0)).moves,1)
  assert.deepEqual(fit.plot.curves[1].cuts[0].range,graphRange(o.plot))
  assert.deepEqual(readPlot(axesPreset,fit.plot),fit.plot)
})
