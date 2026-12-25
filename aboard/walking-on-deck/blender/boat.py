"""
Builds the simple boat in Blender and exports it for the page.

    blender --background --factory-startup --python aboard/walking-on-deck/blender/boat.py

It writes simple-boat.blend next to this file, to open and look at, and ../shared/boat.bin, which the page
loads. Everything is in metres. Places are given as x to starboard, y up from the resting waterline and
f forward from the middle of the boat; Blender itself has y forward and z up.

What the page needs to know travels in the names:
  part-*    moves or can be used; its origin is what it turns around
  solid-*   a box that stops a person, or carries them; not drawn
  use-*     a box to aim at, for things that are not parts, such as seats
  spot-*    a place to stand, sit or put a lamp
"""

import json
import math
import os
import struct

import bmesh
import bpy
from mathutils import Euler, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
LENGTH, BEAM = 14.0, 3.4
FINE = 0.42  # longest side of a face, so that the light baked at its corners has some detail

# ---------------------------------------------------------------- the hull; the same numbers are in shared/hull.ts


def narrows(s, how):
    return BEAM / 2 * (1 - ((s + 0.2) / 1.2) ** how if s > -0.2 else 1 - 0.18 * ((-0.2 - s) / 0.8) ** 2)


def half(s):
    return narrows(s, 2.2)


def deck_half(s):
    return narrows(s, 3.6) * 1.04


def deck(s):
    return 1.15 + 0.45 * max(0, s) ** 2 + 0.08 * min(0, s) ** 2


def keel(s):
    return -0.95 + 0.5 * max(0, (s - 0.35) / 0.65) ** 2 + 0.35 * max(0, (-s - 0.4) / 0.6) ** 2


def half_at(s, y):
    """Half width at a height."""
    k, w = keel(s), half(s)
    corners = [(k, 0.06 * w), (0.75 * k, 0.55 * w), (0.35 * k, 0.86 * w), (0.05, 0.97 * w), (0.22, w), (deck(s), deck_half(s))]
    if y <= k:
        return corners[0][1]
    for (y0, w0), (y1, w1) in zip(corners, corners[1:]):
        if y < y1:
            return w0 + (w1 - w0) * (y - y0) / (y1 - y0)
    return deck_half(s)


def at(f):
    return f / (LENGTH / 2)


# ---------------------------------------------------------------- materials

COLOURS = {
    'cream': (0.72, 0.67, 0.55), 'white': (0.74, 0.74, 0.7), 'blue': (0.03, 0.07, 0.2), 'red': (0.2, 0.045, 0.035),
    'teak': (0.4, 0.32, 0.235), 'sole': (0.36, 0.17, 0.075), 'mahogany': (0.33, 0.115, 0.04), 'cushion': (0.075, 0.1, 0.17),
    'grey': (0.17, 0.18, 0.2), 'steel': (0.55, 0.56, 0.57), 'brass': (0.6, 0.42, 0.17), 'black': (0.02, 0.02, 0.022),
    'paper': (0.7, 0.64, 0.5), 'glass': (0.5, 0.6, 0.62), 'signal': (0.55, 0.05, 0.03), 'green': (0.03, 0.35, 0.12),
    'drink': (0.74, 0.74, 0.7), 'lamp-cabin': (1.0, 0.72, 0.42), 'lamp-deck': (1.0, 0.86, 0.66),
    'lamp-port': (1.0, 0.06, 0.03), 'lamp-starboard': (0.05, 1.0, 0.3), 'lamp-white': (1.0, 0.95, 0.85),
}
materials = {}


def material(name):
    if name not in materials:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*COLOURS[name], 1)
        m.diffuse_color = (*COLOURS[name], 1)
        materials[name] = m
    return materials[name]


# ---------------------------------------------------------------- shapes

V = lambda x, y, f: Vector((x, f, y))  # noqa: E731


