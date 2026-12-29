# Turns the gathered shapes into meshes with real materials, bakes their light and writes the page's files. Run by boat.py.

import json
import time

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
began = time.time()
say = lambda *words: print(f'BOAT {time.time() - began:.0f} s:', *words, flush=True)  # noqa: E731
SHARED = os.path.normpath(os.path.join(HERE, '..', 'shared'))


def material(name):
    layer, tint, metal, rough, varnish, relief, across, along = MATERIALS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shade = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    path = os.path.join(SHARED, 'materials', LAYERS[layer] + '.webp')
    shade.inputs['Metallic'].default_value = metal
    shade.inputs['Roughness'].default_value = 0.4 if not varnish else 0.25
    if metal:
        shade.inputs['Roughness'].default_value = 0.25
    relief_path = path.replace('.webp', '-relief.webp')
    if os.path.exists(relief_path) and not name.startswith('lamp'):
        feel = nodes.new('ShaderNodeTexImage')
        feel.image = bpy.data.images.load(relief_path, check_existing=True)
        feel.image.colorspace_settings.name = 'Non-Color'
        split, share = nodes.new('ShaderNodeSeparateColor'), nodes.new('ShaderNodeMath')
        share.operation, share.use_clamp = 'MULTIPLY', True
        share.inputs[1].default_value = rough
        links.new(feel.outputs[0], split.inputs[0])
        links.new(split.outputs[2], share.inputs[0])
        links.new(share.outputs[0], shade.inputs['Roughness'])
        shade.inputs['Coat Weight'].default_value = varnish
        shade.inputs['Coat Roughness'].default_value = 0.06
    if os.path.exists(path) and not name.startswith('lamp'):
        image = nodes.new('ShaderNodeTexImage')
        image.image = bpy.data.images.load(path, check_existing=True)
        where, scale = nodes.new('ShaderNodeUVMap'), nodes.new('ShaderNodeVectorMath')
        where.uv_map = 'spot'
        scale.operation = 'MULTIPLY'
        scale.inputs[1].default_value = (1 / across, 1 / along, 1)
        links.new(where.outputs[0], scale.inputs[0])
        links.new(scale.outputs[0], image.inputs[0])
        if os.path.exists(relief_path):
            links.new(scale.outputs[0], feel.inputs[0])
        paint = nodes.new('ShaderNodeVectorMath')
        paint.operation = 'MULTIPLY'
        paint.inputs[1].default_value = tint
        links.new(image.outputs[0], paint.inputs[0])
        links.new(paint.outputs[0], shade.inputs['Base Color'])
    else:
        shade.inputs['Base Color'].default_value = (*(min(1, a * b) for a, b in zip(tint, MEAN[layer])), 1)
    return m


made = {}


def build(shape):
    """One mesh for a shape. Corners in one place are joined, so that light can be laid over whole surfaces."""
    if not shape.faces:
        return None
    o = shape.origin
    welded, index = {}, []
    for i, p in enumerate(shape.points):
        k = (round(p.x * 5000), round(p.y * 5000), round(p.z * 5000), shape.piece_of(i))
        index.append(welded.setdefault(k, len(welded)))
    where = [None] * len(welded)
    for i, p in enumerate(shape.points):
        where[index[i]] = p - o
    faces, corner, names, seen = [], [], [], set()
    for face, name in zip(shape.faces, shape.names):
        # corners that fell together leave a triangle, or nothing
        ring = []
        for i in face:
            if not ring or index[i] != index[ring[-1]]:
                ring.append(i)
        if len(ring) > 1 and index[ring[0]] == index[ring[-1]]:
            ring.pop()
        k = tuple(sorted(index[i] for i in ring))
        if len(set(k)) < 3 or k in seen:
            continue
        seen.add(k)
        faces.append([index[i] for i in ring])
        corner += ring
        names.append(name)
    mesh = bpy.data.meshes.new(shape.name)
    mesh.from_pydata(where, [], faces)
    kinds = sorted(set(names))
    for k in kinds:
        if k not in made:
            made[k] = material(k)
        mesh.materials.append(made[k])
    mesh.polygons.foreach_set('material_index', [kinds.index(n) for n in names])
    mesh.polygons.foreach_set('use_smooth', [True] * len(names))
    assert len(mesh.loops) == len(corner)
    spots = mesh.uv_layers.new(name='spot')
    spots.data.foreach_set('uv', [c for i in corner for c in shape.spots[i]])
    wrap = mesh.uv_layers.new(name='wrap')
    wrap.data.foreach_set('uv', [c for i in corner for c in shape.wrapped.get(i, (-1e6, 0))])
    thin = mesh.uv_layers.new(name='thin')
    thin.data.foreach_set('uv', [c for i in corner for c in (shape.thin.get(i, 0), 0)])
    mesh.normals_split_custom_set([tuple(shape.ways[i]) for i in corner])
    thing = bpy.data.objects.new(shape.name, mesh)
    thing.location = o
    bpy.context.collection.objects.link(thing)
    return thing


