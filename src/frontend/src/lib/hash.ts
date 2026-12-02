/**
 * FNV-1a, 32 bits, over the text's UTF-16 code units. Unsigned, and the same on every client
 * and visit — so one id gets one presence colour and one avatar tone everywhere.
 */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}
