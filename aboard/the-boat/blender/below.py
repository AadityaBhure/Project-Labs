# The two cabins below: forward with galley, desk and sofas, aft with the bed. Run by boat.py.

wide = lambda f, y: half_at(at(f), y) - 0.06  # noqa: E731
clear = lambda f, gap=0.15: all(abs(f - p) > gap for p in PORTS)  # noqa: E731


def ribs(places, low, name='white'):
    """The frames of the hull, showing on the inside, painted over many times."""
    for f in places:
        for side in (-1, 1):
            top = deck(at(f)) - 0.09
            line = [V(side * (half_at(at(f), y) - 0.075), y, f) for y in (low + (top - low) * k / 9 for k in range(10))]
            boat.sweep(line, rounded(0.045, 0.036, 0.007, 1), name, up=AHEAD, caps=False)


def under_deck(places, x0=None):
    """Beams below the deck. With x0 they stop there, on both sides."""
    for f in places:
        w = deck_half(at(f)) - 0.06
        for a, b in ([(-w, w)] if x0 is None else [(-w, -x0), (x0, w)]):
            boat.sweep([(a + (b - a) * k / 10, deck_y(a + (b - a) * k / 10, f) - 0.075, f) for k in range(11)], rounded(0.05, 0.062, 0.009, 1), 'white', caps=x0 is not None)


def along_hull(y, f0, f1, inn, profile, name, n=14, side_only=None):
    for side in ((-1, 1) if side_only is None else (side_only,)):
        boat.sweep([V(side * (half_at(at(f), y) - inn), y, f) for f in (f0 + (f1 - f0) * k / n for k in range(n + 1))], profile, name)


def wings(f, way, low, name, inner=1.04):
    """The bulkhead beside the wheelhouse's own wall, out to the ship's side."""
    for side in (-1, 1):
        n = 10
        top = deck(at(f)) - 0.04
        points = []
        for k in range(n + 1):
            y = low + (top - low) * k / n
            points += [V(side * inner, y, f), V(side * (half_at(at(f), y) - 0.05), y, f)]
        boat.add(points, [V(0, 0, way)] * len(points), [(p.x, p.z) for p in points], [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(n)], name)


wings(2.45, 1, -0.75, 'boards')
# the ship's side cuts the lower corner of the doorway; a shaped piece fills it
inner = lambda y: min(1.0, half_at(at(2.46), y) - 0.10)  # noqa: E731
levels = [-0.65 + 0.09 * k for k in range(9)]
fill = [V(x, y, 2.456) for y in levels for x in (inner(y), 1.06)]
boat.add(fill, [AHEAD] * len(fill), [(p.x, p.z) for p in fill], [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(8)], 'boards')
wings(-1.605, -1, -0.45, 'mahogany')
wings(-5.43, 1, -0.4, 'mahogany')
wings(6.03, -1, -0.7, 'boards', 0.0)

# ---------------------------------------------------------------- forward cabin

LOW = -0.65
cells = [2.4 + 0.3 * i for i in range(13)]
for f0, f1 in zip(cells, cells[1:]):
    a, b = wide(f0, LOW), wide(f1, LOW)
    boat.quad((-a, LOW, f0), (a, LOW, f0), (b, LOW, f1), (-b, LOW, f1), 'sole', (0, 1, 0), AHEAD)
    solid(-1.6, 1.6, LOW - 0.1, LOW, f0, f1)
    for side in (-1, 1):  # the ship's side, at the height of a hip
        w = min(wide(f0, LOW + 0.35), wide(f1, LOW + 0.35))
        solid(*sorted((side * w, side * (w + 0.6))), LOW, 1.1, f0, f1)
    if f0 >= 4.1:
        for side in (-1, 1):
            y = LOW + 0.42
            o0, o1 = wide(f0, y), wide(f1, y)
            i0, i1 = max(0.0, o0 - 0.52), max(0.0, o1 - 0.52)
            solid(*sorted((side * min(i0, i1), side * o0)), LOW, y, f0, f1)
ribs([2.84, 3.26, 3.47, 3.68, 4.16, 4.37, 4.58, 5.02, 5.23, 5.44, 5.65, 5.86], LOW + 0.02)
under_deck([2.72, 3.12, 3.52, 3.92, 4.8, 5.2, 5.6])
for f in (4.35,):
    under_deck([f], 0.36)
for x in (-0.345, 0.345):  # round the hatch
    boat.box(x - 0.022, x + 0.022, deck(at(4.3)) - 0.13, deck(at(4.3)) - 0.04, 3.9, 4.82, 'white', 0.008)
along_hull(0.50, 2.46, 5.98, 0.105, rounded(0.03, 0.12, 0.008, 2), 'white')
along_hull(1.12, 2.46, 5.98, 0.10, rounded(0.05, 0.05, 0.01, 2), 'white')

# a sofa along both sides, meeting in the bow
SEAT = LOW + 0.42


def pad(outline, f0, f1, name, r=0.03):
    """A long cushion: an outline for each place along the boat, drawn in at the ends."""
    places = [(f0, 0.75), (f0 + r * 0.3, 0.93), (f0 + r, 1.0)]
    n = max(2, round((f1 - f0) / 0.12))
    places += [(f0 + r + (f1 - f0 - 2 * r) * k / n, 1.0) for k in range(1, n)]
    places += [(f1 - r, 1.0), (f1 - r * 0.3, 0.93), (f1, 0.75)]
    rings = []
    for f, size in places:
        ring = [vec_(p) for p in outline(f)]
        mid = sum(ring, Vector()) / len(ring)
        rings.append([V(mid.x + (p.x - mid.x) * (1 - (1 - size) * 0.08 / max(0.08, abs(p.x - mid.x))) if abs(p.x - mid.x) > 1e-6 else mid.x, mid.z + (p.z - mid.z) * size, f) for p in ring])
    boat.loft(rings, name)


