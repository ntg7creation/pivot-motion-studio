/** The normal Vite build serves public files directly. The optional
 * single-file edition unpacks those same bytes locally, on demand. */
type Archive = { files: Record<string, string>; images: Record<string, string> }
function embedded(): Archive {
  const tag = document.getElementById('pivot-archive')!
  const archive = JSON.parse(tag.textContent!)
  tag.remove()
  return archive
}
const archive = import.meta.env.MODE === 'portable' ? embedded() : null
export const portable = !!archive
export const asset = (path: string) => archive?.images[path] ?? import.meta.env.BASE_URL + path
const headerBytes = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true) + 28
let shared: Uint8Array | undefined

async function unpack(path: string) {
  const encoded = archive!.files[path]
  if (!encoded) throw Error('Missing ' + path)
  const binary = atob(encoded)
  const buffer = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) buffer[i] = binary.charCodeAt(i)
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  if (path === 'character/athlete.glb') shared = bytes.subarray(headerBytes(bytes))
  if (path.startsWith('motions/') && path.endsWith('.glb')) {
    // All original animations share the same bind buffer. Put it back
    // between this file's original header and appended animation tracks.
    if (!shared) throw Error('Character data has not loaded')
    const header = headerBytes(bytes)
    const result = new Uint8Array(bytes.length + shared.length)
    result.set(bytes.subarray(0, header))
    result.set(shared, header)
    result.set(bytes.subarray(header), header + shared.length)
    return result
  }
  return bytes
}

export async function file(path: string) {
  if (archive) return new Response(await unpack(path))
  const response = await fetch(asset(path))
  if (!response.ok) throw Error('Could not load ' + path)
  return response
}
export async function download(path: string, filename: string, converted?: Uint8Array) {
  const a = document.createElement('a')
  a.download = filename
  const data = converted ?? (archive ? await unpack(path) : null)
  if (data) {
    const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>]))
    a.href = url
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  } else a.href = asset(path)
  a.click()
}
