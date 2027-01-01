import logo from './logo.svg'
import { createDemo } from './demo'
import { circuitPreview } from './circuitPreview'
import { circuitMenu } from './circuitMenu'
import { toggleSwitch, cyclePolarity } from './circuitParts'
import { circuitTemplate } from './circuitTemplates'
import { wireGrips, wireRunAt, bendWire, routeWire } from './wireGeometry'
import { wireFoot, addJunction } from './wireJunction'
import { esc, icon, btn, shell, inspector, tools, toolName, graphPicker, graphDeleteMenu, inkToggle } from './ui'
import {
  uid,
  clamp,
  round,
  make,
  blank,
  initial,
  decode,
  readBitmap,
  inkBounds,
  images,
  render,
  center,
  rotate,
  box,
  bounds,
  hit,
  unit,
  units,
  cloneList,
  lineType,
  meta,
  font,
} from './model'
import { snapMove, resize, rotateItems, align } from './geometry'
import { diagramPanel, diagramTargets, analysisChange, pickBar, startPick, pickReference,
  previewLine, drawPicker } from './geometryTools'
import { axisOf, throughPoint } from './construction'
import { smartPoint, drawSmartGuide } from './smartSnap'
import { snapAngle, snapPoint, lineOffset } from './angles'
import { placeQuickBar, showAngle, quickMenu, positionQuickMenu, offsetResizeHandle, drawOriginHandle } from './selectionUI'
import { visibleObjects, invalidateTiles, contentBounds } from './infinite'
import { findConnection } from './connectionSites'
import { keepSpringPins, handleLink, lineEnds, setEnds, syncConnections, relatedLines, detachStandalone } from './connections'
import { shapeLibrary, rememberShape } from './library'
import { arcConnectors, strokeOnly, hitGraphCurve } from './shapes'
import { isAxesOnly, isCurve, isPlot, curveVisible } from './curves'
import { changePlot, trimPlot, plotOrigin, moveOrigin, plotNumber,
  graphCurve, addGraphCurve, editGraphCurve, trimGraphCurve, graphTransform, setGraphTransform } from './plot'
import { insertGraphCurve, mapGraphPoint, unmapGraphPoint } from './plot'
import { openPiecewise } from './piecewise'
import { addStudyHandles, linkedTraces, studyChanges, traceAt } from './study'
import { removeTrace, withoutPeer } from './studyData'
import { functionDomain } from './graphMath'
import { studyPanel } from './studyPanel'
import { openLab } from './labPanel'
import { labPlot } from './labData'
import { labHint, labMenu, manualLab, drawLabHandles } from './labTools'
import { drawDraft, drawNodes, pickNode, draftBar, nodePanel } from './graphNodes'
import { graphPanel } from './graphPanel'
import { snapshotReference } from './graphReference'
import { curveBox, moveCurve, resizeCurve, copyCurve, appendCurve } from './graphEdit'
import { joinCurve, joinTarget, drawJoinTarget } from './graphJoin'
import { editMarker, markerAt, pickMarker } from './markerEdit'
import { hitOrigin } from './curveAxes'
import { printDialog } from './print'
import { openPdf } from './pdfImport'
import { openMaterials } from './materials'
import { recoveryDialog, rememberFile } from './recovery'
import { copySelectionImage } from './selectionImage'
import { openImagePanel } from './imagePanel'
import { validate } from './validate'
import { openDrafts, readDraft, writeDraft, forgetPrevious } from './drafts'
import { cleanupPlan, lockPicker } from './boardProtection'
import { pageContent, classroomName, collectImages } from './lesson'
import { queueThumbnail } from './thumbnails'
import { createViewTrail, centeredView, nextScreen, maxBookmarks, maxBookmarkName } from './viewTrail'
import { navigationPanel } from './navigation'
import { createMiniMap } from './miniMap'
import { createEraser } from './eraser'
import { beginInk, inkLevels } from './ink'
import { createBrushes, penRail } from './brushes'
import { createLaser } from './laser'
import { mathType, mathHandles, dragMathHandle } from './mathFigure'
import { formulaBox, textScript } from './formula'
import { openMath } from './mathPanel'
import { mathTools, traceInstrument } from './mathTools'
import { initCover, coverAt, drawCoverTabs } from './cover'
import { checkpoint, recordView, sameCheckpoint, restoreCheckpoint, appendStroke, replayStroke, trimHistory } from './boardHistory'
import { recognizeInk, refineInk } from './smartInk'
import { isPhysics, initPhysics, setModelField, modelFrame, customInk, modelBounds } from './physics'
import { modelPoints, modelHandles, onModelArc, dragModel, drawFrame } from './physicsControls'
import { bothEndsFixed } from './physicsSpring.js'
import { physicsPanel } from './physicsPanel'
import { drawLasso, lassoUnits } from './lasso'
import { lineMenu } from './lineMenu'
import { initialLine, lineState, lineTypeFor, previewTools, startLine, modifyLine } from './lineTools'
import { waveFrequency } from './waveCount'
import { fitAfterEdit, extendVertical } from './quickRange'
import { drawCurveGuides } from './curveGuides'
import { createTrace, drawTraceGuides, traceControls, dragTrace, traceFields, hitLabel } from './lineGeometry'
import { mathControls, dragMath, mathPanel } from './lineMath'
import { polyPoints, polyGrips, fitPoly, editPoly, nextButton, controlDisc } from './polyline'
import { boardTouch } from './boardTouch'
import {
  boardSize, boardColors, boardMenu, dockMarkup, updateDock, fitDock, selectionTools, pageMenu, closePageSlide,
  penMenu, eraserMenu, selectionMenu, insertMenu, darkPaper, slate, stylePresets,
} from './whiteboard'

const $ = (s) => document.querySelector(s)
document.body.innerHTML = shell(logo)
document.body.style.visibility = 'hidden'
const surface = $('#surface'),
  ctx = surface.getContext('2d'),
  stage = $('main'),
  quickBar = $('#quickBar'),
  angleBadge = $('#angleBadge'),
  panel = $('#panel'),
  menu = $('#menu'),
  dialog = $('dialog')
const demo = createDemo({surface,toast})
const flow = circuitPreview(stage)
const instruments = mathTools(stage,pos,traceOnBoard)
const web = window.chrome?.webview
let d,
  b,
  sel = [],
  tool = 'select',
  layers = false,
  ratio = false,
  drag,
  edit,
  space = false,
  clipboard = [],
  curveClipboard = null,
  copySource = null,
  replaceId,
  contextTab
let z = 1,
  ox = 0,
  oy = 0,
  W = 0,
  H = 0,
  guides = [],
  hover = null,
  connectionHint = null,
  moveFrame = null,
  handles = [],
  toastTimer,
  saveTimer,
  db,
  revision = 0
let past = [],
  future = [],
  current,
  manualRevision
let preserveInspector = false
// This is a property target within a selected object, never a canvas layer.
const geometryBar = pickBar()
let geometryPick = null
let labDraft = null
const labBar = labHint()
const pointBar = draftBar()
let pointDraft = null, pointSnap = true
let curveFocus = null
function curveIndex(o) {
  return curveFocus && o?.id === curveFocus.id && o.plot?.curves?.[curveFocus.index] ? curveFocus.index : -1
}
function focusedCurve(o) {
  const index = curveIndex(o)
  return index < 0 ? null : graphCurve(o, index)
}
// Session preferences stay outside documents, drafts and undo snapshots.
const penStyle = {}
const shapeStyles = new Map()
const textStyle = {}
const textStyleKeys = new Set(['font', 'size', 'fill', 'bold', 'italic', 'underline', 'align', 'leading', 'spacing'])
const dock = document.createElement('div')
dock.id = 'dock'
dock.setAttribute('role', 'toolbar')
dock.setAttribute('aria-label', '白板工具')
const rubber = document.createElement('div')
rubber.id = 'rubber'
rubber.hidden = true
const zoomBadge = document.createElement('output')
zoomBadge.id = 'zoomBadge'
zoomBadge.setAttribute('aria-label', '缩放比例')
zoomBadge.hidden = true
stage.append(rubber, zoomBadge)
const saveWarning = document.createElement('div')
saveWarning.id = 'saveWarning'
saveWarning.setAttribute('role', 'alert')
saveWarning.hidden = true
saveWarning.innerHTML = '<span></span>' + btn('save', 'Save', '另存工程文件', '', '保存工程')
document.body.append(saveWarning)
const aside = $('aside')
const scratchTools = document.createElement('div')
scratchTools.className = 'scratch-tools'
scratchTools.innerHTML = '<span>草稿板</span>' +
  btn('scratch:keep', 'SquarePlus', '转为新页', '', '<span class="keep-text">转为新页</span>', 20) +
  btn('scratch:discard', 'Trash2', '丢弃草稿并返回', '', '', 20)
let boardViews = new Map(), customized = new Set()
let trail = createViewTrail(), scratch = null
let miniMap = null, mapChanged = false, mapDrag = null, touchStartView = null
let whiteboard = false, editorState, previewId, menuAnchor
let eraseMode = 'pixel', eraseSize = 32
const brushes = createBrushes()
const floatingPen = penRail(brushes,dockHeight)
const laser = createLaser(surface)
let smartInk = true
let inkLevel = 'balanced'
let modelSnap = true
const linePresets = {}
// A preset can temporarily replace the active tool in the same dock slot.
// The drawing mode is session state, never part of an undo checkpoint.
const pins = new Map()
const pinned = (kind) => pins.get(kind) ?? (kind === 'line')
let previousMode = { tool: 'pen' }
let returnAfterInsert = false
let lastInsertion = null
let activeSlot = null, polyDraft = null, vertex = null
const drawingPreset = () => whiteboard && activeSlot && lineTypeFor(linePresets[activeSlot].kind) === tool
  ? linePresets[activeSlot] : null
const snapLines = (family) => linePresets[family]?.snap ?? d.snap
const lineFamilyOf = (o) => o?.type === 'arrow' ? 'arrow' : 'line'
try {
  const level = localStorage.getItem('qinghui.inkLevel')
  if (Object.hasOwn(inkLevels,level)) inkLevel = level
  smartInk = localStorage.getItem('qinghui.smartInk') !== 'off'
} catch {
  // Keep the toggle available in a storage-disabled browser.
}
let nearby = [], quickBounds

function endless(name) {
  return { ...blank(name), ...boardSize(), infinite: true }
}
function viewport() {
  return { x: -ox / z, y: -oy / z, w: W / z, h: H / z }
}
function boundedPan(value, scale) {
  const limit = 9_700_000 * scale
  return clamp(value, -limit, limit)
}
function adaptBlank(page) {
  return whiteboard && !page.infinite && !page.objects.length && page.bg.toLowerCase() === '#ffffff' && !customized.has(page.id)
}
function previewArea(page) {
  if (!page.infinite) {
    const { w, h, bg } = adaptBlank(page) ? boardSize() : page
    return { x: 0, y: 0, w, h, bg }
  }
  if (page === b) return { ...viewport(), bg: page.bg }
  // Reconstruct the view a page switch would show, without changing its camera.
  const scale = page.zoom || 1
  return {
    x: page.w / 2 - (W / 2 + boundedPan(page.ox, scale)) / scale,
    y: page.h / 2 - (H / 2 + boundedPan(page.oy, scale)) / scale,
    w: W / scale, h: H / scale, bg: page.bg,
  }
}
function workArea() {
  const page = sheet()
  return page.infinite ? viewport() : { x: 0, y: 0, w: page.w, h: page.h }
}
function dockHeight() {
  return whiteboard ? parseFloat(getComputedStyle(document.body).getPropertyValue('--dock-base')) : 0
}

