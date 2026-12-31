import { btn } from './ui.js'
import { shapes } from './shapes.js'

const layouts={
  series: 'M10 5H3V19H6M18 19H21V5H14M10 2v6m4-5v4M6 17h4v4H6ZM14 17h4v4h-4ZM10 19h4',
  parallel: 'M10 4H3V20H9M15 20H21V4H14M10 1v6m4-5v4M3 12h6m6 0h6M9 10h6v4H9ZM9 18h6v4H9Z',
}
export function circuitMenu() {
  const template=(kind,label)=>btn('circuit:'+kind,'','插入'+label,'',
    '<svg width="26" height="26" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+layouts[kind]+'"/></svg>'+label)
  return '<div class="circuit-menu"><div>'+btn('tool:wire','wire','画导线，轻点添加接点','','导线',25)+
    template('series','串联')+template('parallel','并联')+'</div>'+
    '<p>拖出导线 · 轻点交叉处连接 · 无圆点为跨越</p><section>'+
    shapes.filter(s=>s.topic==='电学').map(s=>
      btn('tool:'+s.type,s.type,s.name,'',s.name,30)).join('')+
    btn('circuit:unmark','Highlighter','清除本页导线高亮','','清除高亮',23)+
    btn('circuit:undirect','ArrowRight','隐藏本页导线方向','','隐藏方向',23)+'</section></div>'
}
