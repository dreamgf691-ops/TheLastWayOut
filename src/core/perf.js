// @ts-check
// Frame-time monitoring (pure logic). Wall-clock frame time is kept separate from
// the capped simulation dt: diagnostics and adaptive quality must see real pacing.

export const MAX_SAMPLES = 120
export const MAX_FRAME_SEC = 5 // longer gaps (tab hidden, loading) are not frames

// Record one wall-clock frame (seconds). Returns the value stored, or 0 if rejected.
/**
 * @param {number[]} buf
 * @param {number} raw
 * @param {number} [max]
 * @returns {number}
 */
export function pushFrame(buf, raw, max = MAX_SAMPLES) {
  if (!(raw > 0 && raw < MAX_FRAME_SEC)) return 0
  buf.push(raw); if (buf.length > max) buf.shift()
  return raw
}

// Percentile (0..1) of the buffer in milliseconds; 0 when empty.
/** @param {number[]} buf @param {number} q @returns {number} */
export function percentileMs(buf, q) {
  if (!buf.length) return 0
  const s = buf.slice().sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] * 1000
}

// Smoothed rendered FPS from wall-clock frames (not the capped sim dt).
/** @param {number | undefined} prev @param {number} raw @param {number} [k] @returns {number} */
export function fpsEma(prev, raw, k = 0.06) {
  if (!(raw > 0)) return prev === undefined ? 0 : prev
  return prev === undefined ? 1 / raw : prev * (1 - k) + (1 / raw) * k
}

// One-line summary used by the F3 overlay.
/** @param {number[]} buf @returns {string} */
export function frameSummary(buf) {
  return `frame p50 ${percentileMs(buf, 0.5).toFixed(1)}ms  p95 ${percentileMs(buf, 0.95).toFixed(1)}ms  p99 ${percentileMs(buf, 0.99).toFixed(1)}ms`
}
