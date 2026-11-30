"""Slim the two oversized single-mesh props (helmet 503k tris, cigarette 81k tris).
    blender -b -P tools/models/slim_props.py -- <srcDir> <outDir>
Reads  <srcDir>/helmets/helmet_custom_a.glb  and  <srcDir>/props/cigarette.glb
(the originals; never modified) and writes the slimmed file to <outDir>/<same relative path>. Mesh is collapse-decimated (UVs and the
material are kept, so assets.js role detection and the fit-to-height code in
build.js behave exactly as before); textures are capped and re-encoded as JPEG.
"""
import bpy, os, sys

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
JOBS = {
    # name: (relative dir, [(suffix, triangle budget, texture px)])
    # One file per prop: assets.js loads a single tier per slot, so extra
    # _med/_low files would only add bytes to the download. 30k / 3k looked
    # identical to the 500k / 81k originals in a side-by-side render.
    'helmet_custom_a': ('helmets', [('', 30000, 1024)]),
    'cigarette': ('props', [('', 3000, 512)]),
}


def wipe():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for blk in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for b in list(blk):
            blk.remove(b)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def build(name, rel, suffix, budget, tex):
    wipe()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, rel, name + '.glb'))
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    total = sum(tris(o) for o in meshes)
    ratio = min(1.0, budget / max(1, total))
    for o in meshes:
        if ratio >= 0.98:
            break
        bpy.context.view_layer.objects.active = o
        m = o.modifiers.new('Dec', 'DECIMATE')
        m.decimate_type = 'COLLAPSE'
        m.ratio = ratio
        m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=m.name)
    after = sum(tris(o) for o in bpy.data.objects if o.type == 'MESH')
    for im in bpy.data.images:
        w, h = im.size
        if w and max(w, h) > tex:
            k = tex / max(w, h)
            im.scale(max(1, int(w * k)), max(1, int(h * k)))
    bpy.ops.object.select_all(action='SELECT')
    out = os.path.join(OUT, rel, name + suffix + '.glb')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True,
                              export_image_format='JPEG', export_jpeg_quality=82,
                              export_apply=False, export_animations=False)
    print('RESULT %s%s tris %d -> %d  %.2f MB' % (name, suffix, total, after, os.path.getsize(out) / 1e6))


for name, (rel, tiers) in JOBS.items():
    for suffix, budget, tex in tiers:
        build(name, rel, suffix, budget, tex)
