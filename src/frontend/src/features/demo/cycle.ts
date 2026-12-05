/**
 * The demo cycle rule (register D59): which run of the demo this browser is looking at.
 *
 * `held` is the cycle this tab last saw; `read` is what `GET /auth/config` just said. A restart
 * is a *different, non-null* cycle while one is held. The first cycle is only recorded — a tab
 * that opens mid-reset has nothing to start again from — and a null (no reset has finished, or
 * R1 could not be reached) is "no news": the held cycle stays, so the next real one still counts.
 */
export function nextCycle(
  held: string | null,
  read: string | null,
): { held: string | null; restarted: boolean } {
  return {
    held: read ?? held,
    restarted: held !== null && read !== null && read !== held,
  }
}
