import test from 'node:test'
import assert from 'node:assert/strict'
import { axesPreset, curvePresets } from '../curves.js'
import { addGraphCurve, changePlot, defaultPlot, moveOrigin, readPlot } from '../plot.js'
import { labPlot } from '../labData.js'
import { readLab } from '../labValidate.js'
import { cachedFit } from '../labFit.js'

const data = {xName:'t',xUnit:'s',yName:'v',yUnit:'m/s',points:[[0,1],[1,3],[2,5]],
  color:'#58b6ff',fitColor:'#ffd05b',kind:'line',connect:false,equation:false}

test('实验表格独立保存，拖动原点与修改坐标范围不重算或改写物理量', () => {
  const plot = labPlot(data,null,true)
  assert.equal(plot.xLabel,'t/s')
  assert.equal(plot.yLabel,'v/(m/s)')
  assert.notEqual(plot.lab.points[0],data.points[0])
  const owner = {type:'fnAxes', w:520,h:300,plot}
  const moved = moveOrigin(owner,{x:100,y:-24},0,{}).plot
  assert.equal(cachedFit(moved.lab),cachedFit(plot.lab))
  const changed = changePlot(axesPreset,moved,{xMax:10})
  assert.equal(changed.lab,plot.lab)
  assert.deepEqual(readPlot(axesPreset,changed),changed)
})

test('复用已有坐标系时保留函数和手动范围，移除实验仅清除数据', () => {
  const owner = {plot:addGraphCurve(defaultPlot(axesPreset),curvePresets[0],'#ff4312',3)}
  const plot = labPlot(data,owner,false)
  assert.deepEqual(plot.curves,owner.plot.curves)
  assert.equal(plot.xMax,owner.plot.xMax)
  const changed = labPlot(data,{plot},true)
  assert.equal(changed.curves[0].plot.end,changed.xMax)
  const clean = labPlot(null,{plot:changed})
  assert.ok(!('lab' in clean))
  assert.deepEqual(clean.curves,changed.curves)
  assert.ok(changed.lab)
})

test('手动拟合确认拖动后才落盘，切换拟合方式后仍能回到手绘线', () => {
  const plot = labPlot({...data,kind:'manual'},null,true)
  assert.equal(plot.lab.kind,'none')
  const manual = [[0,0],[2,5]]
  const drawn = labPlot({...data,kind:'manual',manual},{plot},false)
  assert.deepEqual(cachedFit(drawn.lab).coeffs,[2.5,0])
  const line = labPlot({...drawn.lab,kind:'line'},{plot:drawn},false)
  assert.deepEqual(line.lab.manual,manual)
  assert.deepEqual(cachedFit(line.lab).coeffs,[2,1])
})

test('不从外部文件接受无效、超限、嵌套或带缓存公式的实验数据', () => {
  for (const invalid of [{points:[]},{points:Array(513).fill([2,4])},{points:[[1,1],[1,2]]},
    {points:[[2,3],[Infinity,2]]},{points:[['1',1]]},{points:[[1,2,3]]},{points:[[1e6,0]]},
    {kind:'manual'},{kind:'manual',manual:[[1,2],[1,3]]},{kind:'inverse'},{kind:'sine'},
    {kind:'bad'},{connect:'on'},{equation:1},{color:'red'},{fitColor:'#00ffc0ff'},
    {xName:' '},{yName:'123456789'},{xUnit:'\n'},{yUnit:'1234567890123'},{formula:'fake'}])
    assert.throws(()=>readLab({...data,...invalid}),JSON.stringify(invalid))
  const spec = curvePresets[0]
  assert.throws(()=>readPlot(spec,{...defaultPlot(spec),lab:data}),/独立直角坐标系/)
  assert.equal(readLab({...data,kind:'none',points:[[0,1]]}).points.length,1)
})
