// Outlines and interior details share 100 × 100 coordinates with the thumbnails.
export function addDecorations(add, param, radial, ringPath) {
  const banner = (type, name, body, options) =>
    add(type, name, body, { category: '星与旗帜', ...options })
  const note = (type, name, body, options) =>
    add(type, name, body, { category: '标注', aspect: 1.5, ...options })
  const symbol = (type, name, body, options) =>
    add(type, name, body, { category: '符号与图示', ...options })

  const stars = { 4: '四', 6: '六', 7: '七', 8: '八', 10: '十', 12: '十二', 16: '十六', 24: '二十四', 32: '三十二' }
  for (const [number, label] of Object.entries(stars)) {
    const n = Number(number)
    const inner = n === 4 ? 28 : n < 8 ? 53 : n < 12 ? 62 : n < 24 ? 72 : 82
    banner('star' + n, label + '角星', ({ inner }) => radial(n, [1, inner / 100]), {
      keywords: `${n}角星 多角星 星形 星星`,
      params: [param('inner', '内径 %', 5, Math.floor(100 * Math.cos(Math.PI / n)), inner)],
    })
  }
  banner('sparkle', '星芒', 'M50 0Q55 45 100 50Q55 55 50 100Q45 55 0 50Q45 45 50 0Z')
  banner('twinkles', '闪亮星群',
    'M37 23Q42 56 73 61Q42 66 37 100Q32 66 0 61Q32 56 37 23ZM80 0Q83 17 100 20Q83 23 80 40Q77 23 60 20Q77 17 80 0Z')
  banner('burst', '爆炸形', 'M0 11L30 25L34 0L51 22L82 4L72 34L100 37L78 56L99 86L66 76L62 100L43 80L13 97L23 67L0 62L19 43Z', {
    keywords: '爆炸星 爆炸框',
  })
  banner('flashBurst', '闪光爆炸形', radial(6, [1, .58, .81, .56, .74, .49]), {
    keywords: '爆炸星 爆炸框',
  })
  banner('seal', '锯齿印章', radial(20, [1, .87], .5), {
    detail: ringPath(50, 50, 36), keywords: '徽章 圆章',
  })
  const swallow = [param('inset', '缩进 %', 2, 45, 16)]
  banner('splitBanner', '双燕尾横幅', ({ inset: d }) => `M0 0H100L${100-d} 50L100 100H0L${d} 50Z`, {
    aspect: 3, params: swallow, keywords: '旗帜 丝带',
  })
  banner('bookmark', '书签旗', ({ inset: d }) => `M0 0H100V100L50 ${100-d}L0 100Z`, {
    aspect: .64, params: swallow,
  })
  banner('pennant', '三角旗', 'M0 0L100 28L6 58V100H0Z', { keywords: '旗子' })
  banner('flyingFlag', '飘扬旗帜', 'M0 9Q25 -8 49 8T100 7V68Q76 84 50 69T6 69V100H0Z', {
    detail: 'M6 5V69', keywords: '旗子',
  })
  banner('hangingBanner', '吊旗', 'M0 0H100V73L50 100L0 73Z', {
    detail: 'M0 12H100', aspect: .8, keywords: '锦旗',
  })

  const ribbon = 'M16 0H84V30H100L92 65L100 100H74V70H26V100H0L8 65L0 30H16Z'
  const folds = 'M16 30V70H26M16 70L26 100M84 30V70H74M84 70L74 100'
  const arch = 'M16 18Q50 -18 84 18V42L100 26L94 65L100 86L74 100V66Q50 48 26 66V100L0 86L6 65L0 26L16 42Z'
  const archFolds = 'M16 42V76L26 66M16 76L26 100M84 42V76L74 66M84 76L74 100'
  for (const [dir, name, turn] of [['Up', '上', 0], ['Down', '下', 180]]) {
    banner('ribbon' + dir, name + '凸带形', ribbon, {
      aspect: 2.8, detail: folds, turn, keywords: '飘带 绶带 横幅',
    })
    banner('archRibbon' + dir, name + '弧形带', arch, {
      aspect: 2.65, detail: archFolds, turn, keywords: '飘带 绶带 弯曲横幅',
    })
  }
  banner('foldBanner', '折叠飘带', 'M0 26L24 0V26H76V0L100 26V74L76 100V74H24V100L0 74Z', {
    detail: 'M0 26L24 50V74M100 26L76 50V74', aspect: 2.8, keywords: '绶带 横幅',
  })
  const scroll = 'M9 0H90A10 10 0 0 1 100 10V20H90V90A10 10 0 0 1 80 100H10A10 10 0 0 1 0 90V80H9Z'
  const scrollLines = 'M9 80H80V10A10 10 0 0 1 90 0M80 10H90V20M80 80A10 10 0 0 1 80 100A10 10 0 0 1 70 90H80'
  banner('verticalScroll', '竖卷轴', scroll, { aspect: .8, detail: scrollLines, keywords: '证书' })
  banner('horizontalScroll', '横卷轴', scroll, { aspect: 1.55, turn: 90, detail: scrollLines, keywords: '证书' })
  // Opposite curves share control points offset by a constant height.
  for (const count of [1, 2]) {
    banner(count === 1 ? 'wave' : 'doubleWave', count === 1 ? '波形' : '双波形',
      ({ depth: d }) => {
        const wave = (x, y) => `q${x} ${y} ${2*x} 0t${2*x} 0`.repeat(count)
        return `M0 ${d}${wave(25/count, -2*d)}V${100-d}${wave(-25/count, 2*d)}Z`
      },
      { aspect: 2, params: [param('depth', '波幅 %', 1, 35, 15)], keywords: '波浪 旗帜' },
    )
  }

  const tail = param('tail', '尾尖位置 %', 0, 100, 18)
  const tailHeight = param('tailHeight', '尾部高度 %', 5, 50, 26)
  note('squareNote', '直角矩形标注', ({ tail: x, tailHeight: h }) => {
    const y = 100 - h
    return `M0 0H100V${y}H${x/2+34}L${x} 100L${x/2+16} ${y}H0Z`
  }, { params: [tail, tailHeight], keywords: '对话框 气泡' })
  note('pillNote', '胶囊标注', ({ tail }) =>
    `M23 0H77A23 37 0 0 1 77 74H${tail/3+41}L${tail} 100L${tail/3+25} 74H23A23 37 0 0 1 23 0Z`,
    { params: [tail], keywords: '气泡 圆角 对话框' })
  note('speechNote', '对话气泡', 'M14 0H86Q100 0 100 18V57Q100 75 86 75H44Q35 92 10 100Q22 86 20 75H14Q0 75 0 57V18Q0 0 14 0Z', {
    detail: 'M21 26H79M21 49H61', keywords: '对话框 聊天',
  })
  const cloud = 'M20 63C3 69 -7 41 6 31C1 17 16 6 27 12C35 -4 57 -3 63 9C75 1 92 12 90 23C105 24 101 50 92 52C94 65 73 74 66 66C57 80 33 80 30 67Q23 69 20 63Z'
  note('cloudNote', '云形标注', cloud + ringPath(21, 81, 7) + ringPath(9, 96, 4), {
    aspect: 1.16, keywords: '云朵 气泡 想法 思考',
  })
  note('thoughtNote', '思绪气泡', 'M0 35A50 35 0 1 0 100 35A50 35 0 1 0 0 35Z' +
    ringPath(65, 80, 8) + ringPath(79, 96, 4), { aspect: 1.2, keywords: '椭圆 思考' })
  note('shoutNote', '喊话标注', 'M0 15L19 21L23 0L39 14L52 1L63 15L85 1L83 21L100 15L91 37L100 58L82 54L83 76L60 62L50 76L37 65L11 100L19 62L0 71L9 43Z', {
    keywords: '爆炸 对话框 漫画',
  })
  note('sideNote', '侧边气泡', ({ tail }) =>
    `M27 0H90Q100 0 100 13V87Q100 100 90 100H27Q17 100 17 87V${tail/2+34}L0 ${tail}L17 ${tail/2+16}V13Q17 0 27 0Z`,
    { params: [tail], keywords: '左侧 对话框' })
  note('labelTag', '吊牌标签', 'M0 50L27 0H100V100H27Z' + ringPath(23, 50, 6, 0), {
    aspect: 1.85, keywords: '价格 签条',
  })
  note('pinNote', '定位标记', 'M50 100C38 88 0 62 0 37A50 37 0 0 1 100 37C100 62 62 88 50 100Z' +
    'M30 37A20 15 0 1 0 70 37A20 15 0 1 0 30 37Z', { aspect: .75, keywords: '地图 图钉 地标' })
  note('lineLabel', '水平引线标注', 'M35 0H100V100H35Z', {
    aspect: 2, detail: ({ edge }) => `M0 ${edge}H35`, params: [param('edge', '引线位置 %', 0, 100, 50)],
  })
  note('ovalLeader', '椭圆引线标注', 'M25 35A37.5 35 0 1 0 100 35A37.5 35 0 1 0 25 35Z', {
    detail: 'M0 100L36 60', keywords: '线形 气泡',
  })

  // The leader is a separate stroke, so changing the fill never closes its bends.
  const leaders = [
    ['Straight', '斜线', (y) => `M0 100L32 ${y}`],
    ['Elbow', '折线', (y) => `M0 100L16 ${y}H32`],
    ['Step', '直角折线', (y) => `M0 100H16V${y}H32`],
    ['Curve', '曲线', (y) => `M0 100Q24 100 18 ${(100+y)/2}T32 ${y}`],
  ]
  for (const [key, title, line] of leaders) {
    for (const accent of [false, true]) {
      note('leader' + key + (accent ? 'Bar' : ''), (accent ? '带强调线的' : '') + title + '标注',
        'M32 0H100V74H32Z', {
          params: [param('edge', '引线位置 %', 0, 100, 42)],
          detail: ({ edge }) => line(edge * .74) + (accent ? 'M40 0V74' : ''),
          keywords: '引线 边框 线形',
        })
    }
  }

  const circle = ringPath(50, 50, 50)
  for (const teeth of [6, 9, 12]) {
    symbol('gear' + teeth, '齿轮（' + teeth + ' 齿）',
      ({ bore }) => radial(teeth, [1, 1, .76, .76], -.5) + ringPath(50, 50, bore, 0),
      { params: [param('bore', '轴孔半径 %', 4, 30, 16)], keywords: '设置 传动 机械' })
  }
  const square = 'M0 0H100V100H0Z'
  symbol('chartPlus', '十字分区图', square, { detail: 'M50 0V100M0 50H100' })
  symbol('chartX', '对角分区图', square, { detail: 'M0 0L100 100M0 100L100 0' })
  symbol('chartStar', '六分区图', square, { detail: 'M50 0V100M0 15L100 85M0 85L100 15' })
  symbol('pieChart', '分离饼图',
    'M45 10A45 45 0 1 0 90 55H45ZM55 0A45 45 0 0 1 100 45H55Z', { keywords: '统计 图表' })
  symbol('columnChart', '柱状图', 'M0 100V60H26V100ZM37 100V0H63V100ZM74 100V26H100V100Z', {
    keywords: '统计 图表 柱形图', aspect: 1.25,
  })
  symbol('areaChart', '面积图', 'M0 100V66L29 31L54 54L100 0V100Z', {
    keywords: '统计 图表 趋势', aspect: 1.5,
  })
  symbol('funnel', '漏斗', 'M0 14A50 14 0 0 1 100 14L62 67V91L38 100V67Z', {
    detail: 'M0 14A50 14 0 0 0 100 14', keywords: '筛选 过滤',
  })
  symbol('layerStack', '叠层', 'M0 26L50 0L100 26L77 38L100 50L77 62L100 74L50 100L0 74L23 62L0 50L23 38Z', {
    detail: 'M23 38L50 52L77 38M23 62L50 76L77 62', keywords: '图层 堆叠',
  })
  symbol('checkMark', '对勾', 'M0 56L12 42L37 67L88 0L100 12L39 100Z', { keywords: '勾选 正确 完成 √', aspect: 1.18 })
  symbol('warningSign', '警告', 'M50 0L100 100H0ZM45 36L47 67H53L55 36Z' + ringPath(50, 81, 5, 0), {
    keywords: '注意 三角 感叹号', aspect: 1.12,
  })
  symbol('pointer', '鼠标指针', 'M0 0L100 58L55 61L81 93L61 100L36 68L0 93Z', {
    aspect: .73, keywords: '光标 选择',
  })
  symbol('profile', '人物头像', ringPath(50, 23, 23) + 'M0 100C0 40 100 40 100 100Z', {
    aspect: .9, keywords: '用户 个人 人像',
  })
  symbol('house', '房屋', 'M0 43L50 0L100 43H90V100H63V64H37V100H10V43Z', { keywords: '家 主页 房子' })
  symbol('clockFace', '时钟', circle, { detail: 'M50 15V50L74 64', keywords: '时间 钟表' })
  symbol('hourglass', '沙漏', 'M0 0H100V8H91C91 40 60 39 60 50S91 60 91 92H100V100H0V92H9C9 60 40 61 40 50S9 40 9 8H0Z', {
    detail: 'M9 8H91M9 92H91M22 24H78M22 88L50 72L78 88', aspect: .76, keywords: '时间 计时',
  })
  symbol('lampBulb', '灯泡', 'M27 76C27 60 0 56 0 32C0 -10.66 100 -10.66 100 32C100 56 73 60 73 76ZM27 84H73V92H27ZM38 96H62L56 100H44Z', {
    detail: 'M43 76V57L30 40L50 48L70 40L57 57V76', aspect: .7, keywords: '灵感 创意',
  })
  symbol('shieldBadge', '盾牌', 'M50 0Q72 15 100 15V42Q100 79 50 100Q0 79 0 42V15Q28 15 50 0Z', {
    detail: 'M50 0V100', aspect: .86, keywords: '安全 保护',
  })
  symbol('mailEnvelope', '信封', square, { detail: 'M0 0L50 58L100 0M0 100L42 49M100 100L58 49', aspect: 1.5, keywords: '邮件 消息' })
  symbol('folderTab', '文件夹', 'M0 0H38L51 17H100V100H0Z', { detail: 'M0 31H100', aspect: 1.29 })
  symbol('openBook', '书本', 'M0 0Q34 0 50 15Q66 0 100 0V85Q66 85 50 100Q34 85 0 85Z', {
    detail: 'M50 15V100M10 24Q30 24 40 33M60 33Q70 24 90 24', aspect: 1.3, keywords: '书籍 阅读',
  })
  symbol('padlock', '挂锁', 'M0 37H14V27A36 27 0 0 1 86 27V37H100V100H0ZM28 37H72V27A22 16 0 0 0 28 27Z', {
    detail: ringPath(50, 62, 8) + 'M50 70V83', aspect: .8, keywords: '安全 加密 锁定',
  })
  symbol('magnetLens', '放大镜', 'M68 55L100 87L87 100L55 68A36 36 0 1 1 68 55Z' + ringPath(36, 36, 24, 0), {
    keywords: '搜索 查找',
  })
  symbol('medal', '奖牌', ringPath(50, 34, 34) + 'M20 59L0 94L23 89L35 100L47 74ZM80 59L100 94L77 89L65 100L53 74Z', {
    detail: ringPath(50, 34, 23), keywords: '勋章 荣誉',
  })
}
