# The hull, its portholes and everything fixed to its outside. Run by boat.py.

PORTS = [3.05, 3.95, 4.8, -2.5, -3.5, -4.5]  # middles, along the boat
PORT = (0.62, 0.90)                         # lowest and highest
WIDE = (PORT[1] - PORT[0]) / 2
lines = sorted({round(-7 + 14 * i / 56, 4) for i in range(57)} | {round(p + d * WIDE, 4) for p in PORTS for d in (-1, 1)} | {-5.45, 6.05})
lines = [f for i, f in enumerate(lines) if i == 0 or f - lines[i - 1] > 0.05 or f in (-5.45, 6.05) or any(abs(abs(f - p) - WIDE) < 1e-3 for p in PORTS)]
lines = [f for f in lines if not any(abs(f - p) < WIDE - 1e-3 for p in PORTS)]  # none across a window, whose corners would not meet it
in_port = lambda f0, f1: any(p - WIDE - 0.01 <= f0 and f1 <= p + WIDE + 0.01 for p in PORTS)  # noqa: E731


def rows(s):
    k = keel(s)
    return [k, 0.94 * k, 0.86 * k, 0.75 * k, 0.6 * k, 0.45 * k, 0.3 * k, 0.12 * k, 0.05, 0.22, 0.36, 0.5, PORT[0], PORT[1], deck(s) - CROWN]


ROWS = ['red'] * 8 + ['blue'] + ['cream'] * 5
HOLE = 12  # the row with the portholes


def skin_at(side, f, y, inn=0.0):
    return V(side * max(0.0, half_at(at(f), y) - inn), y, f)


def skin_way(side, f, y):
    """Straight out of the hull at a place on it."""
    e = 0.02
    f0, f1 = max(-7, f - e), min(6.98, f + e)
    a = skin_at(side, f1, y) - skin_at(side, f0, y)
    b = skin_at(side, f, min(deck(at(f)), y + e)) - skin_at(side, f, max(keel(at(f)) + 0.001, y - e))
    n = a.cross(b)
    n = n if n.x * side > 0 else -n
    return n.normalized() if n.length > 1e-9 else V(side, 0, 0)


MIDDLE = sum(PORT) / 2


def port_way(side, p):
    """The middle of a porthole on the hull, the way it looks, and two ways across it: along the boat and up."""
    way = skin_way(side, p, MIDDLE)
    along = way.cross(UP).normalized()
    along = along if along.y > 0 else -along
    high = along.cross(way)
    return skin_at(side, p, MIDDLE), way, along, high if high.z > 0 else -high