built = [t for t in map(build, [boat, *parts, glass]) if t]
triangles = {t.name: sum(len(p.vertices) - 2 for p in t.data.polygons) for t in built}
say(sum(triangles.values()), 'triangles;', triangles['boat'], 'fixed;', len(boat.points), 'corners;', len(boat.pieces), 'pieces')
by = {}
for name, face in zip(boat.names, boat.faces):
    a = by.setdefault(name, [0, 0.0])
    p = [boat.points[i] for i in face]
    a[0] += len(face) - 2
    a[1] += sum((p[i] - p[0]).cross(p[i + 1] - p[0]).length / 2 for i in range(1, len(p) - 1))
for name, (n, area) in sorted(by.items(), key=lambda b: -b[1][0]):
    say(f'  {name}: {n} triangles, {area:.1f} m2')
if 'look' in args:
    bpy.ops.wm.save_as_mainfile(filepath='E:/claude-temp/boat-look.blend')
    raise SystemExit

# ---------------------------------------------------------------- light

# Every surface gets its own place on one sheet, and the renderer writes there how much light reaches it:
#   sky     from an even white sky and a darker sea, with the colour it picks up on the way
#   ways    red and green: how much of that comes from starboard and from ahead; blue: the lamps on deck
#   lamps   from the lamps in the cabins

QUICK = 'quick' in args
SIZE = 2048
LOOSE = {p.name for p in parts if p.body} | {'part-anchor', 'part-mug', 'part-kettle', 'part-telescope', 'part-wheel', 'part-wheel-out', 'part-flag', 'part-throttle', 'part-throttle-2', 'part-hour', 'part-minute', 'part-needle-speed', 'part-needle-engine', 'part-needle-engine-2'} | {p.name for p in parts if p.name.startswith('part-wiper')}
panes = [t for t in built if 'glass' in t.name]
lit = [t for t in built if t not in panes]
scene = bpy.context.scene


def only(things):
    bpy.ops.object.select_all(action='DESELECT')
    for t in things:
        t.select_set(True)
    bpy.context.view_layer.objects.active = things[0]


for t in lit:
    t.data.uv_layers.new(name='light')
    t.data.uv_layers.active = t.data.uv_layers['light']
only(lit)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0, area_weight=0.6, correct_aspect=False, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
say('unwrapped')

import numpy as np  # noqa: E402

FAR = {'red': 0.12, 'cream': 0.5, 'blue': 0.4, 'boards': 0.8, 'roof': 0.8, 'steel': 0.8, 'chrome': 0.8, 'white': 0.8}
# faces that nothing can see, such as the back of a cupboard against the hull, get next to no room
from mathutils.bvhtree import BVHTree  # noqa: E402

verts, polys = [], []
for t in lit:
    first = len(verts)
    verts += [t.matrix_world @ v.co for v in t.data.vertices]
    polys += [[first + i for i in p.vertices] for p in t.data.polygons]
