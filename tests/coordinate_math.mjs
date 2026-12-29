import test from 'node:test'
import assert from 'node:assert/strict'
import { curvePresets, markerPoint } from '../curves.js'
import { functionAt, functionDomain, functionSampler, analyzeGraph } from '../graphMath.js'

const window = { xMin:-10, xMax:10, yMin:-50, yMax:50 }
const curve = (type, data = {}, transform) => {
  const spec = curvePresets.find(item => item.type === type)
  const defaults = Object.fromEntries(spec.coeffs.map(c => [c.key,c.default]))
  return { type, plot:{ ...window, start:-10, end:10, ...defaults, ...data }, transform }
}
const axes = (...curves) => ({ type:'fnAxes', plot:{ ...window, curves }, angle:41, w:412, h:153 })
const line = (a, b, data) => curve('fnLinear', {a,b,...data})
const graph = (...pieces) => axes({ type:'fnPiecewise', plot:{ pieces } })
const poly = (nodes, settings) => axes({ type:'fnPolyline', plot:{nodes,...settings} })
const all = {secant:true,tangent:true,area:true,zeros:true,extrema:true,symmetry:true}
const run = (o,a,b,settings) => analyzeGraph(o,o.type === 'fnAxes' ? 0 : -1,{ ...all,a,b,...settings })
const near = (x,y,tol = 1e-8) => assert.ok(Number.isFinite(x) && Math.abs(x-y) <= tol, x + ' != ' + y)
const check = (observed, expected) => {
  assert.equal(observed.length, expected.length, JSON.stringify(observed))
  observed.forEach(({x,y},i) => {
    near(x,expected[i][0])
    near(y,expected[i][1])
  })
}

test('Physical v–t polyline: displacement, distance, average acceleration and turning points', () => {
  const v = poly([[0,4],[2,0],[3,-2],[4,0],[6,2]])
  const p = run(v,0,6)
  assert.equal(p.dx,6)
  assert.equal(p.dy,-2)
  near(p.secant,-1/3)
  near(p.tangent,-2)
  near(p.area,4)
  near(p.distance,8)
  check(p.zeros,[[2,0],[4,0]])
  check(p.extrema,[[3,-2]])
  assert.equal(p.extrema[0].kind,'min')
  assert.equal(run(v,3,4).tangent,null)
  assert.equal(run(v,2,4).tangent,-2)
  const back = run(v,6,0)
  near(back.area,-4)
  near(back.distance,8)
  assert.deepEqual(back.regions,p.regions)
  for (const {sign,points} of p.regions) assert.ok(points.every(pt => pt.y * sign >= 0))
})

test('Signed areas are split at interior roots even without the zero-point overlay', () => {
  const f = poly([[3,-2],[-1,2]])
  const r = run(f,-1,3,{ zeros:false })
  assert.deepEqual(r.zeros,[])
  near(r.area,0)
  near(r.distance,4)
  assert.deepEqual(r.regions.map(s => s.sign),[1,-1])
  check(r.regions[0].points,[[-1,2],[1,0]])
  check(r.regions[1].points,[[1,0],[3,-2]])
  const o = curve('fnQuadratic',{k:-1})
  const q = run(o,-2,2)
  near(q.area,4/3)
  near(q.distance,4)
  near(q.secant,0)
})

test('Reversing or vertical polyline segments are not single-valued', () => {
  for (const o of [poly([[1,1],[1,4]]),poly([[0,0],[2,1],[-1,2]])]) {
    const r = run(o,0,1)
    assert.ok(r.warning)
    assert.equal(r.a.y,null)
    assert.equal(r.area,null)
    assert.deepEqual(r.regions,[])
  }
  const f = poly([[6,1],[0,-1]],{leftEnd:'open'})
  assert.equal(functionAt(f,0,0),-1)
  assert.equal(functionAt(f,0,6),null)
})

test('Transformed children keep parent coordinates under rotation and unequal axis scales', () => {
  const o = axes(curve('fnQuadratic',{start:-2,end:3,h:1,k:-1},{sx:2,sy:3,x:4,y:3}))
  assert.deepEqual(functionDomain(o,0),[0,10])
  const result = run(o,4,8)
  assert.equal(result.a.y,3)
  assert.equal(result.b.y,3)
  near(result.tangent,-3)
  near(result.secant,0)
  near(result.area,4)
  near(result.distance,4)
  check(result.extrema,[[6,0]])
  check(result.zeros,[[6,0]])
  assert.deepEqual(result.symmetry,[6])
  assert.equal(functionAt(o,0,-1),null)
  assert.deepEqual(run({...o,angle:150,w:90,h:720},4,8),result)
})