for side in (-1, 1):
    outer = lambda f, y: wide(f, y) - 0.045  # noqa: E731
    inner = lambda f: max(0.012, wide(f, SEAT) - 0.52)  # noqa: E731

    def seat(f, side=side):
        a, b = inner(f), outer(f, SEAT) - 0.04
        swell = 0.014 * math.sin(math.pi * min(1, max(0, (f - 4.1) / 1.8)))
        return [V(side * x, y + (swell if y > SEAT - 0.03 else 0), f) for x, y in rounded(b - a, 0.115, 0.034, 4, ((a + b) / 2, SEAT - 0.052))]

    def rest(f, side=side):
        out = []
        for d, y in rounded(0.1, 0.44, 0.036, 4, (0.055, SEAT + 0.25)):
            lean = outer(f, max(SEAT, min(0.95, y))) - 0.01 - 0.10 * (1 - (y - SEAT) / 0.5)
            out.append(V(side * max(0.004, lean - d), y, f))
        return out

    for f0, f1 in ((4.12, 5.0), (5.008, 5.9)):
        pad(seat, f0, f1, 'navy')
    for f0, f1 in ((4.12, 4.7), (4.706, 5.3), (5.306, 5.85)):
        pad(rest, f0, f1, 'navy')
    front = [4.1, 4.4, 4.7, 5.0, 5.3, 5.6, 5.9]
    for f0, f1 in zip(front, front[1:]):  # the box below, with a varnished edge
        a, b = inner(f0) + 0.02, inner(f1) + 0.02
        boat.quad((side * a, LOW, f0), (side * b, LOW, f1), (side * b, SEAT - 0.11, f1), (side * a, SEAT - 0.11, f0), 'boards', (-side, 0, -0.3), UP)
    boat.sweep([(side * (inner(f) + 0.012), SEAT - 0.122, f) for f in front], rounded(0.024, 0.036, 0.009, 3), 'mahogany')
    boat.sweep([(side * (inner(f) + 0.012), LOW + 0.03, f) for f in front], rounded(0.018, 0.06, 0.006, 2), 'mahogany')
    boat.quad((side * inner(4.1), LOW, 4.1), (side * outer(4.1, SEAT), LOW, 4.1), (side * outer(4.1, SEAT), SEAT - 0.05, 4.1), (side * inner(4.1), SEAT - 0.05, 4.1), 'boards', (0, 0, -1), UP)
    x0, x1 = sorted((side * inner(4.1), side * (outer(4.1, 0.2) + 0.01)))
    boat.box(x0, x1, LOW, SEAT + 0.02, 4.075, 4.1, 'mahogany', 0.008)
    # a shelf above with a low rail, for books
    f0, f1 = (4.2, 5.75)
    along_hull(0.585, f0, f1, 0.13, rounded(0.13, 0.016, 0.006, 2), 'mahogany', 12, side)
    along_hull(0.615, f0, f1, 0.195, rounded(0.012, 0.04, 0.005, 2), 'mahogany', 12, side)
bow = 6.0
boat.quad((-wide(bow, 0.5) - 0.1, LOW, bow), (wide(bow, 0.5) + 0.1, LOW, bow), (wide(bow, 1.3) + 0.1, deck(at(bow)), bow), (-wide(bow, 1.3) - 0.1, deck(at(bow)), bow), 'boards', (0, 0, -1), UP)
solid(-1, 1, LOW, 1.3, bow, bow + 0.1)
use('bow-sofa', -1.1, 1.1, LOW + 0.2, 0.25, 4.25, 5.9)
spot('bow-sofa', 0.62, LOW + 0.42, 4.75, 140)
spot('bow-sofa-stand', 0, LOW, 4.0, 0)
u, v = tilt(0.12)
cushion('cushion-4', (-0.2, 0.0, 5.66), -u, v - AHEAD * 0.3, 0.38, 0.36, 0.14, 'print', CURTAIN)
u, v = tilt(-0.2)
cushion('cushion-5', (0.12, -0.02, 5.56), -u, v - AHEAD * 0.36, 0.36, 0.34, 0.14, 'print', FLORAL)
wheel(None, 0, 0.72, 5.975, 0.105, 0.5)  # an old boat's wheel, hung up for show
start = V(-half_at(at(5.0), 0.62) + 0.104, 0.594, 5.0)
books('bow', start, V((half_at(at(5.0), 0.62) - half_at(at(5.25), 0.62)) / 0.25, 0, 1), X, [(0.17 + 0.02 * (i % 3), 0.022 + 0.005 * (i % 2), 0.084) for i in range(8)], 3)

# galley to port
GALLEY = (2.55, 4.0)
COUNTER = 0.25
G = -0.44  # its front
SINK = (-0.93, -0.57, 3.29, 3.63)
boat.slab((-1.52, COUNTER - 0.03, 4.0), (0, 0, -1), (1, 0, 0), (0.86, 1.1), 0.03, 'mahogany', [(4.0 - SINK[3], 4.0 - SINK[2], SINK[0] + 1.52, SINK[1] + 1.52)], None, 0)
boat.box(-1.52, -1.0, COUNTER - 0.03, COUNTER, 2.46, 3.142, 'mahogany', 0.006, 'l', grain=2)
boat.box(G, -0.41, COUNTER - 0.012, COUNTER + 0.022, 3.14, 4.012, 'mahogany', 0.009)  # a raised edge
boat.box(-0.95, -0.41, COUNTER - 0.012, COUNTER + 0.022, 3.985, 4.012, 'mahogany', 0.009)
BACK = rounded(0.018, 0.075, 0.006, 2)  # a low board along the back of a top, in front of the ribs
along_hull(COUNTER + 0.025, 2.47, 4.006, 0.108, BACK, 'mahogany', side_only=-1)
boat.box(-0.5, G - 0.006, LOW + 0.06, COUNTER - 0.03, 2.52, 4.0, 'dark', 0.002, 'l')
boat.box(-1.5, G - 0.01, LOW, LOW + 0.07, GALLEY[0], GALLEY[1] - 0.01, 'dark', 0.003, 'bl')
for f in (2.6, 3.28, 3.98):
    boat.box(-0.47, G, LOW + 0.03, COUNTER - 0.03, f - 0.03, f + 0.02, 'mahogany', 0.005, 'b')
for y in (LOW + 0.05, COUNTER - 0.07):
    boat.box(-0.47, G - 0.001, y - 0.02, y + 0.04, 2.6, 3.98, 'mahogany', 0.005, grain=2)
boat.box(-1.5, -0.44, LOW, COUNTER - 0.03, 3.975, 4.0, 'mahogany', 0.004, 'bl', grain=1)
boat.panelled((-0.44, LOW + 0.07, 4.0), -X, UP, (0.62, 0.80), 1, 1, 'mahogany', 'honey')
solid(-1.5, -0.42, LOW, COUNTER, *GALLEY)
use('counter', -1.3, -0.42, COUNTER - 0.05, COUNTER + 0.01, *GALLEY)
# the cooker: a steel box with a glass door, two burners and a rail to keep pots on it
boat.block((-0.98, COUNTER - 0.36, 2.60), (X, UP, AHEAD), (0.52, 0.375, 0.54), 'steel', 0.010, ('1-',))
boat.block((-0.462, COUNTER - 0.33, 2.64), (AHEAD, UP, X), (0.46, 0.24, 0.012), 'chrome', 0.005)
boat.block((-0.4498, COUNTER - 0.30, 2.68), (AHEAD, UP, X), (0.38, 0.17, 0.004), 'black', 0.002)
boat.tube([(-0.425, COUNTER - 0.105, 2.68), (-0.425, COUNTER - 0.105, 3.06)], 0.007, 'chrome', 10)
for f in (2.7, 3.04):
    boat.tube([(-0.455, COUNTER - 0.105, f), (-0.425, COUNTER - 0.105, f)], 0.005, 'chrome', 8)