// Infinite pages share the same world center in both layouts. A fixed page
// keeps its original editor camera while the board initially fits the sheet.
function view() {
  if (!whiteboard || b.infinite) return b
  if (!boardViews.has(b.id)) boardViews.set(b.id, { zoom: 0, ox: 0, oy: 0, ...b.boardView })
  return boardViews.get(b.id)
}
// Merely viewing an empty page must not resize it or mark the project dirty.
function sheet() {
  return b.id === previewId ? { ...b, ...boardSize() } : b
}
// Keep the editor's existing grid preference. Until the user chooses a whiteboard
// preference, dark whiteboard pages start dotted and other pages follow the editor.
function showDots(page) {
  return whiteboard ? d.boardDots ?? (d.grid || page.bg === slate) : d.grid
}
function applyPageSize() {
  if (b.id !== previewId) return
  Object.assign(b, boardSize())
  previewId = null
}
function penColor() {
  return brushes.current.color || autoColor(sheet().bg)
}
function autoColor(bg) {
  return darkPaper(bg) ? '#ffffff' : '#1c293b'
}
function adaptInk(objects, bg) {
  const stroke = autoColor(bg)
  for (const o of objects) if (o.autoInk) o.stroke = stroke
}
function closeProps() {
  aside.classList.remove('open', 'graph-left', 'graph-right')
  dock.querySelector('[data-act=more]')?.removeAttribute('aria-expanded')
}
function toggleProps() {
  if (aside.classList.contains('open')) return closeProps()
  aside.classList.add('open')
  sidebar()
  dock.querySelector('[data-act=more]').setAttribute('aria-expanded', 'true')
  panel.scrollTop = 0
}
function setWhiteboard(active) {
  if (!b || active === whiteboard) return
  demo.escape()
  if (edit) $('#editor').blur()
  touches.reset()
  if (drag) abort()
  hideMenu()
  closeProps()
  finishPoly()
  stopGeometry()
  if (pointDraft) draftAction('finish')
  activeSlot = polyDraft = vertex = null
  laser.clear()
  brushes.reset()
  whiteboard = active
  document.body.classList.toggle('whiteboard', active)
  hover = null
  space = false
  boardViews.clear()
  customized.clear()
  if (active) {
    previousMode = { tool: 'pen' }
    editorState = { layers, tool, sel, board: b.id, ratio }
    layers = false
    sel = []
    tool = 'pen'
    dock.innerHTML = dockMarkup(!!web)
    delete dock.dataset.fit
    document.body.append(dock)
  } else {
    dock.remove()
    document.body.style.removeProperty('--dock-base')
    rubber.hidden = true
    layers = editorState.layers
    tool = editorState.tool
    ratio = editorState.ratio
    sel = b.id === editorState.board ? editorState.sel.filter((id) => b.objects.some((o) => unit(o) === id)) : []
    editorState = null
  }
  surface.focus({ preventScroll: true })
  refresh()
}
async function toggleWhiteboard() {
  if (edit) $('#editor').blur()
  if (web) return web.postMessage(whiteboard ? 'fullscreen-off' : 'fullscreen-on')
  try {
    if (whiteboard) {
      if (document.fullscreenElement) await document.exitFullscreen()
      setWhiteboard(false)
    } else {
      await document.documentElement.requestFullscreen()
      setWhiteboard(true)
    }
  } catch {
    setWhiteboard(!whiteboard)
    if (whiteboard) toast('浏览器未允许全屏，已切换到白板布局')
  }
}
document.addEventListener('fullscreenchange', () => {
  if (!web) setWhiteboard(!!document.fullscreenElement)
})
const cacheAssets = () => {
  // Only retain bitmaps reachable from the document, object clipboard or undo history.
  const keep = new Set(clipboard.map((o) => o.src))
  // A short-lived recovery may outlast the bounded undo stack.
  if (removedPage) collectImages(removedPage.board, (src) => keep.add(src))
  for (const item of [...past, current, ...future]) {
    if (item.assets) for (const src of item.assets) keep.add(src)
  }
  for (const id of Object.keys(d.assets))
    if (!keep.has(id)) {
      images.delete(id)
      delete d.assets[id]
    }
}
const selected = () => {
  if (!sel.length) return []
  const ids = new Set(sel)
  return b.objects.filter((o) => ids.has(unit(o)) && !o.locked && !o.hidden)
}
const choose = (list) => {
  sel = [...new Set(list.map(unit))]
}
const frame = (list) => (list.length === 1 ? modelFrame(list[0]) : box(list))
function toast(t) {
  $('#toast').textContent = t
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 2700)
}
function status(s, ic = 'CheckCheck') {
  $('#saved').innerHTML = icon(ic, 16) + esc(s)
  updateSaveLabels()
}
let dirty = false, fileSaved = false, switching = false, protectDraft = false
let saveSequence = 0, saveDeadline = 0
function updateSaveLabels() {
  const labels = menu.querySelector('.save-labels')
  if (!labels) return
  const state = $('#saved').textContent
  labels.firstElementChild.textContent = saveWarning.hidden ?
    (state === '已自动保存' ? '草稿已保存到本机' : '草稿' + state) : '本机草稿未保存'
  labels.lastElementChild.textContent = dirty ? '工程有未保存的更改' : fileSaved ? '工程文件已保存' : '未另存工程文件'
  labels.lastElementChild.classList.toggle('changed', dirty)
}
function draftError(message = '草稿保存失败，请手动保存') {
  saveWarning.querySelector('span').textContent = message
  saveWarning.hidden = false
  status('自动保存失败', 'Save')
}
function draftSaved() {
  saveWarning.hidden = true
  status('已自动保存')
}
function setDirty(v) {
  dirty = v
  updateSaveLabels()
  web?.postMessage(v || scratch ? 'dirty' : 'clean')
}
function project() {
  const assets = {}
  for (const board of d.boards) collectImages(board, (src) => { assets[src] = d.assets[src] })
  return { ...d, assets }
}
function localProject() {
  const doc = project()
  if (whiteboard && !b.infinite) doc.boardView = { ...view() }
  return doc
}
async function saveLocal() {
  if (scratch) return scratch.pending
  clearTimeout(saveTimer)
  if (switching || protectDraft) return
  if (drag || mapDrag || menu.firstElementChild?.previewing) {
    saveTimer = setTimeout(saveLocal, 250)
    return
  }
  saveDeadline = 0
  if (!db) return draftError()
  const seq = ++saveSequence
  try {
    await writeDraft(db, localProject(), dirty, null, { revision })
    if (seq === saveSequence) draftSaved()
  } catch {
    if (seq === saveSequence) draftError()
  }
}
function persist(changed = true) {
  if (scratch) return
  if (changed) {
    revision++
    setDirty(true)
  }
  if (protectDraft || switching) return
  saveSequence++
  status('保存中…', 'HardDrive')
  clearTimeout(saveTimer)
  // Continuous handwriting may never leave a 350 ms idle gap. Bound how
  // long completed changes can wait, without saving half of a gesture.
  const now = performance.now()
  saveDeadline ||= now + 5000
  saveTimer = setTimeout(saveLocal, clamp(saveDeadline - now, 0, 350))
}
function history(state, stayOnPage = false) {
  const list = state === 'undo' ? past : future,
    other = list === past ? future : past
  if (!list.length) return
  if (returnAfterInsert) returnToDrawing()
  const step = list.pop()
  mapChanged = true
  if (step.ink) {
    replayStroke(current, d, step, state === 'undo')
    other.push(step)
  } else {
    const old = restoreCheckpoint(step, d.assets)
    if (stayOnPage) old.active = b.id
    if (removedPage && old.boards.some((v) => v.id === removedPage.board.id)) dismissRecovery()
    const cameras = new Map(d.boards.filter((v) => v.infinite).map(({ id, zoom, ox, oy }) => [id, { zoom, ox, oy }]))
    // Ordinary undo stays at the current camera. Restoring a lesson explicitly
    // moves it, so that one history entry must also undo the camera change.
    const jump = step.lessonJump
    if (jump) {
      const page = d.boards.find((p) => p.id === jump.id)
      current.lessonJump = { id: jump.id, view: boardViews.get(jump.id) ?? page.boardView }
      if (jump.view) boardViews.set(jump.id, jump.view)
      else boardViews.delete(jump.id)
      delete step.lessonJump
    }
    for (const board of old.boards)
      if (board.infinite && board.id !== jump?.id) Object.assign(board, cameras.get(board.id))
    other.push(current)
    d = old
    current = step
  }
  recordView(current, d)
  invalidateTiles()
  if (b.id !== d.active) {
    laser.clear()
    brushes.reset()
  }
  b = d.boards.find((v) => v.id === d.active)
  if (!stayOnPage) choose([])
  persist()
  refresh()
}
function commit({ orderOnly = false, stroke, incremental = false, lessonJump } = {}) {
  mapChanged = true
  invalidateTiles()
  // The first mark on an adapted finite page also changes the page itself.
  if (stroke && stroke.type === 'pen' && b.id !== previewId && b.objects.at(-1) === stroke &&
      current.rows.get(b.id)?.length === b.objects.length - 1) {
    past.push(appendStroke(current, b, stroke))
    const evicted = trimHistory(past)
    const discarded = future.length
    future = []
    if ((discarded || evicted) && current.assets.size < Object.keys(d.assets).length) cacheAssets()
    persist()
    if (!incremental) return refresh()
    paintStroke(ctx, stroke)
    if (b.infinite) nearby.push(stroke)
    updateMap()
    dock.querySelector('[data-act=undo]').disabled = false
    dock.querySelector('[data-act=redo]').disabled = true
    return
  }
  if (b.objects.length) applyPageSize()
  syncConnections(b)
  flow.invalidate()
  const next = checkpoint(d)
  if (lessonJump || !sameCheckpoint(next, current)) {
    if (lessonJump) current.lessonJump = lessonJump
    past.push(current)
    future = []
    trimHistory(past)
    current = next
    if (Object.keys(d.assets).length > current.assets.size) cacheAssets()
    persist()
    if (!orderOnly) menu.firstElementChild?.refreshPreview?.(b)
  }
  refresh()
}
function replace(list) {
  const m = new Map(list.map((o) => [o.id, o]))
  b.objects = b.objects.map((o) => m.get(o.id) || o)
}
// A project keeps its compressed sources. Only active tiles keep decoded
// images. At most two outstanding decodes survive a rapid pan or page swap.
let wanted = new Set(), bitmapFrame
const loading = new Set(), failed = new Set()
function loadVisible() {
  const assets = d.assets
  for (const src of wanted) {
    if (loading.size >= 2) break
    if (images.has(src) || loading.has(src) || failed.has(src) || !assets[src]) continue
    loading.add(src)
    readBitmap(assets[src]).then((image) => {
      if (assets !== d.assets || !wanted.has(src)) return
      images.set(src, image)
      if (!bitmapFrame) bitmapFrame = requestAnimationFrame(() => {
        bitmapFrame = null
        draw()
      })
    }).catch(() => {
      if (assets === d.assets && wanted.has(src)) {
        failed.add(src)
        toast('图片暂时无法显示')
      }
    }).finally(() => {
      loading.delete(src)
      loadVisible()
    })
  }
}
function refreshImages(objects) {
  wanted = new Set()
  for (const o of objects) if (!o.hidden && o.type === 'image') wanted.add(o.src)
  for (const src of images.keys()) if (!wanted.has(src)) images.delete(src)
  for (const src of failed) if (!wanted.has(src)) failed.delete(src)
  loadVisible()
}
async function prepareDoc(doc, local = false) {
  for (const board of doc.boards) syncConnections(board)
  // Validate the import before replacing the current document, with a bounded
  // warm cache. Local drafts already passed this check when first imported.
  const decoded = new Map()
  let remaining = 12_000_000
  if (!local) for (const [k, url] of Object.entries(doc.assets)) {
    const img = await readBitmap(url)
    remaining -= img.naturalWidth * img.naturalHeight
    if (remaining >= 0) decoded.set(k, img)
  }
  return decoded
}
function installDoc(doc, decoded, changed = false, saved = false) {
  demo.reset()
  flow.stop()
  closeMap()
  trail = createViewTrail()
  laser.clear()
  brushes.reset()
  invalidateTiles()
  failed.clear()
  dismissRecovery()
  contextTab = null
  images.clear()
  decoded.forEach((v, k) => images.set(k, v))
  d = doc
  stopGeometry()
  pointDraft = labDraft = null
  pointBar.hidden = true
  pointSnap = d.snap
  modelSnap = d.snap
  for (const page of d.boards) {
    if (page.objects.some(isPhysics)) syncConnections(page)
  }
  boardViews.clear()
  customized.clear()
  closeProps()
  b = d.boards.find((v) => v.id === d.active)
  past = []
  future = []
  clipboard = []
  curveClipboard = null
  sel = []
  layers = false
  activeSlot = polyDraft = vertex = null
  previousMode = { tool: 'pen' }
  tool = whiteboard ? 'pen' : 'select'
  current = checkpoint(d)
  revision++
  fileSaved = saved
  setDirty(changed)
  refresh()
}
function resumeView(saved) {
  if (!b.infinite && saved && [saved.zoom, saved.ox, saved.oy].every(Number.isFinite) &&
      saved.zoom >= 0 && saved.zoom <= 10 && Math.max(Math.abs(saved.ox), Math.abs(saved.oy)) <= 1e7) {
    Object.assign(view(), { zoom: saved.zoom, ox: saved.ox, oy: saved.oy })
    draw()
  }
}
// The old document remains live until all imported bitmaps decode and the
// previous/current pair has been durably written in one transaction.
async function switchProject(doc, source, savedView, filename) {
  if (scratch) return
  const owner = d
  const originalStatus = $('#saved').textContent
  status('正在切换…', 'HardDrive')
  let decoded
  try {
    decoded = await prepareDoc(doc)
  } catch {
    status(originalStatus)
    return toast('图片解码失败，保留当前工程')
  }
  if (d !== owner || scratch) return
  const changed = source === 'recover'
  const previous = d.boards.some((page) => page.objects.length || page.lesson || page.bookmarks?.length) || d.boards.length > 1 || dirty
    ? localProject() : null
  switching = true
  clearTimeout(saveTimer)
  saveDeadline = 0
  saveSequence++
  try {
    if (db) {
      if (previous) validate(previous)
      await writeDraft(db, savedView ? { ...doc, boardView: savedView } : doc, changed, previous, { source, filename })
    } else if (dirty) throw Error('No draft storage')
  } catch {
    draftError('未能备份，已保留当前工程')
    return
  } finally {
    switching = false
  }
  protectDraft = false
  installDoc(doc, decoded, changed, source === 'file')
  if (whiteboard) resumeView(savedView)
  if (db) draftSaved()
  else draftError()
  return true
}
async function previousDialog() {
  try {
    const info = await readDraft(db, 'previousInfo')
    if (!info) return toast('暂无上一份草稿')
    if (scratch || dialog.open || drag || exitPrompt) return
    const details = '<p class="draft-details"><strong>' + esc(info.name) + '</strong><br>' +
      esc(info.pages) + ' 页　' + new Date(info.time).toLocaleString('zh-CN', { hour12: false }) + '</p>'
    modal('上一份草稿', details + '<p>恢复后，当前非空工程将保留为上一份草稿。请另存重要内容。</p>' +
      btn('forgetDraft', 'Trash2', '删除上一份草稿', 'danger-link', '删除这份备份'), '恢复', async () => {
      try {
        const prior = await readDraft(db, 'previous')
        return await switchProject(validate(prior), 'recover', prior.boardView)
      } catch {
        toast('备份无法打开，保留当前工程')
      }
    })
  } catch {
    toast('无法读取本机备份')
  }
}
async function init() {
  let draft
  try {
    db = await openDrafts()
    const [stored, changed] = await Promise.all([readDraft(db, 'doc'), readDraft(db, 'dirty')])
    draft = stored
    if (draft) {
      const doc = validate(draft)
      installDoc(doc, await prepareDoc(doc, true), changed === true)
      draftSaved()
      // Previous releases and drafts last edited in the desktop layout store
      // their camera directly on the page. Keep zoomed-in work in view.
      return draft.boardView ?? b.boardView ?? (b.zoom && b.objects.length ? b : null)
    }
  } catch {
    protectDraft = true
    draftError(draft ? '本机草稿损坏，已暂停自动保存' : '本机自动保存不可用，请手动保存')
  }
  const t = endless()
  installDoc({ version: 1, name: '未命名工程', active: t.id, boards: [t], assets: {}, snap: true, grid: false, guides: true }, new Map())
  if (!protectDraft) saveLocal()
}
function toolbar() {
  if (scratch) {
    if (whiteboard) {
      if (!dock.contains(scratchTools)) dock.lastElementChild.append(scratchTools)
    } else if (!$('footer').contains(scratchTools)) $('footer').prepend(scratchTools)
  }
  if (whiteboard) {
    updateDock(dock, drawingPreset() ? activeSlot : tool, d, b, penColor(), eraseMode, past.length, future.length, brushes.current, scratch)
    previewTools(dock, linePresets)
    if (pointDraft || polyDraft?.points.length) dock.querySelector('[data-act=undo]').disabled = false
  }
  floatingPen.update(whiteboard && !pointDraft && !geometryPick,tool,autoColor(sheet().bg))
  if (tool !== 'eraser') rubber.hidden = true
  const t = tool === 'force' || (meta(tool) && tool !== 'line' && tool !== 'arrow') ? 'shapes' : tool
  document
    .querySelectorAll('nav .tool')
    .forEach((e) => e.classList.toggle('active', e.dataset.act === 'tool:' + t))
  $('#hint').textContent = ['select', 'hand'].includes(tool)
    ? ''
    : tool === 'lasso' ? '套索 · 圈住要选择的内容，Shift 加选'
    : tool === 'force' ? '受力分析 · 从作用点拖出力，选中后可标注和分解'
    : toolName(tool) + ' · ' + (tool === 'pen' ? '再点画笔可设置智能书写，Esc 退出' : '单击插入或拖动绘制，Esc 取消')
  $('[data-act=undo]').disabled = !past.length
  $('[data-act=redo]').disabled = !future.length
}
function sidebar() {
  if (whiteboard && !aside.classList.contains('open')) {
    panel.replaceChildren()
    return
  }
  $('[data-act=props]').classList.toggle('active', !layers)
  $('[data-act=layers]').classList.toggle('active', layers)
  if (!layers) {
    const list = selected()
    const page = sheet()
    const index = list.length === 1 ? curveIndex(list[0]) : -1
    if (whiteboard) {
      const axes = list.length === 1 && isAxesOnly(list[0].type)
      const left = axes && ox + center(focusedCurve(list[0]) || list[0]).x * z > W / 2
      aside.classList.toggle('graph-left', left)
      aside.classList.toggle('graph-right', axes && !left)
    }
    const markup = (whiteboard ? selectionTools(list.length, clipboard.length) : '') +
      inspector(d, page, list, ratio, whiteboard ? boardColors : null, stylePresets, showDots(page), index, inkLevel)
    // A change event on blur precedes the next control's click. Keep that node alive.
    if (preserveInspector && list.length === preserveInspector.count) {
      const updated = document.createElement('div')
      updated.innerHTML = markup
      for (const input of panel.querySelectorAll('input,select')) {
        const key = Object.keys(input.dataset)[0]
        const match = updated.querySelector('[data-' + key + '="' + input.dataset[key] + '"]')
        if (match) input.value = match.value
        if (match && key === 'color') input.parentNode.style.backgroundColor = match.value
      }
      const formula = panel.querySelector('.plot-formula')
      if (formula && updated.querySelector('.plot-formula')) formula.replaceWith(updated.querySelector('.plot-formula'))
      for (const row of panel.querySelectorAll('.graph-rows button')) {
        const match = updated.querySelector('[data-act="' + row.dataset.act + '"]')
        if (match) {
          row.innerHTML = match.innerHTML
          row.title = match.title
          row.setAttribute('aria-label', match.title)
        }
      }
      for (const button of panel.querySelectorAll('.plot-axes [aria-pressed]')) {
        const match = updated.querySelector('[data-act="' + button.dataset.act + '"]')
        if (match) button.setAttribute('aria-pressed', match.getAttribute('aria-pressed'))
      }
      return
    }
    const expanded = panel.querySelector('.wb-details')?.open
    const scroll = panel.querySelector('.graph-rows')?.scrollTop
    panel.innerHTML = markup
    const rows = panel.querySelector('.graph-rows')
    if (rows) {
      rows.scrollTop = scroll || 0
      const active = rows.querySelector('[aria-pressed=true]')
      if (active) {
        const top = active.offsetTop
        if (top < rows.scrollTop) rows.scrollTop = top
        else if (top + active.offsetHeight > rows.scrollTop + rows.clientHeight)
          rows.scrollTop = top + active.offsetHeight - rows.clientHeight
      }
    }
    if (whiteboard) panel.querySelector('[data-act=copy]').setAttribute('aria-pressed', String(copySource === sel))
    if (expanded) panel.querySelector('.wb-details')?.setAttribute('open', '')
    return
  }
  panel.innerHTML =
    units(b.objects)
      .reverse()
      .map((list) => {
        const a = list[0],
          id = unit(a)
        const label = list.length > 1 ? '组合 · ' + list.length : a.name || a.text ||
          (a.force != null ? '力矢量 ' + a.force : toolName(a.type))
        return (
          '<div data-layer="' +
          id +
          '" class="layer ' +
          (sel.includes(id) ? 'chosen' : '') +
          (a.hidden || a.locked ? ' muted' : '') +
          '">' +
          icon(
            list.length > 1 ? 'Group' : { text: 'Type', image: 'Image', pen: 'Pencil' }[a.type] || a.type,
            17,
          ) +
          '<span>' +
          esc(label) +
          '</span>' +
          btn('hide:' + id, a.hidden ? 'EyeOff' : 'Eye', a.hidden ? '显示' : '隐藏', '', '', 15) +
          btn(
            'freeze:' + id,
            a.locked ? 'LockKeyhole' : 'LockKeyholeOpen',
            a.locked ? '解锁' : '锁定',
            '',
            '',
            15,
          ) +
          '</div>'
        )
      })
      .join('') || '<div class="empty">当前画布没有对象</div>'
}
function tabs() {
  $('#doc').textContent = d.name
  document.title = d.name + ' - 轻绘'
  const tabs = $('#tabs')
  const markup = d.boards
    .map((v) => btn('tab:' + v.id, '', v.name, v === b ? 'active' : '', '<span>' + esc(v.name) + '</span>'))
    .join('')
  if (tabs.dataset.value === markup) return
  tabs.dataset.value = markup
  tabs.innerHTML = markup
  tabs.querySelector('.active').scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function refresh() {
  previewId = adaptBlank(b) ? b.id : null
  connectionHint = null
  guides = []
  toolbar()
  tabs()
  sidebar()
  draw()
}
function cameraState() {
  const { ox, oy, zoom } = view()
  return { id: b.id, ox, oy, zoom }
}
function visit(camera, remember = true) {
  const from = cameraState()
  const { zoom = from.zoom, ox, oy } = camera
  Object.assign(view(), { zoom, ox, oy })
  laser.clear()
  guides = []
  hover = connectionHint = null
  draw()
  saveView(remember ? from : null)
}
function updateMap() {
  if (!miniMap || !b || drag && !['pan', 'pinch'].includes(drag.mode)) return
  miniMap.update(sheet(), viewport(), stage, mapChanged)
  mapChanged = false
}
function closeMap() {
  miniMap?.dispose()
  miniMap = mapDrag = null
}
function mapJump(x, y, phase) {
  if (phase === 'start') {
    if (drag || edit || mapDrag) return false
    mapDrag = cameraState()
    laser.clear()
    return
  }
  if (!mapDrag || mapDrag.id !== b.id) return
  const from = mapDrag
  if (phase !== 'move') mapDrag = null
  if (phase === 'cancel') return visit(from, false)
  const area = viewport()
  if (Math.hypot(x - area.x - area.w / 2, y - area.y - area.h / 2) * z > .01) {
    Object.assign(view(), centeredView(sheet(), x, y, z))
    draw()
  }
  if (phase === 'end') saveView(from)
}
function showNavigation() {
  const hand = (whiteboard ? dock : $('nav')).querySelector('[data-act="tool:hand"]')
  popup(navigationPanel({ board: b, previous: trail.previous(d.boards, cameraState()),
    scratch: !!scratch, mapOpen: !!miniMap }), hand)
}
function navigate(action) {
  if (action === 'open') return showNavigation()
  if (action === 'scratch') return openScratch()
  if (action === 'map') {
    if (miniMap) return closeMap()
    miniMap = createMiniMap({ jump: mapJump, close: closeMap })
    updateMap()
    return
  }
  if (action === 'back') {
    const back = trail.previous(d.boards, cameraState(), true)
    if (!back) return toast('没有更早的视野')
    if (back.id !== b.id) switchBoard(d.boards.find(p => p.id === back.id), false, true)
    return visit(back, false)
  }
  if (b.infinite) visit(nextScreen(view(), action, W, H, dockHeight()))
}
function bookmark(action, index) {
  if (scratch) return
  const entries = b.bookmarks || []
  const mark = entries[index]
  if (action !== 'add' && !mark) return
  if (action === 'go') {
    const area = viewport()
    if (mark.zoom === z && Math.hypot(mark.x - area.x - area.w / 2, mark.y - area.y - area.h / 2) * z < .01) return
    return visit(centeredView(sheet(), mark.x, mark.y, mark.zoom))
  }
  if (action === 'remove') {
    b.bookmarks = entries.filter((_, i) => i !== index)
    if (!b.bookmarks.length) delete b.bookmarks
    commit()
    return toast('已删除书签，可撤销')
  }
  if (!mark && entries.length >= maxBookmarks) return toast('本页书签已满，请先删除不用的书签')
  const area = viewport()
  const point = { x: area.x + area.w / 2, y: area.y + area.h / 2, zoom: z }
  if (!mark && (Math.max(Math.abs(point.x), Math.abs(point.y)) > 1e8 || z < .00001))
    return toast('当前位置超出书签范围，请移近画布')
  let n = entries.length + 1
  while (entries.some(p => p.name === '书签 ' + n)) n++
  const label = mark?.name ?? '书签 ' + n
  modal(mark ? '重命名书签' : '记住当前视野',
    '<input type="text" id="bookmarkName" aria-label="书签名称" maxlength="' + maxBookmarkName +
    '" required value="' + esc(label) + '">', '确定', () => {
      const name = $('#bookmarkName').value.trim()
      if (!name || /[\u0000-\u001f]/u.test(name)) return false
      if (mark) b.bookmarks = entries.map((p, i) => i === index ? { ...p, name } : p)
      else b.bookmarks = [...entries, { name, ...point }]
      commit()
      toast('已记住「' + name + '」')
    })
  $('#bookmarkName').select()
}
function saveView(from, wheel = false) {
  if (from) trail.record(from, cameraState(), wheel)
  if (view() === b) recordView(current, d)
  persist(false)
}
function zoom(v, x = W / 2, y = H / 2, home = false, wheel = false) {
  const from = cameraState()
  laser.clear()
  connectionHint = null
  guides = []
  const camera = view()
  const r = !v && !home && b.infinite && contentBounds(b.objects)
  if (r) {
    const inset = dockHeight()
    camera.zoom = clamp(Math.min((W - 48) / r.w, (H - inset - 48) / r.h), 0.00001, 10)
    camera.ox = (b.w / 2 - r.x - r.w / 2) * camera.zoom
    camera.oy = (b.h / 2 - r.y - r.h / 2) * camera.zoom - inset / 2
  } else if (!v) {
    camera.zoom = camera.ox = camera.oy = 0
  } else {
    v = clamp(v, b.infinite ? Math.min(0.01, z) : 0.01, 10)
    const page = sheet()
    camera.ox = x - W / 2 - ((x - ox) / z - page.w / 2) * v
    camera.oy = y - H / 2 - ((y - oy) / z - page.h / 2) * v
    camera.zoom = v
  }
  draw()
  saveView(from, wheel)
}
// A single screen-sized, pointer-transparent layer holds the in-flight pen.
// The underlying canvas remains the cache of all settled objects. Any full
// redraw (resize, bitmap arrival, shape recognition) exits this fast path.
const inkLayer = document.createElement('canvas')
inkLayer.id = 'inkLayer'
inkLayer.hidden = true
surface.after(inkLayer)
const live = inkLayer.getContext('2d')
let previousInkBounds
function paintStroke(target, o, matrix = ctx.getTransform()) {
  target.save()
  target.setTransform(matrix)
  if (!b.infinite) {
    target.beginPath()
    target.rect(0, 0, b.w, b.h)
    target.clip()
  }
  render(target, { objects: [o] })
  target.restore()
}
function previewStroke() {
  if (!drag.incremental) return draw()
  // Scale only the transient canvas. Use its actual rounded dimensions to
  // keep both canvases aligned at fractional display scales and view zooms.
  const density = inkLevels[inkLevel].density
  const w = Math.min(surface.width, Math.round(W*density))
  const h = Math.min(surface.height, Math.round(H*density))
  if (!w || !h) return
  if (inkLayer.width !== w || inkLayer.height !== h) {
    inkLayer.width = w
    inkLayer.height = h
  } else if (previousInkBounds) live.clearRect(...previousInkBounds)
  const matrix = new DOMMatrix().scaleSelf(w/surface.width,h/surface.height).multiplySelf(ctx.getTransform())
  const o = drag.o
  const left = (o.x-o.sw/2)*matrix.a+matrix.e
  const top = (o.y-o.sw/2)*matrix.d+matrix.f
  // Include round caps and antialiasing. The next preview can be a different
  // stroke, so clear the old bounds even after cancellation or a view change.
  previousInkBounds = [Math.floor(left)-2, Math.floor(top)-2,
    Math.ceil((o.w+o.sw)*matrix.a)+5, Math.ceil((o.h+o.sw)*matrix.d)+5]
  inkLayer.hidden = false
  paintStroke(live, o, matrix)
}
function draw() {
  if (!b) return
  inkLayer.hidden = true
  if (drag?.incremental) drag.incremental = false
  if (!whiteboard || tool !== 'select' || !sel.length || edit) returnAfterInsert = false
  if (copySource !== sel || edit || tool !== 'select') copySource = null
  showAngle(angleBadge, drag?.hint || drag?.degrees, drag?.pointer, whiteboard)
  W = stage.clientWidth
  H = stage.clientHeight
  const dp = window.devicePixelRatio || 1
  if (surface.width !== Math.round(W * dp) || surface.height !== Math.round(H * dp)) {
    surface.width = Math.round(W * dp)
    surface.height = Math.round(H * dp)
  }
  const pad = W < 750 ? 25 : Math.min(W * 0.057, 72)
  const page = sheet(), camera = view()
  const full = whiteboard && page.bg === slate && Math.abs(page.w / page.h - W / H) < 0.01
  const inset = !page.infinite && !full && !camera.zoom ? dockHeight() : 0
  // Auto-fit must stay within the same range as saved cameras and bookmarks.
  const fit = page.infinite ? 1 : whiteboard ? Math.min(W / page.w, (H - inset) / page.h, 10)
    : Math.min((W - pad * 2) / page.w, (H - 96) / page.h, 2)
  z = camera.zoom || Math.max(0.002, fit)
  if (page.infinite) {
    camera.ox = boundedPan(camera.ox, z)
    camera.oy = boundedPan(camera.oy, z)
  }
  ox = (W - page.w * z) / 2 + camera.ox
  oy = (H - inset - page.h * z) / 2 + camera.oy
  demo.update()
  instruments.update({page:page.id,z,ox,oy,W,H:H-dockHeight()})
  updateMap()
  const paper = $('#paper')
  paper.classList.toggle('framed', !page.infinite && whiteboard && (!full || z !== fit || camera.ox || camera.oy))
  paper.classList.toggle('dotted', showDots(page))
  if (showDots(page)) {
    // Skip intermediate points at small scales. The origin stays fixed to the page.
    const pitch = 24 * z * Math.max(1, Math.ceil(0.5 / z))
    paper.style.backgroundPosition = page.infinite
      ? (ox % pitch - pitch / 2) + 'px ' + (oy % pitch - pitch / 2) + 'px' : ''
    paper.style.setProperty('--pitch', pitch + 'px')
    paper.style.setProperty('--dot', darkPaper(page.bg) ? '#ffffff12' : '#33496644')
  }
  Object.assign(paper.style, {
    left: (page.infinite ? 0 : ox) + 'px',
    top: (page.infinite ? 0 : oy) + 'px',
    width: (page.infinite ? W : page.w * z) + 'px',
    height: (page.infinite ? H : page.h * z) + 'px',
    backgroundColor: page.bg,
  })
  $('#percent').innerHTML = Math.round(z * 100) + '% ' + icon('ChevronDown', 13)
  ctx.setTransform(dp, 0, 0, dp, 0, 0)
  ctx.clearRect(0, 0, W, H)
  ctx.translate(ox, oy)
  ctx.scale(z, z)
  ctx.save()
  if (!page.infinite) {
    ctx.beginPath()
    ctx.rect(0, 0, page.w, page.h)
    ctx.clip()
  }
  // Creating a stroke only appends one object. Keep the indexed neighborhood
  // stable through its pointer moves, including when the pen crosses a tile.
  if (page.infinite && drag?.mode === 'create') nearby = drag.base.concat(drag.o)
  else {
    const transforming = !!edit || (drag && !['pan', 'pinch', 'marquee', 'lasso'].includes(drag.mode))
    nearby = page.infinite ? visibleObjects(b, viewport(), transforming) : b.objects
  }
  refreshImages(nearby)
  const display=flow.preview(b,nearby)
  const join = drag?.join
  if (geometryPick?.preview) {
    const {source,preview,through} = geometryPick
    render(ctx,{objects:display},through ? null : source.id)
    render(ctx,{objects:[preview]})
  } else if (join?.preview) {
    const objects = display.map((o) => o.id === join.preview.id ? join.preview : o)
    render(ctx, { objects }, drag.list[0].id)
    drawJoinTarget(ctx, join.preview, z)
  } else if (drag?.inkPreview) {
    render(ctx, { objects: display }, drag.o.id)
    render(ctx, { objects: [drag.inkPreview] })
  } else render(ctx, { objects: display }, edit?.id)
  drawCoverTabs(ctx,nearby,z)
  ctx.restore()
  handles = []
  moveFrame = null
  if (!page.infinite && !whiteboard && oy >= 32 && !b.zoom) {
    ctx.save()
    ctx.scale(1 / z, 1 / z)
    ctx.fillStyle = '#606e83'
    ctx.font = '12px Segoe UI, Microsoft YaHei, sans-serif'
    ctx.fillText(b.w + ' × ' + b.h, 0, -11)
    ctx.restore()
  }
  if (edit) {
    quickBar.hidden = true
    outline(edit.o, false)
    positionEditor()
    return
  }
  if (geometryPick) {
    quickBar.hidden = true
    const endpoints = axisOf(geometryPick.source)
    const nearTop = endpoints.some(p => oy+p.y*z < 78 && Math.abs(ox+p.x*z-W/2)<250)
    geometryBar.style.top = (nearTop ? H - dockHeight() - geometryBar.offsetHeight - 9 : 9)+'px'
    drawPicker(ctx,geometryPick,z)
    surface.style.cursor = 'crosshair'
    return
  }
  const list = ['create', 'marker', 'lasso'].includes(drag?.mode) || join?.preview ? [] : selected()
  if (curveFocus && !drag && (list.length !== 1 || curveIndex(list[0]) < 0 || list[0].groups.length))
    curveFocus = null
  if (hover && !drag && tool === 'select' && !list.includes(hover) && b.objects.includes(hover))
    outline(hover, false)
  const curve = list.length === 1 && drag?.mode !== 'origin' && focusedCurve(list[0])
  const curveFrame = curve && curveBox(curve, z, whiteboard)
  const adjustable = tool === 'select' || (whiteboard && continuousTool())
  const adjusting = drag?.moved && ['create','move','linePoint','resize','rotate','trim','curveMove','curveResize','origin'].includes(drag.mode)
  if (adjusting || menu.firstElementChild?.previewing && !menu.firstElementChild.classList.contains('study-panel')) {
    const target = drag?.mode === 'create' ? drag.o : list.length === 1 ? curve || list[0] : null
    if (target && isCurve(target.type)) {
      const { x, y, w, h, angle } = target
      ctx.save()
      ctx.translate(x + w / 2, y + h / 2)
      ctx.rotate(angle * Math.PI / 180)
      ctx.translate(-w / 2, -h / 2)
      drawCurveGuides(ctx, target, true, z)
      ctx.restore()
    } else if (target) drawTraceGuides(ctx, target, z)
  }
  if (labDraft && (list.length !== 1 || list[0].id !== labDraft || tool !== 'select')) labDraft = null
  labBar.hidden = !labDraft || !!drag
  if (!pointDraft && list.length && drag?.mode !== 'create') {
    if (list.length > 1) list.forEach((o) => outline(modelFrame(o), false))
    const rotatingGroup = drag?.mode === 'rotate' && list.length > 1
    const border = curveFrame || (rotatingGroup ? { ...drag.originalFrame, angle: drag.degrees || 0 } : frame(list))
    if (!drag && tool === 'select') moveFrame = border
    const single = list.length === 1 && !list[0].groups.length && adjustable && !copySource && list[0]
    const points = (single?.physics || single?.type==='phyRheostat') && (!drag || drag.mode === 'model') ? modelPoints(single) : []
    const grips = single && (!drag || drag.mode === 'linePoint') ? lineGrips(single) : []
    // When resuming a drawing tool, don't cover the next starting point
    // with blue handles (e.g. a terminal on a newly inserted resistor).
    if (tool === 'select' || !whiteboard || !continuousTool() || grips.length || points.length || single?.force != null)
      outline(border, !drag || ['rotate', 'resize', 'trim', 'origin', 'curveResize', 'model'].includes(drag.mode),
        curve ? list[0] : null, grips.length ? grips : points)
    if (grips.length) drawLineGrips(grips)
    if (points.length) modelHandles(ctx, points, handles, z, whiteboard, drag)
  }
  const graphArea = pointDraft || curve?.plot?.nodes ? {W,H,ox,oy,whiteboard,dock:dockHeight()} : null
  if (pointDraft) {
    quickBar.hidden = true
    drawDraft(ctx,pointBar,pointDraft,drag?.mode === 'draftPoint' ? drag.tip : pointDraft.hover,z,graphArea)
    surface.style.cursor = 'crosshair'
    return
  }
  if (curve?.plot?.nodes && tool === 'select' && !copySource && (!drag || drag.mode === 'graphNode'))
    drawNodes(ctx,list[0],curveIndex(list[0]),handles,curveFocus.slot,!!drag,z,graphArea)
  if (!drag && tool === 'select' && !copySource && list.length === 1 && list[0].plot && !list[0].groups.length)
    addStudyHandles(list[0],curveIndex(list[0]),handles,whiteboard)
  if (list.length === 1 && list[0].plot?.lab && !curve && !list[0].groups.length &&
      tool === 'select' && !copySource && (!drag && !labDraft || drag?.mode === 'lab'))
    drawLabHandles(ctx,list[0],handles,z,whiteboard)
  if (polyDraft || drag?.mode === 'poly') drawPolyDraft()
  quickBounds = placeQuickBar(quickBar, !labDraft && !drag && adjustable ? list : [], handles, nearby,
    { W, H, ox, oy, z, whiteboard, drawing: whiteboard && tool !== 'select', copying: !!copySource, curveFrame,
      repeat: returnAfterInsert && lastInsertion && lastInsertion.id===list[0]?.id && list.length===1 && !curve && !copySource
        ? pinned(lastInsertion.kind) : null, curveIndex: list.length === 1 ? curveIndex(list[0]) : -1 })
  if (list[0]?.physics && !quickBar.hidden)
    quickBar.querySelector('[data-act="modelSnap"]')?.setAttribute('aria-pressed', modelSnap)
  if (drag?.mode === 'lasso') drawLasso(ctx, drag.points, z)
  if (drag?.inkLock) {
    const shape = drag.inkPreview
    if (shape.type === 'line') {
      for (const point of lineEnds(shape)) drawSite(point, false)
    } else {
      const c = center(shape)
      const inset = shape.type === 'ellipse' ? Math.SQRT1_2 : 1
      for (const x of [-1, 1]) for (const y of [-1, 1])
        drawSite(rotate({ x: c.x + x * inset * shape.w / 2, y: c.y + y * inset * shape.h / 2 }, c, shape.angle), false)
    }
  }
  if (drag?.mode === 'marquee') {
    const r = drag.r
    ctx.fillStyle = '#3167ee17'
    ctx.strokeStyle = '#2763ed'
    ctx.lineWidth = 1 / z
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.strokeRect(r.x, r.y, r.w, r.h)
  }
  for (const g of guides) {
    if (g.kind) {
      drawSmartGuide(ctx, g, z)
      continue
    }
    ctx.beginPath()
    ctx.strokeStyle = '#f51694'
    ctx.lineWidth = 1.1 / z
    if (g.axis === 'x') {
      ctx.moveTo(g.pos, g.from)
      ctx.lineTo(g.pos, g.to)
    } else {
      ctx.moveTo(g.from, g.pos)
      ctx.lineTo(g.to, g.pos)
    }
    ctx.stroke()
  }
  if (connectionHint) {
    for (const p of connectionHint.sites)
      if (p.site !== connectionHint.point?.site) drawSite(p, false)
    if (connectionHint.point) drawSite(connectionHint.point, true)
  }
  surface.style.cursor = cursor()
}
function drawSite(p, active) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(p.x, p.y, (active ? 5.5 : 4) / z, 0, 2 * Math.PI)
  ctx.fillStyle = active ? '#00865c' : '#2763ed'
  ctx.lineWidth = 2 / z
  ctx.strokeStyle = '#fff'
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}
// A selected child has a tight ink frame, but the gold origin still belongs
// to the parent and trim tabs follow the full sampling window.
function relativeOrigin(axes, frame) {
  const p = plotOrigin(axes)
  if (axes === frame) return p
  const world = rotate({ x: axes.x + p.x, y: axes.y + p.y }, center(axes), axes.angle)
  const local = rotate(world, center(frame), -frame.angle)
  return { x: local.x - frame.x, y: local.y - frame.y }
}
function outline(o, full, parent = null, points = []) {
  const c = center(o),
    w = o.w,
    h = o.h
  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.rotate((o.angle * Math.PI) / 180)
  ctx.translate(-w / 2, -h / 2)
  ctx.strokeStyle = full ? '#2064fa' : '#216dffb5'
  ctx.lineWidth = (full ? 1.5 : 1) / z
  ctx.fillStyle = '#fff'
  // A decomposed force already has a projection on each side of the frame.
  if (o.force != null && (o.components || o.analysis?.resolve || tool === 'force')) {
    const gap = 6 / z
    ctx.strokeRect(-gap, -gap, w + 2 * gap, h + 2 * gap)
  } else if (!o.trace && !o.wire) ctx.strokeRect(0, 0, w, h)
  if (full && drag?.mode === 'origin') {
    drawOriginHandle(ctx, o, plotOrigin(o), z, whiteboard, drag)
  } else if (full) {
    const axes = parent || o
    const origin = canDragOrigin(axes) && tool === 'select' && !copySource ? relativeOrigin(axes, o) : null
    if (origin) {
      handles.push({ k: 'origin', radius: originRadius(), axes,
        ...rotate({ x: o.x + origin.x, y: o.y + origin.y }, c, o.angle) })
    }
    const marks = { nw: [0, 0], ne: [w, 0], se: [w, h], sw: [0, h] }
    const crowded = (x, y) => {
      if (!points.length) return false
      const p = rotate({ x: o.x + x, y: o.y + y }, c, o.angle)
      return points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) * z < (whiteboard ? 30 : 22))
    }
    if (!parent) {
      let y = -26 / z
      while (crowded(w / 2, y)) y -= 24 / z
      marks.rotate = [w / 2, y]
      ctx.beginPath()
      ctx.moveTo(w / 2, o.trace?.kind === 'dimension' ? -16 / z : 0)
      ctx.lineTo(w / 2, y)
      ctx.stroke()
    }
    if (!isPhysics(o) && !o.vertices && w * z > 52) Object.assign(marks, { n: [w / 2, 0], s: [w / 2, h] })
    if (!isPhysics(o) && !o.vertices && h * z > 52) Object.assign(marks, { e: [w, h / 2], w: [0, h / 2] })
    for (const [k, point] of Object.entries(marks)) {
      if (lineType(o.type) && !(o.flipY ? ['ne', 'sw', 'rotate'] : ['nw', 'se', 'rotate']).includes(k))
        continue
      let [x, y] = point
      let anchor
      // Keep a gold control directly on the arrow tip or bob. Displace
      // the blue resize handle instead, keeping its true anchor for drag.
      if (k !== 'rotate' && crowded(x, y)) {
        anchor = rotate({ x: o.x + x, y: o.y + y }, c, o.angle)
        ctx.beginPath()
        ctx.moveTo(x, y)
        while (crowded(x, y)) {
          x += (k.includes('w') ? -1 : 1) * 12 / z
          y += (k.includes('n') ? -1 : 1) * 12 / z
        }
        ctx.lineTo(x, y)
        ctx.stroke()
      }
      if (origin && k !== 'rotate' && Math.hypot(x - origin.x, y - origin.y) * z < originRadius() + 7) {
        anchor = rotate({ x: o.x + x, y: o.y + y }, c, o.angle)
        const [u, v] = offsetResizeHandle(o, k, x, y, origin, z)
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(u, v)
        ctx.stroke()
        x = u
        y = v
      }
      if (tool === 'force' && o.force != null && k !== 'rotate' && handleLink(o, k) === 'startLink') {
        drawSite({ x, y }, true)
        continue
      }
      handles.push({ k, anchor, curve: !!parent, radius: (parent || isPhysics(o) || lineType(o.type)) && whiteboard ? 12 : 7,
        ...rotate({ x: o.x + x, y: o.y + y }, c, o.angle) })
      if (k !== 'rotate' && lineType(o.type) && o[handleLink(o, k)]) {
        drawSite({ x, y }, true)
        continue
      }
      ctx.beginPath()
      if (k === 'rotate' || lineType(o.type) || parent)
        ctx.arc(x, y, (parent && whiteboard ? 6 : 4.7) / z, 0, 2 * Math.PI)
      else ctx.rect(x - 3.7 / z, y - 3.7 / z, 7.4 / z, 7.4 / z)
      ctx.fill()
      ctx.stroke()
    }
    if (origin) drawOriginHandle(ctx, o, origin, z, whiteboard)
    if (parent) {
      const curve = focusedCurve(parent)
      const pos = rotate(center(curve), c, -o.angle)
      ctx.translate(pos.x - o.x - curve.w / 2, pos.y - o.y - curve.h / 2)
      if (isCurve(curve.type)) trimHandles(curve, center(curve), relativeOrigin(parent, curve))
    } else if (isCurve(o.type)) trimHandles(o, c, origin)
  }
  ctx.restore()
}
// Gold tabs sit below the regular size handles. They follow the two domain
// boundaries even when the curve itself leaves the frame or has two branches.
function trimHandles(o, c, origin) {
  const { xMin, xMax } = o.plot
  ctx.save()
  ctx.scale(1 / z, 1 / z)
  const h = o.h * z
  // Leave room to grab the origin when it lies on the bottom edge.
  const gap = origin ? (o.h - origin.y) * z : Infinity
  let baseline = h + (gap > -40 ? Math.max(0, originRadius() - 5 - gap) : 0)
  const tabX = (key) => (o.plot[key] - xMin) / (xMax - xMin) * o.w * z
  if (handles.some((handle) => handle.curve)) {
    // A horizontal trace near the bottom of its sampling window can put
    // the resize grip directly over a trim tab. Move both tabs together.
    const left = tabX('start') - 7, right = tabX('end') + 7
    for (const handle of handles) {
      if (!handle.curve) continue
      const p = rotate(handle, c, -o.angle)
      const x = (p.x - o.x) * z, y = (p.y - o.y) * z
      const clearance = handle.radius + 12
      if (Math.min(Math.abs(x - left), Math.abs(x - right)) < clearance)
        baseline = Math.max(baseline, y + clearance - 18)
    }
    ctx.save()
    ctx.strokeStyle = '#db950080'
    ctx.setLineDash([3, 5])
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(left + 7, baseline + 14)
    ctx.lineTo(right - 7, baseline + 14)
    ctx.stroke()
    ctx.restore()
  }
  for (const k of ['start', 'end']) {
    const value = o.plot[k]
    const x = tabX(k)
    const active = drag?.mode === 'trim' && drag.k === k
    const dir = k === 'start' ? -1 : 1
    const cx = x + dir * 7, cy = baseline + 18
    handles.push({ k, radius: 10, ...rotate({ x: o.x + cx / z, y: o.y + cy / z }, c, o.angle) })
    ctx.strokeStyle = '#db8300'
    ctx.lineWidth = 1.5
    if (active) {
      ctx.beginPath()
      ctx.setLineDash([4, 4])
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
      ctx.setLineDash([])
      const text = String(+value.toPrecision(7))
      ctx.font = 'bold 13px Segoe UI'
      ctx.textAlign = 'center'
      const w = ctx.measureText(text).width + 16
      ctx.fillStyle = '#26354c'
      ctx.beginPath()
      ctx.roundRect(x - w / 2, baseline + 32, w, 24, 6)
      ctx.fill()
      ctx.fillStyle = 'white'
      ctx.fillText(text, x, baseline + 49)
    }
    ctx.beginPath()
    ctx.moveTo(x, baseline + 5)
    ctx.lineTo(x, cy + 7)
    ctx.lineTo(cx + dir * 6, cy + 7)
    ctx.lineTo(cx + dir * 6, cy - 4)
    ctx.closePath()
    ctx.fillStyle = active ? '#ffae19' : '#ffcf53'
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}
function cursor(handle, inFrame = false) {
  if (labDraft) return 'crosshair'
  if (handle === 'labHandle' || drag?.mode === 'lab') return drag ? 'grabbing' : 'grab'
  if (handle === 'study' || drag?.mode === 'study' || handle === 'graphNode' || drag?.mode === 'graphNode' || handle === 'linePoint' || drag?.mode === 'linePoint' || handle === 'model' || drag?.mode === 'model') return drag ? 'grabbing' : 'grab'
  if (drag?.mode === 'marker') return 'grabbing'
  if (drag?.mode === 'trim' || handle === 'start' || handle === 'end') return 'ew-resize'
  if (drag?.mode === 'pan' || drag?.mode === 'origin') return 'grabbing'
  if (space || tool === 'hand') return 'grab'
  if (tool === 'eraser') return 'none'
  if (tool !== 'select') return tool === 'text' ? 'text' : 'crosshair'
  if (handle) return handle === 'rotate' || handle === 'origin' ? 'grab' : handle + '-resize'
  if (drag?.originalObjects || drag?.curveCopy || (copySource && (inFrame || (hover && sel.includes(unit(hover)))))) return 'copy'
  return hover || inFrame || drag?.mode === 'move' || drag?.mode === 'curveMove' ? 'move' : 'default'
}
function pos(e) {
  const rect = surface.getBoundingClientRect()
  return { x: (e.clientX - rect.left - ox) / z, y: (e.clientY - rect.top - oy) / z }
}
const at = (p) => nearby.findLast((o) => hit(o, p, z))
// Only extend dragging to empty space in the drawn frame. Keep ordinary
// hit testing for picking individual objects, connectors and context menus.
function insideFrame(p) {
  const f = moveFrame
  if (!f) return false
  const q = rotate(p, center(f), -f.angle)
  return q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h
}
const knob = (p) => handles.find((h) => Math.hypot(p.x - h.x, p.y - h.y) * z <= (h.radius || 7)) ||
  onModelArc(p, handles, z, whiteboard)
const originRadius = () => whiteboard ? 16 : 11
const canDragOrigin = (o) => isPlot(o?.type) && o.plot.axes && !o.groups.length
function originContact(o, p) {
  if (!canDragOrigin(o)) return null
  const local = rotate(p, center(o), -o.angle)
  const x = local.x - o.x, y = local.y - o.y
  return hitOrigin(ctx, o, x, y, originRadius() / z) ? { x, y } : null
}
function updateOrigin(e) {
  const original = drag.list[0]
  const x = (e.clientX - drag.sx) / z, y = (e.clientY - drag.sy) / z
  const delta = rotate({ x, y }, { x: 0, y: 0 }, -original.angle)
  drag.snap = d.snap && !e.altKey
  const radius = drag.kind === 'touch' ? 20 : 12
  const { plot, snapped } = moveOrigin(original, delta, drag.snap ? radius / z : 0, drag.contact)
  drag.snapped = snapped
  replace([{ ...original, plot }])
  const edited = focusedCurve({ ...original, plot }) || {...original,plot}
  for (const field of panel.querySelectorAll('input[type=number][data-plot]'))
    field.value = plotNumber(edited.plot,field.dataset.plot,edited.type)
}
function lineGrips(o) {
  if (o.wire) return wireGrips(o)
  if (o.math) return mathHandles(o)
  if (o.trace) return traceControls(o)
  if (o.quickCurve) return mathControls(o)
  if (o.vertices) return polyGrips(o, z, vertex)
  return []
}
function gripPlace(point, occupied) {
  return nextButton(point, occupied, { W, H: H - dockHeight(), ox, oy, z })
}
function drawLineGrips(points) {
  const gap = whiteboard ? 27 : 20
  for (const point of points) {
    let pos = point
    const near = (q) => handles.some((h) => Math.hypot(q.x - h.x, q.y - h.y) * z < gap)
    if (point.remove) pos = gripPlace(point, handles)
    else if (near(point)) {
      if (point.add) continue
      for (let i = 0; i < 24 && near(pos); i++) {
        const a = i * Math.PI / 4, r = gap * (1 + Math.floor(i / 8)) / z
        pos = { x: point.x + Math.cos(a) * r, y: point.y + Math.sin(a) * r }
      }
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(point.x, point.y)
      ctx.lineTo(pos.x, pos.y)
      ctx.lineWidth = 1.4 / z
      ctx.strokeStyle = '#ffc643'
      ctx.stroke()
      ctx.restore()
    }
    handles.unshift({ k: 'linePoint', point, x: pos.x, y: pos.y, radius: point.remove ? 22 : whiteboard ? 15 : 10 })
    controlDisc(ctx, pos, z, point.remove ? 'remove' : point.add ? 'add' : '')
  }
}

// An unfinished polyline is a view overlay, never an object in a draft,
// export or undo checkpoint. Commit only after ✓, a double tap or Enter.
function polyTarget(e, p) {
  return lineTarget(e, p, null, polyDraft?.points.at(-1)).point
}
function polyObject(points) {
  const o = make('polyPath', points[0].x, points[0].y, 1, 1)
  return fitPoly(startLine(o, linePresets.line, autoColor(sheet().bg)), points)
}
function drawPolyDraft() {
  const points = polyDraft?.points || []
  const tip = drag?.mode === 'poly' ? !drag.finish && drag.tip : polyDraft?.hover
  const vs = tip ? [...points, tip] : points
  if (vs.length > 1) render(ctx, { objects: [polyObject(vs)] })
  for (const p of points) drawSite(p, false)
  if (tip) drawSite(tip, true)
  if (points.length > 1) {
    const pos = gripPlace(points.at(-1), points)
    handles.push({ k: 'polyFinish', ...pos, radius: 23 })
    controlDisc(ctx, pos, z, 'done')
  }
}
function finishPoly(resume = true) {
  if (!polyDraft || polyDraft.points.length < 2) return
  const o = polyObject(polyDraft.points)
  polyDraft = null
  b.objects.push(o)
  if (resume) {
    choose([o])
    finishDrawing()
  }
  commit()
}
function endPoly(e) {
  const { finish } = drag
  const p = polyTarget(e, pos(e))
  drag = null
  connectionHint = null
  guides = []
  if (finish) return finishPoly()
  const now = performance.now()
  polyDraft ??= { points: [] }
  const points = polyDraft.points, last = points.at(-1)
  const dist = last ? Math.hypot(last.x - p.x, last.y - p.y) * z : Infinity
  if (points.length >= 2 && now - polyDraft.time < 480 && dist < 13) return finishPoly()
  if (dist >= 3) points.push({ x: p.x, y: p.y })
  polyDraft.time = now
  polyDraft.hover = null
  if (points.length === 2048) return finishPoly()
  toolbar()
  draw()
}

function lineDefaults(slot) {
  if (!linePresets[slot]) {
    const inherited = shapeStyles.get('线条与连接符')
    linePresets[slot] = { ...initialLine(slot, inherited), snap: d.snap }
  }
  return linePresets[slot]
}

function continuousTool() {
  const preset = drawingPreset()
  return preset ? preset.pin : ['pen', 'select', 'force'].includes(tool) || pinned(tool)
}

function rememberMode() {
  if (!whiteboard || returnAfterInsert || !continuousTool()) return
  const preset = drawingPreset()
  previousMode = preset ? { tool, slot: activeSlot, preset: { ...preset } } : { tool }
}

function resumeMode() {
  const { tool: former, slot, preset } = previousMode
  activeSlot = null
  if (preset) {
    if (!pinned(preset.kind)) {
      tool = 'pen'
      return
    }
    activeSlot = slot
    if (linePresets[slot].kind !== preset.kind) linePresets[slot] = { ...preset }
  }
  tool = former
}

function finishDrawing() {
  if (!whiteboard) {
    if (tool !== 'pen') tool = 'select'
    return
  }
  if (continuousTool()) rememberMode()
  // Keep uninterrupted writing and the dedicated common-origin force tool.
  if (tool === 'pen') {
    sel = []
    return
  }
  if (tool === 'force') return
  if (tool === 'cover') return resumeMode()
  const preset = drawingPreset()
  lastInsertion = { id:sel[0], tool, slot:activeSlot, kind:preset?.kind || tool }
  if (previousMode.tool === 'select') previousMode = {tool:'pen'}
  returnAfterInsert = true
  activeSlot = null
  tool = 'select'
}

function returnToDrawing() {
  returnAfterInsert = false
  sel = []
  curveFocus = copySource = hover = null
  resumeMode()
  toolbar()
  sidebar()
  draw()
}

function openLineTool(slot, el) {
  const preset = lineDefaults(slot)
  popup(lineMenu(preset, (patch) => {
    if (polyDraft && patch.kind && patch.kind !== 'poly') finishPoly(false)
    if (patch.pin != null) {
      pins.set(preset.kind, patch.pin)
      if (!patch.pin && previousMode.preset?.kind === preset.kind) previousMode = { tool: 'pen' }
    }
    if (patch.kind) patch.pin = pinned(patch.kind)
    Object.assign(preset, patch)
    if (patch.kind) {
      sel = []
      selectTool(lineTypeFor(preset.kind), slot, true)
      return { pin: preset.pin }
    }
    previewTools(dock, linePresets)
    if (polyDraft) draw()
  }, hideMenu, { reposition: positionBoardMenu }), el)
}

function applyLineObject(o, live) {
  if (selected()[0]?.id !== o.id) return
  replace([o])
  if (live) {
    invalidateTiles()
    draw()
  } else commit()
}
function stopGeometry() {
  geometryPick = null
  geometryBar.hidden = true
}
function clearGeometryHover() {
  if (geometryPick) geometryPick.target = geometryPick.point = geometryPick.tip = geometryPick.preview = null
}
function openDiagram(list,anchor) {
  const [source,second] = diagramTargets(list,sel)
  if (!source) return
  copySource = null
  popup(diagramPanel(source,second,{
    close: hideMenu,
    apply(next) {
      replace([next])
      commit()
      const current = b.objects.find(o=>o.id===next.id)
      // The panel gains a row of controls after the first construction.
      queueMicrotask(() => {
        if (menuAnchor===anchor && anchor.isConnected && quickBar.contains(anchor)) positionBoardMenu()
      })
      return current
    },
    pick(o,key) {
      hideMenu()
      closeProps()
      geometryPick = startPick(geometryBar,o,key)
      hover = null
      toolbar()
      draw()
    },
  }),anchor)
}
function geometryPreview(e,down=false) {
  const g = geometryPick
  if (!g) return
  const p = pos(e)
  if (g.through) {
    if (down || drag?.mode!=='geometry') {
      const snap = d.snap && !e.altKey
      const point = snap && findConnection(nearby,p,z)?.point
      g.point = point || smartPoint(nearby,p,z,{snap,guides:false}).point
      g.tip = null
    } else g.tip = p
    g.preview = previewLine(g,z,darkPaper(sheet().bg)?'#71d9ff':'#1761bc')
  } else {
    g.target = pickReference(g,nearby,p,z)
    g.preview = g.target && analysisChange(g.source,g.key,g.target)
  }
  draw()
}
function finishGeometry(horizontal=false) {
  const g = geometryPick
  if (!g) return
  const next = horizontal ? analysisChange(g.source,g.key,null) : g.preview
  if (!next) {
    clearGeometryHover()
    return draw()
  }
  stopGeometry()
  if (g.through) b.objects.push(next)
  else replace([next])
  choose([next])
  curveFocus = null
  commit()
}

function openLineMath(o, el) {
  popup(mathPanel(o, applyLineObject, hideMenu), el)
}
function openLineStyle(o, el, focusLabel = false) {
  const state = lineState(o, snapLines(lineFamilyOf(o)))
  const options = { edit: true, focusLabel, reposition: positionBoardMenu,
    fields: o.trace ? traceFields(o) : [],
    math: o.quickCurve ? () => openLineMath(o, el) : null }
  popup(lineMenu(state, (patch, live) => {
    if (patch.snap != null) {
      lineDefaults(lineFamilyOf(o)).snap = patch.snap
      return
    }
    const next = modifyLine(o, patch, autoColor(sheet().bg))
    if (!live) o = next
    applyLineObject(next, live)
    if (patch.kind) return { snap: snapLines(lineFamilyOf(next)) }
  }, hideMenu, options), el)
}

function selectTool(t, slot = null, fromPreset = false) {
  demo.escape()
  laser.clear()
  if (!fromPreset) rememberMode()
  returnAfterInsert = false
  if (t !== 'polyPath') polyDraft = null
  activeSlot = slot
  vertex = null
  copySource = null
  tool = t
  hover = null
  connectionHint = null
  guides = []
  toolbar()
  draw()
}
function applyTextStyle(o, bg) {
  // Paper contrast supplies the default until the user explicitly picks a color.
  if (darkPaper(bg)) o.fill = '#ffffff'
  Object.assign(o, textStyle)
}
function editor(o) {
  edit = { id: o.id, o }
  const el = document.createElement('textarea')
  el.id = 'editor'
  el.spellcheck = false
  el.value = o.text
  el.maxLength = 1000000
  el.setAttribute('aria-label', '编辑文字')
  stage.append(el)
  el.oninput = () => {
    applyPageSize()
    positionEditor()
    // Keep an in-progress draft even when the user has not left the text box yet.
    o.text = el.value
    persist()
  }
  el.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.ctrlKey && e.code==='Equal' && el.selectionEnd>el.selectionStart) {
      e.preventDefault()
      const text = textScript(el.value.slice(el.selectionStart,el.selectionEnd),e.shiftKey)
      if (text==null) return toast('文字上下标支持数字和 + − = ( )，其他内容可用「数学 → 公式」')
      el.setRangeText(text,el.selectionStart,el.selectionEnd,'select')
      el.oninput()
      return
    }
    if (e.key === 'Escape' || (e.key === 'Enter' && e.ctrlKey)) {
      e.preventDefault()
      el.blur()
    }
  }
  el.onblur = () => {
    o.text = el.value
    el.remove()
    edit = null
    if (!o.text.trim()) {
      b.objects = b.objects.filter((a) => a !== o)
      sel = []
    }
    commit()
    persist(false)
  }
  draw()
  el.focus({ preventScroll: true })
  el.select()
}
function positionEditor() {
  const o = edit.o,
    el = $('#editor')
  Object.assign(el.style, {
    left: ox + (o.x + o.w / 2) * z + 'px',
    top: oy + (o.y + o.h / 2) * z + 'px',
    font: font(o),
    fontKerning: 'none',
    lineHeight: String(o.leading),
    letterSpacing: o.spacing + 'px',
    color: o.fill,
    opacity: o.opacity / 100,
    textDecoration: o.underline ? 'underline' : 'none',
    textAlign: o.align,
    width: o.w + 'px',
    height: o.h + 'px',
    transform:
      'scale(' + z + ') rotate(' + o.angle + 'deg) translate(' + -o.w / 2 + 'px,' + -o.h / 2 + 'px)',
  })
  // Only expand the input surface. The canvas keeps the actual frame outline.
  el.style.height = Math.max(o.h, el.scrollHeight) + 'px'
  el.scrollTop = el.scrollLeft = 0
}
function rectangle(a, p) {
  return { x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), w: Math.abs(p.x - a.x), h: Math.abs(p.y - a.y) }
}
function targetList(related) {
  const omit = new Set(related)
  return [
    ...(b.infinite ? [] : [{ x: 0, y: 0, w: b.w, h: b.h, board: true }]),
    ...units(nearby.filter((o) => !o.hidden && !sel.includes(unit(o)) && !omit.has(o))).map(box),
  ]
}
function lineTarget(e, p, o, start, other, forceOrigin = false) {
  const drafting = whiteboard && (drawingPreset() || (o && ['line', 'arrow', 'polyPath'].includes(o.type) && o.force == null))
  const snap = (drafting ? snapLines(drawingPreset() ? activeSlot : lineFamilyOf(o)) : d.snap) && !e.altKey
  guides = []
  connectionHint = snap ? findConnection(nearby, p, z) : null
  if (connectionHint?.point) {
    const id = connectionHint.target.id, { site } = connectionHint.point
    if (id !== other?.id || site !== other.site)
      return { point: connectionHint.point, link: { id, site } }
    // Do not collapse the line by snapping both ends to the very same site.
    connectionHint.point = null
  }
  if (snap && (o?.wire || (!o && tool==='wire'))) {
    const point=wireFoot(nearby,p,10/z,o?.id)
    if (point) {
      connectionHint={target:null,sites:[],point:{...point,site:'junction'}}
      return {point,branch:true}
    }
  }
  const { point, lines, anchor } = smartPoint(nearby, p, z, {
    start, exclude: o?.id, snap, guides: d.guides && !e.altKey && (!drafting || snap), shift: e.shiftKey, forceOrigin,
    equal: drafting && snap,
  })
  guides = lines
  if (forceOrigin && anchor?.site === 'center')
    return { point, link: { id: anchor.id, site: 'center' } }
  return { point }
}
function showRubber(p) {
  rubber.hidden = false
  rubber.classList.toggle('object', eraseMode === 'object')
  Object.assign(rubber.style, {
    width: eraseSize + 'px', height: eraseSize + 'px',
    left: ox + p.x * z + 'px', top: oy + p.y * z + 'px',
  })
}
const touches = boardTouch(surface, {
  busy: () => !!drag,
  remember: () => ({ sel, ratio, copySource, tool, curveFocus, returnAfterInsert, activeSlot }),
  rewind(before, keepPan) {
    if (keepPan && drag?.mode === 'pan') touchStartView = drag.from
    rewindDrag(keepPan)
    ;({ sel, ratio, copySource, tool, curveFocus, returnAfterInsert, activeSlot } = before)
    if (!keepPan) refresh()
  },
  begin(at) {
    touchStartView ??= cameraState()
    laser.clear()
    drag = { mode: 'pinch' }
    const origin = { x: (at.x - ox) / z, y: (at.y - oy) / z, z }
    draw()
    return origin
  },
  move(origin, at, factor) {
    // Pin the world point under the original midpoint to the live midpoint.
    // Using the fitted scale also handles a fixed page with a dock inset.
    const page = sheet(), camera = view()
    const scale = clamp(origin.z * factor, Math.min(0.01, origin.z), 10)
    camera.ox = at.x - W / 2 - (origin.x - page.w / 2) * scale
    camera.oy = at.y - H / 2 - (origin.y - page.h / 2) * scale
    camera.zoom = scale
    draw()
    if (!zoomBadge.hidden || Math.abs(factor - 1) > 0.002) {
      zoomBadge.textContent = (z >= 0.01 ? Math.round(z * 100) : Number((z * 100).toPrecision(2))) + '%'
      zoomBadge.hidden = false
    }
  },
  hide() { zoomBadge.hidden = true },
  finish() {
    zoomBadge.hidden = true
    drag = null
    refresh()
    saveView(touchStartView)
    touchStartView = null
  },
})
function curveAt(o, p) {
  if (!o?.plot?.curves?.length || o.groups.length) return -1
  const local = rotate(p, center(o), -o.angle)
  return hitGraphCurve(ctx, o, local.x - o.x, local.y - o.y, 5 / z, curveIndex(o))
}

