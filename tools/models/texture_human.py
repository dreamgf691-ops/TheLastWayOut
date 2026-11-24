"""Apply the source Mixamo texture set to the rigged human, keeping all clips.

    blender --background --python tools/models/texture_human.py

Input : public/models/mixamoHuman.glb  +  models/human/textures/*.png
Output: public/models/mixamoHumanTextured.glb  (Y-up GLB, skinned + animated)
"""
import bpy, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'public', 'models', 'mixamoHuman.glb')
TEX = os.path.join(ROOT, 'models', 'human', 'textures')
OUT = os.path.join(ROOT, 'public', 'models', 'mixamoHumanTextured.glb')

SKIN = 'middleage_lightskinned_male_diffuse2.png'
SKIN_N = 'male_casualsuit03_normal.png'
CLOTH = 'male_casualsuit03_diffuse.png'
CLOTH_N = 'male_casualsuit03_normal.png'
HAIR = 'short02_diffuse.png'

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=SRC)

def image(name):
    p = os.path.join(TEX, name)
    if not os.path.exists(p):
        print('MISSING TEXTURE', p); return None
    im = bpy.data.images.load(p, check_existing=True)
    return im

def build_material(name, diffuse, normal=None, rough=.78, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    d = image(diffuse)
    if d:
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = d; n.label = 'diffuse'
        nt.links.new(n.outputs['Color'], bsdf.inputs['Base Color'])
    if normal:
        nm = image(normal)
        if nm:
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = nm; t.label = 'normal'
            t.image.colorspace_settings.name = 'Non-Color'
            nn = nt.nodes.new('ShaderNodeNormalMap'); nn.inputs['Strength'].default_value = .6
            nt.links.new(t.outputs['Color'], nn.inputs['Color'])
            nt.links.new(nn.outputs['Normal'], bsdf.inputs['Normal'])
    return m

mats = {
    'Beta_Joints': build_material('HumanSkin', SKIN, SKIN_N, rough=.72),
    'Beta_Surface': build_material('HumanCloth', CLOTH, CLOTH_N, rough=.85)
}
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.data.materials:
        continue
    old = o.data.materials[0]
    key = 'Beta_Joints' if old and 'Joints' in old.name else 'Beta_Surface'
    o.data.materials.clear()
    o.data.materials.append(mats[key])
    print('TEXTURED', o.name, '->', key)

# Keep the texture payload small enough for a game slot.
for im in bpy.data.images:
    if im.size[0] > 1024 or im.size[1] > 1024:
        im.scale(1024, 1024)

bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True,
    export_yup=True, export_apply=False, export_animations=True,
    export_image_format='JPEG', export_jpeg_quality=88,
    export_texcoords=True, export_normals=True, export_skins=True,
)
print('WROTE', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')
print('ACTIONS', [a.name for a in bpy.data.actions])