for k in range(4):
    boat.lathe((-0.458, COUNTER - 0.045, 2.70 + 0.11 * k), X, [(0.016, 0), (0.016, 0.004), (0.013, 0.006), (0.012, 0.022), (0, 0.024)], 'black', 14)
for x in (-0.86, -0.62):
    for f in (2.75, 2.99):
        boat.lathe((x, COUNTER + 0.016, f), UP, [(0.042, 0), (0.042, 0.004), (0.026, 0.006), (0.026, 0.014), (0.024, 0.016), (0, 0.016)], 'black', 18)
        for k in range(4):
            a = math.pi / 4 + math.pi / 2 * k
            boat.tube([(x + 0.095 * math.cos(a), COUNTER + 0.032, f + 0.095 * math.sin(a)), (x + 0.02 * math.cos(a), COUNTER + 0.046, f + 0.02 * math.sin(a))], 0.0035, 'black', 6)
        boat.ring((x, COUNTER + 0.043, f), UP, 0.055, 0.0035, 'black', 20, 6)
r0, r1, f0, f1 = -0.975, -0.465, 2.605, 3.135
boat.tube([(r0, COUNTER + 0.075, f0), (r1, COUNTER + 0.075, f0), (r1, COUNTER + 0.075, f1), (r0, COUNTER + 0.075, f1)], 0.006, 'chrome', 8, True)
for x in (r0, r1):
    for f in (f0, f1, (f0 + f1) / 2):
        boat.tube([(x, COUNTER + 0.01, f), (x, COUNTER + 0.075, f)], 0.005, 'chrome', 8)
boat.quad((-1.45, COUNTER, 2.462), (-0.44, COUNTER, 2.462), (-0.44, 0.62, 2.462), (-1.45, 0.62, 2.462), 'steel', (0, 0, 1))  # a plate behind it
# sink: a steel bowl let into the wood, and a tall tap
x0, x1, f0, f1 = SINK
mid = ((x0 + x1) / 2, (f0 + f1) / 2)
rim = [V(mid[0] + p, COUNTER + 0.002, mid[1] + q) for p, q in rounded(x1 - x0 + 0.03, f1 - f0 + 0.03, 0.05, 5)]
boat.sweep(rim, rounded(0.028, 0.006, 0.0025, 2), 'chrome', True)
bowl = [[V(mid[0] + p, y, mid[1] + q) for p, q in rounded((x1 - x0) * k, (f1 - f0) * k, 0.05, 5)] for k, y in ((1.05, COUNTER + 0.004), (0.985, COUNTER + 0.003), (0.965, COUNTER - 0.006), (0.945, COUNTER - 0.06), (0.93, COUNTER - 0.125), (0.89, COUNTER - 0.146), (0.8, COUNTER - 0.154), (0.12, COUNTER - 0.158))]
n, first = len(bowl[0]), len(boat.points)
boat.soft([p for ring in bowl for p in ring], [(p.x, p.y) for ring in bowl for p in ring],
          [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(bowl) - 1) for k in range(n)], 'steel', UP)
boat.disc((mid[0], COUNTER - 0.1585, mid[1]), UP, 0.022, 0.002, 'black', 18)
boat.tube(curve([(-1.0, COUNTER, 3.46), (-1.0, COUNTER + 0.18, 3.46), (-0.985, COUNTER + 0.27, 3.46), (-0.92, COUNTER + 0.315, 3.46), (-0.85, COUNTER + 0.28, 3.46), (-0.835, COUNTER + 0.215, 3.46)], 5), 0.0105, 'chrome', 12)
boat.lathe((-1.0, COUNTER, 3.46), UP, [(0.026, 0), (0.026, 0.006), (0.016, 0.012), (0.014, 0.06), (0.012, 0.064)], 'chrome', 16)
for f in (3.37, 3.55):
    boat.lathe((-1.0, COUNTER, f), UP, [(0.022, 0), (0.022, 0.005), (0.012, 0.01), (0.011, 0.045), (0.017, 0.05), (0.017, 0.066), (0, 0.07)], 'chrome', 16)
    boat.tube([(-1.035, COUNTER + 0.06, f), (-0.965, COUNTER + 0.06, f)], 0.005, 'chrome', 8)
    boat.tube([(-1.0, COUNTER + 0.06, f - 0.035), (-1.0, COUNTER + 0.06, f + 0.035)], 0.005, 'chrome', 8)
