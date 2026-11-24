"""Headless Blender rig for /home/nishu/Downloads/splendor.glb.

    blender --background --python tools/models/rig_motorbike.py

Produces public/models/splendor_rideable.glb with this hierarchy (glTF +Y up):

    BikeRoot            scale 1.9804 (source node scale, real 1.98 m bike)
      Chassis
        FrontFork       pivot at steering head, rotation.y = steer
          FrontWheel    pivot at front axle,     rotation.z = spin
          IgnitionKey   pivot at keyhole,        rotation.y = turn
        RearWheel       pivot at rear axle,      rotation.z = spin
        Kickstand       pivot at frame mount,    rotation.x = fold

Source raw size (scale applied away, Blender Z-up):
    Length X -0.5 .. +0.5 (1.0), Width Y -0.213 .. +0.213 (0.426),
    Height Z -0.278 .. +0.278 (0.556).
"""
import bpy, bmesh, math, os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = '/home/nishu/Downloads/splendor.glb'
OUT = os.path.join(ROOT, 'public', 'models', 'splendor_rideable.glb')
SRC_SCALE = 1.9803869724273682

# Raw-space pivots in Blender axes (X = forward, Y = width, Z = up).
LIFT = 0.278                      # lowest tyre vertex -> ground Z = 0
FRONT_AXLE = Vector((0.344, 0.0, -0.120 + LIFT))
REAR_AXLE  = Vector((-0.344, 0.0, -0.096 + LIFT))
STEER_HEAD = Vector((0.147, 0.0, 0.150 + LIFT))
# Blender's Y axis becomes glTF -Z on export. Define these in glTF space
# (x forward, y up, z right) and convert, so the parts land on the correct side.
def G(x, y, z):
    return Vector((x, -z, y + LIFT))
KEY_POS    = G(0.147, 0.168, 0.062)
STAND_POS  = G(-0.02, -0.155, -0.085)
WHEEL_R, HALF_W = 0.175, 0.085

# ---------------------------------------------------------------- import ----
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.meshes):
    if m.users == 0:
        bpy.data.meshes.remove(m)
bpy.ops.import_scene.gltf(filepath=SRC)
body = next(o for o in bpy.data.objects if o.type == 'MESH')
# The glTF node carries a 1.98 scale; drop it so we rig in the exact 1 m raw space.
body.scale = (1.0, 1.0, 1.0)
body.location = (0.0, 0.0, 0.0)
bpy.context.view_layer.update()
# Blender's importer may bake the node scale into the vertices. Normalise to the
# exact raw space the pivots were measured in: X -0.5..+0.5, width 0.426, height 0.556.
_x = [v.co.x for v in body.data.vertices]
_span = max(_x) - min(_x)
_k = 1.0 / _span
for _v in body.data.vertices:
    _v.co *= _k
print('normalised length', round(_span, 4), '->', round(max(v.co.x for v in body.data.vertices) - min(v.co.x for v in body.data.vertices), 4))

# Lift the whole bike so the tyres rest on Z = 0.
bm = bmesh.new(); bm.from_mesh(body.data)
bmesh.ops.translate(bm, vec=Vector((0, 0, LIFT)), verts=bm.verts)
bm.to_mesh(body.data); bm.free()

# ------------------------------------------------------------ slice parts ---
def dist(c, p):
    return math.hypot(c.x - p.x, c.z - p.z)

def classify(c):
    if dist(c, FRONT_AXLE) < WHEEL_R and abs(c.y) < HALF_W:
        return 'FrontWheel'
    if dist(c, REAR_AXLE) < WHEEL_R and abs(c.y) < HALF_W:
        return 'RearWheel'
    on_fork = (0.14 < c.x < 0.37 and abs(c.z - (-0.912 * c.x + 0.284 + LIFT)) < 0.075 and abs(c.y) < 0.11)
    upper_front = (c.x > 0.19 and c.z > 0.01 + LIFT) or (c.z > 0.18 + LIFT and c.x > 0.02)
    mudguard = dist(c, FRONT_AXLE) < 0.24 and c.z > FRONT_AXLE.z and abs(c.y) < 0.095
    return 'FrontFork' if (on_fork or upper_front or mudguard) else 'Chassis'

def extract(name):
    """Duplicate the source mesh and keep only the faces matching `name`."""
    data = body.data.copy()
    obj = bpy.data.objects.new(name + 'Mesh', data)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new(); bm.from_mesh(data)
    drop = [f for f in bm.faces if classify(f.calc_center_median()) != name]
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    bm.to_mesh(data); bm.free()
    return obj

parts = {n: extract(n) for n in ('Chassis', 'FrontFork', 'FrontWheel', 'RearWheel')}
bpy.data.objects.remove(body, do_unlink=True)