// Preview only. Leaving the frame, pressing Esc or starting a pinch must
// leave the standalone object and the original axes intact.
function previewJoin(e, p) {
  const source = drag.list[0]
  const axes = d.snap && !e.altKey && joinTarget(nearby, source, p,
    (drag.kind === 'touch' ? 24 : 15) / z, drag.join?.id)
  if (!axes) {
    drag.join = null
    return false
  }
  if (axes.id !== drag.join?.id) {
    drag.join = { id: axes.id }
    try {
      drag.join.preview = { ...axes, plot: joinCurve(axes, source) }
    } catch (error) {
      drag.join.error = error.message
    }
  }
  if (!drag.join.preview) return false
  guides = []
  return true
}

function finishJoin({ join, list }) {
  const target = join.preview
  const id = list[0].id
  b.objects = b.objects.filter((o) => o.id !== id)
  replace([target])
  // Connectors follow the new frame. commit() updates their endpoints.
  for (const o of b.objects)
    for (const key of ['startLink', 'endLink'])
      if (o[key]?.id === id) o[key] = { ...o[key], id: target.id }
  choose([target])
  curveFocus = { id: target.id, index: target.plot.curves.length - 1 }
  copySource = hover = null
  panel.scrollTop = 0
  return target
}

let lastHold
function setMarker(value) {
  const { list, mark } = drag
  try {
    replace([editMarker(list[0], mark.index, mark.curve, mark.slot, value)])
    drag.moved = true
  } catch (error) {
    toast(error.message)
  }
}

