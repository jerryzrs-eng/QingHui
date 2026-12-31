import { graphCurve, graphRange, graphWorldFrame } from './plot.js'
import { isCurve, verticalExtent } from './curves.js'

// Keep every unit, annotation and pixel mask in the same place, including
// when a rotated frame grows on just one side.
function reframe(o,next,range) {
  const old = o.plot
  const {xMin,xMax,yMin,yMax} = graphRange(range)
  if (xMin===old.xMin && xMax===old.xMax && yMin===old.yMin && yMax===old.yMax) return next
  const sx = o.w / (old.xMax - old.xMin), sy = o.h / (old.yMax - old.yMin)
  const frame = graphWorldFrame(o, {
    x: (xMin - old.xMin) * sx, y: (old.yMax - yMax) * sy,
    w: (xMax - xMin) * sx, h: (yMax - yMin) * sy,
  })
  if (frame.w < .01 || frame.h < .01 || Object.values(frame).some((n) => !Number.isFinite(n) || Math.abs(n) > 1e7))
    throw Error('曲线范围过大，请缩小参数')
  const masks = cuts => cuts.map(cut => cut.range ? cut : { ...cut, range: graphRange(old) })
  if (o.cuts?.length) next.cuts = masks(o.cuts)
  const plot = { ...next.plot,xMin,xMax,yMin,yMax }
  if (plot.curves) plot.curves = plot.curves.map(c=>c.cuts?.length?{...c,cuts:masks(c.cuts)}:c)
  return Object.assign(next,frame,{plot})
}

function includeTrace(type,plot,base) {
  const range = graphRange(base)
  const extent = verticalExtent(type,plot)
  const margin = (base.yMax-base.yMin)*.04
  if (extent) {
    if (extent.min<=range.yMin) range.yMin = extent.min-margin
    if (extent.max>=range.yMax) range.yMax = extent.max+margin
  }
  // The comparison is a snapshot of the old window, including its peaks.
  const ref = plot.reference?.range
  if (ref) {
    range.yMin = Math.min(range.yMin,ref.yMin)
    range.yMax = Math.max(range.yMax,ref.yMax)
  }
  return range
}

// Axis owners are never automatically rescaled by one child. Explicitly
// extending a window adds room without changing the scale of any sibling.
export function extendVertical(o,index=-1) {
  const curve = index<0 ? o : graphCurve(o,index)
  const range = includeTrace(curve.type,curve.plot,o.plot)
  const next = {...o}
  if (!o.plot.axes) {
    delete next.fixedY
    if (range.yMin!==o.plot.yMin || range.yMax!==o.plot.yMax)
      next.quickRange = o.quickRange || graphRange(o.plot)
  }
  return reframe(o,next,range)
}

// Both the inspector and the floating controls go through here. The gallery
// and line tool have different handles but share the same projection rules.
export function fitAfterEdit(o,plot,changes,onLimit) {
  if (!isCurve(o.type)) return {...o,plot}
  const manual = ['xMin','xMax','yMin','yMax'].some(key=>key in changes)
  if (o.quickCurve) return fitQuickCurve(manual?{...o,plot,quickRange:undefined}:o,plot)
  const next = {...o,plot}
  if ('yMin' in changes || 'yMax' in changes) next.fixedY = true
  if (plot.axes || manual || next.fixedY) {
    delete next.quickRange
    return next
  }
  const coefficients = ['a','b','h','k','n','w','p']
  const traceChanged = coefficients.some(key=>key in changes) || 'axes' in changes
  const recalc = o.quickRange && ['start','end','reference'].some(key=>key in changes)
  if (!traceChanged && !recalc) return next
  const base = o.quickRange || graphRange(o.plot)
  const range = includeTrace(o.type,plot,base)
  if (range.yMin===base.yMin && range.yMax===base.yMax) delete next.quickRange
  else next.quickRange = base
  // A valid power or exponential may grow beyond the document's
  // coordinate limit. Keep its new coefficients and the last usable view.
  try {
    return reframe(o,next,range)
  } catch (error) {
    if (!onLimit) throw error
    onLimit('函数超出自动扩框范围，已保留原视窗，可缩短横轴区间')
    return {...o,plot}
  }
}

// The drag rectangle fixes the scale of a free-standing quick curve. Keep
// that original window as a minimum so lowering the amplitude also brings
// the handles back. Shared graphs and visible axes have fixed domains.
export function fitQuickCurve(o, plot = o.plot) {
  if (!o.quickCurve || plot.axes || (o.type!=='fnSin' && (plot.cutStart != null || plot.cutEnd != null))) {
    const next = { ...o, plot }
    delete next.quickRange
    return next
  }
  const base = o.quickRange || graphRange(o.plot)
  const old = o.plot, { a, b, h, k } = plot
  const width = base.xMax - base.xMin, height = base.yMax - base.yMin
  let { xMin, xMax, yMin, yMax } = base
  const includeY = (v) => {
    yMin = Math.min(yMin, v - height * .04)
    yMax = Math.max(yMax, v + height * .04)
  }
  let start = plot.start, end = plot.end
  if (o.type === 'fnSin') {
    includeY(k - Math.abs(a))
    includeY(k + Math.abs(a))
  } else {
    // A pole has no finite y at its center. Keep enough of both arms in
    // view to manipulate them, without ever evaluating at the singularity.
    const conic = o.type === 'fnHyperbola'
    const reciprocal = o.type === 'fnReciprocal'
    const span = reciprocal ? Math.sqrt(Math.abs(a) * width / height) : 0
    const reach = Math.max(width * .05, conic ? 1.4 * a : span * 1.5)
    xMin = Math.min(xMin, h - reach)
    xMax = Math.max(xMax, h + reach)
    if (start === old.xMin && plot.cutStart == null) start = xMin
    else xMin = Math.min(xMin, start)
    if (end === old.xMax && plot.cutEnd == null) end = xMax
    else xMax = Math.max(xMax, end)
    if (conic || reciprocal) {
      const far = Math.max(Math.abs(end - h), Math.abs(start - h))
      const room = conic ? b * Math.max(1.4, Math.sqrt(Math.max(0, (far / a) ** 2 - 1)))
        : 1.5 * span * height / width
      includeY(k - room)
      includeY(k + room)
    } else {
      includeY(k)
      includeY(k + a * (start - h) ** 2)
      includeY(k + a * (end - h) ** 2)
    }
  }
  const ref = plot.reference?.range
  if (ref) {
    yMin = Math.min(yMin,ref.yMin)
    yMax = Math.max(yMax,ref.yMax)
  }
  const next = { ...o, plot: { ...plot,start,end } }
  if (xMin === base.xMin && xMax === base.xMax && yMin === base.yMin && yMax === base.yMax)
    delete next.quickRange
  else next.quickRange = base
  return reframe(o,next,{xMin,xMax,yMin,yMax})
}
