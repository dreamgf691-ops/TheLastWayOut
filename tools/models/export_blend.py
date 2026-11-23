"""Export the .blend / .usdz-only sources to OBJ so convert.mjs can decimate them.

    blender --background --python tools/models/export_blend.py

Sources live in models/ with simple camelCase names. Output goes to
models/converted/<slot>/<slot>.obj (forward +Z, up +Y; metres are applied later
by convert.mjs via slots.json). Armature modifiers are baked into the rest pose:
the converter emits static, low-poly GLBs, not skinned ones.
Blender is only needed for this one step; the game never needs it.
"""
import bpy, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'models')
OUT = os.path.join(SRC, 'converted')

# source, slot, kind, mesh-name fragments to keep/drop
JOBS = [
    # The richer moto1 source replaces the old 11k-tri "moto_simple" bike: 31 named
    # parts (engine, frame, tanks, gauges, lights) that survive decimation better.
    ('bike/bikeSports.blend',      'bike', 'blend', [], ['road']),   # ground plane
    ('bike/suzukiGsx750.blend',    'bikeSuzuki', 'blend', [], ['plane', 'msh_helmet', 'msh_visor']),
    ('car/carAlt.blend',       'carAlt',  'blend', [], ['plane']),    # ground planes
    ('helmet/helmet.blend',   'helmet',  'blend', [], []),
    ('lighter/lighter.blend', 'lighter', 'blend', [], ['piano']),          # ground plane
    ('tyre/tyre.blend',           'tyre',    'blend', [], []),
    ('teaMug/teaMug.blend',   'mug',     'blend', [], ['plane']),          # ground plane
    ('cow/cow.blend',            'cow',     'blend', ['=Ko_brun'], []),       # one of ten rigged variants
    ('dog/dog.blend',         'dog',     'blend', ['Dog'], []),            # rigged jack russell
    ('key/motorbikeKey.usdz',     'key',     'usdz',  ['defaultMaterial'], ['Cube']),
]

def wanted(o, keep, drop):
    if o.type != 'MESH':
        return False
    n = o.name.lower()
    # '=Name' means exact match (needed: Ko_brun would also match Ko_brunvit_1).
    if keep and not any((k[1:].lower() == n) if k.startswith('=') else (k.lower() in n) for k in keep):
        return False
    return not any(d.lower() in n for d in drop)

for rel, slot, kind, keep, drop in JOBS:
    path = os.path.join(SRC, rel)
    if not os.path.exists(path):
        print('SKIP', rel, '(missing)')
        continue
    if kind == 'usdz':
        bpy.ops.wm.usd_import(filepath=path)
    else:
        bpy.ops.wm.open_mainfile(filepath=path)

    # Bake armature modifiers while the skeleton still exists.
    for o in list(bpy.context.view_layer.objects):
        if not wanted(o, keep, drop):
            continue
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        for m in list(o.modifiers):
            if m.type == 'ARMATURE':
                try:
                    bpy.ops.object.modifier_apply(modifier=m.name)
                except Exception as e:
                    print('  armature bake skipped for', o.name, e)
        o.select_set(False)

    for o in list(bpy.data.objects):
        if not wanted(o, keep, drop):
            bpy.data.objects.remove(o, do_unlink=True)
    target = os.path.join(OUT, slot)
    os.makedirs(target, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.wm.obj_export(
        filepath=os.path.join(target, slot + '.obj'),
        export_selected_objects=True, export_materials=True,
        forward_axis='Z', up_axis='Y', export_triangulated_mesh=False,
        path_mode='AUTO',
    )
    print('EXPORTED', slot, '->', os.path.join(target, slot + '.obj'))
