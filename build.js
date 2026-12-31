import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
// Windows builds keep the npm tree out of the synced project directory.
const deps = path.resolve(process.env.QINGHUI_DEPS || '.')
const require = createRequire(path.join(deps, 'package.json'))
const { build } = require('esbuild')
const lucide = path.dirname(require.resolve('lucide/package.json'))
const read = (f) => fs.readFileSync(f, 'utf8')
const {
  outputFiles: [{ text }],
} = await build({
  entryPoints: ['app.js'],
  alias: { lucide },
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
    read('style.css') + read('whiteboard.css') + read('quickStyles.css') + read('physics.css') + read('lineMenu.css') + read('lineMath.css') + read('graphPanel.css') + read('graphNodes.css') + read('geometryTools.css') + read('imagePanel.css') +
    read('navigation.css') + read('miniMap.css') + read('scratch.css') +
    read('labPanel.css') + read('labTools.css') + read('math.css') + read('demo.css') + read('circuit.css') + read('study.css') + read('piecewise.css') +
    read('print.css') + read('pdfImport.css') + read('materials.css') + read('recovery.css') +
    '</style><body><!--' +
    read(path.join(lucide, 'LICENSE')) +
    '--><script>' +
    text.replace(/<\/script/gi, '<\\/script') +
    '</script></body></html>',
)
