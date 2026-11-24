"""Convert the added character GLTFs into game GLBs with our 15 animation clips.

    blender --background --python tools/models/convert_characters.py

Sources: models/characters/<name>/scene.gltf (extracted from the root ZIPs).
Outputs: public/models/characters/<name>.glb, feet on y=0, 1.72 m tall.
"""
import bpy, os, json, subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BASE = os.path.join(ROOT, 'models', 'characters')
OUT = os.path.join(ROOT, 'public', 'models', 'characters')
CLIPS = os.path.join(ROOT, 'public', 'models', 'mixamoHuman.glb')
os.makedirs(OUT, exist_ok=True)

bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=CLIPS)
meta = [(a.name, a.frame_range[:]) for a in bpy.data.actions]
def snap(a):
    out=[]
    for fc in a.fcurves:
        q=fc.data_path.split('"');bone=q[1].replace('mixamorig:','') if len(q)>1 else ''
        out.append((bone, fc.data_path.split('.')[-1], fc.array_index, [(k.co.x,k.co.y) for k in fc.keyframe_points]))
    return out
snaps={n:snap(bpy.data.actions[n]) for n,_ in meta}

def reset():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)

def retarget(arm):
    import re
    def norm(n): return re.sub(r'^mixamorig\d*:', '', n)
    bones={norm(b.name):b.name for b in arm.data.bones}
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    made=[]
    for name,(f0,f1) in meta:
        a=bpy.data.actions.new(name)
        for bone,path,idx,keys in snaps[name]:
            target=bones.get(bone) or bones.get('mixamorig:'+bone)
            if not target: continue
            fc=a.fcurves.new('pose.bones["%s"].%s'%(target,path), index=idx)
            for idx,(t,v) in enumerate(keys):
                if len(keys)>40 and idx%3 and idx!=len(keys)-1: continue
                fc.keyframe_points.insert(t,v).interpolation='LINEAR'
        made.append(a)
    # NLA strips so the glTF exporter writes the clips
    if not arm.animation_data: arm.animation_data_create()
    ad=arm.animation_data;ad.action=None
    for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
    for a in made:
        if not a.name.startswith(('idle','walk','run','talk','angry','drink','fall','trip','crouch','stand','dance','sit')): continue
        tr=ad.nla_tracks.new();tr.name=a.name
        s=tr.strips.new(a.name,0,a)
        s.action_frame_start=int(a.frame_range[0]);s.action_frame_end=int(a.frame_range[1])
    print('  retargeted',len(ad.nla_tracks),'clips')

for name in sorted(os.listdir(BASE)):
    path=os.path.join(BASE,name,'scene.gltf')
    if not os.path.exists(path):continue
    out=os.path.join(OUT,name+'.glb')
    if os.path.exists(out) and os.path.getsize(out)>1000:
        print('SKIP existing',name);continue
    print('CONVERT',name)
    reset()
    bpy.ops.import_scene.gltf(filepath=path)
    arm=next((o for o in bpy.data.objects if o.type=='ARMATURE'),None)
    meshes=[o for o in bpy.data.objects if o.type=='MESH']
    if not arm: print('  SKIP no armature');continue
    retarget(arm)
    # normalize size using vertex bounds
    from mathutils import Vector
    bpy.context.view_layer.update()
    mn=Vector((1e9,)*3);mx=Vector((-1e9,)*3)
    for o in meshes:
        for c in o.bound_box:
            w=o.matrix_world@Vector(c)
            for i in range(3):mn[i]=min(mn[i],w[i]);mx[i]=max(mx[i],w[i])
    h=mx.z-mn.z;k=1.72/h if h>0.1 else 1
    cx,cy=(mn.x+mx.x)/2,(mn.y+mx.y)/2
    for o in meshes:
        for v in o.data.vertices:
            v.co.x=(v.co.x-cx)*k;v.co.y=(v.co.y-cy)*k;v.co.z=(v.co.z-mn.z)*k
    arm.scale=(k,k,k);arm.location=(0,0,0)
    # Decimate heavy meshes (nawaz has ~100k verts) while keeping silhouettes.
    for o in meshes:
        n = len(o.data.polygons)
        if n > 12000:
            mod = o.modifiers.new('Decimate', 'DECIMATE'); mod.ratio = 0.42
            bpy.context.view_layer.objects.active = o
            try: bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception: pass
            print('  decimated', o.name, n, '->', len(o.data.polygons))
    for im in bpy.data.images:
        if im.size[0]>256 or im.size[1]>256:im.scale(256,256)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects:o.select_set(True)
    bpy.context.view_layer.objects.active=arm
    bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,
        export_yup=True,export_apply=False,export_animations=True,export_skins=True,
        export_image_format='JPEG',export_jpeg_quality=72,export_texcoords=True,export_normals=True)
    print('  WROTE',name,round(os.path.getsize(out)/1e6,2),'MB')
    try:subprocess.run(['node',os.path.join(ROOT,'tools','models','normalize_glb.mjs'),out],check=True,capture_output=True)
    except Exception as e:print('  NORMALIZE FAIL',e)
