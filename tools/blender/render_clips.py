"""Render a side-view contact sheet frame strip for every clip of a prepared character, so clip
sub-ranges can be chosen by eye. Frames go to OUTDIR/<clip>/NN_<seconds>.png; the caller tiles
them (see the montage step in the plan). Run headless:

    flatpak run org.blender.Blender -b --python /abs/tools/blender/render_clips.py -- \
        /abs/model.glb /abs/outdir [FRAMES]
"""

import math
import os
import sys

import bpy
import mathutils

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out = argv[0], argv[1]
frames = int(argv[2]) if len(argv) > 2 else 12

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
fps = scene.render.fps / scene.render.fps_base

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.color_type = "TEXTURE"
scene.display.shading.light = "STUDIO"
scene.render.resolution_x = 220
scene.render.resolution_y = 220
scene.render.film_transparent = False
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.6
# Side view: the character faces -Y, so look from +X toward -X with the face on the left.
cam.location = (3.0, 0.05, 0.55)
cam.rotation_euler = mathutils.Euler((math.pi / 2, 0, math.pi / 2))

arm.animation_data_create()
for action in sorted(bpy.data.actions, key=lambda a: a.name):
    arm.animation_data.action = action
    if hasattr(arm.animation_data, "action_slot") and action.slots:
        arm.animation_data.action_slot = action.slots[0]
    f0, f1 = action.frame_range
    d = os.path.join(out, action.name)
    os.makedirs(d, exist_ok=True)
    for k in range(frames):
        f = f0 + (f1 - f0) * k / max(1, frames - 1)
        scene.frame_set(int(f), subframe=f - int(f))
        # Root motion would walk the character out of frame: track the hips horizontally.
        hips = arm.matrix_world @ arm.pose.bones["mixamorig:Hips"].head
        cam.location.y = hips.y + 0.05
        scene.render.filepath = os.path.join(d, f"{k:02d}_{(f - f0) / fps:.2f}.png")
        bpy.ops.render.render(write_still=True)
    print(f"CLIP {action.name} frames={f0:.0f}-{f1:.0f} seconds={(f1 - f0) / fps:.2f}")