// Keep long-press and movement mutually exclusive. Infrared touch panels
// need a larger slop radius than a mouse, including after the timer fires.
function armMarker(e, p) {
  const gesture = drag
  if (gesture?.list?.length !== 1 || !['move', 'curveMove', 'origin'].includes(gesture.mode) ||
      e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || copySource) return
  const owner = gesture.list[0], index = curveIndex(owner)
  const curve = focusedCurve(owner) || owner
  if (!isCurve(curve.type) || owner.groups.length) return
  const touch = e.pointerType === 'touch'
  const existing = pickMarker(ctx, curve, p, (touch ? 15 : 9) / z)
  const markers = curve.plot.markers || []
  const mark = gesture.mark = {
    curve, index, slot: existing >= 0 ? existing : markers.length, slop: touch ? 9 : 4,
  }
  if (existing >= 0 && gesture.mode !== 'origin') {
    gesture.mode = 'marker'
    gesture.joinable = false
  }
  gesture.hold = setTimeout(() => {
    if (gesture !== drag || gesture.moved) return
    const value = existing < 0 && markerAt(ctx, curve, p, (touch ? 12 : 7) / z)
    if (existing < 0 && !value) return
    gesture.mode = 'marker'
    gesture.joinable = false
    mark.removed = existing >= 0
    lastHold = { x: e.clientX, y: e.clientY, time: performance.now() }
    setMarker(value)
    draw()
  }, 480)
}

function moveMarker(p) {
  const { curve, slot, removed } = drag.mark
  if (removed) return
  const value = markerAt(ctx, curve, p)
  if (!value) return
  if (curve.plot.markers?.[slot]?.guides === false) value.guides = false
  setMarker(value)
}

// Keep the parent in drag.list for rollback. Copy-drag creates a second
// entry once, after the drag threshold, never a second set of axes.
function updateCurveDrag(e) {
  const source = drag.list[0]
  const resizing = drag.mode === 'curveResize'
  if (drag.failed) return
  let dx = (e.clientX - drag.sx) / z, dy = (e.clientY - drag.sy) / z
  try {
    if (!drag.base) {
      drag.base = source
      if (!resizing && (drag.duplicate || e.ctrlKey || e.metaKey)) {
        drag.duplicate = true
        const plot = appendCurve(source, copyCurve(source, drag.index))
        drag.base = { ...source, plot }
        drag.curveCopy = true
        drag.sourceIndex = drag.index
        drag.index = plot.curves.length - 1
        curveFocus = { id: source.id, index: drag.index }
        copySource = null
      }
    }
    if (!resizing && e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0
      else dx = 0
    }
    const plot = resizing
      ? resizeCurve(drag.base, drag.index, drag.k, dx, dy, e.shiftKey)
      : moveCurve(drag.base, drag.index, dx, dy)
    const next = { ...source, plot }
    replace([next])
    updateTransformFields(next, drag.index)
  } catch (error) {
    if (drag.duplicate && !drag.curveCopy) drag.failed = true
    toast(error.message)
  }
}
// Keep the original samples until release. A short rest previews the
// geometry; moving again continues the same uninterrupted pen stroke.
function sampleInk(e, end = false) {
  const gesture = drag
  const rest = gesture.rest
  const steady = rest && Math.hypot(e.clientX - rest.x, e.clientY - rest.y) <
      (gesture.kind === 'touch' ? 9 : 5)
  if (gesture.inkLock) {
    gesture.inkPreview = steady ? gesture.inkLock : refineInk(gesture.inkLock,
      e.clientX - rest.x, e.clientY - rest.y, z, d.snap && !e.altKey, e.shiftKey, gesture.o)
    return true
  }
  if (gesture.inkPreview && steady) return false
  const changed = gesture.ink(e)
  if (!smartInk || gesture.marker || end || !changed || steady) {
    if (end) gesture.inkPreview = null
    return changed
  }
  gesture.inkPreview = null
  clearTimeout(gesture.hold)
  const shape = gesture.o
  if (Math.max(shape.w, shape.h) * z >= 32) {
    gesture.rest = { x: e.clientX, y: e.clientY }
    const snap = d.snap && !e.altKey
    gesture.hold = setTimeout(() => {
      if (drag !== gesture) return
      gesture.inkPreview = recognizeInk(shape, z, snap)
      if (!gesture.inkPreview) return
      draw()
      // Give the user a chance to resume writing before locking the geometry.
      gesture.hold = setTimeout(() => {
        if (drag !== gesture) return
        gesture.inkLock = gesture.inkPreview
        draw()
      }, 400)
    }, 520)
  }
  return changed
}

function sampleLasso(e) {
  const rect = surface.getBoundingClientRect()
  function add(point) {
    const x = (point.clientX - rect.left - ox) / z, y = (point.clientY - rect.top - oy) / z
    const last = drag.points.at(-1)
    if (Math.hypot(x - last.x, y - last.y) * z < 2) return
    if (drag.points.length >= 2048) drag.points = drag.points.filter((_, i) => i % 2 === 0)
    drag.points.push({ x, y })
  }
  for (const point of e.getCoalescedEvents?.() || []) add(point)
  add(e)
}
surface.onpointerdown = (e) => {
  if (!b || mapDrag || e.button === 2) return
  if (edit) $('#editor').blur()
  if (whiteboard && touches.down(e)) return
  if (drag) return
  surface.focus({ preventScroll: true })
  const p = pos(e), handle = knob(p)
  const state = { p, sx: e.clientX, sy: e.clientY, id: e.pointerId, kind: e.pointerType, moved: false }
  connectionHint = null
  guides = []
  surface.setPointerCapture(e.pointerId)
  if (returnAfterInsert && !space && e.button === 0 && !handle && !labDraft && !pointDraft &&
      !geometryPick && !e.shiftKey && !e.ctrlKey && !e.metaKey && !insideFrame(p) && !at(p)) {
    // A tap must leave neither a dot nor a default-size shape. Retain the
    // original contact so a drag can start at that exact position.
    drag = { ...state, mode:'resume', down:e }
    return
  }
  startCanvasGesture(e,state,handle)
}

function startCanvasGesture(e,state,handle) {
  const {p} = state, k = handle?.k
  if (tool === 'hand' || space || e.button === 1) {
    laser.clear()
    drag = { ...state, mode: 'pan', x: view().ox, y: view().oy, from: cameraState() }
  } else if (labDraft || k === 'labHandle' && tool === 'select') {
    const [owner] = selected()
    const start = labDraft && pickNode(owner,-1,p,z,d.snap && !e.altKey,[],true)
    if (labDraft && !start) return toast('请从坐标系内起笔')
    drag = { ...state,mode:'lab',list:[owner],related:[],slot:start ? 1 : handle.slot,start }
    return draw()
  } else if (geometryPick) {
    drag = { ...state,mode:'geometry' }
    return geometryPreview(e,true)
  } else if (pointDraft) {
    drag = { ...state,mode:'draftPoint',tip:draftPoint(e) }
  } else if (k === 'study' && tool === 'select') {
    const owner = selected()[0]
    const { index, key } = handle
    const settings = traceAt(owner,index).plot.study
    drag = { ...state,mode:'study',owner,index,key,settings,domain:functionDomain(owner,index),
      originalObjects:b.objects,sourceSelection:sel }
  } else if (k === 'graphNode' && curveFocus) {
    const list = selected()
    curveFocus = { ...curveFocus,slot:handle.slot }
    drag = { ...state,mode:'graphNode',list,related:[],index:curveFocus.index,slot:handle.slot }
  } else if (whiteboard && tool === 'pen' && brushes.current.id === 'laser') {
    drag = { ...state,mode:'laser' }
    laser.start(e,penColor(),brushes.current.width)
    return
  } else if (tool === 'polyPath') {
    drag = { ...state, mode: 'poly', finish: k === 'polyFinish', tip: polyTarget(e, p) }
  } else if (tool === 'lasso') {
    drag = { ...state, mode: 'lasso', points: [p], append: e.shiftKey || e.ctrlKey || e.metaKey }
  } else if (tool === 'eraser') {
    const erase = createEraser(b.objects, eraseMode, eraseSize / (2 * z), nearby)
    drag = { ...state, mode: 'erase', original: b.objects, erase }
    showRubber(p)
    b.objects = erase(p)
  } else if (tool !== 'select' && !(k && whiteboard && continuousTool())) {
    // Keep the last insertion's shortcuts and gold parameter handles until
    // the first new stroke. Inside a model the teacher can still annotate.
    if (whiteboard && sel.length === 1 && !e.altKey) {
      const last = selected()[0]
      if (last?.trace?.kind === 'dimension' && hitLabel(last, p)) {
        e.preventDefault()
        return openLineStyle(last, quickBar.querySelector('[data-act=lineStyle]'), true)
      }
    }
    const page = sheet()
    if (!page.infinite && (p.x < 0 || p.y < 0 || p.x > page.w || p.y > page.h)) return
    const o = make(tool === 'force' ? 'arrow' : tool === 'cover' ? 'rect' : tool, p.x, p.y, 0.01, 0.01)
    if (tool === 'force') {
      Object.assign(o, { force: 'F', heads: 1, stroke: darkPaper(page.bg) ? '#ffcf45' : '#d73c39', sw: 4 },
        shapeStyles.get('force'))
    }
    if (tool === 'text') applyTextStyle(o, page.bg)
    if (isPlot(tool) && darkPaper(page.bg)) o.stroke = '#80c3ff'
    const shape = meta(tool)
    if (shape) Object.assign(o, shapeStyles.get(shape.category))
    if (o.wire) {
      if (!shapeStyles.get(shape.category)?.stroke) o.stroke=autoColor(page.bg)
      if (!shapeStyles.get(shape.category)?.sw) o.sw=3
    }
    if (tool === 'cover') initCover(o,page.bg)
    const preset = drawingPreset()
    if (preset) startLine(o, preset, autoColor(page.bg))
    if (arcConnectors.has(tool)) {
      o.type = shape.heads ? 'arrow' : 'line'
      o.trace = createTrace(shape.heads ? 'arcArrow' : 'arc')
      if (shape.heads) o.heads = shape.heads
    }
    if (shape?.category === '物理') {
      const stroke = darkPaper(page.bg) ? '#ecf4ff' : '#203452'
      if (!shapeStyles.get(shape.category)?.stroke) o.stroke = stroke
      if (strokeOnly(tool)) o.fill = 'none'
      if (o.fill === 'none' && (o.stroke === 'none' || !o.sw)) {
        o.stroke = stroke
        o.sw ||= 3
      }
      initPhysics(o, shape)
    }
    drag = { ...state, mode: 'create', o, base: nearby }
    if (tool === 'pen') {
      if (whiteboard) {
        o.stroke = penColor()
        o.sw = brushes.current.width
        if (!brushes.current.color) o.autoInk = true
        if (brushes.current.id === 'marker') {
          drag.marker = true
          o.opacity = 36
        }
        drag.coverTap = coverAt(nearby,p,z,hit)
      } else Object.assign(o,penStyle)
      drag.ink = beginInk(o, state, z, inkLevels[inkLevel])
      drag.incremental = whiteboard && !sel.length && !previewId && !aside.classList.contains('open')
      if (whiteboard && sel.length) {
        sel = []
        sidebar()
      }
    }
    b.objects.push(o)
    if (tool !== 'pen' || !whiteboard) choose([o])
    layers = false
    panel.scrollTop = 0
    if (lineType(o.type)) {
      const start = lineTarget(e, p, o, null, null, o.force != null)
      drag.startLink = start.link
      drag.startBranch = start.branch && start.point
      drag.p = start.point
    }
  } else if (k === 'linePoint') {
    const list = selected()
    drag = { ...state, mode: 'linePoint', point: handle.point, list, related: relatedLines(b.objects, list) }
  } else if (k && k !== 'origin') {
    copySource = null
    const list = selected(),
      originalFrame = frame(list),
      c = center(originalFrame)
    drag = {
      ...state,
      mode: k === 'model' ? 'model' : handle.curve ? 'curveResize' : k === 'rotate' ? 'rotate' : k === 'start' || k === 'end' ? 'trim' : 'resize',
      point: handle.point,
      hint: handle.point?.label,
      pointer: { x: e.clientX, y: e.clientY },
      index: curveIndex(list[0]),
      k,
      anchor: handle.anchor,
      list,
      related: relatedLines(b.objects, list),
      originalFrame,
      c,
      angle: Math.atan2(p.y - c.y, p.x - c.x),
    }
  } else {
    const targetCover = whiteboard && !e.ctrlKey && !e.metaKey && !e.shiftKey && coverAt(nearby,p,z,hit)
    const o = k === 'origin' ? handle.axes : targetCover || at(p)
    vertex = null
    const ctrl = e.ctrlKey || e.metaKey
    const add = e.shiftKey || ctrl
    if (o || (!e.shiftKey && insideFrame(p))) {
      const id = o && unit(o)
      const picked = !o || sel.includes(id)
      if (e.shiftKey && !ctrl && picked && !copySource) {
        sel = sel.filter((a) => a !== id)
        sidebar()
        draw()
        return
      }
      // Ctrl+click toggles selection, but Ctrl+drag clones the picked unit or
      // the entire existing selection. Defer the click until pointerup.
      const clickSelection = ctrl && o ? (picked ? sel.filter((a) => a !== id) : [...sel, id]) : null
      if (!picked) {
        sel = e.shiftKey && !ctrl ? [...sel, id] : [id]
        ratio = o.type === 'image'
        panel.scrollTop = 0
      }
      const list = selected()
      const contact = !add && copySource !== sel && list.length === 1 && originContact(o, p)
      if (contact) {
        drag = { ...state, mode: 'origin', list, contact, related: [], snap: d.snap && !e.altKey }
      } else {
        const parent = list.length === 1 && list[0]
        const copying = copySource === sel
        const index = (ctrl || copying || !e.shiftKey) && parent?.plot?.curves?.length
          ? (copying || !o ? curveIndex(parent) : curveAt(o, p)) : -1
        if (index >= 0) {
          if (curveIndex(parent) !== index) panel.scrollTop = 0
          curveFocus = { id: parent.id, index }
          drag = { ...state, mode: 'curveMove', list, related: [], index, duplicate: ctrl || copying, clickSelection }
        } else {
          curveFocus = null
          const related = relatedLines(b.objects, list)
          const point = !add && !copying && parent?.wire && (parent.startLink || parent.endLink) &&
            o===parent && !parent.groups.length && wireRunAt(parent,p,7/z)
          if (point) {
            drag={...state,mode:'linePoint',point,list,related}
            sidebar()
            return draw()
          }
          drag = {
            ...state, mode: 'move', list, related, r: box(list),
            coverTap: !copying && parent?.cover && !o?.groups.length && targetCover,
            label: !add && !copying && list.length === 1 && !list[0].groups.length &&
              o?.trace?.kind === 'dimension' && hitLabel(o, p),
            joinable: !!parent && isCurve(parent.type) && !parent.groups.length,
            targets: targetList(related), single: add || copying ? null : id,
            clickSelection, duplicate: ctrl || copying,
          }
        }
      }
    } else {
      if (!add) sel = []
      drag = { ...state, mode: 'marquee', r: rectangle(p, p), sel: [...sel] }
    }
    armMarker(e, p)
    sidebar()
  }
  if (drag?.ink) return previewStroke()
  draw()
}
function resumeContact(e, released) {
  const {down,mode,...state} = drag
  const tap = Math.hypot(e.clientX-state.sx,e.clientY-state.sy) < (state.kind === 'touch' ? 4 : 2)
  if (!released && tap) return false
  drag = null
  returnToDrawing()
  if (tap) return false
  startCanvasGesture(down,state)
  if (released && drag?.mode === 'create' && !drag.ink) movePointer(e)
  return !!drag
}

