import { examples, parseFormula } from './formula.js'

export const constructions = {
  triangle:'三角形', segment:'线段', circle:'圆与切线', circles:'两圆相交', secant:'直线与圆',
  axis:'数轴', grid:'网格纸', formula:'公式',
}

export const mathType = kind => ({axis:'mathAxis',grid:'mathGrid',formula:'mathFormula'})[kind] || 'mathFigure'
const clamp = (n,a,b) => Math.max(a,Math.min(b,n))
const pt = (x,y) => ({x,y})
const add = (a,b,k=1) => pt(a.x+b.x*k,a.y+b.y*k)
const sub = (a,b) => add(a,b,-1)
const dot = (a,b) => a.x*b.x+a.y*b.y
const perp = a => pt(-a.y,a.x)
const len = v => Math.hypot(v.x,v.y)
const dir = t => pt(Math.cos(t),Math.sin(t))
const mix = (a,b,k) => add(a,sub(b,a),k)
const tau = 2*Math.PI
const spin = (p,c,angle) => {
  const v = sub(p,c), u = dir(angle*Math.PI/180)
  return add(add(c,u,v.x),perp(u),v.y)
}

export function newMath(kind) {
  const line = {B:pt(.14,.78),C:pt(.86,.78),bisect:false,point:false,t:.32,labels:true}
  const circle = {O:pt(.4,.5),r:.33,theta:-.83,labels:true}
  const data = {
    triangle:{...line,A:pt(.5,.13),constraint:'isosceles',marks:true,angle:false},
    segment:{...line,B:pt(.14,.6),C:pt(.86,.4),point:true,bisect:true},
    circle:{...circle,point:true,tangent:true,external:false,T:pt(.87,.33)},
    circles:{...circle,O:pt(.34,.5),Q:pt(.66,.5),r2:.3,centers:true,chord:true},
    secant:{...circle,B:pt(.1,.67),C:pt(.89,.32),chord:true},
    axis:{min:-5,max:5,step:1,number:2,point:true,labels:true,name:'x'},
    grid:{columns:20,major:5,axes:false},
    formula:{source:examples[0][1]},
  }
  return {kind,...data[kind]}
}

export function readMath(type,data) {
  const require = ok => { if (!ok) throw Error('请检查数学作图参数') }
  require(data && Object.hasOwn(constructions,data.kind) && mathType(data.kind) === type)
  const out = newMath(data.kind)
  const range = (x,min,max) => require(Number.isFinite(x) && x>=min && x<=max)
  for (const [key,v] of Object.entries(out)) {
    const x = data[key]
    if (typeof v === 'object') {
      range(x?.x,0,1)
      range(x.y,0,1)
      out[key] = pt(x.x,x.y)
    } else {
      require(typeof x === typeof v)
      if (typeof x === 'number') range(x,-1e6,1e6)
      out[key] = x
    }
  }
  if ('constraint' in out) require(['free','isosceles','regular'].includes(out.constraint))
  if ('t' in out) range(out.t,0,1)
  for (const key of ['r','r2']) if (key in out) range(out[key],.02,.5)
  if (out.kind === 'formula') parseFormula(out.source)
  if (out.kind === 'grid') {
    if (!Number.isInteger(out.columns) || !Number.isInteger(out.major) || out.columns<2 ||
      out.columns>100 || out.major<1 || out.major>20) throw Error('格数为 2 至 100 的整数，主线间隔为 1 至 20 的整数')
  }
  if (out.kind === 'axis') {
    if (out.max<=out.min || out.step<.0001 || (out.max-out.min)/out.step>200 || out.name.length>8)
      throw Error('请检查数轴范围，步长至少 0.0001，最多 200 格，轴名最多 8 字')
    if (out.number<out.min || out.number>out.max) throw Error('动点数值应在数轴范围内')
  }
  return out
}