kettle = part('part-kettle', (-0.62, COUNTER + 0.05, 2.99))
k = V(-0.62, COUNTER + 0.048, 2.99)
kettle.lathe(k, UP, [(0, 0), (0.084, 0.0), (0.09, 0.006), (0.093, 0.03), (0.09, 0.06), (0.078, 0.092), (0.058, 0.116), (0.05, 0.121), (0.049, 0.126), (0.03, 0.134), (0, 0.137)], 'chrome', 32)
kettle.lathe(k + UP * 0.136, UP, [(0.008, 0), (0.007, 0.008), (0.013, 0.014), (0.013, 0.022), (0, 0.027)], 'black', 14)
kettle.tube(curve([k + UP * 0.05 + AHEAD * 0.08, k + UP * 0.075 + AHEAD * 0.115, k + UP * 0.115 + AHEAD * 0.135, k + UP * 0.128 + AHEAD * 0.15], 4), [0.021 - 0.0085 * i / 12 for i in range(13)], 'chrome', 14)
kettle.tube(curve([k + UP * 0.1 + AHEAD * 0.068, k + UP * 0.17 + AHEAD * 0.082, k + UP * 0.222 + AHEAD * 0.05, k + UP * 0.232, k + UP * 0.222 - AHEAD * 0.05, k + UP * 0.17 - AHEAD * 0.082, k + UP * 0.1 - AHEAD * 0.068], 4), 0.005, 'chrome', 8)
kettle.tube([k + UP * 0.2295 + AHEAD * 0.04, k + UP * 0.234 + AHEAD * 0.02, k + UP * 0.2345, k + UP * 0.234 - AHEAD * 0.02, k + UP * 0.2295 - AHEAD * 0.04], [0.009, 0.0115, 0.012, 0.0115, 0.009], 'black', 12)
k = V(-0.62, COUNTER + 0.048, 2.99)
kettle.body = weighs(1300, 'metal', ('round', k + UP * 0.05, UP, 0.092, 0.05), ('round', k + UP * 0.118, UP, 0.052, 0.018), ('box', k + UP * 0.226, (0.012, 0.007, 0.05), (X, UP, AHEAD)))
# an iron frying pan on the burner nearest the wall, and a pot for coffee beside the cooker
PAN = V(-0.855, COUNTER + 0.0475, 2.738)
pan = loose('pan', PAN, 1450, 'metal', ('round', PAN + UP * 0.021, UP, 0.094, 0.0205), ('box', PAN + UP * 0.046 + X * 0.185, (0.09, 0.005, 0.011), (V(1, 0.14, 0).normalized(), V(-0.14, 1, 0).normalized(), AHEAD)))
pan.lathe(PAN, UP, [(0, 0), (0.076, 0.0), (0.081, 0.003), (0.097, 0.037), (0.0995, 0.0405), (0.0985, 0.042), (0.095, 0.0395), (0.0785, 0.0062), (0.075, 0.005), (0, 0.005)], 'black', 40)
pan.sweep([PAN + X * 0.094 + UP * 0.034, PAN + X * 0.125 + UP * 0.038, PAN + X * 0.19 + UP * 0.047, PAN + X * 0.262 + UP * 0.056, PAN + X * 0.272 + UP * 0.057], rounded(0.023, 0.008, 0.0035, 3), 'black', up=UP, sizes=[1.0, 0.72, 0.9, 1.08, 0.7])
POT = V(-0.5, COUNTER + 0.0005, 3.215)
pot = loose('moka', POT + UP * 0.06, 430, 'metal', ('round', POT + UP * 0.066, UP, 0.038, 0.066), ('box', POT + UP * 0.093 + AHEAD * 0.06, (0.006, 0.03, 0.012), (X, UP, AHEAD)))
pot.lathe(POT, UP, [(0, 0), (0.039, 0), (0.041, 0.003), (0.0335, 0.056), (0.036, 0.0565), (0.036, 0.0655), (0.0325, 0.066), (0.041, 0.13), (0.042, 0.131), (0.039, 0.134), (0.012, 0.146), (0, 0.147)], 'chrome', 8)
pot.lathe(POT + UP * 0.146, UP, [(0.005, 0), (0.0045, 0.004), (0.009, 0.009), (0.0085, 0.017), (0, 0.02)], 'black', 12)
pot.sweep(curve([POT + UP * 0.122 + AHEAD * 0.038, POT + UP * 0.128 + AHEAD * 0.058, POT + UP * 0.112 + AHEAD * 0.071, POT + UP * 0.078 + AHEAD * 0.068, POT + UP * 0.066 + AHEAD * 0.064], 4), rounded(0.012, 0.009, 0.0035, 3), 'black', up=X)
pot.add([POT + UP * 0.131 - AHEAD * 0.056, POT + UP * 0.108 - AHEAD * 0.0375, POT + UP * 0.131 - AHEAD * 0.037 + X * 0.014], [V(0.7, -0.3, -0.6)] * 3, [(0, 0), (0, 0.02), (0.02, 0)], [(0, 1, 2)], 'chrome')
pot.add([POT + UP * 0.131 - AHEAD * 0.056, POT + UP * 0.131 - AHEAD * 0.037 - X * 0.014, POT + UP * 0.108 - AHEAD * 0.0375], [V(-0.7, -0.3, -0.6)] * 3, [(0, 0), (0.02, 0), (0, 0.02)], [(0, 1, 2)], 'chrome')
mug = part('part-mug', (-0.56, COUNTER, 3.82))
m = V(-0.56, COUNTER, 3.82)
mug.body = weighs(340, 'china', ('round', m + UP * 0.0453, UP, 0.0405, 0.0453), ('box', m + UP * 0.048 + AHEAD * 0.055, (0.006, 0.026, 0.014), (X, UP, AHEAD)))
mug.lathe(m, UP, [(0, 0.002), (0.028, 0.002), (0.030, 0), (0.034, 0.004), (0.039, 0.02), (0.040, 0.05), (0.0405, 0.088), (0.0395, 0.0905), (0.0375, 0.089), (0.037, 0.05), (0.035, 0.02)], 'glazed', 32)
mug.lathe(m, UP, [(0.0408, 0.072), (0.0412, 0.073), (0.0412, 0.079), (0.0408, 0.08)], 'cobalt', 32)
mug.lathe(m, UP, [(0.0372, 0.074), (0.02, 0.0738), (0, 0.0738)], 'drink', 28)
mug.sweep(curve([m + UP * 0.074 + AHEAD * 0.038, m + UP * 0.078 + AHEAD * 0.056, m + UP * 0.066 + AHEAD * 0.069, m + UP * 0.044 + AHEAD * 0.068, m + UP * 0.026 + AHEAD * 0.055, m + UP * 0.02 + AHEAD * 0.036], 4), rounded(0.011, 0.007, 0.003, 3), 'glazed', up=X)
for i, f in enumerate((2.62, 3.32)):  # cupboard doors under the counter
    door = part(f'part-cupboard-{i + 1}', (-0.43, -0.2, f))
    low = LOW + 0.1
    high = COUNTER - 0.1 if i else COUNTER - 0.40
    door.panelled((-0.44, low, f), AHEAD, UP, (0.62, high - low), 1 if i == 0 else 2, 1, 'mahogany', 'honey', 0.055, 0.02)
    door.quad((-0.4401, low, f), (-0.4401, low, f + 0.62), (-0.4401, high, f + 0.62), (-0.4401, high, f), 'mahogany', (-1, 0, 0))
    door.lathe((-0.42, (low + high) / 2 + 0.06, f + 0.585), X, [(0.008, 0), (0.007, 0.012), (0.014, 0.018), (0.014, 0.026), (0, 0.03)], 'chrome', 14)
# a cupboard on the wall above, and shelves
boat.panelled((-0.72, 0.68, 2.72), -X, UP, (0.56, 0.42), 2, 1, 'mahogany', 'honey', 0.05, 0.02)
boat.box(-1.28, -0.72, 0.68, 1.10, 2.455, 2.72, 'mahogany', 0.012)
for x in (-0.96, -1.04):
    boat.lathe((x, 0.86, 2.74), AHEAD, [(0.007, 0), (0.006, 0.01), (0.012, 0.015), (0.012, 0.022), (0, 0.026)], 'chrome', 14)
