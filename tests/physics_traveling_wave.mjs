import assert from 'node:assert/strict'
import test from 'node:test'
import { waveGeometry as geometry, waveModel as model } from '../physicsTravelingWave.js'
import { drawWave } from '../physicsWaveDraw.js'

const near = (a,b,epsilon=1e-8) => assert.ok(Math.abs(a-b)<epsilon,a+' ≠ '+b)
const make = raw => ({type:'phyTravelingWave',w:600,h:400,angle:0,physics:model.normalize(null,raw)})
const edit = (o,key,value=true) => ({...o,physics:model.edit(o,key,value)})
const drag = (o,id,value,snap=true) => {
  const x = o.w*(.1+.8*value/(id==='x' ? 8 : 4))
  return model.drag(o,id,{x,y:-10},snap)
}

test('同一质点在波形图和振动图上的位移一致，时刻按钮沿一个周期依次取样',()=>{
  const original = make(), g = geometry(original)
  assert.equal(g.y,4)
  assert.equal(g.velocity,0)
  assert.equal(g.speed,2)
  near(g.point.x,180)
  near(g.point.y,52)
  near(g.clock.x,120)
  near(g.clock.y,252)
  let o = edit(original,'reset')
  for (const [time,y,v] of [[0,0,4*Math.PI],[.5,4,0],[1,0,-4*Math.PI],[1.5,-4,0],[2,0,4*Math.PI]]) {
    const a = geometry(o)
    assert.equal(o.physics.time,time)
    assert.equal(a.y,y)
    assert.equal(a.velocity,v)
    assert.equal(a.space(2),a.history(time))
    near(a.clock.y-a.point.y,o.h/2)
    near(a.point.x,g.point.x)
    near(a.clock.x,o.w*(.1+.2*time))
    o = edit(o,'next')
  }
})

test('传播反向保持初始波形，反转初速度，质点位移历史随所在位置变化',()=>{
  const p = {phase:37,period:1.7,wavelength:3.6,x:1.5,time:0}
  const right = geometry(make(p)), left = geometry(make({...p,mode:'left'}))
  for (const x of [0,1,2,3.8,7.99,8]) near(right.initial(x),left.initial(x))
  near(right.y,left.y)
  assert.ok(Math.abs(right.velocity)>1)
  near(right.velocity,-left.velocity)
  for (const t of [0,.35,.75,2,4]) near(right.history(t),left.history(-t))
  const opposite = geometry(make({...p,x:p.x+p.wavelength/2}))
  for (const t of [0,.35,.75,2,4]) near(right.history(t),-opposite.history(t))
})

test('空间平移量等于波速乘时间，质点速度是时间导数，与画布旋转缩放无关',()=>{
  for (const mode of ['left','right']) for (const [wavelength,period] of [[1,.5],[4.07,1.23],[12,6]]) {
    for (const x of [0,.125,4.32,8]) for (const time of [0,.5789,2.12,4]) {
      const o = make({mode,wavelength,period,x,time,phase:-55.3,amplitude:5})
      const a = geometry(o), b = geometry({...o,w:300,h:200,angle:30})
      near(a.speed,wavelength/period)
      near(a.y,a.initial(x+(mode==='left' ? 1 : -1)*time*a.speed))
      near(a.y,a.history(time+period))
      near(a.y,a.space(x+wavelength))
      const dt = 1e-6
      near(a.velocity,(a.history(time+dt)-a.history(time-dt))/(2*dt),1e-6)
      near(a.y,b.y)
      near(a.velocity,b.velocity)
      for (const key of ['point','clock']) {
        near(a[key].x,b[key].x*2)
        near(a[key].y,b[key].y*2)
      }
    }
  }
})

test('拖金点只改变对应的横坐标，吸附和步进保留四分之一周期和波长的精度',()=>{
  const o = make({time:0,period:.51,wavelength:2.03})
  for (const [id,target] of [['x',.5075],['time',.1275]]) {
    const result = drag(o,id,target+.01)
    assert.ok(result.snapped)
    assert.deepEqual(result.physics,{...o.physics,[id]:target})
    assert.ok(result.hint.includes(String(target)))
    assert.equal(drag(o,id,target+.01,false).physics[id],target+.01)
    assert.equal(drag(o,id,3*target).physics[id],3*target)
    assert.equal(drag(o,id,-4).physics[id],0)
    assert.equal(drag(o,id,14).physics[id],id==='x' ? 8 : 4)
    assert.equal(model.fields(o).find(f=>f.key===id).digits,4)
  }
  let a = o
  for (let i=0;i<4;i++) a = edit(a,'next')
  assert.equal(a.physics.time,.51)
  for (let i=0;i<5;i++) a = edit(a,'prev')
  assert.equal(a.physics.time,0)
  assert.equal(edit(make({time:3.95}),'next').physics.time,4)
  assert.equal(edit(make({time:3.95}),'reset').physics.time,0)
})

