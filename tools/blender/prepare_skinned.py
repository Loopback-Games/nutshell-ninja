"""Prepare a rigged Tripo character for the game: tidy clip names, optionally rig its tail with
its own bone chain, limit skin weights, shrink the texture, and export one GLB.

Run headless (absolute paths; the Blender flatpak cannot see /tmp):

    flatpak run org.blender.Blender -b --python /abs/tools/blender/prepare_skinned.py -- \
        /abs/IN.glb /abs/OUT.glb [--tail hazel]

Transforms are never applied: the skin binding and the clips depend on the rest pose.
"""

import sys

import bpy
import mathutils

argv = sys.argv[sys.argv.index("--") + 1 :]
src, dst = argv[0], argv[1]
tail_preset = argv[argv.index("--tail") + 1] if "--tail" in argv else None
TEXTURE_SIZE = 2048
JPEG_QUALITY = 88
MAX_WEIGHTS = 4

# Tail centerlines, in Blender world space (character faces -Y, up is +Z, height 1.0), fitted by
# plotting the side profile of the rest pose. root -> tip. See tools/blender/inspect_model.py.
TAILS = {
    "hazel": {
        "polyline": [
            (0.0, -0.07, 0.40),
            (0.0, 0.03, 0.55),
            (0.0, 0.08, 0.72),
            (0.0, 0.17, 0.80),
            (0.0, 0.28, 0.74),
            (0.0, 0.31, 0.60),
        ],
        # A vertex is tail if it sits behind the back, except the back of the skull.
        "is_tail": lambda w: w.y > -0.07 and not (w.z > 0.62 and w.y < -0.03),
        "parent": "mixamorig:Hips",
        # Along the first part of the chain, blend toward the hips so the root has no seam.
        "root_blend": 0.12,
    }
}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")

# 1. Clip names: "run.001" -> "run".
for action in bpy.data.actions:
    if action.name.endswith(".001"):
        action.name = action.name[: -len(".001")]

# 2. Tail chain.
tail_verts = 0
if tail_preset:
    cfg = TAILS[tail_preset]
    pts = [mathutils.Vector(p) for p in cfg["polyline"]]
    inv = arm.matrix_world.inverted()
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    parent = arm.data.edit_bones[cfg["parent"]]
    names = []
    for i in range(len(pts) - 1):
        eb = arm.data.edit_bones.new(f"tail_{i + 1:02d}")
        eb.head = inv @ pts[i]
        eb.tail = inv @ pts[i + 1]
        eb.parent = parent
        eb.use_connect = i > 0
        eb.use_deform = True
        parent = eb
        names.append(eb.name)
    bpy.ops.object.mode_set(mode="OBJECT")

    seg_len = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    total = sum(seg_len)
    groups = {n: mesh.vertex_groups.get(n) or mesh.vertex_groups.new(name=n) for n in names}
    hips_group = mesh.vertex_groups.get(cfg["parent"]) or mesh.vertex_groups.new(name=cfg["parent"])
    mw = mesh.matrix_world
    for v in mesh.data.vertices:
        w = mw @ v.co
        if not cfg["is_tail"](w):
            continue
        tail_verts += 1
        # Nearest segment, and how far along the whole chain that point is.
        best = None
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            ab = b - a
            t = max(0.0, min(1.0, (w - a).dot(ab) / ab.length_squared))
            d = (a + ab * t - w).length
            if best is None or d < best[0]:
                best = (d, i, t)
        _, i, t = best
        along = (sum(seg_len[:i]) + seg_len[i] * t) / total
        for g in v.groups[:]:
            mesh.vertex_groups[g.group].remove([v.index])
        # Split between this bone and the next by position along the segment.
        here, nxt = names[i], names[min(i + 1, len(names) - 1)]
        k = max(0.0, t - 0.5) if nxt != here else 0.0
        weights = {here: 1.0 - k}
        if k > 0:
            weights[nxt] = weights.get(nxt, 0.0) + k
        if along < cfg["root_blend"]:
            h = 1.0 - along / cfg["root_blend"]
            weights = {n: x * (1.0 - h) for n, x in weights.items()}
            hips_group.add([v.index], h, "REPLACE")
        for n, x in weights.items():
            if x > 0:
                groups[n].add([v.index], x, "REPLACE")

# 3. Skin weights: at most MAX_WEIGHTS per vertex, normalized.
bpy.context.view_layer.objects.active = mesh
mesh.select_set(True)
bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=MAX_WEIGHTS)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
max_w = max((len([g for g in v.groups if g.weight > 0]) for v in mesh.data.vertices), default=0)

# 4. Texture size.
for img in bpy.data.images:
    if img.size[0] > TEXTURE_SIZE:
        img.scale(TEXTURE_SIZE, TEXTURE_SIZE)

tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)

# 5. Export every action as its own clip.
bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format="GLB",
    export_image_format="JPEG",
    export_jpeg_quality=JPEG_QUALITY,
    export_animation_mode="ACTIONS",
    export_apply=False,
)
print(
    f"PREP tris={tris} actions={len(bpy.data.actions)} tailVerts={tail_verts} maxWeights={max_w}"
)
