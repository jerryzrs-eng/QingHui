import { circuitFlow } from './circuitFlow.js'
import { icon } from './ui.js'

// Preview only: the renderer sees temporary styles, editing and export keep
// using the real board. An open switch can be flipped while this is active.
export function circuitPreview(stage) {
  const status=document.createElement('button')
  status.id='flowStatus'
  status.hidden=true
  status.title='关闭通路预览'
  status.dataset.act='circuit:close'
  status.innerHTML=icon('Zap',20)+'<span aria-live="polite"></span>'+icon('X',18)
  stage.append(status)
  const text=status.querySelector('span')
  let sourceId, pageId, cached, result
  function stop() {
    status.hidden=true
    cached=result=sourceId=pageId=null
  }
  function toggle(board,source) {
    if (sourceId===source.id) return stop()
    sourceId=source.id
    pageId=board.id
    cached=null
  }
  function preview(board,visible) {
    if (!sourceId) return visible
    if (board.id!==pageId || !board.objects.some(o=>o.id===sourceId && !o.hidden)) {
      stop()
      return visible
    }
    if (cached!==board.objects) {
      cached=board.objects
      result=circuitFlow(cached,sourceId)
      text.textContent=result.label
      status.hidden=false
    }
    return visible.map(o=>{
      if (!o.wire) return o
      const direction=result.directions.get(o.id)
      return {...o,wire:{...o.wire,highlight:!!direction,direction:direction||0}}
    })
  }
  return {stop,toggle,preview,invalidate(){cached=null},get active(){return !!sourceId}}
}
