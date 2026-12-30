// A small, non-executable notation for board formulas. The editable source
// stays in the document. Never persist font measurements or raster images.
export const examples = [
  ['勾股定理', 'a^{2}+b^{2}=c^{2}'],
  ['求根公式', 'x=frac{−b±sqrt{b^{2}−4ac}}{2a}'],
  ['两点距离', 'd=sqrt{(x_{2}−x_{1})^{2}+(y_{2}−y_{1})^{2}}'],
  ['正弦定理', 'frac{a}{sin A}=frac{b}{sin B}=frac{c}{sin C}'],
  ['平均速度', 'v=frac{Δx}{Δt}'],
  ['匀变速位移', 'x=v_{0}t+frac{1}{2}at^{2}'],
  ['动能', 'E_{k}=frac{1}{2}mv^{2}'],
  ['欧姆定律', 'I=frac{U}{R}'],
  ['单摆周期', 'T=2πsqrt{frac{l}{g}}'],
]

export function parseFormula(source) {
  if (typeof source !== 'string' || !source.trim() || source.length > 512 || /[\r\n]/.test(source))
    throw Error('请输入一行公式，最多 512 个字符')
  let i = 0
  function group(depth) {
    if (depth > 10) throw Error('公式嵌套最多 10 层')
    if (depth && source[i++] !== '{') throw Error('请用 { } 括起公式内容')
    const items = []
    while (i < source.length && source[i] !== '}') {
      const ch = source[i]
      if (ch === '^' || ch === '_') {
        i++
        const base = items.at(-1), key = ch === '^' ? 'sup' : 'sub'
        if (!base || base[key]) throw Error('请先输入底数，每个底数可接一个上标和一个下标')
        if (source[i]==='{') base[key] = group(depth + 1)
        else {
          if (i>=source.length || /[\s^_}]/.test(source[i])) throw Error('请补全上标或下标')
          const text = String.fromCodePoint(source.codePointAt(i))
          i += text.length
          base[key] = [{text}]
        }
      } else if (source.startsWith('frac{', i)) {
        i += 4
        items.push({ top:group(depth + 1), bottom:group(depth + 1) })
      } else if (source.startsWith('sqrt{', i)) {
        i += 4
        items.push({ root:group(depth + 1) })
      } else if (ch === '{') {
        items.push({ row:group(depth + 1) })
      } else {
        const text = String.fromCodePoint(source.codePointAt(i))
        const last = items.at(-1)
        if (last?.text && !last.sup && !last.sub) last.text += text
        else items.push({ text })
        i += text.length
      }
    }
    if (depth && source[i++] !== '}') throw Error('缺少右括号 }')
    if (!items.length) throw Error('请补全括号内的内容')
    return items
  }
  const tree = group(0)
  if (i !== source.length) throw Error('多余的右括号 }')
  return tree
}

// Plain text uses Unicode scripts, so the same text can be copied to
// other applications. Arbitrary scripts belong to the formula editor.
export function textScript(s,upper) {
  const sets = ['0123456789+-=()','⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾','₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎']
  const target = sets[upper?1:2]
  const restore = [...s].every(ch=>target.includes(ch))
  let text = ''
  for (const ch of s) {
    const digits = sets.find(set=>set.includes(ch))
    if (!digits) return null
    text += (restore?sets[0]:target)[digits.indexOf(ch)]
  }
  return text
}

const font = '64px "Cambria Math", "Times New Roman", "Microsoft YaHei", serif'
// Layout in em units, relative to the alphabetic baseline. Child boxes are
// positioned once so that deep fractions don't repeatedly measure subtrees.
function row(ctx, nodes, size = 1) {
  let w = 0, top = 0, bottom = 0
  const parts = []
  const put = (part, x, y) => {
    top = Math.min(top, y + part.top)
    bottom = Math.max(bottom, y + part.bottom)
    parts.push((x0, y0) => part.paint(x + x0, y + y0))
  }
  function rule(points, thickness) {
    parts.push((x, y) => {
      ctx.beginPath()
      points.forEach(([u,v], i) => i ? ctx.lineTo(x+u,y+v) : ctx.moveTo(x+u,y+v))
      ctx.lineWidth = thickness
      ctx.stroke()
    })
  }
  for (const node of nodes) {
    let box
    if (node.text) {
      const m = ctx.measureText(node.text)
      box = { w:m.width * size / 64, top:-Math.max(.76,m.actualBoundingBoxAscent/64)*size,
        bottom:Math.max(.2,m.actualBoundingBoxDescent/64)*size, paint(x,y) {
          ctx.save()
          ctx.translate(x,y)
          ctx.scale(size/64,size/64)
          ctx.fillText(node.text,0,0)
          ctx.restore()
        } }
    } else if (node.row) box = row(ctx,node.row,size)
    else if (node.root) {
      const r = row(ctx,node.root,size)
      const t = r.top-.1*size, b = r.bottom, left = w
      put(r,w+.62*size,0)
      rule([[left,.5*t+.5*b],[left+.15*size,.5*t+.5*b-.06*size],[left+.31*size,b],
        [left+.53*size,t],[left+.7*size+r.w,t]],.048*size)
      box = {w:.75*size+r.w,top:t,bottom:b}
    } else {
      const a = row(ctx,node.top,size*.86), b = row(ctx,node.bottom,size*.86)
      const width = Math.max(a.w,b.w)+.26*size, mid = -.29*size
      put(a,w+(width-a.w)/2,mid-.1*size-a.bottom)
      put(b,w+(width-b.w)/2,mid+.1*size-b.top)
      rule([[w,mid],[w+width,mid]],.052*size)
      box = {w:width,top:mid-.1*size-a.bottom+a.top,bottom:mid+.1*size-b.top+b.bottom}
    }
    if (box.paint) put(box,w,0)
    else {
      top = Math.min(top,box.top)
      bottom = Math.max(bottom,box.bottom)
    }
    w += box.w
    let advance = 0
    for (const key of ['sup','sub']) if (node[key]) {
      const child = row(ctx,node[key],size*.66)
      const y = key === 'sup' ? Math.min(box.top+.25*size,-.28*size-child.bottom)
        : Math.max(box.bottom+.05*size,-.16*size-child.top)
      put(child,w+.035*size,y)
      advance = Math.max(advance,child.w+.09*size)
    }
    w += advance
  }
  return { w, top, bottom, paint(x,y) { for (const fn of parts) fn(x,y) } }
}

export function formulaBox(ctx, source) {
  ctx.font = font
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const box = row(ctx,parseFormula(source))
  const w = box.w+.22, h = box.bottom-box.top+.16
  return { w, h, draw(width,height) {
    const scale = Math.min(width/w,height/h)
    ctx.translate((width-w*scale)/2,(height-h*scale)/2)
    ctx.scale(scale,scale)
    box.paint(.11,.08-box.top)
  }}
}
