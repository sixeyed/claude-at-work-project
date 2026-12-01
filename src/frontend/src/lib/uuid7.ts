/**
 * A UUID v7 for a shape's id (Conventions §3, register decision on IDs): 48 bits of
 * Unix milliseconds, then the version and variant bits, then random.
 *
 * `crypto.randomUUID()` is v4 and a dependency for one function is more to pin than to
 * write. Ids made in different milliseconds sort by time; two in one millisecond differ
 * only in their random bits, which is all a shape id needs.
 */

export function uuidv7(now: number = Date.now()): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)

  // Big-endian milliseconds in bytes 0-5. Division, not shifts: a 48-bit value does not
  // fit the 32 bits JavaScript's bitwise operators use.
  for (let index = 0; index < 6; index += 1) {
    bytes[index] = Math.floor(now / 2 ** (8 * (5 - index))) % 256
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