// Intersections of a circle with an infinite line, a second circle, or
// the polar of an external point. Tangency produces one distinct point.
function pair(mid,v,h2,r) {
  const eps = 1e-9*r*r
  if (h2 < -eps) return []
  if (h2 <= eps) return [mid]
  return [add(mid,v,Math.sqrt(h2)),add(mid,v,-Math.sqrt(h2))]
}
export function crossings(o,r,a,b) {
  const v = sub(b,a), d = len(v)
  if (!d) return []
  const foot = add(a,v,dot(sub(o,a),v)/(d*d))
  return pair(foot,pt(v.x/d,v.y/d),r*r-len(sub(foot,o))**2,r)
}
export function circles(o,r,q,s) {
  const v = sub(q,o), d = len(v)
  if (!d) return []
  const x = (r*r-s*s+d*d)/(2*d)
  return pair(add(o,v,x/d),pt(-v.y/d,v.x/d),r*r-x*x,r)
}
export function tangencies(o,r,t) {
  const v = sub(t,o), d = len(v)
  if (!d) return []
  const x = r*r/d
  return pair(add(o,v,x/d),pt(-v.y/d,v.x/d),r*r-x*x,r)
}

function frame(o) {
  const {w,h,math:m} = o, size = Math.min(w,h)
  const p = id => pt(m[id].x*w,m[id].y*h)
  const pad = size*.075
  const inside = (p,d=0) => pt(clamp(p.x,pad+d,w-pad-d),clamp(p.y,pad+d,h-pad-d))
  const room = (p,u) => Math.max(0, Math.min(...['x','y'].map((k,i) =>
    u[k]>0 ? ((i?h:w)-pad-p[k])/u[k] : u[k]<0 ? (pad-p[k])/u[k] : Infinity)))
  const radius = (c,key) => Math.min(size*m[key],c.x-pad,w-pad-c.x,c.y-pad,h-pad-c.y)
  return {w,h,m,size,p,inside,pad,room,radius}
}

function triangle(f) {
  const {m,p,inside,room,size} = f
  let A = inside(p('A')), B = inside(p('B')), C = inside(p('C'))
  const M = mix(B,C,.5), v = sub(C,B), d = len(v)
  if (d && m.constraint !== 'free') {
    const n = pt(v.y/d,-v.x/d), signed = dot(sub(A,M),n)
    const u = signed<0 ? pt(-n.x,-n.y) : n
    const h = Math.min(room(M,u),m.constraint === 'regular' ? d*Math.sqrt(3)/2 : Math.abs(signed))
    A = add(M,u,h)
    if (m.constraint === 'regular') {
      B = add(M,v,-h/(Math.sqrt(3)*d))
      C = add(M,v,h/(Math.sqrt(3)*d))
    }
  }
  return {A,B,C,M,valid:Math.abs(dot(perp(sub(C,B)),sub(A,B)))>1e-6*size*size}
}

