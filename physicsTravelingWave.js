import { flags, handle, magnet, port, rad, range, reader, round, show } from './mechanics.js'

const visible = {
  showSpace:'波形图', showTime:'振动图', showGuides:'位移投影', showDirection:'传播方向',
  showVelocity:'振动方向', showValues:'运动读数', showInitial:'初始波形',
}
// Quarter steps of a wavelength or period with two decimals need four places.
const precise = n => Math.round(n*10000)/10000

function normalize(o,raw) {
  const n = reader(raw)
  return {
    x:precise(n('x',2,0,8)), time:precise(n('time',.5,0,4)),
    mode:raw?.mode==='left' ? 'left' : 'right',
    amplitude:round(n('amplitude',4,1,5)), wavelength:round(n('wavelength',4,1,12)),
    period:round(n('period',2,.5,6)), phase:round(n('phase',0,-180,180)),
    ...flags(raw,visible,{showSpace:true,showTime:true}),
  }
}

function fields(o) {
  return [
    {...range('x','质点位置 x',0,8,'参数',' m',.01),digits:4},
    {...range('time','时刻 t',0,4,'参数',' s',.01),digits:4},
    {type:'actions',group:'参数',active:o.physics.time===0 ? 'reset' : undefined,
      options:[['reset','回零'],['prev','−T/4'],['next','+T/4']]},
    {type:'select',key:'mode',label:'传播方向',group:'波源',options:[['right','向右传播'],['left','向左传播']]},
    range('amplitude','振幅 A',1,5,'波源',' cm',.1),
    range('wavelength','波长 λ',1,12,'波源',' m',.1),
    range('period','周期 T',.5,6,'波源',' s',.1),
    range('phase','原点初相位 φ',-180,180,'波源','°',5),
    ...show(visible),
  ]
}

function edit(o,key,value) {
  const p = o.physics
  if (key==='reset') return {...p,time:0}
  if (key==='prev' || key==='next') {
    value = p.time + (key==='prev' ? -1 : 1)*p.period/4
    key = 'time'
  }
  return normalize(o,{...p,[key]:value})
}

// Sample the same travelling wave on two slices. The spatial snapshot fixes
// t while the particle's history fixes x. Positive y is upwards on both.
export function waveGeometry(o) {
  const p = o.physics, turn = 2*Math.PI
  const omega = (p.mode==='right' ? -turn : turn)/p.period
  const phase = (x,t) => turn*x/p.wavelength + omega*t + p.phase*rad
  // Suppress floating point residue at equilibrium and at turning points.
  const clean = v => Math.abs(v)<1e-11 ? 0 : v
  const displacement = (x,t) => p.amplitude*clean(Math.sin(phase(x,t)))
  const space = x => displacement(x,p.time), history = t => displacement(p.x,t)
  const initial = x => displacement(x,0)
  const y = space(p.x), velocity = clean(p.amplitude*omega*Math.cos(phase(p.x,p.time)))
  const point = {x:o.w*(.1+.8*p.x/8),y:o.h*(.25-.03*(p.showSpace ? y : 0))}
  const clock = {x:o.w*(.1+.8*p.time/4),y:o.h*(.75-.03*(p.showTime ? y : 0))}
  return {space,history,initial,y,velocity,speed:p.wavelength/p.period,point,clock}
}

function controls(o) {
  const {point,clock} = waveGeometry(o)
  return [handle('x',point,'质点位置'),handle('time',clock,'时刻')]
}

function sites(o) {
  const {point,clock} = waveGeometry(o)
  return [port('center',point),port('s',clock)]
}

function drag(o,id,q,snap) {
  const spatial = id==='x', max = spatial ? 8 : 4
  const value = (q.x/o.w-.1)*max/.8
  const quarter = (spatial ? o.physics.wavelength : o.physics.period)/4
  const target = precise(Math.round(value/quarter)*quarter)
  const targets = target>0 && target<max ? [0,target,max] : [0,max]
  const result = magnet(value,snap,targets,Math.min(max*.015,quarter*.2))
  const requested = precise(result.value), physics = edit(o,id,requested)
  const limit = requested!==physics[id]
  const label = spatial ? '质点位置 ' : '时刻 ', unit = spatial ? ' m' : ' s'
  return {physics,snapped:result.snapped && !limit,
    hint:label+physics[id]+unit+(limit ? ' · 已到限位' : '')}
}

function hint(o,tab) {
  if (tab==='波源') return '初相位取 x = 0、t = 0 处的相位。改变传播方向时，初始波形保持不变。'
  if (tab==='显示') return '可隐藏一条曲线让学生作图。初始波形表示 t = 0 时各质点的位移。'
  return '左右拖上图金点选质点，拖下图金点选时刻。开启吸附后可对准四分之一波长或周期的整数倍。'
}

export const waveModel = {normalize,fields,edit,controls,sites,drag,hint}
