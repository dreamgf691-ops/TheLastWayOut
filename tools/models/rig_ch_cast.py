"""Convert Chxx_nonPBR.fbx humans into animated GLBs using the existing Mixamo clips.

    blender --background --python tools/models/rig_ch_cast.py

For each /home/nishu/Downloads/Ch*_nonPBR.fbx:
  - import, apply scale, normalise to 1.72 m with feet on the ground
  - copy the 15 animation clips from public/models/mixamoHuman.glb by bone name
  - export public/models/cast/ChNN.glb
The 65-bone Mixamo skeleton in these FBXs lets the clips drive them directly.
"""
import bpy, os, sys, math, subprocess
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC_DIR = '/home/nishu/Downloads'
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'cast')
CLIPS = os.path.join(ROOT, 'public', 'models', 'mixamoHuman.glb')
os.makedirs(OUT_DIR, exist_ok=True)

bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=CLIPS)
action_meta = [(a.name, a.frame_range[:]) for a in bpy.data.actions]
print('SOURCE CLIPS', [n for n,_ in action_meta])

# Take a snapshot of each action's fcurves as (bone, path, keyframes, values).
def snapshot(action):
    out = []
    for fc in action.fcurves:
        parts = fc.data_path.split('"')
        bone = parts[1].replace('mixamorig:', '') if len(parts) > 1 else ''
        path = fc.data_path.split('.')[-1]
        keys = [(kp.co.x, kp.co.y) for kp in fc.keyframe_points]
        out.append((bone, path, fc.array_index, keys))
    return out
snaps = {name: snapshot(bpy.data.actions[name]) for name, _ in action_meta}

def reset():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    for a in list(bpy.data.actions):
        if a.users == 0: bpy.data.actions.remove(a)

def normalise():
    arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not arm: return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes + [arm]: o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.context.view_layer.update()
    bpy.context.view_layer.update()
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3)
    for o in meshes:
        if not o.visible_get(): continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3): mn[i] = min(mn[i], w[i]); mx[i] = max(mx[i], w[i])
    h = mx.z - mn.z
    k = 1.72 / h if h > 0.1 else 1.0
    cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
    # Shift mesh VERTICES directly — the FBX bakes the offset into geometry.
    for o in meshes:
        for v in o.data.vertices:
            v.co.x = (v.co.x - cx) * k
            v.co.y = (v.co.y - cy) * k
            v.co.z = (v.co.z - mn.z) * k
    arm.location = (0, 0, 0)
    arm.scale = (k, k, k)
    bpy.context.view_layer.update()
    print('  normalised', round(h, 3), '-> 1.72')
    return arm

def make_nla(arm):
    # Blender's glTF exporter reads NLA strips, not loose actions.
    if not arm.animation_data:
        arm.animation_data_create()
    ad = arm.animation_data
    ad.action = None
    tracks = list(ad.nla_tracks)
    for t in tracks: ad.nla_tracks.remove(t)
    for action in list(bpy.data.actions):
        if action.name.endswith('_Armature'):
            action.name = action.name[:-9]
        if not action.name.startswith(('idle','walk','run','talk','angry','drink','fall','trip','crouch','stand','dance','sit')): continue
        track = ad.nla_tracks.new()
        track.name = action.name
        strip = track.strips.new(action.name, 0, action)
        strip.action_frame_start = int(action.frame_range[0])
        strip.action_frame_end = int(action.frame_range[1])
    print('  NLA strips', len(ad.nla_tracks))

def retarget(arm):
    def norm(n):
        import re
        return re.sub(r'^mixamorig\d*:', '', n)
    bones = {norm(b.name): b.name for b in arm.data.bones}
    # Drop the FBX's baked animation so only our retargeted clips export.
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    count = 0
    for name, (f0, f1) in action_meta:
        a = bpy.data.actions.new(name)
        for bone, path, idx, keys in snaps[name]:
            target = bones.get(bone) or bones.get('mixamorig:' + bone)
            if not target: continue
            dp = 'pose.bones["%s"].%s' % (target, path)
            fc = a.fcurves.new(dp, index=idx)
            for t, v in keys:
                kp = fc.keyframe_points.insert(t, v)
                kp.interpolation = 'LINEAR'
        count += 1
    print('  retargeted', count, 'clips')
    return count

files = sorted(f for f in os.listdir(SRC_DIR) if f.startswith('Ch') and f.endswith('_nonPBR.fbx'))
for f in files:
    out = os.path.join(OUT_DIR, f.replace('_nonPBR.fbx', '.glb'))
    if os.path.exists(out) and os.path.getsize(out) > 1000:
        print('SKIP existing', f); continue
    print('CONVERT', f)
    reset()
    bpy.ops.import_scene.fbx(filepath=os.path.join(SRC_DIR, f))
    arm = normalise()
    if not arm: print('  SKIP no armature'); continue
    retarget(arm)
    make_nla(arm)
    # Source textures are 4K PNGs — shrink to keep each cast GLB game-sized.
    for im in bpy.data.images:
        if im.size[0] > 1024 or im.size[1] > 1024:
            im.scale(1024, 1024)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects: o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True,
        export_yup=True, export_apply=False, export_animations=True,
        export_skins=True, export_texcoords=True, export_normals=True,
        export_image_format='JPEG', export_jpeg_quality=82,
    )
    print('  WROTE', os.path.basename(out), round(os.path.getsize(out)/1e6, 2), 'MB')
    try:
        subprocess.run(['node', os.path.join(ROOT,'tools','models','normalize_glb.mjs'), out], check=True, capture_output=True)
    except Exception as e: print('  NORMALIZE FAILED', e)
