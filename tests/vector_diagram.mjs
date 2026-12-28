import test from 'node:test'
import assert from 'node:assert/strict'
import { drawVector, vectorGeometry, vectorBounds, vectorClipMargin, hitVector } from '../vectorDiagram.js'
import { symbolParts } from '../force.js'

const rad = Math.PI/180
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' ≠ '+b)
const same = (a,x,y) => { near(a.x,x); near(a.y,y) }
function source(x,y,dx,dy,flags={}) {
  return { x:0, y:0, w:Math.max(Math.abs(x),.01), h:Math.max(Math.abs(y),.01),
    flipX:x<0, flipY:(x<0)!==(y<0), type:'arrow', angle:0, sw:4, arrowSize:16,
    stroke:'#ffcf45', analysis:{ ref:'other', dx,dy,ox:0,oy:0,directed:false,
      angle:true,projection:false,resolve:false,sum:false,guides:true,labels:true,...flags } }
}
function record(o) {
  const lines=[],text=[],tips=[],arcs=[]
  let path
  drawVector({
    save(){}, restore(){}, translate(){},rotate(){},setLineDash(){},
    beginPath(){path=[]}, closePath(){}, stroke(){if (path.length) lines.push(path)},
    fill(){tips.push(path)}, arc(...args){arcs.push(args)},
    moveTo(x,y){path.push({x,y})}, lineTo(x,y){path.push({x,y})},
    fillText(value,x,y){text.push({value,x,y})},
  },o)
  return {lines,text,tips,arcs}
}

test('斜面分解保留重力方向，投影带符号，正交分量相加等于原量',()=>{
  for (const degree of [0,15,30,37,45,60,75,90,120,179,-30]) {
    const t=degree*rad
    const o=source(0,200,400*Math.cos(t),-400*Math.sin(t),{resolve:true})
    const {a,parallel:p,perpendicular:n}=vectorGeometry(o)
    same(a,0,200)
    same(p,-200*Math.sin(t)*Math.cos(t),200*Math.sin(t)**2)
    near(p.x*n.x+p.y*n.y,0)
    near(p.x+n.x,a.x)
    near(p.y+n.y,a.y)
    const reversed=vectorGeometry({...o,analysis:{...o.analysis,dx:-o.analysis.dx,dy:-o.analysis.dy}})
    same(reversed.parallel,p.x,p.y)
    same(reversed.perpendicular,n.x,n.y)
  }
})

test('旋转与翻转只作用于原矢量，参考轴在页面坐标中保持不变',()=>{
  for (const x of [-120,120]) for (const y of [-60,60]) {
    const o=source(x,y,120,0,{resolve:true})
    o.angle=90
    const {a,parallel,perpendicular}=vectorGeometry(o)
    same(a,-y,x)
    same(parallel,-y,0)
    same(perpendicular,0,x)
  }
})

test('同点与平移矢量按平行四边形合成，等大反向隐藏零合量',()=>{
  const o=source(360,0,0,-270,{sum:true,directed:true})
  same(vectorGeometry(o).resultant,360,-270)
  near(vectorGeometry(o).arc.degrees,90)
  const live=record(o)
  assert.equal(live.tips.length,1)
  assert.ok(live.text.some(t=>t.value==='90°'))
  const translated={...o,analysis:{...o.analysis,ox:49,oy:-170}}
  same(vectorGeometry(translated).resultant,360,-270)
  assert.equal(record(translated).tips.length,2)
  const zero=source(180,-30,-180,30,{sum:true,directed:true})
  assert.equal(vectorGeometry(zero).resultant,null)
  near(vectorGeometry(zero).arc.degrees,180)
  assert.equal(record(zero).tips.length,0)
})

test('两直线在交点显示锐角或直角，平行线不生成无穷远弧线',()=>{
  const o=source(300,0,0,290,{ox:160,oy:-180})
  o.type='line'
  const {arc}=vectorGeometry(o)
  same(arc.center,160,0)
  near(arc.degrees,90)
  assert.equal(record(o).lines.length,2)
  o.analysis.dx=-290
  o.analysis.ox=290
  near(vectorGeometry(o).arc.degrees,45)
  same(vectorGeometry(o).arc.center,110,0)
  o.analysis.dy=0
  near(vectorGeometry(o).arc.degrees,0)
  assert.equal(record(o).arcs.length,0)
  o.analysis.dy=1e-11
  const box=vectorBounds(o)
  assert.ok(box.w<500 && box.h<200)
})

test('投影虚线、显示开关和零分量状态不会改变投影方向',()=>{
  const o=source(-150,80,300,0,{projection:true,angle:false})
  const visible=record(o)
  same(visible.tips[0][0],-150,0)
  assert.equal(visible.lines.length,4)
  o.analysis.labels=o.analysis.guides=false
  const simplified=record(o)
  same(simplified.tips[0][0],-150,0)
  assert.equal(simplified.text.length,0)
  assert.equal(simplified.lines.length,1)
  o.analysis.resolve=true
  assert.equal(record(o).tips.length,2)
  for(const [x,y] of [[0,100],[100,0],[0,0]])
    assert.equal(record(source(x,y,200,0,{resolve:true})).tips.length,0)
})

test('力和通用符号识别下标，矢量顶标和箭头宽度不随长度改变',()=>{
  for(const [name,main,sub] of [['F_N','F','N'],['F_1','F','1'],['v_0','v','0'],['qE','qE',''],['AB_12','AB','12']])
    assert.deepEqual(symbolParts(name),[main,sub])
  const render = factor=>{
    const o=source(140*factor,70*factor,200,0,{resolve:true,angle:false})
    o.vector={name:'v_0',over:true}
    const result=record(o)
    for(const value of ['v','0','0∥','0⊥']) assert.ok(result.text.some(t=>t.value===value))
    const [tip,left,right]=result.tips[0]
    return [tip.x-left.x,Math.abs(left.y-right.y)]
  }
  const base=render(1), enlarged=render(5)
  base.forEach((n,i)=>near(n,enlarged[i]))
})

test('计算边界、命中与裁剪包含合量，参考对象与辅助虚线保留独立点击区域',()=>{
  const o=source(160,0,0,-120,{sum:true,directed:true})
  const hit=(x,y)=>hitVector(o,x,y+.005,5)
  assert.ok(hit(80,-60))
  assert.ok(!hit(0,-60))
  assert.ok(!hit(160,-60))
  assert.ok(vectorClipMargin(o)>=Math.hypot(80,120))
  const r=vectorBounds(o)
  assert.ok(r.y < -120 && r.x+r.w >=160)
  o.x+=300
  o.y+=120
  const moved=vectorBounds(o)
  near(moved.x-r.x,300)
  near(moved.y-r.y,120)
})
