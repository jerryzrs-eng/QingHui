export function check(ok, message = '项目数据不完整或格式有误') {
  if (!ok) throw new Error(message)
}

export const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export function list(value, limit, min = 0) {
  check(Array.isArray(value) && value.length >= min && value.length <= limit)
  return value
}

export function number(value, min = -1e7, max = 1e7) {
  check(Number.isFinite(value) && value >= min && value <= max, '项目中有超出范围的数值')
  return value
}

// Masks use local coordinates in the frame at the time of erasure. A shared
// curve can be 0.001 to 1000 times as large as its parent in either direction.
export function readCuts(cuts, readRange) {
  const min = readRange ? 1e-5 : 0.01, max = readRange ? 1e10 : 1e7
  const extent = readRange ? 1.1e10 : 1e8
  let remaining = 1_000_000
  return Array.from(list(cuts, 50000), (cut) => {
    check(record(cut))
    const points = list(cut.points, remaining, 1)
    remaining -= points.length
    const result = {
      w: number(cut.w, min, max),
      h: number(cut.h, min, max),
      r: number(cut.r, 0.001, 1e6),
      points: Array.from(points, (pair) => Array.from(list(pair, 2, 2), (v) => number(v, -extent, extent))),
    }
    if (readRange && cut.range !== undefined) result.range = readRange(cut.range)
    return result
  })
}
