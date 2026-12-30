// Keep the offscreen RGBA buffer under 128 MB, leaving room for the encoder.
export const maxPixels = 32_000_000
export const maxSide = 32_767

function dimensions(board, scale) {
  return [board.w, board.h].map((n) => Math.max(board.infinite ? 1 : 0, Math.round(n * scale)))
}

export function validateSize(board, scale) {
  if (![board.w, board.h, scale].every((n) => Number.isFinite(n) && n > 0)) {
    return '请使用有效的画布尺寸和导出比例。'
  }
  const [width, height] = dimensions(board, scale)
  if (width < 1 || height < 1) return '导出尺寸不足 1 像素，请提高导出比例。'
  if (width > maxSide || height > maxSide) return '单边不能超过 32767 像素，请降低导出比例。'
  if (width * height > maxPixels) return '导出尺寸超过 3200 万像素，请降低导出比例。'
  return ''
}

// PDF text strings with a UTF-16BE BOM preserve Chinese titles, punctuation
// and surrogate pairs without allowing a page name to inject PDF operators.
function pdfTitle(text) {
  let hex = 'FEFF'
  for (let i = 0; i < text.length; i++) hex += text.charCodeAt(i).toString(16).padStart(4, '0')
  return '<' + hex + '>'
}

// Render one sheet at a time. Only the compressed JPEG blobs survive between
// pages, without base64 or another copy of their bytes in the JS heap.
export async function exportPDF(titles, getPage, render) {
  const total = titles.length
  if (!total) throw new Error('请先选择要导出的画布。')
  const parts = []
  const offsets = []
  let length = 0
  const append = (...items) => {
    const chunk = new Blob(items)
    parts.push(chunk)
    length += chunk.size
  }
  const object = (...items) => {
    offsets.push(length)
    append(`${offsets.length} 0 obj\n`, ...items, '\nendobj\n')
  }

  // Each page uses three consecutive objects: page, image, paint commands.
  const ref = (i) => `${3 + i * 3} 0 R`
  const outline = 3 + total * 3
  const indexed = !!titles[0] || total > 1
  append('%PDF-1.6\n%', new Uint8Array([255, 255, 255, 255]), '\n')
  object('<< /Type /Catalog /Pages 2 0 R ', indexed ? `/Outlines ${outline} 0 R` : '', ' >>')
  object(`<< /Type /Pages /Count ${total} /Kids [${titles.map((_, i) => ref(i)).join(' ')}] >>`)
  for (let i = 0; i < total; i++) {
    const { output, scale, paper = output } = getPage(i)
    const jpeg = await exportImage(output, 'jpg', scale, false, render)
    if (length + jpeg.size > 256 * 1024 * 1024)
      throw new Error('PDF 超过 256 MB，请降低比例或分批导出。')
    const [width, height] = dimensions(output, scale)
    // CSS pixels are 1/96 in. Keep the media box within PDF's 14,400-unit limit.
    const unit = Math.max(1, Math.ceil((Math.max(paper.w, paper.h) * 0.75) / 14400))
    const w = ((paper.w * 0.75) / unit).toFixed(4)
    const h = ((paper.h * 0.75) / unit).toFixed(4)
    const commands = `q\n${w} 0 0 ${h} 0 0 cm\n/Art Do\nQ\n`
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /UserUnit ${unit} `,
      `/Resources << /XObject << /Art ${i * 3 + 4} 0 R >> >> /Contents ${i * 3 + 5} 0 R >>`,
    )
    object(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} `,
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\n`,
      'stream\n', jpeg, '\nendstream',
    )
    object(`<< /Length ${commands.length} >>\nstream\n`, commands, 'endstream')
  }
  if (indexed) {
    object(`<< /Type /Outlines /Count ${total} /First ${outline+1} 0 R /Last ${outline+total} 0 R >>`)
    titles.forEach((title, i) => {
      const id = outline + 1 + i
      object(`<< /Title ${pdfTitle(title)} /Parent ${outline} 0 R /Dest [${ref(i)} /Fit]`,
        i ? ` /Prev ${id - 1} 0 R` : '', i < total - 1 ? ` /Next ${id + 1} 0 R` : '', ' >>')
    })
  }
  const xref = length
  const count = offsets.length + 1
  append(
    `xref\n0 ${count}\n0000000000 65535 f \n`,
    ...offsets.map((pos) => `${String(pos).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  )
  return new Blob(parts, { type: 'application/pdf' })
}

export async function exportImage(board, format, scale, transparent, render) {
  if (format === 'pdf') return exportPDF([''], () => ({ output: board, scale }), render)
  const error = validateSize(board, scale)
  if (error) throw new Error(error)
  if (!['png', 'jpg'].includes(format)) throw new Error('不支持该导出格式。')
  const [width, height] = dimensions(board, scale)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建导出画布，请降低导出比例。')
    if (format !== 'png' || !transparent) {
      ctx.fillStyle = '#fff'
      if (format !== 'png') ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = board.bg
      ctx.fillRect(0, 0, width, height)
    }
    ctx.scale(width / board.w, height / board.h)
    ctx.imageSmoothingQuality = 'high'
    await render(ctx, board)
    const mime = format === 'png' ? 'image/png' : 'image/jpeg'
    const image = await new Promise((resolve) => canvas.toBlob(resolve, mime, 0.98))
    if (!image || image.type !== mime) throw new Error('图像编码失败，请降低导出比例。')
    return image
  } finally {
    canvas.width = canvas.height = 0
  }
}
