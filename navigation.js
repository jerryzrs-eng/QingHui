import { btn, esc, icon } from './ui.js'

const directions = [
  ['left', 'ArrowLeft', '左'], ['right', 'ArrowRight', '右'],
  ['up', 'ArrowUp', '上'], ['down', 'ArrowDown', '下'],
]

function bookmarkRow({ name, zoom }, index) {
  const scale = zoom < .01 ? '<1%' : Math.round(zoom * 100) + '%'
  const label = '<b>' + (index + 1) + '</b><span>' + esc(name) + '</span><em>' + esc(scale) + '</em>'
  return '<div class="view-mark">' +
    btn('mark:go:' + index, '', '跳到「' + name + '」', 'view-jump', label) +
    btn('mark:rename:' + index, 'PenLine', '重命名书签「' + name + '」') +
    btn('mark:remove:' + index, 'Trash2', '删除书签「' + name + '」', 'view-remove') +
    '</div>'
}

export function navigationPanel({ board, previous, scratch, mapOpen = false }) {
  const panel = document.createElement('div')
  panel.className = 'view-panel'
  panel.setAttribute('role', 'group')
  panel.setAttribute('aria-label', '视野导航')
  const step = board.infinite ? '<div class="view-step"><strong>快移一屏</strong>' +
    directions.map(([key, glyph, label]) => btn('nav:' + key, glyph, '向' + label + '移动一屏', '', '', 23)).join('') +
    '</div>' : ''
  const tools = '<div class="view-tools">' +
    btn('nav:back', 'CornerUpLeft', '返回上一视野', '', '上一视野', 21, !previous) +
    (board.infinite ? btn('homeView', 'Focus', '回到原点', '', '原点', 21) : '') +
    (board.infinite ? btn('fit', 'Maximize', '查看全部内容', '', '看全图', 21) :
      btn('fit', 'Maximize', '适应窗口', '', '适应窗口', 21)) +
    btn('nav:map', 'Map', mapOpen ? '收起小地图' : '打开小地图', '', '小地图', 21) +
    (scratch ? '' : btn('nav:scratch', 'Presentation', '临时草稿黑板', '', '草稿板', 21)) +
    '</div>'
  const marks = board.bookmarks || []
  const bookmarks = scratch ? '' : '<div class="view-marks-head">' + icon('Bookmark', 18) +
    '<strong>视野书签</strong>' + btn('mark:add', 'BookmarkPlus', '将当前视野添加到书签', '', '记住这里') +
    '</div>' + (marks.length ? '<div class="view-marks">' + marks.map(bookmarkRow).join('') + '</div>' : '')
  panel.innerHTML = step + tools + bookmarks
  panel.querySelector('[data-act="nav:map"]').setAttribute('aria-pressed', String(mapOpen))
  return panel
}
