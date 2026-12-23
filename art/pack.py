"""Measures wear on a simulated walk and packs it for the page: public/models/<cut>.bin.

Nothing here is painted. A place fades where the cloth stays proud of its surroundings through
the step (it meets the world first) and where its bend keeps changing (the dye cracks there).
Positions are kept to a tenth of a millimetre as differences between neighbours and between
steps, which gzip then folds several times.  blender -b -P pack.py -- straight taper wide
"""
import gzip, json, math, os, struct, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'models')
UNIT, PERIOD = 1e-4, {'straight': 36 / 34, 'taper': 36 / 37, 'wide': 36 / 30}
os.makedirs(OUT, exist_ok=True)
RAYS, REACH = 28, .4
GOLD = math.pi * (3 - math.sqrt(5))
DIRS = [Vector((math.sqrt((k + .5) / RAYS) * math.cos(k * GOLD), math.sqrt((k + .5) / RAYS) * math.sin(k * GOLD), math.sqrt(1 - (k + .5) / RAYS))) for k in range(RAYS)]

for cut in sys.argv[sys.argv.index('--') + 1:]:
    d = np.load(os.path.join(HERE, 'walk-%s.npz' % cut))
    seq, rest = d['seq'], d['rest']
    M, K, RT, RL = (int(v) for v in d['size'])
    N = M + K
    phases, count = seq.shape[:2]
    half, seat = count // 2, (RT + 1) * (M + 1)

    # Blender: walks to +y, z up. The page: walks to +z, y up. Sides change places with the half turn,
    # and columns are counted again from the front centre
    turn = []
    for side in (1, 0):
        turn += [side * half + r * (M + 1) + (M - j) for r in range(RT + 1) for j in range(M + 1)]
        turn += [side * half + seat + r * (N + 1) + (N - c) for r in range(RL + 1) for c in range(N + 1)]
    seq, rest = seq[:, turn], rest[turn]
    seq = np.stack([-seq[..., 0], seq[..., 2], seq[..., 1]], -1)

    quads = []
    for side in (0, 1):
        for base, cols, rows in ((side * half, M + 1, RT + 1), (side * half + seat, N + 1, RL + 1)):
            for r in range(rows - 1):
                for c in range(cols - 1):
                    a = base + r * cols + c
                    quads.append((a, a + cols, a + cols + 1, a + 1) if side else (a, a + 1, a + cols + 1, a + cols))
    # points on shared edges exist twice: weld them for everything that looks at neighbours
    _, first, weld = np.unique(np.round(seq[0] * 1e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    fc = weld[np.array(quads)]
    P = seq[:, first]
    n = P.shape[1]
    ed = np.unique(np.sort(np.concatenate([fc[:, [0, 1]], fc[:, [1, 2]], fc[:, [2, 3]], fc[:, [3, 0]]]), axis=1), axis=0)
    deg = np.bincount(ed.ravel(), minlength=n).astype(float)

    def around(p):
        t = np.zeros_like(p); np.add.at(t, ed[:, 0], p[ed[:, 1]]); np.add.at(t, ed[:, 1], p[ed[:, 0]])
        return t / deg.reshape((-1,) + (1,) * (p.ndim - 1))

    def wide(p, times):
        for _ in range(times): p = p * .5 + around(p) * .5
        return p
    rows_of = np.concatenate([np.repeat(np.arange(RT + 1), M + 1), np.repeat(np.arange(RT, RT + RL + 1), N + 1)] * 2)
    row = np.zeros(n, int); row[weld] = rows_of
    border = (row == 0) | (row == RT + RL)

    fine, broad, normal = [], [], []
    for i in range(phases):
        p = P[i]
        nn = np.cross(p[fc[:, 2]] - p[fc[:, 0]], p[fc[:, 3]] - p[fc[:, 1]])
        vn = np.zeros_like(p)
        for c4 in range(4): np.add.at(vn, fc[:, c4], nn)
        vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
        normal.append(vn)
        fine.append(((p - wide(p, 5)) * vn).sum(1))      # folds a few centimetres wide
        broad.append(((p - wide(p, 28)) * vn).sum(1))    # the knee and the seat as a whole
    fine, broad = np.stack(fine), np.stack(broad)
    fine[:, border] = 0; broad[:, border] = 0
    outward = (normal[0] * (P[0] - np.array([0, .5, 0])))[:, [0, 2]].sum()
    assert outward > 0, 'normals look inside'
    level = lambda a, q=97: np.clip(a / np.percentile(a, q), 0, 1)
    proud = level(np.clip(fine, 0, None).mean(0)) * .75 + level(np.clip(broad, 0, None).mean(0)) * .35
    flex = level(wide(fine.std(0), 1))
    wear = np.stack([np.clip(wide(proud, 1), 0, 1), flex], 1)

    ao = np.ones((phases, n))
    fl = fc.tolist()
    for i in range(phases):
        tree = BVHTree.FromPolygons(P[i].tolist(), fl)
        for q in range(n):
            up = Vector(normal[i][q]); t = up.orthogonal().normalized(); b = up.cross(t); at = Vector(P[i][q]) + up * .004
            hit = 0
            for r in DIRS:
                h = tree.ray_cast(at, t * r.x + b * r.y + up * r.z, REACH)
                if h[0] is not None: hit += 1 - h[3] / REACH * .7
            ao[i, q] = 1 - hit / RAYS
        ao[i] = wide(ao[i], 1)
    ao, wear = ao[:, weld], wear[weld]

    # metres of cloth per column for every row, read from the pattern before it hangs
    girth = lambda points: float(np.linalg.norm(np.diff(points, axis=0), axis=1).sum())
    pitch = [girth(rest[r * (M + 1):(r + 1) * (M + 1)]) / M for r in range(RT)]
    pitch.append(pitch[-1])
    pitch += [girth(rest[seat + r * (N + 1):seat + (r + 1) * (N + 1)]) / N for r in range(1, RL + 1)]
    z = [rest[r * (M + 1) + M // 4][2] for r in range(RT + 1)] + [rest[seat + r * (N + 1) + 30][2] for r in range(1, RL + 1)]
    rows = [0.0]
    for a, b in zip(z, z[1:]): rows.append(rows[-1] + float(a - b))

    # the foot that carries the weight must not slide: ground speed is the speed of the lowest hem
    speed = []
    for k in (0, 1):
        hem = seq[:, k * half + seat + RL * (N + 1):(k + 1) * half].mean(1)
        v = np.roll(hem[:, 2], -1) - np.roll(hem[:, 2], 1)
        speed.append(-float(np.median(v[np.argsort(hem[:, 1])[:4]])) / 2 * phases)
    stride = float(np.mean(speed))

    q = np.round(seq / UNIT).astype(np.int32)
    step = np.diff(q, axis=0, prepend=np.zeros_like(q[:1]))
    run = np.diff(step, axis=1, prepend=np.zeros_like(step[:, :1]))
    flat = run.transpose(0, 2, 1).ravel().astype(np.int16).view(np.uint16)
    head = json.dumps({'size': [M, K, RT, RL], 'phases': phases, 'count': count, 'unit': UNIT, 'stride': round(stride, 4), 'period': round(PERIOD[cut], 4),
                       'pitch': [round(p, 6) for p in pitch], 'rows': [round(p, 5) for p in rows]}).encode()
    head += b' ' * (-len(head) % 4)
    soft = np.round(np.clip(ao, 0, 1) * 31).astype(np.uint8) * 8
    soft = np.diff(soft.astype(np.int16), axis=0, prepend=np.zeros((1, count), np.int16)).astype(np.uint8)
    body = struct.pack('<I', len(head)) + head + (flat & 255).astype(np.uint8).tobytes() + (flat >> 8).astype(np.uint8).tobytes() + soft.tobytes() + np.round(np.clip(wear, 0, 1) * 255).astype(np.uint8).tobytes()
    data = gzip.compress(body, 9, mtime=0)
    with open(os.path.join(OUT, cut + '.bin'), 'wb') as f: f.write(data)
    print('PACK', cut, 'points', count, 'KB', round(len(data) / 1024), 'stride', round(stride, 3), [round(s, 2) for s in speed], 'wear', wear.mean(0).round(3), 'ao', ao.mean().round(3), 'height', seq[..., 1].min().round(3), seq[..., 1].max().round(3))
