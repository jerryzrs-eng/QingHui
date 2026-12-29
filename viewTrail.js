// Navigation is independent of edit history. Keep only numbers and page IDs,
// so that a deleted page is never retained by an earlier camera position.
export function createViewTrail() {
  const trail = []
  let wheelTime = -Infinity
  function same(a, b) {
    return a && b && a.id === b.id && a.zoom === b.zoom &&
      Math.abs(a.ox - b.ox) < .01 && Math.abs(a.oy - b.oy) < .01
  }
  return {
    record(from, to, wheel = false, time = performance.now()) {
      if (!from || same(from, to)) return
      const merge = wheel && time - wheelTime < 350 && trail.at(-1)?.id === from.id
      wheelTime = wheel ? time : -Infinity
      if (merge || same(trail.at(-1), from)) return
      trail.push(from)
      if (trail.length > 32) trail.shift()
    },
    previous(pages, here, consume = false) {
      while (trail.length) {
        const entry = trail.at(-1)
        if (!same(entry, here) && pages.some(p => p.id === entry.id)) {
          if (consume) {
            wheelTime = -Infinity
            trail.pop()
          }
          return entry
        }
        trail.pop()
      }
      return null
    },
  }
}

// Bookmarks locate world coordinates, independent of screen size and DPI.
export function centeredView(page, x, y, zoom) {
  const limit = page.infinite ? 9_700_000 * zoom : 1e7
  const offset = n => Math.max(-limit, Math.min(limit, n * zoom))
  return { ox: offset(page.w / 2 - x), oy: offset(page.h / 2 - y), zoom }
}

export function nextScreen(camera, direction, width, height, dock) {
  const dx = Number(direction === 'left') - Number(direction === 'right')
  const dy = Number(direction === 'up') - Number(direction === 'down')
  // The band behind the toolbar becomes visible at the top of the next view.
  return { ox: camera.ox + dx * width, oy: camera.oy + dy * Math.max(1, height - dock) }
}

export const maxBookmarks = 128
export const maxBookmarkName = 40