def around_port(side, p, corners):
    """The hull around a round hole. Its outer edge has only the corners of the faces beside it, so no cracks show."""
    middle, _, along, high = port_way(side, p)
    N = 32
    points = [skin_at(side, f, y) for f, y in corners]
    for i in range(N):
        t = 2 * math.pi * (i / N + 1 / 8)
        q = middle + (along * math.cos(t) + high * math.sin(t)) * 0.126
        points.append(skin_at(side, q.y, q.z))
    faces = []
    for k in range(4):  # a fan at each corner, and one face along each side
        ends = [4 + (k * N // 4 + i - N // 8) % N for i in range(N // 4 + 1)]
        faces += [(k, a, b) for a, b in zip(ends, ends[1:])]
        faces.append((k, ends[-1], (k + 1) % 4))
    return points, faces


def skin(inside):
    """One shell of the hull; the inner one is the lining of the cabins."""
    step = 0.06 if inside else 0.0
    use_lines = [f for f in lines if not inside or -5.45 <= f <= 6.05]
    for side in (-1, 1):
        points, ways, spots = [], [], []
        n = len(rows(0))
        for f in use_lines:
            run, last = 0.0, None
            for y in rows(at(f)):
                p = skin_at(side, f, y, step)
                if y < 0 and inside:
                    p += UP * step
                run += (p - last).length if last else 0
                last = p
                points.append(p)
                w = skin_way(side, f, max(y, keel(at(f)) + 0.03))
                ways.append(-w if inside else w)
                spots.append((run, f))
        names = {}
        for i in range(len(use_lines) - 1):
            for j in range(n - 1):
                if j == HOLE and in_port(use_lines[i], use_lines[i + 1]):
                    continue
                a = i * n + j
                names.setdefault('boards' if inside else ROWS[j], []).append((a, a + n, a + n + 1, a + 1))
        if not inside:  # in one piece with the hull around it, so that light and paint run on
            for p in PORTS:
                f0, f1 = p - WIDE, p + WIDE
                more, faces = around_port(side, p, [(f1, PORT[1]), (f0, PORT[1]), (f0, PORT[0]), (f1, PORT[0])])
                first = len(points)
                run = {}
                for i in (0, 1):
                    line = min(range(len(use_lines)), key=lambda k: abs(use_lines[k] - (f0, f1)[i]))
                    run[i] = [spots[line * n + HOLE + k][0] for k in (0, 1)]
                for q in more:
                    a, b = (q.y - f0) / (f1 - f0), (q.z - PORT[0]) / (PORT[1] - PORT[0])
                    low, high = (run[0][k] * (1 - a) + run[1][k] * a for k in (0, 1))
                    points.append(q)
                    ways.append(skin_way(side, q.y, q.z))
                    spots.append((low * (1 - b) + high * b, q.y))
                names['cream'] += [tuple(first + i for i in face) for face in faces]
        for name, faces in names.items():
            boat.add(points, ways, spots, faces, name)


skin(False)
skin(True)
for p in PORTS:
    for side in (-1, 1):
        N = 32
        wall = lambda u, v, inn: skin_at(side, p + u, MIDDLE + v, inn)  # noqa: E731
        square = lambda t: (math.cos(t) * WIDE / max(abs(math.cos(t)), abs(math.sin(t))), math.sin(t) * WIDE / max(abs(math.cos(t)), abs(math.sin(t))))  # noqa: E731
        angles = [2 * math.pi * i / N for i in range(N + 1)]
        ring = lambda fns, name, out: boat.add(  # noqa: E731
            points := [fn(t) for t in angles for fn in fns], [out(q) if callable(out) else out for q in points], [(q.z, q.y) for q in points],
            [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(N)], name)
        facing = lambda q: skin_way(side, q.y, q.z)  # noqa: E731
        near = lambda fn, k, inn: lambda t: wall(*(c * k for c in fn(t)), inn)  # noqa: E731
        # The window stands square to the hull, which slants. So its holes are round in its own plane, and what it is
        # screwed to is flat there; cut straight across the boat, they would leave a gap beside it near the bow.
        middle, way, side_way, high = port_way(side, p)

        def flat(q, inn):
            """The place in the window's plane, this far inboard, that has the same height and distance along the boat."""
            o = middle - way * inn
            return Vector((o.x - (way.y * (q.y - o.y) + way.z * (q.z - o.z)) / way.x, q.y, q.z))

        hole = lambda t, r, inn: middle - way * inn + (side_way * math.cos(t) + high * math.sin(t)) * r  # noqa: E731
        # inside, a painted block that the window is screwed to
        ring((lambda t: flat(near(square, 1.1, 0)(t), 0.076), lambda t: hole(t, 0.105, 0.076)), 'white', -way)
        for k in range(4):
            t0, t1 = math.pi * (0.5 * k - 0.25), math.pi * (0.5 * k + 0.25)
            edge = [flat(near(square, 1.1, 0)(t), 0.076) for t in (t0, t1)] + [near(square, 1.1, 0.045)(t) for t in (t0, t1)]
            boat.quad(edge[0], edge[1], edge[3], edge[2], 'white', (edge[0] + edge[1]) / 2 - flat(middle, 0.076))
        # a turned frame outside, a hinged one with its screws inside
        boat.lathe(middle - way * 0.07, way, [(0.098, 0), (0.098, 0.078), (0.104, 0.084), (0.124, 0.082), (0.13, 0.076), (0.13, 0.066)], 'chrome', 26)
        boat.lathe(middle - way * 0.078, way, [(0.097, 0.09), (0.097, 0)], 'chrome', 26)  # what one sees looking through it
        boat.lathe(middle - way * 0.075, -way, [(0.135, 0), (0.135, 0.008), (0.128, 0.014), (0.112, 0.015), (0.106, 0.026), (0.092, 0.026), (0.088, 0.018), (0.088, 0.0), (0.135, 0.0)], 'chrome', 26)
        for k in range(8):
            a = math.pi * k / 4 + math.pi / 8
            boat.lathe(middle + (side_way * math.cos(a) + high * math.sin(a)) * 0.117 + way * 0.012, way, [(0.0045, 0), (0.0035, 0.003), (0, 0.003)], 'chrome', 6)
        for a in (0.7, math.pi - 0.7):  # butterfly nuts that hold it shut
            c = middle - way * 0.092 - (side_way * math.cos(a) * 0.12 + high * math.sin(a) * 0.12)
            boat.tube([c + way * 0.02, c - way * 0.02], 0.006, 'brass', 8)
            boat.tube([c - way * 0.018 - side_way * 0.016 - high * 0.006, c - way * 0.014, c - way * 0.018 + side_way * 0.016 - high * 0.006], [0.005, 0.0035, 0.005], 'brass', 6)
        boat.tube([middle - way * 0.092 + high * 0.128 - side_way * 0.03, middle - way * 0.092 + high * 0.128 + side_way * 0.03], 0.008, 'chrome', 8)
        c = middle - way * 0.035
        glass.quad(c - side_way * 0.1 - high * 0.1, c + side_way * 0.1 - high * 0.1, c + side_way * 0.1 + high * 0.1, c - side_way * 0.1 + high * 0.1, 'glass', way)

# the flat stern, the deep keel and the rudder
s = -1.0
levels = rows(s)
for j in range(len(levels) - 1):
    y0, y1 = levels[j], levels[j + 1]
    boat.quad((-half_at(s, y0), y0, -7), (half_at(s, y0), y0, -7), (half_at(s, y1), y1, -7), (-half_at(s, y1), y1, -7), ROWS[j], (0, 0, -1), X)
boat.box(-0.07, 0.07, -1.37, -0.74, -6.0, 3.6, 'red', 0.02)
boat.box(-0.03, 0.03, -1.3, -0.3, -6.85, -6.05, 'red', 0.01)

# strips along the hull: a moulded one low on the topsides, and the varnished one under the deck's edge
run = [-7 + 14 * i / 60 for i in range(61)]
few = [f for i, f in enumerate(run) if i % 2 == 0 or f > 4]
for side in (-1, 1):
    low = [f for f in run if -5.6 <= f <= 2.4]
    drop = lambda f: deck(at(f)) - 0.30  # noqa: E731
    bow_in = lambda f: min(1.0, (f + 5.6) / 0.1 + 0.25, (2.4 - f) / 0.1 + 0.25)  # noqa: E731
    boat.sweep([skin_at(side, f, drop(f)) for f in low], rounded(0.044, 0.05, 0.02, 3), 'cream', sizes=[bow_in(f) for f in low])
    boat.sweep([skin_at(side, f, drop(f)) + skin_way(side, f, drop(f)) * 0.021 * bow_in(f) for f in low], rounded(0.008, 0.018, 0.004, 2), 'brass', sizes=[bow_in(f) for f in low])
    boat.sweep([V(side * (deck_half(at(f)) + 0.004), deck(at(f)) - CROWN - 0.045, f) for f in few], rounded(0.05, 0.055, 0.02, 3), 'gold')
# a bronze band down the stem
boat.sweep([V(0, y, 7.0 + 0.004) for y in (-0.42, 0.0, 0.5, 1.0, 1.55)], rounded(0.05, 0.02, 0.009, 3), 'brass', up=X)
HULL_ENDS = len(boat.points)
