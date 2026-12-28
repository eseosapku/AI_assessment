/**
 * Just enough of a zip reader for PowerPoint and Word files, which are zips of
 * XML. Runs in the browser and in Node: both inflate natively.
 */

/** Everything a file may unpack to. A small file made to unpack to gigabytes stops here. */
const MAX_UNPACKED = 80 * 1024 * 1024
const MAX_ENTRIES = 20_000

export interface ZipEntry {
  name: string
  text: () => Promise<string>
}

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel().catch(() => {})
      throw new Error('That file is too large to read.')
    }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.byteLength
  }
  return out
}

/** The entries of a zip, by name. Throws when it is not a zip. */
export function readZip(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The directory's own record sits at the end, before an optional comment.
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new Error('That file could not be opened.')
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  if (count > MAX_ENTRIES) throw new Error('That file is too large to read.')

  const names = new TextDecoder()
  const entries = new Map<string, ZipEntry>()
  let unpacked = 0
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) break
    const method = view.getUint16(at + 10, true)
    const packed = view.getUint32(at + 20, true)
    const nameLen = view.getUint16(at + 28, true)
    const skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    const local = view.getUint32(at + 42, true)
    const name = names.decode(bytes.subarray(at + 46, at + 46 + nameLen))
    at += 46 + nameLen + skip
    entries.set(name, {
      name,
      text: async () => {
        if (local + 30 > bytes.length) throw new Error('That file could not be opened.')
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
        const data = bytes.subarray(start, start + packed)
        if (method !== 0 && method !== 8) throw new Error('That file could not be opened.')
        const raw = method === 0 ? data : await inflate(data, MAX_UNPACKED - unpacked)
        unpacked += raw.byteLength
        return new TextDecoder().decode(raw)
      },
    })
  }
  return entries
}
