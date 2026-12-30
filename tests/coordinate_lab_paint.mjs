import test from 'node:test'
import assert from 'node:assert/strict'
import { drawLab, hitLab, labRange } from '../labPaint.js'
import { drawAxes, axisLabels } from '../curveAxes.js'
import { axesPreset } from '../curves.js'
import { defaultPlot } from '../plot.js'

globalThis.Path2D = class {
  parts = []
  moveTo(x,y) { this.parts.push([[x,y]]) }
  lineTo(x,y) { this.parts.at(-1).push([x,y]) }
  closePath() {}
}

function owner(lab, range = {}) {
  return { type:'fnAxes', w:400, h:200, sw:2, stroke:'#fff',
    plot:{ ...defaultPlot(axesPreset), xMin:-2, xMax:2, yMin:-2, yMax:2, ...range, lab } }
}

function canvas() {
  const stack = []
  const noop = () => {}
  return {
    dots:[], strokes:[], labels:[], cards:[], clips:[], globalAlpha:1,
    save() { stack.push({ lineWidth:this.lineWidth, globalAlpha:this.globalAlpha, dash:this.dash }) },
    restore() { assert.ok(stack.length); Object.assign(this, stack.pop()) },
    get depth() { return stack.length },
    clip:noop, resetTransform:noop, fill:noop, fillRect:noop, moveTo:noop, beginPath:noop,
    rect(...r) { this.clips.push(r) }, roundRect(...r) { this.cards.push(r) },
    setLineDash(dash) { this.dash = dash },
    stroke(path) { if (path) this.strokes.push({path, color:this.strokeStyle, dash:this.dash}) },
    arc(x,y) { this.dots.push([x,y,this.fillStyle]) },
    fillText(text) { this.labels.push(text) },
    measureText(text) { return {width:text.length*7} },
    isPointInStroke(path,x,y) {
      return path.parts.some(points => points.some(([u,v], i) => {
        if (!i) return false
        const [a,b] = points[i-1], dx = u-a, dy = v-b
        const t = Math.max(0, Math.min(1, ((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy || 1)))
        return Math.hypot(x-a-t*dx,y-b-t*dy) <= this.lineWidth/2
      }))
    },
  }
}

test('Automatic axes keep samples visible, including single observations at the allowed limits', () => {
  for (const points of [[], [[0,0]], [[100000,-100000]], [[-100000,100000]],
    [[3,5],[3,6]], [[-.001,.0005],[.002,.0006]], [[-100000,-7],[100000,8]]]) {
    const {xMin,xMax,yMin,yMax} = labRange(points)
    assert.ok(Math.min(xMin,yMin) >= -100000 && Math.max(xMax,yMax) <= 100000)
    assert.ok(xMax-xMin >= .001 && yMax-yMin >= .001)
    for (const [x,y] of points) assert.ok(x >= xMin && x <= xMax && y >= yMin && y <= yMax)
  }
  const {xMin,yMin} = labRange([[1,99000],[6,99000.01]])
  assert.equal(xMin,0)
  assert.ok(yMin > 98999)
})

test('Scatter and connection paths project once, follow row order and clip to the axes', () => {
  const lab = { points:[[3,1],[1,1],[-1,-1],[1,-1]], kind:'none', connect:true, equation:true }
  const o = owner(lab), ctx = canvas()
  drawLab(ctx,o)
  assert.equal(ctx.depth,0)
  assert.deepEqual(ctx.clips,[[0,0,400,200]])
  assert.deepEqual(ctx.dots,[[300,50,'#58b6ff'],[100,150,'#58b6ff'],[300,150,'#58b6ff']])
  assert.deepEqual(ctx.strokes[0].path.parts,[[[400,50],[300,50],[100,150],[300,150]]])
  assert.deepEqual(ctx.labels,[])
  assert.equal(hitLab(ctx,o,200,100),true)
  assert.equal(hitLab(ctx,o,100,100,5),false)
  assert.equal(hitLab(ctx,o,500,50,5),false)
  const paper = canvas()
  o.plot = { ...o.plot, lab:{...lab,connect:false} }
  o.stroke = '#223344'
  drawLab(paper,o)
  assert.equal(paper.strokes.length,0)
  assert.equal(paper.dots[0][2],'#1469c6')
  assert.equal(hitLab(paper,o,200,100),false)
  assert.equal(hitLab(paper,o,306,50,4),true)
})

test('A fitted line and its labelled units can be selected without obscuring tick text', () => {
  const o = owner({ points:[[-1,-1],[1,1]], kind:'line', connect:true, equation:true,
    xName:'t', xUnit:'s', yName:'v', yUnit:'m/s', fitColor:'#f29505' },
    { axes:true, labels:true, xLabel:'t/s', yLabel:'v/(m/s)', numbers:true, ticks:true })
  const ctx = canvas()
  drawAxes(ctx,o)
  assert.ok(axisLabels(o).length)
  drawLab(ctx,o)
  assert.equal(ctx.strokes.at(-1).color,'#f29505')
  assert.ok(ctx.strokes.at(-2).dash.length)
  assert.equal(ctx.labels.at(-2),'v = t')
  assert.match(ctx.labels.at(-1),/t \(s\).*v \(m\/s\)/)
  const [x,y,w,h] = ctx.cards[0]
  assert.ok(!axisLabels(o).some(r => x < r.right && x+w > r.left && y < r.bottom && y+h > r.top))
  assert.ok(hitLab(ctx,o,x+w/2,y+h/2))
  assert.ok(hitLab(ctx,o,150,125))
  assert.equal(ctx.depth,0)
})

test('The same geometry serves manual and automatic fits; incomplete fits leave the points usable', () => {
  const ctx = canvas()
  const o = owner({ points:[[0,0]], kind:'manual', manual:[[-1,1],[1,1]] })
  drawLab(ctx,o)
  assert.deepEqual(ctx.strokes[0].path.parts,[[[0,50],[400,50]]])
  assert.ok(hitLab(ctx,o,340,50,4))
  assert.ok(!hitLab(ctx,o,340,70,4))
  drawLab(ctx,o)
  assert.equal(ctx.strokes[0].path,ctx.strokes[1].path)
  for (const lab of [{kind:'manual'}, {kind:'line'}, {kind:'inverse'}, {kind:'unknown'},
    {kind:'sine',points:[null,[0,0]]}, {kind:'line',points:Array(513).fill([0,0])}]) {
    const graph = owner({ points:[[0,0]], equation:true, ...lab })
    const scatter = canvas()
    drawLab(scatter,graph)
    assert.equal(scatter.strokes.length,0)
    assert.equal(scatter.labels.length,0)
    assert.ok(hitLab(scatter,graph,200,100))
    assert.equal(scatter.depth,0)
  }
})

test('An inverse fit never connects across zero; a quadratic passes through its extremum', () => {
  const ctx = canvas()
  const inv = owner({ points:[[-1,-1],[1,1]], kind:'inverse' })
  drawLab(ctx,inv)
  assert.equal(ctx.strokes[0].path.parts.length,2)
  assert.equal(hitLab(ctx,inv,200,100,6),false)
  assert.equal(hitLab(ctx,inv,250,0,2),true)
  drawLab(ctx,owner({ points:[[-1,0],[1,0]], kind:'inverse' }))
  assert.equal(ctx.strokes[1].path.parts.length,2)
  assert.ok(ctx.strokes[1].path.parts.flat(2).every(Number.isFinite))
  const quadratic = owner({points:[[-1,1],[0,0],[1,1]], kind:'quadratic'})
  drawLab(ctx,quadratic)
  assert.ok(hitLab(ctx,quadratic,250,87.5))
  assert.equal(ctx.depth,0)
})

test('A short sinusoid in a wide manual window has bounded, finite geometry', () => {
  const ctx = canvas()
  const points = Array.from({length:33}, (_,i) => [i/32,Math.sin(i*Math.PI/8)])
  const o = owner({points, kind:'sine'}, { xMin:-100000,xMax:100000 })
  drawLab(ctx,o)
  const samples = ctx.strokes[0].path.parts.flat()
  assert.ok(samples.length > 10 && samples.length < 5000)
  for (const [x,y] of samples) assert.ok(x >= 200 && x <= 200.003 && y > 0 && y < 200)
})
