// Sanitizer for the character GLB clips.
//
// The Mixamo-derived clips bake root motion into the Hips translation with
// wrong units (values up to 186 m). Applied to the skeleton this flings the
// whole character away from the game-controlled root — they fly/float. The
// game drives world position itself, so drop ALL root-bone translation tracks
// (Hips and any hip alias). Rotation tracks on every bone are kept intact.
// All non-root translation tracks (joint positions in the bind pose) are
// also kept: stripping them collapses skinned meshes into spikes.
//
// Also strip any scale tracks on individual bones — Mixamo sometimes bakes
// squash/stretch as bone scale, which causes mesh spaghetti on bodies that
// have a different rest scale in their bind pose.
export function sanitizeClips(clips) {
  for (const clip of clips) {
    const kept = clip.tracks.filter(t => {
      // Drop position/translation on any root-candidate bone.
      // Hips is the universal Mixamo root; some exports use "Pelvis" or "Hip".
      if (/^(Hips|Pelvis|Hip|Root)[^a-zA-Z]/i.test(t.name) ||
          /:(Hips|Pelvis|Hip|Root)\./i.test(t.name)) {
        if (/\.(position|translation)$/.test(t.name)) return false
      }
      // Strip per-bone scale tracks — these encode squash/stretch relative to
      // the SOURCE skeleton's bind scale. Applied to any other bind pose they
      // rescale individual limbs to absurd sizes (the "spaghetti" effect).
      if (t.name.endsWith('.scale')) return false
      return true
    })
    if (kept.length !== clip.tracks.length) clip.tracks = kept
  }
}
