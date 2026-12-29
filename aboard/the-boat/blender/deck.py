# Decks, rails, the roof of the aft cabin and what stands on them. Run by boat.py.

HOUSE = (-1.6, 2.4, 1.1)    # wheelhouse: aft, forward, half width outside
TRUNK = (-5.4, -1.6, 0.95)  # raised roof of the aft cabin
HATCH = (4.02, 4.68, 0.335)  # its edges lie inside the frame around it
cuts = [HOUSE, TRUNK, HATCH]
stops = sorted({-7.0, 7.0, *(c for cut in cuts for c in cut[:2])})
upper, under = ([], [], []), ([], [], [])


def strip(kind, name, x_of, f0, f1, out, lift, steps=4):
    """A piece of deck between two lines, following its crown."""
    points, spots = [], []
    for f in (f0, f1):
        a, b = x_of(f)
        for i in range(steps + 1):
            x = a + (b - a) * i / steps
            points.append(V(x, deck_y(x, f) + lift, f))
            spots.append((x, f))
    ways = []
    for p in points:
        slope = 2 * CROWN * p.x / max(0.2, deck_half(at(p.y))) ** 2
        rise = (deck_y(p.x, min(6.99, p.y + 0.02)) - deck_y(p.x, max(-7, p.y - 0.02))) / 0.04
        ways.append(V(slope, 1, -rise) * out)
    boat.add(points, ways, spots, [(i, i + 1, i + steps + 2, i + steps + 1) for i in range(steps)], name)


for a, b in zip(stops, stops[1:]):
    pieces = max(1, math.ceil((b - a) / 0.35))
    for i in range(pieces):
        f0, f1 = a + (b - a) * i / pieces, a + (b - a) * (i + 1) / pieces
        w0, w1, y0, y1 = deck_half(at(f0)), deck_half(at(f1)), deck(at(f0)), deck(at(f1))
        cut = next((c[2] for c in cuts if c[0] <= f0 and f1 <= c[1] + 1e-6), 0)
        for side in (-1, 1):
            strip('top', 'teak', lambda f: (side * cut, side * deck_half(at(f))), f0, f1, 1, 0.0)
            if f0 > -5.5 and f1 < 6.1:
                strip('below', 'boards', lambda f: (side * cut, side * (deck_half(at(f)) - 0.05)), f0, f1, -1, -0.045, 3)
        low = min(w0, w1)
        middle = (y0 + y1) / 2
        if cut and cut != HATCH[2]:
            solid(-w0, -cut, middle - 0.1, middle, f0, f1)
            solid(cut, w0, middle - 0.1, middle, f0, f1)
        else:
            # the opening below the hatch
            spans = [(f0, f1, 0)] if f1 <= 4.02 or f0 >= 4.68 else [(f0, 4.02, 0), (max(f0, 4.02), min(f1, 4.68), 0.33), (4.68, f1, 0)]
            for g0, g1, gap in spans:
                if g1 - g0 > 0.01 and gap:
                    solid(-low, -gap, middle - 0.1, middle, g0, g1)
                    solid(gap, low, middle - 0.1, middle, g0, g1)
                elif g1 - g0 > 0.01:
                    solid(-low, low, middle - 0.1, middle, g0, g1)

edge = lambda f, out=0.0, up=0.0: (deck_half(at(f)) + out, deck(at(f)) + up, f)  # noqa: E731
mirror = lambda p, side: (side * p[0], p[1], p[2])  # noqa: E731
run = [-7 + 14 * i / 60 for i in range(61)]
few = [f for i, f in enumerate(run) if i % 2 == 0 or f > 4]


def base(x, y, f, name='chrome', r=0.032):
    boat.lathe((x, y - 0.004, f), UP, [(r, 0), (r, 0.006), (r * 0.8, 0.012), (r * 0.62, 0.03), (0, 0.03)], name, 14)


