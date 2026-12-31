// A qualitative DC preview. Only explicit leads conduct, never overlapping ink.
// Reduce series and parallel runs instead of enumerating paths through the diagram.
const sources = new Set(['phyCell', 'phyBattery'])
const loads = new Set(['phyBulb', 'phyResistor'])
const ideal = new Set(['phyClosedSwitch', 'phyAmmeter'])
const open = new Set(['phyOpenSwitch', 'phyVoltmeter'])
const stop = label => ({ directions: new Map(), label })
const unsupported = '仅支持单电源串并联'
const sign = (edge, from) => edge.start === from ? 1 : -1

export function circuitFlow(objects, sourceId) {
  const parts = new Map()
  for (const o of objects) {
    if (!o.hidden && o.opacity !== 0 && !o.cuts?.length && (o.wire || o.junction || o.type.startsWith('phy')))
      parts.set(o.id, o)
  }
  const source = parts.get(sourceId)
  if (!sources.has(source?.type)) return stop('电源不可用')

  const terminals = new Map()
  function terminal(part, site) {
    const key = part.id + ':' + site
    if (!terminals.has(key)) terminals.set(key, { part, site, edges: new Map() })
    return terminals.get(key)
  }

  // Each reduced edge remembers its children and traversal signs. A single
  // ideal bypass shunts its load. Two ideal branches have unknown current split.
  function connect(a, b, edge) {
    if (a === b) return
    const old = a.edges.get(b)
    if (old) {
      if (old.load === edge.load) {
        edge = { start: a, load: old.load, ambiguous: !old.load, children: [[old, sign(old, a)], [edge, 1]] }
      } else if (edge.load) return
    }
    a.edges.set(b, edge)
    b.edges.set(a, edge)
  }

  const plus = terminal(source, 'w'), minus = terminal(source, 'e')
  for (const o of parts.values()) {
    if (o.wire) {
      const a = parts.get(o.startLink?.id), b = parts.get(o.endLink?.id)
      if (!a || !b) continue
      const start = terminal(a, o.startLink.site)
      connect(start, terminal(b, o.endLink.site), { start, id: o.id, load: false })
    } else if (o.type==='phyRheostat') {
      // The tap divides the track. At either stop the corresponding
      // segment becomes an ideal link, not an additional load.
      const start=terminal(o,'n'), slider=Math.round(o.slider??60)
      connect(start,terminal(o,'w'),{start,load:slider>15})
      connect(start,terminal(o,'e'),{start,load:slider<85})
    } else if (ideal.has(o.type) || loads.has(o.type)) {
      const start = terminal(o, 'w')
      connect(start, terminal(o, 'e'), { start, load: loads.has(o.type) })
    }
  }

  // Ignore independent circuits on the same page. Check both sides of an open lead.
  function visit(nodes, onlyIdeal = false) {
    for (const node of nodes)
      for (const [next, edge] of node.edges) if (!onlyIdeal || !edge.load) nodes.add(next)
    return nodes
  }
  const active = visit(new Set([plus]))
  const connected = active.has(minus)
  if (!connected) for (const node of visit(new Set([minus]))) active.add(node)
  for (const { part, site } of active) {
    if (part.type==='phyRheostat' && ['w','e','n'].includes(site)) continue
    if (part.junction ? site !== 'center' : site !== 'w' && site !== 'e') return stop(unsupported)
    const t = part.type
    if (part !== source && !part.junction && !ideal.has(t) && !loads.has(t) && !open.has(t)) return stop(unsupported)
  }
  if (!connected) return stop('断路')
  if (visit(new Set([plus]), true).has(minus)) return stop('电源短路')

  // Drop dead ends and combine series pairs, rechecking adjacent junctions
  // when two parallel branches collapse. Irreducible bridges remain untouched.
  const todo = [...active]
  while (todo.length) {
    const node = todo.pop()
    if (node === plus || node === minus || node.edges.size > 2 || !active.delete(node)) continue
    for (const neighbor of node.edges.keys()) {
      neighbor.edges.delete(node)
      todo.push(neighbor)
    }
    if (node.edges.size === 2) {
      const [[a, first], [b, last]] = node.edges
      connect(a, b, { start: a, load: first.load || last.load,
        children: [[first, sign(first, a)], [last, sign(last, node)]] })
    }
    node.edges.clear()
  }
  if (active.size !== 2) return stop(unsupported)

  const flow = plus.edges.get(minus)
  const stack = [[flow, sign(flow, plus)]], directions = new Map()
  while (stack.length) {
    const [edge, direction] = stack.pop()
    if (edge.ambiguous) return stop('并联导线分流不确定')
    if (edge.id) directions.set(edge.id, direction)
    if (edge.children) for (const [child, s] of edge.children) stack.push([child, s * direction])
  }
  return { directions, label: '通路' }
}
