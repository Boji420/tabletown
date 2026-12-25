"""Builds every 3D model and facade tile for Tabletown in Blender.
   pip install bpy pillow numpy   then   python models/build.py [models|tiles|leaves]
   Blender is Z-up; things that drive or fly face -Y (cars) or +Y (plane)."""
import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Matrix, Vector, noise
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets'); os.makedirs(OUT, exist_ok=True)
TMP = '/tmp/tt'; os.makedirs(TMP, exist_ok=True)
MATTE, PAINT, GLASS, HEAD, TAIL, METAL, RUBBER, BULB, LEAF = range(9)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.render.dither_intensity = 0
def lin(h): return [((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))]
T = Matrix.Translation
def R(a, ax): return Matrix.Rotation(a, 4, ax)

class Model:
    def __init__(s, name): s.name, s.v, s.f, s.c, s.p, s.uv = name, [], [], [], [], []
    def bm(s, b, col, part=MATTE, m=Matrix(), uv=None):
        col = lin(col) if isinstance(col, str) else col; n = len(s.v); b.verts.index_update()
        s.v += [m @ v.co for v in b.verts]; flip = m.determinant() < 0
        for f in b.faces:
            ix = [n + v.index for v in f.verts]; s.f.append(ix[::-1] if flip else ix); s.c.append(col(f) if callable(col) else col); s.p.append(part); s.uv.append([(0, 0)] * len(ix))
        b.free(); return s
    def box(s, size, at=(0, 0, 0), col='#888888', part=MATTE, bevel=0, seg=1, rot=None, taper=1, tx=1):
        b = bmesh.new(); bmesh.ops.create_cube(b, size=1)
        for v in b.verts:
            k = taper if v.co.z > 0 else 1; kx = tx if v.co.z > 0 else 1; v.co = Vector((v.co.x * size[0] * kx, v.co.y * size[1] * k, v.co.z * size[2]))
        if bevel: bmesh.ops.bevel(b, geom=b.edges[:], offset=bevel, segments=seg, affect='EDGES', profile=.5)
        return s.bm(b, col, part, T(at) @ (rot or Matrix()))
    def cyl(s, r1, r2, h, at=(0, 0, 0), col='#888888', part=MATTE, seg=12, axis='Z', caps=True, bevel=0, rot=None):
        b = bmesh.new(); bmesh.ops.create_cone(b, cap_ends=caps, segments=seg, radius1=r1, radius2=r2, depth=h)
        if bevel: bmesh.ops.bevel(b, geom=[e for e in b.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6], offset=bevel, segments=2, affect='EDGES')
        m = {'Z': Matrix(), 'X': R(math.pi / 2, 'Y'), 'Y': R(-math.pi / 2, 'X')}[axis]; return s.bm(b, col, part, T(at) @ (rot or Matrix()) @ m)
    def rod(s, a, b, r, col, part=MATTE, seg=6, r2=None):
        a, b = Vector(a), Vector(b); d = b - a; q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4(); return s.cyl(r, r if r2 is None else r2, d.length, (a + b) / 2, col, part, seg, rot=q)
    def ball(s, r, at, col, part=MATTE, u=12, v=8, sc=(1, 1, 1)):
        b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=u, v_segments=v, radius=r); return s.bm(b, col, part, T(at) @ Matrix.Diagonal((*sc, 1)))
    def loft(s, rings, col, part=MATTE, caps=True, m=Matrix()):
        b = bmesh.new(); V = [[b.verts.new(p) for p in r] for r in rings]; n = len(rings[0])
        for i in range(len(V) - 1):
            for j in range(n): b.faces.new((V[i][j], V[i][(j + 1) % n], V[i + 1][(j + 1) % n], V[i + 1][j]))
        if caps: b.faces.new(V[0][::-1]); b.faces.new(V[-1])
        bmesh.ops.recalc_face_normals(b, faces=b.faces); return s.bm(b, col, part, m)
    def lathe(s, prof, col, part=MATTE, seg=32, m=Matrix()):
        b = bmesh.new(); V = [[b.verts.new((r * math.cos(a * math.tau / seg), r * math.sin(a * math.tau / seg), z)) for a in range(seg)] if r > 1e-5 else [b.verts.new((0, 0, z))] for r, z in prof]
        for A, B in zip(V, V[1:]):
            for j in range(seg):
                k = (j + 1) % seg; q = [A[j % len(A)], A[k % len(A)], B[k % len(B)], B[j % len(B)]]; u = list(dict.fromkeys(q))
                if len(u) > 2: b.faces.new(u)
        return s.bm(b, col, part, m)
    def card(s, at, n, up, w, h, tile, shade, part=LEAF):
        at, n = Vector(at), Vector(n).normalized(); x = Vector(up).cross(n); x = x.normalized() if x.length > .01 else Vector((1, 0, 0)); y = n.cross(x); k = len(s.v)
        s.v += [at - x * w / 2, at + x * w / 2, at + x * w / 2 + y * h, at - x * w / 2 + y * h]; s.f.append([k, k + 1, k + 2, k + 3]); s.c.append([shade] * 3); s.p.append(part)
        tx, ty = tile % 2 * .5, tile // 2 * .5; s.uv.append([(tx, ty), (tx + .5, ty), (tx + .5, ty + .5), (tx, ty + .5)])
    def done(s, scale=1, ao=True, angle=35, dist=None):
        me = bpy.data.meshes.new(s.name); me.from_pydata([v * scale for v in s.v], [], s.f); me.validate(); me.update()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle))
        o = bpy.data.objects.new(s.name, me); S.collection.objects.link(o); A = None
        if ao:
            a = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = a; mt = bpy.data.materials.new('ao'); me.materials.append(mt)
            if not S.world: S.world = bpy.data.worlds.new('w')
            S.world.light_settings.distance = dist or max(o.dimensions) * .35; S.cycles.samples = 48; S.render.bake.target = 'VERTEX_COLORS'
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO')
            A = np.zeros(len(me.loops) * 4, np.float32); me.color_attributes['AO'].data.foreach_get('color', A); A = A.reshape(-1, 4)[:, 0]
        c = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); u, w = me.uv_layers.new(name='UVMap'), me.uv_layers.new(name='Part'); C = np.ones((len(me.loops), 4), np.float32)
        for p in me.polygons:
            for k, l in enumerate(p.loop_indices):
                C[l, :3] = np.array(s.c[p.index]) * (1 if A is None else .3 + .7 * float(A[l])); u.data[l].uv = s.uv[p.index][k]; w.data[l].uv = (s.p[p.index] / 16, 0)
        c.data.foreach_set('color', C.ravel())
        if ao: me.color_attributes.remove(me.color_attributes['AO'])
        me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = 0; me.calc_loop_triangles(); print(f'  {s.name}: {len(me.loop_triangles)} tris'); return o

DARK, GLS, CHR = '#141516', '#10161b', '#b9bcc0'
def wheels(m, xs, ys, r, w=.2, seg=10):
    for x in xs:
        for y in ys:
            sx = 1 if x > 0 else -1; m.cyl(r, r, w, (x, y, r), DARK, RUBBER, seg, 'X'); m.cyl(r * .6, r * .52, .04, (x + sx * (w / 2 + .01), y, r), '#a7abb0', METAL, 8, 'X')
def car(name, L, W, H, belt, prof, cab, rear_glass=.25):
    """prof: (y, z_top, width factor) along the body, front first; cab: y of windscreen base, roof front, roof rear, rear base"""
    m = Model(name); h = W / 2; rings = []
    for y, z, k in prof:
        w = h * k; rings.append([(-w * .93, y, .2), (-w, y, .42), (-w * 1.0, y, z * .78), (-w * .93, y, z * .95), (-w * .72, y, z), (w * .72, y, z), (w * .93, y, z * .95), (w, y, z * .78), (w, y, .42), (w * .93, y, .2)])
    m.loft(rings, '#ffffff', PAINT); a, b, c, d = cab; zb = belt - .06; hw, tw = h * .9, h * .72; roof = H - .05
    ring = lambda y, z, w: [(-w, y, z), (w, y, z)]
    g = bmesh.new(); V = [g.verts.new(p) for p in ring(a, zb, hw) + ring(d, zb, hw)[::-1] + ring(b, roof, tw) + ring(c, roof, tw)[::-1]]
    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)): g.faces.new([V[i] for i in f])
    bmesh.ops.recalc_face_normals(g, faces=g.faces); m.bm(g, GLS, GLASS)
    m.box((tw * 2 + .05, abs(c - b) + .12, .07), (0, (b + c) / 2, H - .035), '#ffffff', PAINT, .03)
    for x in (-1, 1):
        for p, q in (((a, zb), (b, roof)), ((d, zb), (c, roof)), (((a + d) / 2 + .1, zb), ((b + c) / 2 + .1, roof))): m.rod((x * hw * 1.0, p[0], p[1]), (x * tw * 1.02, q[0], q[1]), .042, '#ffffff', PAINT, 4)
        m.box((.18, .1, .1), (x * (h + .07), a + .28, belt + .06), '#ffffff', PAINT)
        f, r = prof[0][0], prof[-1][0]; m.box((.38, .1, .13), (x * h * .66, f + .0, .62), '#f4f3ea', HEAD); m.box((.34, .08, .13), (x * h * .7, r - .0, .74), '#8c1410', TAIL)
    m.box((W * .55, .06, .16), (0, prof[0][0] - .01, .48), DARK, RUBBER); m.box((W * .92, L * .96, .14), (0, 0, .24), DARK, RUBBER)
    wheels(m, (-h + .06, h - .06), (prof[0][0] + .85, prof[-1][0] - .8), .32); return m.done(.1)
