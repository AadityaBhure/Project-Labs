"""
Tools to shape the boat with. Places are x to starboard, y up from the resting waterline and f forward, in
metres; V() turns them into Blender's own order. Every corner carries its own direction and its own place on
the material, so nothing has to be smoothed or unwrapped by hand afterwards.

Edges are never sharp. A small flat strip runs along them, and its corners keep the directions of the two
sides it joins, so that it catches the light as a rounded edge does, for few triangles.
"""

import bisect
import math
import random

from mathutils import Matrix, Vector

V = lambda x, y, f: Vector((x, f, y))  # noqa: E731
X, UP, AHEAD = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
vec = lambda p: p if isinstance(p, Vector) else V(*p)  # noqa: E731
chance = random.Random(1948)
SMOOTH = math.cos(math.radians(38))


def rounded(w, h, r, steps=3, at=(0, 0)):
    """A rectangle with round corners, anticlockwise, around `at`."""
    r = min(r, w / 2, h / 2)
    out = []
    for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for k in range(steps + 1):
            a = math.pi / 2 * (i + k / steps)
            out.append((at[0] + sx * (w / 2 - r) + r * math.cos(a), at[1] + sy * (h / 2 - r) + r * math.sin(a)))
    return out


def circle(r, sides=12):
    return [(r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides)) for i in range(sides)]


def curve(points, steps=6, closed=False):
    """A smooth line through these places."""
    p = [vec(q) for q in points]
    n = len(p)
    out = []
    for i in range(n if closed else n - 1):
        a, b, c, d = (p[(i + k) % n] if closed else p[min(max(i + k, 0), n - 1)] for k in (-1, 0, 1, 2))
        for k in range(steps):
            t = k / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(p[-1].copy())
    return out


