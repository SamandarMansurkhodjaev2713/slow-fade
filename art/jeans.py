"""Straight-leg jeans that walk with nobody in them.

Cloth is simulated over moving legs, then the legs are thrown away and the cloth is
kept as twelve moments of one step. pack.py measures the wear and writes the file for the page.
The pair walks towards +y: column M of a seat row is the front centre, column 0 the back.
Units are metres.  blender -b -P jeans.py -- [straight|taper|wide]
"""
import bpy, bmesh, math, sys, os
import numpy as np
from mathutils import Vector, noise

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FULL = True
CUT = next((a for a in ARGS if a in ('straight', 'taper', 'wide')), 'straight')
# leg radius at thigh, knee and hem; swing of the hip in degrees; frames per second of a 36 frame step
THIGH, KNEER, HEMR, SWING, FPS = {
    'straight': (.104, .081, .074, 24, 34),
    'taper': (.106, .074, .061, 21, 37),
    'wide': (.116, .098, .094, 26, 30),
}[CUT]
HERE = os.path.dirname(os.path.abspath(__file__))
M, K = (60, 16) if FULL else (36, 10)          # half waist, crotch
RT, RL = (30, 104) if FULL else (18, 60)       # torso rows, leg rows
WAIST, CROTCH, HEM = 1.03, .775, .045
HIP, KNEE = Vector((.092, 0, .93)), .50
CYCLE, SETTLE, SAMPLES = 36, 28, 12

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.fps = FPS
S.frame_start, S.frame_end = 1, SETTLE + CYCLE * 2 + 1


def lerp(a, b, t): return a + (b - a) * t
def smooth(t): t = max(0, min(1, t)); return t * t * (3 - 2 * t)


def torso_ring(z):
    """Half axes of the trunk at height z: waist, then seat."""
    t = smooth((WAIST - z) / (WAIST - .86))
    return lerp(.150, .188, t), lerp(.108, .132, t), lerp(0, -.012, t)


GRID = {}


def build():
    v, uv_of, faces, fuv = [], [], [], []
    idx = {}

    def add(key, p):
        if key not in idx:
            idx[key] = len(v)
            v.append(p)
        return idx[key]

    # outer half ring, side s: j=0 front centre, j=M back centre
    def outer(s, j, z):
        a, b, cy = torso_ring(z)
        th = math.pi * j / M
        return Vector((s * a * math.sin(th), -b * math.cos(th) + cy, z))

    def crotch(k):
        """Front centre to back centre, under the body."""
        t = k / K
        a, b, cy = torso_ring(CROTCH + .02)
        return Vector((0, lerp(-b, b, t) + cy, CROTCH + .02 - .055 * math.sin(math.pi * t)))

    def leg_ring(s, i, r):
        """r: 0 at the crotch, RL at the hem. Same count of points as outer half + crotch."""
        t = r / RL
        n = M + K
        top = outer(s, i, CROTCH + .02) if i <= M else crotch(K - (i - M))
        z = lerp(CROTCH + .0, HEM, t)
        rad = lerp(THIGH, KNEER, smooth(t / .42)) if t < .42 else lerp(KNEER, HEMR, (t - .42) / .58)
        cx = s * lerp(.100, .090, t)
        # the middle of the crotch faces the other leg, so the outseam runs straight down
        ang = 2 * math.pi * (i - (M + K / 2)) / n + math.pi * 1.5
        c = Vector((cx + s * rad * math.sin(ang), -rad * 1.05 * math.cos(ang), z))
        w = smooth(t / .16)
        p = top.lerp(c, w)
        p.z = lerp(top.z, z, smooth(t / .10)) if t < .10 else z
        return p

    for s in (-1, 1):
        ring = lambda r, j: add(('t', r, j if 0 < j < M else ('c', j), s if 0 < j < M else 0), outer(s, j, lerp(WAIST, CROTCH + .02, r / RT)))
        for r in range(RT + 1):
            for j in range(M + 1): GRID[('ring', s, r, j)] = ring(r, j)
        for r in range(RT):
            for j in range(M):
                f = [ring(r, j), ring(r, j + 1), ring(r + 1, j + 1), ring(r + 1, j)]
                w = [(s, j, -RT + r), (s, j + 1, -RT + r), (s, j + 1, -RT + r + 1), (s, j, -RT + r + 1)]
                if s < 0: f.reverse(); w.reverse()
                faces.append(f); fuv.append(w)
        n = M + K

        def lp(r, i):
            i %= n
            if r == 0:
                if i <= M: return ring(RT, i)
                return add(('k', K - (i - M)), crotch(K - (i - M)))
            return add(('l', s, r, i), leg_ring(s, i, r))
        for r in range(RL + 1):
            for i in range(n): GRID[('leg', s, r, i)] = lp(r, i)
        for r in range(RL):
            for i in range(n):
                f = [lp(r, i), lp(r, i + 1), lp(r + 1, i + 1), lp(r + 1, i)]
                w = [(s, i, r), (s, i + 1, r), (s, i + 1, r + 1), (s, i, r + 1)]
                if s < 0: f.reverse(); w.reverse()
                faces.append(f); fuv.append(w)
    me = bpy.data.meshes.new('jeans')
    me.from_pydata(v, [], faces)
    # UV in tenths of a metre of cloth, so the twill has one scale everywhere
    lay = me.uv_layers.new(name='cloth')
    step_u = .60 / (M + K)
    k = 0
    for f in fuv:
        for (s, i, r) in f:
            y = r * (CROTCH - HEM) / RL if r >= 0 else r * (WAIST - CROTCH) / RT
            lay.data[k].uv = ((.5 + s * (.02 + i * step_u) * .75), .30 + y * -.0 + (y + .0) * .68 - .0)
            k += 1
    me.validate(); me.update()
    o = bpy.data.objects.new('jeans', me)
    bpy.context.collection.objects.link(o)
    g = o.vertex_groups.new(name='pin')
    for q in me.vertices:
        z = q.co.z
        w = 1 if z > WAIST - .038 else max(0, 1 - (WAIST - .038 - z) / .05) * .9
        if w > 0: g.add([q.index], w, 'REPLACE')
    return o


