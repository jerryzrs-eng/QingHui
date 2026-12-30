import { icon, esc } from './ui.js'
import { examples, formulaBox } from './formula.js'
import { mathType, constructions, newMath, readMath } from './mathFigure.js'
import { paintMath } from './mathPaint.js'
import { instruments } from './mathTools.js'

const symbols = {
  triangle:'M3 21 16 3l13 18ZM13 12l-5-3m11 3 5-3M16 3v18',
  segment:'M3 17 29 7M10 1l9 22M7 13l2 6m14-14 2 6',
  circle:'M20 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM11 13l6-7 11 11M12 1l5 5',
  circles:'M20 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM30 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16 5v14',
  secant:'M23 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM1 21 31 4',
  axis:'M1 14h30l-5-4m5 4-5 4M5 14v-4m5 4v-4m5 4V7m5 7v-4',
  grid:'M4 2h24v20H4ZM12 2v20m8-20v20M4 9h24M4 15h24',
  ruler:'M2 6h28v12H2ZM7 6v6m5-6v3m5-3v6m5-6v3m4-3v6',
  protractor:'M2 19a14 14 0 0 1 28 0ZM11 19a5 5 0 0 1 10 0M16 5v4m-10 1 3 3m17-3-3 3',
  triangle45:'M6 2v20h20ZM10 12v6h6Z',
  triangle30:'M2 6v14h28ZM6 12v4h8Z',
}
const labels = {marks:'等边与等角',bisect:'中垂线',angle:'∠A 平分线',point:'动点 P',tangent:'过 P 作切线',
  external:'过 T 作切线',chord:'高亮公共弦',centers:'连心线',labels:'点名',axes:'中心十字线'}
const snippets = {
  sup:['x<sup>2</sup>','上标','^{2}','2'],sub:['x<sub>0</sub>','下标','_{0}','0'],
  frac:['<span class="mp-frac">a<span>b</span></span>','分数','frac{a}{b}','a'],
  sqrt:['√x','根式','sqrt{x}','x'],
}
const palette = ['α','β','γ','θ','π','ω','φ','λ','μ','Δ','±','×','÷','−','≈','≠','≤','≥','∞','°']
function tile(k) {
  const glyph = k==='formula'?'<em>x²</em>':k==='compass'?icon('DraftingCompass',29):
    '<svg viewBox="0 0 32 24" width="34" height="28" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="'+symbols[k]+'"/></svg>'
  return '<button data-math="'+k+'">'+glyph+(instruments[k]||constructions[k])+'</button>'
}

function settings(m) {
  const field = (k,name,type='number')=>'<label>'+name+'<input data-field="'+k+'" type="'+type+
    '" '+(type==='number'?'step="any"':'maxlength="8"')+' value="'+esc(String(m[k]))+'"></label>'
  if (m.kind==='formula') return '<input id="formulaSource" aria-label="公式内容" spellcheck="false" maxlength="512" value="'+esc(m.source)+'">'+
    '<div class="mp-keys">'+Object.entries(snippets).map(([k,[s,t]])=>'<button title="'+t+'" aria-label="'+t+'" data-snippet="'+k+'">'+s+'</button>').join('')+
    palette.map(s=>'<button data-symbol="'+s+'">'+s+'</button>').join('')+'</div>'+
    '<div class="mp-presets">'+examples.map(([title],i)=>'<button data-example="'+i+'">'+title+'</button>').join('')+'</div>'
  let html = ''
  if (m.kind==='grid') html = field('columns','横向格数')+field('major','主线间隔')
  if (m.kind==='axis') html = field('min','最小值')+field('max','最大值')+field('step','刻度间隔')+
    field('number','动点数值')+field('name','轴名','text')
  if (m.kind==='triangle') html = ['自由','等腰','等边'].map((s,i)=>
    '<button data-shape="'+['free','isosceles','regular'][i]+'">'+s+'</button>').join('')+'<hr>'
  return '<div class="mp-options">'+html+Object.keys(labels).filter(k=>k in m).map(k=>
    '<button data-option="'+k+'">'+icon('Check',16)+(m.kind==='axis' && k==='labels'?'显示数字':m.kind==='secant' && k==='chord'?'高亮弦':labels[k])+'</button>').join('')+'</div>'
}

function insertSnippet(input, key, symbol) {
  const a = input.selectionStart, b = input.selectionEnd, saved = input.value.slice(a,b)
  let value = symbol, start = a, length = 0
  if (key) {
    const [,,template,placeholder] = snippets[key]
    const needsBase = (key==='sup' || key==='sub') && a===0
    const prefix = needsBase?(saved || 'x'):''
    const offset = template.indexOf('{')+1
    value = prefix+template.slice(0,offset)+(!prefix && saved || placeholder)+template.slice(offset+1)
    start += prefix.length
    start += offset
    length = (!prefix && saved.length) || placeholder.length
  } else start += value.length
  input.focus()
  if (input.value.length+value.length-(b-a)>512) return
  input.setRangeText(value,a,b)
  input.setSelectionRange(start,start+length)
}