boat.box(-0.69, -0.12, 0.80, 0.815, 2.455, 2.56, 'mahogany', 0.005)
boat.box(-0.69, -0.12, 0.815, 0.84, 2.548, 2.56, 'mahogany', 0.004)
for i, x in enumerate((-0.62, -0.53, -0.44)):  # jars
    jar = loose(f'jar-{i + 1}', (x, 0.863, 2.505), 380, 'china', ('round', (x, 0.8645, 2.505), UP, 0.0345, 0.0488))
    jar.lathe((x, 0.8155, 2.505), UP, [(0, 0), (0.032, 0.0), (0.034, 0.004), (0.034, 0.07), (0.028, 0.08)], ('glazed', 'cobalt', 'glazed')[i], 22)
    jar.lathe((x, 0.8955, 2.505), UP, [(0.031, 0), (0.031, 0.014), (0.028, 0.018), (0, 0.018)], 'honey', 20)
for x, f, name, tall in ((-1.055, 3.2, 'bottle', 0.27), (-1.06, 3.29, 'amber', 0.23)):
    bottle = loose(name, (x, COUNTER + tall * 0.4, f), 900 if name == 'bottle' else 650, 'glassy', ('round', (x, COUNTER + tall * 0.32, f), UP, 0.0362, tall * 0.32), ('round', (x, COUNTER + tall * 0.82, f), UP, 0.0155, tall * 0.18))
    bottle.lathe((x, COUNTER, f), UP, [(0, 0.001), (0.032, 0.0), (0.036, 0.005), (0.036, tall * 0.55), (0.033, tall * 0.64), (0.015, tall * 0.78), (0.0135, tall * 0.94), (0.0155, tall * 0.945), (0.0155, tall), (0, tall)], name, 24)
    face_band = [(0.0364, tall * 0.18), (0.0364, tall * 0.44)]
    bottle.lathe((x, COUNTER, f), UP, face_band, 'linen', 24)
# plates and bowls in an open rack behind the sink
RACK = 0.575  # on the beam that runs along the ribs, and bent like it
along_hull(RACK - 0.008, 3.2, 3.93, 0.1675, rounded(0.215, 0.016, 0.006, 2), 'mahogany', 8, -1)
along_hull(RACK + 0.01, 3.2, 3.93, 0.27, rounded(0.012, 0.04, 0.005, 2), 'mahogany', 8, -1)
DISHES = [(-half_at(at(f), RACK + 0.03) + 0.0975 + r, f) for f, r in ((3.38, 0.089), (3.6, 0.069))]
for i in range(6):
    boat.lathe((DISHES[0][0], RACK + 0.0005 + 0.009 * i, 3.38), UP, [(0.045, 0), (0.05, 0.003), (0.078, 0.007), (0.084, 0.013), (0.082, 0.0145), (0.055, 0.007), (0, 0.006)], 'glazed' if i % 2 else 'cobalt', 28)
for i in range(4):
    boat.lathe((DISHES[1][0], RACK + 0.0005 + 0.014 * i, 3.6), UP, [(0.028, 0), (0.03, 0.004), (0.052, 0.02), (0.064, 0.044), (0.0625, 0.045), (0.048, 0.022), (0, 0.008)], 'glazed', 28)
for i in range(3):
    x = -0.35 + 0.08 * i
    loose(f'cup-{i + 1}', (x, 0.843, 2.505), 190, 'china', ('round', (x, 0.8462, 2.505), UP, 0.0325, 0.0305)).lathe((x, 0.8155, 2.505), UP, [(0, 0.004), (0.025, 0.0), (0.03, 0.01), (0.033, 0.06), (0.0315, 0.061), (0.028, 0.02), (0, 0.012)], ('cobalt', 'glazed', 'cobalt')[i], 22)
# a tea towel over the cooker's rail
boat.sheet(lambda u, v: (-0.4175 + 0.004 * math.sin(9 * u) * v + (0.0 if v > 0.08 else -0.012 * (1 - v / 0.08)), COUNTER - 0.097 - 0.25 * v, 2.82 + 0.17 * u + 0.004 * math.sin(6 * v)), 10, 8, 'print', True, X, (1, 1))
n = 11 * 9
for i in range(len(boat.points) - 2 * n, len(boat.points)):
    u, v = boat.spots[i]
    boat.spots[i] = (BLANKET[0] + u * (BLANKET[2] - BLANKET[0]) * 0.8, BLANKET[1] + v * (BLANKET[3] - BLANKET[1]))

# chart desk to starboard
DESK = (3.2, 4.0)
boat.box(0.5, 1.45, 0.14, 0.17, *DESK, 'mahogany', 0.010, 'r', grain=2)
boat.box(0.488, 0.505, 0.15, 0.19, 3.3, 3.9, 'mahogany', 0.006)
for f, end in ((3.19, 1.125), (3.985, 0.945)):
    boat.box(0.6, end, 0.15, 0.195, f, f + 0.022, 'mahogany', 0.006)
along_hull(0.195, 3.2, 4.0, 0.108, BACK, 'mahogany', side_only=1)
boat.box(0.545, 0.6, LOW, 0.142, 3.22, 3.98, 'mahogany', 0.004, 'rb')
boat.panelled((0.545, LOW + 0.02, 3.98), -AHEAD, UP, (0.76, 0.76), 2, [2.4, 1], 'mahogany', 'honey', 0.055)
for f in (3.215, 3.965):
    boat.box(0.55, 1.4, LOW, 0.142, f, f + 0.022, 'mahogany', 0.004, 'br', grain=1)
for f in (3.41, 3.79):
    boat.tube(curve([(0.522, 0.075, f - 0.04), (0.505, 0.07, f - 0.03), (0.505, 0.07, f + 0.03), (0.522, 0.075, f + 0.04)], 3), 0.005, 'brass', 8)
# the chart lies clear of the ship's side, which comes inwards here
boat.block(V(0.52, 0.1705, 3.80), (-AHEAD, UP, X), (0.56, 0.0015, 0.42), 'linen', 0, ('1-',))
boat.picture(V(0.52, 0.1732, 3.80), -AHEAD, X, 0.56, 0.42, CHART)
for a, b in (((0.645, 3.54), (0.725, 3.44)), ((0.645, 3.54), (0.76, 3.48))):  # dividers
    boat.sweep([(a[0], 0.182, a[1]), ((a[0] + b[0]) / 2, 0.179, (a[1] + b[1]) / 2), (b[0], 0.174, b[1])], rounded(0.006, 0.004, 0.0015, 2), 'brass', sizes=[1.2, 1, 0.25])