tree = BVHTree.FromPolygons(verts, polys, epsilon=0)
fan_ = [Vector((math.sqrt(1 - z * z) * math.cos(2.4 * i), math.sqrt(1 - z * z) * math.sin(2.4 * i), z)) for i, z in enumerate(0.06 + 0.9 * (j + 0.5) / 14 for j in range(14))]
dim = {}
for t in lit:
    for p in t.data.polygons:
        n = p.normal
        if n.length < 0.5:
            continue
        one = n.cross(UP if abs(n.z) < 0.9 else X).normalized()
        two = n.cross(one)
        far_ = 0.0
        for q in [p.center] + [p.center.lerp(t.data.vertices[i].co, 0.85) for i in p.vertices]:
            start = q + n * 0.004
            for d in fan_:
                hit = tree.ray_cast(start, one * d.x + two * d.y + n * d.z, 0.6)
                far_ = max(far_, 0.6 if hit[0] is None else hit[3])
                if far_ > 0.25:
                    break
            if far_ > 0.25:
                break
        if far_ < 0.12:
            dim[t.name, p.index] = 0.12
say(len(dim), 'faces out of sight')
boxes_, sheets = [], {}
for t in lit:
    mesh = t.data
    n = len(mesh.loops)
    uv = np.empty(n * 2, np.float32)
    mesh.uv_layers['light'].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    wrap = np.empty(n * 2, np.float32)
    mesh.uv_layers['wrap'].data.foreach_get('uv', wrap)
    wrap = wrap.reshape(-1, 2)
    round_ = wrap[:, 0] > -1e5
    uv[round_] = wrap[round_]
    owner = np.empty(n, np.int32)
    mesh.loops.foreach_get('vertex_index', owner)
    # faces belong together where they share a corner that lies in the same place on the sheet
    parent = {}

    def root(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    keys = [(int(owner[i]), round(float(uv[i, 0]) * 20000), round(float(uv[i, 1]) * 20000)) for i in range(n)]
    for p in mesh.polygons:
        first = root(keys[p.loop_start])
        for i in range(p.loop_start + 1, p.loop_start + p.loop_total):
            parent[root(keys[i])] = first
    groups = {}
    for p in mesh.polygons:
        groups.setdefault((root(keys[p.loop_start]), (t.name, p.index) in dim), []).append(p)
    todo = list(groups.values())
    while todo:
        faces = todo.pop()
        loops = np.concatenate([np.arange(p.loop_start, p.loop_start + p.loop_total) for p in faces])
        real = sum(p.area for p in faces)
        flat = 0.0
        for p in faces:
            q = uv[p.loop_start:p.loop_start + p.loop_total]
            flat += abs(float(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]))) / 2
        k = min((FAR.get(mesh.materials[p.material_index].name, 1.0) for p in faces))
        if real < 0.08:
            k = max(k, 0.9)
        size = math.sqrt(real / flat) if flat > 1e-14 else 1.0
        # turned so that it fills its box best
        best = None
        for turn in range(0, 90, 6) if len(faces) > 1 else (0,):
            c, d = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            q = np.stack([uv[loops][:, 0] * c - uv[loops][:, 1] * d, uv[loops][:, 0] * d + uv[loops][:, 1] * c], 1) * size
            w, h = q.max(0) - q.min(0)
            if best is None or w * h < best[0] - 1e-9:
                best = (w * h, q, w, h)
        area, q, w, h = best
        if len(faces) > 3 and max(w, h) > 0.9 and real < 0.6 * area:
            # long and bent: cut in two across its length
            axis = 0 if w > h else 1
            spot_ = dict(zip(loops.tolist(), q[:, axis].tolist()))
            middle = {p.index: sum(spot_[i] for i in range(p.loop_start, p.loop_start + p.loop_total)) / p.loop_total for p in faces}
            cut = (q[:, axis].min() + q[:, axis].max()) / 2
            one, two = [p for p in faces if middle[p.index] < cut], [p for p in faces if middle[p.index] >= cut]
            if one and two:
                todo += [one, two]
                continue
        k *= dim.get((t.name, faces[0].index), 1.0)
        q = (q - q.min(0)) * k
        if w > h:  # stand long ones upright, so that they stack well
            q = np.stack([h * k - q[:, 1], q[:, 0]], 1)
            w, h = h, w
        uv[loops] = q
        boxes_.append([t, loops, float(w * k), float(h * k)])
    sheets[t.name] = uv