def cars():
    car('car_sedan', 4.5, 1.82, 1.44, .92, [(-2.25, .62, .84), (-2.12, .74, .95), (-1.0, .92, 1), (.2, .95, 1), (1.5, .98, 1), (2.15, .94, .95), (2.25, .78, .88)], (-1.02, -.32, .85, 1.62))
    car('car_hatch', 3.9, 1.76, 1.5, .95, [(-1.95, .64, .86), (-1.8, .78, .96), (-.95, .95, 1), (.4, .98, 1), (1.75, 1.0, .97), (1.95, .82, .92)], (-1.0, -.3, 1.45, 1.9))
    car('car_suv', 4.6, 1.92, 1.74, 1.08, [(-2.3, .76, .9), (-2.15, .94, .97), (-1.1, 1.08, 1), (.4, 1.1, 1), (2.1, 1.12, .98), (2.3, .9, .94)], (-1.12, -.45, 1.75, 2.24))
    m = Model('car_van'); m.box((1.95, 5.2, 1.9), (0, .1, 1.25), '#ffffff', PAINT, .14, 2, taper=.93); m.box((1.7, .1, .62), (0, -2.42, 1.72), GLS, GLASS, rot=R(-.12, 'X'))
    for x in (-1, 1): m.box((.03, .9, .5), (x * .975, -1.75, 1.66), GLS, GLASS); m.box((.36, .08, .2), (x * .72, -2.5, .78), '#f4f3ea', HEAD); m.box((.14, .08, .4), (x * .84, 2.7, 1.1), '#8c1410', TAIL)
    m.box((1.9, 5.1, .2), (0, .1, .32), DARK, RUBBER); wheels(m, (-.88, .88), (-1.65, 1.75), .35, .22); m.done(.1)
    m = Model('bus'); m.box((2.5, 11.6, 2.75), (0, 0, 1.78), '#ffffff', PAINT, .16, 2); m.box((2.3, .08, 1.35), (0, -5.79, 2.05), GLS, GLASS); m.box((1.9, .08, .9), (0, 5.79, 2.2), GLS, GLASS); m.box((1.9, .06, .28), (0, -5.82, 2.92), '#d99a2b', HEAD)
    for x in (-1, 1):
        for i in range(7): m.box((.04, 1.42, 1.02), (x * 1.25, -4.65 + i * 1.55, 2.12), GLS, GLASS)
        m.box((.4, .08, .2), (x * .9, -5.82, .82), '#f4f3ea', HEAD); m.box((.2, .08, .5), (x * 1.08, 5.82, 1.1), '#8c1410', TAIL)
    m.box((2, 4.2, .26), (0, .8, 3.24), '#cfcfca', MATTE, .05); m.box((2.4, 11.4, .2), (0, 0, .42), DARK, RUBBER); wheels(m, (-1.14, 1.14), (-3.4, 3.2), .48, .26); m.done(.1)
    m = Model('truck'); m.box((2.4, 1.9, 2.3), (0, -2.9, 1.65), '#ffffff', PAINT, .14, 2, taper=.9); m.box((2.1, .08, .85), (0, -3.82, 2.1), GLS, GLASS, rot=R(-.08, 'X')); m.box((2.5, 5.3, 2.6), (0, .95, 2.15), '#d8d6cf', MATTE, .04); m.box((2.1, 7.4, .3), (0, -.1, .62), DARK, RUBBER)
    for x in (-1, 1): m.box((.4, .08, .2), (x * .85, -3.86, .85), '#f4f3ea', HEAD); m.box((.3, .06, .16), (x * .95, 3.63, .75), '#8c1410', TAIL); m.box((.03, .85, .7), (x * 1.18, -2.95, 2.1), GLS, GLASS)
    wheels(m, (-1.08, 1.08), (-2.9, 2.2), .47, .28); m.done(.1)

def boats():
    def hull(m, L, W, D, col, deck):
        rings = []
        for i in range(9):
            t = i / 8; y = (t - .5) * L; k = math.sin(min(1, (t + .02) * 1.35) * math.pi / 2) ** .8 if t < .75 else 1 - (t - .75) * .5; w = W / 2 * max(k, .03); z = D * (1.18 - .25 * t); rings.append([(-w, y, z), (-w * .82, y, D * .4), (0, y, -.35), (w * .82, y, D * .4), (w, y, z)])
        m.loft(rings, col, PAINT); m.loft([[(r[0][0] * .9, r[0][1] * .97, r[0][2] - .12), (r[4][0] * .9, r[0][1] * .97, r[0][2] - .12), (r[4][0] * .9, r[0][1] * .97, r[0][2] + .02), (r[0][0] * .9, r[0][1] * .97, r[0][2] + .02)] for r in rings], deck, MATTE)
    m = Model('sailboat'); hull(m, 9, 2.8, 1, '#ffffff', '#b98d5b'); m.box((1.5, 2.6, .55), (0, -.4, 1.28), '#f0eee8', MATTE, .12, 2); m.box((1.54, 1.6, .16), (0, -.4, 1.34), GLS, GLASS); m.rod((0, -.7, 1), (0, -.7, 11.5), .07, CHR, METAL, 6); m.rod((0, -.7, 2.2), (0, 3.6, 2.1), .07, CHR, METAL, 6)
    b = bmesh.new(); n = 7; G = [[b.verts.new((.45 * math.sin(math.pi * v / n) * (1 - u / n), -.62 + (4.1 * v / n) * (1 - u / n), 2.35 + 8.6 * u / n)) for v in range(n + 1)] for u in range(n + 1)]
    for u in range(n):
        for v in range(n): b.faces.new((G[u][v], G[u][v + 1], G[u + 1][v + 1], G[u + 1][v]))
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=.001); m.bm(b, '#f6f2e6'); b = bmesh.new(); b.faces.new([b.verts.new(p) for p in ((0, -4.2, 1.4), (.3, -1.1, 1.9), (0, -.85, 9.4))]); m.bm(b, '#f6f2e6'); m.done(.1)
    m = Model('motorboat'); hull(m, 7.5, 2.6, 1.05, '#ffffff', '#d9cfba'); m.box((1.7, 1.9, .95), (0, -.3, 1.5), '#f3f1ec', MATTE, .1, 2, taper=.72); m.box((1.72, 1.55, .42), (0, -.3, 1.6), GLS, GLASS, taper=.85); m.box((1.5, .6, .35), (0, 2, 1.2), '#7d5a3a', MATTE, .08); m.box((.5, .5, .9), (0, 3.6, 1), DARK, RUBBER, .1); m.done(.1)
    m = Model('barge'); m.loft([[(-w, y, 1.9), (-w * .9, y, .1), (w * .9, y, .1), (w, y, 1.9)] for y, w in ((-19, .5), (-17, 2.0), (-14.5, 2.6), (17, 2.6), (19, 2.2))], '#ffffff', PAINT); m.box((4.3, 24, .5), (0, -1.5, 2.05), '#6f6a60', MATTE, .1)
    for i in range(6): m.box((3.9, 3.4, .28), (0, -11.4 + i * 4, 2.42), '#8d8778', MATTE, .1)
    m.box((3.8, 5, 2.2), (0, 14, 2.9), '#efece4', MATTE, .12, 2); m.box((3.84, 4.2, .7), (0, 14, 3.3), GLS, GLASS); m.box((4.2, 5.4, .16), (0, 14, 4.05), '#8a3a2c', MATTE); m.done(.1)

