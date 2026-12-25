# Writes what the page loads: the shape as boat-1.bin and so on, and three sheets of light. Run by export.py.
#
# The shape is one gzipped stream, cut into files of less than a megabyte. Unpacked it is a line of JSON, then
# columns of numbers, each stored as steps from the one before and split into low and high bytes, because that
# packs best. shared/model.ts puts them back together.

import glob
import gzip
import struct

KINDS = [k for k in MATERIALS if k in made]


def cell_of(p, small):
    """The boat in blocks, so that the page can leave out those behind the viewer: slice along it, side, inside or out, and small things apart."""
    i = (int((p.y + 7.9) // 1.6), p.x > 0, small)
    if abs(p.x) < 1.08 and -1.62 < p.y < 2.44 and 0.4 < p.z < 2.72:
        return (1, i)
    if -5.46 < p.y < 6.06 and p.z < (arch(0) - 0.05 if TRUNK[0] < p.y < TRUNK[1] and abs(p.x) < 0.92 else deck_y(p.x, p.y) - 0.04) and abs(p.x) < half_at(at(p.y), p.z) - 0.04:
        return (0, i)
    return (2, i)


SMALL = 0.08
columns = {k: [] for k in ('x', 'y', 'z', 'kind', 'thin', 'nx', 'ny', 'nz', 'u', 'v', 'lu', 'lv')}
order, sold, total = [], [], 0
for t in lit + panes:
    mesh = t.data
    mesh.calc_loop_triangles()
    ways = np.empty(len(mesh.loops) * 3, np.float32)
    mesh.corner_normals.foreach_get('vector', ways)
    ways = ways.reshape(-1, 3)
    spots = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers['spot'].data.foreach_get('uv', spots)
    spots = spots.reshape(-1, 2).astype(np.float64)
    thin = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers['thin'].data.foreach_get('uv', thin)
    thin = thin.reshape(-1, 2)[:, 0]
    if 'light' in mesh.uv_layers:
        places = np.empty(len(mesh.loops) * 2, np.float32)
        mesh.uv_layers['light'].data.foreach_get('uv', places)
        places = places.reshape(-1, 2)
    else:
        places = np.zeros((len(mesh.loops), 2), np.float32)
    names = [m.name for m in mesh.materials]
    # repeats of the picture are counted from near the middle of each piece, to keep the numbers small
    parent = list(range(len(mesh.vertices)))

    def root(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for p in mesh.polygons:
        a = root(p.vertices[0])
        for v in p.vertices[1:]:
            parent[root(v)] = a
    groups = {}
    for p in mesh.polygons:
        _, _, _, _, _, _, across, along = MATERIALS[names[p.material_index]]
        r = slice(p.loop_start, p.loop_start + p.loop_total)
        spots[r] = spots[r] / (across, along)
        if MATERIALS[names[p.material_index]][0] != DECAL:
            groups.setdefault((root(p.vertices[0]), p.material_index), []).append(r)
    for rs in groups.values():
        q = np.concatenate([spots[r] for r in rs])
        off = np.round((q.min(0) + q.max(0)) / 2)
        far = (np.abs(q - off) > 7.5).any()
        for r in rs:
            # a rope of sixty repeats is counted afresh every few of them
            spots[r] -= np.round(spots[r].mean(0) / 6) * 6 if far else off
            most = np.abs(spots[r]).max()
            if most > 7.9:  # one long face, such as a stay: its picture is stretched, which nobody can see on a wire
                spots[r] *= 7.9 / most
    extent = {}
    for v in mesh.vertices:
        low, high = extent.setdefault(root(v.index), ([9e9] * 3, [-9e9] * 3))
        for a in range(3):
            low[a], high[a] = min(low[a], v.co[a]), max(high[a], v.co[a])
    small = {r: math.dist(*e) < SMALL for r, e in extent.items()}
    tris = {}
    for tri in mesh.loop_triangles:
        c = sum((mesh.vertices[v].co for v in tri.vertices), Vector()) / 3
        tris.setdefault(cell_of(c, small[root(tri.vertices[0])]) if t.name == 'boat' else (0, (0, False, False)), []).append(tri)
    found = {}
    part_first, cells = len(order), []
    for key in sorted(tris):
        first = len(order)
        low, high = [9e9] * 3, [-9e9] * 3
        for tri in tris[key]:
            kind = KINDS.index(names[mesh.polygons[tri.polygon_index].material_index])
            for loop, v in zip(tri.loops, tri.vertices):
                co, n = mesh.vertices[v].co, ways[loop]
                row = (round(co.x * 4000), round(co.z * 4000), round(-co.y * 4000), kind, round(float(thin[loop]) * 10000), *(max(-127, min(127, round(float(c) * 127))) for c in (n[0], n[2], -n[1])),
                       round(spots[loop][0] * 4096), round(spots[loop][1] * 4096), round(float(places[loop][0]) * 65535), round((1 - float(places[loop][1])) * 65535))
                if row not in found:
                    found[row] = total
                    total += 1
                    for k, value in zip(columns, row):
                        columns[k].append(value)
                order.append(found[row])
                for a, value in enumerate((co.x, co.z, -co.y)):
                    low[a], high[a] = min(low[a], value), max(high[a], value)
        cells.append({'where': key[0], 'small': key[1][2], 'first': first, 'count': len(order) - first, 'low': [round(c, 3) for c in low], 'high': [round(c, 3) for c in high]})
    o = t.location
    sold.append({'name': t.name, 'at': [round(o.x, 4), round(o.z, 4), round(-o.y, 4)], 'first': part_first, 'count': len(order) - part_first, 'cells': cells})
    body = next((p.body for p in parts if p.name == t.name), None)
    if body:
        way = lambda v, o=Vector(): [round(c, 5) for c in ((v - o).x, (v - o).z, -(v - o).y)]  # noqa: E731
        shapes = []
        for word, middle, *rest in body['pieces']:
            piece = {'shape': word, 'at': way(vec(middle), o)}
            if word == 'box':
                piece |= {'half': [round(h, 5) for h in rest[0]], 'axes': [way(vec(a).normalized()) for a in rest[1]]}
            elif word == 'round':
                piece |= {'axis': way(vec(rest[0]).normalized()), 'radius': rest[1], 'half': rest[2]}
            else:
                piece['radius'] = rest[0]
            shapes.append(piece)
        sold[-1]['body'] = {'mass': body['mass'], 'feel': body['feel'], 'pieces': shapes}
exec(compile(open(os.path.join(HERE, 'sight.py')).read(), 'sight.py', 'exec'))
boxes = []
for thing in bpy.data.objects:
    if thing.type != 'EMPTY':
        continue
    kind, name = thing.name.split('-', 1)
    o, s = thing.location, thing.scale
    box = {'kind': kind, 'name': name, 'at': [round(o.x, 4), round(o.z, 4), round(-o.y, 4)], 'turn': round(thing.rotation_euler.z, 5)}
    if kind != 'spot':
        box['half'] = [round(s.x, 4), round(s.z, 4), round(s.y, 4)]
    for flag in ('rail', 'pane'):
        if flag in thing:
            box[flag] = True
    boxes.append(box)


def steps(values, wide):
    a = np.array(values, np.int64)
    d = np.diff(a, prepend=0) & ((1 << (8 * wide)) - 1)
    return b''.join(((d >> (8 * i)) & 255).astype(np.uint8).tobytes() for i in range(wide))


# a corner is mostly new or one of the last few, so what is stored is how far it lies behind the newest
newest, behind = 0, []
for i in order:
    behind.append(newest - i)
    newest = max(newest, i + 1)
b = np.array(behind, np.int64)
packed = b''.join(((b >> (8 * i)) & 255).astype(np.uint8).tobytes() for i in range(3))
stuff = []
for k in KINDS:
    layer, tint, metal, rough, varnish, relief, _, _ = MATERIALS[k]
    stuff.append({'name': k, 'layer': layer, 'tint': [round(c, 4) for c in tint], 'metal': metal, 'rough': rough, 'varnish': varnish, 'relief': relief})
words = json.dumps({'corners': total, 'count': len(order), 'materials': stuff, 'parts': sold, 'boxes': boxes, 'sight': sight}, separators=(',', ':')).encode()
data = struct.pack('<I', len(words)) + words + b''.join(steps(v, 1 if k in ('kind', 'thin', 'nx', 'ny', 'nz') else 2) for k, v in columns.items()) + packed
squeezed = gzip.compress(data, 9, mtime=0)
for old in glob.glob(os.path.join(SHARED, 'boat-*.bin')):
    os.remove(old)
PIECE = 900_000
for i in range(0, len(squeezed), PIECE):
    with open(os.path.join(SHARED, f'boat-{i // PIECE + 1}.bin'), 'wb') as file:
        file.write(squeezed[i:i + PIECE])
say(len(order) // 3, 'triangles,', total, 'corners,', len(data) // 1000, 'kB, packed', len(squeezed) // 1000, 'kB;', count, 'solids')

# ---------------------------------------------------------------- light, stored as cube roots, which keeps dim places fine

SKY_MOST, CABIN_MOST, DECK_MOST = 1.1, 0.5, 0.35
os.makedirs(os.path.join(SHARED, 'light'), exist_ok=True)


def sheet_out(name, a, quality):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.dstack([a[::-1], np.ones((SIZE, SIZE), np.float32)]).astype(np.float32).ravel())
    path = os.path.join(SHARED, 'light', name + '.webp')
    im.file_format = 'WEBP'
    im.save(filepath=path, quality=quality)
    say(name, os.path.getsize(path) // 1000, 'kB')


root_ = lambda a, most: np.cbrt(np.clip(a / most, 0, 1))  # noqa: E731
# where next to nothing arrives it is said to come from everywhere, not from wherever chance had it
share = np.clip((light['ways'][..., :2] + 0.004) / (light['ways'][..., 2:3] + 0.008), 0, 1)


def tinted(a, most):
    """The cube root of the brightness, times the plain colour: small faults of packing then stay small in dim places."""
    bright = np.maximum(a @ np.array([0.3, 0.55, 0.15], np.float32), 1e-7)[..., None]
    return np.clip(0.8 * a / bright * np.cbrt(np.clip(bright / most, 0, 1)), 0, 1)


sheet_out('sky', tinted(light['sky'], SKY_MOST), 90)
sheet_out('ways', np.dstack([share, root_(light['deck'][..., :1], DECK_MOST)]), 62)
sheet_out('lamps', tinted(light['cabin'], CABIN_MOST), 90)
