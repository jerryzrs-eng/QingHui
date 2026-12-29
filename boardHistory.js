import { collectImages } from './lesson.js'

// Objects in the live editor are mutable. Store immutable JSON rows so a new
// stroke can extend the current checkpoint without copying earlier geometry.
// Checkpoints are transferred (never shared) between current, undo and redo.
function header(doc) {
  return JSON.stringify({
    ...doc, assets: undefined,
    boards: doc.boards.map(({ objects, lesson, ...page }) => page),
  })
}

export function checkpoint(doc) {
  const head = header(doc)
  const rows = new Map(), assets = new Set(), lessons = new Map()
  let length = head.length
  for (const page of doc.boards) {
    if (page.lesson) lessons.set(page.id, page.lesson)
    collectImages(page, (src) => assets.add(src))
    rows.set(page.id, page.objects.map((o) => {
      const row = JSON.stringify(o)
      length += row.length
      return row
    }))
  }
  return { head, rows, length, assets, lessons }
}

export function recordView(state, doc) {
  const head = header(doc)
  state.length += head.length - state.head.length
  state.head = head
}

export function sameCheckpoint(a, b) {
  if (a.length !== b.length || a.head !== b.head || a.lessons.size !== b.lessons.size) return false
  for (const [id, lesson] of a.lessons) if (lesson !== b.lessons.get(id)) return false
  for (const [id, rows] of a.rows) {
    const other = b.rows.get(id)
    if (other.length !== rows.length || rows.some((v, i) => v !== other[i])) return false
  }
  return true
}

export function restoreCheckpoint(state, assets) {
  const doc = JSON.parse(state.head)
  doc.assets = assets
  for (const page of doc.boards) {
    page.objects = state.rows.get(page.id).map((s) => JSON.parse(s))
    if (state.lessons.has(page.id)) page.lesson = state.lessons.get(page.id)
  }
  return doc
}

export function appendStroke(state, page, o) {
  const ink = JSON.stringify(o)
  state.rows.get(page.id).push(ink)
  state.length += ink.length
  return { ink, board: page.id, length: ink.length }
}

// Only plain appends take this path. A page resize, erasure, grouping or
// reordering is itself a checkpoint, so the matching stroke is always last.
export function replayStroke(state, doc, step, undo) {
  const page = doc.boards.find((p) => p.id === step.board)
  const rows = state.rows.get(step.board)
  if (undo) {
    rows.pop()
    page.objects.pop()
    state.length -= step.length
  } else {
    rows.push(step.ink)
    page.objects.push(JSON.parse(step.ink))
    state.length += step.length
  }
  doc.active = step.board
}

// Count each immutable lesson once, even if shared by many checkpoints.
const lessonLengths = new WeakMap()
export function trimHistory(list) {
  let chars = 0
  const seen = new Set()
  for (let i = list.length - 1; i >= 0; i--) {
    chars += list[i].length
    if (list[i].lessons) for (const lesson of list[i].lessons.values()) {
      if (seen.has(lesson)) continue
      seen.add(lesson)
      if (!lessonLengths.has(lesson)) lessonLengths.set(lesson, JSON.stringify(lesson).length)
      chars += lessonLengths.get(lesson)
    }
    if (list.length - i > 80 || (chars > 12_000_000 && i < list.length - 1)) {
      list.splice(0, i + 1)
      return true
    }
  }
}
