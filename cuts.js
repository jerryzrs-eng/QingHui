import { traceClipMargin } from './lineGeometry.js'
import { forceClipMargin } from './force.js'
import { vectorClipMargin } from './vectorDiagram.js'

// A brush segment is a capsule, including the round ends of a single tap.
export function capsule(ax, ay, bx, by, radius) {
  const path = new Path2D()
  const a = Math.atan2(by - ay, bx - ax) - Math.PI / 2
  path.arc(bx, by, radius, a, a + Math.PI)
  path.arc(ax, ay, radius, a + Math.PI, a + 2 * Math.PI)
  path.closePath()
  return path
}

// A shared graph can have a much wider curve than its axes. Include its
// round caps at the ends of the frame in eraser clips and export bounds.
export function inkPadding(o, pad = o.sw + (o.arrowSize ?? 16)) {
  if (o.wire) return Math.max(pad, o.wire.direction ? Math.max(6,2*o.sw) : 0, o.wire.highlight ? o.sw/2+5 : 0)
  if (!o.plot) return pad
  function include({ plot, sw }) {
    const points = plot.markers?.length || plot.features || plot.nodes || plot.pieces || plot.leftEnd || plot.rightEnd || plot.readout
    pad = Math.max(pad, sw / 2 + (points ? 6 : 0))
    if (plot.reference) pad = Math.max(pad, plot.reference.entry.sw / 2 + 1)
    if (plot.readout && (o.w < 96 || o.h < 38)) pad = Math.max(pad, 48)
  }
  include(o)
  o.plot.curves?.forEach(include)
  return pad
}

// Clip the current object, never the board beneath it. Intersecting separate
// inverse clips keeps crossing eraser strokes from filling each other back in.
const cutCache = new WeakMap()
function cutClips(o, cut) {
  const { w, h, r, points, range } = cut
  const width = o.flipX ? -o.w : o.w, height = !!o.flipX !== !!o.flipY ? -o.h : o.h
  let sx = width / w, sy = height / h
  let tx = width < 0 ? o.w : 0, ty = height < 0 ? o.h : 0
  // A graph trace follows its mathematical window when the axes move.
  // Reproject the eraser's original pixels into the same window as the path.
  if (range && o.plot) {
    const { xMin, xMax, yMin, yMax } = o.plot
    sx *= (range.xMax - range.xMin) / (xMax - xMin)
    sy *= (range.yMax - range.yMin) / (yMax - yMin)
    // In a flipped mask the stored zero is the opposite endpoint.
    const x0 = width < 0 ? range.xMax : range.xMin
    const y0 = height < 0 ? range.yMin : range.yMax
    tx = o.w * (x0 - xMin) / (xMax - xMin)
    ty = o.h * (yMax - y0) / (yMax - yMin)
  }
  const pad = 2 + inkPadding(o) + Math.max(Math.abs(o.wire?.shift || 0), o.trace ? traceClipMargin(o) : 0,
    o.force != null ? forceClipMargin(o) : 0, o.vector || o.analysis ? vectorClipMargin(o) : 0)
  const cached = cutCache.get(cut)
  if (cached && cached.width === width && cached.height === height && cached.pad === pad &&
      cached.sx === sx && cached.sy === sy && cached.tx === tx && cached.ty === ty) return cached.clips
  const clips = []
  const matrix = new DOMMatrix([sx, 0, 0, sy, tx, ty])
  // Disjoint capsules may share a clip. Keep the search bounded even for
  // repeated scribbles over the same area.
  const lanes = []
  for (let i = points.length === 1 ? 0 : 1; i < points.length; i++) {
    const [ax, ay] = points[Math.max(0, i - 1)], [bx, by] = points[i]
    const left = Math.min(ax, bx) - r, right = Math.max(ax, bx) + r
    const top = Math.min(ay, by) - r, bottom = Math.max(ay, by) + r
    let lane = lanes.find((v) => right < v.left || left > v.right || top > v.bottom || bottom < v.top)
    if (!lane) {
      const clip = new Path2D()
      clip.rect(-pad, -pad, o.w + 2 * pad, o.h + 2 * pad)
      lane = { left, right, top, bottom, clip }
      clips.push(clip)
      if (lanes.length >= 32) lanes.shift()
      lanes.push(lane)
    }
    lane.clip.addPath(capsule(ax, ay, bx, by, r), matrix)
    lane.left = Math.min(lane.left, left)
    lane.right = Math.max(lane.right, right)
    lane.top = Math.min(lane.top, top)
    lane.bottom = Math.max(lane.bottom, bottom)
  }
  cutCache.set(cut, { width, height, sx, sy, tx, ty, pad, clips })
  return clips
}

// Both drawing and picking use the same inverse masks in object-local units.
export function applyCuts(ctx, o) {
  if (o.cuts)
    for (const cut of o.cuts)
      for (const clip of cutClips(o, cut)) ctx.clip(clip, 'evenodd')
}

export function erasedAt(ctx, o, x, y) {
  if (o.cuts)
    for (const cut of o.cuts)
      for (const clip of cutClips(o, cut))
        if (!ctx.isPointInPath(clip, x, y, 'evenodd')) return true
  return false
}
