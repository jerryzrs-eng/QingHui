import { axesPreset } from './curves.js'
import { changePlot, defaultPlot } from './plot.js'
import { labRange } from './labPaint.js'
import { cachedFit } from './labFit.js'

function label(name,unit) {
  if (!unit) return name
  return name + '/' + (unit.includes('/') && !unit.startsWith('(') ? '(' + unit + ')' : unit)
}

export function labPlot(lab, owner, autoRange) {
  const current = owner?.plot || defaultPlot(axesPreset)
  if (!lab) {
    const {lab: removed, ...plot} = current
    return plot
  }
  // A manual line becomes part of the project only when its stroke ends.
  const pending = lab.kind === 'manual' && !lab.manual
  const plot = changePlot(axesPreset,current,{
    ...(!current.lab ? {labels:true,ticks:true,numbers:true,origin:'0'} : {}),
    ...(autoRange || !owner ? labRange(lab.points) : {}),
    xLabel:label(lab.xName,lab.xUnit), yLabel:label(lab.yName,lab.yUnit),
    lab:pending ? {...lab,kind:'none'} : lab,
  })
  cachedFit(plot.lab)
  return plot
}