SCUPPERS = (-5.4, -3.6, -1.7, 0.3, 2.3, 4.0, 5.3)
for side in (-1, 1):
    # the varnished rail along the deck's edge: a low wall with a wide cap on it
    cap = [f for f in few if f < 6.93]
    boat.sweep([mirror(edge(f, -0.045, 0.004), side) for f in cap], rounded(0.032, 0.07, 0.006, 2), 'gold')
    boat.sweep([mirror(edge(f, -0.038, 0.05), side) for f in cap], rounded(0.098, 0.03, 0.013, 3), 'gold')
    # slots under it, where water runs off the deck; the same places are in weather-on-board/shared/shipped.ts
    for f in SCUPPERS:
        a, b = V(*mirror(edge(f - 0.13, -0.045), side)), V(*mirror(edge(f + 0.13, -0.045), side))
        boat.sweep([a + UP * 0.014, b + UP * 0.014], rounded(0.0345, 0.024, 0.008, 2), 'black', up=UP)
    # handrail wrapped in canvas, its posts and the wires below it
    top = [f for f in few if f <= 5.3]
    rail = [mirror(edge(f, -0.05, 0.78), side) for f in top]
    boat.sweep(rail, [(1.0 * a, 1.0 * b) for a, b in rounded(0.056, 0.05, 0.024, 3)], 'canvas')
    boat.sweep([mirror(edge(f, -0.05, 0.7535), side) for f in top], circle(0.0028, 5), 'linen', smooth=-1)
    for up in (0.27, 0.52):
        boat.tube([mirror(edge(f, -0.05, up), side) for f in top], 0.0032, 'steel', 5)
    f = -6.9
    while f < 5.3:
        x, y, _ = edge(f, -0.05)
        boat.tube([(side * x, y + 0.055, f), (side * x, y + 0.765, f)], 0.0145, 'white', 12)
        base(side * x, y + 0.066, f, 'white')
        for up in (0.27, 0.52):
            boat.ball((side * x, y + up, f), 0.019, 'chrome', 8, 4)
        f += 1.11
    for f0, f1 in zip(run[::1], run[1:]):
        a, b = edge(f0, -0.05), edge(f1, -0.05)
        turn = math.atan2(-(side * b[0] - side * a[0]), f1 - f0)
        long = math.hypot(b[0] - a[0], f1 - f0) / 2 + 0.02
        x, y = side * (a[0] + b[0]) / 2, min(a[1], b[1])
        if f1 < 6.95:
            solid(x - 0.03, x + 0.03, y - 0.05, y + 1.3, (f0 + f1) / 2 - long, (f0 + f1) / 2 + long, turn=turn, rail=1)

# the pulpit: one white tube around the bow
bend = [mirror(edge(5.36, -0.05, 0.06), -1), mirror(edge(5.36, -0.05, 0.72), -1), mirror(edge(5.5, -0.055, 0.86), -1), mirror(edge(6.1, -0.07, 0.93), -1), (-0.24, deck(0.96) + 0.96, 6.72)]
bend += [(0, deck(0.97) + 0.97, 6.84)] + [(-x, y, f) for x, y, f in reversed(bend)]
boat.tube(curve(bend, 6), 0.0165, 'white', 12)
for side in (-1, 1):
    for f in (5.36, 6.15):
        x, y, _ = edge(f, -0.05)
        base(side * x, y + 0.066, f, 'white')
    x, y, _ = edge(6.15, -0.055)
    boat.tube([(side * x, y + 0.06, 6.15), (side * (x - 0.012), y + 0.89, 6.15)], 0.0145, 'white', 12)
    x, y, _ = edge(5.3, -0.05)
    boat.lathe((side * x, y + 0.78, 5.27), AHEAD, [(0, 0), (0.028, 0.0), (0.03, 0.01), (0.03, 0.04), (0.022, 0.05), (0, 0.05)], 'chrome', 14)
solid(-0.5, 0.5, 1.4, 2.7, 6.5, 6.6, rail=1)

# the stern rail, with a gap for the ladder
yd = deck(-1)
boat.box(-1.42, 1.42, yd - 0.03, yd + 0.04, -6.985, -6.95, 'gold', 0.006)
boat.box(-1.44, 1.44, yd + 0.036, yd + 0.066, -7.01, -6.91, 'gold', 0.012)
for x0, x1 in ((-1.38, 0.2), (0.8, 1.38)):
    boat.sweep([(x0 - (0.02 if x0 < 0 else 0), yd + 0.78, -6.93), (x1, yd + 0.78, -6.93)], rounded(0.056, 0.05, 0.024, 3), 'canvas')
    for up in (0.27, 0.52):
        boat.tube([(x0, yd + up, -6.93), (x1, yd + up, -6.93)], 0.0032, 'steel', 6)
    for x in (x0 + 0.02, x1 - 0.02):
        boat.tube([(x, yd + 0.06, -6.93), (x, yd + 0.77, -6.93)], 0.0145, 'white', 12)
        base(x, yd + 0.07, -6.93, 'white')
solid(-1.45, 1.45, yd, yd + 1.3, -6.98, -6.92, rail=1)
boat.lathe((-1.2, yd + 0.06, -6.95), V(0, 1.5, -0.2), [(0, 0), (0.024, 0), (0.024, 0.12), (0.019, 0.14), (0.013, 1.42), (0.02, 1.44), (0.024, 1.47), (0.015, 1.5), (0, 1.505)], 'gold', 12)
boat.lathe((-1.2, yd + 0.055, -6.95), V(0, 1.5, -0.2), [(0.04, 0), (0.036, 0.02), (0.029, 0.03), (0.029, 0.09), (0.025, 0.095)], 'brass', 14)

# the platform at the water: slats on two bearers, held by struts
for i in range(9):
    f = -7.79 + i * 0.0885
    boat.box(-1.1, 1.1, 0.305, 0.34, f, f + 0.076, 'slats', 0.006)
