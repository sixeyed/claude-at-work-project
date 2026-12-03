import { fnv1a32 } from '../lib/hash'

/**
 * Which of the three avatar colours a user gets: a stable hash of the id, so the same person is
 * the same colour on every device and visit. The id decides it, never the name, which can change.
 */
export function avatarTone(userId: string): 1 | 2 | 3 {
  return ((fnv1a32(userId) % 3) + 1) as 1 | 2 | 3
}
