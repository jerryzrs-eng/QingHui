// Archive blobs live next to the v1 draft, not in a new IndexedDB schema.
// Browsing loads only the compact index. A restore reads exactly one payload.
export const indexKey = 'recovery:index'
export const copyKey = (id) => 'recovery:copy:' + id
const maxCopy = 48 * 1024 * 1024
const budget = 128 * 1024 * 1024
export let archiveWarning = ''

export function records(value = []) {
  if (!Array.isArray(value) || value.length > 28 || !value.every((row) =>
    row && ['file', 'switch', 'manual', 'timer'].includes(row.kind) &&
    typeof row.id === 'string' && typeof row.name === 'string' &&
    Number.isFinite(row.time) && Number.isInteger(row.pages) && row.pages > 0 &&
    Number.isSafeInteger(row.size) && row.size > 0 && row.size <= maxCopy &&
    (row.kind !== 'file' || typeof row.filename === 'string'))) {
    throw Error('无法读取本机历史记录')
  }
  return value
}

// Read, change and evict in the same transaction. Even a synchronous quota
// exception after deleting a payload must roll back its metadata and bytes.
function change(db, edit) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('draft', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    const store = tx.objectStore('draft')
    const request = store.get(indexKey)
    request.onsuccess = () => {
      try {
        const old = records(request.result)
        const next = edit(store, old)
        const keep = new Set(next.map(({ id }) => id))
        for (const row of old) if (!keep.has(row.id)) store.delete(copyKey(row.id))
        store.put(next, indexKey)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    }
  })
}

export function forgetRecord(db, id) {
  return change(db, (_, rows) => rows.filter((row) => row.id !== id))
}

function retain(rows, newest) {
  let files = 0, drafts = 0, bytes = 0
  return [newest, ...rows].filter((row) => {
    if (row.kind === 'file') {
      // Keep same-named projects that came from different classes or folders.
      if (row !== newest && newest.kind === 'file' && row.first === newest.first &&
          row.filename.toLowerCase() === newest.filename.toLowerCase()) return false
      if (++files > 8) return false
    } else if (++drafts > 20) return false
    bytes += row.size
    return bytes <= budget
  })
}

export async function archive(db, doc, kind, filename) {
  try {
    // Skip large embedded photos before allocating a second giant string.
    const images = Object.values(doc.assets).reduce((sum, value) => sum + value.length, 0)
    const blob = images <= maxCopy && new Blob([JSON.stringify(doc)], { type: 'application/json' })
    if (!blob || blob.size > maxCopy) {
      archiveWarning = '工程超过 48 MiB，未加入历史记录。请另存工程文件。'
      return false
    }
    const row = {
      id: crypto.randomUUID(), kind, name: doc.name, pages: doc.boards.length,
      objects: doc.boards.reduce((sum, board) => sum + board.objects.length, 0),
      time: Date.now(), size: blob.size,
    }
    if (kind === 'file') {
      row.filename = filename?.split(/[\\/]/).pop() || doc.name + '.qinghui'
      row.first = doc.boards[0].id
    }
    await change(db, (store, rows) => {
      store.put(blob, copyKey(row.id))
      return retain(rows, row)
    })
    archiveWarning = ''
    return true
  } catch {
    archiveWarning = '未能写入本机历史记录，请另存重要内容。'
    return false
  }
}
