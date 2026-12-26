// Objects in the live editor are mutable. Store immutable JSON rows so a new
// stroke can extend the current checkpoint without copying earlier geometry.
// Checkpoints are transferred (never shared) between current, undo and redo.
function header(doc) {
  return JSON.stringify({
    ...doc, assets: undefined,
    boards: doc.boards.map(({ objects, ...page }) => page),
  })
}

export function checkpoint(doc) {
  const head = header(doc)
  const rows = new Map(), assets = new Set()
  let length = head.length
  for (const page of doc.boards) {
    rows.set(page.id, page.objects.map((o) => {
      if (o.src) assets.add(o.src)
      const row = JSON.stringify(o)
      length += row.length
      return row
    }))
  }
  return { head, rows, length, assets }
}

export function recordView(state, doc) {
  const head = header(doc)
  state.length += head.length - state.head.length
  state.head = head
}

export function sameCheckpoint(a, b) {
  if (a.length !== b.length || a.head !== b.head) return false
  for (const [id, rows] of a.rows) {
    const other = b.rows.get(id)
    if (other.length !== rows.length || rows.some((v, i) => v !== other[i])) return false
  }
  return true
}

export function restoreCheckpoint(state, assets) {
  const doc = JSON.parse(state.head)
  doc.assets = assets
  for (const page of doc.boards) page.objects = state.rows.get(page.id).map((s) => JSON.parse(s))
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

// Keep one complete recovery path even for a single oversized operation.
export function trimHistory(list) {
  let chars = 0
  for (let i = list.length - 1; i >= 0; i--) {
    chars += list[i].length
    if (list.length - i > 80 || (chars > 12_000_000 && i < list.length - 1)) {
      list.splice(0, i + 1)
      return true
    }
  }
}
