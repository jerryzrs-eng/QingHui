import { check, record, number, list } from './validateValues.js'
import { maxRows } from './labParse.js'

const modes = ['none','line','origin','quadratic','inverse','sine','manual']
const fields = ['points','manual','xName','yName','xUnit','yUnit','kind','connect','equation','color','fitColor']
const pair = p => Array.from(list(p,2,2), v => number(v,-100000,100000))

// Rebuild only the measured values and display choices. Never accept fitted
// coefficients, executable formulas or cached paths from a project file.
export function readLab(source) {
  check(record(source) && Object.keys(source).every(k => fields.includes(k)), '实验数据格式无效')
  const {kind,connect,equation} = source
  check(modes.includes(kind) && typeof connect === 'boolean' && typeof equation === 'boolean', '实验图设置无效')
  const points = Array.from(list(source.points,maxRows,1), pair)
  const result = {points,kind,connect,equation}
  for (const k of ['xName','yName','xUnit','yUnit']) {
    const value = source[k], unit = k.endsWith('Unit')
    check(typeof value === 'string' && value.length <= (unit ? 12 : 8) && !/[\u0000-\u001f]/u.test(value)
      && (unit || value.trim()), '变量名限 1 至 8 个字符，单位限 12 个字符')
    result[k] = value.trim()
  }
  for (const k of ['color','fitColor']) {
    check(typeof source[k] === 'string' && /^#[\da-f]{6}$/i.test(source[k]), '实验图颜色无效')
    result[k] = source[k]
  }
  if (source.manual !== undefined) {
    result.manual = Array.from(list(source.manual,2,2), pair)
    check(result.manual[0][0] !== result.manual[1][0], '手绘拟合线不能竖直')
  }
  if (kind === 'manual') check(result.manual, '缺少手绘拟合线')
  if (kind === 'inverse' || kind === 'origin') {
    check(points.length >= 2, '拟合至少需要 2 组数据')
    if (kind === 'inverse') check(points.every(p => p[0]), '反比例拟合要求横坐标不为 0')
    else check(points.some(p => p[0]), '过原点拟合要求至少一个横坐标不为 0')
  }
  const required = {line:2,quadratic:3,sine:5}[kind]
  if (required) check(new Set(points.map(p => p[0])).size >= required, '拟合至少需要 ' + required + ' 个不同的横坐标')
  return result
}