def blob(name, rows, seg=40):
    """Lathe around z from (z, rx, ry, cx, cy) rows."""
    v, f = [], []
    for z, rx, ry, cx, cy in rows:
        for i in range(seg):
            a = 2 * math.pi * i / seg
            v.append((cx + rx * math.cos(a), cy + ry * math.sin(a), z))
    for r in range(len(rows) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            f.append((r * seg + i, (r + 1) * seg + i, (r + 1) * seg + j, r * seg + j))
    f.append(tuple(range(seg))); f.append(tuple(reversed(range((len(rows) - 1) * seg, len(rows) * seg))))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    o.modifiers.new('c', 'COLLISION')
    o.collision.thickness_outer = .004; o.collision.cloth_friction = 3; o.collision.damping = .6
    return o


def body():
    P = bpy.data.objects.new('pelvis', None); bpy.context.collection.objects.link(P)
    trunk = blob('trunk', [(1.06, .138, .096, 0, 0), (.99, .152, .108, 0, -.002), (.92, .172, .121, 0, -.008), (.86, .170, .120, 0, -.010), (.82, .160, .114, 0, -.008), (.78, .130, .100, 0, 0), (.745, .07, .07, 0, 0)])
    trunk.parent = P
    legs = {}
    for s in (-1, 1):
        H = bpy.data.objects.new('hip%d' % s, None); bpy.context.collection.objects.link(H); H.parent = P; H.location = (s * HIP.x, 0, HIP.z)
        L = HIP.z - KNEE
        th = blob('thigh', [(-.0 + .02, .070, .078, 0, 0), (-.08, .090, .098, 0, 0), (-.18, .086, .093, 0, 0), (-.30, .066, .070, 0, 0), (-L + .02, .055, .060, 0, 0), (-L - .035, .045, .052, 0, 0)])
        th.parent = H
        Kn = bpy.data.objects.new('knee%d' % s, None); bpy.context.collection.objects.link(Kn); Kn.parent = H; Kn.location = (0, 0, -L)
        sh = blob('shin', [(.045, .046, .052, 0, 0), (0, .054, .060, 0, 0), (-.12, .052, .060, 0, .010), (-.28, .040, .044, 0, .008), (-.42, .034, .040, 0, 0), (-.50, .034, .040, 0, 0)])
        sh.parent = Kn
        legs[s] = (H, Kn)
    end = S.frame_end + 1
    for fr in range(1, end + 1):
        ramp = smooth((fr - 6) / (SETTLE - 6)) if fr < SETTLE else 1
        ph = 2 * math.pi * (fr - SETTLE) / CYCLE
        P.location = (.012 * math.sin(ph) * ramp, 0, (.012 * math.cos(2 * ph) - .010) * ramp)
        P.rotation_euler = (math.radians(3) * ramp, math.radians(2.5) * math.sin(ph) * ramp, math.radians(6) * math.sin(ph) * ramp)
        P.keyframe_insert('location', frame=fr); P.keyframe_insert('rotation_euler', frame=fr)
        for s, (H, Kn) in legs.items():
            p = ph + (0 if s > 0 else math.pi)
            hip = math.radians(4 + SWING * math.cos(p)) * ramp
            # knee flexes through the swing, a little at heel strike
            sw = max(0, math.sin(p + math.pi * 1.12))
            kn = math.radians(7 + 56 * sw ** 1.6 + 8 * max(0, math.cos(p - .7)) ** 4) * ramp
            H.rotation_euler = (hip, 0, 0); Kn.rotation_euler = (-kn, 0, 0)
            H.keyframe_insert('rotation_euler', frame=fr); Kn.keyframe_insert('rotation_euler', frame=fr)
    return P


o = build()
REST = np.array([q.co[:] for q in o.data.vertices], 'f')
P = body()
# the waistband rides with the pelvis: a hook per axis would drift, so parent the pinned goal
h = o.modifiers.new('ride', 'HOOK'); h.object = P; h.vertex_group = 'pin'
S.frame_set(1); bpy.context.view_layer.update(); h.matrix_inverse = P.matrix_world.inverted()
c = o.modifiers.new('cloth', 'CLOTH')
cs = c.settings
cs.quality = 8 if FULL else 7
cs.mass = .42 if FULL else .5
cs.tension_stiffness = cs.compression_stiffness = 140
cs.shear_stiffness = 40
cs.bending_stiffness = 2.2 if FULL else 3.5
cs.tension_damping = cs.compression_damping = 12
cs.bending_damping = 1.2
cs.air_damping = 1.4
cs.vertex_group_mass = 'pin'
c.collision_settings.collision_quality = 4
c.collision_settings.distance_min = .004
c.collision_settings.use_self_collision = FULL
c.collision_settings.self_distance_min = .003
c.point_cache.frame_start, c.point_cache.frame_end = 1, S.frame_end

import time
t0 = time.time()
snap = {}
want = {SETTLE + CYCLE + i * CYCLE // SAMPLES: i for i in range(SAMPLES + 1)}
for fr in range(1, S.frame_end + 1):
    S.frame_set(fr)
    if fr in want:
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
        a = np.empty(len(m.vertices) * 3, 'f'); m.vertices.foreach_get('co', a); snap[want[fr]] = a.reshape(-1, 3); e.to_mesh_clear()
print('SIM', round(time.time() - t0, 1), 's', len(o.data.vertices), 'verts')
seq = np.stack([snap[i] for i in range(SAMPLES)])
gap = snap[SAMPLES] - snap[0]
print('LOOP GAP mm', round(float(np.abs(gap).max() * 1000), 1))
for i in range(SAMPLES): seq[i] = seq[i] - gap * (i / SAMPLES)   # close the loop

# two light smoothing passes take out solver noise and leave the folds
ed = np.empty(len(o.data.edges) * 2, 'i'); o.data.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2)
deg = np.zeros(len(o.data.vertices)); np.add.at(deg, ed[:, 0], 1); np.add.at(deg, ed[:, 1], 1)
edge = np.zeros(len(deg), bool)
cnt = {}
for q in o.data.polygons:
    for e in q.edge_keys: cnt[e] = cnt.get(e, 0) + 1
for (a, b), n in cnt.items():
    if n == 1: edge[a] = edge[b] = True


def around(p):
    t = np.zeros_like(p); np.add.at(t, ed[:, 0], p[ed[:, 1]]); np.add.at(t, ed[:, 1], p[ed[:, 0]])
    return t / deg[:, None]


for i in range(SAMPLES):
    for _ in range(2):
        d = (around(seq[i]) - seq[i]) * .5; d[edge] = 0; seq[i] += d
    # the hem is a sewn edge: smooth it along itself only
    be = np.array([e for e, n in cnt.items() if n == 1])
    for _ in range(14):
        t = np.zeros_like(seq[i]); np.add.at(t, be[:, 0], seq[i][be[:, 1]]); np.add.at(t, be[:, 1], seq[i][be[:, 0]])
        d = t / 2 - seq[i]; d[~edge] = 0; seq[i] += d * .5

# lay the cloth out as two regular sheets a side: seat (rows down, front to back) and leg (from the inseam round)
order = []
for s in (-1, 1):
    order += [GRID[('ring', s, r, j)] for r in range(RT + 1) for j in range(M + 1)]
    order += [GRID[('leg', s, r, (c + M + K // 2) % (M + K))] for r in range(RL + 1) for c in range(M + K + 1)]
order = np.array(order)
np.savez_compressed(HERE + '/walk-%s.npz' % CUT, seq=seq[:, order], rest=REST[order], size=[M, K, RT, RL])

# keep only the cloth; every sample becomes a shape key
for q in list(bpy.data.objects):
    if q is not o: bpy.data.objects.remove(q)
o.modifiers.clear()
o.data.vertices.foreach_set('co', seq[0].ravel()); o.data.update()
o.shape_key_add(name='basis')
for i in range(1, SAMPLES):
    k = o.shape_key_add(name='step%02d' % i, from_mix=False); k.value = 0; k.data.foreach_set('co', seq[i].ravel())
bpy.ops.wm.save_as_mainfile(filepath=HERE + '/jeans-%s.blend' % CUT, compress=True)
print('DONE', CUT, round(time.time() - t0, 1))
