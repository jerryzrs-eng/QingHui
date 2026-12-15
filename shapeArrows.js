// Normalized connector paths start at (0,0) and end at (100,100).
// The two route letters describe the tangents used for the arrowheads.
function connectors(add, param) {
  const size = param('arrowSize', '箭头大小', 2, 256, 16)
  const bend = param('bend', '折点位置 %', 10, 90, 50)
  const curve = param('curve', '弯曲程度 %', 10, 100, 75)
  const start = { h: 'M18 -10L0 0L18 10', v: 'M-6.5 21L0 0L6.5 21', d: 'M4 20L0 0L20 4' }
  const end = { h: 'M82 90L100 100L82 110', v: 'M93.5 79L100 100L106.5 79', d: 'M80 96L100 100L96 80' }
  function family(type, name, route, body, params = [], variants = [0, 1, 2]) {
    for (const heads of variants) {
      add(type + ['Connector', 'Arrow', 'DoubleArrow'][heads], name + ['连接符', '箭头连接符', '双箭头连接符'][heads], body, {
        route, heads, aspect: 1.35,
        params: heads ? [...params, size] : params,
        ends: (heads === 2 ? start[route[0]] : '') + (heads ? end[route[1]] : ''),
        keywords: '连接线 ' + (heads === 2 ? '双向箭头 ' : '') + (type.startsWith('elbow') ? '折线 肘形' : ''),
      })
    }
  }
  family('straight', '直线', 'dd', 'M0 0L100 100', [], [2])
  family('elbow', '肘形', 'hh', ({ bend }) => `M0 0H${bend}V100H100`, [bend])
  family('elbowV', '纵向肘形', 'vv', ({ bend }) => `M0 0V${bend}H100V100`, [bend])
  family('corner', '直角', 'hv', 'M0 0H100V100')
  family('curve', '曲线', 'hh', ({ curve }) => `M0 0C${curve} 0 ${100 - curve} 100 100 100`, [curve])
  family('curveV', '纵向曲线', 'vv', ({ curve }) => `M0 0C0 ${curve} 100 ${100 - curve} 100 100`, [curve])
  family('arc', '弧形', 'hv', ({ curve }) => `M0 0C${curve} 0 100 ${100 - curve} 100 100`, [
    param('curve', '弯曲程度 %', 10, 100, 55),
  ])
  family('rounded', '圆角折线', 'hh', ({ round: r }) =>
    `M0 0H${50-r}Q50 0 50 ${r}V${100-r}Q50 100 ${50+r} 100H100`, [param('round', '圆角大小 %', 3, 45, 18)])
}

