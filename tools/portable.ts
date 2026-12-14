/** Package the studio as one HTML file with no HTTP server, Node runtime
 * or external requests. Keep one lossless copy of the common GLB block. */
import { strict as assert } from 'node:assert'
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'

mkdirSync('release', { recursive: true })
const result = await build({
  configFile: false,
  mode: 'portable',
  publicDir: false,
  build: {
    write: false,
    assetsInlineLimit: 3000000,
    cssCodeSplit: false,
    lib: { entry: 'src/main.ts', name: 'Pivot', formats: ['iife'] },
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 1000,
  },
})
const output = Array.isArray(result) ? result[0] : result
if (!('output' in output)) throw Error('Expected an in-memory bundle')
const script = output.output.find((o) => o.type === 'chunk')
const css = output.output.find((o) => o.type === 'asset' && o.fileName.endsWith('.css'))
assert.ok(script && css && css.type === 'asset')
assert.equal(output.output.length, 2)
const images: Record<string, string> = {},
  files: Record<string, string> = {}
const asset = (path: string) => readFileSync('public/' + path)
const header = (b: Buffer) => 28 + b.readUInt32LE(12)
const base = asset('character/athlete.glb')
const common = base.subarray(header(base))
function pack(name: string) {
  let bytes = asset(name)
  if (name.startsWith('motions/') && name.endsWith('.glb')) {
    const offset = header(bytes)
    assert.ok(
      bytes.subarray(offset, offset + common.length).equals(common),
      'Non-matching character in ' + name,
    )
    bytes = Buffer.concat([bytes.subarray(0, offset), bytes.subarray(offset + common.length)])
  }
  files[name] = gzipSync(bytes, { level: 7 }).toString('base64')
}
pack('character/athlete.glb')
pack('character/skeleton.json')
pack('motions/index.json')
pack('reports/index.json')
const reports: { id: string; frameCount: number }[] = JSON.parse(asset('reports/index.json').toString())
const manifest = JSON.parse(asset('motions/index.json').toString())
for (const { id, frameCount } of manifest) {
  for (const ext of ['glb', 'bvh', 'json']) pack('motions/' + id + '.' + ext)
  if (reports.some((r) => r.id === id && r.frameCount === frameCount)) pack('reports/' + id + '.json')
  const path = 'thumbnails/' + id + '.webp'
  images[path] = 'data:image/webp;base64,' + asset(path).toString('base64')
}
const licenses = readdirSync('public/licenses')
  .sort()
  .map((file) => file + '\n' + asset('licenses/' + file).toString())
  .join('\n\n')
const closeSafe = (s: string) => s.replace(/<\/script/gi, '<\\/script')
const logo = 'data:image/svg+xml;base64,' + asset('pivot.svg').toString('base64')
const js =
  '<script id="pivot-archive" type="application/json">' +
  JSON.stringify({ files, images }) +
  '</script>\n' +
  '<script type="text/plain" id="third-party-notices">' +
  closeSafe(licenses) +
  '</script>\n' +
  '<script>' +
  closeSafe(script.code) +
  '</script>'
const html = readFileSync('index.html', 'utf8')
  .replaceAll('/pivot.svg', logo)
  .replace('</head>', () => '<style>' + css.source.toString() + '</style></head>')
  .replace(/<script\s+type="module"\s+src="\/src\/main\.ts"\s*><\/script>/, () => js)
assert.ok(html.includes('id="pivot-archive"') && !html.includes('src="/src/main.ts"'))
writeFileSync('release/Pivot.html', html)
console.log(
  manifest.length +
    ' clips in release/Pivot.html · ' +
    (Buffer.byteLength(html) / 1e6).toFixed(2) +
    ' MB',
)
