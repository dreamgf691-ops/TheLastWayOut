"""Apply source Mixamo textures to the ORIGINAL rigged human, keeping all clips.

    blender --background --python tools/models/texture_human.py

The previous version re-exported the armature with renamed bones; that broke
the skin weights (characters rendered in a frozen T-pose). This version keeps
every original bone/weight/skin intact and only swaps the MATERIALS, writing
public/models/mixamoHumanTextured.glb.
"""
import bpy, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'public', 'models', 'mixamoHuman.glb')
TEX = '/tmp/opencode/texflat'  # flattened 1024px atlases (no alpha → fast JPEG export)
OUT = os.path.join(ROOT, 'public', 'models', 'mixamoHumanTextured.glb')
SKIN = 'middleage_lightskinned_male_diffuse2.jpg'
CLOTH = 'male_casualsuit03_diffuse.jpg'

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=SRC)

def img(name):
    p = os.path.join(TEX, name)
    return bpy.data.images.load(p, check_existing=True) if os.path.exists(p) else None

def material(name, diffuse, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    texnode = m.node_tree.nodes.new('ShaderNodeTexImage')
    im = img(diffuse)
    if im: texnode.image = im
    m.node_tree.links.new(texnode.outputs['Color'], bsdf.inputs['Base Color'])
    return m

skin = material('HumanSkin', SKIN, .72)
cloth = material('HumanCloth', CLOTH, .85)
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.data.materials: continue
    old = o.data.materials[0]
    key = 'Joints' if old and 'Joints' in old.name else 'Surface'
    o.data.materials.clear()
    o.data.materials.append(skin if key == 'Joints' else cloth)
    print('TEXTURED', o.name, '->', key)

for im in bpy.data.images:
    if im.size[0] > 1024 or im.size[1] > 1024:
        im.scale(1024, 1024)

bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects: o.select_set(True)
bpy.context.view_layer.objects.active = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True, export_yup=True,
    export_apply=False, export_animations=True, export_skins=True,
    export_image_format='JPEG', export_jpeg_quality=88,

    export_texcoords=True, export_normals=True,
)
print('WROTE', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')
