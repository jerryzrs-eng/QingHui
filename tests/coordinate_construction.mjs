import test from 'node:test'
import assert from 'node:assert/strict'
import { examples, parseFormula, textScript } from '../formula.js'
import {
  newMath, readMath, mathType, constructions, construction, mathHandles, dragMathHandle,
  circles, crossings, tangencies,
} from '../mathFigure.js'

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7,a+' != '+b)
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
const figure = (kind,props={}) => ({
  x:10,y:30,w:550,h:320,angle:0,math:{...newMath(kind),...props}
})
const get = (o,id) => mathHandles(o).find(p=>p.id===id)
const move = (o,id,dx,dy) => {
  const a = get(o,id)
  return dragMathHandle(o,id,{x:a.x+dx,y:a.y+dy})
}
test('teaching objects have bounded, editable round trips and reject malformed inputs',()=>{
  for (const kind of Object.keys(constructions)) {
    const m = newMath(kind)
    assert.deepEqual(readMath(mathType(kind),m),m)
  }
  for (const [kind,key,value] of [
    ['triangle','A',{x:2,y:0}],['circle','r',0],['axis','step',0],
    ['axis','max',400],['grid','columns',1e7],['formula','source','x^{3'],
  ]) assert.throws(()=>readMath(mathType(kind),{...newMath(kind),[key]:value}))
  assert.throws(()=>readMath('mathFormula',newMath('segment')))
})
test('equal sides and angles remain true under rotation, scaling and vertex motion',()=>{
  for (const constraint of ['isosceles','regular']) {
    let o = {...figure('triangle',{constraint}),angle:37}
    for (const id of ['A','B','C']) {
      o = move({...o,w:o.w*1.13},id,25,16)
      const a=get(o,'A'), b=get(o,'B'), c=get(o,'C')
      near(distance(a,b),distance(a,c))
      if (constraint==='regular') near(distance(a,b),distance(b,c))
      const {arcs,lines} = construction(o)
      assert.equal(arcs.length,constraint==='regular'?3:2)
      assert.equal(lines.filter(l=>l.style==='mark').length,arcs.length)
    }
  }
})
test('angle bisector divides the base in the side ratio and degenerate triangles lose marks',()=>{
  const o = figure('triangle',{constraint:'free',A:{x:.33,y:.11},angle:true})
  const {lines} = construction(o)
  const [base,left,right,bisector] = lines
  near(distance(base.a,bisector.b)/distance(bisector.b,base.b),
    distance(left.a,left.b)/distance(right.a,right.b))
  o.math.C = o.math.B
  assert.equal(construction(o).arcs.length,0)
})
test('a dragged point projects onto the rotated segment and follows its endpoints',()=>{
  let o = {...figure('segment'),angle:81}
  o = move(o,'t',-75,44)
  const {t} = o.math
  o = move(o,'B',60,20)
  const a=get(o,'B'), b=get(o,'C'), p=get(o,'t')
  near(distance(a,p),distance(a,b)*t)
  near(distance(a,p)+distance(p,b),distance(a,b))
  const [base,bisector] = construction(o).lines
  near((base.b.x-base.a.x)*(bisector.b.x-bisector.a.x)+(base.b.y-base.a.y)*(bisector.b.y-bisector.a.y),0)
})
test('radial motion, circle tangents and external-point tangency preserve perpendicularity',()=>{
  let o = move(figure('circle',{external:true}),'theta',120,120)
  o = move(o,'O',-20,24)
  const c=get(o,'O'), r=distance(c,get(o,'r')), t=get(o,'T')
  near(distance(c,get(o,'theta')),r)
  const pair=tangencies(c,r,t)
  assert.equal(pair.length,2)
  for (const p of pair) {
    near(distance(c,p),r)
    near((p.x-c.x)*(p.x-t.x)+(p.y-c.y)*(p.y-t.y),0)
  }
  assert.equal(tangencies(c,r,c).length,0)
  assert.equal(tangencies(c,r,pair[0]).length,1)
})
test('circle and line intersections distinguish secants, tangency and disjoint or coincident circles',()=>{
  const c={x:0,y:0}
  for (const [x,n] of [[0,0],[2,2],[4,1],[5,0]]) assert.equal(circles(c,2,{x,y:0},2).length,n)
  assert.equal(circles(c,3,{x:1,y:0},2).length,1)
  assert.equal(circles(c,4,{x:1,y:0},2).length,0)
  for (const [y,n] of [[0,2],[2,1],[3,0]]) assert.equal(crossings(c,2,{x:1,y},{x:2,y}).length,n)
  assert.deepEqual(crossings(c,2,c,c),[])
})
test('plain text scripts can switch direction and toggle back to normal digits',()=>{
  assert.equal(textScript('12',true),'¹²')
  assert.equal(textScript('¹²',false),'₁₂')
  assert.equal(textScript('₁₂',false),'12')
  assert.equal(textScript('1x',false),null)
})
test('nearby points snap to exact internal, external and line tangencies',()=>{
  const o=figure('circles',{O:{x:.3,y:.5},Q:{x:.65,y:.5},r:.27,r2:.14})
  const center=get(o,'O')
  for (const gap of [.27+.14,.27-.14]) {
    const target={x:center.x+gap*o.h+2,y:center.y}
    const moved=dragMathHandle(o,'Q',target,6)
    near(distance(get(moved,'Q'),center),gap*o.h)
    assert.equal(construction(moved).dots.length,3)
    near(distance(get(dragMathHandle(o,'Q',target),'Q'),target),0)
  }
  const line=figure('secant',{r:.25,B:{x:.1,y:.25}})
  const a=get(line,'B')
  const moved=dragMathHandle(line,'C',{x:a.x+410,y:a.y-2},6)
  near(get(moved,'C').y,a.y)
  assert.equal(construction(moved).dots.length,4)
})

test('a dragged number is clamped to the axis range',()=>{
  const o=figure('axis')
  near(move(o,'number',-1e4,10).math.number,-5)
  near(move(o,'number',1e4,10).math.number,5)
})
test('offline formula grammar supports nested boxes, paired scripts and safe text',()=>{
  for (const [,s] of examples) parseFormula(s)
  const [x] = parseFormula('x_{0}^{2}')
  assert.ok(x.sub && x.sup)
  assert.equal(parseFormula('<img>')[0].text,'<img>')
  assert.deepEqual(parseFormula('x_0^2'),parseFormula('x_{0}^{2}'))
  for (const s of ['', 'a^', 'x_{}', 'frac{a}', 'sqrt{', 'x^{1}^{2}', 'x'.repeat(513),
    '{'.repeat(11)+'x'+'}'.repeat(11)]) assert.throws(()=>parseFormula(s))
})
