// @ts-check
// Minimal ownership helpers for Three.js resources.
//
// The rule is ownership, not hierarchy: a level may *use* a cached texture or
// geometry without owning it, so disposal must never touch anything another
// object still references. Producers mark shared resources once at creation;
// disposal skips them and is idempotent.

/** @typedef {{ dispose?: () => void }} Disposable */
/** @type {WeakSet<object>} */
const shared = new WeakSet()
/** @type {WeakSet<object>} */
const disposed = new WeakSet()

/** @template T @param {T} r @returns {T} */
export const markShared = (r) => { if (r) shared.add(/** @type {object} */ (r)); return r }
/** @param {any} r @returns {boolean} */
export const isShared = (r) => !!(r && shared.has(r))
/** @param {any} r @returns {boolean} */
export const isDisposed = (r) => !!(r && disposed.has(r))

// Dispose one owned resource at most once. Shared resources are never disposed.
/** @param {any} r @returns {boolean} true when it was disposed now */
export function disposeResource(r) {
  if (!r || isShared(r) || isDisposed(r)) return false
  disposed.add(r)
  if (typeof r.dispose === 'function') r.dispose()
  return true
}

// Dispose the owned GPU resources under a root. Map textures are deliberately
// NOT followed: an owned material may reference a shared/cached map. Explicitly
// owned cloned textures are registered with Level.own() instead.
/** @param {import('three').Object3D | null | undefined} root */
export function disposeTree(root) {
  if (!root || isDisposed(root)) return
  root.traverse((/** @type {any} */ o) => {
    if (o.geometry) disposeResource(o.geometry)
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : [])
    for (const m of mats) disposeResource(m)
    if (o.isLight || o.isInstancedMesh) disposeResource(o)
  })
  disposed.add(root)
}
