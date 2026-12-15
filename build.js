import fs from 'node:fs'
import { build } from 'esbuild'
const read = (f) => fs.readFileSync(f, 'utf8')
const {
  outputFiles: [{ text }],
} = await build({
  entryPoints: ['app.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'chrome102',
  loader: { '.svg': 'text', '.webp': 'dataurl' },
})
fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync(
  'dist/index.html',
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>轻绘</title><style>' +
    read('style.css') +
    '</style><body><!--' +
    read('node_modules/lucide/LICENSE') +
    '--><script>' +
    text.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>',
)
