import { vectorLegacy, vectorModel } from './physicsVector.js'
import { pendulumLegacy, pendulumModel } from './physicsPendulum.js'
import { fieldModel } from './physicsField.js'

import { rampModel } from './physicsRamp.js'
import { circularModel } from './physicsCircular.js'
import { projectileModel } from './physicsProjectile.js'
import { reflectionModel } from './physicsReflection.js'
import { refractionModel } from './physicsRefraction.js'
import { lensModel } from './physicsLens.js'
import { leverModel } from './physicsLever.js'
import { springModel } from './physicsSpring.js'
import { pulleyModel } from './physicsPulley.js'
import { pulleyGroupModel } from './physicsPulleyGroup.js'
import { deflectionModel } from './physicsDeflection.js'
import { magneticModel } from './physicsMagnetic.js'
import { waveModel } from './physicsTravelingWave.js'
import { drawWave } from './physicsWaveDraw.js'

const models = new Map([
  ['phyReflection', reflectionModel], ['phyRefraction', refractionModel],
  ['phyLens', lensModel],
  ['phyCircular', circularModel], ['phyProjectile', projectileModel],
  ['phyRamp', rampModel], ['phyRampBlock', rampModel], ['phyLever', leverModel],
  ['phySpring', springModel], ['phyPulley', pulleyModel], ['phyMovingPulley', pulleyModel],
  ['phyPulleyGroup', pulleyGroupModel],
  ['phyDeflection', deflectionModel], ['phyMagnetic', magneticModel],
  ['phyTravelingWave', {...waveModel,draw:drawWave}],
  ['phyComponents', vectorModel], ['phyResultant', vectorModel], ['phyPendulum', pendulumModel],
  ['phyUniformField', fieldModel], ['phyMagneticIn', fieldModel], ['phyMagneticOut', fieldModel],
])
export const isPhysics = (o) => o?.type?.startsWith('phy') === true
// Earlier reflection and refraction diagrams have fixed paths and contour-based ports.
// Keep both intact, including when a legacy diagram is copied or reopened.
const fixedOptics = o => (o?.type === 'phyReflection' || o?.type === 'phyRefraction') && !o.physics
// Keep the original contour and frame-centre anchors of pre-1.19 pendulums
// until release mode is used. New diagrams bind directly to pivot and bob.
const legacyPendulum = {...pendulumModel,sites:undefined}
export function teachingModel(o) {
  if (fixedOptics(o)) return
  if (o?.type === 'phyPendulum' && o.physics?.releaseMode === undefined) return legacyPendulum
  return models.get(o?.type)
}
export const customInk = (o) => !!teachingModel(o)?.draw

function setParams(o, raw) {
  o.physics = models.get(o.type).normalize(o, raw)
  if (o.type === 'phySpring') o.coils = o.physics.coils
  if (o.type === 'phyLever') o.pivot = o.physics.pivot
  if (o.type === 'phyUniformField') o.density = o.physics.density
  if (o.type === 'phyMagneticIn' || o.type === 'phyMagneticOut') o.rows = o.physics.rows
  return o
}

// Model parameters describe the drawing inside a reference frame. Only a
// dedicated field control changes its aspect. The outer blue box never does.
export function fitPhysics(o, aspect) {
  if (Math.abs(o.w - o.h * aspect) < 1e-8 * Math.max(o.w, o.h)) return
  const h = Math.max(0.01, 0.01 / aspect, Math.min(o.w / aspect, o.h))
  o.x += (o.w - h * aspect) / 2
  o.y += (o.h - h) / 2
  o.w = h * aspect
  o.h = h
}

export function initPhysics(o, spec, old) {
  const model = models.get(o.type)
  if (model !== fieldModel) fitPhysics(o, spec.aspect)
  if (!model || fixedOptics(old)) return o
  if (!old && model === pendulumModel) return setParams(o,{releaseMode:false})
  const legacy = model === vectorModel ? vectorLegacy : model === pendulumModel ? pendulumLegacy : null
  const raw = old && !old.physics && legacy ? legacy(old, o) : old?.physics
  return setParams(o, !old && model === leverModel ? {showF1:true,showF2:true} : raw)
}

export function modelFields(o, spec) {
  const model = teachingModel(o)
  if (model) return model.fields(o)
  return spec.params.map((p) => ({ ...p, type: 'range', group: '参数', value: o[p.key] ?? p.default }))
}