# -------------------------------------------------------------- helpers ----
def empty(name, pos, parent=None, scale=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.empty_display_size = 0.08
    o.location = pos
    if scale:
        o.scale = (scale, scale, scale)
    if parent:
        o.parent = parent
    return o

def pivot_at(obj, p):
    """Bake the world pivot into the mesh; the parent empty supplies the position."""
    for v in obj.data.vertices:
        v.co -= p
    obj.location = (0.0, 0.0, 0.0)

def material(name, rgb, metal, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    return m

def prim_cube(name, size, offset, mat, parent):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name = name
    o.dimensions = size
    o.location = (0.0, 0.0, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for v in o.data.vertices:
        v.co += Vector(offset)          # offset is local to the parent pivot
    o.data.materials.append(mat)
    o.location = (0.0, 0.0, 0.0)
    o.parent = parent
    return o

def prim_cyl(name, radius, depth, offset, mat, parent, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=radius, depth=depth)
    o = bpy.context.object
    o.name = name
    o.location = (0.0, 0.0, 0.0)
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for v in o.data.vertices:
        v.co += Vector(offset)
    o.data.materials.append(mat)
    o.location = (0.0, 0.0, 0.0)
    o.parent = parent
    return o

# ------------------------------------------------------------- hierarchy ---
root = empty('BikeRoot', (0, 0, 0), scale=SRC_SCALE)
chassis = empty('Chassis', (0, 0, 0), root)
fork = empty('FrontFork', STEER_HEAD, chassis)
fw = empty('FrontWheel', FRONT_AXLE - STEER_HEAD, fork)   # parent-local offset
rw = empty('RearWheel', REAR_AXLE, chassis)
stand = empty('Kickstand', STAND_POS, chassis)
key = empty('IgnitionKey', KEY_POS - STEER_HEAD, fork)    # parent-local offset

for name, parent, pivot in (
    ('Chassis', chassis, Vector((0, 0, 0))),   # parent is at origin; lift already baked into the mesh
    ('FrontFork', fork, STEER_HEAD),
    ('FrontWheel', fw, FRONT_AXLE),
    ('RearWheel', rw, REAR_AXLE),
):
    o = parts[name]
    pivot_at(o, pivot)
    o.name = name + 'Mesh'
    o.parent = parent

# Generated stand + key (the source has no separable articulated ones).
dark = material('StandMetal', (0.16, 0.18, 0.20), .85, .42)
bright = material('KeyMetal', (0.78, 0.81, 0.84), .95, .2)
fob = material('KeyFob', (0.85, 0.68, 0.22), .8, .3)
# Offsets below are authored in glTF space, then converted with G() minus LIFT.
prim_cyl('StandBar', .011, .13, G(0, -.065, -.03) - Vector((0, 0, LIFT)), dark, stand, (0.22, 0, 0))
prim_cube('StandFoot', (.026, .046, .012), G(0, -.128, -.055) - Vector((0, 0, LIFT)), dark, stand)
prim_cyl('KeyBarrel', .017, .014, (0, 0, 0), bright, key)   # cylinder axis -> glTF Z (sideways)
prim_cube('KeyBlade', (.007, .062, .005), G(0, 0, .036) - Vector((0, 0, LIFT)), bright, key)
prim_cube('KeyFob', (.030, .026, .009), G(0, 0, .074) - Vector((0, 0, LIFT)), fob, key)

# Keep textures visually identical but shrink them so the game slot stays small.
for img in bpy.data.images:
    if img.size[0] > 1024 or img.size[1] > 1024:
        img.scale(1024, 1024)

# ---------------------------------------------------------------- export ---
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    if o.type in {'MESH', 'EMPTY'}:
        o.select_set(True)
bpy.context.view_layer.objects.active = root
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True,
    export_yup=True, export_apply=False, export_animations=False,
    export_image_format='JPEG', export_jpeg_quality=85,
    export_texcoords=True, export_normals=True,
)

# ----------------------------------------------------------------- report --
print('\n=== RIG HIERARCHY (glTF +Y up, forward +X, wheel axle Z) ===')
def walk(o, d=0):
    print('  ' * d + o.name + '   rot: ' + {
        'BikeRoot': 'x=lean', 'FrontFork': 'y=steer', 'FrontWheel': 'z=spin',
        'RearWheel': 'z=spin', 'Kickstand': 'x=fold', 'IgnitionKey': 'y=turn'
    }.get(o.name, '-'))
    for c in sorted(o.children, key=lambda k: k.name):
        walk(c, d + 1)
walk(root)
for n in ('Chassis', 'FrontFork', 'FrontWheel', 'RearWheel'):
    print('tris', n, len(parts[n].data.polygons))
print('WROTE', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')
