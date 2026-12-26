// Physics diagrams use the same compact, normalized paths as the gallery.
// Named terminals are also the anchors used by ordinary connectors.
export function addPhysics(add, param, circle) {
  let topic
  function symbol(id, name, aspect, body, keywords = '', options = {}) {
    add('phy' + id, name, body, { category: '物理', topic, aspect, keywords, strokeOnly: true, ...options })
  }
  const repeat = (count, path) => Array.from({ length: count }, (_, i) => path(i)).join('')
  const round = (n) => Math.round(n * 100) / 100
  const point = (x, y) => round(x) + ' ' + round(y)
  function vector(x, y, u, v, length = 10) {
    const scale = length / Math.hypot(u - x, v - y)
    const dx = (u - x) * scale, dy = (v - y) * scale
    return 'M' + point(x, y) + 'L' + point(u, v) +
      'm' + point(-dx + dy * 0.48, -dy - dx * 0.48) + 'L' + point(u, v) +
      'l' + point(-dx - dy * 0.48, -dy + dx * 0.48)
  }
  const hatch = (n) => repeat(n, (i) => 'M' + point((i + 1) * 100 / n, 0) + 'l' + point(-90 / n, 100))
  const solid = { strokeOnly: false }
  const block = 'M0 0H100V100H0Z'
  const disc = circle(50, 50, 50)
  const ports = [['w', 0, 50], ['e', 100, 50]]

  topic = '力学'
  symbol('Block', '滑块', 1.55, block, '木块 物块 质点', solid)
  symbol('Ball', '小球', 1, disc, '球体 质点', { ...solid, detail: circle(50, 50, 2) })
  symbol('Ramp', '斜面', 1.8, 'M0 100L100 0V100Z', '倾斜 直角三角形', {
    ...solid, detail: 'M20 80Q25 88 25 100M92 100V86H100',
    ports: [['w', 0, 100], ['e', 100, 100], ['n', 100, 0], ['nw', 50, 50]],
  })
  symbol('Ground', '粗糙面', 7, ({ bars }) => 'M0 0H100' + hatch(bars), '地面 水平面 粗糙 支撑', {
    params: [param('bars', '斜线数', 3, 24, 10)], iconAspect: 3, iconParams: { bars: 6 },
  })
  symbol('Spring', '弹簧', 3.8, ({ coils }) => 'M0 50H12' +
    repeat(coils, (i) => {
      const step = 76 / coils
      return 'L' + point(12 + (i + .25) * step, 0) + 'L' + point(12 + (i + .75) * step, 100)
    }) + 'L88 50H100', '弹力 胡克定律 振子', {
    params: [param('coils', '圈数', 3, 16, 7)], ports, iconAspect: 2.5, iconParams: { coils: 4 },
  })
  symbol('Pulley', '定滑轮', .78, 'M20 0H80M50 0V22M9 54V100M91 54V100' +
    'M9 54A41 32 0 1 1 91 54A41 32 0 1 1 9 54ZM43 54a7 5 0 1 0 14 0a7 5 0 1 0-14 0Z',
    '滑轮 绳子', { ports: [['n', 50, 0], ['sw', 9, 100], ['se', 91, 100], ['s', 50, 54]] })
  symbol('MovingPulley', '动滑轮', .78, 'M9 0V48M91 0V48M50 48V88C50 105 70 102 70 88' +
    'M9 48A41 32 0 1 1 91 48A41 32 0 1 1 9 48ZM43 48a7 5 0 1 0 14 0a7 5 0 1 0-14 0Z',
    '滑轮 绳子', { ports: [['nw', 9, 0], ['ne', 91, 0], ['s', 58, 99]] })
  symbol('Conveyor', '传送带', 3.5, 'M14 0H86A14 50 0 0 1 86 100H14A14 50 0 0 1 14 0ZM14 0A14 50 0 0 1 14 100M86 0A14 50 0 0 0 86 100' +
    'M10 50h8m-4 -14v28M82 50h8m-4 -14v28M39 50H61M56 34L61 50L56 66', '皮带 滚轮 摩擦')
  symbol('Pendulum', '单摆', .65, 'M0 0H75M35 0L82 78M35 7v9m0 8v9m0 8v9m0 8v9m0 8v9M35 33Q45 33 54 29' +
    'M68 89a16 10.5 0 1 0 32 0a16 10.5 0 1 0-32 0Z', '摆球 细线 振动')
  symbol('Lever', '杠杆', 4, ({ pivot: p }) => 'M0 0H100M' + p + ' 0l-10 86h20Z M' + (p - 14) + ' 100h28',
    '支点 力矩 平衡', { params: [param('pivot', '支点位置 %', 14, 86, 42)], iconAspect: 2.5 })
  symbol('Cart', '小车', 1.85, 'M0 0H100V60H0Z', '木板 运动 速度 实验', {
    ...solid, detail: 'M11 80a11 20 0 1 0 22 0a11 20 0 1 0-22 0M67 80a11 20 0 1 0 22 0a11 20 0 1 0-22 0',
    ports: [['w', 0, 30], ['e', 100, 30], ['n', 50, 0], ['s', 50, 60]],
  })
  symbol('Track', '圆弧轨道', 1, 'M0 0A100 100 0 0 0 100 100M0 0h9m7 0h9m7 0h9m7 0h9m7 0h9m7 0h9m7 0h4' +
    'M100 0v9m0 7v9m0 7v9m0 7v9m0 7v9m0 7v9m0 7v4M85 0V15H100', '四分之一圆 轨道 圆周')

  topic = '受力分析'
  const dashes = repeat(6, (i) => 'M' + (5 + i * 15) + ' 5h8M95 ' + (5 + i * 15) + 'v8')
  symbol('Force', '力矢量', 1, circle(6, 94, 5) + vector(6, 94, 100, 0, 17),
    '力的示意图 方向 速度 位移', { ports: [['sw', 6, 94], ['ne', 100, 0]] })
  symbol('Components', '正交分解', 1.35, vector(3, 97, 3, 5) + vector(3, 97, 95, 97) +
    vector(3, 97, 95, 5, 13) + dashes, '力的分解 水平 竖直 分力 矢量')
  symbol('Resultant', '合成矢量', 1.45, vector(0, 96, 65, 96) + vector(0, 96, 34, 4) +
    vector(0, 96, 99, 4, 13) + repeat(5, (i) => 'M' + point(65 + 6.8 * i, 96 - 18.4 * i) +
      'l3.4 -9.2M' + point(34 + 13 * i, 4) + 'h7'), '力的合成 平行四边形 合力')
  symbol('ForceBalance', '平衡力', 1, circle(50, 50, 5) + vector(50, 50, 50, 0) + vector(50, 50, 50, 100) +
    vector(50, 50, 0, 50) + vector(50, 50, 100, 50), '受力图 四力 质点 水平竖直')
  symbol('Weight', '重力', .45, 'M0 0H100V38H0Z', '重心 竖直向下', {
    ...solid, detail: 'M46 19H54M50 19V100M36 87L50 100L64 87',
    ports: [['n', 50, 0], ['s', 50, 100], ['w', 0, 19], ['e', 100, 19]],
  })
  symbol('Angle', '夹角标记', 1, ({ degrees }) => {
    const a = degrees * Math.PI / 180
    const at = (radius) => point(radius * Math.cos(a), 100 - radius * Math.sin(a))
    return 'M100 100H0L' + at(100) + 'M40 100A40 40 0 0 0 ' + at(40)
  }, '角度 力的夹角', { params: [param('degrees', '夹角 °', 10, 90, 45)], equalScale: true })

  topic = '电学'
  const circuit = (id, name, aspect, body, keywords, extra) =>
    symbol(id, name, aspect, body, keywords, { ports, ...extra })
  circuit('Cell', '电源', 1.8, 'M0 50H44M44 0V100M56 23V77M56 50H100M22 17H36M29 5V29M66 17H80',
    '电池 直流 正负极')
  circuit('Battery', '电池组', 2, 'M0 50H27M27 0V100M36 23V77M47 0V100M56 23V77M67 0V100M76 23V77M76 50H100',
    '串联 直流电源')
  const meter = 'M0 50H22M78 50H100M22 50A28 50 0 1 0 78 50A28 50 0 1 0 22 50Z'
  circuit('AC', '交流电源', 1.78, meter + 'M31 50C37 20 44 20 50 50S63 80 69 50', '交变 电流 正弦')
  const contacts = 'M0 50H18M82 50H100M18 50a5 12 0 1 1 10 0a5 12 0 1 1-10 0ZM72 50a5 12 0 1 1 10 0a5 12 0 1 1-10 0Z'
  circuit('OpenSwitch', '断开开关', 2.4, contacts + 'M27 44L70 0', '断路 电键')
  circuit('ClosedSwitch', '闭合开关', 2.4, contacts + 'M28 50H72', '通路 电键')
  const resistor = 'M0 50H22V16H78V84H22V50M78 50H100'
  circuit('Resistor', '定值电阻', 3.2, resistor, '欧姆 电路 用电器', { iconAspect: 2.3 })
  circuit('Rheostat', '滑动变阻器', 2.4, ({ slider: x }) =>
    'M0 70H15V44H85V96H15V70M85 70H100M50 0V12H' + x + 'V44m-4 -13l4 13 4 -13', '电阻 滑片 分压 限流', {
    params: [param('slider', '滑片位置 %', 15, 85, 60)],
    ports: [['w', 0, 70], ['e', 100, 70], ['n', 50, 0]],
  })
  circuit('Variable', '可变电阻', 2.3, 'M0 50H20V25H80V75H20V50M80 50H100M33 100L67 0M56 11L67 0L66 24',
    '阻值 变阻器 调节')
  circuit('Bulb', '小灯泡', 1.78, meter + 'M30.2 14.65L69.8 85.35M69.8 14.65L30.2 85.35', '灯丝 电灯')
  for (const [id, name, letter, path] of [
    ['Ammeter', '电流表', 'A', 'M39 72L50 26L61 72M43 57H57'],
    ['Voltmeter', '电压表', 'V', 'M39 28L50 74L61 28'],
    ['Galvanometer', '灵敏电流计', 'G', 'M60 34C44 10 30 52 45 70Q54 78 61 65V51H51'],
    ['Motor', '电动机', 'M', 'M37 72V28L50 57L63 28V72'],
  ]) circuit(id, name, 1.78, meter + path, letter + ' 电表 测量')
  circuit('Capacitor', '电容器', 1.9, 'M0 50H43M43 0V100M57 0V100M57 50H100', '电容 平行板')
  circuit('Inductor', '电感线圈', 3, 'M0 50H14' + repeat(4, () => 'a9 38 0 0 1 18 0') + 'H100',
    '电感器 线圈 电磁感应')
  const diode = 'M0 50H32V13L66 50L32 87V50M66 13V87M66 50H100'
  circuit('Diode', '二极管', 1.9, diode, '半导体 单向导电')
  circuit('LED', '发光二极管', 1.7, 'M0 50H26V22L56 50L26 78V50M56 22V78M56 50H100' +
    vector(58, 23, 73, 1, 8) + vector(69, 32, 84, 10, 8), 'LED 半导体 光源')
  circuit('GroundWire', '接地', 1, 'M50 0V55M0 55H100M16 77H84M33 99H67', '地线 大地 安全', {
    ports: [['n', 50, 0]],
  })

  topic = '电磁学'
  const plus = 'M25 50H75M50 25V75'
  const cross = 'M25 25L75 75M75 25L25 75'
  symbol('Positive', '正电荷', 1, disc + plus, '带电粒子 质子 电场')
  symbol('Negative', '负电荷', 1, disc + 'M25 50H75', '带电粒子 电子 电场')
  symbol('FieldOut', '垂直向外', 1, disc + circle(50, 50, 6), '磁场 电流 出纸面')
  symbol('FieldIn', '垂直向里', 1, disc + cross, '磁场 电流 入纸面')
  const density = param('density', '场线数', 3, 9, 5)
  symbol('UniformField', '匀强电场', 1.45, ({ density: n }) => repeat(n, (i) => {
    const y = i * 88 / (n - 1) + 6
    return vector(0, y, 62, y, 9) + 'M' + point(62, y) + 'H100'
  }), '电场线 平行 均匀', { params: [density] })
  const lattice = (outward) => ({ rows }) => repeat(rows * rows, (i) => {
    const x = 10 + (i % rows) * 80 / (rows - 1), y = 10 + Math.floor(i / rows) * 80 / (rows - 1)
    const s = 20 / rows
    return outward ? circle(x, y, s) + circle(x, y, s / 6)
      : 'M' + point(x - s, y - s) + 'L' + point(x + s, y + s) + 'M' + point(x - s, y + s) + 'L' + point(x + s, y - s)
  })
  for (const outward of [true, false])
    symbol(outward ? 'MagneticOut' : 'MagneticIn', outward ? '向外磁场' : '向里磁场', 1, lattice(outward),
      '匀强磁场 垂直 纸面', { params: [param('rows', '每行个数', 2, 7, 3)] })
  function radial(positive) {
    return ({ rays }) => circle(50, 50, 12) + 'M44 50H56' + (positive ? 'M50 44V56' : '') +
      repeat(rays, (i) => {
        const t = 2 * Math.PI * i / rays
        const c = Math.cos(t), s = Math.sin(t)
        const start = positive ? 16 : 50
        const end = positive ? 50 : 16
        return vector(50 + start * c, 50 + start * s, 50 + 32 * c, 50 + 32 * s, 7) +
          'M' + point(50 + 32 * c, 50 + 32 * s) + 'L' + point(50 + end * c, 50 + end * s)
      })
  }
  for (const positive of [true, false])
    symbol(positive ? 'RadialOut' : 'RadialIn', positive ? '正电场线' : '负电场线', 1, radial(positive),
      '点电荷 辐射 电场线', { params: [param('rays', '场线数', 4, 20, 8)] })
  symbol('Magnet', '条形磁铁', 3.2, block, 'N S 磁极 磁场', {
    ...solid, detail: 'M50 0V100M17 78V22L33 78V22M83 30C75 6 58 38 74 49S81 92 66 68',
  })
  symbol('Plates', '平行极板', 1.45, 'M0 0H100M0 100H100' +
    repeat(5, (i) => 'M' + (6 + i * 20) + ' 13h8m-4 -6v12M' + (6 + i * 20) + ' 87h8') +
    repeat(4, (i) => vector(20 + 20 * i, 23, 20 + 20 * i, 76)), '电容器 匀强电场 电场线')
  symbol('CircularField', '环形磁场', 1, circle(50, 50, 10) + circle(50, 50, 2) +
    circle(50, 50, 30) + circle(50, 50, 44) + 'M60 14L50 20L60 26M40 88L50 94L40 100',
    '电流 磁感线 直导线 右手定则')

  topic = '光学'
  symbol('Mirror', '平面镜', 1 / 6, 'M0 0V100' + repeat(8, (i) => 'M0 ' + (i * 12.5 + 12.5) + 'l100 -11'),
    '平面镜面 反射', { iconAspect: 1 / 3 })
  symbol('ConvexLens', '凸透镜', .36, 'M50 0C117 23 117 77 50 100C-17 77-17 23 50 0Z',
    '会聚 光心 折射 透镜', { ...solid, ports })
  symbol('ConcaveLens', '凹透镜', .45, 'M0 0H100Q45 50 100 100H0Q55 50 0 0Z',
    '发散 光心 折射 透镜', { ...solid, ports: [['n', 50, 0], ['s', 50, 100], ['w', 27.5, 50], ['e', 72.5, 50]] })
  symbol('Ray', '光线', 3, vector(0, 50, 58, 50, 13) + 'M58 50H100', '光路 入射光线 反射光线 传播方向', { ports })
  const normal = repeat(7, (i) => 'M50 ' + i * 15 + 'v9')
  symbol('Reflection', '反射光路', 1.45, 'M0 94H100M6 0L50 94L94 0' + normal +
    vector(6, 0, 28, 47) + vector(50, 94, 72, 47), '平面镜 法线 入射角 反射角')
  symbol('Refraction', '折射光路', 1, 'M0 50H100M5 0L50 50L76 100' + normal +
    vector(5, 0, 27.5, 25) + vector(50, 50, 63, 75), '介质 法线 入射角 折射角')

  topic = '波动'
  function wave({ cycles }, amplitude = 49, offset = 0) {
    const n = cycles * 40
    return repeat(n + 1, (i) => (i ? 'L' : 'M') +
      point(100 * i / n, 50 - amplitude * Math.sin(i * Math.PI / 20 + offset)))
  }
  const cycles = param('cycles', '波数', 1, 5, 2)
  symbol('Wave', '横波', 2.6, wave, '简谐波 波形 正弦 波峰 波谷', { params: [cycles], ports })
  symbol('Longitudinal', '纵波', 3.6, ({ cycles, samples = 14 }) => {
    const n = samples * cycles
    return repeat(n + 1, (i) => 'M' + point(100 * i / n - 9 * Math.sin(i * Math.PI * 2 / samples) / cycles, 0) + 'V100')
  }, '疏密波 声波', { params: [cycles], iconParams: { samples: 6 }, iconStroke: 4, iconAspect: 2.1 })
  symbol('Standing', '驻波', 2.6, (p) => wave(p) + wave(p, -49), '波腹 波节 干涉', { params: [cycles], ports })
  symbol('Wavelength', '波长', 2.35, 'M0 5V95M100 5V95M0 50H100M7 38L0 50L7 62M93 38L100 50L93 62',
    '标距 周期 距离 λ', { ports })
  symbol('Vibration', '振动方向', .45, 'M50 0V100M20 15L50 0L80 15M20 85L50 100L80 85',
    '振幅 质点 上下振动')
  symbol('Wavefront', '波面', 1, ({ fronts }) => repeat(fronts, (i) => circle(50, 50, 50 * (i + 1) / fronts)),
    '点波源 波纹 同心圆 波前 衍射', { params: [param('fronts', '波面数', 2, 8, 4)] })
}
