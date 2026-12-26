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

export function writeDraft(db, doc, dirty, previous) {
  return update(db, (store) => {
    if (previous) {
      store.put(previous, 'previous')
      store.put({ name: previous.name, pages: previous.boards.length, time: Date.now() }, 'previousInfo')
    }
    store.put(doc, 'doc')
    store.put(dirty, 'dirty')
  })
}

export function forgetPrevious(db) {
  return update(db, (store) => {
    store.delete('previous')
    store.delete('previousInfo')
  })
}