for x in (-0.95, 0.0, 0.95):
    boat.box(x - 0.03, x + 0.03, 0.26, 0.306, -7.77, -7.0, 'gold', 0.005)
for x in (-0.8, 0.8):
    boat.tube([(x, 0.27, -7.6), (x, -0.05, -7.0)], 0.016, 'chrome', 10)
    boat.disc((x, -0.05, -7.0), (0, 0, -1), 0.04, 0.008, 'chrome', 14)
ladder = part('part-ladder', (0.5, 0.35, -7.05))
for x in (0.28, 0.72):
    ladder.tube(curve([(x, 0.345, -7.09), (x, 0.8, -7.075), (x, yd + 0.62, -7.055), (x, yd + 0.8, -7.0), (x, yd + 0.72, -6.95), (x, yd + 0.2, -6.93)], 4), 0.0145, 'chrome', 12)
for i in range(4):
    ladder.box(0.285, 0.715, 0.53 + i * 0.21, 0.555 + i * 0.21, -7.12, -7.045, 'slats', 0.005)
solid(-1.1, 1.1, 0.2, 0.34, -7.8, -7.0)
for b in ((-1.1, 1.1, 0.34, 1.6, -7.82, -7.78), (-1.12, -1.08, 0.34, 1.6, -7.8, -7.0), (1.08, 1.12, 0.34, 1.6, -7.8, -7.0), (-1.1, 1.1, 0.34, yd, -7.0, -6.96)):
    solid(*b, rail=1)
spot('ladder-top', 0.5, yd, -6.68, 180)
spot('ladder-foot', 0.5, 0.34, -7.45, 180)

# ---------------------------------------------------------------- the roof of the aft cabin

TOP = 1.8
arch = lambda x: TOP - 0.045 * (x / 0.95) ** 2  # noqa: E731
OVER = 0.99
boat.sheet(lambda u, v: (OVER * (2 * u - 1), arch(OVER * (2 * u - 1)), -5.44 + 3.84 * v), 10, 1, 'teak', out=UP)
boat.sheet(lambda u, v: (0.9 * (2 * u - 1), arch(0.9 * (2 * u - 1)) - 0.055, -5.4 + 3.8 * v), 10, 1, 'boards', out=-UP)
# the teak lies in metres from the middle, as on the decks
n = 11 * 2
for i in range(len(boat.points) - 2 * n, len(boat.points) - n):
    boat.spots[i] = (boat.points[i].x, boat.points[i].y)
for i in range(len(boat.points) - n, len(boat.points)):
    boat.spots[i] = (boat.points[i].x + 0.1, boat.points[i].y)
solid(-TRUNK[2], TRUNK[2], TOP - 0.07, TOP, TRUNK[0], TRUNK[1])
nose = rounded(0.05, 0.05, 0.02, 3)
for side in (-1, 1):
    boat.sweep([(side * OVER, arch(OVER) - 0.012, -5.46), (side * OVER, arch(OVER) - 0.012, -1.6)], nose, 'gold')
boat.sweep([(OVER * k / 8, arch(OVER * k / 8) - 0.012, -5.45) for k in range(-8, 9)], nose, 'gold')
for side in (-1, 1):
    x = 0.90 if side > 0 else -TRUNK[2]
    holes = [(0.9, 1.35, 0.28, 0.5), (2.2, 2.65, 0.28, 0.5)]
    boat.slab((x, 1.1, TRUNK[0]), (0, 0, 1), (0, 1, 0), (3.8, arch(0.95) - 0.04 - 1.1), 0.05, *(('gold', holes, 'mahogany') if side > 0 else ('mahogany', holes, 'gold')), 0)
    boat.sweep([(side * 0.956, deck_y(0.95, f) + 0.012, f) for f in (-5.4, -4, -3, -1.6)], rounded(0.02, 0.03, 0.009, 3), 'gold')
    for a, b, c, d in holes:
        f0, f1, y0, y1 = TRUNK[0] + a, TRUNK[0] + b, 1.1 + c, 1.1 + d
        mid = (side * 0.952, (y0 + y1) / 2, (f0 + f1) / 2)
        path = [V(mid[0], mid[1] + q, mid[2] + p) for p, q in rounded(f1 - f0 - 0.012, y1 - y0 - 0.012, 0.045, 4)]
        boat.sweep(path, rounded(0.03, 0.012, 0.004, 2), 'chrome', True, V(side, 0, 0))
        path = [V(side * 0.898, mid[1] + q, mid[2] + p) for p, q in rounded(f1 - f0, y1 - y0, 0.045, 4)]
        boat.sweep(path, rounded(0.034, 0.014, 0.005, 2), 'mahogany', True, V(side, 0, 0))
        glass.quad((side * 0.925, y0, f0), (side * 0.925, y0, f1), (side * 0.925, y1, f1), (side * 0.925, y1, f0), 'glass', (side, 0, 0))
    x0, x1 = sorted((side * 0.9, side * 0.95))
    solid(x0, x1, 1.08, TOP, *TRUNK[:2])
    # grab rails: a bar on feet, cut from one piece of wood
    for f0 in (-5.15, -3.65):
        y = arch(0.8)
        for k in range(4):
            f = f0 + 0.06 + k * 0.42
            boat.sweep([(side * 0.8, y - 0.004, f), (side * 0.8, y + 0.018, f), (side * 0.8, y + 0.034, f)], rounded(0.024, 0.11, 0.01, 2), 'gold', up=AHEAD, sizes=[1, 0.72, 0.9])
        boat.sweep([(side * 0.8, y + 0.042, f0), (side * 0.8, y + 0.046, f0 + 0.03), (side * 0.8, y + 0.046, f0 + 1.35), (side * 0.8, y + 0.042, f0 + 1.38)], rounded(0.026, 0.026, 0.011, 3), 'gold', sizes=[0.6, 1, 1, 0.6])