surface.onpointermove = (e) => {
  if (!b) return
  if (whiteboard && touches.update(e)) return
  if (drag?.mode === 'resume' && (drag.id !== e.pointerId || !resumeContact(e,false))) return
  if (geometryPick && (!drag || drag.mode==='geometry')) {
    if (!drag || drag.id===e.pointerId) geometryPreview(e)
    return
  }
  if (pointDraft && (!drag || drag.mode === 'draftPoint')) {
    if (!drag) pointDraft.hover = draftPoint(e)
    else if (drag.id === e.pointerId) drag.tip = draftPoint(e)
    return draw()
  }
  if (drag?.mode === 'lab') return drag.id === e.pointerId && moveLab(e)
  if (drag?.mode === 'graphNode') return drag.id === e.pointerId && moveNode(e)
  if (drag?.mode === 'study') return drag.id === e.pointerId && moveStudy(e)
  if (drag?.mode === 'laser') return laser.move(e)
  if (drag?.coverTap && drag.id === e.pointerId &&
      Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy) > (drag.kind === 'touch' ? 9 : 4)) drag.coverTap = null
  if (drag?.ink) {
    if (drag.id === e.pointerId && sampleInk(e)) previewStroke()
    return
  }
  if (drag?.mode === 'lasso') {
    if (drag.id === e.pointerId) {
      sampleLasso(e)
      draw()
    }
    return
  }
  movePointer(e)
}
function movePointer(e) {
  let p = pos(e)
  if (tool === 'eraser' && !space && (!drag || drag.id === e.pointerId)) showRubber(p)
  if (!drag) {
    const old = hover, previous = connectionHint, hadGuides = guides.length
    hover = tool === 'select' ? at(p) : null
    if (tool === 'polyPath' && polyDraft && !space) {
      polyDraft.hover = polyTarget(e, p)
      draw()
    } else if ((lineType(tool) || tool === 'force') && !space) lineTarget(e, p)
    else {
      connectionHint = null
      guides = []
    }
    if (
      old !== hover || hadGuides || guides.length ||
      connectionHint?.point?.site==='junction' || previous?.target !== connectionHint?.target ||
      previous?.point?.site !== connectionHint?.point?.site
    ) draw()
    const target = knob(p)
    surface.title = target?.point?.label || ''
    const handle = target?.k || (!copySource && originContact(hover, p) ? 'origin' : null)
    surface.style.cursor = cursor(handle, !hover && !e.shiftKey && insideFrame(p))
    return
  }
  if (drag.id !== e.pointerId) return
  let dx = e.clientX - drag.sx,
    dy = e.clientY - drag.sy
  if (drag.hold) {
    if (Math.hypot(dx, dy) < drag.mark.slop) return
    clearTimeout(drag.hold)
    drag.hold = null
  }
  if (!drag.moved && Math.hypot(dx, dy) < 2) return
  if (!drag.moved && drag.mode === 'move' && (drag.duplicate || e.ctrlKey || e.metaKey)) {
    // Keep the original array for exact rollback. Only the new objects move.
    // cloneList remaps group and connector IDs within the copied selection.
    drag.originalObjects = b.objects
    drag.sourceSelection = sel
    drag.list = cloneList(drag.list)
    b.objects = b.objects.concat(drag.list)
    choose(drag.list)
    drag.related = []
    drag.targets = targetList([])
  }
  const { mode, p: start, list, o, k, c } = drag
  drag.moved = true
  if (mode === 'pan') {
    view().ox = drag.x + dx
    view().oy = drag.y + dy
  } else if (mode === 'erase') {
    b.objects = drag.erase(p)
  } else if (mode === 'create') {
    const snap = (drawingPreset()?.snap ?? d.snap) && !e.altKey
    if (lineType(o.type)) {
      if (drag.startLink) o.startLink = drag.startLink
      const { link, point, branch } = lineTarget(e, p, o, start, o.startLink)
      drag.endBranch = branch && point
      if (link) o.endLink = link
      else delete o.endLink
      setEnds(o, start, point)
      if (o.wire) o.wire=routeWire(o,nearby)
    } else if (isPhysics(o)) {
      drawFrame(o, start, p, meta(o.type).aspect)
      initPhysics(o, meta(o.type))
    } else {
      p = snapPoint(start, p, z, snap && tool !== 'text', e.shiftKey, true)
      Object.assign(o, rectangle(start, p))
      o.w = Math.max(o.w, 0.01)
      o.h = Math.max(o.h, 0.01)
    }
  } else if (mode === 'poly') {
    drag.tip = polyTarget(e, p)
  } else if (mode === 'linePoint') {
    const original = list[0], grip = drag.point
    if (grip.remove) return
    const target = { x: grip.x + dx / z, y: grip.y + dy / z }
    const snap = snapLines(lineFamilyOf(original)) && !e.altKey
    if (original.wire) replace([bendWire(original,grip.id,target,snap?6/z:0)])
    else if (original.math) replace([dragMathHandle(original,grip.id,target,e.altKey?0:(whiteboard?8:5)/z)])
    else if (original.quickCurve) replace([dragMath(original, grip.id, target, snap)])
    else if (original.trace) replace([dragTrace(original, grip.id, target, snap)])
    else {
      const vs = polyPoints(original)
      const fixed = vs[grip.index - 1] || vs[1]
      const next = lineTarget(e, target, original, fixed)
      replace([editPoly(original, grip, next.point)])
    }
    drag.hint = grip.label
    drag.pointer = { x: e.clientX, y: e.clientY }
  } else if (mode === 'model') {
    drag.pointer = { x: e.clientX, y: e.clientY }
    const snap = modelSnap && !e.altKey
    const next = dragModel(drag, dx / z, dy / z, snap)
    if (next.type === 'phySpring' && ['a','b'].includes(drag.point.id)) {
      connectionHint = null
      const first = drag.point.id === 'a'
      const key = first ? 'startLink' : 'endLink'
      const other = first ? next.endLink : next.startLink
      const axial = next.physics.hookeMode && next.physics.axisLocked
      if (snap && !axial && !next[key] && !(first ? next.physics.pinA : next.physics.pinB)) {
        const q = rotate({x:next.x + drag.point.x,y:next.y + drag.point.y},center(next),next.angle)
        connectionHint = findConnection(nearby,{x:q.x+dx/z,y:q.y+dy/z},z,true)
        if (connectionHint?.point) {
          const id = connectionHint.target.id, {site} = connectionHint.point
          if (other?.id !== id || other.site !== site) {
            next[key] = { id,site }
            drag.hint = '已连接 · 在调节中解除'
            drag.snapped = true
          } else connectionHint.point = null
        }
      }
    }
    transformSelection([next])
  } else if (mode === 'marker') {
    moveMarker(p)
  } else if (mode === 'move') {
    if (list.length === 1 && bothEndsFixed(list[0]) && !drag.originalObjects) {
      drag.hint = '两端已固定 · 在调节中解除'
      drag.pointer = { x:e.clientX, y:e.clientY }
      return draw()
    }
    if (drag.joinable && previewJoin(e, p)) return draw()
    dx /= z
    dy /= z
    const r = drag.r
    const snap = snapMove(
      { ...r, x: r.x + dx, y: r.y + dy },
      drag.targets,
      z,
      d.guides && !e.altKey,
      d.snap && !e.altKey,
    )
    guides = snap.lines
    dx += snap.dx
    dy += snap.dy
    if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0
      else dx = 0
    }
    transformSelection(list.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })))
  } else if (mode === 'origin') {
    updateOrigin(e)
  } else if (mode === 'curveMove' || mode === 'curveResize') {
    updateCurveDrag(e)
  } else if (mode === 'trim') {
    const original = list[0]
    const delta = rotate(p, c, -original.angle).x - rotate(start, c, -original.angle).x
    const index = curveIndex(original)
    const plot = index < 0 ? trimPlot(original, k, delta, snapLines('line') && !e.altKey) : trimGraphCurve(original, index, k, delta)
    try { replace([fitAfterEdit(original,plot,{[k]:plot[k]})]) } catch { return }
  } else if (mode === 'resize') {
    // Displaced resize squares still pull the original corner, without a jump.
    if (drag.anchor) p = { x: drag.anchor.x + dx / z, y: drag.anchor.y + dy / z }
    if (list.length === 1 && lineType(list[0].type)) {
      const line = { ...list[0] }
      const side = handleLink(line, k)
      const first = side === 'startLink'
      const other = first ? line.endLink : line.startLink
      const fixed = lineEnds(line)[first ? 1 : 0]
      const { point, link, branch } = lineTarget(e, p, line, fixed, other, first && line.force != null)
      drag[first?'startBranch':'endBranch']=branch && point
      if (link) line[side] = link
      else delete line[side]
      if (line.construction) {
        const ref = b.objects.find(o=>o.id===line.construction.ref)
        const centerPoint = center(line)
        const axis = axisOf(line)
        if (ref && axis) {
          const vx = axis[1].x-axis[0].x, vy = axis[1].y-axis[0].y
          const extent = ((point.x-centerPoint.x)*vx+(point.y-centerPoint.y)*vy)/Math.hypot(vx,vy)
          const pair = throughPoint(ref,line.construction.kind,centerPoint,2*Math.max(5/z,Math.abs(extent)))
          if (pair) setEnds(line,...pair)
        }
      } else setEnds(line, first ? point : fixed, first ? fixed : point)
      if (line.wire && line.wire.bend===undefined) line.wire={...line.wire,...routeWire(line,nearby)}
      const changed = [line,...drag.related]
      replace(changed)
      syncConnections(b,changed)
    } else transformSelection(resize(list, k, p, e.shiftKey || (ratio && list.length === 1)))
  } else if (mode === 'rotate') {
    const delta = ((Math.atan2(p.y - c.y, p.x - c.x) - drag.angle) * 180) / Math.PI
    const base = drag.originalFrame.angle + lineOffset(drag.originalFrame)
    const magnet = whiteboard && list.length === 1 && (list[0].quickCurve || list[0].trace ||
      ['line','arrow','polyPath'].includes(list[0].type) && list[0].force == null)
      ? snapLines(lineFamilyOf(list[0])) : d.snap
    drag.degrees = snapAngle(base + delta, magnet && !e.altKey, e.shiftKey)
    drag.pointer = { x: e.clientX, y: e.clientY }
    const field = panel.querySelector('[data-prop=angle]')
    if (field) field.value = drag.degrees
    transformSelection(rotateItems(list, drag.degrees - base))
  } else {
    const r = (drag.r = rectangle(start, p))
    sel = [
      ...new Set([
        ...drag.sel,
        ...nearby
          .filter((o) => {
            const a = o.trace || o.wire ? inkBounds(o) : customInk(o) ? modelBounds(o) : bounds(o)
            return (
              !o.locked &&
              !o.hidden &&
              a.x <= r.x + r.w &&
              a.x + a.w >= r.x &&
              a.y <= r.y + r.h &&
              a.y + a.h >= r.y
            )
          })
          .map(unit),
      ]),
    ]
  }
  draw()
}
function transformSelection(items) {
  if (drag.mode !== 'model') items.forEach((o,i) => keepSpringPins(o,drag.list[i]))
  const changed = detachStandalone(items).concat(drag.related)
  replace(changed)
  syncConnections(b, changed)
}
surface.onpointerleave = () => {
  if (pointDraft) pointDraft.hover = null
  if (!drag) clearGeometryHover()
  if (polyDraft) polyDraft.hover = null
  rubber.hidden = true
  hover = null
  if (!drag) {
    connectionHint = null
    guides = []
    draw()
  }
}
function defaultSize(type) {
  if (type === 'cover') return [320,96]
  if (type === 'phyRampBlock') return [210*Math.sqrt(3),210]
  if (type === 'phyCircular') return [300,300]
  if (type === 'phyProjectile') return [360,240]
  if (type === 'phyDeflection') return [480,240]
  if (type === 'phyMagnetic') return [420,280]
  if (type === 'phyTravelingWave') {
    const width = clamp(Math.min(innerWidth-640,(H-2*dockHeight()-186)*1.5)/z,390,630)
    return [width,width/1.5]
  }
  if (type === 'phyReflection') return [406,280]
  if (type === 'phyRefraction') return [360,360]
  if (type === 'phyLens') {
    // Leave space for the controls alongside a centrally placed diagram.
    const width = clamp((innerWidth - 640) / z, 384, 680)
    return [width, width * 15/34]
  }
  if (type === 'phyRamp') return [324,180]
  if (type === 'phyLever') return [380,95]
  if (type === 'phySpring') return [285,75]
  if (type === 'phyPulley' || type === 'phyMovingPulley') return [192,246]
  if (type === 'phyPulleyGroup') {
    // Leave room for the four optional readouts on shorter whiteboards.
    const h = clamp((H - 2*dockHeight() - 242) / z,260,450)
    return [h * 34/45,h]
  }
  if (type === 'phyPendulum') return [162.5, 250]
  if (type === 'phyResultant' || type === 'phyComponents') return [200 * meta(type).aspect, 200]
  if (isAxesOnly(type)) return [440, 330]
  if (isCurve(type)) return [440, 300]
  if (type === 'text') return [330, 58]
  if (type === 'line' || type === 'arrow' || arcConnectors.has(type)) return [210, 0.01]
  if (lineType(type)) return [210, 104]
  const aspect = meta(type)?.aspect
  if (aspect) return aspect > 1 ? [210, 210 / aspect] : [168 * aspect, 168]
  return [215, 140]
}
surface.onpointerup = (e) => {
  if (whiteboard && touches.end(e)) return
  if (!drag || drag.id !== e.pointerId) return
  if (drag.mode === 'resume' && !resumeContact(e,true)) return
  clearTimeout(drag.hold)
  if (drag.mode === 'geometry') {
    geometryPreview(e)
    drag = null
    return finishGeometry()
  }
  if (drag.mode === 'lab') return moveLab(e,true)
  if (drag.mode === 'draftPoint') return addPoint(e)
  if (drag.mode === 'study') {
    moveStudy(e)
    const { moved } = drag
    drag = null
    return moved ? commit() : draw()
  }
  if (drag.mode === 'graphNode') {
    moveNode(e)
    const {moved} = drag
    drag = null
    if (moved) return commit()
    draw()
    const button = quickBar.querySelector('[data-act="graph:adjust"]')
    if (button && !quickBar.hidden) openGraphControls(selected()[0],button)
    return
  }
  if (drag.mode === 'laser') {
    laser.end(e)
    drag = null
    return
  }
  if (drag.coverTap && Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy) <= (drag.kind === 'touch' ? 9 : 4)) {
    const cover = drag.coverTap
    rewindDrag(false)
    replace([{ ...cover,revealed:!cover.revealed }])
    if (tool === 'pen') sel = []
    commit()
    return
  }
  if (drag.ink) {
    sampleInk(e, true)
    if (drag.inkPreview) replace([drag.inkPreview])
  }
  if (drag.mode === 'lasso') {
    sampleLasso(e)
    const { points, append } = drag
    const tapped = points.length === 1 && at(points[0])
    const ids = tapped ? [unit(tapped)] : lassoUnits(b.objects, points, z)
    // A tap on a trace has the same target with either selection tool.
    const index = tapped && !append ? curveAt(tapped, points[0]) : -1
    drag = null
    sel = append ? [...new Set([...sel, ...ids])] : ids
    curveFocus = index < 0 ? null : { id: tapped.id, index }
    const list = selected()
    ratio = list.length === 1 && list[0].type === 'image'
    layers = false
    if (ids.length) tool = 'select'
    refresh()
    return
  }
  const travel = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy)
  if (drag.mode === 'poly') return endPoly(e)
  if (drag.mode === 'linePoint' && !drag.moved && travel < 2) {
    const { point, list: [o] } = drag
    drag = null
    if (o.vertices) {
      if (point.add || point.remove) {
        const next = editPoly(o, point, point)
        vertex = point.remove ? null : { owner: next, index: point.index }
        replace([next])
        return commit()
      }
      vertex = vertex?.owner === o && vertex.index === point.index ? null : { owner: o, index: point.index }
    }
    return draw()
  }
  if (drag.label && !drag.moved && travel < 2) {
    const o = drag.list[0]
    drag = null
    refresh()
    return openLineStyle(o, quickBar.querySelector('[data-act=lineStyle]'), true)
  }
  if (drag.mode === 'marker') {
    const { curve, slot } = drag.mark
    if (lastHold && drag.moved && drag.hold) lastHold.time = performance.now()
    if (!drag.hold || travel >= drag.mark.slop) moveMarker(pos(e))
    else if (!drag.moved && drag.list[0].plot.axes) {
      const prior = curve.plot.markers?.[slot]
      if (prior) setMarker({ ...prior, guides: prior.guides === false })
    }
  }
  if (drag.joinable && (drag.moved || travel >= (drag.mark?.slop || 6))) {
    // Honor the last pen sample and changes to Alt even without a pointermove.
    movePointer(e)
    if (drag.join?.error) {
      const message = drag.join.error
      rewindDrag(false)
      refresh()
      return toast(message)
    }
  }
  // A pen can report its final position only on release.
  if ((['model','linePoint'].includes(drag.mode) || (drag.mode === 'create' && (isPhysics(drag.o) || drag.o.quickCurve))) && (drag.moved || travel >= 2))
    movePointer(e)
  if (['origin', 'curveMove', 'curveResize'].includes(drag.mode) &&
      (drag.moved || travel >= (drag.mark?.slop || 2))) {
    drag.moved = true
    if (drag.mode === 'origin') updateOrigin(e)
    else updateCurveDrag(e)
  }
  if ((drag.mode === 'create' && (lineType(drag.o.type) || drag.o.cover)) ||
      (drag.mode === 'resize' && drag.list.length === 1 && lineType(drag.list[0].type)))
    movePointer(e)
  const { mode, moved, o, single, clickSelection, from, p: dragStartPoint, startLink: dragStartLink } = drag
  // Branching is structural. Defer it until release so Ctrl+Z and a second
  // finger never leave a partially cut wire in the project.
  const lead = mode==='create'?o:mode==='resize' && moved && drag.list.length===1 && drag.list[0].wire
    ? b.objects.find(v=>v.id===drag.list[0].id) : null
  const contact=lead?.wire && mode==='create' && travel<(drag.kind==='touch'?8:3)
    && wireFoot(nearby,pos(e),12/z,lead.id,true)
  if (contact) {
    rewindDrag(false)
    const node=addJunction(b,contact,lead,z,true)
    choose([])
    if (!node) { refresh(); return toast('本页对象已满') }
    rememberShape('wire')
    commit()
    return
  }
  if (lead?.wire && moved) {
    for (const [side,point] of [['startLink',drag.startBranch],['endLink',drag.endBranch]]) {
      if (!point) continue
      const node=addJunction(b,point,lead,z,false)
      if (node) lead[side]={id:node.id,site:'center'}
    }
  }
  const joined = drag.join?.preview && finishJoin(drag)
  const incremental = drag.incremental
  inkLayer.hidden = true
  if (mode === 'erase') {
    b.objects = drag.erase(pos(e))
    rubber.hidden = e.pointerType !== 'mouse'
  }
  drag = null
  connectionHint = null
  guides = []
  if (joined) {
    commit()
    checkCurve(joined)
  } else if (mode === 'erase') commit()
  else if (mode === 'create') {
    if (!moved && tool === 'force') {
      if (dragStartLink) o.startLink = dragStartLink
      setEnds(o, dragStartPoint, { x: dragStartPoint.x + 140, y: dragStartPoint.y - 105 })
    } else if (!moved && tool !== 'pen') {
      const dims = defaultSize(tool)
      const page = sheet()
      o.w = page.infinite ? dims[0] : Math.min(dims[0], page.w)
      o.h = page.infinite ? dims[1] : Math.min(dims[1], page.h)
      if (tool !== 'text') {
        o.x -= o.w / 2
        o.y -= o.h / 2
      }
      if (!page.infinite) {
        o.x = clamp(o.x, 0, page.w - o.w)
        o.y = clamp(o.y, 0, page.h - o.h)
      }
    }
    if (tool === 'text') {
      o.w = Math.max(1, o.w)
      o.h = Math.max(1, o.h)
      tool = 'select'
      toolbar()
      sidebar()
      editor(o)
      return
    }
    if (isPhysics(o)) initPhysics(o, meta(tool))
    if (meta(tool) && (!o.trace || arcConnectors.has(tool))) rememberShape(tool)
    finishDrawing()
    commit({ stroke: o, incremental })
  } else if (mode === 'pan') {
    saveView(from)
    draw()
  } else if (mode === 'marquee' || !moved) {
    if (clickSelection) sel = clickSelection
    else if (single) sel = [single]
    sidebar()
    draw()
  } else {
    commit()
    if (mode === 'trim' || mode === 'origin') checkCurve(selected()[0])
  }
}
function rewindDrag(keepPan) {
  clearTimeout(drag?.hold)
  if (drag?.mode === 'laser') laser.clear()
  if (geometryPick) clearGeometryHover()
  invalidateTiles()
  if (drag?.originalObjects) {
    b.objects = drag.originalObjects
    sel = drag.sourceSelection
  } else if (drag) {
    const { mode, list, x, y, o } = drag
    if (drag.curveCopy) curveFocus = { id: list[0].id, index: drag.sourceIndex }
    if (list) replace(list.concat(drag.related))
    if (mode === 'erase') b.objects = drag.original
    if (mode === 'pan' && !keepPan) {
      view().ox = x
      view().oy = y
    }
    if (mode === 'poly' && polyDraft) polyDraft.hover = null
    if (o && b.objects.at(-1) === o) b.objects.pop()
    else if (o) b.objects = b.objects.filter((a) => a !== o)
  }
  drag = null
  guides = []
  hover = connectionHint = null
  rubber.hidden = true
}
function abort() {
  if (touches.active) return touches.reset()
  if (!drag && returnAfterInsert) return returnToDrawing()
  const cancelInsert = whiteboard && !continuousTool() && !['hand', 'eraser', 'lasso'].includes(tool)
  const keepTool = drag?.mode === 'laser' || drag?.ink || drag?.originalObjects || ['resume', 'geometry', 'lab', 'graphNode', 'draftPoint', 'model', 'poly', 'linePoint', 'curveMove', 'curveResize', 'marker'].includes(drag?.mode)
  rewindDrag(false)
  if (keepTool) return refresh()
  sel = []
  if (cancelInsert) {
    polyDraft = vertex = null
    resumeMode()
    refresh()
  } else {
    selectTool('select')
    sidebar()
  }
}
surface.onpointercancel = surface.onlostpointercapture = (e) => {
  if (whiteboard && touches.end(e, true)) return
  if (drag?.id !== e.pointerId) return
  if (drag.mode !== 'create' || (tool !== 'pen' && !(whiteboard && continuousTool()))) return abort()
  rewindDrag(false)
  sel = []
  refresh()
}
surface.ondblclick = (e) => {
  if (labDraft || pointDraft || geometryPick || tool !== 'select') return
  const o = at(pos(e))
  if (o?.type === 'text' && !edit) editor(o)
  if (o?.type === 'image' && !edit && selected()[0] === o) act('imageEdit')
  if (o?.math && !edit && selected()[0] === o) act('math:edit')
}
surface.onwheel = (e) => {
  e.preventDefault()
  if (drag || edit || mapDrag) return
  laser.clear()
  hideMenu()
  const r = stage.getBoundingClientRect()
  if (e.ctrlKey || e.metaKey) zoom(z * Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top, false, true)
  else {
    const from = cameraState()
    view().ox -= e.shiftKey ? e.deltaY : e.deltaX
    view().oy -= e.shiftKey ? 0 : e.deltaY
    draw()
    saveView(from, true)
  }
}
function fitViewport() {
  laser.clear()
  if (whiteboard) { fitDock(dock); floatingPen.fit() }
  draw()
}
new ResizeObserver(fitViewport).observe(stage)
// Windows can move the WebView to another monitor without changing its
// CSS dimensions. Refresh the canvas backing store and the dock together.
function watchScale() {
  matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').addEventListener('change', () => {
    watchScale()
    fitViewport()
  }, { once: true })
}
watchScale()
// Project files, imports and dialogs
function download(blob, name) {
  const a = document.createElement('a')
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.href = URL.createObjectURL(blob)
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 90000)
}
// Keep an open export/rename dialog intact when the user cancels window close.
let exitPrompt
function confirmExit() {
  if (exitPrompt) return
  hideMenu()
  touches.reset()
  if (mapDrag) mapJump(0, 0, 'cancel')
  if (drag) abort()
  finishPoly()
  stopGeometry()
  if (pointDraft) draftAction('finish')
  const pendingDraft = b && db && saveLocal()
  const prompt = document.createElement('dialog')
  prompt.id = 'exitPrompt'
  prompt.setAttribute('aria-labelledby', 'exitTitle')
  prompt.setAttribute('aria-describedby', 'exitReason')
  prompt.innerHTML = `
    <div class="question">
      ${icon('LogOut', 44)}
      <div><h2 id="exitTitle">退出轻绘？</h2>
      <p id="exitReason">${scratch ? '临时草稿板将在退出时丢弃。请先转为新页以保留推导。' +
        (dirty ? '<br>原工程还有未保存的更改。' : '') : dirty
        ? '「' + esc(d.name) + '」还有未保存的更改。<br>退出后，更改不会写入工程文件。'
        : '将关闭白板并退出轻绘。'}</p></div>
    </div>
    <div class="actions">
      <button type="button" autofocus>返回</button>
      <button type="button" class="danger">${dirty || scratch ? '不保存退出' : '退出轻绘'}</button>
    </div>`
  prompt.querySelector('button').onclick = () => prompt.close()
  prompt.querySelector('.danger').onclick = () => prompt.close('discard')
  prompt.onclose = async () => {
    prompt.remove()
    const confirmed = prompt.returnValue === 'discard'
    if (confirmed) await pendingDraft
    exitPrompt = null
    if (web) web.postMessage(confirmed ? 'exit-confirmed' : 'exit-cancelled')
    else if (confirmed) {
      window.close()
      setTimeout(() => toast('请按 Ctrl+W 关闭当前标签页'), 250)
    }
  }
  document.body.append(prompt)
  exitPrompt = prompt
  prompt.showModal()
}
web?.addEventListener('message', ({ data }) => {
  if (data === 'fullscreen-on' || data === 'fullscreen-off') setWhiteboard(data === 'fullscreen-on')
  else if (data === 'scale-changed') requestAnimationFrame(fitViewport)
  else if (data === 'fullscreen-error') toast('全屏切换失败，请重试')
  else if (data === 'confirm-exit') confirmExit()
  else if (data.startsWith('saved:')) {
    if (data.toLowerCase().endsWith('.qinghui') && manualRevision === revision) {
      if (!scratch && !drag && !mapDrag && !menu.firstElementChild?.previewing)
        rememberFile(db, localProject(), data.slice(6))
      fileSaved = true
      setDirty(false)
      persist(false)
    }
    toast('已保存 ' + data.slice(6))
  } else if (data.startsWith('failed:')) toast('保存失败，请检查目标文件夹')
})
let deferredLayout = false, deferredSave = false
function modal(title, body, ok, fn) {
  dialog.innerHTML =
    '<form><h2>' +
    esc(title) +
    '</h2>' +
    body +
    '<div class="actions">' +
    (fn ? btn('cancel', '', '取消', '', '取消') : '') +
    '<button class="primary">' +
    ok +
    '</button></div></form>'
  dialog.showModal()
  dialog.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    const result = fn?.()
    if (result === false) return
    if (result?.then) {
      dialog.inert = true
      dialog.oncancel = (event) => event.preventDefault()
      let switched
      try { switched = await result } finally {
        dialog.inert = false
        dialog.oncancel = null
      }
      if (deferredSave && switched && !exitPrompt) act('save')
      deferredSave = false
    }
    dialog.close()
    if (deferredLayout) {
      deferredLayout = false
      if (!exitPrompt) toggleWhiteboard()
    }
  }
}
function confirmAction(body, ok, fn) {
  modal('轻绘', '<p>' + body + '</p>', ok, fn)
}
function rename(obj) {
  modal(
    obj === d ? '重命名工程' : '重命名画布',
    '<input type="text" id="newName" maxlength="80" required value="' + esc(obj.name) + '">',
    '确定',
    () => {
      const name = $('#newName').value.trim()
      if (!name) return false
      obj.name = name
      commit()
    },
  )
  $('#newName').select()
}
function help() {
  modal(
    '快捷键与操作',
    '<div class="keys">' +
      [
        ['选择 / 抓手', 'V / H'],
        ['矩形 / 椭圆 / 文本', 'R / O / T'],
        ['图片 / 画笔 / 直线 / 箭头', 'I / P / L / A'],
        ['多选', 'Shift + 单击 或 框选'],
        ['套索选择', 'Q · 拖动圈选'],
        ['智能书写', '画完停笔约半秒'],
        ['保持比例 / 限制方向', 'Shift + 拖动'],
        ['拖动复制', 'Ctrl + 拖动 或 复制后拖动'],
        ['连接形状', '拖动端点至蓝点变绿'],
        ['临时关闭吸附', 'Alt + 拖动'],
        ['移动 1 / 10 / 0.1 像素', '方向键 / Shift / Alt'],
        ['平移 / 缩放', '空格 + 拖动 / Ctrl + 滚轮'],
        ['切换白板布局', 'F11'],
        ...(whiteboard ? [
          ['平移 / 缩放视野', '双指拖动 / 捏合'],
          ['管理画布', '在列表中左滑或右键'],
          ['调整页序', '长按拖动或用鼠标直接拖动'],
          ['擦除 / 翻页', 'E / Page Up、Page Down'],
          ['新建画布', 'Ctrl + T'],
        ] : []),
        [whiteboard ? '适应窗口 / 属性' : '适应窗口 / 收起侧栏', 'Ctrl + 0 / Tab'],
        ['编辑文字 / 完成', '双击 / Ctrl + Enter'],
        ['裁剪与调色', '用选择工具双击图片'],
        ['课前状态', whiteboard ? '左下角菜单' : '文件菜单'],
        ['视野导航 / 上一视野', '再点抓手 / 无选区时 Alt + ←'],
        ['无限页快移一屏', 'Alt + Shift + 方向键'],
        ['组合 / 取消组合', 'Ctrl + G / Ctrl + Shift + G'],
        ...(whiteboard ? [] : [['上移 / 下移一层', 'Ctrl + ] / ['], ['置顶 / 置底', 'Ctrl + Shift + ] / [']]),
        ['复制一份 / 全选', 'Ctrl + D / Ctrl + A'],
        ['撤销 / 重做', 'Ctrl + Z / Ctrl + Y'],
        ['打开 / 保存工程副本', 'Ctrl + O / Ctrl + S'],
        ['导出图片或 PDF', 'Ctrl + E'],
      ]
        .map(([n, k]) => '<div><span>' + k + '</span>' + n + '</div>')
        .join('') +
      '</div><p>选中物理模型后，拖蓝色角点等比缩放，拖金色控制点调节，点「调节」设置参数和显示内容。</p>' + (whiteboard ? '<p>再次点书写或擦除可调整工具。像素擦保留文字、图片和参数化模型，对象擦删除碰到的整个未锁定对象。</p>' :
        '<p>可直接粘贴截图，或将图片拖入画布。右键标签页可管理画布。「最近与历史」保留有限的本机副本，请及时保存工程副本。</p>'),
    '知道了',
  )
}
function exportDialog() {
  printDialog({ doc: d, page: sheet(), selected: selected(), previewArea, W, H, modal, download })
}
function importPdf(file) {
  if (!file || dialog.open || exitPrompt || drag || switching) return
  if (scratch) return toast('请先将草稿转为新页，或丢弃后返回')
  const owner = d, original = b
  openPdf({
    file, dialog, web, toast, page: sheet(), remaining: 4096 - d.boards.length,
    area: workArea(), dark: darkPaper(sheet().bg),
    insert({ assets, pages, question }) {
      if (owner !== d || original !== b || scratch || exitPrompt || drag)
        throw Error('当前画布已改变，请重新导入')
      Object.assign(d.assets, assets)
      if (question) {
        b.objects.push(question)
        choose([])
        tool = whiteboard ? 'pen' : 'select'
        commit()
      } else {
        d.boards.splice(d.boards.indexOf(b) + 1, 0, ...pages)
        switchBoard(pages[0], true)
      }
    },
  })
}
$('#pdfFile').onchange = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  importPdf(file)
}
function readImage(file) {
  return new Promise((ok, fail) => {
    const reader = new FileReader()
    reader.onload = () => ok(reader.result)
    reader.onerror = fail
    reader.readAsDataURL(file)
  })
}
async function importFiles(files, p, replaceId) {
  const board = b,
    list = []
  for (const file of files) {
    if (!/^image\/(png|jpeg|webp|bmp)$/.test(file.type)) {
      toast('请选择 PNG、JPG、WebP 或 BMP 图片')
      continue
    }
    try {
      const src = uid(),
        url = await readImage(file),
        img = await decode(src, url)
      if (board !== b) return
      d.assets[src] = url
      const old = b.objects.find((o) => o.id === replaceId)
      if (old) {
        old.src = src
        old.name = file.name
        // A different source starts with its full frame in the existing box.
        for (const key of ['crop', 'effects', 'flipX', 'flipY']) delete old[key]
        commit()
        return
      }
      const page = workArea()
      const s = Math.min(1, (page.w * 0.85) / img.width, (page.h * 0.85) / img.height),
        w = img.width * s,
        h = img.height * s
      const x = clamp((p?.x ?? page.x + page.w / 2) - w / 2 + list.length * 20, page.x, page.x + page.w - w),
        y = clamp((p?.y ?? page.y + page.h / 2) - h / 2 + list.length * 20, page.y, page.y + page.h - h)
      list.push(make('image', x, y, w, h, { src, name: file.name }))
    } catch {
      toast('图片无法读取，请检查格式与尺寸')
    }
  }
  if (list.length) {
    b.objects.push(...list)
    choose(list)
    ratio = true
    layers = false
    tool = 'select'
    commit()
  }
}
$('#picture').onchange = (e) => {
  importFiles([...e.target.files], null, replaceId)
  e.target.value = ''
}
$('#file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file || scratch) return
  const owner = d
  try {
    const text = await file.text()
    if (scratch || owner !== d) return
    const doc = validate(JSON.parse(text))
    confirmAction(
      '打开「' + esc(doc.name) + '」？当前非空工程会作为上一份草稿，替换之前的备份。',
      '打开',
      () => switchProject(doc, 'file', undefined, file.name),
    )
  } catch {
    toast('无法打开文件，请选择有效的 .qinghui 工程')
  }
}
stage.ondragover = (e) => e.preventDefault()
stage.ondrop = (e) => {
  e.preventDefault()
  if (edit || dialog.open || exitPrompt) return
  const files = [...e.dataTransfer.files]
  if (files.length === 1 && /[.]pdf$/i.test(files[0].name)) return importPdf(files[0])
  importFiles(files, pos(e))
}
function inputActive() {
  return dialog.open || exitPrompt?.open || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
}
function copySelection(cut = false) {
  const list = selected()
  if (!list.length) return
  const index = list.length === 1 ? curveIndex(list[0]) : -1
  curveClipboard = index < 0 ? null : copyCurve(list[0], index)
  // Keep an ordinary standalone curve for a page with no destination axes.
  clipboard = structuredClone(curveClipboard ? [focusedCurve(list[0])] : list)
  if (cut) act(curveClipboard ? 'graph:remove' : 'delete:cut')
  else {
    // Every selection change replaces sel, so the mode cannot follow a new selection.
    copySource = sel
    tool = 'select'
    if (whiteboard) sidebar()
    toolbar()
    draw()
  }
}
document.addEventListener('copy', (e) => {
  if (drag || inputActive() || !selected().length) return
  e.preventDefault()
  copySelection()
  e.clipboardData.setData('text/plain', clipboard.map((o) => o.text || toolName(o.type)).join('\n'))
  e.clipboardData.setData('application/x-qinghui', 'objects')
})
document.addEventListener('cut', (e) => {
  if (drag || inputActive() || !selected().length) return
  e.preventDefault()
  copySelection(true)
  e.clipboardData.setData('text/plain', '轻绘对象')
  e.clipboardData.setData('application/x-qinghui', 'objects')
})
document.addEventListener('paste', (e) => {
  if (drag || inputActive() || !b) return
  const files = [...e.clipboardData.files],
    text = e.clipboardData.getData('text/plain')
  if (files.length) importFiles(files)
  else if (e.clipboardData.getData('application/x-qinghui') && clipboard.length) act('paste')
  else if (text) {
    const r = workArea()
    const o = make('text', r.x + r.w * 0.1, r.y + r.h * 0.1, r.w * 0.8, 56, { text: text.slice(0, 1000000) })
    applyTextStyle(o, sheet().bg)
    b.objects.push(o)
    choose([o])
    tool = 'select'
    commit()
  } else if (clipboard.length) act('paste')
})
function movePage(id, to) {
  const from = d.boards.findIndex((page) => page.id === id)
  if (drag || from < 0 || from === to || to < 0 || to >= d.boards.length) return false
  const [page] = d.boards.splice(from, 1)
  d.boards.splice(to, 0, page)
  commit({ orderOnly: true })
  return true
}
function switchBoard(board, change = false, revisiting = false) {
  demo.escape()
  const from = !revisiting && board !== b && (!change || d.boards.includes(b)) && cameraState()
  stopGeometry()
  laser.clear()
  brushes.reset()
  previousMode = { tool: 'pen' }
  activeSlot = polyDraft = vertex = null
  if (removedPage && board !== b) removedPage.navigated = true
  closeProps()
  d.active = board.id
  b = board
  if (from) trail.record(from, cameraState())
  mapChanged = true
  sel = []
  hover = null
  tool = whiteboard ? (tool === 'eraser' ? 'eraser' : 'pen') : 'select'
  layers = false
  panel.scrollTop = 0
  if (change) commit()
  else {
    recordView(current, d)
    persist(false)
    refresh()
  }
}