def street():
    m = Model('lamppost'); g = '#2d3134'; m.lathe([(0, 0), (.17, 0), (.17, .25), (.11, .45), (.08, .6), (.065, 5.9), (0, 5.9)], g, METAL, 8)
    pts = [(0, 0, 5.8), (0, -.15, 6.15), (0, -.55, 6.35), (0, -1.1, 6.38)]; [m.rod(a, b, .05, g, METAL, 6) for a, b in zip(pts, pts[1:])]; m.box((.34, .95, .13), (0, -1.55, 6.36), g, METAL, .05); m.box((.26, .7, .05), (0, -1.55, 6.27), '#fff3da', BULB); m.done(.1)
    m = Model('lantern'); g = '#1f2622'; m.lathe([(0, 0), (.24, 0), (.24, .3), (.14, .5), (.1, .9), (.075, 1.2), (.06, 3.1), (.12, 3.2), (.05, 3.3), (0, 3.3)], g, METAL, 8); m.cyl(.14, .24, .55, (0, 0, 3.6), '#fff0d0', BULB, 6); m.cyl(.3, .05, .26, (0, 0, 4.0), g, METAL, 6); m.ball(.05, (0, 0, 4.17), g, METAL, 6, 4)
    for i in range(6): a = i * math.tau / 6; m.rod((.14 * math.cos(a), .14 * math.sin(a), 3.32), (.25 * math.cos(a), .25 * math.sin(a), 3.88), .018, g, METAL, 3)
    m.done(.1)
    m = Model('hvac'); m.box((2.2, 1.5, 1.15), (0, 0, .72), '#b5b8b8', MATTE, .05); m.box((2.3, 1.6, .15), (0, 0, .1), '#6d6f70'); m.cyl(.52, .52, .1, (-.5, 0, 1.33), '#55585a', METAL, 12); m.cyl(.52, .52, .1, (.55, 0, 1.33), '#55585a', METAL, 12)
    for x in (-.5, .55): [m.box((.9, .1, .03), (x, 0, 1.4), '#2b2d2e', RUBBER, rot=R(a, 'Z')) for a in (.3, 1.87)]
    for i in range(5): m.box((1.9, .03, .06), (0, -.76, .4 + i * .16), '#7d8080')
    m.rod((1.1, 0, .5), (2, 0, .5), .13, '#9ea1a1', METAL, 8); m.done(.1)
    m = Model('bulkhead'); m.box((2.6, 3.4, 2.5), (0, 0, 1.25), '#c6c0b4', MATTE, .04); m.box((2.9, 3.7, .16), (0, 0, 2.56), '#77746e'); m.box((1, .06, 2), (0, -1.71, 1.02), '#5b4a3c'); m.box((.9, .04, .7), (0, 1.71, 1.5), GLS, GLASS); m.done(.1)
    m = Model('watertank'); w = '#8a6a4c'; m.lathe([(0, 2.6), (1.55, 2.6), (1.62, 4), (1.55, 5.9), (0, 5.9)], w, MATTE, 14); m.cyl(1.78, .06, 1.15, (0, 0, 6.45), '#5d5148', MATTE, 14)
    for z in (2.9, 3.5, 4.1, 4.8, 5.5): m.lathe([(1.6, z), (1.67, z + .03), (1.6, z + .06)], '#3b3734', METAL, 14)
    for i in range(4): a = math.pi / 4 + i * math.pi / 2; x, y = 1.25 * math.cos(a), 1.25 * math.sin(a); X, Y = 1.25 * math.cos(a + math.pi / 2), 1.25 * math.sin(a + math.pi / 2); m.rod((x, y, 0), (x, y, 2.6), .09, '#4b4d4f', METAL, 4); m.rod((x, y, .2), (X, Y, 2.3), .04, '#4b4d4f', METAL, 3)
    m.done(.1)
    m = Model('chimney'); br = '#8c5b46'; m.box((1.1, .7, 1.9), (0, 0, .95), br); m.box((1.3, .9, .16), (0, 0, 1.92), '#a08b78', MATTE, .03); [m.cyl(.16, .13, .5, (x, 0, 2.2), '#b0694b', MATTE, 8) for x in (-.28, .28)]; m.done(.1)
    m = Model('antenna'); m.rod((0, 0, 0), (0, 0, 3.4), .04, CHR, METAL, 4)
    for i in range(6): m.rod((-.55 + i * .03, 0, 2.3 + i * .18), (.55 - i * .03, 0, 2.3 + i * .18), .02, CHR, METAL, 3)
    m.lathe([(0, 0), (.2, .02), (.4, .1), (.5, .2)], '#d9d8d2', MATTE, 12, T((.25, -.25, 1.2)) @ R(1.1, 'X')); m.done(.1)
    m = Model('solar')
    for i in range(3): m.box((1.02, 1.7, .05), (-1.1 + i * 1.1, 0, .55), '#13213f', GLASS, rot=R(.45, 'X')); m.box((1.08, 1.76, .03), (-1.1 + i * 1.1, .01, .52), CHR, METAL, rot=R(.45, 'X'))
    m.done(.1)
    m = Model('dormer'); m.box((1.5, 2.2, 1.5), (0, 0, .75), '#ffffff', PAINT); m.box((.9, .05, 1.0), (0, -1.11, .82), GLS, GLASS); m.box((1.05, .1, .1), (0, -1.12, .28), '#e9e4da'); b = bmesh.new(); V = [b.verts.new(p) for p in ((-.95, -1.3, 1.45), (.95, -1.3, 1.45), (0, -1.3, 2.15), (-.95, 1.4, 1.45), (.95, 1.4, 1.45), (0, 1.4, 2.15))]; [b.faces.new([V[i] for i in f]) for f in ((0, 1, 2), (0, 2, 5, 3), (1, 4, 5, 2))]; m.bm(b, '#5e6167'); m.done(.1)

def balconies():
    for nm in ('balcony_open', 'balcony_rail', 'balcony_glass'):
        m = Model(nm); c = '#ffffff'; m.box((3.0, 1.15, .16), (0, -.57, -.08), '#a9a69f')
        if nm == 'balcony_open': m.box((3.0, .09, 1.0), (0, -1.1, .5), c, PAINT); [m.box((.09, 1.1, 1.0), (x, -.55, .5), c, PAINT) for x in (-1.455, 1.455)]; m.box((3.06, .15, .05), (0, -1.1, 1.02), '#77746d')
        if nm == 'balcony_rail': m.box((3.0, .05, .05), (0, -1.1, 1.0), '#4a4c4d', METAL); [m.box((.05, 1.1, .05), (x, -.55, 1.0), '#4a4c4d', METAL) for x in (-1.47, 1.47)]; [m.box((.025, .025, .98), (-1.45 + i * .263, -1.1, .5), '#4a4c4d', METAL) for i in range(12)]; [m.box((.025, .025, .98), (x, -.2 - i * .28, .5), '#4a4c4d', METAL) for x in (-1.47, 1.47) for i in range(3)]
        if nm == 'balcony_glass':
            m.box((3.0, .08, .95), (0, -1.1, .47), c, PAINT); [m.box((.08, 1.1, .95), (x, -.55, .47), c, PAINT) for x in (-1.46, 1.46)]; m.box((2.9, .02, 1.65), (0, -1.08, 1.8), GLS, GLASS); [m.box((.02, 1.0, 1.65), (x, -.55, 1.8), GLS, GLASS) for x in (-1.44, 1.44)]
            for z in (.98, 2.62): m.box((3.02, .07, .08), (0, -1.1, z), '#e9e9e6')
            [m.box((.07, .07, 1.7), (x, -1.1, 1.8), '#e9e9e6') for x in (-1.46, -.73, 0, .73, 1.46)]; m.box((3.05, 1.15, .1), (0, -.57, 2.72), '#a9a69f')
        m.done(.1)

def plane():
    red, cr = '#b8200f', '#efe6d0'; m = Model('plane'); n = 16; rings = []
    for y, r, z, sq in ((-1.12, .02, .09, 1), (-1.0, .06, .08, 1), (-.75, .095, .055, 1), (-.4, .15, .02, 1.05), (-.05, .195, 0, 1.08), (.25, .215, 0, 1.04), (.45, .22, 0, 1), (.55, .215, 0, 1)): rings.append([(r * math.cos(a) * .94, y, z + r * math.sin(a) * sq * (1.08 if math.sin(a) > 0 else 1)) for a in (i * math.tau / n for i in range(n))])
    m.loft(rings, lambda f: lin(cr) if f.calc_center_median().y < -.82 else lin(red), PAINT)
    m.lathe([(.225, 0), (.245, .03), (.245, .18), (.215, .235), (.15, .235), (.14, .2), (0, .2)], '#c9c4b8', METAL, 20, T((0, .5, 0)) @ R(-math.pi / 2, 'X'))
    for i in range(7): a = i * math.tau / 7; m.rod((.05 * math.cos(a), .7, .05 * math.sin(a)), (.165 * math.cos(a), .7, .165 * math.sin(a)), .034, '#3a3c3e', METAL, 6)
    for x in (-1, 1): m.rod((x * .17, .5, -.15), (x * .21, .05, -.2), .022, '#7a6a58', METAL, 6)
    def wing(span, chord, y, z, col, tip=.5, dih=.03, thick=.05):
        sec, N = [], 18
        for i in range(N + 1):
            t = i / N * 2 - 1; e = max(0, (abs(t) - (1 - tip * chord / span * 2)) / (tip * chord / span * 2)); k = math.sqrt(max(.02, 1 - e * e)); c = chord * (.45 + .55 * k); th = thick * (.35 + .65 * k) * (1.0 if i % 2 else .82); x = t * span / 2; zz = z + dih * abs(t)
            af = [(-.5, 0), (-.3, .32), (0, .72), (.28, .95), (.44, .6), (.5, .1), (.44, -.25), (.2, -.2), (-.15, -.08)]; sec.append([(x, y + p * c, zz + q * th) for p, q in af])
        m.loft(sec, (lambda f: lin(col) if abs(f.calc_center_median().x) < span * .40 or abs(f.calc_center_median().x) > span * .455 else lin(cr if col == red else red)), PAINT)
    wing(2.36, .47, .2, .36, red); wing(2.12, .43, .1, -.12, cr, dih=.06); wing(.86, .3, -.95, .1, red, thick=.03, dih=0)
    fin = [(-1.18, .1), (-1.2, .3), (-1.12, .43), (-.98, .44), (-.84, .3), (-.74, .13)]; m.loft([[(x, y, z) for y, z in fin] for x in (-.014, .014)], cr, PAINT); m.box((.032, .2, .06), (0, -1.08, .3), red, PAINT)
    for x in (-1, 1):
        for X, s in ((.86, 1), (.2, .55)):
            for y in (.3, .02): m.rod((x * X * (1 if s == 1 else .8), y - .08, -.09), (x * X, y + .02, .38), .013, '#c79a5c', MATTE, 5)
        m.rod((x * .86, .22, -.08), (x * .2, .3, .37), .004, CHR, METAL, 3); m.rod((x * .2, .2, -.09), (x * .86, .3, .37), .004, CHR, METAL, 3); m.rod((x * .1, .3, -.17), (x * .27, .34, -.4), .016, '#3a3c3e', METAL, 6); m.rod((x * .1, .05, -.17), (x * .27, .32, -.4), .013, '#3a3c3e', METAL, 6)
        m.lathe([(.05, -.03), (.1, -.03), (.115, 0), (.1, .03), (.05, .03)], DARK, RUBBER, 16, T((x * .28, .34, -.4)) @ R(math.pi / 2, 'Y')); m.cyl(.08, .08, .045, (x * .28, .34, -.4), cr, PAINT, 14, 'X')
    m.rod((-.27, .34, -.4), (.27, .34, -.4), .012, '#3a3c3e', METAL, 6); m.rod((0, -1.0, .03), (0, -1.12, -.08), .012, '#3a3c3e', METAL, 5); m.ball(.03, (0, -1.13, -.09), DARK, RUBBER, 8, 6)
    m.lathe([(.1, 0), (.125, .015), (.115, .04), (.09, .02)], '#4a2c1c', MATTE, 18, T((0, -.16, .19)) @ Matrix.Diagonal((1, 1.25, 1, 1))); m.ball(.075, (0, -.17, .29), '#5a3823', MATTE, 14, 10); m.ball(.05, (0, -.125, .285), '#d9a47c', MATTE, 10, 8)
    for x in (-1, 1): m.cyl(.022, .022, .02, (x * .024, -.078, .3), '#1c2226', GLASS, 10, 'Y')
    m.rod((.02, -.22, .22), (.05, -.42, .27), .02, cr, MATTE, 6, .012); b = bmesh.new(); V = [b.verts.new(p) for p in ((-.09, -.02, .2), (.09, -.02, .2), (.065, -.06, .31), (-.065, -.06, .31))]; b.faces.new(V); m.bm(b, '#a9c0c8', GLASS); m.done(1, angle=40, dist=.35)
    p = Model('prop'); p.lathe([(.07, 0), (.06, .06), (.03, .11), (0, .12)], CHR, METAL, 16, R(-math.pi / 2, 'X'))
    for s in (0, math.pi):
        rings = []
        for i in range(8): t = i / 7; r = .03 + t * .4; c = (.035 + .05 * math.sin(math.pi * min(1, t * 1.05 + .08)) ** .7) * (1 if i < 7 else .4); a = .95 - .65 * t; rings.append([(r, .03 + q * math.sin(a) * c - w * math.cos(a) * .012, q * math.cos(a) * c + w * math.sin(a) * .012) for q, w in ((-1, 0), (0, 1), (1, 0), (0, -1))])
        p.loft(rings, lambda f: lin('#e0b030') if f.calc_center_median().length > .39 else lin('#6b4325'), PAINT, m=R(s, 'Y'))
    p.done(1)
    m = Model('parcel'); m.box((.44, .44, .34), (0, 0, 0), '#b48a58', MATTE, .02, 2); m.box((.455, .06, .355), (0, 0, 0), '#c22a1a'); m.box((.06, .455, .355), (0, 0, 0), '#c22a1a')
    for a in (.7, -.7, 2.4, -2.4): m.ball(.07, (.075 * math.cos(a), .075 * math.sin(a), .2), '#c22a1a', MATTE, 8, 6, (1, 1, .6))
    m.done(1)
    m = Model('chute'); b = bmesh.new(); N = 16; V = [[b.verts.new((r * math.cos(a * math.tau / N) * (1 if a % 2 else .94), r * math.sin(a * math.tau / N) * (1 if a % 2 else .94), 1.35 - r * r * .85)) for a in range(N)] for r in (.05, .25, .45, .6, .68)]
    for A, B in zip(V, V[1:]):
        for j in range(N): b.faces.new((A[j], A[(j + 1) % N], B[(j + 1) % N], B[j])).material_index = 0
    m.bm(b, lambda f: lin('#c22a1a') if int((math.atan2(f.calc_center_median().y, f.calc_center_median().x) / math.tau * 8) % 8) % 2 else lin('#f3ecda'))
    for j in range(0, N, 2): a = j * math.tau / N; m.rod((.64 * math.cos(a), .64 * math.sin(a), .97), (0, 0, .18), .006, '#e8e0cc', MATTE, 3)
    m.done(1, ao=False)

