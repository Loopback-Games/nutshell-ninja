import bpy, sys, math, mathutils, collections
argv = sys.argv[sys.argv.index("--")+1:]
src, out = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = [o for o in bpy.context.scene.objects if o.type=='ARMATURE'][0]
mesh = [o for o in bpy.context.scene.objects if o.type=='MESH'][0]
# rest pose
arm.data.pose_position='REST'
bpy.context.view_layer.update()
ws=[mesh.matrix_world @ v.co for v in mesh.data.vertices]
mn=mathutils.Vector((min(w.x for w in ws),min(w.y for w in ws),min(w.z for w in ws)))
mx=mathutils.Vector((max(w.x for w in ws),max(w.y for w in ws),max(w.z for w in ws)))
print("BBOX min",tuple(round(c,3) for c in mn),"max",tuple(round(c,3) for c in mx))
for b in ["mixamorig:Hips","mixamorig:Head","mixamorig:LeftHand","mixamorig:LeftFoot"]:
    pb=arm.data.bones.get(b); 
    if pb: print("BONE",b,tuple(round(c,3) for c in arm.matrix_world @ pb.head_local))
hips = arm.matrix_world @ arm.data.bones["mixamorig:Hips"].head_local
# vertices behind the body: compare along Y (Blender forward -Y after glTF import)
groups={g.index:g.name for g in mesh.vertex_groups}
for axis,sign in [("y",1),("y",-1)]:
    hist=collections.Counter(); n=0
    for v,w in zip(mesh.data.vertices,ws):
        d=(w.y-hips.y)*sign
        if d>0.25*(mx.z-mn.z):
            n+=1
            if v.groups:
                g=max(v.groups,key=lambda g:g.weight); hist[groups[g.group]]+=1
    print("BEHIND",axis,sign,"verts",n,hist.most_common(6))
print("IMAGES",[(i.name,i.size[:]) for i in bpy.data.images])
print("ACTIONS",len(bpy.data.actions))
# render 3 views
arm.data.pose_position='POSE'
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.render.resolution_x=640; sc.render.resolution_y=640
world=bpy.data.worlds.new("w"); sc.world=world; world.use_nodes=True; world.node_tree.nodes["Background"].inputs[1].default_value=1.0
world.node_tree.nodes["Background"].inputs[0].default_value=(0.8,0.85,0.9,1)
sun=bpy.data.objects.new("sun",bpy.data.lights.new("sun","SUN")); sc.collection.objects.link(sun); sun.rotation_euler=(0.8,0.2,0.6); sun.data.energy=3
cam=bpy.data.objects.new("cam",bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera=cam
c=(mn+mx)/2; h=(mx.z-mn.z)
cam.data.type='ORTHO'; cam.data.ortho_scale=max(h,(mx.x-mn.x),(mx.y-mn.y))*1.15
for name,ang in [("front",0),("side",90),("back",180),("three_q",45)]:
    a=math.radians(ang); r=h*3
    cam.location=(c.x+r*math.sin(a), c.y-r*math.cos(a), c.z)
    d=c-cam.location; cam.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=f"{out}/{name}.png"; bpy.ops.render.render(write_still=True)