boat.slab((-0.95, 1.1, TRUNK[0]), (1, 0, 0), (0, 1, 0), (1.9, arch(0.95) - 0.03 - 1.1), -0.05, 'mahogany', back='gold', along=0)
solid(-0.95, 0.95, 1.08, TOP, TRUNK[0], TRUNK[0] + 0.05)
for x0, x1, f0, f1, y in ((-0.35, 0.35, -5.68, -5.42, 1.49), (-1.23, -0.97, -2.25, -1.8, 1.46), (0.97, 1.23, -2.25, -1.8, 1.46)):  # steps up to it
    yb = deck_y((x0 + x1) / 2, f0) - 0.005
    boat.box(x0 + 0.01, x1 - 0.01, yb, y - 0.03, f0 + 0.01, f1 - 0.01, 'gold', 0.006, 'b')
    wide = (x1 - x0) if x1 - x0 > 0.5 else (f1 - f0)
    for k in range(4):  # slatted treads
        a = k / 4
        if x1 - x0 > 0.5:
            boat.box(x0, x1, y - 0.03, y, f0 + a * (f1 - f0), f0 + (a + 0.21) * (f1 - f0), 'slats', 0.004)
        else:
            boat.box(x0 + a * (x1 - x0), x0 + (a + 0.21) * (x1 - x0), y - 0.03, y, f0, f1, 'slats', 0.004)
    solid(x0, x1, 1.0, y, f0, f1)

# two mushroom vents, and a coil of rope
for x in (-0.36, 0.36):
    boat.lathe((x, arch(x) - 0.004, -2.95), UP, [(0.075, 0), (0.075, 0.008), (0.045, 0.014), (0.04, 0.045), (0.07, 0.048), (0.078, 0.056), (0.066, 0.076), (0.035, 0.09), (0, 0.093)], 'chrome', 24)