// Derive all strokes, annotations and drag handles from the same construction.
// Never serialize intersections, pixel distances, or stale copies of labels.
export function construction(o) {
  const f = frame(o), {m,w,h,p,inside,pad,size,room,radius} = f
  const lines = [], arcs = [], dots = [], labels = [], handles = []
  const line = (a,b,style='') => lines.push({a,b,style})
  const axis = (a,v,style='guide') => {
    if (len(v)>0) line(add(a,v,-room(a,pt(-v.x,-v.y))),add(a,v,room(a,v)),style)
  }
  const point = (a,name,id,dy=-1,accent=false) => {
    dots.push({...a,accent})
    if (name && m.labels) labels.push({...a,name,dy})
    if (id) handles.push({...a,id,label:name || '半径'})
  }
  const arc = (c,r,start=0,sweep=tau,style='') => arcs.push({c,r,start,sweep,style})
  const right = (c,u,v,d) => {
    const a = add(c,u,d), b = add(c,v,d)
    line(a,add(a,v,d),'mark')
    line(b,add(a,v,d),'mark')
  }
  if (m.kind === 'axis') {
    if (m.point) point(pt(w*(.06+.85*(m.number-m.min)/(m.max-m.min)),h*.48),
      String(+m.number.toFixed(4)),'number',-1,true)
  } else if (m.kind === 'triangle' || m.kind === 'segment') {
    const tri = m.kind === 'triangle'
    const {A,B,C,M,valid} = tri ? triangle(f) : {B:inside(p('B')),C:inside(p('C'))}
    const v = sub(C,B), d = len(v), mid = M || mix(B,C,.5)
    line(B,C)
    if (tri) {
      line(A,B)
      line(A,C)
      point(A,'A','A')
      if (valid) {
        const vs = [A,B,C]
        const lengths = vs.map((a,i)=>len(sub(vs[(i+1)%3],a)))
        const r = Math.min(.089*size,Math.min(...lengths)*.18)
        if (m.marks) vs.forEach((a,i) => {
          const b = vs[(i+1)%3], c = vs[(i+2)%3]
          const same = j => lengths.some((l,k)=>k!==j && Math.abs(l-lengths[j])<size*1e-6)
          if (same(i)) {
            const n = perp(sub(b,a)), mid = mix(a,b,.5)
            line(add(mid,n,-r*.29/lengths[i]),add(mid,n,r*.29/lengths[i]),'mark')
          }
          if (same((i+1)%3)) {
            const u = sub(b,a), v = sub(c,a)
            arc(a,r,Math.atan2(u.y,u.x),Math.atan2(dot(perp(u),v),dot(u,v)),'mark')
          }
        })
        if (m.angle) {
          const fraction = lengths[0]/(lengths[0]+lengths[2])
          const foot = mix(B,C,fraction)
          line(A,foot,'guide')
          point(foot,'D',null,1,true)
          const u = sub(B,A), v = sub(C,A)
          const t = Math.atan2(u.y,u.x), half = Math.atan2(dot(perp(u),v),dot(u,v))/2
          const radius = r*.77
          arc(A,radius,t,half*2,'mark')
          for (const a of [t+half/2,t+1.5*half]) {
            const ray = dir(a)
            line(add(A,ray,radius*.86),add(A,ray,radius*1.14),'mark')
          }
        }
      }
    }
    point(B,tri?'B':'A','B',1)
    point(C,tri?'C':'B','C',1)
    if (d && m.bisect) {
      const u = pt(v.x/d,v.y/d)
      axis(mid,perp(u))
      right(mid,u,pt(u.y,-u.x),Math.min(size*.038,d*.16))
      if (!m.angle || !valid || Math.abs(len(sub(B,A))-len(sub(C,A)))>size*.001)
        point(mid,'M',null,1,true)
    }
    if (m.point) point(mix(B,C,m.t),'P','t',-1,true)
  } else if ('O' in m) {
    const O = inside(p('O'),.02*size), r = radius(O,'r')
    const circle = (a,r,id,key,name) => {
      arc(a,r)
      point(a,name,id,1)
      handles.push({...add(a,pt(0,-1),r),id:key,label:'半径'})
    }
    circle(O,r,'O','r',m.kind==='circles'?'O₁':'O')
    if (m.kind === 'circle') {
      if (m.point) {
        const u = dir(m.theta), P = add(O,u,r)
        line(O,P,'guide')
        if (m.tangent) {
          axis(P,perp(u),'mark')
          right(P,pt(-u.x,-u.y),perp(u),Math.min(.038*size,.25*r))
        }
        point(P,'P','theta',u.y>0?1:-1,true)
      }
      if (m.external) {
        const T = inside(p('T'))
        point(T,'T','T')
        const pairs = tangencies(O,r,T)
        pairs.forEach((a,i)=>{
          if (pairs.length===1) axis(a,perp(sub(a,O)),'mark')
          else line(T,a,'mark')
          line(O,a,'guide')
          if (pairs.length>1) point(a,i?'B':'A',null,a.y>O.y?1:-1,true)
        })
      }
    } else {
      let pairs
      if (m.kind === 'circles') {
        const Q = inside(p('Q'),.02*size), s = radius(Q,'r2')
        circle(Q,s,'Q','r2','O₂')
        if (m.centers) line(O,Q,'guide')
        pairs = circles(O,r,Q,s)
      } else {
        const B = inside(p('B')), C = inside(p('C'))
        axis(B,sub(C,B),'')
        point(B,'A','B',1)
        point(C,'B','C')
        pairs = crossings(O,r,B,C)
      }
      if (m.chord && pairs.length===2) line(pairs[0],pairs[1],'mark')
      pairs.forEach((a,i)=>point(a,i?'N':'M',null,a.y>O.y?1:-1,true))
    }
  }
  return {lines,arcs,dots,labels,handles}
}

