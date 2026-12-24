import bpy, math, sys, os
H = os.path.dirname(os.path.abspath(__file__)); bpy.ops.wm.open_mainfile(filepath=H + '/tabletown.blend'); S = bpy.context.scene
G = {'a': ['plane', 'prop'], 'b': ['car_sedan', 'car_hatch', 'car_suv', 'car_van', 'bus', 'truck', 'lamppost', 'lantern', 'hvac', 'bulkhead', 'watertank', 'chimney', 'antenna', 'solar', 'dormer', 'sailboat', 'motorboat', 'barge'], 'c': ['tree_round', 'tree_tall', 'tree_round_bare', 'tree_tall_bare', 'tree_fir', 'tree_cypress', 'tree_palm'], 'd': ['mug', 'notebook', 'desklamp', 'lamphead', 'pencil']}[sys.argv[1]]
m = bpy.data.materials.new('m'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; p = N['Principled BSDF']; a = N.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; L.new(a.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .4
if sys.argv[1] == 'c':
    t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(H + '/../public/assets/leaves.png'); g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .4; u = N.new('ShaderNodeUVMap'); u.uv_map = 'UVMap'; L.new(u.outputs[0], t.inputs[0]); w = N.new('ShaderNodeUVMap'); w.uv_map = 'Part'; sx = N.new('ShaderNodeSeparateXYZ'); L.new(w.outputs[0], sx.inputs[0]); lt = N.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = .4; L.new(sx.outputs[0], lt.inputs[0]); mx = N.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'; L.new(t.outputs[1], g.inputs[0]); L.new(g.outputs[0], mx.inputs[0]); L.new(lt.outputs[0], mx.inputs[1]); L.new(mx.outputs[0], p.inputs['Alpha'])
x = 0; row = 0
for o in bpy.data.objects:
    if o.name not in G: o.hide_render = True; continue
for n in G:
    o = bpy.data.objects[n]; o.data.materials.clear(); o.data.materials.append(m); d = o.dimensions
    if sys.argv[1] == 'a': o.location = (0, .73 if n == 'prop' else 0, 0); continue
    if sys.argv[1] == 'b': o.rotation_euler.z = -.9
    r = max(d.x, d.y) * .62; x += r; o.location = (x, 0, 0 if n not in ('pencil', 'lamphead') else 8); x += r
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -.5 if sys.argv[1] == 'a' else 0)); S.world = bpy.data.worlds.new('w2'); S.world.use_nodes = True; S.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .65, .8, 1); S.world.node_tree.nodes['Background'].inputs[1].default_value = .7
l = bpy.data.lights.new('s', 'SUN'); l.energy = 3.5; l.angle = .05; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (.8, .2, .7); S.collection.objects.link(lo); c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); S.collection.objects.link(co); S.camera = co; c.type = 'ORTHO'; from mathutils import Vector
if sys.argv[1] == 'a': co.location = (3, -4, 2.6); t = Vector((0, 0, 0)); c.ortho_scale = 2.9
else: co.location = (x / 2 - 2, -40, 22 if sys.argv[1] != 'c' else 9); t = Vector((x / 2, 0, {'b': .6, 'c': .5, 'd': 14}[sys.argv[1]])); c.ortho_scale = x * 1.03
co.rotation_euler = (t - co.location).to_track_quat('-Z', 'Y').to_euler(); S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.render.resolution_x = 1500; S.render.resolution_y = 850 if sys.argv[1] in 'ad' else 420; S.view_settings.view_transform = 'AgX'; S.render.filepath = f'/tmp/tt/prev_{sys.argv[1]}.png'; bpy.ops.render.render(write_still=True)