boat.ball((0.645, 0.182, 3.54), 0.0075, 'brass', 12, 6)
q = V(0.85, 0.1785, 3.26) + V(0.4, 0, 0.9).normalized() * 0.076
loose('pencil', q, 7, 'wood', ('round', q, V(0.4, 0, 0.9), 0.0038, 0.075)).lathe((0.85, 0.1785, 3.26), V(0.4, 0, 0.9), [(0, 0), (0.0028, 0.008), (0.0037, 0.018), (0.0037, 0.15), (0, 0.15)], 'signal', 6)
# the logbook, shut, beside the chart; what is written in it is drawn by the page (pastimes/shared/logbook.ts)
BOOK = V(0.68, 0.1705, 3.892)
log = loose('logbook', BOOK + UP * 0.01, 420, 'book', ('box', BOOK + UP * 0.01, (0.12, 0.0097, 0.08), (X, UP, AHEAD)))
log.block(BOOK + V(-0.117, 0.0024, -0.076), (X, UP, AHEAD), (0.234, 0.0152, 0.153), 'linen', 0.0006)
for y in (0.0, 0.0174):
    log.block(BOOK + V(-0.12, y, -0.08), (X, UP, AHEAD), (0.24, 0.0024, 0.16), 'navy', 0.0009)
log.block(BOOK + V(-0.12, 0.0003, 0.078), (X, UP, AHEAD), (0.24, 0.0192, 0.0035), 'navy', 0.0012)  # its back: one sits facing starboard
log.block(BOOK + V(0.1185, 0.0192, -0.02), (X, UP, AHEAD), (0.0022, 0.0009, 0.055), 'signal-cloth', 0.0003)
for x in (-0.034, 0.034):  # parallel ruler
    boat.block(V(0.835 + x, 0.1725, 3.52), (V(0.95, 0, 0.3), UP, V(-0.3, 0, 0.95)), (0.055, 0.003, 0.2), 'black', 0.001)
boat.tube(curve([(1.035, 0.17, 3.27), (1.035, 0.36, 3.27), (1.005, 0.46, 3.31), (0.915, 0.49, 3.40), (0.835, 0.45, 3.48)], 5), 0.0055, 'brass', 10)  # a lamp on a bent arm
boat.lathe((1.035, 0.17, 3.27), UP, [(0.045, 0), (0.045, 0.006), (0.03, 0.014), (0.01, 0.018), (0.009, 0.03)], 'brass', 20)
way = V(-0.35, -1, 0.35)
HEAD_ = V(0.84, 0.458, 3.475)
boat.lathe(HEAD_, way, [(0.008, -0.01), (0.018, 0.0), (0.022, 0.02), (0.05, 0.07), (0.051, 0.075), (0.046, 0.072), (0.02, 0.024)], 'brass', 24)
boat.ball(HEAD_ + way.normalized() * 0.045, 0.019, 'lamp-cabin', 14, 8)
LIGHTS['cabin'].append((HEAD_ + way.normalized() * 0.085, 0.22))
solid(0.5, 1.4, LOW, 0.17, *DESK)
use('desk', 0.5, 1.2, 0.1, 0.18, *DESK)
# a framed picture of the sea by the steps
o = V(-0.02, 0.62, 2.4505)
boat.block(o, (X, UP, AHEAD), (0.28, 0.22, 0.014), 'gold', 0.005)
boat.picture(o + V(0.258, 0.022, 0.0156), -X, UP, 0.236, 0.176, SEASCAPE, 'dial')
dome('fore', 0, deck(at(3.6)) - 0.052, 3.72)

# ---------------------------------------------------------------- aft cabin

DEEP = -0.35
cells = [-5.4 + 0.38 * i for i in range(11)]
for f0, f1 in zip(cells, cells[1:]):
    a, b = wide(f0, DEEP), wide(f1, DEEP)
    boat.quad((-a, DEEP, f0), (a, DEEP, f0), (b, DEEP, f1), (-b, DEEP, f1), 'sole', (0, 1, 0), AHEAD)
    solid(-1.6, 1.6, DEEP - 0.1, DEEP, f0, f1)
    for side in (-1, 1):
        w = min(wide(f0, 0), wide(f1, 0))
        solid(*sorted((side * w, side * (w + 0.4))), DEEP, 1.08, f0, f1)
        solid(*sorted((side * 0.95, side * 1.6)), 1.08, 1.12, f0, f1)
under_deck([-5.2, -4.75, -4.3, -3.85, -3.4, -2.95, -2.5, -2.05], 0.93)
ribs([-5.1, -4.72, -4.2, -3.98, -3.72, -3.2, -3.0, -2.74, -2.2, -1.95], 0.28)
end = -5.4
most_ = half_at(at(end), 1.1) - 0.035  # the outermost boards end at the hull
for k in range(24):  # upright boards across the stern, with a rail over their joints
    x = -1.62 + k * 0.135
    boat.box(max(x, -most_), min(x + 0.1335, most_), DEEP, 1.102 if abs(x + 0.067) < 0.86 else deck_y(x + 0.067, end) - 0.03, end - 0.01, end + 0.012, 'mahogany', 0.005, 'ab', grain=1)
boat.quad((-1.62, DEEP, end - 0.004), (1.62, DEEP, end - 0.004), (1.62, 1.1, end - 0.004), (-1.62, 1.1, end - 0.004), 'dark', AHEAD)  # behind the joints
# beside the way in, between its frame and the side of the raised roof
boat.box(-1.03, -0.94, 1.08, arch(0.95) - 0.03, -1.63, -1.598, 'mahogany', 0.004, grain=1)
boat.box(-1.55, 1.55, 0.66, 0.72, end + 0.006, end + 0.034, 'mahogany', 0.01)
solid(-1.6, 1.6, DEEP, 1.1, end - 0.1, end)
for f in (-5.0, -4.45, -3.9, -3.35, -2.8, -2.0):  # beams under the raised roof
    boat.sweep([(x, arch(x) - 0.084, f) for x in (-0.9 + 0.18 * k for k in range(11))], rounded(0.045, 0.06, 0.009, 2), 'mahogany', caps=False)
for side in (-1, 1):
    boat.sweep([(side * 0.905, 1.145, f) for f in (-5.38, -3.5, -1.62)], rounded(0.05, 0.13, 0.012, 3), 'mahogany')