test('Piecewise jumps respect hollow endpoints, disallow a false tangent and still integrate by parts', () => {
  const f = graph(line(0,-1,{end:0,rightEnd:'open'}),line(0,2,{start:0,leftEnd:'solid'}))
  const p = run(f,-3,2)
  near(p.area,1)
  near(p.distance,7)
  assert.equal(p.secant,null)
  assert.equal(p.regions.length,2)
  assert.deepEqual(p.zeros,[])
  const joint = run(f,0,3)
  assert.equal(joint.a.y,2)
  assert.equal(joint.tangent,null)
  assert.equal(joint.secant,0)
  const hole = graph(line(1,0,{end:0,rightEnd:'open'}),line(1,0,{start:0,leftEnd:'open'}))
  assert.equal(functionAt(hole,0,0),null)
  assert.deepEqual(run(hole,-1,1).zeros,[])
  assert.equal(run(hole,-1,1).secant,null)
  const gap = graph(line(-1,1,{end:-1}),line(0,1,{start:2}))
  assert.equal(run(gap,-2,3).area,null)
  assert.deepEqual(run(gap,-2,3).regions,[])
})

test('Corners, vertical tangents and coincident cursors have no finite slope readout', () => {
  const f = curve('fnAbs',{a:-2,h:1,k:4})
  const p = run(f,1,1)
  assert.equal(p.tangent,null)
  assert.equal(p.secant,null)
  near(p.area,0)
  check(p.extrema,[[1,4]])
  check(p.zeros,[[-1,0],[3,0]])
  assert.equal(p.extrema[0].kind,'max')
  const g = graph(line(-1,0,{end:0,rightEnd:'open'}),line(1,0,{start:0}))
  const r = run(g,0,2)
  assert.equal(r.tangent,null)
  assert.equal(r.secant,1)
  assert.equal(run(curve('fnRoot'),0,1).tangent,null)
  const h = run(curve('fnHyperbola'),2,3)
  assert.equal(h.tangent,null)
  near(h.a.y,0)
})

test('No secant, shading, spurious zero or intersection across an asymptote', () => {
  for (const [f,x] of [[curve('fnReciprocal'),0],[curve('fnPower',{n:-3}),0],
      [curve('fnTan'),Math.PI/2],[curve('fnTan',{w:-2,p:.5}),(.5-Math.PI/2)/2]]) {
    const g = axes(f,line(0,0))
    const p = run(g,x-.2,x+.2,{intersections:true,other:1})
    assert.equal(functionAt(g,0,x),null)
    assert.equal(p.secant,null)
    assert.equal(p.area,null)
    assert.deepEqual(p.regions,[])
    assert.ok(!p.zeros.some(pt => Math.abs(pt.x-x) < .1))
    assert.ok(!p.intersections.some(pt => Math.abs(pt.x-x) < .1))
    assert.equal(run(g,x,x+.2).tangent,null)
  }
})

test('All formula presets agree with visible marker geometry', () => {
  for (const spec of curvePresets) {
    const o = curve(spec.type)
    o.w = 517
    o.h = 253
    for (const branch of spec.type === 'fnHyperbola' ? [1,-1] : [1]) {
      const sample = functionSampler(o,-1,branch)
      for (let j = 0; j <= 100; j++) {
        const x = -10 + j/5
        const p = markerPoint(o,{x,branch:branch === 1 ? undefined : -1})
        if (p) near(sample(x),50-p.y/o.h*100)
      }
    }
  }
})

test('Analytic integrals and derivatives agree with numerical limits on smooth intervals', () => {
  for (const spec of curvePresets) {
    const o = curve(spec.type)
    for (const branch of spec.type === 'fnHyperbola' ? [1,-1] : [1]) {
      const f = functionSampler(o,-1,branch)
      const l = 2.5, r = 3, h = 1e-5, n = 4096
      const p = run(o,l,r,{branch})
      near(p.tangent,(f(l+h)-f(l-h))/(2*h),1e-6)
      let area = 0
      for (let i = 0; i < n; i++) area += f(l+(i+.5)*(r-l)/n)*(r-l)/n
      near(p.area,area,1e-6)
    }
  }
})

