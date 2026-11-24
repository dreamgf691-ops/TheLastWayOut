"""Convert added vehicle archives into game GLBs.

    blender --background --python tools/models/convert_vehicles.py

Sources:
  /tmp/opencode/vehicles/Models/1.obj        (transportation set)
  /tmp/opencode/vehicles/Tuk Tuk.blend       (three wheeled taxi)
  /tmp/opencode/vehicles/202009122216-2.blend (jeep/vehicle)
  /home/nishu/Techstack/codes/TheLastWayOut/Phoenix 455 '71/*.glb (already GLB)
  RAR archives (jeep / pickup) are converted if Blender can open their contents.
"""
import bpy, os, glob, shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'vehicles')
TMP = '/tmp/opencode/vehicles'
os.makedirs(OUT, exist_ok=True)

def clean():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)

def export(name):
    bpy.context.view_layer.update()
    # Ground and centre the model.
    from mathutils import Vector
    mn = Vector((1e9,)*3); mx = Vector((-1e9,)*3)
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3): mn[i] = min(mn[i], w[i]); mx[i] = max(mx[i], w[i])
    if mn.x < 1e8:
        cx, cz = (mn.x+mx.x)/2, (mn.z+mx.z)/2
        for o in bpy.data.objects:
            o.location.x -= cx; o.location.z -= cz; o.location.y -= mn.y
    # Shrink oversized textures.
    for im in bpy.data.images:
        if im.size[0] > 1024 or im.size[1] > 1024:
            im.scale(1024, 1024)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
        export_yup=True, export_apply=False, export_image_format='JPEG',
        export_jpeg_quality=82, export_texcoords=True, export_normals=True)
    print('WROTE', name, round(os.path.getsize(path)/1e6, 2), 'MB')

def load(path):
    low = path.lower()
    if low.endswith('.obj'): bpy.ops.wm.obj_import(filepath=path)
    elif low.endswith('.blend'): bpy.ops.wm.open_mainfile(filepath=path)
    elif low.endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=path)
    elif low.endswith('.3ds'): bpy.ops.import_scene.fbx(filepath=path) if False else None
    elif low.endswith('.glb'): bpy.ops.import_scene.gltf(filepath=path)
    else: return False
    return True

jobs = [
    ('transport', os.path.join(TMP, 'Models', '1.obj')),
    ('tuktuk', os.path.join(TMP, 'Tuk Tuk.blend')),
    ('vehicle2', os.path.join(TMP, '202009122216-2.blend')),
    ('jeep', os.path.join(ROOT, 'models', 'vehicles', 'jeep', 'jeep.fbx')),
    ('pickup', os.path.join(ROOT, 'models', 'vehicles', 'pickup', 'Pick-Up old.blend')),
]
# Phoenix GLBs are already ready — copy the smaller one.
phx = glob.glob(os.path.join(ROOT, "Phoenix 455 '71", '*.glb'))
if phx:
    src = min(phx, key=os.path.getsize)
    shutil.copyfile(src, os.path.join(OUT, 'phoenix455.glb'))
    print('COPIED phoenix455', round(os.path.getsize(src)/1e6, 2), 'MB')

for name, path in jobs:
    if not os.path.exists(path): print('SKIP missing', path); continue
    print('CONVERT', name, path)
    clean()
    try:
        if load(path): export(name)
    except Exception as e:
        print('FAILED', name, repr(e))