boat.sweep([(x, arch(x) - 0.095, end + 0.02) for x in (-0.9 + 0.18 * k for k in range(11))], rounded(0.045, 0.09, 0.009, 2), 'mahogany', caps=False)

# the bed: a chest with drawers below, a mattress, a quilt and a blanket
boat.box(-0.72, 0.72, DEEP, 0.115, -5.38, -3.475, 'mahogany', 0.006, 'ba')
for x in (-0.72, 0.72):
    boat.box(x - 0.018, x + 0.018, 0.09, 0.165, -5.38, -3.44, 'mahogany', 0.009, 'a')
boat.box(-0.738, 0.738, 0.09, 0.165, -3.475, -3.44, 'mahogany', 0.009)
boat.box(-0.72, 0.72, DEEP, DEEP + 0.07, -3.5, -3.462, 'mahogany', 0.004, 'b')
for x in (-0.69, 0.69):
    boat.box(x - 0.045, x + 0.045, DEEP, 0.1, -3.5, -3.455, 'mahogany', 0.004, 'b')
for side in (-1, 1):
    boat.panelled((side * 0.72, DEEP + 0.02, -3.5 if side < 0 else -5.3), V(0, 0, side), UP, (1.8, 0.42), 4, 1, 'mahogany', 'honey', 0.05, 0.018)
boat.cushion((-0.695, 0.12, -3.48), (X, -AHEAD, UP), (1.39, 1.89, 0.14), 'linen', 0.04, 0.012, (10, 12))


def quilt(u, v):
    """Drawn up over the bed: flat on top, folded over the sides, never quite smooth."""
    x = 1.62 * (u - 0.5)
    f = -3.475 - 1.32 * (1 - v)
    top = 0.292 + 0.02 * math.sin(math.pi * min(1, max(0, (x + 0.7) / 1.4)))
    fold = 0.007 * math.sin(7 * f + 2.5 * x + 1.5 * math.sin(3 * x)) + 0.005 * math.sin(13 * f - 6 * x) + 0.004 * math.sin(19 * x + 5 * f)
    over = abs(x) - 0.665
    if over > 0:
        drop = min(1.0, over / 0.05)
        y = top - 0.03 * drop * drop - max(0, over - 0.05) * 1.0
        x = math.copysign(0.665 + 0.045 * math.sin(drop * math.pi / 2) + 0.006 * math.sin(16 * f) * drop, x)
        return (x, y + fold * 0.5, f)
    return (x, top + fold, f)


boat.sheet(quilt, 36, 34, 'linen', out=UP, scale=(1.62, 1.32))
boat.sheet(lambda u, v: tuple(a + b for a, b in zip(quilt(u, 0.012), (0, 0.028 * math.sin(math.pi * v) + 0.002, -0.022 * math.cos(math.pi * v) + 0.02))), 36, 5, 'linen', out=UP, scale=(1.62, 0.1))  # its rolled edge


def throw(u, v):
    x, y, f = quilt(0.03 + 0.94 * u, 0.62 + 0.3 * v)
    return (x * 1.008, y + 0.012 + 0.003 * math.sin(20 * u + 4 * v), f + 0.01 * math.sin(5 * u))


boat.sheet(throw, 44, 14, 'print', out=UP)
for i in range(len(boat.points) - 45 * 15, len(boat.points)):
    u, v = boat.spots[i]
    boat.spots[i] = (BLANKET[0] + (0.04 + 0.92 * u) * (BLANKET[2] - BLANKET[0]), BLANKET[1] + (0.04 + 0.92 * v) * (BLANKET[3] - BLANKET[1]))
for i, (x, a) in enumerate(((-0.35, 0.03), (0.35, -0.05))):
    u, v = tilt(0)
    cushion(f'pillow-{i + 1}', (x, 0.36, -5.10), X + AHEAD * a, -AHEAD * 0.93 + UP * 0.36, 0.62, 0.42, 0.17, 'linen', None, 14)
u, v = tilt(0.06)
cushion('cushion-6', (0.02, 0.43, -4.88), u, -AHEAD * 0.55 + UP * 0.8, 0.38, 0.36, 0.13, 'print', FLORAL)
solid(-0.72, 0.72, DEEP, 0.28, -5.4, -3.45)
use('bed', -0.72, 0.72, 0.13, 0.4, -5.38, -3.46)
spot('bed', 0.3, 0.28, -5.0, 0)
spot('bed-stand', 0, DEEP, -3.0, 0)
drawer = part('part-drawer', (0, -0.1, -3.45))
drawer.box(-0.625, 0.625, -0.272, 0.078, -3.472, -3.445, 'mahogany', 0.006)
drawer.box(-0.585, 0.585, -0.235, 0.04, -3.446, -3.438, 'honey', 0.006, 'a')
for x in (-0.3, 0.3):
    drawer.tube(curve([(x - 0.055, -0.08, -3.44), (x - 0.045, -0.084, -3.415), (x + 0.045, -0.084, -3.415), (x + 0.055, -0.08, -3.44)], 4), 0.0055, 'brass', 10)
    for k in (-1, 1):
        drawer.disc((x + 0.055 * k, -0.08, -3.4385), AHEAD, 0.011, 0.004, 'brass', 12)
drawer.box(-0.57, 0.57, -0.25, -0.24, -3.95, -3.47, 'honey', 0, 'f')
for x in (-0.57, 0.556):
    drawer.box(x, x + 0.014, -0.25, 0.03, -3.95, -3.47, 'honey', 0.003, 'f')
drawer.box(-0.57, 0.57, -0.25, 0.03, -3.964, -3.95, 'honey', 0.003)
for i, (x, name) in enumerate(((-0.40, 'linen'), (-0.06, 'navy'), (0.28, 'linen'))):  # folded things
    for k in range(3):
        drawer.cushion((x - 0.14, -0.238 + 0.03 * k, -3.55), (X, -AHEAD, UP), (0.28, 0.32, 0.031), name, 0.012, 0.003, (2, 2))

