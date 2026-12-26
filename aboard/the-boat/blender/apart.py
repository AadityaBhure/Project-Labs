# Keeps surfaces apart that lie in one plane and look the same way, such as a trim on a board of the same thickness.
# Drawn like that they fight for the same pixels, and flicker as the boat moves. Run by boat.py, after all shapes.

CLOSE, APART = 0.00035, 0.00075  # metres; places are stored in steps of a quarter of a millimetre
# these go behind when they meet others: the ends of floors and linings, and the dark of a gap
BEHIND = {'sole', 'dark', 'black', 'boards', 'white', 'red', 'cream', 'blue'}


def flat_faces():
    """Every flat face, with its plane. Shapes, pieces and corners are kept, so that they can be moved."""
    out = []
    for shape in [boat, *parts]:
        for face, name in zip(shape.faces, shape.names):
            p = [shape.points[i] for i in face]
            n = Vector()
            for k in range(1, len(p) - 1):
                n += (p[k] - p[0]).cross(p[k + 1] - p[0])
            if n.length < 1.2e-5:
                continue
            area = n.length / 2
            n.normalize()
            d = n.dot(p[0])
            if any(abs(n.dot(q) - d) > 2e-4 for q in p):
                continue
            if shape is boat and face[0] >= HULL_ENDS and all((m := most_at(q)) is not None and abs(q.x) > m - 0.001 for q in p):
                continue  # pressed against the hull, out of sight
            out.append((shape, shape.piece_of(face[0]), name, face, p, n, d, area))
    return out


def shared(p, q, n):
    """How much of two faces in one plane overlaps."""
    a = n.cross(UP if abs(n.z) < 0.9 else X).normalized()
    b = n.cross(a)
    ring, other = ([(c.dot(a), c.dot(b)) for c in r] for r in (p, q))
    for i, (x0, y0) in enumerate(other):
        x1, y1 = other[(i + 1) % len(other)]
        side = [(x1 - x0) * (y - y0) - (y1 - y0) * (x - x0) for x, y in ring]
        kept = []
        for k, c in enumerate(ring):
            m = (k + 1) % len(ring)
            if side[k] >= 0:
                kept.append(c)
            if (side[k] > 0) != (side[m] > 0) and abs(side[k] - side[m]) > 1e-12:
                t = side[k] / (side[k] - side[m])
                kept.append((c[0] + (ring[m][0] - c[0]) * t, c[1] + (ring[m][1] - c[1]) * t))
        ring = kept
        if len(ring) < 3:
            return 0.0
    return abs(sum(c[0] * ring[(k + 1) % len(ring)][1] - c[1] * ring[(k + 1) % len(ring)][0] for k, c in enumerate(ring))) / 2


for round_ in range(6):
    found = flat_faces()
    planes, sizes = {}, {}
    for number, (shape, piece, name, face, p, n, d, area) in enumerate(found):
        key = (round(n.x * 50), round(n.y * 50), round(n.z * 50), round(d / 0.001))
        planes.setdefault(key, []).append(number)
        which = (id(shape), piece, key[:3])
        sizes[which] = sizes.get(which, 0) + area
    push, fights = {}, 0
    for key, numbers in planes.items():
        near_ = numbers + planes.get((*key[:3], key[3] + 1), [])
        if len(near_) < 2:
            continue
        reach = {i: ([min(q[a] for q in found[i][4]) for a in range(3)], [max(q[a] for q in found[i][4]) for a in range(3)]) for i in near_}
        near_.sort(key=lambda i: reach[i][0][1])
        own = set(numbers)
        for a, i in enumerate(near_):
            for j in near_[a + 1:]:
                if reach[j][0][1] > reach[i][1][1] + 1e-3:
                    break
                if i not in own and j not in own or any(reach[i][1][k] < reach[j][0][k] - 1e-3 or reach[j][1][k] < reach[i][0][k] - 1e-3 for k in (0, 2)):
                    continue
                one, two = found[i], found[j]
                if one[0] is two[0] and one[1] == two[1] or one[5].dot(two[5]) < 0.9995:
                    continue
                gap = two[5].dot(one[4][0]) - two[6]
                if abs(gap) > CLOSE or shared(one[4], two[4], one[5]) < 1.5e-5:
                    continue
                fights += 1
                # who goes on top: not what belongs behind, else what is in front already, else the smaller one
                back = (one[2] in BEHIND, two[2] in BEHIND)
                size = [sizes[id(q[0]), q[1], (round(q[5].x * 50), round(q[5].y * 50), round(q[5].z * 50))] for q in (one, two)]
                if back[0] != back[1]:
                    top, below = (two, one) if back[0] else (one, two)
                elif abs(size[0] - size[1]) > 1e-9:
                    top, below = (one, two) if size[0] < size[1] else (two, one)
                else:
                    top, below = (one, two) if (one[1], i) > (two[1], j) else (two, one)
                far = below[5].dot(top[4][0]) - below[6]
                moved, way_ = (below, -1) if back[0] != back[1] else (top, 1)
                which = (id(moved[0]), moved[1], key[:3])
                old = push.get(which)
                if old is None or old[2] < APART - far:
                    push[which] = (moved, way_, APART - far)
    if not fights:
        break
    of = {}
    for one in found:
        of.setdefault((id(one[0]), one[1]), []).append(one)
    for (shape, piece, _, _, _, n, d, _), way_, far in push.values():
        moving = {i for one in of[id(shape), piece] if one[5].dot(n) > 0.9995 and abs(one[6] - d) < 3e-4 for i in one[3]}
        for i in moving:
            shape.points[i] += n * far * way_
    print(f'BOAT apart: {fights} pairs of faces in one plane, {len(push)} pieces moved', flush=True)
