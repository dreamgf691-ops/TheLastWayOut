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

# Blender's glTF exporter writes animation tracks WITH the colon
# (mixamorig:Hips) but strips it from bone node names in some versions. The
# runtime mixer then cannot bind tracks -> characters stuck in a T-pose.
# Strip the colon from every bone name so tracks and bones match.
for o in bpy.data.objects:
    if o.type == 'ARMATURE':
        for bone in o.data.bones:
            if ':' in bone.name:
                bone.name = bone.name.replace(':', '')
        print('BONES RENAMED', o.name, len(o.data.bones))

# The source Mixamo export puts the hips ~104 cm behind the origin. That makes
# every instance rotate around a point far from its feet and sends characters
# flying off when the world LOD system queries their bounds. Recenter the rig:
# move the hips bone so the character stands on the origin, and bake the offset
# into the skin/animation by shifting the whole armature's object transform.
arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
if arm:
    arm.data.pose_position = 'REST'
    from mathutils import Vector
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], w[i]); mx[i] = max(mx[i], w[i])
    centre = (mn + mx) * 0.5
    for o in bpy.data.objects:
        if o.type in {'ARMATURE', 'MESH'}:
            o.location.x -= centre.x
            o.location.y -= centre.y
            o.location.z -= mn.z
    print('RECENTERED', 'centre', [round(v, 3) for v in centre], 'minZ', round(mn.z, 3))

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