def cockpit():
    """Seen from the pilot's eye at the origin, metres, nose towards +Y."""
    red, cr, lea, dk = '#9e1b0d', '#e9dfc6', '#3a2114', '#24272a'; m = Model('cockpit'); n = 40
    def ring(y, w, top, bot, sq=2.4):  # superellipse section
        r = []
        for i in range(n): a = i * math.tau / n; c, q = math.cos(a), math.sin(a); r.append((w * math.copysign(abs(c) ** (2 / sq), c), y, (top + bot) / 2 + (top - bot) / 2 * math.copysign(abs(q) ** (2 / sq), q)))
        return r
    m.loft([ring(*q) for q in ((.6, .47, -.17, -1.0), (.9, .47, -.19, -1.02), (1.4, .46, -.24, -1.03), (1.9, .45, -.3, -1.03), (2.12, .45, -.33, -1.03))], red, PAINT, caps=False)
    for y, t in ((.93, -.19), (1.42, -.24), (1.92, -.3)): m.loft([ring(y - .008, .474 if y < 1 else .463, t + .002, -1.02), ring(y + .008, .474 if y < 1 else .463, t + .001, -1.02)], '#5d0f07', PAINT, caps=False)
    for y in [.66 + i * .062 for i in range(24)]:
        for x in (-.2, .2): z = -.17 - .085 * max(0, y - .6) - .012 - x * x * .16; m.ball(.0045, (x, y, z), '#c9b9a0', METAL, 5, 3)
    m.loft([ring(2.1, .47, -.31, -1.05, 2), ring(2.14, .52, -.27, -1.1, 2), ring(2.45, .53, -.26, -1.11, 2), ring(2.62, .5, -.3, -1.08, 2), ring(2.66, .45, -.35, -1.03, 2)], '#b9b2a2', METAL, caps=False)
    c = Vector((0, 2.42, -.685))
    for i in range(9):  # radial engine, cylinder heads stand proud of the cowl
        a = i * math.tau / 9 + math.pi / 2; d = Vector((math.cos(a), 0, math.sin(a))); q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        for k in range(7): m.cyl(.085, .085, .012, c + d * (.4 + k * .022), '#4a4c4e', METAL, 14, rot=q)
        m.cyl(.06, .06, .2, c + d * .46, '#6a6c6e', METAL, 12, rot=q); m.cyl(.05, .04, .05, c + d * .575, '#2b2c2d', METAL, 10, rot=q); [m.rod(c + d * .2 + Vector((0, -.05, 0)) + s, c + d * .56 + Vector((0, -.05, 0)) + s, .009, CHR, METAL, 6) for s in (Vector((d.z, 0, -d.x)) * .035, Vector((d.z, 0, -d.x)) * -.035)]
    for x in (-1, 1): m.rod((x * .43, 2.1, -.75), (x * .5, 1.1, -.86), .035, '#6b5443', METAL, 12)
    # panel, coaming, windscreen
    m.box((.94, .025, .34), (0, .585, -.34), '#5a3219', MATTE, .008, 2); m.box((.97, .02, .36), (0, .6, -.34), '#1d1511')
    for x, z, r in DIALS: m.lathe([(r, 0), (r + .012, .004), (r + .014, .016), (r + .004, .022), (r - .002, .012)], '#b08a4c', METAL, 28, T((x, .572, z)) @ R(math.pi / 2, 'X')); [m.cyl(.0045, .0045, .006, (x + (r + .018) * math.cos(a), .57, z + (r + .018) * math.sin(a)), CHR, METAL, 6, 'Y') for a in (.785, 2.356, 3.927, 5.498)]
    for i, x in enumerate((-.4, -.36, .36, .4)): m.rod((x, .575, -.44), (x, .535, -.43 if i % 2 else -.45), .005, CHR, METAL, 6); m.ball(.008, (x, .533, -.43 if i % 2 else -.45), CHR, METAL, 8, 6)
    for pts in ([Vector((x, .575, -.158 - .5 * max(0, abs(x) - .3) ** 2 * 4)) for x in (-.485 + .97 * i / 24 for i in range(25))], *[[Vector((sx * (.462 + .012 * math.sin(i / 20 * math.pi)), .58 - 1.15 * i / 20, -.25 - .02 * math.sin(i / 20 * math.pi))) for i in range(21)] for sx in (-1, 1)]):  # stitched leather rolls
        rings = []; N = len(pts) - 1
        for i, p in enumerate(pts): d = (pts[min(N, i + 1)] - pts[max(0, i - 1)]).normalized(); q = Vector((0, 0, 1)); s0 = d.cross(q).normalized(); rings.append([p + s0 * math.cos(t) * .026 + q * math.sin(t) * .024 for t in (k * math.tau / 14 for k in range(14))])
        m.loft(rings, lea, MATTE)
        for p in [pts[j].lerp(pts[j + 1], f) for j in range(N) for f in (.25, .75)]: m.ball(.0028, p + Vector((0, -.008 if abs(pts[0].x + pts[-1].x) < .1 else 0, .0245)), '#c49a62', MATTE, 5, 3)
    for x in (-1, 1):  # side walls and longerons
        m.loft([[(x * .44, y, -.27), (x * .47, y, -.27), (x * .47, y, -1.0), (x * .44, y, -1.0)] for y in (-.6, -.2, .2, .6)], '#6e1409', PAINT); m.rod((x * .42, -.6, -.5), (x * .42, .58, -.5), .012, '#a98a5a', MATTE, 8); m.rod((x * .42, .15, -.3), (x * .42, .15, -.95), .01, '#a98a5a', MATTE, 8)
    m.box((.5, .36, .06), (0, .3, -1.0), '#3b2a1b'); m.rod((.36, .1, -.42), (.36, .25, -.36), .011, '#26282a', METAL, 8); m.ball(.022, (.36, .255, -.35), '#b3271a', PAINT, 12, 8)
    fr = [(-.34, .60, -.2), (-.27, .7, .09), (.27, .7, .09), (.34, .60, -.2)]; bl = [(-.17, .8, -.2), (-.15, .74, .1), (.15, .74, .1), (.17, .8, -.2)]
    for a, b in ((fr[0], fr[1]), (fr[3], fr[2]), (bl[0], bl[1]), (bl[3], bl[2]), (fr[0], bl[0]), (bl[0], bl[3]), (bl[3], fr[3]), (fr[1], bl[1]), (bl[1], bl[2]), (bl[2], fr[2])): m.rod(a, b, .0075, dk, METAL, 8)
    # wings, ribs, struts, wires
    def wing(x0, x1, y, z, ch, col, dih, notch=0):
        sec, N = [], 30
        for i in range(N + 1):
            x = x0 + (x1 - x0) * i / N; t = abs(x) / max(abs(x0), abs(x1)); k = math.sqrt(max(.03, 1 - max(0, (t - .86) / .14) ** 2)); c = ch * (.5 + .5 * k); cut = notch * max(0, 1 - (abs(x) / .55) ** 4); th = .13 * (.4 + .6 * k) * (1 if i % 2 else .9); zz = z + dih * abs(x)
            af = [(-.5, 0), (-.35, .2), (-.1, .55), (.18, .85), (.36, .8), (.46, .5), (.5, .12), (.47, -.15), (.3, -.22), (0, -.2), (-.3, -.1)]; sec.append([(x, y + (p * c if p > -.3 else p * c + cut), zz + q * th) for p, q in af])
        m.loft(sec, col, PAINT); [m.loft([[(x + e, y + ch * .47, z + dih * abs(x) - .034), (x + e, y - ch * .45 + notch * max(0, 1 - (abs(x) / .55) ** 4), z + dih * abs(x) - .02), (x + e, y - ch * .45 + notch * max(0, 1 - (abs(x) / .55) ** 4), z + dih * abs(x) - .012), (x + e, y + ch * .47, z + dih * abs(x) - .024)] for e in (-.012, .012)], '#b9ad90', MATTE) for x in [x0 + (x1 - x0) * (i + .5) / 26 for i in range(26)] if abs(x) < 4.2]
    wing(-4.7, 4.7, 1.15, .72, 1.4, lambda f: lin(cr) if f.normal.z < 0 else lin(red), .02, .34); [wing(*sorted((s * .46, s * 4.3), key=lambda v: v * s), .75, -.95, 1.3, lambda f: lin(red), .055) for s in (-1, 1)]
    for x in (-1, 1):
        for y in (1.62, .72): m.loft([[(x * X + .012 * math.cos(a), Y + .045 * math.sin(a), Z) for a in (k * math.tau / 10 for k in range(10))] for X, Y, Z in ((3.05, y - .4, -.8), (3.1, y, .76))], '#b98a4e', PAINT)
        for y, Y in ((1.5, 1.55), (.85, .8)): m.loft([[(x * X + .01 * math.cos(a), y2 + .032 * math.sin(a), Z) for a in (k * math.tau / 8 for k in range(8))] for X, y2, Z in ((.36, y, -.24), (.5, Y, .7))], '#b98a4e', PAINT)
        for y in (1.55, .78): m.rod((x * .5, y, .7), (x * 3.02, y - .4, -.76), .005, '#c8ccd0', METAL, 5); m.rod((x * .46, y - .2, -.85), (x * 3.08, y, .74), .005, '#c8ccd0', METAL, 5); m.rod((x * .46, y - .26, -.85), (x * 3.08, y - .06, .74), .005, '#c8ccd0', METAL, 5)
        m.rod((x * 3.07, 1.2, -.78), (x * 3.09, .75, .74), .004, '#c8ccd0', METAL, 5)
    m.done(1, angle=40, dist=.5)
    st = Model('stick'); st.cyl(.055, .04, .08, (0, 0, .02), '#1a1a1b', RUBBER, 16); st.rod((0, 0, .04), (0, -.03, .42), .014, '#55595c', METAL, 10); st.rod((0, -.03, .42), (0, -.04, .56), .022, '#171616', RUBBER, 12, .026); st.ball(.026, (0, -.04, .56), '#171616', RUBBER, 12, 8); st.cyl(.009, .009, .01, (0, -.062, .565), '#c22a1a', PAINT, 10, 'Y'); st.done(1)