function blockArrows(add, param) {
  const tip = param('tip', '箭头长度 %', 5, 48, 36)
  const shaft = param('shaft', '箭身宽度 %', 5, 95, 45)
  const straight = ({ tip: t, shaft: s }) =>
    `M0 ${50-s/2}H${100-t}V0L100 50L${100-t} 100V${50+s/2}H0Z`
  const directions = [
    ['right', '向右', 0], ['left', '向左', 180], ['up', '向上', -90], ['down', '向下', 90],
  ]
  // The existing blockArrow and doubleArrow presets cover right and left/right.
  for (const [id, name, turn] of directions.slice(1))
    add(id + 'Arrow', name + '箭头', straight, {
      turn, aspect: turn === 180 ? 1.65 : .61, params: [tip, shaft], keywords: '宽箭头 块箭头',
    })
  add('upDownArrow', '上下箭头', ({ tip: t, shaft: s }) =>
    `M50 0L100 ${t}H${50+s/2}V${100-t}H100L50 100L0 ${100-t}H${50-s/2}V${t}H0Z`,
    { aspect: .62, params: [tip, shaft], keywords: '双向宽箭头' })
  const notch = param('inset', '缩进 %', 2, 45, 16)
  add('notchedArrow', '燕尾箭头', (p) => straight(p).slice(0, -1) + `L${p.inset} 50Z`, {
    aspect: 1.8, params: [tip, shaft, notch], keywords: '凹尾箭头 缺口箭头',
  })
  add('stripedArrow', '条纹箭头', ({ tip: t, shaft: s }) => {
    const y = 50 - s / 2
    return `M0 ${y}H3v${s}H0ZM7 ${y}H13v${s}H7ZM17 ${y}H${100-t}V0L100 50L${100-t} 100V${100-y}H17Z`
  }, { aspect: 1.8, params: [tip, shaft] })
  add('chevron', '燕尾形', ({ tip: t }) => `M0 0H${100-t}L100 50L${100-t} 100H0L${t} 50Z`, {
    aspect: 1.45, params: [param('tip', '箭头长度 %', 5, 75, 28)], keywords: 'V 形 箭头 流程',
  })
  add('pentagonArrow', '五边形箭头', ({ tip: t }) => `M0 0H${100-t}L100 50L${100-t} 100H0Z`, {
    aspect: 1.65, params: [tip], keywords: '指示牌 标签 流程',
  })
  add('doubleChevron', '双燕尾形', ({ tip: t }) =>
    `M0 0H${47-t}L47 50L${47-t} 100H0L${t} 50ZM53 0H${100-t}L100 50L${100-t} 100H53L${53+t} 50Z`,
    { aspect: 1.5, params: [param('tip', '箭头长度 %', 6, 36, 22)], keywords: '双箭头 前进' })

  const branch = [param('shaft', '箭身宽度 %', 5, 30, 20)]
  add('leftUpArrow', '左上双向箭头', ({ shaft: s }) =>
    `M0 73L28 46V${73-s/2}H${73-s/2}V28H46L73 0L100 28H${73+s/2}V${73+s/2}H28V100Z`,
    { params: branch, keywords: '直角箭头' })
  add('leftRightUpArrow', '左上右三向箭头', ({ shaft: s }) =>
    `M0 73L24 46V${73-s/2}H${50-s/2}V26H23L50 0L77 26H${50+s/2}V${73-s/2}H76V46L100 73L76 100V${73+s/2}H24V100Z`,
    { aspect: 1.2, params: branch, keywords: '三通箭头' })
  add('quadArrow', '十字四向箭头', ({ shaft: s }) => {
    const l = 50 - s / 2, r = 100 - l
    return `M50 0L74 23H${r}V${l}H77V26L100 50L77 74V${r}H${r}V77H74L50 100L26 77H${l}V${r}H23V74L0 50L23 26V${l}H${l}V23H26Z`
  }, { params: branch, keywords: '上下左右 四通箭头' })
  add('forkArrow', '分叉箭头', ({ shaft: s }) => {
    const a = s / 2
    return `M${50-a} 100V${66+a/2}L${20-a} 37V29H0L20 0L40 29H${20+a}V32L50 ${66-a}L${80-a} 32V29H60L80 0L100 29H${80+a}V37L${50+a} ${66+a/2}V100Z`
  }, { params: [param('shaft', '箭身宽度 %', 4, 24, 15)], keywords: '分支 分流 Y形' })
  add('oppositeArrows', '反向平行箭头', ({ tip: t }) =>
    `M0 12H${100-t}V0L100 23L${100-t} 46V34H0ZM100 66H${t}V54L0 77L${t} 100V88H100Z`,
    { aspect: 1.5, params: [param('tip', '箭头长度 %', 5, 42, 21)], keywords: '往返 交换 双向' })

  // Each callout is a continuous outline so that the seam stays invisible.
  const labelParams = [
    param('boxWidth', '标注区长度 %', 18, 62, 52),
    param('tip', '箭头长度 %', 6, 35, 24),
    param('shaft', '箭身宽度 %', 5, 58, 32),
  ]
  for (const [id, name, turn] of directions)
    add(id + 'ArrowCallout', name + '箭头标注', ({ boxWidth: b, tip: t, shaft: s }) =>
      `M0 0H${b}V${50-s/2}H${100-t}V12L100 50L${100-t} 88V${50+s/2}H${b}V100H0Z`,
      { turn, aspect: turn % 180 ? .56 : 1.8, params: labelParams, keywords: '箭头说明' })
  for (const [id, name, turn] of [['leftRight', '左右', 0], ['upDown', '上下', 90]])
    add(id + 'ArrowCallout', name + '箭头标注', ({ boxWidth: b, shaft: s }) =>
      `M0 50L17 12V${50-s/2}H${50-b/2}V0H${50+b/2}V${50-s/2}H83V12L100 50L83 88V${50+s/2}H${50+b/2}V100H${50-b/2}V${50+s/2}H17V88Z`,
      { turn, aspect: turn ? .46 : 2.15, params: [labelParams[0], labelParams[2]], keywords: '双向箭头标注' })
  add('quadArrowCallout', '四向箭头标注', ({ shaft: s }) => {
    const l = 50 - s / 2, r = 100 - l
    return `M50 0L66 15H${r}V27H73V${l}H85V34L100 50L85 66V${r}H73V73H${r}V85H66L50 100L34 85H${l}V73H27V${r}H15V66L0 50L15 34V${l}H27V27H${l}V15H34Z`
  }, { params: [param('shaft', '箭身宽度 %', 4, 27, 13)], keywords: '四通箭头标注' })
}

