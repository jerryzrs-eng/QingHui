import { archive } from './recoveryStore.js'

// Keep the v1 'doc' key readable by earlier releases. A replacement and its
// recovery copy must commit together, including on synchronous clone failures.
export function openDrafts() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('qinghui', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('draft')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('blocked'))
  })
}

export function readDraft(db, key) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('draft').objectStore('draft').get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function update(db, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('draft', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    try {
      action(tx.objectStore('draft'))
    } catch (error) {
      tx.abort()
      reject(error)
    }
  })
}

// Only a completed autosave can start a timer. A five-minute pause, a
// scratch board or half a pen stroke cannot leak unsaved objects into it.
const clocks = new WeakMap()
function schedule(db, revision) {
  const state = clocks.get(db) || {}
  if (state.revision === revision) return
  state.revision = revision
  clocks.set(db, state)
  state.timer ??= setTimeout(async () => {
    state.timer = null
    // Read the last committed copy, without holding a second document in
    // memory between ticks. Discard a late read if a switch won the race.
    try {
      const last = await readDraft(db, 'doc')
      if (last && clocks.get(db) === state) await archive(db, last, 'timer')
    } catch {
      state.revision = null
    }
  }, 5 * 60_000)
}

export async function writeDraft(db, doc, dirty, previous, { source, revision, filename } = {}) {
  await update(db, (store) => {
    if (previous) {
      store.put(previous, 'previous')
      store.put({ name: previous.name, pages: previous.boards.length, time: Date.now() }, 'previousInfo')
    }
    store.put(doc, 'doc')
    store.put(dirty, 'dirty')
  })
  // Older installers still see exactly the same current/previous pair.
  // Optional archives must never abort the transaction above.
  if (source) {
    clearTimeout(clocks.get(db)?.timer)
    clocks.delete(db)
    if (previous) await archive(db, previous, 'switch')
    if (source === 'file') await archive(db, doc, 'file', filename)
  } else if (dirty) {
    schedule(db, revision)
  }
}

export function forgetPrevious(db) {
  return update(db, (store) => {
    store.delete('previous')
    store.delete('previousInfo')
  })
}