class Shape:
    """Gathers faces, then becomes one object."""

    def __init__(self, name, origin=(0, 0, 0)):
        self.name, self.origin = name, V(*origin)
        self.points, self.faces, self.names, self.smooth = [], [], [], []

    def quad(self, a, b, c, d, name, out=None, fine=FINE):
        """A flat face, cut into smaller ones. `out` is any direction on the side it is seen from."""
        a, b, c, d = (p if isinstance(p, Vector) else V(*p) for p in (a, b, c, d))
        normal = (b - a).cross(d - a)
        if normal.length < 1e-9:
            normal = (c - b).cross(d - b)
        if out is not None and normal.dot(out if isinstance(out, Vector) else V(*out)) < 0:
            a, b, c, d = a, d, c, b
        across = max(1, math.ceil(max((b - a).length, (c - d).length) / fine))
        along = max(1, math.ceil(max((d - a).length, (c - b).length) / fine))
        first = len(self.points)
        for j in range(along + 1):
            for i in range(across + 1):
                u, v = i / across, j / along
                self.points.append((a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v)
        for j in range(along):
            for i in range(across):
                n = first + j * (across + 1) + i
                self.faces.append((n, n + 1, n + across + 2, n + across + 1))
                self.names.append(name)
                self.smooth.append(False)

    def box(self, x0, x1, y0, y1, f0, f1, name, top=None, skip='', turn=0.0, about=None, fine=FINE):
        """`skip` leaves out sides: l r (port, starboard) b t (bottom, top) a f (aft, forward)."""
        def p(x, y, f):
            q = V(x, y, f)
            if turn:
                mid = V(*(about or ((x0 + x1) / 2, 0, (f0 + f1) / 2)))
                q = mid + Euler((0, 0, turn)).to_matrix() @ (q - mid)
            return q
        spin = Euler((0, 0, turn)).to_matrix()
        sides = {
            'l': ((x0, y0, f0), (x0, y0, f1), (x0, y1, f1), (x0, y1, f0), (-1, 0, 0)),
            'r': ((x1, y0, f0), (x1, y0, f1), (x1, y1, f1), (x1, y1, f0), (1, 0, 0)),
            'b': ((x0, y0, f0), (x1, y0, f0), (x1, y0, f1), (x0, y0, f1), (0, -1, 0)),
            't': ((x0, y1, f0), (x1, y1, f0), (x1, y1, f1), (x0, y1, f1), (0, 1, 0)),
            'a': ((x0, y0, f0), (x1, y0, f0), (x1, y1, f0), (x0, y1, f0), (0, 0, -1)),
            'f': ((x0, y0, f1), (x1, y0, f1), (x1, y1, f1), (x0, y1, f1), (0, 0, 1)),
        }
        for key, (*corners, out) in sides.items():
            if key not in skip:
                self.quad(*(p(*c) for c in corners), top if key == 't' and top else name, spin @ V(*out), fine)

    def slab(self, corner, u, v, size, thick, name, holes=(), back=None, fine=FINE):
        """A plate in any plane with rectangular holes. `corner`, `u`, `v` are x, y, f; holes are u0, u1, v0, v1."""
        o, u, v = V(*corner), V(*u).normalized(), V(*v).normalized()
        w = u.cross(v).normalized()
        if thick < 0:
            w, thick = -w, -thick
        us = sorted({0, size[0], *(h for hole in holes for h in hole[:2])})
        vs = sorted({0, size[1], *(h for hole in holes for h in hole[2:])})
        full = lambda i, j: 0 <= i < len(us) - 1 and 0 <= j < len(vs) - 1 and not any(  # noqa: E731
            h[0] <= us[i] and us[i + 1] <= h[1] and h[2] <= vs[j] and vs[j + 1] <= h[3] for h in holes)
        p = lambda a, b, c: o + u * a + v * b + w * c  # noqa: E731
        for i in range(len(us) - 1):
            for j in range(len(vs) - 1):
                if not full(i, j):
                    continue
                a, b, c, d = us[i], us[i + 1], vs[j], vs[j + 1]
                self.quad(p(a, c, thick), p(b, c, thick), p(b, d, thick), p(a, d, thick), name, w, fine)
                self.quad(p(a, c, 0), p(b, c, 0), p(b, d, 0), p(a, d, 0), back or name, -w, fine)
                for open_, q, r, out in ((not full(i - 1, j), (a, c), (a, d), -u), (not full(i + 1, j), (b, c), (b, d), u),
                                         (not full(i, j - 1), (a, c), (b, c), -v), (not full(i, j + 1), (a, d), (b, d), v)):
                    if open_:
                        self.quad(p(*q, 0), p(*r, 0), p(*r, thick), p(*q, thick), name, out, fine)

    def tube(self, points, radius, name, sides=6, closed=False, ends=True):
        """A round bar along a line of places; `radius` may be a list."""
        line = [p if isinstance(p, Vector) else V(*p) for p in points]
        size = radius if isinstance(radius, list) else [radius] * len(line)
        first = len(self.points)
        n = len(line)
        side = None
        for i, p in enumerate(line):
            way = (line[(i + 1) % n] - line[i - 1]) if closed else (line[min(i + 1, n - 1)] - line[max(i - 1, 0)])
            way.normalize()
            if side is None:
                side = way.cross(Vector((0, 0, 1)) if abs(way.z) < 0.9 else Vector((1, 0, 0))).normalized()
            side = (side - way * side.dot(way)).normalized()
            up = way.cross(side)
            for k in range(sides):
                a = 2 * math.pi * k / sides
                self.points.append(p + (side * math.cos(a) + up * math.sin(a)) * size[i])
        for i in range(n if closed else n - 1):
            for k in range(sides):
                a, b = first + i * sides, first + (i + 1) % n * sides
                self.faces.append((a + k, a + (k + 1) % sides, b + (k + 1) % sides, b + k))
                self.names.append(name)
                self.smooth.append(True)
        if ends and not closed:
            for i, flip in ((0, True), (n - 1, False)):
                start = len(self.points)
                self.points += [self.points[first + i * sides + k].copy() for k in range(sides)]
                ring = list(range(start, start + sides))
                self.faces.append(tuple(reversed(ring)) if flip else tuple(ring))
                self.names.append(name)
                self.smooth.append(False)

    def bar(self, a, b, radius, name, sides=8, end=None):
        self.tube([a, b], [radius, end if end is not None else radius], name, sides)

    def ring(self, middle, axis, radius, thick, name, count=24, sides=6):
        axis = V(*axis).normalized()
        one = axis.cross(Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))).normalized()
        two = axis.cross(one)
        m = V(*middle)
        self.tube([m + (one * math.cos(a) + two * math.sin(a)) * radius for a in (2 * math.pi * i / count for i in range(count))], thick, name, sides, closed=True)

    def ball(self, middle, radius, name, rows=6, sides=12, low=-1.0):
        """`low` cuts it off below, from -1 to 1."""
        m = V(*middle)
        start = math.asin(low)
        steps = [start + (math.pi / 2 - start) * i / rows for i in range(rows + 1)]
        self.tube([m + Vector((0, 0, radius * math.sin(a))) for a in steps], [max(1e-4, radius * math.cos(a)) for a in steps], name, sides, ends=low > -0.99)

    def build(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([p - self.origin for p in self.points], [], self.faces)
        used = sorted(set(self.names))
        for name in used:
            mesh.materials.append(material(name))
        mesh.polygons.foreach_set('material_index', [used.index(n) for n in self.names])
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        mesh.update()
        thing = bpy.data.objects.new(self.name, mesh)
        thing.location = self.origin
        bpy.context.collection.objects.link(thing)
        built.append(thing)
        return thing


built = []


def empty(name, x, y, f, size=(1, 1, 1), turn=0.0, **more):
    """A box or a place with no mesh. `size` is half its sides: across, up, forward."""
    thing = bpy.data.objects.new(name, None)
    thing.empty_display_type = 'CUBE'
    thing.location = V(x, y, f)
    thing.scale = (size[0], size[2], size[1])
    thing.rotation_euler = (0, 0, turn)
    for key, value in more.items():
        thing[key] = value
    bpy.context.collection.objects.link(thing)
    return thing


count = 0


def solid(x0, x1, y0, y1, f0, f1, name='', turn=0.0, **more):
    global count
    count += 1
    empty(f'solid-{name or count}', (x0 + x1) / 2, (y0 + y1) / 2, (f0 + f1) / 2, ((x1 - x0) / 2, (y1 - y0) / 2, (f1 - f0) / 2), turn, **more)


def use(name, x0, x1, y0, y1, f0, f1):
    empty(f'use-{name}', (x0 + x1) / 2, (y0 + y1) / 2, (f0 + f1) / 2, ((x1 - x0) / 2, (y1 - y0) / 2, (f1 - f0) / 2))


def spot(name, x, y, f, way=0.0):
    """`way` is where a person faces, in degrees from the bow, to port."""
    empty(f'spot-{name}', x, y, f, (0.1, 0.1, 0.1), math.radians(way))


# ---------------------------------------------------------------- start clean

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
boat = Shape('boat')
glass = Shape('glass')

# ---------------------------------------------------------------- hull, with round holes for portholes

PORTS = [3.05, 3.95, 4.8, -2.5, -3.5, -4.5]  # middles, along the boat
PORT = (0.62, 0.90)                         # lowest and highest
WIDE = (PORT[1] - PORT[0]) / 2
lines = sorted({round(-7 + 14 * i / 40, 4) for i in range(41)} | {round(p + d * WIDE, 4) for p in PORTS for d in (-1, 1)} | {-5.45, 6.05})
lines = [f for i, f in enumerate(lines) if i == 0 or f - lines[i - 1] > 0.05 or f in (-5.45, 6.05) or any(abs(abs(f - p) - WIDE) < 1e-3 for p in PORTS)]
in_port = lambda f0, f1: any(p - WIDE - 0.01 <= f0 and f1 <= p + WIDE + 0.01 for p in PORTS)  # noqa: E731


def rows(s):
    k = keel(s)
    return [k, 0.88 * k, 0.75 * k, 0.55 * k, 0.35 * k, 0.15 * k, 0.05, 0.22, PORT[0], PORT[1], deck(s)]


ROWS = ['red'] * 6 + ['blue'] + ['cream'] * 3


def skin(shape, inside):
    """One shell of the hull; the inner one is the lining of the cabins."""
    step = 0.06 if inside else 0.0
    use_lines = [f for f in lines if not inside or -5.45 <= f <= 6.05]
    for side in (-1, 1):
        first = len(shape.points)
        for f in use_lines:
            s = at(f)
            for y in rows(s):
                shape.points.append(V(side * max(0.0, half_at(s, y) - step), min(y + (step if y < 0 else 0), deck(s)), f))
        n = len(rows(0))
        for i in range(len(use_lines) - 1):
            for j in range(n - 1):
                if j == 8 and in_port(use_lines[i], use_lines[i + 1]):
                    continue
                a = first + i * n + j
                face = (a, a + n, a + n + 1, a + 1)
                flip = (side < 0) != inside
                shape.faces.append(tuple(reversed(face)) if flip else face)
                shape.names.append('white' if inside else ROWS[j])
                shape.smooth.append(True)


skin(boat, False)
skin(boat, True)
for p in PORTS:
    for side in (-1, 1):
        middle_y = sum(PORT) / 2
        wall = lambda u, v, inn: V(side * (half_at(at(p + u), middle_y + v) - inn), middle_y + v, p + u)  # noqa: E731
        N = 24
        for i in range(N):
            a, b = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N
            edge = lambda t: (math.cos(t) * WIDE / max(abs(math.cos(t)), abs(math.sin(t))), math.sin(t) * WIDE / max(abs(math.cos(t)), abs(math.sin(t))))  # noqa: E731
            hole = lambda t: (math.cos(t) * 0.105, math.sin(t) * 0.105)  # noqa: E731
            for inn, name, out in ((0.0, 'cream', side), (0.06, 'white', -side)):
                boat.quad(wall(*edge(a), inn), wall(*edge(b), inn), wall(*hole(b), inn), wall(*hole(a), inn), name, (out, 0, 0))
            boat.quad(wall(*hole(a), 0), wall(*hole(b), 0), wall(*hole(b), 0.06), wall(*hole(a), 0.06), 'steel', wall(0, 0, 0.03) - wall(*hole((a + b) / 2), 0.03))
        for inn in (-0.004, 0.064):
            boat.ring((side * (half_at(at(p), middle_y) - inn), middle_y, p), (1, 0, 0), 0.115, 0.014, 'steel', 20, 5)
        glass.quad(wall(-0.105, -0.105, 0.03), wall(0.105, -0.105, 0.03), wall(0.105, 0.105, 0.03), wall(-0.105, 0.105, 0.03), 'glass', (side, 0, 0))

# the flat stern, the deep keel and the rudder
s = -1.0
levels = rows(s)
for j in range(len(levels) - 1):
    y0, y1 = levels[j], levels[j + 1]
    boat.quad((-half_at(s, y0), y0, -7), (half_at(s, y0), y0, -7), (half_at(s, y1), y1, -7), (-half_at(s, y1), y1, -7), ROWS[j], (0, 0, -1))
boat.box(-0.07, 0.07, -1.37, -0.55, -6.0, 3.6, 'red')
boat.box(-0.03, 0.03, -1.3, -0.3, -6.85, -6.05, 'red')

HULL_ENDS = len(boat.points)

# ---------------------------------------------------------------- decks

HOUSE = (-1.6, 2.4, 1.1)    # wheelhouse: aft, forward, half width outside
TRUNK = (-5.4, -1.6, 0.95)  # raised roof of the aft cabin
HATCH = (4.05, 4.65, 0.3)
cuts = [HOUSE, TRUNK, HATCH]
stops = sorted({-7.0, 7.0, *(c for cut in cuts for c in cut[:2])})
for a, b in zip(stops, stops[1:]):
    pieces = max(1, math.ceil((b - a) / 0.35))
    for i in range(pieces):
        f0, f1 = a + (b - a) * i / pieces, a + (b - a) * (i + 1) / pieces
        w0, w1, y0, y1 = deck_half(at(f0)), deck_half(at(f1)), deck(at(f0)), deck(at(f1))
        cut = next((c[2] for c in cuts if c[0] <= f0 and f1 <= c[1] + 1e-6), 0)
        for side in (-1, 1):
            boat.quad((side * cut, y0, f0), (side * w0, y0, f0), (side * w1, y1, f1), (side * cut, y1, f1), 'teak', (0, 1, 0))
            if f0 > -5.5 and f1 < 6.1:
                boat.quad((side * cut, y0 - 0.07, f0), (side * (w0 - 0.05), y0 - 0.07, f0), (side * (w1 - 0.05), y1 - 0.07, f1), (side * cut, y1 - 0.07, f1), 'white', (0, -1, 0))
        # what carries a person; the house and the trunk have floors of their own
        low = min(w0, w1)
        middle = (y0 + y1) / 2
        if cut and cut != HATCH[2]:
            solid(-w0, -cut, middle - 0.1, middle, f0, f1)
            solid(cut, w0, middle - 0.1, middle, f0, f1)
        else:
            solid(-low, low, middle - 0.1, middle, f0, f1)

edge = lambda f, out=0.0, up=0.0: (deck_half(at(f)) + out, deck(at(f)) + up, f)  # noqa: E731
mirror = lambda p, side: (side * p[0], p[1], p[2])  # noqa: E731
run = [-7 + 14 * i / 36 for i in range(37)]
for side in (-1, 1):
    # rubbing strake, toe rail, handrail and its posts
    boat.tube([mirror(edge(f, 0.012, -0.05), side) for f in run], 0.035, 'mahogany')
    boat.tube([mirror(edge(f, -0.03, 0.03), side) for f in run], 0.03, 'mahogany')
    top = [f for f in run if f <= 6.3]
    boat.tube([mirror(edge(f, -0.05, 0.78), side) for f in top] + [(side * 0.28, deck(0.955) + 0.86, 6.62)], 0.027, 'mahogany')
    boat.tube([mirror(edge(f, -0.05, 0.42), side) for f in top], 0.006, 'steel', 4)
    f = -6.9
    while f < 6.4:
        x, y, _ = edge(f, -0.05)
        boat.bar((side * x, y, f), (side * x, y + 0.77, f), 0.015, 'white', 6)
        f += 1.11
    for f0, f1 in zip(run, run[1:]):
        a, b = edge(f0, -0.05), edge(f1, -0.05)
        turn = math.atan2(-(side * b[0] - side * a[0]), f1 - f0)
        long = math.hypot(b[0] - a[0], f1 - f0) / 2 + 0.02
        x, y = side * (a[0] + b[0]) / 2, min(a[1], b[1])
        solid(x - 0.03, x + 0.03, y - 0.05, y + 1.3, (f0 + f1) / 2 - long, (f0 + f1) / 2 + long, turn=turn, rail=1)
boat.tube([(-0.28, deck(0.955) + 0.86, 6.62), (0.0, deck(0.97) + 0.88, 6.74), (0.28, deck(0.955) + 0.86, 6.62)], 0.027, 'mahogany')
boat.bar((0, deck(0.96), 6.72), (0, deck(0.97) + 0.87, 6.74), 0.015, 'white', 6)
solid(-0.5, 0.5, 1.4, 2.7, 6.5, 6.6, rail=1)

# the stern rail, with a gap for the ladder
yd = deck(-1)
for x0, x1 in ((-1.38, 0.2), (0.8, 1.38)):
    boat.bar((x0, yd + 0.78, -6.93), (x1, yd + 0.78, -6.93), 0.027, 'mahogany', 6)
    for x in (x0 + 0.02, x1 - 0.02):
        boat.bar((x, yd, -6.93), (x, yd + 0.77, -6.93), 0.015, 'white', 6)
solid(-1.45, 1.45, yd, yd + 1.3, -6.98, -6.92, rail=1)
boat.bar((-1.2, yd, -6.85), (-1.2, yd + 1.5, -7.05), 0.018, 'mahogany', 6)

# the platform at the water, and its ladder
boat.box(-1.1, 1.1, 0.27, 0.34, -7.8, -7.0, 'teak')
for x in (-0.8, 0.8):
    boat.bar((x, 0.28, -7.6), (x, -0.05, -7.0), 0.025, 'steel', 6)
ladder = Shape('part-ladder', (0.5, 0.35, -7.05))
for x in (0.28, 0.72):
    ladder.bar((x, 0.34, -7.08), (x, yd + 0.78, -7.02), 0.018, 'steel', 8)
for i in range(4):
    ladder.box(0.28, 0.72, 0.53 + i * 0.21, 0.56 + i * 0.21, -7.12, -7.03, 'teak')
ladder.build()
solid(-1.1, 1.1, 0.2, 0.34, -7.8, -7.0)
for box in ((-1.1, 1.1, 0.34, 1.6, -7.82, -7.78), (-1.12, -1.08, 0.34, 1.6, -7.8, -7.0), (1.08, 1.12, 0.34, 1.6, -7.8, -7.0), (-1.1, 1.1, 0.34, yd, -7.0, -6.96)):
    solid(*box, rail=1)
spot('ladder-top', 0.5, yd, -6.68, 180)
spot('ladder-foot', 0.5, 0.34, -7.45, 180)

# ---------------------------------------------------------------- wheelhouse

FLOOR, ROOF = 0.45, 2.7
INNER = 1.05
DOOR = (0.2, 0.9)
SILL = deck(0.1) + 0.02


def side_wall(side):
    """A long wall with two windows and a door."""
    a, b = HOUSE[0], HOUSE[1]
    base = FLOOR - 0.05
    holes = [(DOOR[0] - a, DOOR[1] - a, SILL - base, 2.62 - base), (1.12 - a, 2.05 - a, 1.55 - base, 2.36 - base), (-1.35 - a, -0.02 - a, 1.55 - base, 2.36 - base)]
    x = side * INNER if side > 0 else -HOUSE[2]
    # u runs forward and v up, which puts the thickness towards starboard
    boat.slab((x, base, a), (0, 0, 1), (0, 1, 0), (b - a, ROOF - 0.06 - base), HOUSE[2] - INNER, 'mahogany', holes)
    mid = side * (INNER + HOUSE[2]) / 2
    for f0, f1 in ((1.12, 2.05), (-1.35, -0.02)):
        glass.quad((mid, 1.55, f0), (mid, 1.55, f1), (mid, 2.36, f1), (mid, 2.36, f0), 'glass', (side, 0, 0))
        solid(min(mid, mid), mid + 0.001, 1.5, 2.4, f0, f1, pane=1)
        for y in (1.545, 2.365):
            boat.box(min(side * 1.04, side * 1.115), max(side * 1.04, side * 1.115), y - 0.015, y + 0.015, f0 - 0.015, f1 + 0.015, 'white')
        for f in (f0, f1):
            boat.box(min(side * 1.04, side * 1.115), max(side * 1.04, side * 1.115), 1.545, 2.365, f - 0.015, f + 0.015, 'white')
    x0, x1 = sorted((side * INNER, side * HOUSE[2]))
    solid(x0, x1, base - 0.3, ROOF, a, DOOR[0])
    solid(x0, x1, base - 0.3, ROOF, DOOR[1], b)
    solid(x0, x1, base - 0.3, SILL, *DOOR)


for side in (-1, 1):
    side_wall(side)
    word = 'port' if side < 0 else 'starboard'
    # the door slides aft along the outside
    door = Shape(f'part-door-{word}', (side * 1.12, SILL, DOOR[0]))
    x0 = 1.105 if side > 0 else -1.14
    door.slab((x0, SILL, DOOR[0] - 0.02), (0, 0, 1), (0, 1, 0), (0.74, 2.61 - SILL), 0.035, 'mahogany', [(0.1, 0.64, 0.5, 1.2)])
    hx = side * 1.155
    door.bar((hx, SILL + 0.6, DOOR[1] - 0.05), (hx, SILL + 0.82, DOOR[1] - 0.05), 0.012, 'brass', 6)
    door.build()
    pane = Shape(f'part-glass-{word}', (side * 1.12, SILL, DOOR[0]))
    pane.quad((side * 1.122, SILL + 0.5, DOOR[0] + 0.08), (side * 1.122, SILL + 0.5, DOOR[1] - 0.08), (side * 1.122, SILL + 1.2, DOOR[1] - 0.08), (side * 1.122, SILL + 1.2, DOOR[0] + 0.08), 'glass', (side, 0, 0))
    pane.build()
    x0, x1 = sorted((side * INNER, side * 1.14))
    solid(x0, x1, SILL, ROOF, *DOOR, name=f'door-{word}')
    # the piece of roof above it lifts, so nobody has to duck
    lid = Shape(f'part-lid-{word}', (side * 0.62, ROOF - 0.03, 0.55))
    x0, x1 = sorted((side * 0.62, side * 1.16))
    lid.box(x0, x1, ROOF - 0.05, ROOF + 0.01, DOOR[0] - 0.02, DOOR[1] + 0.02, 'white')
    lid.build()
    solid(x0, x1, ROOF - 0.08, ROOF, DOOR[0], DOOR[1], name=f'lid-{word}')
    # steps down into the house
    for near, far, top in ((0.93, 1.05, 0.92), (0.70, 0.93, 0.68)):
        x0, x1 = sorted((side * near, side * far))
        boat.box(x0, x1, FLOOR, top, *DOOR, 'mahogany', top='teak', skip='b')
        solid(x0, x1, FLOOR - 0.1, top, *DOOR)

# roof, with the two openings over the doors
o = HOUSE[0] - 0.08
boat.slab((-1.16, ROOF, o), (0, 0, 1), (1, 0, 0), (2.34 - o, 2.32), 0.06, 'white',
          [(DOOR[0] - o, DOOR[1] - o, 0, 0.54), (DOOR[0] - o, DOOR[1] - o, 1.78, 2.32)])
for x0, x1, f0, f1 in ((-1.16, 1.16, o, DOOR[0]), (-0.62, 0.62, *DOOR), (-1.16, 1.16, DOOR[1], 2.34)):
    solid(x0, x1, ROOF - 0.06, ROOF, f0, f1)
for f in (-1.2, -0.5, 1.2, 1.9):  # beams under it
    boat.box(-INNER, INNER, ROOF - 0.12, ROOF - 0.06, f - 0.03, f + 0.03, 'mahogany', skip='tlr')
for x in (-0.45, 0.45):
    boat.tube([(x, ROOF, 1.5), (x, ROOF + 0.06, 1.42), (x, ROOF + 0.06, 1.08), (x, ROOF, 1.0)], 0.015, 'mahogany')

# front: a bulkhead with a way down to starboard, and three raked windows
base = FLOOR - 0.05
WAY = (0.32, 1.0)
top_of_way = deck(at(2.4)) - 0.08
boat.slab((-INNER, -0.75, 2.4), (1, 0, 0), (0, 1, 0), (2 * INNER, 1.55 + 0.75), -0.05, 'mahogany', [(WAY[0] + INNER, WAY[1] + INNER, 0, top_of_way + 0.75)], fine=0.2)
rake = Vector((0, 1, 0)) * 0 + V(0, ROOF - 0.06 - 1.55, -0.3)
tall = rake.length
panes = [(0.08, 0.68, 0.08, tall - 0.12), (0.74, 1.36, 0.08, tall - 0.12), (1.42, 2.02, 0.08, tall - 0.12)]
boat.slab((-INNER, 1.55, 2.4), (1, 0, 0), (0, ROOF - 0.06 - 1.55, -0.3), (2 * INNER, tall), -0.045, 'mahogany', panes)
unit = rake.normalized()
for u0, u1, v0, v1 in panes:
    place = lambda u, v: V(-INNER + u, 1.55, 2.38) + unit * v  # noqa: E731
    glass.quad(place(u0, v0), place(u1, v0), place(u1, v1), place(u0, v1), 'glass', (0, 0, 1))
for side in (-1, 1):  # the gores beside the raked windows
    x = side * 1.075
    boat.quad((x, 1.55, 2.4), (x, 1.55, 2.4), (x, ROOF - 0.06, 2.4), (x, ROOF - 0.06, 2.1), 'mahogany', (side, 0, 0))
solid(-INNER, WAY[0], -0.75, ROOF, 2.34, 2.42)
solid(WAY[1], INNER + 0.05, -0.75, ROOF, 2.34, 2.42)
solid(WAY[0], WAY[1], top_of_way, ROOF, 2.34, 2.42)

# aft: a bulkhead with a way down to port, and two windows over the roof of the aft cabin
AFT_WAY = (-1.0, -0.42)
boat.slab((-INNER, -0.45, -1.6), (1, 0, 0), (0, 1, 0), (2 * INNER, ROOF - 0.06 + 0.45), -0.05, 'mahogany',
          [(AFT_WAY[0] + INNER, AFT_WAY[1] + INNER, 0, 1.62 + 0.45), (0.2, 0.95, 2.0 + 0.45, 2.5 + 0.45), (1.15, 1.9, 2.0 + 0.45, 2.5 + 0.45)], fine=0.2)
for x0, x1 in ((-0.85, -0.1), (0.1, 0.85)):
    glass.quad((x0, 2.0, -1.575), (x1, 2.0, -1.575), (x1, 2.5, -1.575), (x0, 2.5, -1.575), 'glass', (0, 0, -1))
solid(AFT_WAY[1], INNER, -0.45, ROOF, -1.62, -1.54)
solid(-INNER - 0.05, AFT_WAY[0], -0.45, ROOF, -1.62, -1.54)
solid(AFT_WAY[0], AFT_WAY[1], 1.62, ROOF, -1.62, -1.54)

# its floor, and steps down at both ends
WELL = (1.3, 2.4)
AFT_WELL = (-1.6, -0.6)
boat.slab((-INNER, FLOOR, HOUSE[0]), (0, 0, 1), (1, 0, 0), (4.0, 2 * INNER), 0.05, 'sole',
          [(WELL[0] + 1.6, 4.0, WAY[0] + INNER, 2 * INNER), (0, AFT_WELL[1] + 1.6, 0, AFT_WAY[1] + INNER)])
solid(-INNER, WAY[0], FLOOR - 0.1, FLOOR, WELL[0], 2.4)
solid(-INNER, INNER, FLOOR - 0.1, FLOOR, AFT_WELL[1], WELL[0])
solid(AFT_WAY[1], INNER, FLOOR - 0.1, FLOOR, -1.6, AFT_WELL[1])
for i in range(4):
    f0, y = WELL[0] + i * 0.275, FLOOR - 0.22 * (i + 1)
    boat.box(WAY[0], INNER, y - 0.22, y, f0, f0 + 0.29, 'mahogany', top='teak', skip='r')
    solid(WAY[0], INNER, y - 0.5, y, f0, f0 + 0.3)
for i in range(3):
    f1, y = AFT_WELL[1] - i * 0.333, FLOOR - 0.2 * (i + 1)
    boat.box(-INNER, AFT_WAY[1], y - 0.2, y, f1 - 0.35, f1, 'mahogany', top='teak', skip='l')
    solid(-INNER, AFT_WAY[1], y - 0.5, y, f1 - 0.35, f1)
for x, f0, f1 in ((WAY[0], WELL[0], 2.4), (AFT_WAY[1], *AFT_WELL)):  # sides of the wells
    boat.box(x - 0.02, x + 0.02, -0.75, FLOOR + 0.02, f0, f1, 'mahogany')
boat.box(WAY[0] - 0.02, WAY[0] + 0.02, FLOOR, 1.25, WELL[0], 2.4, 'mahogany')
solid(WAY[0] - 0.03, WAY[0] + 0.03, FLOOR, 1.35, WELL[0], 2.4)
for side, f0, f1 in ((1, WELL[0], 2.4), (-1, *AFT_WELL)):
    x = side * INNER
    boat.quad((x, -0.75, f0), (x, -0.75, f1), (x, FLOOR, f1), (x, FLOOR, f0), 'mahogany', (-side, 0, 0))
    solid(min(x, x + side * 0.05), max(x, x + side * 0.05), -0.8, FLOOR, f0, f1)
boat.quad((WAY[0], -0.75, WELL[0]), (INNER, -0.75, WELL[0]), (INNER, FLOOR, WELL[0]), (WAY[0], FLOOR, WELL[0]), 'mahogany', (0, 0, 1))
boat.quad((-INNER, -0.5, AFT_WELL[1]), (AFT_WAY[1], -0.5, AFT_WELL[1]), (AFT_WAY[1], FLOOR, AFT_WELL[1]), (-INNER, FLOOR, AFT_WELL[1]), 'mahogany', (0, 0, -1))

# the helm
boat.box(-INNER, WAY[0] - 0.02, FLOOR, 1.12, 1.92, 2.36, 'mahogany', skip='blf')
boat.quad((-INNER, 1.12, 1.92), (WAY[0] - 0.02, 1.12, 1.92), (WAY[0] - 0.02, 1.36, 2.08), (-INNER, 1.36, 2.08), 'mahogany', (0, 1, -1))
boat.quad((-INNER, 1.36, 2.08), (WAY[0] - 0.02, 1.36, 2.08), (WAY[0] - 0.02, 1.36, 2.36), (-INNER, 1.36, 2.36), 'mahogany', (0, 1, 0))
boat.quad((WAY[0] - 0.02, 1.12, 1.92), (WAY[0] - 0.02, 1.12, 2.36), (WAY[0] - 0.02, 1.36, 2.36), (WAY[0] - 0.02, 1.36, 2.08), 'mahogany', (1, 0, 0))
solid(-INNER, WAY[0], FLOOR, 1.36, 1.9, 2.36, name='helm')
SLOPE = V(0, 0.24, 0.16).normalized()
FACE = V(0, 0.16, -0.24).normalized()


def panel(x, along):
    """A place on the sloping panel of the helm."""
    return V(x, 1.12, 1.92) + SLOPE * along


def wheel(name, x, y, f, radius):
    part = Shape(name, (x, y, f))
    part.ring((x, y, f), (0, 0, 1), radius, 0.017, 'mahogany', 28, 8)
    part.bar((x, y, f - 0.05), (x, y, f + 0.05), 0.05, 'brass', 12)
    for i in range(8):
        a = 2 * math.pi * i / 8
        dx, dy = math.sin(a), math.cos(a)
        part.bar((x + dx * 0.04, y + dy * 0.04, f), (x + dx * (radius + 0.02), y + dy * (radius + 0.02), f), 0.011, 'mahogany', 6)
        part.bar((x + dx * (radius + 0.02), y + dy * (radius + 0.02), f), (x + dx * (radius + 0.13), y + dy * (radius + 0.13), f), 0.012, 'brass' if i == 0 else 'mahogany', 6, 0.017)
    part.build()


wheel('part-wheel', -0.45, 1.24, 1.76, 0.24)
boat.bar((-0.45, 1.24, 1.8), (-0.45, 1.24, 1.98), 0.025, 'brass', 10)
wheel('part-wheel-out', -0.6, 2.62, -1.78, 0.22)
boat.bar((-0.6, 2.62, -1.74), (-0.6, 2.62, -1.62), 0.022, 'brass', 10)
spot('helm', -0.45, FLOOR, 1.36, 0)


def knob(name, middle, axis, parts, colour_origin=None):
    """A small round thing that sticks out along an axis: a list of (from, to, radius, material)."""
    part = Shape(name, (middle.x, middle.z, middle.y))
    for a, b, r, colour in parts:
        part.bar(middle + axis * a, middle + axis * b, r, colour, 12)
    return part


knob('part-engine', panel(0.17, 0.09), FACE, [(0, 0.012, 0.03, 'brass'), (0.012, 0.03, 0.02, 'signal')]).build()
knob('part-horn', panel(0.17, 0.2), FACE, [(0, 0.012, 0.026, 'brass'), (0.012, 0.03, 0.017, 'black')]).build()
for i, word in enumerate(('cabin', 'deck', 'nav')):
    p = panel(-0.97 + i * 0.09, 0.09)
    boat.bar(p, p + FACE * 0.006, 0.024, 'brass', 10)
    part = Shape(f'part-switch-{word}', (p.x, p.z, p.y))
    part.bar(p, p + FACE * 0.05 - SLOPE * 0.02, 0.007, 'brass', 8, 0.01)
    part.build()
for i, word in enumerate(('speed', 'engine')):  # dials with needles
    p = panel(-0.78 + i * 0.13 if i == 0 else -0.14, 0.17)
    boat.bar(p, p + FACE * 0.015, 0.055, 'brass', 18)
    boat.bar(p + FACE * 0.0151, p + FACE * 0.017, 0.047, 'paper', 18)
    part = Shape(f'part-needle-{word}', (p.x, p.z, p.y))
    part.tube([p + FACE * 0.02 - SLOPE * 0.012, p + FACE * 0.02 + SLOPE * 0.04], [0.004, 0.0015], 'signal', 5)
    part.build()
throttle = Shape('part-throttle', (0.02, 1.33, 2.02))
throttle.bar((0.02, 1.33, 2.02), (0.02, 1.52, 2.02), 0.009, 'steel', 8)
throttle.ball((0.02, 1.535, 2.02), 0.026, 'signal')
throttle.build()
boat.box(-0.03, 0.07, 1.27, 1.37, 1.98, 2.09, 'steel')
# compass: a card that turns under a glass dome
boat.bar((-0.45, 1.36, 2.2), (-0.45, 1.42, 2.2), 0.1, 'brass', 18, 0.085)
card = Shape('part-compass', (-0.45, 1.445, 2.2))
card.bar((-0.45, 1.425, 2.2), (-0.45, 1.445, 2.2), 0.072, 'paper', 20)
card.tube([(-0.45, 1.449, 2.2), (-0.45, 1.449, 2.265)], [0.013, 0.001], 'signal', 4)
card.tube([(-0.45, 1.449, 2.2), (-0.45, 1.449, 2.135)], [0.013, 0.001], 'black', 4)
card.build()
glass.ball((-0.45, 1.42, 2.2), 0.085, 'glass', 5, 14, 0.0)

# saloon: sofa, table, shelf with the radio, a clock
boat.box(AFT_WAY[1] + 0.02, INNER, FLOOR, 0.72, -1.55, -1.02, 'mahogany', skip='b')
boat.box(AFT_WAY[1] + 0.04, INNER - 0.01, 0.72, 0.86, -1.5, -1.0, 'grey', skip='b')
boat.box(AFT_WAY[1] + 0.04, INNER - 0.01, 0.86, 1.34, -1.55, -1.42, 'grey')
boat.box(AFT_WAY[1] - 0.02, AFT_WAY[1] + 0.03, FLOOR, 1.12, -1.55, -1.0, 'mahogany')
solid(AFT_WAY[1] - 0.02, INNER, FLOOR, 0.86, -1.55, -1.0)
solid(AFT_WAY[1] - 0.03, AFT_WAY[1] + 0.03, FLOOR, 1.12, -1.55, AFT_WELL[1])
boat.box(AFT_WAY[1] - 0.02, AFT_WAY[1] + 0.02, FLOOR, 1.12, -1.0, AFT_WELL[1], 'mahogany')
use('sofa', AFT_WAY[1] + 0.05, INNER, 0.6, 1.36, -1.55, -1.0)
spot('sofa', 0.35, 0.86, -1.24, 0)
spot('sofa-stand', -0.6, FLOOR, -0.3, 0)
boat.box(-0.24, 0.84, 1.13, 1.17, -0.88, -0.36, 'mahogany')
for x in (-0.05, 0.65):
    boat.box(x - 0.05, x + 0.05, FLOOR, 1.13, -0.68, -0.56, 'mahogany', skip='bt')
solid(-0.24, 0.84, FLOOR, 1.17, -0.88, -0.36)
use('table', -0.24, 0.84, 1.13, 1.18, -0.88, -0.36)
boat.box(AFT_WAY[1] + 0.02, INNER, 1.42, 1.45, -1.55, -1.38, 'mahogany')
use('shelf', AFT_WAY[1] + 0.02, INNER, 1.42, 1.46, -1.55, -1.38)
RADIO = 0.62
boat.box(RADIO - 0.17, RADIO + 0.17, 1.45, 1.65, -1.55, -1.41, 'mahogany')
boat.box(RADIO - 0.15, RADIO + 0.04, 1.475, 1.625, -1.411, -1.405, 'paper')
for i in range(6):
    boat.box(RADIO - 0.14, RADIO + 0.03, 1.49 + i * 0.022, 1.497 + i * 0.022, -1.406, -1.4, 'mahogany')
knob('part-radio', V(RADIO + 0.1, 1.51, -1.41), V(0, 0, 1), [(0, 0.02, 0.014, 'brass')]).build()
dial = knob('part-volume', V(RADIO + 0.1, 1.59, -1.41), V(0, 0, 1), [(0, 0.028, 0.026, 'brass')])
dial.bar((RADIO + 0.1, 1.597, -1.381), (RADIO + 0.1, 1.613, -1.381), 0.003, 'black', 5)
dial.build()
boat.bar((0, 2.25, -1.55), (0, 2.25, -1.52), 0.085, 'brass', 24)
boat.bar((0, 2.25, -1.52), (0, 2.25, -1.518), 0.073, 'paper', 24)
for i in range(12):
    a = math.pi * i / 6
    boat.bar((-math.sin(a) * 0.063, 2.25 + math.cos(a) * 0.063, -1.518), (-math.sin(a) * 0.063, 2.25 + math.cos(a) * 0.063, -1.516), 0.004, 'black', 5)
for word, long, wide, out in (('hour', 0.036, 0.0045, 0.004), ('minute', 0.057, 0.003, 0.008)):
    hand = Shape(f'part-{word}', (0, 2.25, -1.518 + out))
    hand.bar((0, 2.24, -1.518 + out), (0, 2.25 + long, -1.518 + out), wide, 'black', 5)
    hand.build()
use('clock', -0.09, 0.09, 2.16, 2.34, -1.56, -1.5)

# lamps: a round glass on a brass foot
for word, x, y, f in (('house', 0, ROOF - 0.06, 0.55), ('fore', 0, deck(at(3.6)) - 0.07, 3.6), ('aft', 0, 1.72, -2.9)):
    boat.bar((x, y, f), (x, y - 0.02, f), 0.07, 'brass', 14)
    boat.ball((x, y - 0.045, f), 0.055, 'lamp-cabin', 5, 12)
    spot(f'lamp-{word}', x, y - 0.14, f)
for word, y, f in (('ahead', ROOF + 0.05, 2.2), ('behind', ROOF + 0.05, -1.55)):
    boat.box(-0.07, 0.07, ROOF, ROOF + 0.09, f - 0.03, f + 0.03, 'steel')
    boat.box(-0.055, 0.055, ROOF + 0.015, ROOF + 0.075, *((f + 0.03, f + 0.036) if f > 0 else (f - 0.036, f - 0.03)), 'lamp-deck')
    spot(f'lamp-{word}', 0, 3.3, f + (1.2 if f > 0 else -1.6))
boat.box(-1.17, -1.11, 2.45, 2.55, 1.95, 2.05, 'lamp-port')
boat.box(1.11, 1.17, 2.45, 2.55, 1.95, 2.05, 'lamp-starboard')

# ---------------------------------------------------------------- the roof of the aft cabin, with the second helm

TOP = 1.8
boat.slab((-TRUNK[2] - 0.03, TOP, TRUNK[0] - 0.03), (0, 0, 1), (1, 0, 0), (3.83, 1.96), 0.07, 'white', back='teak')
solid(-TRUNK[2], TRUNK[2], TOP - 0.07, TOP, TRUNK[0], TRUNK[1])
for side in (-1, 1):
    x = 0.90 if side > 0 else -TRUNK[2]
    holes = [(0.9, 1.35, 0.28, 0.5), (2.2, 2.65, 0.28, 0.5)]
    boat.slab((x, 1.1, TRUNK[0]), (0, 0, 1), (0, 1, 0), (3.8, TOP - 0.07 - 1.1), 0.05, 'mahogany', holes, fine=0.5)
    for a, b, c, d in holes:
        glass.quad((side * 0.925, 1.1 + c, TRUNK[0] + a), (side * 0.925, 1.1 + c, TRUNK[0] + b), (side * 0.925, 1.1 + d, TRUNK[0] + b), (side * 0.925, 1.1 + d, TRUNK[0] + a), 'glass', (side, 0, 0))
    x0, x1 = sorted((side * 0.9, side * 0.95))
    solid(x0, x1, 1.08, TOP, *TRUNK[:2])
    boat.bar((side * 0.8, TOP + 0.04, -5.2), (side * 0.8, TOP + 0.04, -2.2), 0.014, 'mahogany', 6)
boat.slab((-0.95, 1.1, TRUNK[0]), (1, 0, 0), (0, 1, 0), (1.9, TOP - 0.07 - 1.1), -0.05, 'mahogany')
solid(-0.95, 0.95, 1.08, TOP, TRUNK[0], TRUNK[0] + 0.05)
for x0, x1, f0, f1, y in ((-0.35, 0.35, -5.68, -5.42, 1.49), (-1.23, -0.97, -2.25, -1.8, 1.46), (0.97, 1.23, -2.25, -1.8, 1.46)):  # steps up to it
    boat.box(x0, x1, deck(at(f0)), y, f0, f1, 'mahogany', top='teak', skip='b')
    solid(x0, x1, 1.0, y, f0, f1)
boat.slab((-1.1, ROOF, -1.0), (1, 0, 0), (0, 1, 0), (2.2, 0.22), 0.03, 'mahogany')  # a low screen against the wind
mast = -2.15
boat.box(-0.1, 0.1, TOP, TOP + 0.75, mast - 0.1, mast + 0.1, 'white', skip='b')
boat.tube([(0, TOP + 0.1, mast), (0, 7.4, mast)], [0.075, 0.045], 'mahogany', 10)
boat.bar((-0.7, 5.6, mast), (0.7, 5.6, mast), 0.02, 'mahogany', 6)
boat.ball((0, 7.42, mast), 0.05, 'lamp-white', 5, 10)
for x in (-0.95, 0.95):
    boat.bar((x, deck(at(mast)) + 0.05, mast - 0.4), (0, 5.6, mast), 0.005, 'steel', 4)
boat.bar((0, deck(0.95) + 0.05, 6.55), (0, 7.2, mast + 0.05), 0.005, 'steel', 4)
boat.bar((0, yd + 0.05, -6.8), (0, 7.2, mast - 0.05), 0.005, 'steel', 4)
solid(-0.1, 0.1, TOP, 6, mast - 0.1, mast + 0.1)
spot('helm-out', -0.6, TOP, -2.12, 0)
# the telescope on its stand
SCOPE = (0.3, -4.0)
for i in range(3):
    a = 2 * math.pi * i / 3 + 0.3
    boat.bar((SCOPE[0] + 0.32 * math.cos(a), TOP, SCOPE[1] + 0.32 * math.sin(a)), (SCOPE[0], TOP + 1.12, SCOPE[1]), 0.014, 'mahogany', 6)
scope = Shape('part-telescope', (SCOPE[0], TOP + 1.2, SCOPE[1]))
x, y, f = SCOPE[0], TOP + 1.2, SCOPE[1]
scope.bar((x, y, f - 0.4), (x, y, f + 0.42), 0.032, 'brass', 14, 0.045)
scope.bar((x, y, f + 0.4), (x, y, f + 0.52), 0.053, 'mahogany', 14)
scope.bar((x, y, f - 0.52), (x, y, f - 0.4), 0.02, 'black', 12)
scope.bar((x, y - 0.09, f), (x, y, f), 0.018, 'brass', 8)
scope.build()
solid(SCOPE[0] - 0.14, SCOPE[0] + 0.14, TOP, TOP + 1.2, SCOPE[1] - 0.14, SCOPE[1] + 0.14)
spot('telescope', SCOPE[0], TOP, SCOPE[1] - 0.62, 0)

# ---------------------------------------------------------------- forward cabin

LOW = -0.65
wide = lambda f, y: half_at(at(f), y) - 0.06  # noqa: E731
cells = [2.4 + 0.3 * i for i in range(13)]
for f0, f1 in zip(cells, cells[1:]):
    a, b = wide(f0, LOW), wide(f1, LOW)
    boat.quad((-a, LOW, f0), (a, LOW, f0), (b, LOW, f1), (-b, LOW, f1), 'sole', (0, 1, 0))
    solid(-1.6, 1.6, LOW - 0.1, LOW, f0, f1)
    for side in (-1, 1):  # the ship's side, at the height of a hip
        w = min(wide(f0, LOW + 0.35), wide(f1, LOW + 0.35))
        solid(*sorted((side * w, side * (w + 0.6))), LOW, 1.1, f0, f1)
    if f0 >= 4.1:  # a sofa along both sides, meeting in the bow
        for side in (-1, 1):
            y = LOW + 0.42
            o0, o1 = wide(f0, y), wide(f1, y)
            i0, i1 = max(0.0, o0 - 0.52), max(0.0, o1 - 0.52)
            q = lambda w, y, f: (side * w, y, f)  # noqa: E731
            boat.quad(q(i0, y, f0), q(o0, y, f0), q(o1, y, f1), q(i1, y, f1), 'cushion', (0, 1, 0))
            boat.quad(q(i0, y, f0), q(i1, y, f1), q(i1, y - 0.12, f1), q(i0, y - 0.12, f0), 'cushion', (-side, 0, -0.3))
            boat.quad(q(i0, y - 0.12, f0), q(i1, y - 0.12, f1), q(i1, LOW, f1), q(i0, LOW, f0), 'white', (-side, 0, -0.3))
            b0, b1 = wide(f0, y + 0.42) - 0.1, wide(f1, y + 0.42) - 0.1
            boat.quad(q(o0 - 0.1, y, f0), q(o1 - 0.1, y, f1), q(b1, y + 0.42, f1), q(b0, y + 0.42, f0), 'cushion', (-side, 0, 0))
            boat.quad(q(b0, y + 0.42, f0), q(b1, y + 0.42, f1), q(b1 + 0.1, y + 0.42, f1), q(b0 + 0.1, y + 0.42, f0), 'cushion', (0, 1, 0))
            if f0 < 4.15:
                boat.quad(q(i0, LOW, f0), q(o0, LOW, f0), q(o0, y, f0), q(i0, y, f0), 'white', (0, 0, -1))
            solid(*sorted((side * min(i0, i1), side * o0)), LOW, y, f0, f1)
bow = 6.0
boat.quad((-wide(bow, 0.5) - 0.1, LOW, bow), (wide(bow, 0.5) + 0.1, LOW, bow), (wide(bow, 1.3) + 0.1, deck(at(bow)), bow), (-wide(bow, 1.3) - 0.1, deck(at(bow)), bow), 'white', (0, 0, -1), 0.15)
solid(-1, 1, LOW, 1.3, bow, bow + 0.1)
use('bow-sofa', -1.1, 1.1, LOW + 0.2, 0.25, 4.25, 5.9)
spot('bow-sofa', 0.62, LOW + 0.42, 4.75, 140)
spot('bow-sofa-stand', 0, LOW, 4.0, 0)

# galley to port
GALLEY = (2.55, 4.0)
COUNTER = 0.25
boat.box(-1.5, -0.42, COUNTER - 0.04, COUNTER, *GALLEY, 'mahogany', skip='l')
boat.box(-0.48, -0.44, LOW, COUNTER - 0.04, *GALLEY, 'mahogany', skip='b')
for f in GALLEY:
    boat.box(-1.5, -0.44, LOW, COUNTER - 0.04, f - 0.02, f + 0.02, 'mahogany', skip='bl')
solid(-1.5, -0.42, LOW, COUNTER, *GALLEY)
use('counter', -1.3, -0.42, COUNTER - 0.05, COUNTER + 0.01, *GALLEY)
boat.box(-0.98, -0.5, COUNTER, COUNTER + 0.03, 2.62, 3.12, 'steel', skip='b')
for x in (-0.86, -0.62):
    for f in (2.75, 2.99):
        boat.ring((x, COUNTER + 0.04, f), (0, 1, 0), 0.055, 0.007, 'black', 14, 4)
boat.box(-0.92, -0.58, COUNTER + 0.001, COUNTER + 0.006, 3.3, 3.62, 'steel')
boat.box(-0.89, -0.61, COUNTER + 0.002, COUNTER + 0.009, 3.33, 3.59, 'black')
boat.tube([(-0.98, COUNTER, 3.46), (-0.98, COUNTER + 0.24, 3.46), (-0.93, COUNTER + 0.29, 3.46), (-0.83, COUNTER + 0.27, 3.46), (-0.81, COUNTER + 0.22, 3.46)], 0.011, 'steel', 8)
kettle = Shape('part-kettle', (-0.62, COUNTER + 0.05, 2.99))
kettle.tube([(-0.62, COUNTER + 0.05, 2.99), (-0.62, COUNTER + 0.1, 2.99), (-0.62, COUNTER + 0.17, 2.99), (-0.62, COUNTER + 0.2, 2.99)], [0.088, 0.09, 0.062, 0.03], 'steel', 16)
kettle.ball((-0.62, COUNTER + 0.21, 2.99), 0.014, 'black', 4, 8)
kettle.tube([(-0.62, COUNTER + 0.12, 3.06), (-0.62, COUNTER + 0.15, 3.12), (-0.62, COUNTER + 0.185, 3.14)], [0.017, 0.012, 0.01], 'steel', 8)
kettle.tube([(-0.62, COUNTER + 0.16, 3.05), (-0.62, COUNTER + 0.26, 3.04), (-0.62, COUNTER + 0.28, 2.99), (-0.62, COUNTER + 0.26, 2.94), (-0.62, COUNTER + 0.16, 2.93)], 0.008, 'black', 6)
kettle.build()
mug = Shape('part-mug', (-0.56, COUNTER, 3.82))
mug.tube([(-0.56, COUNTER, 3.82), (-0.56, COUNTER + 0.09, 3.82)], [0.036, 0.04], 'blue', 14)
mug.tube([(-0.56, COUNTER + 0.09, 3.82), (-0.56, COUNTER + 0.075, 3.82)], [0.036, 0.034], 'drink', 14)
mug.tube([(-0.56, COUNTER + 0.075, 3.855), (-0.56, COUNTER + 0.07, 3.885), (-0.56, COUNTER + 0.03, 3.885), (-0.56, COUNTER + 0.02, 3.855)], 0.006, 'blue', 6)
mug.build()
for i, f in enumerate((2.62, 3.32)):  # cupboard doors under the counter
    door = Shape(f'part-cupboard-{i + 1}', (-0.43, -0.2, f))
    door.box(-0.44, -0.42, LOW + 0.1, COUNTER - 0.1, f, f + 0.62, 'mahogany')
    door.bar((-0.42, -0.06, f + 0.55), (-0.395, -0.06, f + 0.55), 0.013, 'brass', 8)
    door.build()
# chart desk to starboard
DESK = (3.2, 4.0)
boat.box(0.5, 1.45, 0.12, 0.17, *DESK, 'mahogany', skip='r')
for f in DESK:
    boat.box(0.52, 1.4, LOW, 0.12, f - 0.02, f + 0.02, 'mahogany', skip='br')
boat.box(0.52, 0.56, LOW, 0.12, *DESK, 'mahogany', skip='b')
boat.box(0.56, 1.05, 0.17, 0.174, 3.28, 3.92, 'paper', skip='b')
solid(0.5, 1.4, LOW, 0.17, *DESK)
use('desk', 0.5, 1.2, 0.1, 0.18, *DESK)

# ---------------------------------------------------------------- aft cabin

DEEP = -0.35
cells = [-5.4 + 0.38 * i for i in range(11)]
for f0, f1 in zip(cells, cells[1:]):
    a, b = wide(f0, DEEP), wide(f1, DEEP)
    boat.quad((-a, DEEP, f0), (a, DEEP, f0), (b, DEEP, f1), (-b, DEEP, f1), 'sole', (0, 1, 0))
    solid(-1.6, 1.6, DEEP - 0.1, DEEP, f0, f1)
    for side in (-1, 1):
        w = min(wide(f0, 0), wide(f1, 0))
        solid(*sorted((side * w, side * (w + 0.4))), DEEP, 1.08, f0, f1)
        solid(*sorted((side * 0.95, side * 1.6)), 1.08, 1.12, f0, f1)
end = -5.4
boat.quad((-1.62, DEEP, end), (1.62, DEEP, end), (1.62, 1.12, end), (-1.62, 1.12, end), 'mahogany', (0, 0, 1), 0.2)
solid(-1.6, 1.6, DEEP, 1.1, end - 0.1, end)
boat.box(-0.72, 0.72, DEEP, 0.12, -5.38, -3.45, 'mahogany', skip='ba')
boat.box(-0.7, 0.7, 0.12, 0.27, -5.38, -3.47, 'white', skip='ba')
boat.box(-0.72, 0.72, 0.2, 0.29, -5.0, -3.44, 'cushion', skip='b')
for x in (-0.36, 0.36):
    boat.box(x - 0.27, x + 0.27, 0.27, 0.38, -5.34, -5.0, 'white', skip='b')
solid(-0.72, 0.72, DEEP, 0.28, -5.4, -3.45)
use('bed', -0.72, 0.72, 0.13, 0.4, -5.38, -3.46)
spot('bed', 0.3, 0.28, -5.0, 0)
spot('bed-stand', 0, DEEP, -3.0, 0)
drawer = Shape('part-drawer', (0, -0.1, -3.45))
drawer.box(-0.6, 0.6, -0.27, 0.07, -3.45, -3.425, 'mahogany')
for x in (-0.3, 0.3):
    drawer.bar((x, -0.1, -3.425), (x, -0.1, -3.4), 0.014, 'brass', 8)
drawer.box(-0.57, 0.57, -0.25, -0.24, -3.95, -3.45, 'mahogany')
for x in (-0.57, 0.56):
    drawer.box(x, x + 0.012, -0.25, 0.03, -3.95, -3.45, 'mahogany')
drawer.box(-0.4, 0.1, -0.24, -0.12, -3.85, -3.55, 'paper')
drawer.build()
for side in (-1, 1):  # lockers along the sides
    x0, x1 = sorted((side * 1.02, side * 1.6))
    boat.box(x0, x1, DEEP, 0.3, -4.9, -2.0, 'mahogany', skip='b' + ('r' if side > 0 else 'l'))
    solid(x0, x1, DEEP, 0.3, -4.9, -2.0)

# ---------------------------------------------------------------- foredeck: hatch, seat, winch

yh = deck(at(4.35))
boat.slab((-0.36, yh + 0.1, 3.99), (0, 0, 1), (1, 0, 0), (0.72, 0.72), 0.2, 'mahogany', [(0.06, 0.66, 0.06, 0.66)])
hatch = Shape('part-hatch', (0, yh + 0.11, 4.7))
hatch.slab((-0.35, yh + 0.135, 4.0), (0, 0, 1), (1, 0, 0), (0.7, 0.7), 0.035, 'mahogany', [(0.1, 0.6, 0.1, 0.6)])
hatch.build()
hatch_glass = Shape('part-glass-hatch', (0, yh + 0.11, 4.7))
hatch_glass.quad((-0.25, yh + 0.12, 4.1), (0.25, yh + 0.12, 4.1), (0.25, yh + 0.12, 4.6), (-0.25, yh + 0.12, 4.6), 'glass', (0, 1, 0))
hatch_glass.build()
solid(-0.36, 0.36, yh, yh + 0.45, 3.99, 4.71, name='hatch')
yb = deck(at(5.5))
boat.box(-0.62, 0.62, yb + 0.36, yb + 0.42, 5.35, 5.72, 'mahogany')
boat.box(-0.6, 0.6, yb + 0.42, yb + 0.47, 5.36, 5.71, 'grey', skip='b')
for x in (-0.5, 0.5):
    boat.box(x - 0.03, x + 0.03, yb - 0.02, yb + 0.36, 5.4, 5.67, 'mahogany', skip='bt')
solid(-0.62, 0.62, yb - 0.1, yb + 0.47, 5.35, 5.72)
use('bow-seat', -0.62, 0.62, yb + 0.1, yb + 0.5, 5.34, 5.73)
spot('bow-seat', 0, yb + 0.47, 5.56, 0)
spot('bow-seat-stand', 0, deck(at(5.0)), 5.05, 0)
yw = deck(at(6.2))
boat.box(-0.14, 0.14, yw - 0.02, yw + 0.12, 6.0, 6.4, 'mahogany', skip='b')
boat.bar((-0.17, yw + 0.2, 6.18), (0.17, yw + 0.2, 6.18), 0.075, 'steel', 14)
boat.box(-0.08, 0.08, yw + 0.12, yw + 0.28, 6.1, 6.27, 'steel', skip='b')
solid(-0.2, 0.2, yw, yw + 0.4, 6.0, 6.42)

# a bench at the stern
boat.box(-1.2, 0.0, yd + 0.38, yd + 0.43, -6.82, -6.42, 'mahogany')
for x in (-1.1, -0.1):
    boat.box(x - 0.03, x + 0.03, yd, yd + 0.38, -6.76, -6.48, 'mahogany', skip='bt')
solid(-1.2, 0.0, yd, yd + 0.43, -6.82, -6.42)
use('stern-bench', -1.2, 0.0, yd + 0.1, yd + 0.46, -6.84, -6.4)
spot('stern-bench', -0.6, yd + 0.43, -6.6, 180)
spot('stern-bench-stand', -0.6, yd, -6.1, 180)
# two lifebuoys on the rail
for side in (-1, 1):
    x, y, _ = edge(-4.4, -0.05)
    boat.ring((side * (x - 0.05), y + 0.45, -4.4), (1, 0, 0), 0.23, 0.05, 'white', 20, 8)

spot('start', -0.72, TOP, -4.7, -12)

# ---------------------------------------------------------------- build, bake the open sky, export

# whatever stands in the hull is trimmed to the shape of its sides
for p in boat.points[HULL_ENDS:]:
    if -5.7 < p.y < 6.2 and p.z < deck(at(p.y)) - 0.1:
        most = max(0.0, half_at(at(p.y), p.z) - 0.03)
        p.x = max(-most, min(most, p.x))
boat.build()
glass.build()
flag = Shape('part-flag', (-1.2, yd + 1.45, -7.04))
for i in range(8):
    a, b = i / 8, (i + 1) / 8
    flag.quad((-1.2, yd + 1.15, -7.04 - 0.55 * a), (-1.2, yd + 1.15, -7.04 - 0.55 * b), (-1.2, yd + 1.47, -7.04 - 0.55 * b), (-1.2, yd + 1.47, -7.04 - 0.55 * a), 'signal', (1, 0, 0), 1)
flag.build()
bpy.context.view_layer.update()

points, faces = [], []
for thing in built:
    if 'glass' in thing.name or thing.name == 'part-flag':
        continue
    first = len(points)
    points += [thing.matrix_world @ v.co for v in thing.data.vertices]
    faces += [tuple(first + i for i in p.vertices) for p in thing.data.polygons]
tree = BVHTree.FromPolygons(points, faces)
RAYS = 72
spread = []
for i in range(RAYS):  # even over the half sphere, more of them straight up, as light falls on a face
    r, a = math.sqrt((i + 0.5) / RAYS), i * 2.39996323
    spread.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
LAMPS = {'cabin': ['house', 'fore', 'aft'], 'deck': ['ahead', 'behind']}
lamps = {key: [bpy.data.objects[f'spot-lamp-{n}'].location.copy() for n in names] for key, names in LAMPS.items()}
AROUND = [Vector(v) * 0.06 for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0))]  # a lamp has some size, so its shadows are soft