test('隐藏曲线后控制点和连接点回到对应的横轴，恢复时仍显示原来的位移',()=>{
  const o = make(), original = geometry(o)
  for (const showSpace of [false,true]) for (const showTime of [false,true]) {
    const a = make({showSpace,showTime}), g = geometry(a)
    const [point,clock] = model.controls(a)
    assert.equal(g.y,original.y)
    assert.equal(point.id,'x')
    assert.equal(clock.id,'time')
    near(point.y,showSpace ? original.point.y : a.h*.25)
    near(clock.y,showTime ? original.clock.y : a.h*.75)
    assert.deepEqual(model.sites(a),[['center',point.x,point.y],['s',clock.x,clock.y]])
    assert.deepEqual(edit(edit(a,'showSpace'),'showTime'),o)
  }
})

test('归一化兼容缺失参数，过滤无效字段，限制输入并保留工程重开精度',()=>{
  const d = make()
  assert.deepEqual(make({x:NaN,time:Infinity,mode:'bad',phase:null,period:'3',
    showTime:0,showSpace:'false',showGuides:1,unrecognized:true}),d)
  const a = make({amplitude:8,wavelength:0,period:0,phase:-181,time:-2,x:9})
  assert.deepEqual(a.physics,{...d.physics,amplitude:5,wavelength:1,period:.5,phase:-180,time:0,x:8})
  const b = make({mode:'left',x:.5025,time:.2525,wavelength:2.01,period:1.01,
    showSpace:false,showValues:true,showInitial:true,showVelocity:true,phase:180})
  assert.deepEqual(make(JSON.parse(JSON.stringify(b.physics))),b)
  assert.equal(b.physics.x,.5025)
  assert.equal(b.physics.time,.2525)
  assert.equal(geometry(b).y,0)
  near(geometry(b).velocity,8*Math.PI/1.01)
})

function render(raw) {
  const o = {...make(raw),stroke:'#edf5ff',sw:3}
  const ink = {}, api = {}
  for (const key of ['polyline','line','arrow','circle','text','readings']) {
    ink[key] = []
    api[key] = (...args)=>ink[key].push(args)
  }
  drawWave(o,api)
  JSON.stringify(ink,(_,n)=>{
    if (typeof n==='number') assert.ok(Number.isFinite(n))
    return n
  })
  return ink
}

test('空坐标系仍标明空间与时间，隐藏曲线时不显示对应金点、投影、初始线和速度箭头',()=>{
  const options = {showInitial:true,showVelocity:true,showGuides:true,time:0}
  const blank = render({...options,showSpace:false,showTime:false})
  assert.equal(blank.arrow.length,4)
  assert.equal(blank.polyline.length+blank.circle.length+blank.readings.length,0)
  const labels = blank.text.map(t=>t[2])
  assert.ok(labels.includes('x / m') && labels.includes('t / s'))
  assert.equal(labels.filter(t=>t==='y / cm').length,2)
  const lower = render({...options,showSpace:false})
  assert.equal(lower.polyline.length,1)
  assert.equal(lower.circle.length,1)
  assert.ok(lower.polyline[0][0].every(p=>p.y>200))
  const top = render({...options,showTime:false})
  assert.equal(top.polyline.length,2)
  assert.equal(top.circle.length,1)
  assert.ok(top.polyline.every(([points])=>points.every(p=>p.y<200)))
  assert.equal(top.arrow.length,5)
})

test('传播与振动箭头分开显示，波峰处只保留传播方向，极端参数下曲线尺寸受限',()=>{
  for (const mode of ['left','right']) {
    const params = {mode,showVelocity:true,showDirection:true,showValues:true}
    const peak = render(params)
    assert.equal(peak.arrow.length,5)
    assert.match(peak.readings[0][0],/瞬时静止/)
    const atZero = render({...params,time:0})
    const arrows = atZero.arrow.filter(a=>a[4].color)
    assert.equal(arrows.length,2)
    const [[x,y,u,v],[a,b,c,d]] = arrows
    assert.equal(y,v)
    assert.equal(a,c)
    assert.equal(u>x,mode==='right')
    assert.equal(d<b,mode==='right')
    for (const amplitude of [1,5]) for (const period of [.5,6]) for (const wavelength of [1,12]) {
      const ink = render({...params,amplitude,period,wavelength,time:4,x:8,phase:37})
      assert.equal(ink.polyline.length,2)
      for (const [i,[points]] of ink.polyline.entries()) {
        near(points[0].x,60)
        near(points.at(-1).x,540)
        assert.ok(points.length<=641)
        assert.ok(points.every(p=>Math.abs(p.y-(100+200*i))<=60+1e-9))
        near(points.at(-1).y,ink.circle[i][1])
      }
    }
  }
})
