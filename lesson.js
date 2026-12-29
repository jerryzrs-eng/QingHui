// A page has one immutable lesson. No page IDs, nested lessons or bitmaps
// enter this value. Clone on capture and on restore, never on a pen stroke.
export function pageContent(page, camera) {
  const { w, h, bg, objects, zoom, ox, oy } = page
  const content = { w, h, bg, objects, zoom, ox, oy }
  if (!page.infinite) {
    const { zoom, ox, oy } = camera
    content.boardView = { zoom, ox, oy }
  }
  return content
}

export function classroomName(pages, title) {
  const names = new Set(pages.map((p) => p.name))
  const prefix = title.slice(0, 62) + ' · 课堂副本 '
  let i = 1
  while (names.has(prefix + i)) i++
  return prefix + i
}

export function collectImages(page, add) {
  for (const o of page.objects) if (o.type === 'image') add(o.src)
  if (page.lesson) for (const o of page.lesson.objects) if (o.type === 'image') add(o.src)
}
