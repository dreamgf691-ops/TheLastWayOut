"""Bake the added conversation clips into one small clips-only GLB.
    blender -b -P tools/models/talk_clips.py
Reads models/human/animations/{Talking*,Sitting Talking,Cheering While Sitting}.fbx
(Mixamo, 65 bones, same skeleton as every cast body) and writes
public/models/talkClips.glb with clips: talk1..talk5, sit_talk, cheer_sit.
At runtime glbHuman.js renames the track prefix (mixamorigN) to match each body.
Keeps rotation tracks plus root translation, samples every 2nd frame.
"""
import bpy, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'models', 'human', 'animations')
OUT = os.path.join(ROOT, 'public', 'models', 'talkClips.glb')
CLIPS = [  # (file stem, clip name, max source frames)
    ('Talking', 'talk1', 0), ('Talking(1)', 'talk2', 0), ('Talking(2)', 'talk3', 0),
    ('Talking(3)', 'talk4', 0), ('Talking(4)', 'talk5', 0),
    ('Sitting Talking', 'sit_talk', 360), ('Cheering While Sitting', 'cheer_sit', 0),
]

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)

base = None
for i, (stem, name, limit) in enumerate(CLIPS):
    path = os.path.join(SRC, stem + '.fbx')
    if not os.path.exists(path) or os.path.getsize(path) < 1000:
        print('SKIP', stem)
        continue
    before_objs, before_act = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=path)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    acts = [a for a in bpy.data.actions if a not in before_act]
    if not acts:
        continue
    act = acts[0]
    act.name = name
    for fc in list(act.fcurves):  # bones only rotate; keep Hips translation
        p = fc.data_path
        if p.endswith('scale') or (p.endswith('location') and 'Hips' not in p):
            act.fcurves.remove(fc)
    if limit:
        for fc in act.fcurves:
            kp = fc.keyframe_points
            for idx in range(len(kp) - 1, -1, -1):
                if kp[idx].co.x > limit:
                    kp.remove(kp[idx])
    if base is None:
        base = next(o for o in new_objs if o.type == 'ARMATURE')
        for o in new_objs:  # clips only: no mesh
            if o.type == 'MESH':
                bpy.data.objects.remove(o, do_unlink=True)
    else:
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
    print('CLIP', name, [round(x) for x in act.frame_range])

ad = base.animation_data_create()
ad.action = None
for a in [a for a in bpy.data.actions if a.name in {c[1] for c in CLIPS}]:
    tr = ad.nla_tracks.new()
    tr.name = a.name
    s = tr.strips.new(a.name, int(a.frame_range[0]), a)
    s.action_frame_start, s.action_frame_end = a.frame_range
bpy.ops.object.select_all(action='DESELECT')
base.select_set(True)
bpy.context.view_layer.objects.active = base
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True, export_animations=True,
    export_nla_strips=True, export_force_sampling=True, export_frame_step=2,
    export_skins=True, export_apply=False)
print('WROTE', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')