def lit(start, n, places):
    """Light from one set of lamps, with a little of what the walls send back."""
    total = 0.0
    for place in places:
        for off in AROUND:
            way = place + off - start
            far = way.length
            if far < 6 and tree.ray_cast(start, way / far, far)[0] is None:
                total += (0.8 * max(0.0, n.dot(way / far)) + 0.2) / (far * far + 0.35) / len(AROUND)
    return total


# The page's own file: a line of JSON, then corners of 16 bytes, then triangles.
#   place x 3 (16 bits each, 1/4000 m), material (8), open sky (8), direction x 3 (8 each), cabin lamps (8), deck lamps (8), 3 spare
order = list(COLOURS)
corners, triangles, parts = bytearray(), [], []
total = 0
for thing in sorted(built, key=lambda t: t.name):
    mesh = thing.data
    names = [m.name for m in mesh.materials]
    found = {}
    first = len(triangles)
    for p in mesh.polygons:
        ring = []
        for v in p.vertices:
            n = mesh.vertices[v].normal if p.use_smooth else p.normal
            kind = names[p.material_index]
            key = (v, kind, *(round(c * 127) for c in n))
            if key not in found:
                found[key] = total
                total += 1
                co = mesh.vertices[v].co
                # a little in from the edge of its face, or corners would see only what they touch
                start = thing.matrix_world @ co.lerp(p.center, 0.12) + n * 0.015
                one = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
                two = n.cross(one)
                seen = 0.0
                for a, b, c in spread:
                    way = one * a + two * b + n * c
                    if tree.ray_cast(start, way, 30)[0] is None:
                        seen += 1.0 if way.z > 0 else 0.35  # the sea sends back some of the light
                light = [min(255, round(255 * lit(start, n, lamps[k]) / 1.5)) for k in ('cabin', 'deck')]
                corners += struct.pack('<3hBB3bBB3x', *(round(4000 * c) for c in (co.x, co.z, -co.y)), order.index(kind),
                                       round(255 * seen / RAYS), *(round(127 * c) for c in (n.x, n.z, -n.y)), *light)
            ring.append(found[key])
        for i in range(1, len(ring) - 1):
            triangles += [ring[0], ring[i], ring[i + 1]]
    o = thing.location
    parts.append({'name': thing.name, 'at': [round(o.x, 4), round(o.z, 4), round(-o.y, 4)], 'first': first, 'count': len(triangles) - first})
assert total < 65536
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
words = json.dumps({'corners': total, 'materials': [{'name': k, 'colour': v} for k, v in COLOURS.items()], 'parts': parts, 'boxes': boxes}, separators=(',', ':')).encode()
words += b' ' * (-len(words) % 4)
out = os.path.join(HERE, '..', 'shared', 'boat.bin')
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'wb') as file:
    file.write(struct.pack('<I', len(words)) + words + bytes(corners) + struct.pack(f'<{len(triangles)}H', *triangles))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'simple-boat.blend'), compress=True)
print(f'BOAT {len(triangles) // 3} triangles, {total} corners, {count} solids, {os.path.getsize(out) / 1000:.0f} kB')