// Preserve the world location of the top-left corner even on a rotated field.
export function applyModel(o, update) {
  const { w = o.w, h = o.h, physics } = update
  const dx = (w - o.w) / 2, dy = (h - o.h) / 2
  const a = o.angle * Math.PI / 180
  const next = { ...o, w, h,
    x: o.x + dx * (Math.cos(a) - 1) - dy * Math.sin(a),
    y: o.y + dy * (Math.cos(a) - 1) + dx * Math.sin(a) }
  return setParams(next, physics)
}
export function setModelField(o, key, value) {
  const model = teachingModel(o)
  if (!model) return { ...o, [key]: Math.round(value) }
  if (model === springModel && (key === 'startLink' || key === 'endLink')) {
    const next = { ...o }
    if (!value) delete next[key]
    return next
  }
  const result = model.edit(o, key, value)
  return applyModel(o, model === fieldModel ? result : { physics: result })
}

// Compile drawing, hit areas and export bounds together. All geometry lives
// in canvas units, including the arrowheads and math labels.
const cache = new WeakMap()
let measure
function scene(o) {
  const { physics, w, h, angle, sw, stroke, dash, fill, startLink, endLink } = o
  const old = cache.get(o)
  if (old && old.physics === physics && old.w === w && old.h === h && old.angle === angle &&
      old.sw === sw && old.stroke === stroke && old.dash === dash && old.fill === fill && old.startLink === startLink && old.endLink === endLink) return old
  const parts = [], outline = new Path2D()
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const rad = angle * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad)
  function expand(x, y, pad = 0, v = pad, upright = false) {
    const rx = upright ? Math.abs(c)*pad + Math.abs(s)*v : pad
    const ry = upright ? Math.abs(s)*pad + Math.abs(c)*v : v
    x0 = Math.min(x0, x - rx)
    y0 = Math.min(y0, y - ry)
    x1 = Math.max(x1, x + rx)
    y1 = Math.max(y1, y + ry)
    const u = (x - w / 2) * c - (y - h / 2) * s + w / 2
    const t = (y - h / 2) * c + (x - w / 2) * s + h / 2
    left = Math.min(left, u - pad)
    top = Math.min(top, t - v)
    right = Math.max(right, u + pad)
    bottom = Math.max(bottom, t + v)
  }
  function pathItem(path, style, fill) {
    outline.addPath(path)
    parts.push({ path, style, fill })
  }
  function line(x, y, u, v, style = {}) {
    const p = new Path2D()
    p.moveTo(x, y)
    p.lineTo(u, v)
    pathItem(p, style)
    const pad = (style.width ?? sw) / 2
    expand(x, y, pad)
    expand(u, v, pad)
  }
  // A continuous trace keeps the dash pattern and avoids a path per sample.
  function polyline(points, style = {}) {
    const p = new Path2D(), pad = (style.width ?? sw)/2
    for (let i=0;i<points.length;i++) {
      const {x,y} = points[i]
      if (i===0) p.moveTo(x,y)
      else p.lineTo(x,y)
      expand(x,y,pad)
    }
    pathItem(p,style)
  }
  // One continuous path keeps the dash phase through the entire parabola.
  // Its control triangle encloses the curve even after rotation.
  function quadratic(x, y, cx, cy, u, v, style = {}) {
    const p = new Path2D()
    p.moveTo(x, y)
    p.quadraticCurveTo(cx, cy, u, v)
    pathItem(p, style)
    const pad = (style.width ?? sw) / 2
    expand(x, y, pad)
    expand(cx, cy, pad)
    expand(u, v, pad)
  }
  function polygon(points, style = {}) {
    const path = new Path2D()
    points.forEach(({ x,y }, i) => {
      if (i === 0) path.moveTo(x,y)
      else path.lineTo(x,y)
      expand(x,y,(style.width ?? sw)/2)
    })
    path.closePath()
    pathItem(path,style)
  }
  function arrow(x, y, u, v, style = {}) {
    const distance = Math.hypot(u - x, v - y)
    if (distance < 1e-6) return
    const size = Math.min(distance * 0.48, style.head ?? 14)
    const dx = (u - x) * size / distance, dy = (v - y) * size / distance
    line(x, y, u - dx * 0.9, v - dy * 0.9, style)
    const path = new Path2D()
    path.moveTo(u, v)
    expand(u, v)
    for (const k of [-0.43, 0.43]) {
      const px = u - dx + k * dy, py = v - dy - k * dx
      path.lineTo(px, py)
      expand(px, py)
    }
    path.closePath()
    pathItem(path, style, style.color || stroke)
  }
  function arc(x, y, r, start, end, style = {}) {
    if (!(r > 0)) return
    const p = new Path2D()
    p.arc(x, y, r, start, end, !!style.ccw)
    pathItem(p, style)
    const pad = (style.width ?? sw) / 2
    const turn = 2 * Math.PI
    const span = (end - start) * (style.ccw ? -1 : 1)
    function at(a) { expand(x + r * Math.cos(a), y + r * Math.sin(a), pad) }
    at(start)
    at(end)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 - rad
      const delta = (a - start) * (style.ccw ? -1 : 1)
      if (span >= turn || (delta % turn + turn) % turn <= (span % turn + turn) % turn) at(a)
    }
  }
  function text(x, y, value, style = {}) {
    const size = style.size || 18
    if (/^F_[NfT]$/.test(value)) {
      text(x-size*.21,y,'F',style)
      text(x+size*.35,y+size*.28,value[2],{ ...style,size:size*.68 })
      return
    }
    const font = '600 ' + size + 'px Cambria, "Microsoft YaHei", sans-serif'
    measure ??= document.createElement('canvas').getContext('2d')
    measure.font = font
    const half = measure.measureText(value).width / 2 + 2
    parts.push({ x, y, value, style, font, size, half })
    expand(x, y, half, size * 0.75, true)
  }
  // Keep a horizontal block of readings below all rotated ink and labels.
  function readings(...lines) {
    // A teacher can hide every primitive and leave only the readout enabled.
    if (!parts.length) { expand(0,0); expand(w,h) }
    const dx = (left + right - w) / 2, dy = bottom + 24 - h / 2
    lines.forEach((value, i) => {
      const y = dy + i * 25
      text(w / 2 + c * dx + s * y, h / 2 - s * dx + c * y, value)
    })
  }
  teachingModel(o).draw(o, { line, arrow, arc, text, polygon, quadratic, polyline, readings,
    circle: (x, y, r, style) => arc(x, y, r, 0, Math.PI * 2, style) })
  if (!parts.length) { expand(0, 0); expand(w, h) }
  const item = { parts, outline, left, top, right, bottom, x0, y0, x1, y1, physics, w, h, angle, sw, stroke, dash, fill, startLink, endLink, rad }
  cache.set(o, item)
  return item
}