export function openMath(dialog,{owner,stroke:ink,dark,apply,instrument}) {
  const panel = document.createElement('section')
  panel.className = 'math-panel'
  dialog.replaceChildren(panel)
  dialog.classList.add('math-modal')
  dialog.setAttribute('aria-labelledby','mathTitle')
  const find = s => panel.querySelector(s)
  let data, preview
  const head = title=>'<div class="mp-head"><h2 id="mathTitle">'+title+'</h2><button aria-label="关闭" data-close>'+icon('X',22)+'</button></div>'
  function home() {
    data = null
    panel.innerHTML = head('数学工具')+'<div class="mp-home">'+
      '<div class="mp-basic">'+['axis','grid','formula'].map(tile).join('')+'</div>'+
      '<h3>联动作图</h3><div>'+['triangle','segment','circle','circles','secant'].map(tile).join('')+'</div>'+
      '<h3>量具</h3><div>'+Object.keys(instruments).map(tile).join('')+'</div></div>'
  }
  function change(kind) {
    data = owner?structuredClone(owner.math):newMath(kind)
    panel.innerHTML = head((owner?'编辑':'')+constructions[kind])+
      '<canvas width="1000" height="300" class="'+(dark?'dark':'')+'"></canvas>'+
      settings(data)+'<div class="mp-end"><span role="status"></span><button data-back>'+(owner?'取消':'返回')+
      '</button><button class="primary" data-apply>'+(owner?'完成':'插入')+'</button></div>'
    preview = find('canvas')
    refresh()
  }
  function refresh() {
    const ctx = preview.getContext('2d'), status = find('[role=status]')
    ctx.clearRect(0,0,preview.width,preview.height)
    for (const el of panel.querySelectorAll('[data-field]')) {
      data[el.dataset.field] = el.type==='number'?el.valueAsNumber:el.value
    }
    if (find('#formulaSource')) data.source = find('#formulaSource').value
    for (const el of panel.querySelectorAll('[data-option],[data-shape]')) {
      const {option,shape} = el.dataset
      el.setAttribute('aria-pressed',shape?data.constraint===shape:data[option])
      if (option==='tangent') el.disabled = !data.point
    }
    const type = mathType(data.kind), stroke = ink(type)
    ctx.save()
    try {
      if (data.kind==='axis') {
        const field = find('[data-field=number]')
        field.disabled = !data.point
        if (!data.point && !(data.number>=data.min && data.number<=data.max)) data.number = data.min
      }
      const m = readMath(type,data)
      const ratio = owner?owner.w/owner.h:type==='mathAxis'?5.5:1.65
      const w = Math.min(886,258*ratio), h = w/ratio
      if (type==='mathFormula') {
        const box = formulaBox(ctx,m.source)
        const k = Math.min(912/box.w,238/box.h,100)
        ctx.translate(500-box.w*k/2,150-box.h*k/2)
        ctx.fillStyle = ctx.strokeStyle = stroke
        box.draw(box.w*k,box.h*k)
      } else {
        ctx.translate(500-w/2,150-h/2)
        paintMath(ctx,{math:m,type,w,h,stroke,sw:type==='mathGrid'?1.8:3})
      }
      status.textContent = ''
      find('[data-apply]').disabled = false
      return m
    } catch (e) {
      status.textContent = e.message
      find('[data-apply]').disabled = true
    } finally { ctx.restore() }
  }
  panel.oninput = e=>{
    if (data.kind==='axis' && ['min','max'].includes(e.target.dataset.field)) {
      const lo = find('[data-field=min]').valueAsNumber, hi = find('[data-field=max]').valueAsNumber
      const point = find('[data-field=number]')
      if (lo<hi && Number.isFinite(point.valueAsNumber))
        point.value = Math.max(lo,Math.min(hi,point.valueAsNumber))
    }
    refresh()
  }
  panel.onclick = e=>{
    const el = e.target.closest('button')
    if (!el) return
    const d = el.dataset
    if ('close' in d || owner && 'back' in d) return dialog.close()
    if ('back' in d) return home()
    if (d.math) {
      if (d.math in instruments) {
        dialog.close()
        return instrument(d.math)
      }
      return change(d.math)
    }
    if (d.option) data[d.option] = !data[d.option]
    if (d.shape) data.constraint = d.shape
    if ('example' in d) find('#formulaSource').value = examples[d.example][1]
    if (d.snippet || d.symbol) insertSnippet(find('#formulaSource'),d.snippet,d.symbol)
    const next = refresh()
    if ('apply' in d && next) {
      try {
        apply(next)
        dialog.close()
      } catch (e) { find('[role=status]').textContent = e.message }
    }
  }
  panel.onkeydown = e=>{
    if (e.key==='Enter' && !e.isComposing && e.target.tagName==='INPUT') {
      e.preventDefault()
      find('[data-apply]').click()
    }
  }
  if (owner) change(owner.math.kind)
  else home()
  dialog.addEventListener('close',()=>{
    panel.remove()
    if (!dialog.querySelector('.math-panel')) {
      dialog.classList.remove('math-modal')
      if (dialog.getAttribute('aria-labelledby')==='mathTitle') dialog.removeAttribute('aria-labelledby')
    }
  },{once:true})
  dialog.showModal()
}
