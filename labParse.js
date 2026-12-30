// Numeric entry accepts values commonly copied from Excel and Chinese IMEs.
// Never treat a missing cell as zero, or execute pasted formulas.
export const maxRows = 512
const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
function normalize(value) {
  return value.trim().replace(/[０-９＋－．Ｅｅ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replaceAll('−', '-')
}

export function labNumber(value, row, column) {
  const text = normalize(value)
  const label = '第 ' + row + ' 行' + (column ? '纵轴' : '横轴')
  if (!text) throw Error(label + '缺少数据')
  if (!number.test(text) || !Number.isFinite(+text)) throw Error(label + '请输入数字')
  if (Math.abs(+text) > 100000) throw Error(label + '超出 ±100000')
  if (!+text && /[1-9]/.test(text.split(/e/i)[0])) throw Error(label + '数值过小')
  return +text
}

function header(cell) {
  // Keep unit glyphs as entered (e.g. ² and Ω). A slash inside parentheses
  // is part of the unit, not a new column.
  const text = cell.trim().replaceAll('（', '(').replaceAll('）', ')').replaceAll('／', '/')
  if (text.length > 64) return
  const parts = text.match(/^([\p{L}][^/()[\]]*?)\s*(?:\/\s*(.+)|\((.+)\)|\[(.+)\])?$/u)
  if (!parts || /^(nan|infinity|undefined|null)$/i.test(text)) return
  const name = parts[1].trim(), raw = (parts[2] || parts[3] || parts[4] || '').trim()
  const unit = raw.startsWith('(') && raw.endsWith(')') ? raw.slice(1,-1).trim() : raw
  if (name.length > 8 || unit.length > 12 || /[\u0000-\u001f]/u.test(text)) return
  return { name, unit }
}

export function parseLab(text) {
  if (text.length > 131072) throw Error('粘贴内容过长，每次最多 512 组数据')
  const points = []
  let labels
  for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
    if (!line.trim()) continue
    const cells = line.includes('\t') ? line.split('\t') :
      /[,，;；]/.test(line) ? line.split(/[,，;；]/) : line.trim().split(/\s+/)
    if (cells.length !== 2) throw Error('第 ' + (index+1) + ' 行应有两列，请用制表符、逗号或空格分隔')
    if (!points.length && !labels) {
      const [x, y] = cells.map(header)
      if (x && y) {
        labels = { xName: x.name, xUnit: x.unit, yName: y.name, yUnit: y.unit }
        continue
      }
    }
    if (points.length >= maxRows) throw Error('最多输入 512 组数据')
    points.push(cells.map((v, i) => labNumber(v, index+1, i)))
  }
  if (!points.length) throw Error('请粘贴两列实验数据')
  return { points, labels }
}