class Shape:
    """Gathers faces, then becomes one object."""

    def __init__(self, name, origin=(0, 0, 0)):
        self.name, self.origin = name, vec(origin).copy()
        self.points, self.ways, self.spots, self.faces, self.names = [], [], [], [], []
        self.pieces, self.group = [], None  # where each piece starts
        self.wrapped = {}  # places on the light's sheet for round things, so that they are laid out in one piece
        self.body = None  # what it weighs and its rough shape, if nothing holds it in its place
        self.thin = {}  # how thick wires and pipes are, which the page never draws thinner than it can show

    def piece_of(self, i):
        return bisect.bisect_right(self.pieces, i)

    # ---------------------------------------------------------------- the basis of all the rest

    def add(self, points, ways, spots, faces, name):
        first = len(self.points)
        if not self.group:
            self.pieces.append(first)
        self.points += [p.copy() for p in points]
        self.ways += [w.normalized() if w.length > 1e-9 else UP.copy() for w in ways]
        self.spots += [tuple(s) for s in spots]
        for face in faces:
            a, b, c = (points[i] for i in face[:3])
            n = (b - a).cross(c - a)
            if len(face) > 3:
                n += (c - a).cross(points[face[3]] - a)
            if n.length < 1e-12:
                continue
            if n.dot(sum((self.ways[first + i] for i in face), Vector())) < 0:
                face = tuple(reversed(face))
            self.faces.append(tuple(first + i for i in face))
            self.names.append(name)

    def soft(self, points, spots, faces, name, out=None):
        """Faces that flow into each other. Corners in the same place share a direction."""
        sums = {}
        key = lambda p: (round(p.x, 5), round(p.y, 5), round(p.z, 5))  # noqa: E731
        for face in faces:
            a, b, c = points[face[0]], points[face[1]], points[face[2]]
            n = (b - a).cross(c - a)
            if len(face) > 3:
                n += (c - a).cross(points[face[3]] - a)
            for i in face:
                k = key(points[i])
                sums[k] = sums.get(k, Vector()) + n
        ways = [sums.get(key(p), UP).copy() for p in points]
        if out is not None:
            total = sum((w.dot(out(p) if callable(out) else out) for p, w in zip(points, ways)), 0.0)
            if total < 0:
                ways = [-w for w in ways]
        self.add(points, ways, spots, faces, name)

    def quad(self, a, b, c, d, name, out, along=None, spot=None):
        """A flat face. `along` is the way of the grain; `spot` gives the four places on a picture instead."""
        p = [vec(q) for q in (a, b, c, d)]
        n = (p[1] - p[0]).cross(p[3] - p[0])
        if n.length < 1e-9:
            n = (p[2] - p[1]).cross(p[3] - p[1])
        n.normalize()
        if n.dot(vec(out)) < 0:
            n = -n
        if spot is None:
            g = vec(along) if along is not None else max((p[1] - p[0], p[3] - p[0]), key=lambda e: e.length)
            g = (g - n * g.dot(n)).normalized()
            s = g.cross(n)
            spot = [(q.dot(s), q.dot(g)) for q in p]
        self.add(p, [n] * 4, spot, [(0, 1, 2, 3)], name)

    def picture(self, corner, u, v, wide, tall, where, name='decal'):
        """Part of the sheet of pictures, on a flat place. `where` is left, bottom, right, top, from 0 to 1."""
        o, u, v = vec(corner), vec(u).normalized(), vec(v).normalized()
        l, b, r, t = where
        self.quad(o, o + u * wide, o + u * wide + v * tall, o + v * tall, name, u.cross(v), spot=[(l, b), (r, b), (r, t), (l, t)])

    # ---------------------------------------------------------------- boards and blocks

    def block(self, corner, axes, size, name, r=0.004, skip=(), grain=None):
        """A board with worn edges. `axes` are three directions at right angles; `skip` leaves sides out: 0- 0+ 1- ..."""
        o = vec(corner)
        axes = [vec(a).normalized() for a in axes]
        r = min(r, min(size) * 0.45)
        g = grain if grain is not None else max(range(3), key=lambda i: size[i])
        off = (chance.uniform(0, 3), chance.uniform(0, 3))
        points, ways, spots, faces, at = [], [], [], [], {}
        for a in range(3):
            b, c = [i for i in range(3) if i != a]
            along = g if g != a else max((b, c), key=lambda i: size[i])
            across = b if along == c else c
            for s in (0, 1):
                key = f'{a}{"-+"[s]}'
                for sb in (0, 1):
                    for sc in (0, 1):
                        k = [0.0] * 3
                        k[a] = s * size[a]
                        k[b] = r + sb * (size[b] - 2 * r)
                        k[c] = r + sc * (size[c] - 2 * r)
                        side = [0] * 3
                        side[a], side[b], side[c] = s, sb, sc
                        at[a, tuple(side)] = len(points)
                        points.append(o + axes[0] * k[0] + axes[1] * k[1] + axes[2] * k[2])
                        ways.append(axes[a] * (1 if s else -1))
                        # the sides lie next to each other on the wood, as if it were folded around the board
                        spots.append((off[0] + k[across] + (0.37 * a + 0.11 * s), off[1] + k[along]))
                if key not in skip:
                    n = [at[a, tuple(s if i == a else (q if i == b else w) for i in range(3))] for q, w in ((0, 0), (1, 0), (1, 1), (0, 1))]
                    faces.append(tuple(n))
        gone = {(int(k[0]), 1 if k[1] == '+' else 0) for k in skip}
        if r > 0:
            for a in range(3):  # strips along the edges that run this way
                b, c = [i for i in range(3) if i != a]
                for sb in (0, 1):
                    for sc in (0, 1):
                        if (b, sb) in gone or (c, sc) in gone:
                            continue
                        side = lambda s: tuple(s if i == a else (sb if i == b else sc) for i in range(3))  # noqa: E731, B023
                        faces.append((at[b, side(0)], at[b, side(1)], at[c, side(1)], at[c, side(0)]))
            for s0 in (0, 1):
                for s1 in (0, 1):
                    for s2 in (0, 1):
                        if not gone & {(0, s0), (1, s1), (2, s2)}:
                            faces.append(tuple(at[a, (s0, s1, s2)] for a in range(3)))
        self.add(points, ways, spots, faces, name)

    def box(self, x0, x1, y0, y1, f0, f1, name, r=0.004, skip='', turn=0.0, about=None, grain=None):
        """A board that stands straight. `skip`: l r (port, starboard) b t (bottom, top) a f (aft, forward)."""
        m = Matrix.Rotation(turn, 3, 'Z')
        mid = vec(about) if about else V((x0 + x1) / 2, 0, (f0 + f1) / 2)
        o = mid + m @ (V(x0, y0, f0) - mid)
        words = {'l': '0-', 'r': '0+', 'b': '1-', 't': '1+', 'a': '2-', 'f': '2+'}
        self.block(o, (m @ X, UP, m @ AHEAD), (x1 - x0, y1 - y0, f1 - f0), name, r, tuple(words[k] for k in skip), grain)

    def slab(self, corner, u, v, size, thick, name, holes=(), back=None, along=None, edges=True):
        """A plate in any plane with holes: u0, u1, v0, v1. `along` is 0 or 1, the way of the grain."""
        o, u, v = vec(corner), vec(u).normalized(), vec(v).normalized()
        w = u.cross(v).normalized()
        if thick < 0:
            w, thick = -w, -thick
        us = sorted({0, size[0], *(h for hole in holes for h in hole[:2])})
        vs = sorted({0, size[1], *(h for hole in holes for h in hole[2:4])})
        full = lambda i, j: 0 <= i < len(us) - 1 and 0 <= j < len(vs) - 1 and not any(  # noqa: E731
            h[0] <= us[i] + 1e-6 and us[i + 1] <= h[1] + 1e-6 and h[2] <= vs[j] + 1e-6 and vs[j + 1] <= h[3] + 1e-6 for h in holes)
        p = lambda a, b, c: o + u * a + v * b + w * c  # noqa: E731
        way = (u, v)[along if along is not None else (0 if size[0] > size[1] else 1)]
        for i in range(len(us) - 1):
            for j in range(len(vs) - 1):
                if not full(i, j):
                    continue
                a, b, c, d = us[i], us[i + 1], vs[j], vs[j + 1]
                self.quad(p(a, c, thick), p(b, c, thick), p(b, d, thick), p(a, d, thick), name, w, way)
                self.quad(p(a, c, 0), p(b, c, 0), p(b, d, 0), p(a, d, 0), back or name, -w, way)
                for open_, q, r, out in ((not full(i - 1, j), (a, c), (a, d), -u), (not full(i + 1, j), (b, c), (b, d), u),
                                         (not full(i, j - 1), (a, c), (b, c), -v), (not full(i, j + 1), (a, d), (b, d), v)):
                    if open_ and edges:
                        self.quad(p(*q, 0), p(*r, 0), p(*r, thick), p(*q, thick), name, out)

    def panelled(self, corner, u, v, size, cols, rows, name, panel=None, stile=0.07, thick=0.022, sunk=0.009, r=0.003):
        """Frame and panels: uprights and rails with raised panels held between them. It stands out along u x v."""
        o, u, v = vec(corner), vec(u).normalized(), vec(v).normalized()
        w = u.cross(v)
        wide = [1] * cols if isinstance(cols, int) else cols
        tall = [1] * rows if isinstance(rows, int) else rows
        free = (size[0] - stile * (len(wide) + 1), size[1] - stile * (len(tall) + 1))
        a = 0.0
        for i, part in enumerate([*wide, 0]):
            self.block(o + u * a, (u, v, w), (stile, size[1], thick), name, r, ('2-',), 1)
            if i == len(wide):
                break
            across = free[0] * part / sum(wide)
            b = 0.0
            for j, piece in enumerate([*tall, 0]):
                self.block(o + u * (a + stile - 0.001) + v * b, (u, v, w), (across + 0.002, stile, thick - 0.0004), name, r, ('2-', '0-', '0+'), 0)
                if j == len(tall):
                    break
                up = free[1] * piece / sum(tall)
                e = min(0.02, across * 0.2, up * 0.2)
                q = o + u * (a + stile) + v * (b + stile)
                low = w * (thick - sunk - 0.006)
                # the panel's own edge slopes down into the frame
                self.block(q, (u, v, w), (across, up, thick - sunk), panel or name, e, ('2-', '0-', '0+', '1-', '1+'), 1)
                ring = [q + low, q + u * across + low, q + u * across + v * up + low, q + v * up + low]
                top = [q + u * e + v * e, q + u * (across - e) + v * e, q + u * (across - e) + v * (up - e), q + u * e + v * (up - e)]
                top = [t + w * (thick - sunk) for t in top]
                for k in range(4):
                    m = (k + 1) % 4
                    self.quad(ring[k], ring[m], top[m], top[k], panel or name, w)
                b += stile + up
            a += stile + across

    # ---------------------------------------------------------------- things drawn along a line or turned

    def sweep(self, path, profile, name, closed=False, up=UP, caps=True, sizes=None, smooth=SMOOTH, twist=0.0):
        """Carries a closed outline (to the right, up) along a line."""
        line = [vec(p) for p in path]
        n, m = len(line), len(profile)
        up = vec(up)
        sizes = sizes or [1.0] * n
        points, ways, spots, faces = [], [], [], []
        # the outline, with corners doubled where it turns sharply
        edges = [Vector((profile[(k + 1) % m][0] - profile[k][0], profile[(k + 1) % m][1] - profile[k][1])) for k in range(m)]
        turn = sum(profile[k][0] * profile[(k + 1) % m][1] - profile[k][1] * profile[(k + 1) % m][0] for k in range(m))
        flat = [(Vector((e.y, -e.x)) if turn > 0 else Vector((-e.y, e.x))).normalized() if e.length > 1e-9 else Vector((0, 0)) for e in edges]
        ring, run = [], 0.0
        for k in range(m):
            before, after = flat[k - 1], flat[k]
            if before.dot(after) > smooth:
                w = (before + after).normalized()
                pair = (w, w)
            else:
                pair = (before, after)
            ring.append((k, pair, run))
            run += edges[k].length
        shift = (chance.uniform(0, 2), chance.uniform(0, 2))
        far, last = 0.0, None
        frames = []
        for i, p in enumerate(line):
            a = line[i - 1] if closed or i else line[0]
            b = line[(i + 1) % n] if closed or i < n - 1 else line[-1]
            one, two = (p - a), (b - p)
            one = one.normalized() if one.length > 1e-9 else two.normalized()
            two = two.normalized() if two.length > 1e-9 else one
            way = (one + two).normalized()
            stretch = 1 / max(0.5, way.dot(one))
            ref = up
            if last is not None and abs(way.dot(up)) > 0.97:
                ref = last
            side = way.cross(ref)
            if side.length < 0.2:
                side = way.cross(X if abs(way.x) < 0.8 else AHEAD)
            side.normalize()
            above = side.cross(way).normalized()
            last = above
            bend = two - one
            frames.append((side, above, way, stretch if abs(bend.dot(side)) >= abs(bend.dot(above)) else 1.0, stretch if abs(bend.dot(above)) > abs(bend.dot(side)) else 1.0))
        for i in range(n + (1 if closed else 0)):
            p = line[i % n]
            side, above, way, sx, sy = frames[i % n]
            if i:
                far += (p - line[i - 1]).length
            c, s = math.cos(twist * far), math.sin(twist * far)
            for k in range(m + 1):
                j, pair, run_ = ring[k % m]
                if k == m:
                    run_ = run
                a, b = profile[j][0] * sizes[i % n], profile[j][1] * sizes[i % n]
                a, b = a * c - b * s, a * s + b * c
                q = p + side * (a * sx) + above * (b * sy)
                for w in pair:
                    x, y = w.x * c - w.y * s, w.x * s + w.y * c
                    points.append(q)
                    ways.append(side * x + above * y)
                    spots.append((shift[0] + run_, shift[1] + far))
        if smooth == -1 and max(sizes) * max(abs(c) for q in profile for c in q) >= 0.02 or closed and up is not UP and m > 12:
            first = len(self.points)
            self.wrapped.update({first + i: (u * max(sizes), v) for i, (u, v) in enumerate(spots)})
        row = 2 * (m + 1)
        for i in range(n if closed else n - 1):
            for k in range(m):
                a, b = i * row + 2 * k + 1, i * row + 2 * k + 2
                faces.append((a, b, b + row, a + row))
        self.add(points, ways, spots, faces, name)
        if caps and not closed:
            for i, sign in ((0, -1), (n - 1, 1)):
                side, above, way, *_ = frames[i]
                c, s = math.cos(twist * (far if i else 0)), math.sin(twist * (far if i else 0))
                place = [((a * c - b * s) * sizes[i], (a * s + b * c) * sizes[i]) for a, b in profile]
                cap = [line[i] + side * a + above * b for a, b in place]
                self.fan(cap, way * sign, name)

    def fan(self, ring, way, name):
        """A flat face with many sides, cut into triangles from its middle."""
        mid = sum(ring, Vector()) / len(ring)
        side = way.cross(UP if abs(way.dot(UP)) < 0.9 else X).normalized()
        up = side.cross(way)
        points = [mid, *ring]
        n = len(ring)
        self.add(points, [way] * (n + 1), [(p.dot(side), p.dot(up)) for p in points], [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)], name)

    def tube(self, points, radius, name, sides=10, closed=False, caps=True):
        sizes = list(radius) if isinstance(radius, (list, tuple)) else [radius] * len(points)
        first = len(self.points)
        self.sweep(points, circle(1.0, sides), name, closed, UP, caps, sizes, smooth=-1)
        if max(sizes) < 0.02:
            self.thin.update(dict.fromkeys(range(first, len(self.points)), max(sizes)))

    def lathe(self, base, axis, outline, name, sides=16):
        """Turned on a lathe: `outline` is a list of radius and height along the axis, from the bottom up."""
        o, axis = vec(base), vec(axis).normalized()
        one = axis.cross(UP if abs(axis.dot(UP)) < 0.9 else X).normalized()
        two = axis.cross(one)
        points, ways, spots, faces = [], [], [], []
        way = [Vector((h1 - h0, r0 - r1)).normalized() if abs(h1 - h0) + abs(r1 - r0) > 1e-9 else Vector((0, 0)) for (r0, h0), (r1, h1) in zip(outline, outline[1:])]
        run = 0.0
        shift = chance.uniform(0, 2)
        widest = max(r for r, _ in outline)
        start = len(self.points)
        for i in range(len(outline) - 1):
            (r0, h0), (r1, h1) = outline[i], outline[i + 1]
            w0 = (way[i] + way[i - 1]).normalized() if i and way[i].dot(way[i - 1]) > SMOOTH else way[i]
            w1 = (way[i] + way[i + 1]).normalized() if i + 1 < len(way) and way[i].dot(way[i + 1]) > SMOOTH else way[i]
            long = math.hypot(r1 - r0, h1 - h0)
            first = len(points)
            for k in range(sides + 1):
                a = 2 * math.pi * k / sides
                out = one * math.cos(a) + two * math.sin(a)
                for r, h, w, v in ((r0, h0, w0, run), (r1, h1, w1, run + long)):
                    points.append(o + out * r + axis * h)
                    ways.append(out * w.x + axis * w.y)
                    spots.append((shift + a * max(r0, r1), shift + v))
                    if widest >= 0.025:
                        self.wrapped[start + len(points) - 1] = (a * widest, v)
            faces += [(first + 2 * k, first + 2 * k + 2, first + 2 * k + 3, first + 2 * k + 1) for k in range(sides)]
            run += long
        self.add(points, ways, spots, faces, name)

    def disc(self, base, axis, radius, thick, name, sides=20, r=0.002):
        """A flat round thing with its edges eased."""
        r = min(r, thick * 0.45, radius * 0.45)
        self.lathe(base, axis, [(0, 0), (radius - r, 0), (radius, r), (radius, thick - r), (radius - r, thick), (0, thick)], name, sides)

    def ball(self, middle, radius, name, sides=12, rows=8, axis=UP, low=-1.0, high=1.0):
        a0, a1 = math.asin(low), math.asin(high)
        steps = [a0 + (a1 - a0) * i / rows for i in range(rows + 1)]
        self.lathe(middle, axis, [(max(0.0, radius * math.cos(a)), radius * math.sin(a)) for a in steps], name, sides)

    def ring(self, middle, axis, radius, thick, name, count=28, sides=8, section=None):
        axis = vec(axis).normalized()
        one = axis.cross(UP if abs(axis.dot(UP)) < 0.9 else X).normalized()
        two = axis.cross(one)
        m = vec(middle)
        path = [m + (one * math.cos(a) + two * math.sin(a)) * radius for a in (2 * math.pi * i / count for i in range(count))]
        self.sweep(path, section or circle(thick, sides), name, True, axis, smooth=SMOOTH if section else -1)

    # ---------------------------------------------------------------- soft things

    def sheet(self, place, across, along, name, both=False, out=None, scale=(1, 1)):
        """A curved surface: place(u, v) for u and v from 0 to 1."""
        points, spots, faces = [], [], []
        for j in range(along + 1):
            for i in range(across + 1):
                points.append(vec(place(i / across, j / along)))
                spots.append((i / across * scale[0], j / along * scale[1]))
        for j in range(along):
            for i in range(across):
                a = j * (across + 1) + i
                faces.append((a, a + 1, a + across + 2, a + across + 1))
        self.soft(points, spots, faces, name, out)
        if both:
            # the other side, a hair away so that the two do not fight
            first = len(self.points) - len(points)
            ways = [-w for w in self.ways[first:]]
            self.add([p + w * 0.002 for p, w in zip(points, ways)], ways, spots, faces, name)

    def cushion(self, corner, axes, size, name, r=0.03, puff=0.012, cells=(6, 6), dents=(), seam=None):
        """
        Stuffed cloth: round edges, a face that swells, and buttons that pull it in (`dents`: u, v from 0 to 1).
        The third axis is the way it faces.
        """
        o = vec(corner)
        axes = [vec(a).normalized() for a in axes]
        r = min(r, min(size) * 0.49)

        def ticks(length, count):
            inner = [r + (length - 2 * r) * i / count for i in range(count + 1)]
            return [0, r * 0.25, *inner, length - r * 0.25, length]

        grid = [ticks(size[0], cells[0]), ticks(size[1], cells[1]), ticks(size[2], 1)]

        def shaped(k):
            q = Vector(k)
            core = Vector([min(max(q[i], r), size[i] - r) for i in range(3)])
            off = q - core
            if off.length > 1e-9:
                # onto the round edge
                most = max(abs(c) for c in off)
                core += off.normalized() * min(r, most)
            u, v = q[0] / size[0], q[1] / size[1]
            swell = puff * (1 - (2 * u - 1) ** 4) * (1 - (2 * v - 1) ** 4)
            for du, dv, wide, deep in dents:
                near = math.hypot((u - du) * size[0], (v - dv) * size[1]) / wide
                swell -= deep * math.exp(-near * near) + deep * 0.35 * math.exp(-near * 0.8)
            if q[2] > size[2] / 2:
                core[2] += swell
            else:
                core[2] -= swell * 0.3 if not dents else 0
            return o + axes[0] * core[0] + axes[1] * core[1] + axes[2] * core[2]

        points, spots, faces = [], [], []
        off = (chance.uniform(0, 1), chance.uniform(0, 1))
        for a in range(3):
            b, c = [i for i in range(3) if i != a]
            for s in (0, size[a]):
                if a == 2 and s == 0:
                    continue
                first = len(points)
                for q in grid[c]:
                    for w in grid[b]:
                        k = [0.0] * 3
                        k[a], k[b], k[c] = s, w, q
                        points.append(shaped(k))
                        spots.append((off[0] + w, off[1] + q))
                wide = len(grid[b])
                turned = axes[b].cross(axes[c]).dot(axes[a]) * (1 if s else -1) < 0
                for j in range(len(grid[c]) - 1):
                    for i in range(wide - 1):
                        n = first + j * wide + i
                        ring = (n, n + 1, n + wide + 1, n + wide)
                        faces.append(tuple(reversed(ring)) if turned else ring)
        self.soft(points, spots, faces, name)
        if seam:
            edge = [shaped((x, y, size[2] - r * 0.3)) for x, y in rounded(size[0], size[1], r * 1.2, 4, (size[0] / 2, size[1] / 2))]
            self.sweep(edge, circle(0.004, 6), seam, True, axes[2], smooth=-1)

    def oriented(self, points, spots, faces, name, middle):
        """Like soft(), for a closed body: every face looks away from its middle."""
        turned = []
        for face in faces:
            a, b, c = points[face[0]], points[face[1]], points[face[2]]
            n = (b - a).cross(c - a) + (c - a).cross(points[face[3]] - a)
            mid = (a + b + c + points[face[3]]) / 4
            turned.append(face if n.dot(mid - middle) >= 0 else tuple(reversed(face)))
        self.soft(points, spots, turned, name)

    def pillow(self, middle, u, v, wide, tall, thick, name, where=None, cells=10):
        """A scatter cushion with thin corners. `where` is its part of the sheet of pictures."""
        m, u, v = vec(middle), vec(u).normalized(), vec(v).normalized()
        w = u.cross(v)
        for sign in (1, -1):
            points, spots, faces = [], [], []
            for j in range(cells + 1):
                for i in range(cells + 1):
                    a, b = 2 * i / cells - 1, 2 * j / cells - 1
                    # sides draw in between the corners
                    x = a * (1 - 0.09 * (1 - b * b)) * wide / 2
                    y = b * (1 - 0.09 * (1 - a * a)) * tall / 2
                    h = thick / 2 * (max(0.0, 1 - a ** 4) * max(0.0, 1 - b ** 4)) ** 0.55
                    wave = 0.006 * math.sin(5 * a + 3 * b) * (1 - a * a) * (1 - b * b)
                    points.append(m + u * x + v * y + w * sign * (h + wave))
                    s, t = (a + 1) / 2, (b + 1) / 2
                    spots.append((where[0] + s * (where[2] - where[0]), where[1] + t * (where[3] - where[1])) if where else (x, y))
            for j in range(cells):
                for i in range(cells):
                    n = j * (cells + 1) + i
                    faces.append((n, n + 1, n + cells + 2, n + cells + 1))
            self.soft(points, spots, faces, name, w * sign)

    def loft(self, sections, name, caps=True, steps=None):
        """Joins outlines with the same number of corners into one smooth body."""
        s = [[vec(p) for p in ring] for ring in sections]
        m = len(s[0])
        points, spots, faces = [], [], []
        far = 0.0
        for i, ring in enumerate(s):
            if i:
                far += (sum(ring, Vector()) / m - sum(s[i - 1], Vector()) / m).length
            run = 0.0
            for k in range(m + 1):
                if k:
                    run += (ring[k % m] - ring[k - 1]).length
                points.append(ring[k % m])
                spots.append((run, far))
        for i in range(len(s) - 1):
            for k in range(m):
                a = i * (m + 1) + k
                faces.append((a, a + 1, a + m + 2, a + m + 1))
        middle = sum((p for ring in s for p in ring), Vector()) / (m * len(s))
        self.oriented(points, spots, faces, name, middle)
        if caps:
            for ring, other in ((s[0], s[1]), (s[-1], s[-2])):
                way = (sum(ring, Vector()) - sum(other, Vector())).normalized()
                self.fan(ring, way, name)