for side in (-1, 1):  # lockers along the sides: doors with light panels, a shelf on top with an edge
    x = side * 1.02
    boat.panelled((x + side * 0.02, DEEP + 0.05, -4.9 if side < 0 else -2.0), V(0, 0, 1 if side < 0 else -1), UP, (2.9, 0.60), 6, 1, 'mahogany', 'honey', 0.055, 0.022)
    boat.box(*sorted((side * 1.045, side * 1.06)), DEEP, DEEP + 0.06, -4.9, -2.0, 'dark', 0.002, 'b')
    boat.box(*sorted((x - side * 0.012, side * 1.62)), 0.27, 0.30, -4.92, -1.98, 'mahogany', 0.009, 'r' if side > 0 else 'l', grain=2)
    boat.box(*sorted((x - side * 0.004, x + side * 0.012)), 0.298, 0.335, -4.92, -1.98, 'mahogany', 0.006)
    for f in (-4.92, -2.0):
        boat.box(*sorted((x, side * 1.6)), DEEP, 0.29, f, f + 0.02, 'mahogany', 0.004, ('r' if side > 0 else 'l') + 'b', grain=1)
    for k in range(6):
        f = -4.9 + 0.0275 + (k + (0.86 if k % 2 == 0 else 0.14)) * 2.845 / 6
        boat.lathe((x, 0.07, f), -X * side, [(0.007, 0), (0.006, 0.010), (0.012, 0.015), (0.012, 0.022), (0, 0.026)], 'brass', 14)
    along_hull(0.325, -4.915, -1.985, 0.108, BACK, 'mahogany', side_only=side)
    x0, x1 = sorted((side * 1.02, side * 1.6))
    solid(x0, x1, DEEP, 0.3, -4.9, -2.0)
    # curtains on a rod, drawn back from each porthole
    y = 1.0
    boat.tube([V(side * (half_at(at(f), y) - 0.125), y, f) for f in (-5.0, -4.3, -3.6, -2.9, -2.05)], 0.0055, 'brass', 8)
    for p in PORTS[3:]:
        for k in (-1, 1):
            f0, f1 = sorted((p + 0.14 * k, p + 0.335 * k))
            phase = chance.uniform(0, 6)

            def hang(u, v, f0=f0, f1=f1, side=side, phase=phase):
                f = f0 + (f1 - f0) * (0.5 + (u - 0.5) * (1 - 0.16 * math.sin(math.pi * min(1, v * 1.15))))
                y = 1.0 - 0.46 * v
                wave = 0.013 * math.sin(2 * math.pi * 4.5 * u + phase + 0.5 * math.sin(3 * v)) * (0.65 + 0.5 * v)
                return (side * (half_at(at(f), 0.95) - 0.125 - 0.03 * v + wave), y, f)

            boat.sheet(hang, 32, 5, 'print', out=V(-side, 0, 0))
            for i in range(len(boat.points) - 33 * 6, len(boat.points)):
                u, v = boat.spots[i]
                boat.spots[i] = (CURTAIN[0] + (0.02 + 0.96 * u) * (CURTAIN[2] - CURTAIN[0]), CURTAIN[1] + (0.02 + 0.96 * v) * (CURTAIN[3] - CURTAIN[1]))
books('starboard', (1.3, 0.301, -4.75), AHEAD, -X, [(0.18 + 0.02 * (i % 3), 0.024 + 0.006 * (i % 2), 0.12) for i in range(7)], 1)
books('bed', (-1.2, 0.301, -2.35), -AHEAD, X, [(0.16 + 0.02 * (i % 4), 0.021 + 0.005 * (i % 3), 0.11) for i in range(6)], 6)
candle = loose('candle', (1.2, 0.33, -2.45), 420, 'metal', ('round', (1.2, 0.306, -2.45), UP, 0.051, 0.006), ('round', (1.2, 0.397, -2.45), UP, 0.0165, 0.086))
candle.lathe((1.2, 0.30, -2.45), UP, [(0, 0), (0.05, 0), (0.052, 0.008), (0.04, 0.016), (0.012, 0.03), (0.011, 0.06), (0.02, 0.066), (0.021, 0.075), (0.012, 0.078)], 'brass', 24)
candle.lathe((1.2, 0.372, -2.45), UP, [(0.0115, 0), (0.0115, 0.11), (0.009, 0.113), (0, 0.112)], 'linen', 16)
# lamps on the wall at the head of the bed
for x in (-0.62, 0.62):
    p = V(x, 0.86, end + 0.012)
    boat.lathe(p, AHEAD, [(0.045, 0), (0.045, 0.006), (0.036, 0.014), (0.014, 0.018), (0.012, 0.03)], 'brass', 22)
    boat.tube(curve([p + AHEAD * 0.03, p + AHEAD * 0.07 - UP * 0.012, p + AHEAD * 0.1 + UP * 0.012, p + AHEAD * 0.1 + UP * 0.04], 5), 0.006, 'brass', 10)
    boat.lathe(p + AHEAD * 0.1 + UP * 0.035, UP, [(0.012, 0), (0.024, 0.006), (0.026, 0.014)], 'brass', 18)
    boat.lathe(p + AHEAD * 0.1 + UP * 0.045, UP, [(0.022, 0), (0.034, 0.03), (0.036, 0.055), (0.03, 0.085), (0.026, 0.1)], 'lamp-cabin', 22)
    LIGHTS['cabin'].append((p + AHEAD * 0.17 + UP * 0.1, 0.3))
dome('aft', 0, arch(0) - 0.052, -3.12)
# a television on the wall across from the bed, 50 inches wide from corner to corner; the page draws what is on it (radio-and-phone/shared/tele.ts)
TV = (0.34, 1.03, -1.656)
tv = part('part-tv', TV)
tv.box(TV[0] - 0.2, TV[0] + 0.2, TV[1] - 0.14, TV[1] + 0.14, -1.632, -1.602, 'steel', 0.004)  # what it hangs from
tv.box(TV[0] - 0.3, TV[0] + 0.3, TV[1] - 0.26, TV[1] + 0.1, -1.64, -1.618, 'black', 0.01)
tv.box(TV[0] - 0.558, TV[0] + 0.558, TV[1] - 0.327, TV[1] + 0.3175, -1.655, -1.634, 'tv', 0.004)
tv.quad((TV[0] + 0.55, TV[1] - 0.3095, -1.656), (TV[0] - 0.55, TV[1] - 0.3095, -1.656), (TV[0] - 0.55, TV[1] + 0.3095, -1.656), (TV[0] + 0.55, TV[1] + 0.3095, -1.656), 'tv', -AHEAD, X)
# and its switch
o = V(0.975, 0.84, -1.6)
boat.lathe(o, -AHEAD, [(0.028, 0), (0.028, 0.003), (0.024, 0.007), (0.009, 0.008), (0.009, 0.011), (0, 0.011)], 'brass', 24)
lever = part('part-switch-tv', (0.975, 0.84, -1.609))
lever.lathe(o - AHEAD * 0.007, -AHEAD + UP * 0.45, [(0.003, 0), (0.0036, 0.012), (0.0052, 0.021), (0.0045, 0.0245), (0, 0.0255)], 'brass', 14)
