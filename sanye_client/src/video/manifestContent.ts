const HLS_PREFIX = '#EXTM3U'
const MAX_PREFIX_BYTES = 64

export type ManifestPrefixState = 'pending' | 'valid' | 'invalid'

/**
 * 只检查响应的最早 64 字节。允许 UTF-8 BOM 与空白，但不把 HTML/JSON 错误页当成清单。
 */
export function manifestPrefixState(bytes: Uint8Array): ManifestPrefixState {
  if (!(bytes instanceof Uint8Array)) return 'invalid'
  const end = Math.min(bytes.byteLength, MAX_PREFIX_BYTES)
  let index = 0
  if (end >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) index = 3
  while (index < end && (bytes[index] === 0x20 || bytes[index] === 0x09 || bytes[index] === 0x0d || bytes[index] === 0x0a)) {
    index += 1
  }
  const available = Math.min(HLS_PREFIX.length, Math.max(0, end - index))
  for (let offset = 0; offset < available; offset += 1) {
    if (bytes[index + offset] !== HLS_PREFIX.charCodeAt(offset)) return 'invalid'
  }
  if (available === HLS_PREFIX.length) return 'valid'
  return end < MAX_PREFIX_BYTES ? 'pending' : 'invalid'
}