export const modelPath = (o) => new Path2D(scene(o).outline)
export function modelFrame(o) {
  if (!customInk(o)) return o
  const { x0, y0, x1, y1, rad } = scene(o)
  const u = (x0 + x1 - o.w) / 2, v = (y0 + y1 - o.h) / 2
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0)
  return { ...o, w, h, x: o.x + (o.w - w) / 2 + u * Math.cos(rad) - v * Math.sin(rad),
    y: o.y + (o.h - h) / 2 + u * Math.sin(rad) + v * Math.cos(rad) }
}
export function modelBounds(o) {
  const { left, top, right, bottom } = scene(o)
  return { x: o.x + left, y: o.y + top, w: right - left, h: bottom - top }
}

export function drawModel(ctx, o) {
  const { parts, rad } = scene(o)
  if ((!o.sw || o.stroke === 'none') && o.fill === 'none') return
  ctx.save()
  const opacity = ctx.globalAlpha
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const item of parts) {
    const { path, style, fill } = item
    const color = style.color || o.stroke
    if ((!o.sw || o.stroke === 'none') && !style.fill) continue
    ctx.globalAlpha = opacity * (style.alpha ?? 1)
    if (!path) {
      ctx.save()
      ctx.translate(item.x, item.y)
      ctx.rotate(-rad)
      ctx.fillStyle = color
      ctx.font = item.font
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(item.value, 0, 0)
      ctx.restore()
      continue
    }
    if (fill || (style.fill && style.fill !== 'none')) {
      ctx.fillStyle = fill || style.fill
      ctx.fill(path)
    }
    if (fill || !o.sw || o.stroke === 'none') continue
    const width = style.width ?? o.sw, dash = style.dash || o.dash
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.setLineDash(dash === 'dashdot' ? [4 * width, 2 * width, 0, 2 * width] : dash === 'dash' ? [4 * width, 2.8 * width] : dash === 'dot' ? [0, 2.8 * width] : [])
    ctx.stroke(path)
  }
  ctx.restore()
}
export function hitModel(ctx, o, x, y) {
  const { parts, outline, rad } = scene(o)
  if (ctx.isPointInStroke(outline, x, y)) return true
  return parts.some((item) => {
    if (item.path) return (item.fill || (item.style.fill && item.style.fill !== 'none')) &&
      ctx.isPointInPath(item.path, x, y)
    const dx = x - item.x, dy = y - item.y
    return Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad)) <= item.half &&
      Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad)) <= item.size * 0.75
  })
}