DIALS = [(-.27, -.27, .062), (-.09, -.27, .062), (.09, -.27, .062), (.27, -.27, .062), (-.18, -.415, .05), (0, -.415, .05), (.18, -.415, .05)]

def desk():
    m = Model('mug'); w = '#ddd7c9'; m.lathe([(0, .1), (3, .1), (3.15, 0), (3.5, 0), (3.8, .25), (3.98, .9), (4.02, 5), (4, 9.2), (3.94, 9.45), (3.8, 9.52), (3.66, 9.42), (3.62, 9), (3.6, 1.2), (3.2, .7), (0, .6)], w, GLASS, 56); pts = [Vector((3.9 + 3.0 * math.sin(t * math.pi) ** .75, 0, 8 - 5.7 * t - .4 * math.sin(t * math.pi))) for t in (i / 14 for i in range(15))]; rings = []
    for i, p in enumerate(pts): d = (pts[min(14, i + 1)] - pts[max(0, i - 1)]).normalized(); nx = Vector((0, 1, 0)).cross(d); rings.append([p + Vector((0, 1, 0)) * math.cos(a) * .72 + nx * math.sin(a) * .42 for a in (k * math.tau / 12 for k in range(12))])
    m.loft(rings, w, GLASS); m.lathe([(0, 8.0), (3.3, 8.0), (3.62, 8.12)], '#1d0d06', GLASS, 48); m.lathe([(4.035, 6.6), (4.05, 6.7), (4.05, 7.0), (4.035, 7.1)], '#28405f', GLASS, 56); m.done(1, angle=50)
    m = Model('notebook'); m.box((21, 29, .3), (0, 0, .15), '#1f382d', MATTE, .1, 2); m.box((21, 29, .3), (0, 0, 1.65), '#1f382d', MATTE, .1, 2); m.box((20.2, 28, 1.25), (-.1, 0, .9), '#e6dec8')
    for i in range(6): m.box((20.24, 28.04, .02), (-.1, 0, .42 + i * .19), '#b9ae93')
    m.box((.5, 29, 1.7), (10.3, 0, .9), '#1b3027', MATTE, .2, 2); m.box((.75, 29.1, 1.86), (-7.5, 0, .9), '#0d1411', RUBBER, .04); m.box((.5, 4, .05), (3, -15.6, .9), '#b3271a'); m.done(1)
    m = Model('pencil'); m.cyl(.38, .38, 14, (0, 0, 0), '#c0291a', PAINT, 6); m.cyl(.38, .1, 1.55, (0, 0, 7.77), '#dcbc8c', MATTE, 18); m.cyl(.1, .015, .42, (0, 0, 8.75), '#2a2a2c', METAL, 12); m.lathe([(.38, -7), (.41, -7.05), (.41, -7.25), (.38, -7.3), (.41, -7.35), (.41, -7.75), (.38, -7.8), (.41, -7.85), (.41, -8.1), (.38, -8.12), (.38, -8.7), (.3, -8.85), (0, -8.88)], '#c5bda8', METAL, 18); m.cyl(.385, .385, .7, (0, 0, -8.5), '#d58d82', MATTE, 18); m.done(1)
    m = Model('desklamp'); k, br = '#1b2b2e', '#b58c4a'; m.lathe([(0, 0), (8.3, 0), (8.5, .25), (8.4, .9), (7.9, 1.35), (3, 1.6), (1.6, 1.9), (1.3, 2.6), (0, 2.6)], k, PAINT, 56); m.lathe([(8.0, 1.33), (7.9, 1.42), (7.7, 1.38)], br, METAL, 56)
    A, B, C = Vector((0, 0, 2.4)), Vector((-9, 4, 27)), Vector((14, -4, 45))
    for s in (-.55, .55): o = Vector((0, s, 0)); m.rod(A + o, B + o, .28, k, PAINT, 10); m.rod(B + o, C + o, .26, k, PAINT, 10)
    for q in (A, B, C): m.cyl(.95, .95, 1.9, q, br, METAL, 20, 'Y', bevel=.12); m.cyl(.45, .45, 2.5, q, k, METAL, 6, 'Y')
    for t0 in (0, .5):  # coil springs
        P = [A.lerp(B, .12 + .3 * i / 60) + Vector((math.cos(i * 1.2) * .5, 0, math.sin(i * 1.2) * .35)) for i in range(61)]
        if t0 == 0: [m.rod(p, q, .07, CHR, METAL, 4) for p, q in zip(P, P[1:])]
    m.done(1, dist=6)
    m = Model('lamphead'); m.lathe([(1.0, -1.6), (1.35, -1.5), (1.4, -.2), (1.9, .2), (2.35, 1.0), (2.5, 2.6), (4.2, 5.2), (6.0, 8.2), (6.35, 9.1), (6.42, 9.3), (6.25, 9.3)], k, PAINT, 56); m.lathe([(6.25, 9.3), (5.85, 8.2), (4.0, 5.2), (2.3, 2.7), (0, 2.5)], '#e8dcc0', MATTE, 56); m.lathe([(1.4, -.9), (1.5, -.8), (1.5, -.5), (1.4, -.4)], br, METAL, 40); m.done(1, dist=5)

def tree(name, seed, H, trunk, blobs, tile, cards, size, cone=None, bark='#54402f'):
    """trunk and limbs, then leaf cards spread over the crown. blobs: (x,y,z,r,rz)"""
    rnd = random.Random(seed); m = Model(name); sway = Vector((rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), 0))
    top = Vector((sway.x, sway.y, H * (.62 if not cone else .97))); m.cyl(trunk * 1.35, trunk, H * .22, (0, 0, H * .11), bark, MATTE, 7, caps=False); m.rod((0, 0, H * .21), top, trunk, bark, MATTE, 6, trunk * .3)
    if not cone:
        for i, b in enumerate(blobs):
            s = Vector((0, 0, H * .2)).lerp(top, .1 + .55 * i / len(blobs)); e = Vector(b[:3]); m.rod(s, s.lerp(e, .75), trunk * .5, bark, MATTE, 5, trunk * .18)
            if 'bare' in name:
                for k in range(4): d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.uniform(.1, 1.2))).normalized() * b[3]; m.rod(s.lerp(e, .6), e + d * .8, trunk * .2, bark, MATTE, 3, trunk * .05)
        vol = [b[3] ** 2 for b in blobs]; ct = Vector((0, 0, sum(b[2] for b in blobs) / len(blobs)))
        for i in range(cards):
            b = rnd.choices(blobs, vol)[0]; d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.15, 1))).normalized(); r = rnd.uniform(.55, 1); p = Vector(b[:3]) + Vector((d.x * b[3] * r, d.y * b[3] * r, d.z * b[4] * r)); out = (p - ct).normalized(); s = size * rnd.uniform(.75, 1.25); n = (d * .8 + Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))) * .55).normalized(); up = (out + Vector((rnd.gauss(0, .5), rnd.gauss(0, .5), .5))).normalized()
            sh = max(.42, min(1.1, .5 + .32 * r + .3 * out.z + rnd.uniform(-.1, .1))); y = (up - n * up.dot(n)).normalized(); m.card(p - y * s * .5, n, up, s, s, tile, sh)
    else:
        rows = cards
        for i in range(rows):
            t = i / rows; z = H * (.14 + .82 * t); rad = cone * (1 - t) ** .85 + .15; k = max(4, int(6 * (1 - t) + 3))
            for j in range(k): a = j * math.tau / k + i * 1.1 + rnd.uniform(-.2, .2); d = Vector((math.cos(a), math.sin(a), -.32)); n = Vector((math.cos(a) * .32, math.sin(a) * .32, 1)); L = rad * rnd.uniform(.88, 1.1); m.card((0, 0, z), n, d, max(.9, L * .95), L, tile, .55 + .45 * t + rnd.uniform(-.08, .08))
        for j in range(3): a = j * 1.05; m.card((0, 0, H * .86), (math.cos(a), math.sin(a), 0), (0, 0, 1), .9, H * .16, tile, .95)
    return m.done(.1, ao=False, angle=60)