function turningArrows(add, param) {
  const width = param('shaft', '箭身宽度 %', 5, 36, 22)
  const length = param('tip', '箭头长度 %', 12, 42, 28)
  const elbow = ({ shaft: s, tip: t }) =>
    `M0 100V${25-s/2}H${100-t}V0L100 25L${100-t} 50V${25+s/2}H${s}V100Z`
  add('bentArrow', '直角右箭头', elbow, { params: [width, length], keywords: '折弯箭头' })
  add('bentUpArrow', '直角上箭头', ({ shaft: s, tip: t }) =>
    `M0 100V${100-s}H${75-s/2}V${t}H50L75 0L100 ${t}H${75+s/2}V100Z`,
    { params: [width, length], keywords: '上折箭头' })
  add('turnBackArrow', '折返箭头', ({ shaft: s, tip: t }) =>
    `M0 0H100V${77+s/2}H${t}V100L0 77L${t} 54V${77-s/2}H${100-s}V${s}H0Z`,
    { params: [width, length], aspect: 1.4, keywords: '返回箭头' })
  const curve = ({ shaft: s, tip: t }) =>
    `M0 100Q0 ${25-s/2} ${100-t} ${25-s/2}V0L100 25L${100-t} 50V${25+s/2}Q${s} ${25+s/2} ${s} 100Z`
  for (const [id, name, turn] of [
    ['Right', '右', 0], ['Down', '下', 90], ['Left', '左', 180], ['Up', '上', -90],
  ])
    add('curved' + id + 'Arrow', '向' + name + '弯曲箭头', curve, {
      turn, params: [width, length], keywords: '弧形箭头 转弯箭头',
    })
  add('uTurnArrow', 'U 形回转箭头', ({ shaft: s, tip: t }) => {
    const mid = (75 + s / 2) / 2
    return `M0 100V${mid}A${mid} ${mid} 0 0 1 ${2*mid} ${mid}V${100-t}H100L75 100L50 ${100-t}H${75-s/2}V${mid}A${mid-s} ${mid-s} 0 0 0 ${s} ${mid}V100Z`
  }, { params: [width, length], keywords: '掉头箭头 转向 复原' })
  add('swooshArrow', '飞跃箭头', ({ tip: t }) =>
    `M0 100Q13 17 ${100-t} 15V0L100 28L${100-t} 59V42Q33 39 0 100Z`,
    { params: [length], aspect: 1.5, keywords: '弯曲箭头 上升' })
  add('rightAngleArrow', '转角双向箭头', ({ shaft: s }) =>
    `M0 25L25 0V${25-s/2}H${75+s/2}V74H100L75 100L50 74H${75-s/2}V${25+s/2}H25V50Z`,
    { params: [width], keywords: '左下箭头' })

  // Circular outlines follow concentric arcs. Both heads are tangent to
  // the centerline and the inner radius remains positive at all settings.
  const circularWidth = [param('shaft', '箭身宽度 %', 4, 26, 16)]
  for (const [id, name, reverse, both] of [
    ['circularArrow', '顺时针环形箭头', false, false],
    ['leftCircularArrow', '逆时针环形箭头', true, false],
    ['doubleCircularArrow', '双向环形箭头', false, true],
  ]) {
    add(id, name, ({ shaft: s }) => {
      const outer = 34 + s / 2, inner = 34 - s / 2
      const top = reverse ? '' : 'V0L75 16L50 32'
      const right = reverse || both ? 'H68L84 25L100 50' : ''
      return `M${50+outer} 50A${outer} ${outer} 0 1 1 50 ${50-outer}${top}V${50-inner}A${inner} ${inner} 0 1 0 ${50+inner} 50${right}Z`
    }, { params: circularWidth, keywords: '圆形箭头 循环箭头 旋转' })
  }
  add('cycleArrows', '循环双箭头', ({ shaft: s }) => {
    const a = 34 + s / 2, b = 34 - s / 2
    // Trim both tails along the 3:4 radial so neither arrow covers the other.
    return `M${50-.8*a} ${50-.6*a}A${a} ${a} 0 0 1 ${50+a} 50H100L84 69L68 50H${50+b}A${b} ${b} 0 0 0 ${50-.8*b} ${50-.6*b}Z` +
      `M${50+.8*a} ${50+.6*a}A${a} ${a} 0 0 1 ${50-a} 50H0L16 31L32 50H${50-b}A${b} ${b} 0 0 0 ${50+.8*b} ${50+.6*b}Z`
  }, { params: circularWidth, keywords: '环形箭头 循环箭头 刷新' })
}

export function addArrows(add, param) {
  connectors(add, param)
  blockArrows(add, param)
  turningArrows(add, param)
}