export function mathHandles(o) {
  const center = pt(o.x+o.w/2,o.y+o.h/2)
  return construction(o).handles.map(a=>({...a,...spin(add(a,o),center,o.angle)}))
}
// A tangent is a single exact state. Snap to the closest attainable
// one in screen space, then store its exact construction in page units.
function snapContact(o,id,tolerance) {
  const f = frame(o), {m,w,h,p,size,pad,inside,radius} = f
  let best = Math.min(tolerance,.045*size)
  const originalPoint = typeof m[id]==='object' && p(id)
  function place(key,a,extra=0) {
    if (len(sub(inside(a,extra),a))>1e-7) return
    const d = len(sub(a,originalPoint))
    if (d>best) return
    best = d
    m[key] = pt(a.x/w,a.y/h)
  }
  const O = inside(p('O'),.02*size), r = radius(O,'r')
  if (m.kind==='circles') {
    const Q = inside(p('Q'),.02*size), s = radius(Q,'r2')
    const d = len(sub(Q,O))
    if (!d) return
    if (id==='r' || id==='r2') {
      const a = id==='r'?O:Q, other = id==='r'?s:r
      const max = Math.min(a.x,w-a.x,a.y,h-a.y)-pad
      const original = m[id]*size
      for (const candidate of [Math.abs(d-other),d+other]) {
        const delta = Math.abs(original-candidate)
        if (delta<=best && candidate>=.02*size && candidate<=max) {
          best = delta
          m[id] = candidate/size
        }
      }
    } else {
      const a = id==='O'?Q:O, v = sub(p(id),a)
      for (const target of [r+s,Math.abs(r-s)]) {
        if (target>1e-8*size) place(id,add(a,v,target/d),id==='O'?r:s)
      }
    }
  } else if (m.kind==='secant' && (id==='B'||id==='C')) {
    const a = inside(p(id==='C'?'B':'C'))
    const candidates = tangencies(O,r,a)
    for (const contact of candidates) {
      const v = candidates.length===1?perp(sub(a,O)):sub(contact,a)
      const foot = add(a,v,dot(sub(originalPoint,a),v)/dot(v,v))
      if (len(sub(foot,a))>1e-6*size) place(id,foot)
    }
  } else if (m.kind==='circle' && id==='T') {
    const v = sub(p(id),O)
    if (len(v)) place(id,add(O,v,r/len(v)))
  }
}

export function dragMathHandle(o,id,world,tolerance=0) {
  const f = frame(o), {w,h,p,inside,size,pad,radius} = f, m = {...o.math}
  const q = sub(spin(world,pt(o.x+w/2,o.y+h/2),-o.angle),o)
  const norm = a => pt(a.x/w,a.y/h)
  if (id==='number') {
    const value = (q.x/w-.06)/.85*(m.max-m.min)+m.min
    const tick = Math.round(value/m.step)*m.step
    const near = Math.min(m.step*.2,tolerance*(m.max-m.min)/(.85*w))
    m.number = clamp(+(Math.abs(value-tick)<=near?tick:value).toFixed(4),m.min,m.max)
  } else if (id==='t') {
    const {a,b} = construction(o).lines[0]
    const v = sub(b,a)
    if (dot(v,v)) m.t = clamp(dot(sub(q,a),v)/dot(v,v),0,1)
  } else if (id==='theta') {
    const v = sub(q,inside(p('O'),.02*size))
    m.theta = Math.atan2(v.y,v.x)
  } else if (id==='r' || id==='r2') {
    const a = inside(p(id==='r'?'O':'Q'),.02*size)
    m[id] = clamp((a.y-q.y)/size,.02,Math.min(a.x,w-a.x,a.y,h-a.y)/size-pad/size)
  } else if (id==='O' || id==='Q') {
    const key = id==='O'?'r':'r2'
    m[key] = clamp(radius(inside(p(id),.02*size),key)/size,.02,.425)
    m[id] = norm(inside(q,m[key]*size))
  } else {
    if (m.kind==='triangle') {
      const tri = triangle(f)
      for (const k of ['A','B','C']) m[k] = norm(tri[k])
      if (id==='A' && m.constraint==='regular') {
        const v = sub(tri.C,tri.B), d = len(v)
        const u = d ? pt(v.x/d,v.y/d) : pt(1,0)
        const signed = dot(sub(q,tri.M),perp(u))
        const n = signed>0 ? perp(u) : pt(u.y,-u.x)
        const height = Math.min(Math.max(.04*size,Math.abs(signed)),f.room(tri.M,n),
          Math.sqrt(3)*Math.min(f.room(tri.M,u),f.room(tri.M,pt(-u.x,-u.y))))
        m.A = norm(add(tri.M,n,height))
        m.B = norm(add(tri.M,u,-height/Math.sqrt(3)))
        m.C = norm(add(tri.M,u,height/Math.sqrt(3)))
        return {...o,math:m}
      }
    }
    m[id] = norm(inside(q))
  }
  if (tolerance>0 && m.O) snapContact({...o,math:m},id,tolerance)
  return {...o,math:m}
}
