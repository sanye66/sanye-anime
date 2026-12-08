const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const sourcePath = path.join(root, 'sanye_client/node_modules/anime4k.js/dist/glsl/Restore/Anime4K_Restore_CNN_S.mjs')
const licensePath = path.join(root, 'sanye_client/node_modules/anime4k.js/LICENSE')
const outputDirectory = path.join(root, 'sanye_android/android/app/src/main/assets/shaders/anime4k')

const source = fs.readFileSync(sourcePath, 'utf8')
const shaders = []
for (let index = 0; index < 4; index += 1) {
  const match = new RegExp('const fragment_' + index + '_shader = `([\\s\\S]*?)`;').exec(source)
  if (!match) throw new Error(`Missing Anime4K fragment pass ${index}`)
  shaders.push(match[1].trim() + '\n')
}

fs.mkdirSync(outputDirectory, { recursive: true })
for (const [index, shader] of shaders.entries()) {
  fs.writeFileSync(path.join(outputDirectory, `restore-s-${index}.frag`), shader)
}
fs.writeFileSync(path.join(outputDirectory, 'common.vert'), [
  'precision highp float;',
  'attribute vec4 aFramePosition;',
  'varying vec2 v_texture_coord;',
  'void main() {',
  '  gl_Position = aFramePosition;',
  '  v_texture_coord = aFramePosition.xy * 0.5 + 0.5;',
  '}',
  '',
].join('\n'))
fs.writeFileSync(path.join(outputDirectory, 'LICENSE-anime4k.js.txt'), fs.readFileSync(licensePath, 'utf8'))
console.log(`Native Anime4K assets: 4 passes -> ${outputDirectory}`)