// This button undoes one particular deletion. It must never consume a new
// stroke or navigate away from a page the user has since started editing.
let removedPage, recoveryTimer
const pageUndo = document.createElement('div')
pageUndo.id = 'pageUndo'
pageUndo.hidden = true
pageUndo.innerHTML = '<span class="undo-count" aria-hidden="true"></span>' +
  '<span class="undo-message" role="status"></span>' +
  btn('restorePage', 'Undo2', '撤销删除画布', '', '撤销', 19)
document.body.append(pageUndo)
function dismissRecovery() {
  clearTimeout(recoveryTimer)
  removedPage = null
  pageUndo.hidden = true
}
function showRecovery(board, index, wasActive) {
  dismissRecovery()
  const until = performance.now() + 10000
  removedPage = { board, index, wasActive, revision, until, navigated: false }
  const message = pageUndo.querySelector('.undo-message')
  message.textContent = '已删除「' + board.name + '」'
  message.title = message.textContent
  pageUndo.hidden = false
  function tick() {
    const ms = until - performance.now()
    if (ms <= 0) return dismissRecovery()
    const seconds = Math.ceil(ms / 1000)
    pageUndo.querySelector('.undo-count').textContent = seconds
    pageUndo.style.setProperty('--remaining', seconds / 10 + 'turn')
    recoveryTimer = setTimeout(tick, Math.ceil(ms - (seconds - 1) * 1000))
  }
  tick()
}
function restorePage() {
  const item = removedPage
  dismissRecovery()
  if (!item || performance.now() >= item.until || d.boards.some((v) => v.id === item.board.id)) return
  if (revision === item.revision) {
    // A pure undo keeps normal redo available, even if the user has flipped pages.
    history('undo', !item.wasActive || item.navigated)
  } else {
    d.boards.splice(item.index, 0, item.board)
    commit()
  }
}
function reorder(direction) {
  const list = selected(),
    rest = b.objects.filter((o) => !list.includes(o))
  if (direction === 'front') b.objects = rest.concat(list)
  else if (direction === 'back') b.objects = list.concat(rest)
  else {
    const u = units(b.objects),
      up = direction === 'up'
    if (!up) u.reverse()
    for (let i = u.length - 2; i >= 0; i--)
      if (list.includes(u[i][0]) && !list.includes(u[i + 1][0])) [u[i], u[i + 1]] = [u[i + 1], u[i]]
    b.objects = (up ? u : u.reverse()).flat()
  }
}
function rememberStyle(o, key) {
  if (o.type === 'text') {
    if (textStyleKeys.has(key)) textStyle[key] = o[key]
    return
  }
  if (key !== 'fill' && key !== 'stroke' && key !== 'sw') return
  if (whiteboard && o.force == null && (o.quickCurve || ['line','arrow','polyPath'].includes(o.type))) {
    const preset = lineDefaults(lineFamilyOf(o))
    if (['stroke','sw'].includes(key)) preset[key] = o[key]
    return
  }
  const category = o.force != null ? 'force' : o.math ? o.type : meta(o.type)?.category
  if (!category) return
  const style = shapeStyles.get(category) ?? {}
  style[key] = o[key]

  // The last choice wins. Remove only conflicting overrides so that new
  // shapes keep a visible fill or outline, using their own defaults.
  if ((key === 'stroke' && o.stroke === 'none') || (key === 'sw' && o.sw === 0)) {
    if (style.fill === 'none') delete style.fill
  } else if (key !== 'fill' || o.fill === 'none') {
    if (style.stroke === 'none') delete style.stroke
    if (style.sw === 0) delete style.sw
  }
  shapeStyles.set(category, style)
}
function setProp(key, value, live = false) {
  const list = selected()
  if (list.length === 1 && curveIndex(list[0]) >= 0 && ['stroke', 'sw', 'dash'].includes(key)) {
    if (key === 'sw') value = Math.max(1, value)
    return updatePlot(list[0], { [key]: value }, live)
  }
  if (key === 'angle' && list.length === 1) value -= lineOffset(list[0])
  if (['x', 'y', 'w', 'h', 'angle'].includes(key) && list.some((o) => o[key] !== value))
    detachStandalone(list)
  if (!list.length) {
    if (whiteboard && value !== 'custom') {
      applyPageSize()
      customized.add(b.id)
    }
    if (key === 'preset') {
      if (value === 'custom') {
        panel.querySelector('input').select()
        return
      }
      ;[b.w, b.h] = value.split('x').map(Number)
    } else if (['w', 'h', 'bg'].includes(key)) b[key] = value
    if (key === 'bg') adaptInk(b.objects, b.bg)
    if (key !== 'bg') view().zoom = view().ox = view().oy = 0
  } else
    for (const o of list) {
      if (o.cover && ['fill','stroke','sw','opacity','dash'].includes(key)) continue
      if (
        key === 'fill' &&
        (strokeOnly(o.type) ||
          o.type === 'image' ||
          (o.type === 'text' && (value === 'none' || list.some((a) => a.type !== 'text'))))
      )
        continue
      if (['stroke', 'sw', 'dash'].includes(key) && o.type === 'text') continue
      if (key === 'stroke' && value === 'none' && strokeOnly(o.type)) continue
      const pinSource = o.type === 'phySpring' && ['x','y','w','h','angle'].includes(key) ? { ...o } : null
      const next = key === 'sw' && strokeOnly(o.type) ? Math.max(1, value) : value
      if (key === 'stroke' && value !== 'none' && !o.sw) o.sw = 2
      if (key === 'sw' && next > 0 && o.stroke === 'none') o.stroke = '#192737'
      if ((ratio || isPhysics(o)) && list.length === 1 && ['w', 'h'].includes(key)) {
        const other = key === 'w' ? 'h' : 'w'
        o[other] = clamp((o[other] * value) / o[key], 0.01, 1e7)
      }
      if (o.type === 'pen' && ['stroke', 'sw', 'opacity'].includes(key)) penStyle[key] = next
      if (key === 'stroke') delete o.autoInk
      if (o.physics && (key === 'coils' || key === 'pivot')) Object.assign(o,setModelField(o,key,next))
      else o[key] = next
      if (pinSource) keepSpringPins(o,pinSource)
      if (!live) rememberStyle(o, key)
    }
  if (live) {
    invalidateTiles()
    draw()
  } else commit()
}
function checkCurve(o) {
  o = focusedCurve(o) || o
  if (isCurve(o.type) && !curveVisible(o.type, o.plot)) toast('当前范围内没有曲线，请调整显示范围或截断值')
}
function updateTransformFields(o, index) {
  const t = graphTransform(o, index)
  for (const field of panel.querySelectorAll('input[data-transform]')) {
    const key = field.dataset.transform
    field.value = +(t[key] * (key.startsWith('s') ? 100 : 1)).toPrecision(7)
  }
}
function updatePlot(o, changes, live = false) {
  const index = curveIndex(o)
  try {
    if ('cycles' in changes) {
      const curve = focusedCurve(o) || o
      changes = {w:waveFrequency(curve.type,curve.plot,changes.cycles)}
    }
    if (index >= 0) o.plot = editGraphCurve(o.plot, index, changes)
    else {
      const plot = changePlot(meta(o.type), o.plot, changes)
      const next = fitAfterEdit(o,plot,changes,toast)
      if (!next.quickRange) delete o.quickRange
      Object.assign(o,next)
    }
  } catch (error) {
    sidebar()
    toast(error.message)
    return
  }
  if (live) {
    invalidateTiles()
    draw()
    return
  }
  commit()
  checkCurve(o)
}

function graphColor(o) {
  const colors = darkPaper(sheet().bg)
    ? ['#ffcf45', '#ff747c', '#38cf91', '#c5a3ff', '#62e2fa', '#ff9f50', '#ff92cd', '#ffffff']
    : ['#2862ed', '#dc374b', '#078659', '#8651cc', '#e07912', '#0786a4', '#c02f8e', '#394d62']
  const curves = o.plot.curves || []
  const used = new Set([o.stroke, ...curves.map((c) => c.stroke)].map((c) => c.toLowerCase()))
  return colors.find((c) => !used.has(c)) || colors[curves.length % colors.length]
}

function traceOnBoard(t) {
  if (drag || dialog.open || edit) return
  const items = traceInstrument(t,autoColor(sheet().bg))
  if (items.length+b.objects.length>50000 || items.some(item=>!validFrame(item)))
    return toast('请检查画布位置或新建一页')
  b.objects.push(...items)
  choose([])
  commit()
}

function validFrame({x,y,w,h}) {
  return Math.max(Math.abs(x),Math.abs(y),w,h)<=1e7 && Math.min(w,h)>=.01
}

function circuitAction(arg,list) {
  if (arg==='flow' && list.length===1) {
    flow.toggle(b,list[0])
    choose([])
    return refresh()
  }
  if (arg==='close') {
    flow.stop()
    return draw()
  }
  if (arg==='highlight' || arg==='direction') flow.stop()
  if (arg==='unmark' || arg==='undirect') {
    const key=arg==='unmark'?'highlight':'direction'
    const marked=b.objects.filter(o=>o.wire?.[key] && !o.hidden && !o.locked)
    if (!marked.length) return toast(key==='highlight'?'本页没有可清除的导线高亮':'本页没有可隐藏的导线方向')
    flow.stop()
    replace(marked.map(o=>({...o,wire:{...o.wire,[key]:key==='highlight'?false:0}})))
    commit()
    return
  }
  if (arg==='series' || arg==='parallel') {
    const area=workArea()
    const w=Math.min(area.w*.72,area.h*1.14,760/z)
    const parts=circuitTemplate(arg,area.x+area.w/2,area.y+area.h*(whiteboard ? .46 : .5),w,autoColor(sheet().bg))
    if (b.objects.length+parts.length>50000) return toast('本页对象已满，请先新建画布')
    if (!parts.every(o=>validFrame(o) && o.sw<=2000)) return toast('请调整视野或缩放比例后重试')
    b.objects.push(...parts)
    closeProps()
    layers=false
    curveFocus=null
    choose([])
    selectTool('select')
    commit()
    return
  }
  const a=list[0]
  if (!a || list.some(o=>o.locked)) return
  if (arg==='switch' || arg==='polarity') {
    if (list.length!==1 || a.groups.length) return
    const next=arg==='switch'?toggleSwitch(a):cyclePolarity(a)
    if (next===a) return
    replace([next])
  } else {
    if (!list.every(o=>o.wire)) return
    const highlight=!list.every(o=>o.wire.highlight)
    const direction=a.wire.direction===1?-1:a.wire.direction===-1?0:1
    replace(list.map(o=>{
      const wire={...o.wire}
      if (arg==='highlight') wire.highlight=highlight
      if (arg==='direction') wire.direction=direction
      if (arg==='route') {
        wire.axis=wire.axis==='x'?'y':'x'
        delete wire.bend
        delete wire.shift
      }
      return {...o,wire}
    }))
  }
  commit()
}

function mathAction(owner) {
  hideMenu()
  openMath(dialog,{
    owner,stroke:type=>owner?.stroke || shapeStyles.get(type)?.stroke || autoColor(sheet().bg),dark:darkPaper(sheet().bg),
    instrument(kind) {
      closeProps()
      curveFocus = copySource = null
      choose([])
      draw()
      instruments.show(kind)
    },
    apply(math) {
      if (!owner && b.objects.length>=50000) throw Error('本页对象已满，请先新建画布')
      const type = mathType(math.kind), area = workArea()
      let w = Math.min(area.w*.65,area.h*.87,780/z), h = w/(type==='mathAxis'?5.5:1.65)
      if (owner) ({w,h}=owner)
      if (type==='mathFormula') {
        ctx.save()
        const box = formulaBox(ctx,math.source)
        ctx.restore()
        let scale = Math.min(area.w*.78/box.w,area.h*.44/box.h,55/z)
        if (owner) {
          ctx.save()
          const old = formulaBox(ctx,owner.math.source)
          ctx.restore()
          scale = Math.min(owner.w/old.w,owner.h/old.h)
        }
        w = box.w*scale
        h = box.h*scale
      }
      const x = owner?owner.x+(owner.w-w)/2:area.x+(area.w-w)/2
      const y = owner?owner.y+(owner.h-h)/2:area.y+(area.h-h)/2-(whiteboard ? .035*area.h : 0)
      const style = shapeStyles.get(type)
      const target = owner?{...owner,math,x,y,w,h}:make(type,x,y,w,h,
        {math,fill:'none',stroke:autoColor(sheet().bg),sw:type==='mathGrid'?1.5:2.6,
          ...style,...(style?.stroke?{}:{autoInk:true})})
      if (!validFrame(target)) throw Error('请检查对象尺寸或画布位置')
      if (owner) replace([target])
      else if (type==='mathGrid') b.objects.unshift(target)
      else b.objects.push(target)
      closeProps()
      curveFocus = copySource = null
      layers = false
      choose([target])
      const resume = returnAfterInsert
      selectTool('select')
      if (whiteboard) returnAfterInsert = owner?resume:previousMode.tool!=='select'
      commit()
    }
  })
}

function labAction(o, action, anchor) {
  if (action === 'new') o = null
  else if (!isAxesOnly(o?.type) || o.groups.length) return
  const data = o?.plot.lab
  if (action === 'edit' || action === 'new') {
    hideMenu()
    return openLab(dialog, {owner:o, dark:darkPaper(sheet().bg), apply(lab,autoRange) {
      if (!o && b.objects.length >= 50000) throw Error('本页对象已满，请先新建画布')
      const plot = labPlot(lab,o,autoRange)
      let target
      if (o) {
        target = {...o,plot}
        replace([target])
      } else {
        const area = workArea()
        const w = Math.min(area.w*.72,area.h*1.01,960/z), h = w/1.6
        const x = area.x+(area.w-w)/2, y = area.y+(area.h-h)/2-(whiteboard ? .035*area.h : 0)
        if (Math.max(Math.abs(x),Math.abs(y),w,h)>1e7 || h<.01) throw Error('请先将视野移回画布中心')
        target = make('fnAxes',x,y,w,h,{plot,stroke:autoColor(sheet().bg),sw:2,autoInk:true})
        b.objects.push(target)
      }
      closeProps()
      curveFocus = copySource = null
      layers = false
      choose([target])
      selectTool('select')
      if (lab?.kind === 'manual' && !lab.manual) labDraft = target.id
      commit()
    }})
  }
  if (!data) return
  if (action === 'fit') return popup(labMenu(data),anchor)
  if (action === 'draw' || action === 'manual' && !data.manual) {
    closeProps()
    curveFocus = copySource = null
    selectTool('select')
    labDraft = o.id
    return refresh()
  }
  const next = action === 'connect' || action === 'equation' ? {...data,[action]:!data[action]} : {...data,kind:action}
  try {
    replace([{...o,plot:labPlot(next,o,false)}])
    commit()
  } catch (error) { toast(error.message) }
}

function moveLab(e, finish = false) {
  const length = Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)
  if (length < (drag.start ? 8 : 2)) {
    if (finish) {
      if (drag.start) toast('请在坐标系内拖画一条直线')
      rewindDrag(false)
      draw()
    }
    return
  }
  try {
    replace([manualLab(drag,pos(e),z,d.snap && !e.altKey)])
  } catch (error) {
    if (finish) {
      rewindDrag(false)
      toast(error.message)
      draw()
    }
    return
  }
  drag.moved = true
  if (finish) {
    drag = labDraft = null
    return commit()
  }
  invalidateTiles()
  draw()
}

function startPoints(o) {
  if (o.plot.curves?.length >= 128) return toast('每个坐标系最多添加 128 条曲线')
  hideMenu()
  closeProps()
  curveFocus = copySource = null
  selectTool('select')
  pointDraft = { o, nodes: [], color: graphColor(o), snap: pointSnap }
  pointBar.hidden = false
  refresh()
}
function draftAction(action) {
  if (!pointDraft) return
  const { o, nodes, color } = pointDraft
  if (action === 'snap') pointDraft.snap = pointSnap = !pointSnap
  else if (action === 'undo') {
    nodes.pop()
    pointDraft.hover = null
  } else {
    pointBar.hidden = true
    pointDraft = null
    if (action === 'finish' && nodes.length >= 2 && b.objects.includes(o)) {
      try {
        const plot = insertGraphCurve(o.plot, {
          type:'fnPolyline', stroke:color, sw:3, dash:'solid',
          plot:{nodes, leftEnd:'solid', rightEnd:'solid'},
        })
        replace([{...o,plot}])
        curveFocus = { id:o.id, index:plot.curves.length-1, slot:nodes.length-1 }
        return commit()
      } catch (e) { toast(e.message) }
    }
  }
  refresh()
}
function draftPoint(e) {
  const {o,nodes,snap} = pointDraft
  return pickNode(o,-1,pos(e),z,snap && !e.altKey,nodes.slice(-1),true)
}
function addPoint(e) {
  const {o,nodes} = pointDraft
  const tip = draftPoint(e)
  drag = null
  pointDraft.hover = null
  if (!tip) {
    toast('请在坐标系内落点')
    return draw()
  }
  const prev = nodes.at(-1)
  const now = performance.now()
  if (prev) {
    const p = mapGraphPoint(o,-1,...prev), q = mapGraphPoint(o,-1,...tip)
    const distance = Math.hypot(p.x-q.x,p.y-q.y)*z
    if (nodes.length >= 2 && distance < 13 && now-pointDraft.time < 480) return draftAction('finish')
    if (distance < 1) return draw()
  }
  nodes.push(tip)
  pointDraft.time = now
  if (nodes.length >= 256) return draftAction('finish')
  toolbar()
  draw()
}
function moveNode(e) {
  const {list:[parent],index,slot,sx,sy} = drag
  const dx = e.clientX-sx, dy = e.clientY-sy
  if (!drag.moved && Math.hypot(dx,dy) < (drag.kind==='touch'?7:3)) return
  drag.moved = true
  const nodes = parent.plot.curves[index].plot.nodes.slice()
  const point = mapGraphPoint(parent,index,...nodes[slot])
  const adjacent = [nodes[slot-1],nodes[slot+1]].filter(Boolean)
  nodes[slot] = pickNode(parent,index,{x:point.x+dx/z,y:point.y+dy/z},z,
    pointSnap && !e.altKey,adjacent)
  const plot = editGraphCurve(parent.plot,index,{nodes})
  replace([{...parent,plot}])
  invalidateTiles()
  draw()
}

function moveStudy(e) {
  const { owner,index,key,settings,domain:[lo,hi],sx,sy,originalObjects } = drag
  if (!drag.moved && Math.hypot(e.clientX-sx,e.clientY-sy) < (drag.kind === 'touch' ? 6 : 2)) return
  const p = pos(e)
  const u = unmapGraphPoint(owner,-1,p.x,p.y).x
  // Snap close to integer abscissas. Alt or the numeric fields allow exact placement.
  const snap = Math.abs(Math.round(u)-u)*owner.w*z/(owner.plot.xMax-owner.plot.xMin) < 5
  const x = clamp(!e.altKey && snap ? Math.round(u) : +u.toPrecision(8),lo,hi)
  if (drag.last === x) return
  drag.last = x
  drag.moved = true
  replace(studyChanges(originalObjects,owner,index,{...settings,[key]:x}))
  invalidateTiles()
  draw()
}

function openStudy(o,anchor) {
  const index = curveIndex(o)
  if (o.groups.length || !o.plot || index < 0 && !isCurve(o.type)) return
  let base = b.objects, owner = o
  const contents = studyPanel(o,index,{
    update(settings,live) {
      const changed = studyChanges(base,owner,index,settings)
      replace(changed)
      if (live) {
        invalidateTiles()
        draw()
      } else {
        owner = changed[0]
        commit()
        base = b.objects
      }
      return changed[0]
    },
    cancel() {
      b.objects = base
      invalidateTiles()
      draw()
      return owner
    },
    peers:() => linkedTraces(b.objects).filter(p => p.owner.id !== o.id || p.index !== index),
    close:hideMenu,
  })
  showGraphPanel(o,anchor,contents)
}

function editPieces(o,index) {
  hideMenu()
  closeProps()
  openPiecewise(dialog,o,index,graphColor(o),plot => {
    replace([{...o,plot}])
    curveFocus = {id:o.id,index:index < 0 ? plot.curves.length-1 : index}
    copySource = null
    commit()
  })
}

function openGraphControls(o,anchor) {
  const index = curveIndex(o)
  const curve = focusedCurve(o) || o
  if (curve.plot?.pieces && !o.groups.length) return editPieces(o,index)
  if (o.groups.length || (!curve.plot?.nodes && !isCurve(curve.type))) return
  let base = o, pending = false
  // Do not build later previews on an already rescaled or trimmed preview.
  const apply = (patch, live) => {
    if (Object.hasOwn(patch,'reference'))
      patch = { ...patch, reference: patch.reference ? snapshotReference(base,index) : undefined }
    let next
    try {
      const plot = index < 0 ? changePlot(meta(base.type),base.plot,patch)
        : editGraphCurve(base.plot,index,patch)
      next = fitAfterEdit(base,plot,patch,message=>{ if (!live) toast(message) })
    } catch (err) {
      toast(err.message)
      return null
    }
    pending = live
    replace([next])
    if (live) {
      invalidateTiles()
      draw()
    } else {
      base = next
      commit()
      checkCurve(next)
    }
    return index < 0 ? next : graphCurve(next,index)
  }
  const change = patch => apply(patch,false)
  const cancel = () => {
    if (!pending) return
    pending = false
    replace([base])
    invalidateTiles()
    draw()
  }
  const select = (slot,toggle) => {
    if (toggle) pointSnap = !pointSnap
    curveFocus = {id:o.id,index,slot}
    draw()
    return pointSnap
  }
  const fit = () => {
    try {
      const next = extendVertical(base,index)
      if (next.plot===base.plot && next.fixedY===base.fixedY) {
        toast('已显示当前区间内的曲线')
        return
      }
      base = next
      replace([next])
      commit()
      return index<0?next:graphCurve(next,index)
    } catch (err) { toast(err.message) }
  }
  const contents = curve.plot.nodes
    ? nodePanel(o,index,Math.min(curveFocus.slot || 0,curve.plot.nodes.length-1),change,select,hideMenu)
    : graphPanel({curve, fit, preview:patch=>apply(patch,true), commit:change, cancel, close:hideMenu})
  showGraphPanel(o,anchor,contents)
}
function showGraphPanel(o,anchor,contents) {
  popup(contents,anchor)
  // A projection screen usually has spare space on one side. Keep the
  // controls there even as a change in amplitude moves the quick bar.
  if (whiteboard && quickBar.contains(anchor)) {
    const r = stage.getBoundingClientRect()
    const right = ox + (o.x+o.w)*z, left = ox + o.x*z
    const bottom = innerHeight - dockHeight()
    menu.style.maxHeight = Math.max(100,bottom-16)+'px'
    const w = menu.offsetWidth
    // Reserve the result rows so toggling readouts never moves a slider
    // under the user's hand or pushes the analysis panel over the dock.
    const h = contents.classList.contains('study-panel') ? 590 : menu.offsetHeight
    const x = W-right > left ? r.right-w-8 : r.left+8
    menu.style.left = clamp(x,8,innerWidth-w-8)+'px'
    menu.style.top = Math.max(8, (bottom-h)/2)+'px'
  }
}