test('Periodic zeros, extrema and vertical axes survive phase changes and negative frequency', () => {
  const o = curve('fnSin',{start:-Math.PI,end:Math.PI,w:-1,p:Math.PI/2})
  const p = run(o,-Math.PI,Math.PI)
  check(p.zeros,[[-Math.PI/2,0],[Math.PI/2,0]])
  check(p.extrema,[[0,1]])
  assert.deepEqual(p.symmetry,[-Math.PI,0,Math.PI])
  near(p.area,0)
  near(p.distance,4)
  const c = curve('fnCos',{start:0,end:2*Math.PI})
  near(run(c,0,Math.PI/2).area,1)
})

test('Hyperbola branches use the given sign and do not bridge the forbidden middle', () => {
  const f = curve('fnHyperbola',{a:3,b:2,h:1,k:1})
  const x = 6
  near(functionAt(f,-1,x,1),1+8/3)
  near(functionAt(f,-1,x,-1),1-8/3)
  assert.equal(functionAt(f,-1,2),null)
  const p = run(f,-3,6)
  assert.equal(p.area,null)
  assert.equal(p.secant,null)
  const g = axes(line(0,-1),f)
  const r = run(g,-1,4,{intersections:true,other:1})
  check(r.intersections,[[1-3*Math.SQRT2,-1],[1+3*Math.SQRT2,-1]])
})

test('Transformed intersection, off-grid tangency and distinct nearby roots', () => {
  const meet = (...curves) => run(axes(...curves),0,1,{intersections:true,other:1}).intersections
  const child = curve('fnLinear',{a:2,b:3},{x:-1,y:2,sx:2,sy:1})
  check(meet(child,line(-1,0)),[[-3,3]])
  const q = curve('fnQuadratic')
  check(meet(q,line(2*.37,-(.37**2))),[[.37,.37**2]])
  check(meet(q,line(2*.37,-(.37**2)+.0001)),[[.36,.36**2],[.38,.38**2]])
  assert.deepEqual(meet(q,line(2*.37,-(.37**2)-.0001)),[])
  assert.deepEqual(meet(q,q),[])
})

test('Piecewise intersections include a joint defined by opposite closed sides', () => {
  const f = graph(line(0,1,{end:0,rightEnd:'open'}),line(0,2,{start:0}))
  const g = graph(line(0,2,{end:0}),line(0,3,{start:0,leftEnd:'open'}))
  const o = axes(f.plot.curves[0],g.plot.curves[0])
  check(run(o,-2,2,{intersections:true,other:1}).intersections,[[0,2]])
})

test('A vertical reflection axis respects open endpoints and redundant nodes', () => {
  const nodes = [[0,1],[.5,2],[2,5],[4,1]]
  assert.deepEqual(run(poly(nodes),0,4).symmetry,[2])
  assert.deepEqual(run(poly(nodes,{rightEnd:'open'}),0,4).symmetry,[])
  assert.deepEqual(run(poly([[0,1],[1,5],[4,1]]),0,4).symmetry,[])
})

test('An open natural endpoint is excluded, but a visible cut at the window edge is readable', () => {
  const root = curve('fnRoot',{h:1,leftEnd:'open'})
  assert.equal(functionAt(root,-1,1),null)
  const clipped = line(2,0,{leftEnd:'open',cutStart:-20})
  assert.equal(functionAt(clipped,-1,-10),-20)
  const transformed = axes(curve('fnLinear',{a:0,b:1,start:.1,end:.5},{sx:1,sy:1,x:.2,y:0}))
  near(run(transformed,.3,.7).area,.4)
})

test('Piecewise domains keep a radical origin inside an open interval', () => {
  for (const type of ['fnRoot','fnPower']) {
    const f = graph(curve(type,{start:-1,end:2,n:.5,leftEnd:'open'}))
    assert.equal(functionAt(f,0,0),0)
    check(run(f,0,1).zeros,[[0,0]])
  }
})

test('Decimal endpoint zeros respect open and closed ends without inventing asymptotic zeros', () => {
  check(run(line(.1,-.3,{end:3,rightEnd:'open'}),0,3).zeros,[])
  check(run(line(.7,-2.1,{end:3,rightEnd:'solid'}),0,3).zeros,[[3,0]])
  check(run(curve('fnExp',{start:-60,xMin:-60}),-60,0).zeros,[])
})

test('Negative-frequency trigonometric functions never join across a pole at a shared edge', () => {
  const f = curve('fnTan',{w:-3,p:5})
  const pole = (5 - Math.PI/2) / 3
  assert.equal(functionAt(f,-1,pole),null)
  assert.equal(run(f,pole-.1,pole+.1).area,null)
  const sine = curve('fnSin',{w:-3,p:5})
  near(run(sine,pole,pole+.1).tangent,0)
})