def trees():
    oak = [(0, 0, 6.6, 2.5, 2.1), (1.9, .5, 5.2, 1.9, 1.5), (-1.6, 1.2, 5.4, 1.9, 1.6), (-.4, -2, 5.1, 1.9, 1.5)]; tall = [(0, 0, 9, 1.9, 2.4), (.9, .4, 6.4, 1.8, 1.9), (-.9, -.5, 6.7, 1.8, 2)]
    tree('tree_round', 3, 8.6, .22, oak, 0, 96, 2.6); tree('tree_tall', 8, 11, .24, tall, 0, 84, 2.4); tree('tree_round_bare', 3, 8.6, .22, oak, 1, 46, 2.8, bark='#6a584a'); tree('tree_tall_bare', 8, 11, .24, tall, 1, 42, 2.7, bark='#6a584a')
    tree('tree_fir', 5, 11.5, .2, [], 2, 21, 1, 2.3); tree('tree_cypress', 6, 10, .16, [(0, 0, 2.6, .85, 1.7), (0, 0, 5, .9, 2), (0, 0, 7.6, .6, 1.9)], 0, 62, 1.35)
    m = Model('tree_palm'); P = [Vector((.5 * (i / 7) ** 2, .12 * i / 7, 8.4 * i / 7)) for i in range(8)]; [m.rod(a, b, .2 - .01 * i, '#77634a', MATTE, 7, .185 - .01 * i) for i, (a, b) in enumerate(zip(P, P[1:]))]; c = P[-1]; rnd = random.Random(2)
    for i in range(17):
        a = i * 2.4; el = .75 - i * .085; d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el))); q = c.copy(); w = 1.25
        for k in range(3):  # three hinged segments give the droop
            L = 1.05; side = d.cross(Vector((0, 0, 1))).normalized(); n = side.cross(d); n0 = len(m.v); m.v += [q - side * w / 2, q + side * w / 2, q + d * L + side * w / 2, q + d * L - side * w / 2]; m.f.append([n0, n0 + 1, n0 + 2, n0 + 3]); m.c.append([.95 - .012 * i] * 3); m.p.append(LEAF); u0, v0 = .5, .5; m.uv.append([(u0, v0 + k / 6), (u0 + .5, v0 + k / 6), (u0 + .5, v0 + (k + 1) / 6), (u0, v0 + (k + 1) / 6)]); q = q + d * L; d = (d + Vector((0, 0, -.42))).normalized()
    m.done(.1, ao=False)

def export():
    bpy.ops.object.select_all(action='SELECT')
    for o in bpy.data.objects:
        if o.type == 'MESH': o.data.materials.clear()
    bpy.ops.export_scene.gltf(filepath=OUT + '/models.glb', export_format='GLB', use_selection=True, export_materials='NONE', export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True, export_all_vertex_colors=False, export_animations=False, export_yup=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tabletown.blend'), compress=True)

# ---------- flat tiles rendered from real geometry ----------
def setup_cam(size, px, transp):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    cd = bpy.data.cameras.new('c'); cd.type = 'ORTHO'; cd.ortho_scale = size; c = bpy.data.objects.new('c', cd); c.location = (0, -20, 0); c.rotation_euler = (math.pi / 2, 0, 0); S.collection.objects.link(c); S.camera = c; S.render.resolution_x = S.render.resolution_y = px; S.render.film_transparent = transp; S.cycles.samples = 40; S.cycles.use_denoising = False; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
def shader(kind):
    m = bpy.data.materials.new(kind); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); o, e = N.new('ShaderNodeOutputMaterial'), N.new('ShaderNodeEmission'); L.new(e.outputs[0], o.inputs[0])
    def math_vec(op, a, val): x = N.new('ShaderNodeVectorMath'); x.operation = op; L.new(a, x.inputs[0]); x.inputs[1].default_value = val; return x.outputs[0]
    if kind == 'normal':
        g = N.new('ShaderNodeNewGeometry'); L.new(math_vec('ADD', math_vec('MULTIPLY', g.outputs['Normal'], (.5, -.5, .5)), (.5, .5, .5)), e.inputs[0])
    else:
        a = N.new('ShaderNodeVertexColor'); a.layer_name = 'Col' if kind == 'col' else 'Mask'
        if kind == 'col':
            ao = N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .55; ao.samples = 12; mx = N.new('ShaderNodeVectorMath'); mx.operation = 'MULTIPLY'; L.new(a.outputs[0], mx.inputs[0]); g = N.new('ShaderNodeGamma'); g.inputs[1].default_value = 1.25; L.new(ao.outputs[0], g.inputs[0]); L.new(g.outputs[0], mx.inputs[1]); L.new(mx.outputs[0], e.inputs[0])
        else: L.new(a.outputs[0], e.inputs[0])
    return m
class Tile(Model):
    """box coordinates are metres on the wall: x right, y up, z out"""
    def __init__(s): super().__init__('tile'); s.mask = []
    def b(s, x, y, w, h, z0, z1, col='#ffffff', kind='wall', bevel=.012, rot=None):
        n = len(s.f); s.box((w, abs(z1 - z0), h), (x, -(z0 + z1) / 2, y), col, MATTE, min(bevel, w / 3, h / 3, abs(z1 - z0) / 2.2) if bevel else 0, 1, rot); s.k(n, kind); return s
    def k(s, n, kind): s.mask += [{'wall': (0, 1, 0), 'glass': (1, 0, 0), 'trim': (0, 0, 0), 'half': (0, .5, 0)}[kind]] * (len(s.f) - n)
    def hole(s, x, y, w, h, col='#ffffff', depth=.22, kind='wall'):
        W = 1.75; s.b(-(W + x - w / 2) / 2 + (0 if 0 else (x - w / 2 - W) / 2 + (W + x - w / 2) / 2), 0, W + x - w / 2, 3.6, -.3, 0, col, kind, 0); r = W - x - w / 2; s.b(x + w / 2 + r / 2, 0, r, 3.6, -.3, 0, col, kind, 0)
        lo = y - h / 2 + 1.8; s.b(x, -1.8 + lo / 2, w, lo, -.3, 0, col, kind, 0); hi = 1.8 - y - h / 2; s.b(x, y + h / 2 + hi / 2, w, hi, -.3, 0, col, kind, 0); s.b(x, y, w + .1, h + .1, -depth - .05, -depth, '#0c1216', 'glass', 0); return s
    def sash(s, x, y, w, h, nx, ny, col='#efece4', t=.055, d=.17):
        for sx in (-1, 1): s.b(x + sx * (w / 2 - t / 2), y, t, h, -d - .05, -d + .05, col, 'trim')
        for sy in (-1, 1): s.b(x, y + sy * (h / 2 - t / 2), w, t, -d - .05, -d + .05, col, 'trim')
        for i in range(1, nx): s.b(x - w / 2 + w * i / nx, y, t * .75, h, -d - .05, -d + .03, col, 'trim')
        for i in range(1, ny): s.b(x, y - h / 2 + h * i / ny, w, t * .6, -d - .05, -d + .025, col, 'trim')
        return s