function graphAction(o, action, value, anchor) {
  if (action === 'adjust') return openGraphControls(o,anchor)
  if (action === 'study') return openStudy(o,anchor)
  if (!isAxesOnly(o?.type) || o.groups.length) return
  if (action === 'piece') return editPieces(o,-1)
  if (action === 'points') return startPoints(o)
  if (action === 'add') return popup(graphPicker(), anchor)
  let index = curveIndex(o)
  if (action === 'new') {
    try {
      o.plot = addGraphCurve(o.plot, meta(value), graphColor(o), 3)
    } catch (error) {
      toast(error.message)
      return
    }
    index = o.plot.curves.length - 1
  } else if (action === 'reset') {
    if (index < 0) return
    o.plot = setGraphTransform(o, index, null)
    copySource = null
    return commit()
  } else if (action === 'remove') {
    if (value !== undefined) {
      if (anchor?.closest('.graph-delete')?.dataset.owner !== o.id) return
      index = Number(value)
    }
    if (!o.plot.curves?.[index]) return
    const curves = removeTrace(o.plot.curves,index)
    o.plot = { ...o.plot, curves }
    if (!curves.length) delete o.plot.curves
    // A second tap or key press must not inherit the parent as a new target.
    choose([])
    hover = null
    index = -1
  } else if (action === 'pick') {
    index = value === 'axis' ? -1 : Number(value)
  }
  curveFocus = index < 0 ? null : { id: o.id, index }
  copySource = null
  layers = false
  if (action === 'new' || action === 'manage') {
    if (whiteboard && !aside.classList.contains('open')) toggleProps()
    if (!whiteboard && document.body.classList.contains('focus')) act('focus')
  }
  if (action === 'new' || action === 'remove') commit()
  else {
    sidebar()
    draw()
  }
  if (action !== 'remove') panel.scrollTop = 0
  if (index >= 0) checkCurve(o)
}
panel.oninput = (e) => {
  const input = e.target
  if (input.dataset.color) {
    input.parentNode.style.background = input.value
    setProp(input.dataset.color, input.value, true)
  }
}
panel.onchange = (e) => {
  const input = e.target,
    key = input.dataset.prop || input.dataset.color || input.dataset.hex
  if (input.dataset.transform) {
    const o = selected()[0], index = curveIndex(o), prop = input.dataset.transform
    if (index < 0 || !Number.isFinite(input.valueAsNumber)) return sidebar()
    const t = graphTransform(o, index)
    t[prop] = input.valueAsNumber / (prop.startsWith('s') ? 100 : 1)
    try {
      o.plot = setGraphTransform(o, index, t)
    } catch (error) {
      sidebar()
      return toast(error.message)
    }
    return commit()
  }
  if (input.dataset.plot) {
    if (input.type === 'number' && !Number.isFinite(input.valueAsNumber)) return sidebar()
    const value = input.type === 'number' ? input.valueAsNumber : input.value
    return updatePlot(selected()[0], { [input.dataset.plot]: value })
  }
  if (!key) return
  let value = input.value
  if (input.type === 'number') {
    if (value === '') {
      sidebar()
      return
    }
    value = clamp(Number(value), +input.min, +input.max)
    if (['angle', 'sides', 'points', 'heads'].includes(key) || (!selected().length && ['w', 'h'].includes(key)))
      value = Math.round(value)
  }
  if (input.dataset.hex) {
    value = value.replace(/^#/, '')
    if (/^[a-f0-9]{3}$/i.test(value)) value = [...value].map((c) => c + c).join('')
    if (!/^[a-f0-9]{6}$/i.test(value)) {
      sidebar()
      return
    }
    value = '#' + value
  }
  setProp(key, key === 'force' ? value.trim().slice(0, 12) : value)
}
panel.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing && e.target.tagName === 'INPUT') e.target.blur()
  if (e.key === 'Tab') {
    preserveInspector = { count: selected().length }
    setTimeout(() => (preserveInspector = false), 0)
  }
}
function hideMenu() {
  if (menu.hidden) return
  menu.firstElementChild?.dispose?.()
  menuAnchor?.removeAttribute('aria-expanded')
  menuAnchor = null
  menu.hidden = true
  menu.style.maxHeight = ''
  menu.replaceChildren()
}
function positionBoardMenu() {
  if (quickBounds && quickBar.contains(menuAnchor))
    return positionQuickMenu(menu, menuAnchor, quickBounds, stage.getBoundingClientRect(), innerHeight - dockHeight())
  const r = menuAnchor.getBoundingClientRect()
  const left = r.left + (r.width - menu.offsetWidth) / 2
  if (floatingPen.rail.contains(menuAnchor)) {
    const row = floatingPen.rail.getBoundingClientRect()
    const y = row.bottom + 8 + menu.offsetHeight < innerHeight - dockHeight() ?
      row.bottom + 8 : row.top - menu.offsetHeight - 8
    menu.style.left = clamp(left,8,innerWidth-menu.offsetWidth-8)+'px'
    menu.style.top = clamp(y,6,innerHeight-dockHeight()-menu.offsetHeight-6)+'px'
    return
  }
  menu.style.left = clamp(left, 8, innerWidth - menu.offsetWidth - 8) + 'px'
  menu.style.top = Math.max(6, dock.getBoundingClientRect().top - menu.offsetHeight - 8) + 'px'
}
function popup(content, anchor, x, y) {
  hideMenu()
  if (whiteboard) $('#toast').textContent = ''
  if (typeof content === 'string') menu.innerHTML = content
  else menu.replaceChildren(content)
  menu.hidden = false
  menu.scrollTop = 0
  if (panel.contains(anchor)) {
    menuAnchor = anchor
    anchor.setAttribute('aria-expanded', 'true')
    const side = aside.getBoundingClientRect()
    x = side.left > innerWidth / 2 ? side.left - menu.offsetWidth - 8 : side.right + 8
    y = anchor.getBoundingClientRect().top
    menu.style.left = clamp(x, 8, innerWidth - menu.offsetWidth - 8) + 'px'
    menu.style.top = clamp(y, 6, innerHeight - dockHeight() - menu.offsetHeight - 6) + 'px'
    return
  }
  if (whiteboard || quickBar.contains(anchor)) {
    closeProps()
    menuAnchor = dock.contains(anchor) || quickBar.contains(anchor) || floatingPen.rail.contains(anchor) ? anchor : dock.querySelector('[data-act=boardMenu]')
    menuAnchor.setAttribute('aria-expanded', 'true')
    positionBoardMenu()
    return
  }
  if (anchor) {
    const r = anchor.getBoundingClientRect(),
      side = anchor.closest('nav')
    x = side ? r.right + 12 : r.left
    y = side ? r.top : r.bottom + 6
    if (!side && r.bottom > innerHeight / 2) y = r.top - menu.offsetHeight - 6
  }
  menu.style.left = clamp(x, 6, innerWidth - menu.offsetWidth - 6) + 'px'
  menu.style.top = clamp(y, 6, innerHeight - menu.offsetHeight - 6) + 'px'
}
function items(list) {
  return list
    .map((v) =>
      v
        ? btn(v[0], v[1], v[2], '', esc(v[2]) + (v[3] ? '<small>' + v[3] + '</small>' : ''), 16, v[4])
        : '<hr>',
    )
    .join('')
}
const fileItems = [
  ['new', 'FilePlus2', '新建工程'],
  ['open', 'FolderOpen', '打开工程', 'Ctrl+O'],
  ['save', 'Save', '保存工程副本', 'Ctrl+S'],
  ['recovery', 'Files', '最近与历史'],
  ['previousDraft', 'Undo2', '上一份草稿'],
  ['renameDoc', 'FilePenLine', '重命名工程'],
  null,
  ['add', 'Plus', '新建画布', 'Ctrl+T'],
  ['pdf', 'FileDown', '导入 PDF'],
  ['materials', 'SquareStack', '素材库'],
  ['lesson', 'BookMarked', '课前状态'],
  ['nav:open', 'Map', '视野导航'],
  ['sample', 'LayoutTemplate', '插入示例画布'],
  ['export', 'Download', '导出图片或 PDF', 'Ctrl+E'],
  null,
  ['help', 'Keyboard', '快捷键与操作', '?'],
]
function tabMenu(id, x, y) {
  contextTab = d.boards.find((a) => a.id === id)
  popup(
    items([
      ['renameTab', 'FilePenLine', '重命名画布'],
      ['cloneTab', 'Files', '复制画布'],
      ['add', 'Plus', '新建画布'],
      null,
      ['removeTab', 'Trash2', '删除画布', '', d.boards.length === 1],
    ]),
    null,
    x,
    y,
  )
}
function contextMenu(e) {
  e.preventDefault()
  if (e.target === surface && lastHold && performance.now() - lastHold.time < 1000 &&
      Math.hypot(e.clientX - lastHold.x, e.clientY - lastHold.y) < 18 &&
      (e.pointerType !== 'mouse' || e.sourceCapabilities?.firesTouchEvents)) return
  // Windows may send a long-press context menu *after* pointerup.
  if (e.target === surface && ['pen', 'lasso'].includes(tool)) return
  let o
  if (e.target === surface) {
    if (drag) return
    const p = pos(e)
    o = at(p)
    if (!o || !sel.includes(unit(o))) choose(o ? [o] : [])
    const index = sel.length === 1 ? curveAt(o, p) : -1
    if (index !== curveIndex(o)) copySource = null
    curveFocus = index < 0 ? null : { id: o.id, index }
  }
  if (whiteboard) {
    if (e.target === surface) {
      selectTool('select')
      closeProps()
      toggleProps()
    }
    return
  }
  const el = e.target.closest('[data-act^="tab:"]')
  if (el) {
    tabMenu(el.dataset.act.split(':')[1], e.clientX, e.clientY)
    return
  }
  if (e.target !== surface) return
  sidebar()
  draw()
  if (curveFocus) {
    const actions = [
      ['cut', 'Scissors', '剪切曲线', 'Ctrl+X'],
      ['copy', 'Copy', '复制曲线', 'Ctrl+C'],
      ['copyImage', 'FileImage', '复制为图片'],
      ['duplicate', 'CopyPlus', '创建曲线副本', 'Ctrl+D'],
      ['graph:reset', 'RefreshCw', '还原位置和缩放'],
      null,
      ['graph:remove', 'Trash2', '删除这条曲线', 'Del'],
    ]
    return popup(items(actions), null, e.clientX, e.clientY)
  }
  const list = selected(),
    n = units(list).length
  const actions = n
    ? [
        ['cut', 'Scissors', '剪切', 'Ctrl+X'],
        ['copy', 'Copy', '复制', 'Ctrl+C'],
        ['copyImage', 'FileImage', '复制为图片'],
        ...(list.length === 1 && list[0].type === 'image' ? [['imageEdit', 'Crop', '裁剪与调色']] : []),
        ['duplicate', 'CopyPlus', '创建副本', 'Ctrl+D'],
        null,
        ...(n > 1
          ? [['group', 'Group', '组合', 'Ctrl+G']]
          : o?.groups.length
            ? [['ungroup', 'Ungroup', '取消组合', 'Ctrl+Shift+G']]
            : []),
        ['front', 'BringToFront', '置于顶层'],
        ['up', 'ArrowUp', '上移一层'],
        ['down', 'ArrowDown', '下移一层'],
        ['back', 'SendToBack', '置于底层'],
        null,
        ['lock', 'LockKeyhole', '锁定'],
        ['delete', 'Trash2', list.length === 1 && !o?.groups.length && o?.plot?.curves?.length ? '选择删除…' : '删除', 'Del'],
      ]
    : [
        ['paste', 'Clipboard', '粘贴对象', 'Ctrl+V', !clipboard.length],
        ['all', 'SquareDashed', '全选', 'Ctrl+A'],
        ['fit', 'Maximize', '适应窗口', 'Ctrl+0'],
        ['add', 'Plus', '新建画布'],
      ]
  popup(items(actions), null, e.clientX, e.clientY)
}
document.addEventListener('contextmenu', (e) => {
  if (pointDraft || geometryPick) return e.preventDefault()
  if (!inputActive()) contextMenu(e)
})
document.addEventListener(
  'pointerdown',
  (e) => {
    if (whiteboard && !menu.hidden && menu.querySelector('.wb-page-menu')) {
      if (e.target === menu) closePageSlide(menu)
      if (e.target === surface) {
        // A tap outside the picker dismisses it without drawing a stray dot.
        if (!closePageSlide(menu)) hideMenu()
        e.preventDefault()
        e.stopPropagation()
        return
      }
    }
    if (!menu.contains(e.target) && !menuAnchor?.contains(e.target)) hideMenu()
    if (whiteboard && !aside.contains(e.target) && !e.target.closest('[data-act=boardProps],#miniMap') &&
        !(menu.contains(e.target) && panel.contains(menuAnchor))) closeProps()
    if (panel.contains(e.target) && (edit || panel.contains(document.activeElement))) {
      preserveInspector = { count: selected().length }
      setTimeout(() => (preserveInspector = false), 0)
    }
  },
  true,
)
window.onblur = () => {
  laser.clear()
  space = false
  touches.reset()
  if (drag?.mode === 'laser' || drag?.ink || drag?.mark || drag?.joinable || ['resume', 'geometry', 'lab', 'graphNode', 'draftPoint', 'model', 'poly', 'linePoint', 'origin', 'curveMove', 'curveResize', 'lasso'].includes(drag?.mode) || (whiteboard && drag?.kind === 'pen')) {
    rewindDrag(false)
    refresh()
  }
  if ((connectionHint || guides.length) && !drag) {
    guides = []
    connectionHint = null
    draw()
  }
  hideMenu()
}
window.onresize = hideMenu
function manageLocks() {
  const page = b
  closeProps()
  const opened = lockPicker(page, { ox, oy, z }, (id) => {
    if (page !== b) return
    for (const o of b.objects) if (unit(o) === id) delete o.locked
    sel = []
    commit()
    toast('已解锁，可重新选择')
  })
  if (!opened) toast('本页没有锁定内容')
}
// Only a committed page crosses from the temporary writing surface into the
// lesson. Park the actual document and history by reference, without cloning
// a large class or writing temporary marks to the instructor's autosave.
function openScratch() {
  if (scratch || switching) return
  if (edit) $('#editor').blur()
  closeProps()
  dismissRecovery()
  const pending = saveLocal()
  scratch = { d, b, past, future, current, trail, boardViews, customized, pending,
    whiteboard, editorState, tool, layers, ratio, sel, curveFocus, previousMode, activeSlot,
    mapOpen: !!miniMap, brush: brushes.current.id }
  closeMap()
  laser.clear()
  const assets = {}
  for (const o of clipboard) if (o.src) assets[o.src] = d.assets[o.src]
  b = endless('临时草稿板')
  d = { ...d, boards: [b], active: b.id, name: b.name, assets }
  past = []
  future = []
  current = checkpoint(d)
  trail = createViewTrail()
  boardViews = new Map()
  customized = new Set()
  if (whiteboard) editorState = { layers: false, tool: 'pen', ratio: false, sel: [], board: b.id }
  tool = 'pen'
  previousMode = { tool }
  brushes.reset()
  sel = []
  layers = ratio = false
  hover = curveFocus = copySource = activeSlot = vertex = null
  document.body.classList.add('scratch')
  delete dock.dataset.fit
  web?.postMessage('dirty')
  invalidateTiles()
  refresh()
  toast('临时草稿不自动保存，点「转为新页」保留')
}
function finishScratch(keep) {
  if (!scratch) return false
  if (keep && scratch.d.boards.length >= 4096) {
    toast('画布已满，请先导出草稿')
    return false
  }
  const page = b, assets = d.assets, parent = scratch
  closeMap()
  closeProps()
  laser.clear()
  scratchTools.remove()
  document.body.classList.remove('scratch')
  delete dock.dataset.fit
  scratch = null
  ;({ d, b, past, future, current, trail, boardViews, customized, editorState,
      tool, layers, ratio, sel, curveFocus, previousMode, activeSlot } = parent)
  if (whiteboard !== parent.whiteboard) {
    if (whiteboard) {
      editorState = { layers, tool, sel, board: b.id, ratio }
      layers = false
      tool = 'pen'
      sel = []
      activeSlot = null
    } else {
      ;({ layers, tool, sel, ratio } = editorState)
      if (editorState.board !== b.id) sel = []
      editorState = null
    }
    curveFocus = null
  }
  brushes.use(parent.brush)
  hover = copySource = vertex = null
  // Allow copying a diagram back even when the rest of the scratch is discarded.
  for (const o of clipboard) if (o.src) d.assets[o.src] = assets[o.src]
  invalidateTiles()
  previewId = adaptBlank(b) ? b.id : null
  if (keep) {
    let n = 1
    const names = new Set(d.boards.map(p => p.name))
    while (names.has('草稿 ' + n)) n++
    page.name = '草稿 ' + n
    collectImages(page, src => { d.assets[src] = assets[src] })
    d.boards.splice(d.boards.indexOf(b) + 1, 0, page)
    commit()
    toast('已转为下一页「' + page.name + '」，可撤销')
  } else {
    setDirty(dirty)
    refresh()
    toast('已返回原页')
  }
  if (parent.mapOpen) navigate('map')
  return true
}
function scratchAction(action) {
  if (!scratch) return
  if (action === 'keep') return finishScratch(true)
  if (action === 'save') {
    return modal('保存临时推导？', '<p>将草稿板转为下一页，再保存整个工程。</p>', '转为新页并保存', () => {
      if (!finishScratch(true)) return false
      act('save')
    })
  }
  if (!b.objects.length) return finishScratch(false)
  modal('丢弃临时草稿？', '<p>将返回原页。草稿板上的推导不会保留。</p>', '丢弃', () => finishScratch(false))
  dialog.querySelector('.primary').classList.add('destructive')
  dialog.querySelector('[data-act=cancel]').focus()
}
function restoreLesson(name) {
  const original = structuredClone(b.lesson)
  const lessonJump = { id: b.id, view: boardViews.get(b.id) ?? b.boardView }
  if (name) {
    const copy = { ...pageContent(sheet(), view()), id: uid(), name, objects: cloneList(b.objects) }
    if (b.bookmarks) copy.bookmarks = b.bookmarks
    if (b.infinite !== undefined) copy.infinite = b.infinite
    d.boards.splice(d.boards.indexOf(b) + 1, 0, copy)
  }
  // Retain the current page's name, identity, order and immutable lesson.
  Object.assign(b, original)
  previewId = null
  boardViews.delete(b.id)
  customized.add(b.id)
  curveFocus = hover = copySource = vertex = activeSlot = null
  sel = []
  closeProps()
  laser.clear()
  if (whiteboard) {
    previousMode = { tool: 'pen' }
    brushes.reset()
    tool = 'pen'
  } else tool = 'select'
  commit({ lessonJump })
  toast(name ? '已恢复课前状态，课堂副本在下一页' : '已恢复课前状态，可撤销')
}
function lessonDialog(action) {
  const ready = !!b.lesson
  const page = b
  if (action === 'remove') {
    modal('移除课前状态？', '<p>本页内容和已有课堂副本都会保留。</p>', '移除', () => {
      delete page.lesson
      commit()
      toast('已移除课前状态，可撤销')
    })
    dialog.querySelector('.primary').classList.add('destructive')
    dialog.querySelector('[data-act=cancel]').focus()
    return
  }
  const setting = !ready || action === 'update'
  const state = setting ? pageContent(sheet(), view()) : b.lesson
  const summary = '<div class="lesson-summary"><canvas aria-label="课前预览"></canvas><div><strong>' +
    esc(b.name) + '</strong><span>' + state.objects.length + ' 个对象 · ' +
    (state.objects.filter(o => o.locked).length + ' 个已锁定') + '</span></div></div>'
  if (setting) {
    modal(ready ? '更新课前状态？' : '设定课前状态', summary + '<p class="lesson-note">' +
      (ready ? '用本页当前内容和视野替换原课前状态。已有课堂副本不变。' :
        '记住本页内容、锁定状态和视野。下个班上课前，可在这里恢复并保留本班板书。') +
      '</p>', ready ? '更新' : '设定', () => {
        page.lesson = structuredClone(state)
        commit()
        toast(ready ? '已更新本页课前状态' : '已设定本页课前状态')
      })
  } else {
    const name = classroomName(d.boards, b.name)
    const note = '恢复本页内容和视野，当前板书留在下一页。'
    modal('恢复课前状态', summary +
      '<p class="lesson-note" id="lessonNote">' + note + '</p>' +
      '<label class="lesson-option"><input type="checkbox" id="keepLesson" checked>保留课堂副本</label>' +
      '<input type="text" id="lessonName" aria-label="课堂副本名称" maxlength="80" value="' + esc(name) + '">' +
      '<div class="lesson-tools">' +
      btn('lesson:update', 'RefreshCw', '更新课前状态', '', '更新课前状态', 16) +
      btn('lesson:remove', 'Trash2', '移除课前状态', '', '移除课前状态', 16) + '</div>', '恢复', () => {
        if (page !== b) return
        if ($('#keepLesson').checked && d.boards.length >= 4096) {
          $('#lessonNote').textContent = '已达画布数量上限，请先腾出一页或取消保留副本。'
          return false
        }
        restoreLesson($('#keepLesson').checked ? $('#lessonName').value.trim() || name : '')
      })
    $('#keepLesson').onchange = (e) => {
      const keep = e.target.checked
      $('#lessonName').disabled = !keep
      $('#lessonNote').textContent = keep ? note : '当前板书将被课前内容替换，不保留副本。'
      dialog.querySelector('.primary').classList.toggle('destructive', !keep)
    }
  }
  const area = previewArea({ ...state, infinite: b.infinite, id: b.id })
  const canvas = dialog.querySelector('canvas')
  const release = queueThumbnail(canvas, state, area, d.assets)
  dialog.addEventListener('close', function cleanup() {
    if (canvas.isConnected && dialog.open) return
    dialog.removeEventListener('close', cleanup)
    release()
  })
}
function clearPage(mode) {
  const page = b
  const area = viewport()
  if (mode === 'view') area.h = Math.max(0, area.h - dockHeight() / z)
  const plan = cleanupPlan(b, mode, area)
  if (!plan.count && mode === 'view') return toast('当前视野没有可完整清除的对象')
  if (!plan.count) return toast(mode === 'ink' ? '没有可清除的独立手写笔迹' : '没有可清除的内容')
  const run = () => {
    if (page !== b) return
    b.objects = plan.keep
    if (!b.infinite && !plan.keep.length) customized.add(b.id)
    sel = []
    curveFocus = hover = copySource = null
    closeProps()
    commit()
    toast('已清除 ' + plan.count + ' 项，可点撤销恢复')
  }
  const noProtection = mode === 'free' && !plan.keep.length
  if (mode !== 'view' && mode !== 'all' && !noProtection && !plan.outside && !plan.hidden) return run()
  const label = mode === 'view' ? '清理当前视野' : mode === 'ink' ? '清除手写' : mode === 'free' ? '清除未锁定内容' : '清空整页'
  const detail = [
    mode === 'view' ? '跨出视野、隐藏或锁定的对象及其组合会保留。' :
    noProtection ? '本页没有锁定内容，将全部清除。' :
      mode === 'all' ? '所有锁定内容也会清除。' : '锁定内容将保留。',
    plan.outside ? '包含屏幕外的内容。' : '',
    plan.hidden ? '包含隐藏内容。' : '',
  ].join('')
  modal(label + '？', '<p>将清除「' + esc(b.name) + '」中的 ' + plan.count + ' 项。' +
    detail + '<br>其他页面不受影响，可以一步撤销。</p>', label, run)
  dialog.querySelector('.primary').classList.add('destructive')
  dialog.querySelector('[data-act=cancel]').focus()
}
function act(action, el) {
  preserveInspector = false
  if (!b || drag || mapDrag) return
  if (labDraft && !['zoom','homeView','fit','plus','minus'].includes(action.split(':')[0])) {
    labDraft = null
    draw()
    if (action === 'lab:cancel') return
  }
  if (geometryPick) {
    if (action==='geometry:horizontal') return finishGeometry(true)
    stopGeometry()
    refresh()
    if (action==='geometry:cancel' || action==='undo') return
  }
  if (pointDraft) {
    if (action.startsWith('points:')) return draftAction(action.split(':')[1])
    if (action === 'undo') return draftAction('undo')
    if (!['zoom','homeView','fit','plus','minus'].includes(action.split(':')[0])) draftAction('finish')
  }
  if (polyDraft && action === 'undo') {
    polyDraft.points.pop()
    if (!polyDraft.points.length) polyDraft = null
    return refresh()
  }
  const [cmd, arg, val] = action.split(':')
  // Merely browsing pages or opening a palette must not discard vertices.
  // Preserve a drawable path when leaving the page or taking a snapshot.
  if (polyDraft && !(cmd === 'tool' && ['line', 'shapes'].includes(arg)) &&
      !['boardMenu','pages','more','file','help','zoomMenu','zoom','homeView','fit','plus','minus','minimize'].includes(cmd))
    finishPoly()
  const list = selected(), a = list[0]
  if (scratch && ['open', 'new', 'add', 'pages', 'tab', 'prev', 'next', 'sample', 'previousDraft', 'pdf', 'recovery',
    'renameTab', 'cloneTab', 'removeTab', 'renameDoc', 'lesson'].includes(cmd)) {
    return toast('请先将草稿转为新页，或丢弃后返回')
  }
  if (whiteboard && ['layers', 'freeze', 'hide', 'up', 'down', 'front', 'back'].includes(cmd)) return
  if (el && menuAnchor === el) return hideMenu()
  if (whiteboard && !el && !menu.hidden) hideMenu()
  const group = ['freeze', 'hide'].includes(cmd) ? b.objects.filter((o) => unit(o) === arg) : []
  if (['renameTab', 'cloneTab', 'removeTab'].includes(cmd)) {
    contextTab = d.boards.find((v) => v.id === (arg || contextTab?.id))
    if (!contextTab) return
  }
  switch (cmd) {
    case 'scratch':
      return scratchAction(arg)
    case 'nav':
      return navigate(arg)
    case 'mark':
      return bookmark(arg, Number(val))
    case 'diagram':
      return openDiagram(list,el)
    case 'lineStyle':
      if (list.length === 1) openLineStyle(a, el)
      return
    case 'lineMath':
      if (list.length === 1 && a.quickCurve) openLineMath(a, el)
      return
    case 'modelSnap':
      modelSnap = !modelSnap
      draw()
      return
    case 'modelPanel':
      if (list.length === 1 && isPhysics(a)) {
        const spec = meta(a.type)
        let related = relatedLines(b.objects,[a])
        popup(physicsPanel(a, spec, (next, live) => {
          if (selected()[0]?.id !== a.id) return
          // A preview may disconnect a locked line. Always start with the
          // bindings from the last commit, including on slider cancellation.
          const changed = [next,...related]
          replace(changed)
          if (live) {
            syncConnections(b,changed)
            invalidateTiles()
            draw()
          } else {
            commit()
            related = relatedLines(b.objects,[next])
          }
        }, hideMenu), el)
      }
      return
    case 'demo':
      if (!arg) return popup(demo.menu(), whiteboard?dock.querySelector('[data-act=more]'):$('nav [data-act="tool:shapes"]'))
      if (arg!=='timer') {
        choose([])
        instruments.hide()
        draw()
      }
      return demo.act(arg)
    case 'circuit':
      if (!arg) return popup(circuitMenu(), whiteboard?dock.querySelector('[data-act=more]'):$('nav [data-act="tool:shapes"]'))
      return circuitAction(arg,list)
    case 'math':
      if (arg==='open') mathAction(null)
      else if (list.length===1 && a.math && !a.groups.length) mathAction(a)
      return
    case 'lab':
      if (arg === 'new' || list.length === 1) labAction(a,arg,el)
      return
    case 'graph':
      if (list.length === 1) graphAction(a, arg, val, el)
      return
    case 'plot':
      if (arg === 'clearMarkers') return updatePlot(a, { markers: undefined })
      if (arg === 'full') return updatePlot(a, { start: a.plot.xMin, end: a.plot.xMax })
      return updatePlot(a, { [arg]: !(focusedCurve(a) || a).plot[arg] })
    case 'origin':
      return updatePlot(a, { origin: arg })
    case 'axes': {
      const [yLabel, xLabel] = arg.split('-')
      return updatePlot(a, { xLabel, yLabel })
    }
    case 'whiteboard':
      toggleWhiteboard()
      return
    case 'close':
      if (web) web.postMessage(cmd)
      else confirmExit()
      return
    case 'minimize':
      web?.postMessage(cmd)
      return
    case 'boardMenu':
      popup(boardMenu(d, z, b.lesson, scratch), el)
      updateSaveLabels()
      positionBoardMenu()
      return
    case 'pdf':
      $('#pdfFile').click()
      return
    case 'materials':
      return openMaterials({
        dialog, download, toast, save: arg === 'save', list, page: sheet(), assets: d.assets, area: workArea(),
        insert(objects, assets) {
          Object.assign(d.assets, assets)
          adaptInk(objects, sheet().bg)
          b.objects.push(...objects)
          choose(objects)
          layers = false
          tool = 'select'
          commit()
        },
      })
    case 'recovery':
      return recoveryDialog({ db, dialog, modal, switchProject, toast, localProject, protectDraft, previewArea })
    case 'previousDraft':
      previousDialog()
      return
    case 'lesson':
      if (arg) dialog.close()
      lessonDialog(arg)
      return
    case 'manageLocks':
      manageLocks()
      return
    case 'clearPage':
      clearPage(arg)
      return
    case 'forgetDraft':
      dialog.close()
      confirmAction('删除上一份草稿？当前工程、历史草稿和已保存文件会保留。', '删除备份', async () => {
        try {
          await forgetPrevious(db)
          toast('已删除上一份草稿')
        } catch {
          toast('备份删除失败')
        }
      })
      return
    case 'quick': {
      const curve = list.length === 1 && focusedCurve(a)
      popup(quickMenu(arg, curve ? [curve] : list), el)
      return
    }
    case 'dash':
      setProp('dash', arg)
      return
    case 'boardSetup':
      if (returnAfterInsert) returnToDrawing()
      sel = []
      draw()
      closeProps()
      toggleProps()
      return
    case 'boardProps':
      hideMenu()
      toggleProps()
      return
    case 'pages': {
      popup(pageMenu(d, b, movePage, previewArea), el)
      const currentPage = menu.querySelector('.active')
      currentPage.scrollIntoView({ block: 'nearest' })
      currentPage.focus({ preventScroll: true })
      return
    }
    case 'prev':
    case 'next': {
      const page = d.boards[d.boards.indexOf(b) + (cmd === 'prev' ? -1 : 1)]
      if (page) switchBoard(page)
      return
    }
    case 'palette': {
      const tones = el.closest('.wb-colors').querySelector('.wb-tones')
      tones.hidden = !tones.hidden
      el.setAttribute('aria-expanded', !tones.hidden)
      if (menuAnchor) positionBoardMenu()
      else if (!tones.hidden) tones.scrollIntoView({ block: 'nearest' })
      return
    }
    case 'brush':
      if (floatingPen.rail.contains(el) && tool === 'pen' && arg === brushes.current.id)
        return popup(penMenu(brushes,autoColor(sheet().bg),smartInk,inkLevel),el)
      brushes.use(arg)
      sel = []
      sidebar()
      return selectTool('pen')
    case 'railOff':
    case 'railToggle':
      brushes.toggle()
      toolbar()
      return
    case 'ink':
      brushes.setColor(arg)
      toolbar()
      return
    case 'penSize':
      brushes.setWidth(Number(arg))
      toolbar()
      return
    case 'inkLevel':
      if (!Object.hasOwn(inkLevels,arg)) return
      inkLevel = arg
      try { localStorage.setItem('qinghui.inkLevel',arg) } catch {}
      sidebar()
      return
    case 'inkOption':
      smartInk = !smartInk
      try {
        localStorage.setItem('qinghui.smartInk', smartInk ? 'on' : 'off')
      } catch {
        // This session can still use the new preference.
      }
      return
    case 'lineSize':
    case 'typeSize':
      setProp(cmd === 'lineSize' ? 'sw' : 'size', Number(arg))
      return
    case 'eraseMode':
      eraseMode = arg
      toolbar()
      return
    case 'eraseSize':
      eraseSize = Number(arg)
      return
    case 'cancel':
      dialog.close()
      return
    case 'file':
      popup(items(scratch ? [
        ['scratch:keep', 'SquarePlus', '转为新页'], ['export', 'Download', '导出草稿'],
        ['nav:open', 'Map', '视野导航'], ['scratch:discard', 'Trash2', '丢弃草稿并返回'],
      ] : fileItems), el)
      return
    case 'help':
      help()
      return
    case 'renameDoc':
      rename(d)
      return
    case 'new':
      confirmAction('新建工程？当前非空工程会作为上一份草稿，替换之前的备份。', '新建', () => {
        const t = endless()
        return switchProject({ ...d, name: '未命名工程', active: t.id, boards: [t], assets: {} }, 'new')
      })
      return
    case 'open':
      $('#file').click()
      return
    case 'save': {
      if (scratch) return scratchAction('save')
      try {
        const doc = project()
        validate(doc)
        manualRevision = revision
        download(new Blob([JSON.stringify(doc)], { type: 'application/octet-stream' }), d.name + '.qinghui')
        if (!web) {
          rememberFile(db, localProject(), d.name + '.qinghui')
          setDirty(false)
        }
      } catch (e) {
        toast(e.message)
      }
      return
    }
    case 'export':
      exportDialog()
      return
    case 'sample': {
      const ex = initial(),
        sample = ex.boards[0],
        key = uid()
      d.assets[key] = ex.assets.poster
      sample.objects[0].src = key
      const owner = d
      decode(key, d.assets[key]).then(() => {
        if (d !== owner) return
        d.boards.push(sample)
        switchBoard(sample, true)
      })
      return
    }
    case 'undo':
    case 'redo':
      history(cmd)
      return
    case 'props':
    case 'layers':
      layers = cmd === 'layers'
      panel.scrollTop = 0
      sidebar()
      return
    case 'tab':
      switchBoard(d.boards.find((v) => v.id === arg))
      return
    case 'renameTab':
      rename(contextTab)
      return
    case 'cloneTab': {
      const t = {
        ...contextTab,
        id: uid(),
        name: contextTab.name + ' 副本',
        objects: cloneList(contextTab.objects),
      }
      d.boards.splice(d.boards.indexOf(contextTab) + 1, 0, t)
      switchBoard(t, true)
      return
    }
    case 'removeTab': {
      if (d.boards.length === 1) return
      dismissRecovery()
      const i = d.boards.indexOf(contextTab)
      const wasActive = contextTab === b
      d.boards.splice(i, 1)
      if (wasActive) switchBoard(d.boards[Math.min(i, d.boards.length - 1)], true)
      else commit()
      if (whiteboard) showRecovery(contextTab, i, wasActive)
      else toast('画布已删除，可按 Ctrl+Z 撤销')
      contextTab = null
      return
    }
    case 'restorePage': {
      restorePage()
      return
    }
    case 'add': {
      let i = d.boards.length + 1
      while (d.boards.some((v) => v.name === '画布 ' + i)) i++
      const name = '画布 ' + i
      const t = whiteboard ? endless(name) : b.infinite ? blank(name) : blank(name, b.w, b.h)
      d.boards.push(t)
      switchBoard(t, true)
      return
    }
    case 'homeView':
      zoom(0, W / 2, H / 2, true)
      return
    case 'fit':
      zoom(0)
      return
    case 'plus':
      zoom(z * 1.2)
      return
    case 'minus':
      zoom(z / 1.2)
      return
    case 'zoom':
      zoom(Number(arg))
      return
    case 'zoomMenu':
      popup(
        items([
          ['fit', 'Maximize', '适应窗口'],
          ...[0.25, 0.5, 0.75, 1, 1.5, 2, 4].map((n) => ['zoom:' + n, '', n * 100 + '%']),
        ]),
        el,
      )
      return
    case 'focus': {
      if (whiteboard) return toggleProps()
      const hidden = document.body.classList.toggle('focus')
      const button = $('[data-act=focus]')
      button.title = hidden ? '展开属性栏  Tab' : '收起属性栏  Tab'
      button.innerHTML = icon(hidden ? 'PanelRightOpen' : 'PanelRightClose')
      return
    }
    case 'repeatInsert': {
      if (!returnAfterInsert || !lastInsertion || lastInsertion.id!==a?.id) return
      const {kind,slot,tool:former} = lastInsertion
      const pin = !pinned(kind)
      pins.set(kind,pin)
      for (const preset of Object.values(linePresets))
        if (preset?.kind===kind) preset.pin = pin
      previousMode = pin ? {tool:former,slot,preset:slot?{...linePresets[slot]}:null} : {tool:'pen'}
      toolbar()
      draw()
      return
    }
    case 'more':
    case 'shortcut':
    case 'recent':
    case 'flow':
    case 'tool':
      if (cmd==='tool' && arg!=='shapes') {
        const wasPresenting = demo.escape()
        if (wasPresenting && arg===tool && el) return
      }
      if (arg === 'hand' && el && tool === 'hand') return showNavigation()
      if (whiteboard && ['line','arrow'].includes(arg) && (dock.contains(el) || !el)) {
        if (el && drawingPreset() && activeSlot === arg) return openLineTool(arg, el)
        if (!el) {
          rememberMode()
          Object.assign(lineDefaults(arg), { kind: arg, pin: pinned(arg) })
        }
        sel = []
        ratio = false
        sidebar()
        selectTool(lineTypeFor(lineDefaults(arg).kind), arg, !el)
        return
      }
      if (whiteboard && !el && arg === 'pen') brushes.reset()
      if (el && arg === tool && arg === 'pen')
        return popup(whiteboard ? penMenu(brushes,autoColor(sheet().bg),smartInk,inkLevel) : inkToggle(smartInk,inkLevel), el)
      if (whiteboard && arg === tool && el && arg === 'eraser') return popup(eraserMenu(eraseMode, eraseSize), el)
      if (returnAfterInsert && arg === 'select') return selectTool('select')
      if (whiteboard && arg === 'select' && dock.contains(el) && ['select', 'lasso'].includes(tool))
        return popup(selectionMenu(tool), el)
      if (cmd === 'more' || arg === 'shapes') {
        const curves = val === 'curves'
        const gallery = shapeLibrary()
        if (curves) gallery.classList.add('curve-shortcut')
        else if (whiteboard) gallery.insertAdjacentHTML('beforeend', insertMenu())
        popup(gallery, el)
        if (curves) gallery.goToCategory('函数曲线')
        else gallery.restorePosition()
        if (!whiteboard) $('#shapeSearch').focus({ preventScroll: true })
        return
      }
      if (arg === 'image') {
        replaceId = null
        $('#picture').multiple = true
        $('#picture').click()
        return
      }
      if (!['select', 'hand', 'lasso'].includes(arg)) {
        sel = []
        sidebar()
        ratio = false
      }
      selectTool(arg)
      return
    case 'edit':
      closeProps()
      if (a?.type === 'text') editor(a)
      return
    case 'replace':
      replaceId = a.id
      $('#picture').multiple = false
      $('#picture').click()
      return
    case 'switch':
      if (arg === 'grid' && whiteboard) d.boardDots = !showDots(sheet())
      else d[arg] = !d[arg]
      break
    case 'swap':
      if (whiteboard) {
        applyPageSize()
        customized.add(b.id)
      }
      ;[b.w, b.h] = [b.h, b.w]
      view().zoom = view().ox = view().oy = 0
      break
    case 'ratio':
      ratio = !ratio
      sidebar()
      return
    case 'paint':
      setProp(arg, arg === 'force' && a?.force === val ? '' : val)
      return
    case 'none':
      setProp(arg, 'none')
      return
    case 'picker':
      if (window.EyeDropper)
        new EyeDropper()
          .open()
          .then((v) => setProp(arg, v.sRGBHex))
          .catch(() => {})
      else panel.querySelector('[data-color="' + arg + '"]').click()
      return
    case 'toggle':
      if (arg==='components' && list.length===1 && a.analysis) {
        if (a.components && !a.analysis.resolve) return setProp(arg,false)
        replace([analysisChange(a,'resolve')])
        return commit()
      }
      setProp(arg, !list.every((o) => o[arg]))
      return
    case 'justify':
      setProp('align', arg)
      return
    case 'align':
      const aligned = align(list, arg, workArea())
      aligned.forEach((o,i) => keepSpringPins(o,list[i]))
      replace(detachStandalone(aligned))
      break
    case 'all':
      curveFocus = null
      choose(b.objects.filter((o) => !o.hidden && !o.locked))
      tool = 'select'
      refresh()
      return
    case 'imageEdit': {
      if (list.length !== 1 || a.type !== 'image') return
      const src = a.src
      const open = (bitmap) => {
        if (dialog.open || exitPrompt || drag || selected()[0] !== a || a.src !== src) return
        openImagePanel(dialog, a, bitmap, b.bg, (next) => {
          if (selected()[0] !== a) return
          replace([next])
          commit()
        })
      }
      // The editor layer list can select a picture outside the tile cache.
      if (images.has(src)) open(images.get(src))
      else readBitmap(d.assets[src]).then(open).catch(() => toast('图片无法读取'))
      return
    }
    case 'copyImage': {
      if (!list.length) return
      const prior = clipboard
      const curve = list.length === 1 && focusedCurve(a)
      copySource = null
      draw()
      copySelectionImage(curve ? [curve] : list, d.assets).then(({ file, system }) => {
        if (prior !== clipboard) return
        clipboard = [file]
        curveClipboard = null
        if (whiteboard) sidebar()
        toast(system ? '已复制为图片' : '系统剪贴板不可用，可在轻绘中点「粘贴」')
      }).catch(error => toast(error.message))
      return
    }
    case 'copy':
      if (copySource === sel) {
        copySource = null
        if (whiteboard) sidebar()
        draw()
        return
      }
      // Reuse the same clipboard event as Ctrl+C, with an in-app fallback
      // when the browser refuses a programmatic copy.
      try {
        document.execCommand('copy')
      } catch {}
      if (copySource !== sel) copySelection()
      return
    case 'cut':
      copySelection(true)
      return
    case 'duplicate':
    case 'paste': {
      if (cmd === 'paste' && clipboard[0] instanceof File) return importFiles(clipboard)
      const index = list.length === 1 ? curveIndex(a) : -1
      const entry = cmd === 'paste' ? curveClipboard : index < 0 ? null : copyCurve(a, index)
      if (entry) {
        const target = list.length === 1 && isAxesOnly(a.type) ? a :
          b.objects.find((o) => o.id === entry.owner && !o.hidden && !o.locked)
        if (target && !target.groups.length && isAxesOnly(target.type)) {
          try {
            target.plot = appendCurve(target, entry, 20 / z)
          } catch (error) {
            return toast(error.message)
          }
          choose([target])
          curveFocus = { id: target.id, index: target.plot.curves.length - 1 }
          if (cmd === 'paste') {
            curveClipboard = copyCurve(target, curveFocus.index)
            clipboard = [structuredClone(focusedCurve(target))]
          }
          copySource = null
          tool = 'select'
          break
        }
      }
      if (entry && !isCurve(entry.entry.type)) return toast('请选中直角坐标系后粘贴这条曲线')
      const src = cmd === 'paste' ? clipboard : list
      if (!src.length) return
      const copy = cloneList(src, 20)
      if (entry && copy[0].plot.study?.other != null)
        copy[0].plot = { ...copy[0].plot, study: withoutPeer(copy[0].plot.study) }
      if (entry && copy.some((o) => o.w < 0.01 || o.h < 0.01 || o.w > 1e7 || o.h > 1e7))
        return toast('曲线尺寸超出范围，请选中坐标系后粘贴')
      const r = box(copy), area = workArea()
      // Copying from a much larger canvas should still leave the selection reachable.
      if (r.x > area.x + area.w || r.y > area.y + area.h || r.x + r.w < area.x || r.y + r.h < area.y)
        for (const o of copy) {
          o.x += area.x + (area.w - r.w) / 2 - r.x
          o.y += area.y + (area.h - r.h) / 2 - r.y
        }
      adaptInk(copy, b.bg)
      b.objects.push(...copy)
      choose(copy)
      tool = 'select'
      if (cmd === 'paste') clipboard = structuredClone(copy)
      break
    }
    case 'delete': {
      if (!list.length) return
      const graph = list.length === 1 && !a.groups.length && isAxesOnly(a.type)
      if (arg === 'graph' && (!graph || el?.closest('.graph-delete')?.dataset.owner !== a.id)) return
      if (graph && curveIndex(a) >= 0) return graphAction(a, 'remove')
      if (graph && a.plot.curves?.length && !arg) {
        // A hit on an axis or the origin can look just like a curve hit.
        // Make whole-graph deletion explicit and keep the individual traces available.
        const anchor = el?.isConnected ? el : !quickBar.hidden ? quickBar.querySelector('[data-act=delete]') : null
        return popup(graphDeleteMenu(a), anchor, innerWidth / 2 - 160, innerHeight / 2 - 110)
      }
      b.objects = b.objects.filter((o) => !list.includes(o))
      sel = []
      hover = null
      break
    }
    case 'group': {
      if (units(list).length < 2) return
      const id = uid(),
        top = b.objects.indexOf(list.at(-1))
      b.objects = b.objects
        .slice(0, top)
        .filter((o) => !list.includes(o))
        .concat(list, b.objects.slice(top + 1))
      list.forEach((o) => o.groups.unshift(id))
      sel = [id]
      break
    }
    case 'ungroup':
      list.forEach((o) => o.groups.shift())
      choose(list)
      break
    case 'down':
    case 'up':
    case 'front':
    case 'back':
      reorder(cmd)
      break
    case 'lock':
      if (!list.length) return
      for (const o of list) o.locked = true
      sel = []
      curveFocus = hover = null
      toast(whiteboard ? '已锁定，再点选择可管理锁定内容' : '已锁定，可在图层面板解锁')
      break
    case 'hide':
    case 'freeze': {
      const key = cmd === 'hide' ? 'hidden' : 'locked',
        value = !group[0][key]
      group.forEach((o) => (o[key] = value))
      sel = sel.filter((id) => id !== arg)
      break
    }
    default:
      return
  }
  commit()
}
// A fast canvas drag can suppress the browser's next synthesized click.
// Accept a complete primary touch tap on an inactive drawing tool directly.
// Active tools keep their native click behavior for opening a palette.
let dockTap, switchedPointer
for (const strip of [dock, floatingPen.rail]) {
  strip.addEventListener('pointerdown', (e) => {
    switchedPointer = null
    const button = e.target.closest(':is([data-act^="tool:"],[data-act^="brush:"])[aria-pressed="false"]')
    dockTap = e.isPrimary && e.pointerType === 'touch' && button &&
      button.dataset.act !== 'tool:shapes:curves' && !drag && !edit
      ? { button, id: e.pointerId, x: e.clientX, y: e.clientY } : null
  })
  strip.addEventListener('pointercancel', () => { dockTap = null })
  strip.addEventListener('pointerup', (e) => {
    const tap = dockTap
    dockTap = null
    if (!tap || tap.id !== e.pointerId || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 14 ||
      !tap.button.contains(document.elementFromPoint(e.clientX, e.clientY)) || drag) return
    switchedPointer = tap.id
    act(tap.button.dataset.act, tap.button)
  })
}
document.addEventListener('click', (e) => {
  if (e.pointerType === 'touch' && e.pointerId === switchedPointer && (dock.contains(e.target) || floatingPen.rail.contains(e.target))) {
    switchedPointer = null
    return
  }
  const el = e.target.closest('[data-act]')
  // When a double-click starts on the active tool, the first click already
  // opened its menu. The second must not toggle that menu closed again.
  if (e.detail > 1 && el === menuAnchor && el && dock.contains(el) &&
      ['tool:line', 'tool:arrow'].includes(el.dataset.act)) return
  if (el && menu.contains(e.target) && el.dataset.act !== 'palette') hideMenu()
  if (el) {
    act(el.dataset.act, el)
    return
  }
  const layer = e.target.closest('[data-layer]')
  if (layer) {
    const id = layer.dataset.layer,
      o = b.objects.find((a) => unit(a) === id)
    if (o.locked || o.hidden) {
      toast(o.locked ? '请先解锁对象' : '请先显示对象')
      return
    }
    curveFocus = null
    sel = e.ctrlKey || e.shiftKey ? (sel.includes(id) ? sel.filter((k) => k !== id) : [...sel, id]) : [id]
    ratio = o.type === 'image'
    tool = 'select'
    refresh()
  }
})
$('#tabs').onwheel = (e) => {
  $('#tabs').scrollLeft += e.deltaY
}
$('#tabs').ondblclick = (e) => {
  if (e.target.closest('[data-act^="tab:"]')) rename(b)
}
window.addEventListener('keydown', (e) => {
  if (dialog.inert && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !exitPrompt) {
    e.preventDefault()
    deferredSave = true
  }
  if (dialog.inert && e.key === 'F11' && !e.repeat && !exitPrompt) {
    e.preventDefault()
    deferredLayout = true
  }
  if (!b || dialog.open || $('#lockPicker[open]') || exitPrompt || e.isComposing) return
  const k = e.key.toLowerCase(),
    ctrl = e.ctrlKey || e.metaKey
  if (k === 'f11' && !ctrl && !e.altKey) {
    e.preventDefault()
    if (!e.repeat && !drag) toggleWhiteboard()
    return
  }
  if (!menu.hidden && k === 'escape') {
    e.preventDefault()
    if (menu.firstElementChild?.cancelGesture?.() || (whiteboard && closePageSlide(menu))) return
    hideMenu()
    surface.focus({ preventScroll: true })
    return
  }
  if (inputActive() || e.target.matches?.('input,textarea,select')) {
    if (ctrl && !e.altKey && (k === 's' || k === 'e')) {
      e.preventDefault()
      // Blur commits the current property or text before capturing the document.
      document.activeElement.blur()
      act(k === 's' ? 'save' : 'export')
    }
    return
  }
  if (k==='escape' && demo.escape()) return e.preventDefault()
  if (flow.active && !drag && k==='escape') {
    e.preventDefault()
    flow.stop()
    return draw()
  }
  if (instruments.active && !drag && k==='escape') {
    e.preventDefault()
    return instruments.hide()
  }
  if (labDraft && !drag && k==='escape') {
    e.preventDefault()
    return act('lab:cancel')
  }
  if (geometryPick && !drag && !inputActive() && k==='escape') {
    e.preventDefault()
    stopGeometry()
    return refresh()
  }
  if (pointDraft && !drag && !inputActive() && ['escape','enter','backspace','delete'].includes(k)) {
    e.preventDefault()
    return draftAction(k === 'escape' ? 'cancel' : k === 'enter' ? 'finish' : 'undo')
  }
  if (polyDraft && !drag && !inputActive() && (k === 'enter' || k === 'backspace')) {
    e.preventDefault()
    return k === 'enter' ? finishPoly() : act('undo')
  }
  if (k === 'escape') {
    if (drag) return abort()
    if (copySource) {
      copySource = null
      if (whiteboard) sidebar()
      draw()
      return
    }
    if (whiteboard && aside.classList.contains('open')) {
      closeProps()
      surface.focus({ preventScroll: true })
      return
    }
    if (whiteboard && tool === 'pen' && !brushes.current.normal) {
      brushes.reset()
      return selectTool('pen')
    }
    if (scratch && !sel.length && !polyDraft) return act('scratch:discard')
    if (whiteboard && !sel.length && ['select', 'pen', 'eraser'].includes(tool))
      return toggleWhiteboard()
    abort()
    return
  }
  if (drag || mapDrag) return
  if (!ctrl && e.altKey && !pointDraft && !geometryPick && /^arrow/.test(k) &&
      (e.shiftKey && b.infinite || !e.shiftKey && k === 'arrowleft' && !sel.length)) {
    e.preventDefault()
    hideMenu()
    if (!e.repeat) act('nav:' + (e.shiftKey ? k.slice(5) : 'back'))
    return
  }
  if (whiteboard && !ctrl && !e.altKey) {
    const action = { e: 'tool:eraser', pageup: 'prev', pagedown: 'next' }[k]
    if (action) {
      e.preventDefault()
      act(action)
      return
    }
  }
  let command
  if (ctrl) {
    command = {
      z: e.shiftKey ? 'redo' : 'undo',
      y: 'redo',
      s: 'save',
      o: 'open',
      e: 'export',
      g: e.shiftKey ? 'ungroup' : 'group',
      d: 'duplicate',
      a: 'all',
      t: 'add',
      0: 'fit',
      '+': 'plus',
      '=': 'plus',
      '-': 'minus',
      '[': 'down',
      ']': 'up',
      '{': 'back',
      '}': 'front',
    }[k]
    if (e.code === 'BracketLeft') command = e.shiftKey ? 'back' : 'down'
    if (e.code === 'BracketRight') command = e.shiftKey ? 'front' : 'up'
  } else if (k === ' ') {
    space = true
    surface.style.cursor = 'grab'
    e.preventDefault()
    return
  } else if (/^arrow/.test(k)) {
    if (pointDraft || geometryPick) return e.preventDefault()
    if (!menu.hidden) hideMenu()
    const delta = e.altKey ? 0.1 : e.shiftKey ? 10 : 1
    const list = selected()
    if (!list.length) return
    e.preventDefault()
    const index = list.length === 1 ? curveIndex(list[0]) : -1
    if (index >= 0) {
      const dx = k === 'arrowleft' ? -delta : k === 'arrowright' ? delta : 0
      const dy = k === 'arrowup' ? -delta : k === 'arrowdown' ? delta : 0
      try {
        list[0].plot = moveCurve(list[0], index, dx, dy)
      } catch (error) {
        return toast(error.message)
      }
      return commit()
    }
    detachStandalone(list).forEach((o) => {
      if (bothEndsFixed(o) && list.length === 1) return
      const before = { ...o }
      if (k === 'arrowleft') o.x -= delta
      if (k === 'arrowright') o.x += delta
      if (k === 'arrowup') o.y -= delta
      if (k === 'arrowdown') o.y += delta
      keepSpringPins(o,before)
    })
    commit()
    return
  } else if (!e.altKey) {
    command = {
      delete: 'delete',
      backspace: 'delete',
      tab: 'focus',
      '?': 'help',
      f1: 'help',
      r: 'tool:rect',
      o: 'tool:ellipse',
      enter: 'edit',
    }[k]
    const t = tools.find((a) => a?.[3] === e.key.toUpperCase())
    if (t && !command) command = 'tool:' + t[0]
  }
  if (command) {
    e.preventDefault()
    hideMenu()
    if (command === 'delete' && e.repeat) return
    act(command)
  }
})
window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    space = false
    surface.style.cursor = cursor()
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && b && !drag) {
    clearTimeout(saveTimer)
    saveLocal()
  }
})
init().then((saved) => {
  setWhiteboard(true)
  resumeView(saved)
  document.body.style.visibility = ''
  web?.postMessage('fullscreen-on')
})
