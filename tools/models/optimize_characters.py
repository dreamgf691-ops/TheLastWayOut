"""Shrink rigged character GLBs into a high and a low tier.
    blender -b -P tools/models/optimize_characters.py -- <srcDir> <outDir> [name ...]
Reads <srcDir>/<name>.glb (the untouched original = high tier) and writes <outDir>/<name>_med.glb
and <outDir>/<name>_low.glb. Both keep the skeleton and all animation clips.
  - shape keys (morph targets) removed: the game never drives them, they were up to 46 MB
  - each skinned mesh is collapse-decimated toward the tier triangle budget
  - low tier also drops tiny face extras (teeth, tongue, tearline, occlusion, nails)
  - textures capped at 512 px (high) / 256 px (low), never upscaled, JPEG
"""
import bpy, os, sys, re

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC, OUT, ONLY = argv[0], argv[1], set(argv[2:])
os.makedirs(OUT, exist_ok=True)
TIERS = {'_med': dict(tris=14000, tex=512, eps=0.0012), '_low': dict(tris=4500, tex=256, eps=0.004)}
EXTRAS = re.compile(r'teeth|tongue|tearline|occlusion|nail|cornea', re.I)


def reset():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for blk in (bpy.data.actions, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures):
        for b in list(blk):
            blk.remove(b)


def reduce_action(a, eps):
    """Drop scale tracks and non-root translation tracks (bones only rotate)."""
    for fc in list(a.fcurves):
        path = fc.data_path
        if path.endswith('scale') or (path.endswith('location') and 'Hips' not in path and 'Hip' not in path):
            a.fcurves.remove(fc)
            continue


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def process(name, suffix, cfg):
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + '.glb'))
    for a in list(bpy.data.actions):  # importer also makes a node-level copy of each clip
        base = a.name[:-len('_Armature')] if a.name.endswith('_Armature') else None
        if '_Object_' in a.name or (base and base in bpy.data.actions):
            bpy.data.actions.remove(a)
    for a in list(bpy.data.actions):  # 31 s phone-call clip: unused, 1+ MB
        if a.name.split('_Armature')[0] == 'talk':
            bpy.data.actions.remove(a)
    for a in bpy.data.actions:
        reduce_action(a, cfg['eps'])
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    if suffix == '_low':
        for o in list(meshes):
            if EXTRAS.search(o.name) or any(EXTRAS.search(m.name or '') for m in o.data.materials if m):
                bpy.data.objects.remove(o, do_unlink=True)
        meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    for o in meshes:  # drop morph targets
        if o.data.shape_keys:
            bpy.context.view_layer.objects.active = o
            o.shape_key_clear()
    total = sum(tri_count(o) for o in meshes)
    before = total
    # Small meshes (eyes, lashes) are left alone; the budget comes out of the big ones.
    small = sum(tri_count(o) for o in meshes if tri_count(o) < 1500)
    ratio = max(0.08, min(1.0, (cfg['tris'] - small) / max(1, total - small)))
    for o in meshes:
        n = tri_count(o)
        if n < 1500 or ratio >= 0.98:
            continue
        bpy.context.view_layer.objects.active = o
        mod = o.modifiers.new('Dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print('  decimate failed', o.name, e)
    after = sum(tri_count(o) for o in bpy.data.objects if o.type == 'MESH')
    for im in bpy.data.images:
        w, h = im.size
        if w and max(w, h) > cfg['tex']:
            k = cfg['tex'] / max(w, h)
            im.scale(max(1, int(w * k)), max(1, int(h * k)))
    bpy.ops.object.select_all(action='SELECT')
    out = os.path.join(OUT, name + suffix + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_skins=True,
        export_animations=True, export_morph=False, export_image_format='JPEG',
        export_jpeg_quality=80, export_optimize_animation_size=True, export_nla_strips=False, export_force_sampling=False,
        export_apply=False)
    print('RESULT %s%s tris %d -> %d  %.2f MB' % (name, suffix, before, after, os.path.getsize(out) / 1e6))


for f in sorted(os.listdir(SRC)):
    if not f.endswith('.glb') or f.endswith(('_low.glb', '_med.glb')):
        continue
    n = f[:-4]
    if ONLY and n not in ONLY:
        continue
    for suf, cfg in TIERS.items():
        process(n, suf, cfg)
