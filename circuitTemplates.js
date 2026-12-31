import { make, meta } from './model.js'
import { setEnds } from './connections.js'
import { connectionSites } from './connectionSites.js'

// A template is a single insertion, but each switch and lead remains editable.
// Lay the wires behind the terminals, with each lead directed from + toward −.
export function circuitTemplate(kind, cx, cy, width, stroke) {
  const scale = width / 640
  const parts = [], wires = []
  const style = { stroke, sw: 3 * scale, fill: 'none' }

  function part(type, x, y, height, angle = 0) {
    const h = height * scale
    const w = type === 'ellipse' ? h : h * meta(type).aspect
    const o = make(type, cx + (x - 320) * scale - w / 2, cy + (y - 176) * scale - h / 2, w, h,
      type === 'ellipse' ? { junction: true, fill: stroke, stroke, sw: 0 } : { ...style, angle })
    parts.push(o)
    return o
  }

  function connect(a, from, b, to, bend = .5) {
    const lead = make('wire', 0, 0, .01, .01, {
      ...style, wire: { axis: 'x', bend },
      startLink: { id: a.id, site: from }, endLink: { id: b.id, site: to },
    })
    setEnds(lead, connectionSites(a).find(p => p.site === from), connectionSites(b).find(p => p.site === to))
    wires.push(lead)
  }

  if (kind === 'series') {
    // Keep the polarity symbols upright. The two lamps are symmetric when turned.
    const source = part('phyCell', 320, 32, 64)
    const left = part('phyBulb', 32, 176, 64, 90)
    const main = part('phyOpenSwitch', 320, 320, 48)
    const right = part('phyBulb', 608, 176, 64, 90)
    connect(source, 'w', left, 'w', 1)
    connect(left, 'e', main, 'w', 0)
    connect(main, 'e', right, 'e', 1)
    connect(right, 'w', source, 'e', 0)
  } else if (kind === 'parallel') {
    const source = part('phyCell', 192, 32, 64)
    const main = part('phyOpenSwitch', 448, 32, 48)
    const left = part('ellipse', 5, 176, 10)
    const right = part('ellipse', 635, 176, 10)
    connect(source, 'w', left, 'center', 1)
    for (const y of [176, 320]) {
      const branch = part('phyClosedSwitch', 192, y, 48)
      const bulb = part('phyBulb', 448, y, 64)
      connect(left, 'center', branch, 'w', y === 320 ? 0 : .5)
      connect(branch, 'e', bulb, 'w')
      connect(bulb, 'e', right, 'center', y === 320 ? 1 : .5)
    }
    connect(right, 'center', main, 'e', 0)
    connect(main, 'w', source, 'e')
  }
  return [...wires, ...parts]
}