def coil(middle, radius, turns, r, name, flat=False):
    """A rope laid down in rings, a little untidy."""
    x, y, f = middle
    path = []
    for i in range(turns * 18 + 1):
        t = i / 18
        a = 2 * math.pi * t
        ring = radius * (0.35 + 0.65 * (t % 5) / 5) if flat else radius * (1 + 0.10 * math.sin(2.3 * t) + 0.03 * math.sin(3 * a))
        up = r + (r * 1.7 * (t // 5) if flat else r * 1.55 * min(t, turns) * 0.55 + r * 0.5 * math.sin(1.7 * a + t))
        path.append(V(x + ring * math.cos(a), y + max(r, up), f + ring * math.sin(a) * 0.93))
    boat.tube(path, r, name, 8)


coil((0.62, arch(0.62), -2.35), 0.13, 7, 0.0085, 'rope')

# the mast in its white foot
mast = -2.15
boat.box(-0.17, 0.17, TOP - 0.02, TOP + 0.012, mast - 0.17, mast + 0.17, 'gold', 0.008, 'b')
for side in (-1, 1):
    boat.box(*sorted((side * 0.078, side * 0.1)), TOP + 0.01, TOP + 0.75, mast - 0.1, mast + 0.1, 'white', 0.006, 'b')
    for y in (TOP + 0.14, TOP + 0.62):
        boat.disc((side * 0.1, y, mast), (side, 0, 0), 0.02, 0.012, 'chrome', 6)
boat.box(-0.079, 0.079, TOP + 0.01, TOP + 0.75, mast - 0.1, mast - 0.078, 'white', 0.004, 'b')
boat.lathe((0, TOP + 0.03, mast), UP, [(0.074, 0), (0.076, 0.9), (0.07, 2.6), (0.058, 4.4), (0.045, 5.5), (0.05, 5.52), (0.05, 5.56), (0.0, 5.57)], 'gold', 20)
for y in (2.68, 5.56):
    boat.lathe((0, y, mast), UP, [(0.0, 0), (0.079 - (y - 2.6) * 0.005, 0), (0.079 - (y - 2.6) * 0.005, 0.04), (0, 0.04)], 'chrome', 20)
boat.sweep([(-0.72, 5.58, mast), (-0.4, 5.6, mast), (0, 5.61, mast), (0.4, 5.6, mast), (0.72, 5.58, mast)], rounded(0.05, 0.026, 0.011, 3), 'gold', sizes=[0.6, 0.9, 1.1, 0.9, 0.6])
boat.lathe((0, 7.36, mast), UP, [(0.036, 0), (0.036, 0.012), (0.03, 0.014), (0.03, 0.018)], 'black', 14)
boat.lathe((0, 7.376, mast), UP, [(0.03, 0), (0.032, 0.02), (0.032, 0.05), (0.028, 0.066)], 'lamp-white', 14)
boat.lathe((0, 7.44, mast), UP, [(0.034, 0), (0.034, 0.012), (0.0, 0.022)], 'black', 14)


def stay(low, high):
    """A wire with a bottle screw at its foot."""
    a, b = V(*low), V(*high)
    way = (b - a).normalized()
    boat.tube([a + way * 0.26, b], 0.003, 'steel', 6)
    boat.lathe(a, way, [(0.004, 0), (0.0045, 0.05), (0.008, 0.055), (0.0095, 0.08), (0.0095, 0.17), (0.008, 0.195), (0.0045, 0.2), (0.0045, 0.25), (0.0075, 0.255), (0.0075, 0.31), (0.004, 0.32)], 'chrome', 10)
    boat.box(low[0] - 0.012, low[0] + 0.012, low[1] - 0.05, low[1] + 0.012, low[2] - 0.03, low[2] + 0.03, 'chrome', 0.003)


for x in (-0.95, 0.95):
    stay((x * 1.02, deck_y(x, mast - 0.4) + 0.03, mast - 0.4), (x * 0.035, 5.58, mast))
stay((0, deck(0.95) + 0.05, 6.55), (0, 7.2, mast + 0.05))
stay((0.18, yd + 0.05, -6.8), (0, 7.2, mast - 0.05))
# thin lines for flags, made fast on the mast
for x, y in ((-0.62, 5.57), (0.62, 5.57)):
    boat.tube([(x, y, mast), (x * 0.14, 2.35, mast + 0.09)], 0.0025, 'linen', 5)
boat.tube([(-0.035, 2.24, mast + 0.115), (0, 2.245, mast + 0.105), (0.035, 2.24, mast + 0.115)], [0.006, 0.009, 0.006], 'chrome', 8)
boat.tube([(0, 2.24, mast + 0.07), (0, 2.24, mast + 0.105)], 0.007, 'chrome', 8)
hang = []
for i in range(5 * 14 + 1):
    a = 2 * math.pi * i / 14
    hang.append(V(0.035 * math.sin(a) + 0.004 * math.sin(i), 2.13 + 0.115 * math.cos(a), mast + 0.092 + 0.0035 * (i / 14)))
boat.tube(hang, 0.004, 'linen', 6)
solid(-0.1, 0.1, TOP, 6, mast - 0.1, mast + 0.1)
spot('helm-out', -0.6, TOP, -2.12, 0)

# the telescope on its stand
SCOPE = (0.3, -4.0)
foot = arch(SCOPE[0])
hub = V(SCOPE[0], TOP + 1.08, SCOPE[1])
for i in range(3):
    a = 2 * math.pi * i / 3 + 0.3
    out = V(math.cos(a), 0, math.sin(a))
    side = out.cross(UP)
    toe = V(SCOPE[0], foot, SCOPE[1]) + out * 0.33
    for k in (-1, 1):
        boat.sweep([toe + UP * 0.45 + side * 0.011 * k - out * 0.13, hub + out * 0.035 + side * 0.022 * k], rounded(0.012, 0.022, 0.004, 2), 'gold', up=out)
    boat.sweep([toe + UP * 0.03, toe + UP * 0.6 - out * 0.17], rounded(0.014, 0.022, 0.004, 2), 'gold', up=out)
    boat.lathe(toe, UP - out * 0.3, [(0, 0), (0.005, 0.004), (0.013, 0.04), (0.016, 0.06), (0.016, 0.085)], 'brass', 10)
    mid = toe + UP * 0.5 - out * 0.15
    boat.disc(mid - side * 0.02, side, 0.013, 0.04, 'brass', 12)
boat.lathe(hub - UP * 0.03, UP, [(0, 0), (0.05, 0), (0.052, 0.01), (0.052, 0.03), (0.03, 0.04), (0.018, 0.05), (0.018, 0.09)], 'brass', 20)
scope = part('part-telescope', (SCOPE[0], TOP + 1.2, SCOPE[1]))
x, y, f = SCOPE[0], TOP + 1.2, SCOPE[1]
scope.lathe((x, y, f - 0.52), AHEAD, [(0, 0.01), (0.012, 0.008), (0.02, 0.0), (0.021, 0.012), (0.017, 0.03), (0.017, 0.05)], 'black', 20)
scope.lathe((x, y, f - 0.47), AHEAD, [(0.0165, 0), (0.0165, 0.1), (0.022, 0.102), (0.022, 0.118), (0.0195, 0.12), (0.0195, 0.2), (0.026, 0.202), (0.026, 0.22), (0.0235, 0.222), (0.0235, 0.3), (0.031, 0.302), (0.031, 0.322), (0.0285, 0.326)], 'brass', 24)
scope.lathe((x, y, f - 0.145), AHEAD, [(0.0285, 0), (0.0305, 0.004), (0.0365, 0.55), (0.0365, 0.556)], 'mahogany', 24)
scope.lathe((x, y, f + 0.41), AHEAD, [(0.0375, 0), (0.0385, 0.004), (0.0385, 0.022), (0.036, 0.026), (0.036, 0.05), (0.043, 0.056), (0.043, 0.105), (0.041, 0.11), (0.038, 0.108), (0.036, 0.07)], 'brass', 24)
scope.disc((x, y, f + 0.47), AHEAD, 0.036, 0.004, 'cobalt', 20)
scope.lathe((x, y - 0.075, f), UP, [(0.016, 0), (0.016, 0.03), (0.03, 0.036), (0.03, 0.046)], 'brass', 16)
scope.ring((x, y, f), AHEAD, 0.036, 0.0, 'brass', 24, section=rounded(0.012, 0.03, 0.004, 2))
scope.lathe((x + 0.034, y, f), X, [(0.006, 0), (0.006, 0.015), (0.013, 0.017), (0.013, 0.03), (0, 0.032)], 'brass', 12)
solid(SCOPE[0] - 0.14, SCOPE[0] + 0.14, TOP, TOP + 1.2, SCOPE[1] - 0.14, SCOPE[1] + 0.14)
spot('telescope', SCOPE[0], TOP, SCOPE[1] - 0.62, 0)

# ---------------------------------------------------------------- foredeck: hatch, seat, windlass and anchor

yh = deck(at(4.35))
for x0, x1, f0, f1 in ((-0.36, -0.315, 3.99, 4.71), (0.315, 0.36, 3.99, 4.71), (-0.316, 0.316, 3.99, 4.035), (-0.316, 0.316, 4.665, 4.71)):
    boat.box(x0, x1, yh - 0.12, yh + 0.112, f0, f1, 'gold', 0.004)
hatch = part('part-hatch', (0, yh + 0.11, 4.7))
for x0, x1, f0, f1 in ((-0.37, -0.29, 3.98, 4.72), (0.29, 0.37, 3.98, 4.72), (-0.291, 0.291, 3.98, 4.06), (-0.291, 0.291, 4.64, 4.72)):
    hatch.box(x0, x1, yh + 0.114, yh + 0.152, f0, f1, 'gold', 0.009)
for x in (-0.1, 0.1):
    hatch.tube([(x, yh + 0.158, 4.08), (x, yh + 0.158, 4.62)], 0.006, 'brass', 8)
hatch.tube(curve([(-0.06, yh + 0.1, 4.03), (-0.055, yh + 0.08, 4.03), (0.055, yh + 0.08, 4.03), (0.06, yh + 0.1, 4.03)], 4), 0.005, 'brass', 8)
hatch_glass = part('part-glass-hatch', (0, yh + 0.11, 4.7))
hatch_glass.quad((-0.3, yh + 0.135, 4.05), (0.3, yh + 0.135, 4.05), (0.3, yh + 0.135, 4.65), (-0.3, yh + 0.135, 4.65), 'glass', (0, 1, 0))
for x in (-0.24, 0.24):
    boat.box(x - 0.03, x + 0.03, yh + 0.09, yh + 0.12, 4.705, 4.735, 'brass', 0.004)
solid(-0.36, 0.36, yh, yh + 0.45, 3.99, 4.71, name='hatch')

yb = deck(at(5.5))
for i in range(4):  # the slats show at its ends and its front, under the cushion
    boat.box(-0.62, 0.62, yb + 0.385, yb + 0.415, 5.345 + i * 0.098, 5.345 + i * 0.098 + 0.086, 'gold', 0.007)
for x in (-0.5, 0.5):
    boat.box(x - 0.022, x + 0.022, yb - 0.02, yb + 0.385, 5.40, 5.46, 'gold', 0.008, 'b')
    boat.box(x - 0.022, x + 0.022, yb - 0.02, yb + 0.385, 5.61, 5.67, 'gold', 0.008, 'b')
    boat.box(x - 0.018, x + 0.018, yb + 0.33, yb + 0.384, 5.36, 5.71, 'gold', 0.006)
boat.box(-0.5, 0.5, yb + 0.1, yb + 0.145, 5.525, 5.547, 'gold', 0.006)
for x0, x1 in ((-0.6, -0.005), (0.005, 0.6)):
    boat.cushion((x0, yb + 0.416, 5.72), (X, (0, 0, -1), UP), (x1 - x0, 0.37, 0.058), 'navy', 0.024, 0.008, (6, 4), seam='linen')
solid(-0.62, 0.62, yb - 0.1, yb + 0.47, 5.35, 5.72)
use('bow-seat', -0.62, 0.62, yb + 0.1, yb + 0.5, 5.34, 5.73)
spot('bow-seat', 0, yb + 0.47, 5.56, 0)
spot('bow-seat-stand', 0, deck(at(5.0)), 5.05, 0)

yw = deck(at(6.3))
boat.box(-0.13, 0.13, yw - 0.04, yw + 0.045, 5.92, 6.98, 'gold', 0.012, 'b')  # the plank everything stands on
m = V(0.0, yw + 0.045, 6.16)
boat.block(m + V(-0.075, 0, -0.12), (X, UP, AHEAD), (0.15, 0.035, 0.27), 'chrome', 0.012, ('1-',))
boat.lathe(m + V(0, 0.115, -0.13), AHEAD, [(0, 0), (0.05, 0.004), (0.062, 0.03), (0.062, 0.12), (0.07, 0.125), (0.07, 0.15), (0.05, 0.19), (0, 0.2)], 'steel', 20)
boat.lathe(m + V(-0.16, 0.115, 0.03), X, [(0, 0), (0.05, 0), (0.054, 0.006), (0.036, 0.03), (0.033, 0.05), (0.05, 0.075), (0.052, 0.08), (0.03, 0.085), (0.03, 0.2), (0.058, 0.205), (0.062, 0.215), (0.044, 0.235), (0.062, 0.255), (0.058, 0.265), (0.02, 0.27), (0.02, 0.29), (0.032, 0.295), (0.03, 0.315), (0, 0.32)], 'chrome', 22)
for x in (-0.06, 0.06):
    for f in (-0.09, 0.12):
        boat.disc(m + V(x, 0.034, f), UP, 0.009, 0.008, 'chrome', 6)
chain = part('part-chain', (0.05, yw + 0.12, 6.45))
for i in range(17):  # the chain, up from the windlass to the anchor; it moves two links at a time while it runs
    t = i / 16
    c = V(0.075 - 0.045 * t, yw + 0.09 + 0.075 * (1 - t) ** 2 + 0.028 * t, 6.2 + 0.036 * i)
    chain.ring(c, (1, 0.15, 0) if i % 2 else (0.15, 1, 0.1), 0.0165, 0.0048, 'steel', 12, 6)
for x in (-0.05, 0.05):  # the roller at the stem, and the anchor in it
    boat.box(x - 0.006, x + 0.006, yw + 0.02, yw + 0.125, 6.78, 7.12, 'chrome', 0.004)
boat.lathe((-0.045, yw + 0.075, 7.07), X, [(0.034, 0), (0.024, 0.045), (0.034, 0.09)], 'black', 16)
anchor = part('part-anchor', (0.0, yw + 0.12, 6.9))
anchor.sweep([(0.0, yw + 0.12, 6.72), (0.0, yw + 0.125, 7.0), (0.0, yw + 0.1, 7.14), (0.0, yw - 0.02, 7.2)], rounded(0.018, 0.045, 0.006, 2), 'steel')
for side in (-1, 1):
    anchor.add([V(0, yw - 0.02, 7.215), V(0, yw - 0.2, 7.16), V(side * 0.13, yw - 0.1, 7.10), V(side * 0.10, yw + 0.03, 7.13)], [V(side * 0.3, -0.4, 1)] * 4, [(0, 0), (0, 0.2), (0.15, 0.1), (0.1, 0)], [(0, 1, 2, 3)], 'steel')
    anchor.add([V(0, yw - 0.02, 7.205), V(0, yw - 0.2, 7.15), V(side * 0.13, yw - 0.1, 7.09), V(side * 0.10, yw + 0.03, 7.12)], [V(-side * 0.3, 0.4, -1)] * 4, [(0, 0), (0, 0.2), (0.15, 0.1), (0.1, 0)], [(0, 1, 2, 3)], 'steel')
solid(-0.2, 0.2, yw, yw + 0.4, 6.0, 6.42)

# ---------------------------------------------------------------- cleats, fairleads, coils


def cleat(x, y, f, turn, wood=True):
    way = V(-math.sin(turn), 0, math.cos(turn))
    side = way.cross(UP)
    c = V(x, y, f)
    if wood:
        boat.block(c - way * 0.12 - side * 0.045 - UP * 0.01, (side, UP, way), (0.09, 0.034, 0.24), 'gold', 0.008, ('1-',))
        c = c + UP * 0.024
    boat.block(c - way * 0.07 - side * 0.03, (side, UP, way), (0.06, 0.01, 0.14), 'chrome', 0.004, ('1-',))
    for k in (-1, 1):
        boat.lathe(c + way * 0.032 * k + UP * 0.008, UP, [(0.018, 0), (0.012, 0.012), (0.011, 0.04)], 'chrome', 12)
    boat.tube([c - way * 0.115 + UP * 0.062, c - way * 0.08 + UP * 0.055, c - way * 0.03 + UP * 0.05, c + way * 0.03 + UP * 0.05, c + way * 0.08 + UP * 0.055, c + way * 0.115 + UP * 0.062], [0.006, 0.0115, 0.0145, 0.0145, 0.0115, 0.006], 'chrome', 12)
    return c


for side in (-1, 1):
    for f in (5.95, 1.6, -5.9):
        x = side * (deck_half(at(f)) - 0.17)
        turn = math.atan2(-side * (deck_half(at(f + 0.2)) - deck_half(at(f - 0.2))), 0.4)
        cleat(x, deck_y(x, f), f, turn)
    for f in (6.3, -6.75):
        x, y, _ = edge(f, -0.038, 0.066)
        for k in (-1, 1):
            boat.sweep([(side * x, y, f + 0.07 * k), (side * x, y + 0.012, f + 0.045 * k), (side * x, y + 0.034, f + 0.022 * k), (side * x, y + 0.04, f + 0.012 * k)], rounded(0.026, 0.012, 0.004, 2), 'chrome', sizes=[1, 1, 0.9, 0.6])
coil((0.62, deck_y(0.62, 5.0), 5.02), 0.15, 8, 0.0095, 'rope')
coil((-1.02, deck_y(1.02, -6.0), -5.72), 0.14, 7, 0.0095, 'rope-navy')

# a bench at the stern
for i in range(5):
    boat.box(-1.2, 0.0, yd + 0.40, yd + 0.43, -6.82 + i * 0.081, -6.82 + i * 0.081 + 0.07, 'gold', 0.007)
for x in (-1.1, -0.1):
    for f in (-6.78, -6.51):
        boat.box(x - 0.022, x + 0.022, yd - 0.02, yd + 0.40, f - 0.025, f + 0.025, 'gold', 0.008, 'b')
    boat.box(x - 0.016, x + 0.016, yd + 0.345, yd + 0.399, -6.8, -6.45, 'gold', 0.006)
boat.box(-1.1, -0.1, yd + 0.13, yd + 0.17, -6.655, -6.633, 'gold', 0.006)
solid(-1.2, 0.0, yd, yd + 0.43, -6.82, -6.42)
use('stern-bench', -1.2, 0.0, yd + 0.1, yd + 0.46, -6.84, -6.4)
spot('stern-bench', -0.6, yd + 0.43, -6.6, 180)
spot('stern-bench-stand', -0.6, yd, -6.1, 180)

# two lifebuoys on the rail, with their grab lines
for side in (-1, 1):
    x, y, _ = edge(-4.4, -0.05)
    c = V(side * (x - 0.06), y + 0.45, -4.4)
    boat.ring(c, X, 0.235, 0.0, 'white', 36, section=[(a * 1.0, b) for a, b in rounded(0.105, 0.085, 0.036, 4)])
    for k in range(4):
        a = math.pi / 4 + math.pi / 2 * k
        band = [c + (UP * math.cos(b) + AHEAD * math.sin(b)) * 0.235 for b in (a - 0.17, a - 0.08, a, a + 0.08, a + 0.17)]
        boat.sweep(band, rounded(0.111, 0.091, 0.038, 4), 'signal-cloth', up=X, caps=False)
        points = []
        for j in range(9):
            b = a + math.pi / 2 * j / 8
            points.append(c + (UP * math.cos(b) + AHEAD * math.sin(b)) * (0.294 + 0.05 * math.sin(math.pi * j / 8)) - X * side * 0.01)
        boat.tube(points, 0.005, 'rope', 6)
# fenders, tied to the rail
for side, f in ((-1, -3.0), (1, -3.0), (1, 2.0)):
    x, y, _ = edge(f, -0.05)
    x -= 0.13
    boat.lathe((side * x, deck_y(x, f) + 0.03, f), UP, [(0, 0), (0.03, 0.004), (0.05, 0.03), (0.075, 0.07), (0.085, 0.12), (0.085, 0.42), (0.075, 0.47), (0.05, 0.51), (0.03, 0.53), (0.026, 0.56), (0, 0.565)], 'white', 20)
    boat.lathe((side * x, deck_y(x, f) + 0.03, f), UP, [(0.0, -0.001), (0.031, 0.003), (0.051, 0.029), (0.0765, 0.069), (0.08, 0.09)], 'cobalt', 20)
    boat.tube(curve([(side * x, y + 0.56, f), (side * (x + 0.05), y + 0.68, f), (side * (x + 0.1), y + 0.8, f), (side * (x + 0.165), y + 0.79, f), (side * (x + 0.15), y + 0.6, f + 0.01), (side * (x + 0.15), y + 0.42, f + 0.02)], 4), 0.0055, 'rope', 6)

spot('start', -0.72, TOP, -4.7, -12)
