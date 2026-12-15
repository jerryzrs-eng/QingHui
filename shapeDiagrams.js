// Diagram symbols use the same normalized outlines for drawing and previews.
export function addDiagrams(add, param, radial, ringPath) {
  const rect = 'M0 0H100V100H0Z'
  const disc = ringPath(50, 50, 50)
  const flow = (type, name, path, options) =>
    add('flow' + type, name, path, { category: '流程图', aspect: 1.6, ...options })
  const inset = [param('inset', '分隔线位置 %', 5, 40, 15)]
  const slope = [param('slope', '斜边高度 %', 5, 80, 30)]
  const depth = [param('depth', '弧面宽度 %', 5, 45, 18)]
  flow('Terminator', '开始或结束', 'M25 0H75A25 50 0 0 1 75 100H25A25 50 0 0 1 25 0Z', {
    aspect: 2, keywords: '起始 终止 终结符 圆角 胶囊',
  })
  flow('Predefined', '预定义过程', rect, {
    params: inset, detail: ({ inset: a }) => `M${a} 0V100M${100 - a} 0V100`, keywords: '子程序 子流程',
  })
  flow('Storage', '内部存储', rect, {
    params: inset, detail: ({ inset: a }) => `M${a} 0V100M0 ${a}H100`, keywords: '内存',
  })
  flow('Documents', '多文档', 'M0 22H10V11H20V0H100V68L90 73V79L80 84V90C54 58 26 122 0 90Z', {
    detail: 'M10 22H80V84M20 11H90V73', aspect: 1.3, keywords: '多页文件',
  })
  flow('ManualInput', '手动输入', ({ slope: a }) => `M0 ${a}L100 0V100H0Z`, {
    params: slope, keywords: '人工输入',
  })
  flow('ManualOperation', '手动操作', ({ inset: a }) => `M0 0H100L${100 - a} 100H${a}Z`, {
    params: [param('inset', '底部缩进 %', 2, 48, 20)], keywords: '人工操作 倒梯形',
  })
  flow('Card', '卡片', ({ cut: a }) => `M0 ${a}L${a} 0H100V100H0Z`, {
    params: [param('cut', '切角大小 %', 1, 55, 24)], keywords: '穿孔卡片',
  })
  flow('Tape', '纸带', 'M0 12C33 52 67 -28 100 12V88C67 48 33 128 0 88Z', {
    keywords: '穿孔带 穿孔纸带',
  })
  flow('Sum', '汇总连接', disc, {
    aspect: 1, detail: 'M14.645 14.645L85.355 85.355M85.355 14.645L14.645 85.355', keywords: '求和 汇合',
  })
  flow('Or', '逻辑或', disc, { aspect: 1, detail: 'M0 50H100M50 0V100', keywords: '或条件 OR' })
  flow('Collate', '整理', 'M0 0H100L0 100H100Z', { aspect: 1, keywords: '校对 沙漏' })
  flow('Sort', '排序', 'M50 0L100 50L50 100L0 50Z', { detail: 'M0 50H100', aspect: 1.2, keywords: '分类' })
  flow('Merge', '合并', 'M0 0H100L50 100Z', { aspect: 1.2, keywords: '汇合 倒三角' })
  flow('Offline', '脱机存储', 'M0 0H100L50 100Z', { aspect: 1.2, detail: 'M28 56H72', keywords: '离线存储' })
  flow('StoredData', '存储数据', ({ depth: a }) =>
    `M${a} 0H100A${a} 50 0 0 0 100 100H${a}A${a} 50 0 0 1 ${a} 0Z`, {
    params: depth, keywords: '联机存储 在线存储',
  })
  flow('Delay', '延迟', 'M0 0H64A36 50 0 0 1 64 100H0Z', { aspect: 1.4, keywords: '等待' })
  flow('DirectAccess', '直接访问存储', ({ depth: a }) =>
    `M${a} 0H${100 - a}A${a} 50 0 0 1 ${100 - a} 100H${a}A${a} 50 0 0 1 ${a} 0Z`, {
    params: depth,
    detail: ({ depth: a }) => `M${100 - a} 0A${a} 50 0 0 0 ${100 - a} 100`,
    keywords: '磁鼓 横向圆柱',
  })
  flow('Sequential', '顺序访问存储', 'M50 100A50 50 0 1 1 90 80H100V100Z', {
    aspect: 1, keywords: '磁带 序列访问存储',
  })
  flow('Disk', '磁盘', 'M0 14A50 14 0 0 1 100 14V86A50 14 0 0 1 0 86Z', {
    detail: 'M0 14A50 14 0 0 0 100 14M0 30A50 14 0 0 0 100 30M0 46A50 14 0 0 0 100 46',
    aspect: 1, keywords: '数据库 磁碟',
  })
  flow('Display', '显示', 'M0 50L21 0H80A20 50 0 0 1 80 100H21Z', { keywords: '显示器 屏幕' })
  flow('OffPage', '跨页连接符', ({ depth: a }) => `M0 0H100V${100 - a}L50 100L0 ${100 - a}Z`, {
    params: [param('depth', '尖端高度 %', 5, 85, 31)], aspect: 1, keywords: '页外连接 离页连接符',
  })

  // Additional flow and business process notation.
  flow('Lane', '水平泳道', rect, {
    detail: ({ inset: a }) => `M${a} 0V100M0 50H100`, params: inset, aspect: 2.3, keywords: '跨职能流程图',
  })
  flow('Column', '垂直泳道', rect, {
    detail: ({ inset: a }) => `M0 ${a}H100M50 0V100`, params: inset, aspect: .72, keywords: '跨职能流程图',
  })
  flow('Subprocess', '折叠子流程', 'M9 0H91Q100 0 100 14V86Q100 100 91 100H9Q0 100 0 86V14Q0 0 9 0Z', {
    detail: 'M40 60H60V92H40ZM50 66V86M44 76H56', keywords: '子过程 BPMN',
  })
  const event = (type, name, detail) => flow(type, name, disc, { detail, aspect: 1, keywords: 'BPMN 事件' })
  event('Intermediate', '中间事件', ringPath(50, 50, 38))
  event('Timer', '定时事件', 'M50 5V14M95 50H86M50 95V86M5 50H14M50 25V50L68 62')
  event('Message', '消息事件', 'M22 30H78V70H22ZM22 30L50 53L78 30')
  event('Signal', '信号事件', 'M50 18L79 68H21Z')
  flow('Terminate', '终止事件', disc + ringPath(50, 50, 45, 0) + ringPath(50, 50, 26), {
    aspect: 1, keywords: 'BPMN 事件',
  })
  flow('Gateway', '并行网关', 'M50 0L100 50L50 100L0 50Z', {
    aspect: 1, detail: 'M30 50H70M50 30V70', keywords: '并行分支 BPMN',
  })
  flow('Exclusive', '排他网关', 'M50 0L100 50L50 100L0 50Z', {
    aspect: 1, detail: 'M34 34L66 66M34 66L66 34', keywords: '互斥选择 BPMN',
  })
  flow('Inclusive', '包容网关', 'M50 0L100 50L50 100L0 50Z', {
    aspect: 1, detail: ringPath(50, 50, 19), keywords: '包含分支 BPMN',
  })

  const math = (type, name, symbols, body, options) =>
    add('math' + type, name, body, { category: '公式', keywords: symbols, ...options })
  const bars = [param('thickness', '横线粗细 %', 4, 40, 26)]
  math('Minus', '减号', '− -', rect, { aspect: 4.6, iconAspect: 4.6 })
  math('Divide', '除号', '÷', ({ thickness: t }) =>
    ringPath(50, 13, 13) + ringPath(50, 87, 13) + `M0 ${50 - t / 2}H100v${t}H0Z`, {
    aspect: 1.05, params: bars,
  })
  math('Equal', '等号', '=', ({ thickness: t }) => `M0 0H100V${t}H0ZM0 100H100v-${t}H0Z`, {
    params: bars, aspect: 1.7,
  })
  math('NotEqual', '不等号', '≠ 不等于', 'M67 0H83L75 16H100V33H66.5L49.5 67H100V84H41L33 100H17L25 84H0V67H33.5L50.5 33H0V16H59Z')
  math('PlusMinus', '正负号', '± 加减', 'M40 0H60V26H100V46H60V72H40V46H0V26H40ZM0 80H100V100H0Z')
  math('Equivalent', '恒等号', '≡ 全等 等价', 'M0 0H100V18H0ZM0 41H100V59H0ZM0 82H100V100H0Z', { aspect: 1.3 })
  const wave = (y) => `M0 ${y}c34 -56 66 38 100 -17v24c-34 55 -66 -39 -100 17Z`
  math('Approx', '约等号', '≈ 近似 约等于', wave(19) + wave(75), { aspect: 1.6 })
  math('Less', '小于号', '<', 'M100 0V22L30 50L100 78V100L0 60V40Z')
  math('Greater', '大于号', '>', 'M0 0V22L70 50L0 78V100L100 60V40Z')
  const bar = 'M0 84H100V100H0Z'
  math('LessEqual', '小于等于号', '≤ <= 不大于', 'M100 0V17L30 36L100 55V72L0 44V28Z' + bar)
  math('GreaterEqual', '大于等于号', '≥ >= 不小于', 'M0 0V17L70 36L0 55V72L100 44V28Z' + bar)
  const dot = (x, y) => ringPath(x, y, 19) + ringPath(x, y, 8, 0)
  math('Percent', '百分号', '% 百分比', dot(19, 19) + dot(81, 81) + 'M77 0H94L23 100H6Z')
  math('Radical', '根号', '√ 平方根 开方', 'M0 47L18 38L31 75L47 0H100V13H56L37 100H24L12 56L4 60Z', { aspect: 1.45 })
  math('Pi', '圆周率', 'π pi', 'M0 31Q2 0 26 0H100V18H79V73Q79 87 96 79V94Q63 110 61 78V18H40Q39 82 26 100L8 93Q23 69 22 18Q13 17 12 31Z')
  math('Sigma', '求和符号', 'Σ ∑ sigma 累加', 'M0 0H100V29H85L80 16H31L67 50L31 84H80L85 71H100V100H0V86L40 50L0 14Z', { aspect: .8 })
  math('Integral', '积分符号', '∫', 'M100 4V15C72 4 67 12 65 30L57 72Q52 110 0 96V85C28 96 33 88 35 70L43 28Q48 -10 100 4Z', { aspect: .46 })
  math('Infinity', '无穷大', '∞ 无限', 'M50 33C39 10 34 0 24 0C-8 0 -8 100 24 100C34 100 39 90 50 67C61 90 66 100 76 100C108 100 108 0 76 0C66 0 61 10 50 33ZM42 50C34 68 30 77 24 77C8 77 8 23 24 23C30 23 34 32 42 50ZM58 50C66 32 70 23 76 23C92 23 92 77 76 77C70 77 66 68 58 50Z', { aspect: 1.9 })
  math('Delta', '增量符号', 'Δ 德尔塔 delta', radial(3) + 'M50 28L22 86H78Z', { aspect: 1.15 })
  math('TimesDot', '圆圈点运算符', '⊙ 圆点 点乘', disc + ringPath(50, 50, 37, 0) + ringPath(50, 50, 11))
  math('Union', '并集', '∪ 集合', 'M0 0H18V49C18 94 82 94 82 49V0H100V49C100 117 0 117 0 49Z')
  math('Intersection', '交集', '∩ 集合', 'M0 100H18V51C18 6 82 6 82 51V100H100V51C100 -17 0 -17 0 51Z')

  // Static button symbols. Keep the whole face selectable, including the icon.
  const corner = [param('round', '圆角大小 %', 0, 50, 12)]
  const face = ({ round: a }) => {
    const b = 100 - a
    return `M${a} 0H${b}Q100 0 100 ${a}V${b}Q100 100 ${b} 100H${a}Q0 100 0 ${b}V${a}Q0 0 ${a} 0Z`
  }
  const button = (type, name, detail, keywords = '') =>
    add('button' + type, name + '按钮', face, { category: '动作按钮', detail, keywords, params: corner })
  button('Previous', '上一项', 'M69 19L22 50L69 81Z', '后退 上一页 上一个')
  button('Next', '下一项', 'M31 19L78 50L31 81Z', '前进 下一页 下一个 播放')
  button('First', '第一项', 'M76 22L33 50L76 78ZM23 22V78', '起点 开始 首页 第一页')
  button('Last', '最后一项', 'M24 22L67 50L24 78ZM77 22V78', '终点 结束 末页 最后一页')
  button('Home', '主页', 'M17 45L50 17L83 45H74V79H58V58H42V79H26V45Z', '首页 房子')
  button('Return', '返回', 'M16 39L40 17V30H60C97 30 93 80 55 80H24V64H55C70 64 72 46 57 46H40V60Z', '回退 撤销')
  button('Help', '帮助', 'M30 36C29 11 69 10 69 33C69 50 50 46 50 60' + ringPath(50, 77, 4), '问号 ?')
  button('Information', '信息', ringPath(50, 25, 5) + 'M40 44H50V77M37 77H63', '说明 提示')
  button('Document', '文档', 'M28 17H57L73 34V83H28ZM57 17V34H73M39 49H62M39 64H56', '文件')
  button('Sound', '声音', 'M17 38H32L51 20V80L32 62H17ZM63 36Q76 50 63 64M73 25Q96 50 73 75', '扬声器 音量')
  button('Video', '影片', 'M16 28H59V72H16ZM59 44L84 29V71L59 56Z', '视频 电影 摄像')
  button('Pause', '暂停', 'M28 22H42V78H28ZM58 22H72V78H58Z')
  button('Stop', '停止', 'M26 26H74V74H26Z')
  button('Confirm', '确认', 'M20 49L42 71L80 30', '确定 对勾 完成')
  button('Close', '关闭', 'M27 27L73 73M27 73L73 27', '取消 叉')
  button('Menu', '菜单', 'M21 29H79M21 50H79M21 71H79', '列表')
  button('Search', '搜索', ringPath(43, 43, 23) + 'M60 60L81 81', '查找 放大镜')
  button('Download', '下载', 'M50 17V61M31 42L50 61L69 42M20 63V80H80V63', '保存 导出')
  button('Upload', '上传', 'M50 61V17M31 36L50 17L69 36M20 63V80H80V63', '导入')
  button('More', '更多', [24, 50, 76].map((x) => ringPath(x, 50, 5)).join(''), '选项 省略号')
}
