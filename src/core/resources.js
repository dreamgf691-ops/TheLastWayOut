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

// Mark every GPU-bearing resource under a GLB scene as shared. GLB scenes are
// loaded once and reused by many clones (skeletonClone / instance groups), so
// their geometries, materials, material maps and skeletons must never be freed
// by a single clone's disposeTree(). Call once at load time.
/** @param {import('three').Object3D | null | undefined} root */
export function markSharedTree(root) {
  if (!root) return root
  root.traverse((/** @type {any} */ o) => {
    if (o.geometry) markShared(o.geometry)
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : [])
    for (const m of mats) {
      for (const slot of MAP_SLOTS) { const t = m[slot]; if (t && t.isTexture) markShared(t) }
      markShared(m)
    }
    if (o.isSkinnedMesh && o.skeleton) markShared(o.skeleton)
    if (o.isLight || o.isInstancedMesh) markShared(o)
  })
  return root
}

// Dispose one owned resource at most once. Shared resources are never disposed.
/** @param {any} r @returns {boolean} true when it was disposed now */
export function disposeResource(r) {
  if (!r || isShared(r) || isDisposed(r)) return false
  disposed.add(r)
  if (typeof r.dispose === 'function') r.dispose()
  return true
}

// Texture slots a material may own. Shared/cached maps are skipped by
// disposeResource() (they are markShared()), so following maps only frees
// textures that were genuinely created for this tree and never shared.
const MAP_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'envMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'specularMap', 'specularColorMap', 'specularIntensityMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap']

// Dispose the owned GPU resources under a root. Shared/cached maps are
// protected by markShared(), so it is safe to follow material maps here: only
// unshared textures (created inline for this tree) are released. Skinned meshes
// also own a Skeleton whose boneTexture lives in VRAM and is not reachable
// through geometry/material disposal — free it explicitly.
/** @param {import('three').Object3D | null | undefined} root */
export function disposeTree(root) {
  if (!root || isDisposed(root)) return
  root.traverse((/** @type {any} */ o) => {
    if (o.geometry) disposeResource(o.geometry)
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : [])
    for (const m of mats) {
      for (const slot of MAP_SLOTS) {
        const tex = m[slot]
        if (tex && tex.isTexture) disposeResource(tex)
      }
      disposeResource(m)
    }
    // A cloned skinned mesh owns its Skeleton (boneTexture). The shared source
    // scene's skeleton is markShared() by assets.js, so this only frees clones.
    if (o.isSkinnedMesh && o.skeleton && !isShared(o.skeleton)) {
      disposed.add(o.skeleton)
      if (o.skeleton.boneTexture) disposed.add(o.skeleton.boneTexture)
      if (typeof o.skeleton.dispose === 'function') o.skeleton.dispose()
    }
    if (o.isLight || o.isInstancedMesh) disposeResource(o)
  })
  disposed.add(root)
}