def tiles():
    def t0():  # classic stucco with moulded surround
        t = Tile().hole(0, .05, 1.1, 1.85).sash(0, .05, 1.1, 1.85, 2, 3)
        for x in (-1, 1): t.b(x * .64, .05, .17, 1.9, 0, .07, '#f4f1ea', 'half')
        t.b(0, 1.08, 1.6, .16, 0, .1, '#f4f1ea', 'half').b(0, 1.2, 1.78, .09, 0, .2, '#f4f1ea', 'half').b(0, -.95, 1.62, .11, 0, .18, '#e9e5dc', 'half').b(0, -1.55, 3.6, .1, 0, .09, '#f4f1ea', 'half'); return t
    def t1():  # French window, shutters, iron rail
        t = Tile().hole(0, -.1, 1.05, 2.2).sash(0, -.1, 1.05, 2.2, 2, 4)
        for x in (-1, 1):
            t.b(x * .87, -.1, .62, 2.2, .02, .07, '#7d8f92', 'trim')
            for i in range(17): t.b(x * .87, -1.1 + i * .125, .5, .07, .06, .1, '#8b9da0', 'trim', .008, R(.35, 'X'))
        t.b(0, 1.1, 1.25, .12, 0, .06, '#f0ebe0', 'half'); t.b(0, -1.24, 1.5, .1, 0, .3, '#d8d2c5', 'half'); t.b(0, -.42, 1.3, .045, .2, .25, '#1d2022', 'trim'); t.b(0, -1.1, 1.3, .035, .2, .25, '#1d2022', 'trim')
        for i in range(12): t.b(-.62 + i * .1127, -.77, .022, .7, .21, .235, '#1d2022', 'trim', 0)
        return t
    def t2():  # brick with stone lintel
        t = Tile().hole(0, 0, 1.15, 1.75, '#6b625a').sash(0, 0, 1.15, 1.75, 1, 2, '#e8e4da', .065); rnd = random.Random(4); bh, bw = .1, .4
        for j in range(33):
            for i in range(-5, 6):
                x = i * bw + (bw / 2 if j % 2 else 0); y = -1.6 + j * bh
                if abs(x) - bw / 2 < .575 and abs(y) < .92:
                    if abs(x) > .575 + .02: e = abs(x) + bw / 2; w = e - .585; x = math.copysign(e - w / 2, x)
                    else: continue
                    if w < .05: continue
                else: w = bw - .015
                g = rnd.uniform(.72, 1.08); t.b(x, y, w, bh - .014, 0, .018 + rnd.uniform(0, .006), [g, g * rnd.uniform(.93, 1), g * rnd.uniform(.9, 1)], 'wall', .004)
        t.b(0, 1.0, 1.6, .24, 0, .05, '#cfc6b4', 'trim').b(0, -.94, 1.5, .12, 0, .14, '#cfc6b4', 'trim'); return t
    def t3():  # modern flat with balcony
        t = Tile().hole(0, .1, 2.5, 2.35, depth=.35).sash(0, .1, 2.5, 2.35, 3, 1, '#3b3f42', .06, .3); t.b(0, -1.28, 3.0, .2, 0, .75, '#e6e3dc', 'half').b(0, -.2, 2.96, .05, .68, .73, '#5a5e61', 'trim')
        for i in range(25): t.b(-1.46 + i * .1217, -.7, .025, 1.0, .69, .715, '#5a5e61', 'trim', 0)
        return t
    def t4():  # office band
        t = Tile(); t.b(0, 0, 3.6, 3.6, -.4, -.25, '#0c1318', 'glass', 0).b(0, -1.28, 3.6, .85, -.3, 0, '#ffffff', 'wall').b(0, 1.42, 3.6, .55, -.3, 0, '#ffffff', 'wall')
        for i in range(5): t.b(-1.6 + i * .8, .15, .06, 2.1, -.28, -.08, '#50565a', 'trim')
        t.b(0, .75, 3.6, .04, -.28, -.14, '#50565a', 'trim').b(0, -.84, 3.6, .06, -.1, .07, '#b9bcbc', 'half').b(0, -1.28, 3.6, .02, 0, .02, '#999999', 'half', 0); return t
    def t5():  # glass curtain wall
        t = Tile(); t.b(0, 0, 3.6, 3.6, -.2, 0, '#0d161b', 'glass', 0)
        for i in range(3): t.b(-1.6 + i * 1.6, 0, .08, 3.6, 0, .13, '#8b9498', 'trim')
        t.b(0, -1.38, 3.6, .42, -.02, .03, '#27343a', 'trim').b(0, -1.17, 3.6, .05, 0, .08, '#8b9498', 'trim').b(0, -1.59, 3.6, .05, 0, .08, '#8b9498', 'trim'); return t
    def t6():  # shopfront
        t = Tile().hole(-.35, -.32, 2.2, 2.1, '#8a8378', .2, 'half').sash(-.35, -.32, 2.2, 2.1, 2, 1, '#26211d', .08, .14); t.b(1.18, -.42, .82, 2.3, -.12, -.06, '#26211d', 'trim').b(1.18, -.25, .58, 1.7, -.07, -.04, '#10171b', 'glass', 0).b(1.45, -.45, .035, .45, -.03, .05, '#c9a35c', 'trim')
        t.b(0, 1.28, 3.3, .42, 0, .14, '#ffffff', 'half').b(0, 1.53, 3.4, .08, 0, .24, '#d9d3c6', 'half').b(-.35, -1.45, 2.3, .22, 0, .08, '#3c342d', 'trim')
        for i in range(10): t.b(-1.52 + i * .26, .83, .255, .52, .1, .14, '#c8412f' if i % 2 else '#efe7d5', 'trim', 0, R(.75, 'X'))
        return t
    def t7():  # precast panel block
        t = Tile().hole(0, .12, 1.65, 1.45).sash(0, .12, 1.65, 1.45, 2, 1, '#e9e8e4', .07); t.b(.42, .12, .05, 1.45, -.2, -.1, '#e9e8e4', 'trim').b(0, -.66, 1.8, .07, 0, .1, '#cfccc4', 'half')
        for x in (-1.6, 1.6): t.b(x, 0, .05, 3.6, -.01, .004, '#6e6b65', 'half', 0)
        t.b(0, -1.58, 3.6, .05, -.01, .004, '#6e6b65', 'half', 0).b(-1.15, -.75, .62, .46, 0, .32, '#d5d6d3', 'trim', .03); n = len(t.f); t.cyl(.17, .17, .02, (-1.2, -.33, -.75), '#46494b', MATTE, 14, 'Y'); t.k(n, 'trim'); return t
    # frames for ordinary housing; the wall itself comes from photographed plaster, brick and concrete
    W_, D_ = '#e9e9e6', '#43474a'
    def pvc(t, x, y, w, h, n=2, c=W_, d=.13): t.hole(x, y, w, h, depth=d + .03).sash(x, y, w, h, n, 1, c, .065, d); return t.b(x, y - h / 2 - .035, w + .16, .05, 0, .1, '#cfcdc6', 'trim')
    def ac(t, x, y): t.b(x, y, .74, .5, .04, .36, '#d9dad6', 'trim', .03); n = len(t.f); t.cyl(.19, .19, .02, (x - .1, -.37, y), '#3e4142', MATTE, 16, 'Y'); t.k(n, 'trim'); return t.b(x + .3, y + .02, .06, .34, .36, .37, '#a9aaa6', 'trim', 0)
    def u2():
        t = Tile().hole(0, 0, 1.1, 1.75).sash(0, 0, 1.1, 1.75, 1, 2, '#e8e4da', .065); t.b(0, 1.0, 1.55, .24, 0, .045, '#cfc6b4', 'trim').b(0, -.94, 1.45, .12, 0, .14, '#cfc6b4', 'trim'); return t
    def blind(t, x, y, w, h, f, c='#c9c4b6'):
        for i in range(int(h * f / .055)): t.b(x, y + h / 2 - .03 - i * .055, w - .1, .046, -.12, -.075, c, 'trim', .006)
        return t
    def u5(): return blind(pvc(Tile(), 0, .05, 1.45, 1.45), 0, .05, 1.45, 1.45, .62)
    def u6(): return ac(pvc(Tile(), .25, .1, 1.45, 1.45), -1.02, -.72)
    def u7(): t = pvc(Tile(), 0, .35, .72, .62, 1); return t.b(1.3, -.2, .09, 3.6, 0, .09, '#8f8f8a', 'trim', .02)
    def balcony(t, par, col, posts=True):  # shaded recess with door and window behind the parapet
        t.hole(0, .02, 2.86, 2.72, '#ffffff', .75, 'half').b(0, .02, 2.86, 2.72, -.8, -.72, '#b5b0a6', 'half', 0); t.b(-.75, -.2, .85, 2.1, -.7, -.66, '#10161a', 'glass', 0).sash(-.75, -.2, .85, 2.1, 1, 2, W_, .08, .66); t.b(.55, .15, 1.35, 1.35, -.7, -.66, '#10161a', 'glass', 0).sash(.55, .15, 1.35, 1.35, 2, 1, W_, .07, .66); t.b(0, -1.42, 3.05, .17, -.7, .12, '#a9a69f', 'half')
        if par: t.b(0, -.86, 3.0, .98, .02, .1, col, 'half')
        return t
    def u8(): t = balcony(Tile(), True, '#ffffff'); return t.b(0, -.35, 3.05, .06, 0, .13, '#77746d', 'trim')
    def u9():
        t = balcony(Tile(), False, ''); [t.b(-1.42 + i * .1185, -.86, .022, 1.0, .05, .075, '#4a4c4d', 'trim', 0) for i in range(25)]; t.b(0, -.36, 2.95, .05, .03, .1, '#4a4c4d', 'trim'); rnd = random.Random(3)
        for i, c in enumerate(('#d9d6cf', '#5d7fa3', '#c0564a', '#e6e2d8', '#40506a', '#cfc9ba')): t.b(-1.15 + i * .46, .22 - rnd.uniform(0, .1), .36, .55 + rnd.uniform(0, .35), -.12, -.1, c, 'trim', 0)
        return t.b(0, .56, 2.9, .015, -.13, -.11, '#888888', 'trim', 0)
    def u10():
        t = Tile().hole(0, .3, 2.86, 1.62, depth=.05).sash(0, .3, 2.86, 1.62, 4, 1, W_, .08, .02); t.b(0, -.92, 3.0, .82, 0, .06, '#e4e3de', 'half'); [t.b(-1.1 + i * .73, .3, .03, 1.5, -.05, .05, W_, 'trim') for i in range(4)]; return t.b(0, -1.42, 3.05, .17, 0, .13, '#a9a69f', 'half').b(0, 1.2, 3.0, .12, 0, .05, W_, 'trim')
    def u11():
        t = Tile().hole(0, .3, 2.86, 1.62, depth=.06).sash(0, .3, 2.86, 1.62, 6, 2, '#6d4b33', .05, .02); t.b(-.7, -.92, 1.5, .84, 0, .05, '#8b9a86', 'trim').b(.8, -.92, 1.45, .84, 0, .07, '#b9ab8d', 'trim').b(0, -1.42, 3.05, .17, 0, .13, '#98958d', 'half'); [t.b(-1.4 + i * .2, -.92, .02, .84, .05, .075, '#6f7d6b', 'trim', 0) for i in range(8)]; return t.b(.95, .3, .9, 1.45, -.03, .0, '#d5d0c2', 'trim', 0)
    def u15():
        t = Tile().hole(0, -.35, 3.0, 2.2, '#ffffff', .16, 'half').sash(0, -.35, 3.0, 2.2, 3, 1, '#2b2e31', .07, .1); t.b(0, 1.14, 3.1, .62, 0, .12, '#2c5a86', 'trim', .02); rnd = random.Random(8); x = -1.1
        while x < 1.0: w = rnd.uniform(.1, .2); t.b(x, 1.14, w, .27, .12, .15, '#f3f0e6', 'trim', .01); x += w + .06
        return t.b(0, -1.5, 3.1, .2, 0, .05, '#6f6a62', 'trim')
    def u16():
        t = Tile(); t.b(0, 0, 3.6, 3.6, -.3, 0, '#ffffff', 'wall', 0); t.b(-.45, -.45, 2.0, 2.3, 0, .02, '#6f7377', 'trim', 0); [t.b(-.45, -1.55 + i * .1, 1.92, .085, .01, .045, '#8d9297', 'trim', .012) for i in range(22)]; t.b(1.1, -.55, .85, 2.1, 0, .03, '#5a3d2b', 'trim'); t.b(1.1, -.2, .5, .9, .03, .045, '#10161a', 'glass', 0); return t.b(0, .98, 3.2, .1, 0, .3, '#8c8980', 'half')
    def u17():
        t = Tile().hole(0, -.5, 1.7, 2.2, depth=.35).sash(0, -.5, 1.7, 2.2, 2, 1, '#4b4034', .1, .3); t.b(0, .78, 2.5, .13, 0, .75, '#b5b1a7', 'half').b(0, -1.55, 2.3, .14, 0, .35, '#a5a29a', 'trim'); [t.b(-1.25, -.75 + i * .16, .4, .13, 0, .05, '#8f9498', 'trim') for i in range(6)]; return t.b(1.2, .2, .28, .2, 0, .06, '#d9b45a', 'trim')
    def u18(): t = Tile(); t.b(0, 0, 3.6, 3.6, -.3, 0, '#ffffff', 'wall', 0); return t.b(.5, 1.0, .26, .26, 0, .03, '#b9b8b2', 'trim')
    SET = (t0, t1, u2, lambda: pvc(Tile(), 0, .05, 1.45, 1.45), lambda: pvc(Tile(), 0, .05, 2.05, 1.45, 3), u5, u6, u7, u8, u9, u10, u11, t4, t5, t6, u15, u16, u17, u18, t3)
    from PIL import Image
    px = 256; P = 2; A = Image.new('RGB', (px * 5, px * 4)); B = Image.new('RGB', (px * 5, px * 4)); C = Image.new('RGB', (px * 5, px * 4)); mats = {k: shader(k) for k in ('col', 'normal', 'mask')}
    for i, f in enumerate(SET):
        setup_cam(3.2, px, False); t = f(); o = t.done(1, ao=False, angle=30); me = o.data; a = me.color_attributes.new('Mask', 'FLOAT_COLOR', 'CORNER'); M = np.ones((len(me.loops), 4), np.float32)
        for p in me.polygons: M[list(p.loop_indices), :3] = t.mask[p.index]
        a.data.foreach_set('color', M.ravel()); im = {}
        for k, mt in mats.items(): me.materials.clear(); me.materials.append(mt); S.view_settings.view_transform = 'Standard' if k == 'col' else 'Raw'; S.render.filepath = f'{TMP}/{k}.png'; bpy.ops.render.render(write_still=True); im[k] = Image.open(S.render.filepath).convert('RGB')
        at = (i % 5 * px, i // 5 * px); A.paste(im['col'], at); n, m = np.array(im['normal']), np.array(im['mask']); B.paste(Image.fromarray(np.dstack([n[..., 0], n[..., 2], n[..., 1]])), at); C.paste(im['mask'], at)  # mask: red glass, green takes the wall colour
    A.save(OUT + '/facade_col.png', optimize=True); B.save(OUT + '/facade_nrm.png', optimize=True); C.save(OUT + '/facade_msk.png', optimize=True)

def leaves():
    from PIL import Image
    px = 256; rnd = random.Random(1); at = Image.new('RGBA', (512, 512)); mt = shader('col')
    def leaf(m, p, d, L, w, g):
        d = d.normalized(); s = d.cross(Vector((0, 1, 0))).normalized() * w; s = (s + Vector((0, rnd.uniform(-.6, .6) * w, 0))); k = len(m.v); m.v += [p, p + d * L * .45 + s, p + d * L, p + d * L * .45 - s]; m.f.append([k, k + 1, k + 2, k + 3]); m.c.append([g] * 3); m.p.append(0); m.uv.append([(0, 0)] * 4)
    def twig(m, p, d, L, dep, lv, sp):
        q = p + d * L; m.rod(p, q, .006 * (dep + 1) + .003, [.42 if lv else .8] * 3, MATTE, 4)
        n = 6 if lv else 5
        for i in range(n):
            r = p.lerp(q, .25 + .75 * i / (n - 1)); a = rnd.uniform(.4, 1.0) * (1 if i % 2 else -1); e = (Matrix.Rotation(a, 3, 'Y') @ d); e.y = rnd.uniform(-.3, .3)
            if dep: twig(m, r, e.normalized(), L * rnd.uniform(.5, .72), dep - 1, lv, sp)
            if lv:
                for _ in range(5): leaf(m, r + Vector((rnd.uniform(-.1, .1), -rnd.uniform(0, .3), rnd.uniform(-.1, .1))), Matrix.Rotation(rnd.uniform(-1.5, 1.5), 3, 'Y') @ d, rnd.uniform(.11, .18), rnd.uniform(.03, .05), rnd.uniform(.45, 1))
    for i in range(4):
        setup_cam(2, px, True); m = Model('leaf')
        if i < 2:
            for a in (-.62, 0, .6): twig(m, Vector((0, 0, -.98)), Vector((math.sin(a), 0, math.cos(a))), .95, 2, i == 0, 0)
        elif i == 2:
            m.rod((0, 0, -1), (0, 0, .95), .03, [.4] * 3, MATTE, 5)
            for k in range(26):
                z = -.92 + k * .072; L = .95 * (1 - (k / 27) ** 1.4) + .06
                for s in (-1, 1): e = Vector((s * .86, 0, .5)).normalized(); b0 = Vector((0, 0, z)); [leaf(m, b0 + e * L * j / 9, Matrix.Rotation(q, 3, 'Y') @ e, .17, .022, rnd.uniform(.5, 1)) for j in range(9) for q in (-.7, .7, 0)]
        else:
            m.rod((0, 0, -1), (0, 0, 1), .035, [.8] * 3, MATTE, 5)
            for k in range(58):
                t = k / 57; L = .98 * math.sin(math.pi * min(1, .25 + t * .8)) ** .7
                for s in (-1, 1): leaf(m, Vector((0, 0, -.98 + 1.9 * t)), Vector((s, 0, .75)), L, .03, rnd.uniform(.55, 1))
        o = m.done(1, ao=False); o.data.materials.append(mt); S.view_settings.view_transform = 'Standard'; S.render.filepath = TMP + '/leaf.png'; bpy.ops.render.render(write_still=True); a = np.array(Image.open(S.render.filepath).convert('RGBA')); mean = a[a[..., 3] > 200][:, :3].mean(0); k = a[..., 3:] / 255; a[..., :3] = a[..., :3] * (k > .3) + mean * (k <= .3); at.paste(Image.fromarray(a), (i % 2 * px, (1 - i // 2) * px))
    at.save(OUT + '/leaves.png', optimize=True)

what = sys.argv[1:] or ['models', 'tiles', 'leaves', 'cards']
if 'models' in what: cars(); boats(); street(); balconies(); plane(); cockpit(); desk(); trees(); export()
if 'tiles' in what: tiles()
if 'leaves' in what: leaves()

def cards():
    """side views of the trees, for the thousands that stand too far away to be models"""
    from PIL import Image
    bpy.ops.wm.open_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tabletown.blend')); global S; S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = False; S.render.film_transparent = True; S.view_settings.view_transform = 'Standard'; S.render.resolution_x = S.render.resolution_y = 256; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
    names = ['tree_round', 'tree_tall', 'tree_round_bare', 'tree_tall_bare', 'tree_fir', 'tree_cypress', 'tree_palm']; keep = [bpy.data.objects[n] for n in names]
    for o in bpy.data.objects: o.hide_render = True
    m = bpy.data.materials.new('c'); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); out, mix, tr, em = (N.new('ShaderNode' + k) for k in ('OutputMaterial', 'MixShader', 'BsdfTransparent', 'Emission')); a = N.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(OUT + '/leaves.png'); u, w = N.new('ShaderNodeUVMap'), N.new('ShaderNodeUVMap'); u.uv_map, w.uv_map = 'UVMap', 'Part'; L.new(u.outputs[0], t.inputs[0]); sx = N.new('ShaderNodeSeparateXYZ'); L.new(w.outputs[0], sx.inputs[0])
    def M(op, x, y): n = N.new('ShaderNodeMath'); n.operation = op; L.new(x, n.inputs[0]); (L.new(y, n.inputs[1]) if hasattr(y, 'links') else setattr(n.inputs[1], 'default_value', y)); return n.outputs[0]
    bark = M('LESS_THAN', sx.outputs[0], .4); L.new(M('MAXIMUM', M('GREATER_THAN', t.outputs[1], .42), bark), mix.inputs[0]); L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs[0]); L.new(a.outputs[0], em.inputs[0])
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; co = bpy.data.objects.new('c', c); S.collection.objects.link(co); S.camera = co; co.rotation_euler = (math.pi / 2, 0, 0); sheet = Image.new('RGBA', (1024, 512))
    for i, o in enumerate(keep):
        o.hide_render = False; o.data.materials.clear(); o.data.materials.append(m); z = [v.co.z for v in o.data.vertices]; c.ortho_scale = max(z); co.location = (0, -20, max(z) / 2); S.render.filepath = TMP + '/card.png'; bpy.ops.render.render(write_still=True); o.hide_render = True
        d = np.array(Image.open(S.render.filepath).convert('RGBA')).astype(float); k = d[..., 3:] / 255; mean = d[d[..., 3] > 128][:, :3].mean(0); d[..., :3] = d[..., :3] * (k > .3) + mean * (k <= .3); sheet.paste(Image.fromarray(d.astype('uint8')), (i % 4 * 256, i // 4 * 256))
    sheet.save(OUT + '/cards.png', optimize=True)
if 'cards' in what: cards()