say(len(boxes_), 'pieces on the sheet')


def pack(texel):
    """Shelves, tallest first, filled below again where there is room. Returns the places, or nothing if they do not fit."""
    rects = []
    for i, (_, _, w, h) in enumerate(boxes_):
        rects.append((max(3, math.ceil(h / texel) + 1) + 2, max(3, math.ceil(w / texel) + 1) + 2, i))
    rects.sort(reverse=True)
    if rects[0][0] > SIZE:
        return None
    # a skyline: how high the sheet is filled at every column
    sky = [(0, 0, SIZE)]  # x, y, width
    places = [None] * len(rects)
    for h, w, i in rects:
        best = None
        for a in range(len(sky)):
            x = sky[a][0]
            if x + w > SIZE:
                break
            y, left, b = 0, w, a
            while left > 0:
                y = max(y, sky[b][1])
                left -= sky[b][2]
                b += 1
            if y + h <= SIZE and (best is None or y < best[1]):
                best = (x, y)
                if y == 0:
                    break
        if best is None:
            return None
        x, y = best
        places[i] = (x, y)
        new = []
        for sx, sy, sw in sky:
            if sx + sw <= x or sx >= x + w:
                new.append((sx, sy, sw))
                continue
            if sx < x:
                new.append((sx, sy, x - sx))
            if sx + sw > x + w:
                new.append((x + w, sy, sx + sw - x - w))
        new.append((x, y + h, w))
        new.sort()
        sky = [new[0]]
        for s in new[1:]:
            if sky[-1][1] == s[1]:
                sky[-1] = (sky[-1][0], s[1], sky[-1][2] + s[2])
            else:
                sky.append(s)
    return places


low_, high_ = 0.004, 0.06
found = None
for _ in range(7):
    mid_ = math.sqrt(low_ * high_)
    places = pack(mid_)
    if places:
        found, high_ = (mid_, places), mid_
    else:
        low_ = mid_
texel, places = found
for (t, loops, w, h), (x, y) in zip(boxes_, places):
    uv = sheets[t.name]
    # tiny pieces are stretched over a few whole points of the sheet
    sx = max(1.0, 2 / max(w / texel, 1e-6)) if w / texel < 2 else 1.0
    sy = max(1.0, 2 / max(h / texel, 1e-6)) if h / texel < 2 else 1.0
    uv[loops] = np.stack([(x + 1.5 + uv[loops][:, 0] / texel * sx) / SIZE, (y + 1.5 + uv[loops][:, 1] / texel * sy) / SIZE], 1)
for t in lit:
    t.data.uv_layers['light'].data.foreach_set('uv', np.clip(sheets[t.name], 0, 1).astype(np.float32).ravel())
    t.data.update()
say(f'packed at {texel * 100:.2f} cm a point')
if 'pack' in args:
    raise SystemExit

raw = os.environ.get('BOAT_RAW', 'E:/claude-temp/boat-light')
if 'reuse' not in args:  # the light of an earlier run is kept, for when only its file changes
    exec(compile(open(os.path.join(HERE, 'light.py'), encoding='utf8').read(), 'light.py', 'exec'))
light = np.load(os.path.join(raw, 'light.npz'))
exec(compile(open(os.path.join(HERE, 'write.py'), encoding='utf8').read(), 'write.py', 'exec'))
