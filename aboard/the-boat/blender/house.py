# The wheelhouse, inside and out: walls, windows, roof, helm, sofa and table. Run by boat.py.

FLOOR, ROOF = 0.45, 2.7
INNER, OUTER = 1.05, 1.1
DOOR = (0.2, 0.9)
SILL = deck(0.1) + 0.02
BASE = FLOOR - 0.05
WAY = (0.32, 1.0)           # down to the forward cabin
AFT_WAY = (-1.0, -0.42)     # down to the aft cabin
WELL, AFT_WELL = (1.3, 2.4), (-1.6, -0.6)
HEAD = ROOF - 0.06
roof_at = lambda x: ROOF + 0.05 * (1 - (x / 1.16) ** 2)  # noqa: E731
LIGHTS = {'cabin': [], 'deck': []}


def face(shape, middle, way, up, r, where, name='dial', sides=28):
    """A round picture, such as the face of a clock."""
    way, up = way.normalized(), up.normalized()
    side = up.cross(way)
    mid = ((where[0] + where[2]) / 2, (where[1] + where[3]) / 2)
    size = ((where[2] - where[0]) / 2, (where[3] - where[1]) / 2)
    points, spots = [middle], [mid]
    for i in range(sides):
        a = 2 * math.pi * i / sides
        points.append(middle + (side * math.cos(a) + up * math.sin(a)) * r)
        spots.append((mid[0] + size[0] * math.cos(a) * 0.97, mid[1] + size[1] * math.sin(a) * 0.97))
    shape.add(points, [way] * (sides + 1), spots, [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)], name)


def corners(f0, f1, y0, y1, sizes, steps=6):
    """A window's outline from front bottom round; `sizes` are how far each corner's curve goes along and up."""
    out = []
    for (cf, cy, sf, sy), (a, b), start in zip(((f1, y0, -1, 1), (f1, y1, -1, -1), (f0, y1, 1, -1), (f0, y0, 1, 1)), sizes, (-0.5, 0, 0.5, 1)):
        for k in range(steps + 1):
            t = math.pi * (start + 0.5 * k / steps)
            out.append((cf + sf * a + a * math.cos(t), cy + sy * b + b * math.sin(t)))
    return out


for side in (-1, 1):
    word = 'port' if side < 0 else 'starboard'
    x = INNER if side > 0 else -OUTER
    skins = ('gold', 'mahogany') if side > 0 else ('mahogany', 'gold')
    a, b = HOUSE[0], HOUSE[1]
    wall = lambda y0, y1, f1, holes: boat.slab((x, y0, a), (0, 0, 1), (0, 1, 0), (f1 - a, y1 - y0), OUTER - INNER, skins[0], [(h[0] - a, h[1] - a, h[2] - y0, h[3] - y0) for h in holes], skins[1], 0)  # noqa: E731, B023
    SPLIT = 1.55
    wall(BASE, SPLIT, b, [(*DOOR, SILL, SPLIT)])
    windows = [(1.12, 2.02, 1.6, 2.36), (-1.35, -0.02, 1.6, 2.36)]
    wall(SPLIT, HEAD, 2.1, [(*DOOR, SPLIT, 2.62), *windows])
    for xx, way in ((x, -1), (x + OUTER - INNER, 1)):  # the raked piece in front
        boat.quad((xx, SPLIT, 2.1), (xx, SPLIT, 2.4), (xx, HEAD, 2.1), (xx, HEAD, 2.1), skins[0] if way > 0 else skins[1], (way, 0, 0), AHEAD)
    boat.sweep([(side * 1.068, SPLIT - 0.02, 2.405), (side * 1.068, HEAD, 2.1)], rounded(0.085, 0.075, 0.018, 3), 'gold', up=X)
    boat.box(*sorted((side * 1.03, side * 1.112)), deck_y(1.1, 2.4) - 0.02, SPLIT, 2.36, 2.462, 'gold', 0.014)
    boat.box(*sorted((side * 1.05, side * 1.125)), TOP - 0.06, HEAD, -1.655, -1.585, 'gold', 0.014)
    mid = side * (INNER + OUTER) / 2
    for i, (f0, f1, y0, y1) in enumerate(windows):
        outline = corners(f0, f1, y0, y1, [(0.06, 0.06)] * 4 if i == 0 else [(0.06, 0.06), (0.06, 0.06), (0.86, 0.56), (0.1, 0.16)])
        for k, (cf, cy) in enumerate(((f1, y0), (f1, y1), (f0, y1), (f0, y0))):  # wood between the curve and the square hole
            arc = outline[7 * k:7 * k + 7]
            for xx, way in ((x, -1), (x + OUTER - INNER, 1)):
                points = [V(xx, cy, cf)] + [V(xx, q, p) for p, q in arc]
                boat.add(points, [V(way, 0, 0)] * 8, [(p.z, p.y) for p in points], [(0, j, j + 1) for j in range(1, 7)], skins[0] if way > 0 else skins[1])
        boat.sweep([V(side * (OUTER + 0.004), q, p) for p, q in outline], [(p + 0.004, q) for p, q in rounded(0.036, 0.016, 0.005, 2)], 'chrome', True, V(side, 0, 0))
        boat.sweep([V(side * (INNER + 0.024), q, p) for p, q in outline], rounded(0.01, 0.05, 0.003, 2), 'dark', True, V(side, 0, 0))
        boat.sweep([V(side * (INNER - 0.004), q, p) for p, q in outline], [(p + 0.012, q) for p, q in rounded(0.05, 0.022, 0.008, 3)], 'mahogany', True, V(side, 0, 0))
        glass.quad((mid, y0, f0), (mid, y0, f1), (mid, y1, f1), (mid, y1, f0), 'glass', (side, 0, 0))
        solid(mid, mid + 0.001, 1.5, 2.4, f0, f1, pane=1)
        if i:  # this one slides in two halves
            boat.box(*sorted((side * (mid * side - 0.012), side * (mid * side + 0.012))), y0, y1, -0.62, -0.585, 'chrome', 0.004)
    boat.box(*sorted((side * (INNER - 0.05), side * INNER)), 1.475, 1.51, a + 0.05, DOOR[0] - 0.06, 'mahogany', 0.008)
    boat.box(*sorted((side * (INNER - 0.05), side * INNER)), 1.475, 1.51, DOOR[1] + 0.06, 2.36, 'mahogany', 0.008)
    x0, x1 = sorted((side * INNER, side * OUTER))
    solid(x0, x1, BASE - 0.3, ROOF, a, DOOR[0])
    solid(x0, x1, BASE - 0.3, ROOF, DOOR[1], b)
    solid(x0, x1, BASE - 0.3, SILL, *DOOR)
    # posts on both sides of the door, and a brass sill
    for f in (DOOR[0] - 0.035, DOOR[1] + 0.035):
        boat.box(*sorted((side * (INNER - 0.03), side * (OUTER + 0.004))), FLOOR, HEAD, f - 0.034, f + 0.034, 'mahogany', 0.008)
    boat.box(*sorted((side * (INNER - 0.01), side * (OUTER + 0.03))), SILL - 0.012, SILL + 0.006, *DOOR, 'brass', 0.004)
    # a strip where the house meets the deck
    boat.sweep([(side * 1.108, deck_y(1.1, f) + 0.014, f) for f in (-1.6, -0.6, 0.4, 1.4, 2.42)], rounded(0.028, 0.036, 0.011, 3), 'gold')

    # the door slides aft along the outside
    door = part(f'part-door-{word}', (side * 1.12, SILL, DOOR[0]))
    x0, x1 = (1.106, 1.14) if side > 0 else (-1.14, -1.106)
    low, high, f0, f1 = SILL + 0.012, 2.61, DOOR[0] - 0.02, DOOR[1] + 0.02
    G0, G1 = SILL + 0.52, SILL + 1.22
    for g0, g1 in ((f0, f0 + 0.09), (f1 - 0.09, f1)):
        door.box(x0, x1, low, high, g0, g1, 'gold', 0.005)
    for y0, y1 in ((low, low + 0.1), (G0 - 0.08, G0), (G1, high)):
        door.box(x0, x1, y0, y1, f0 + 0.088, f1 - 0.088, 'gold', 0.005, 'af', grain=2)
    door.box(*sorted((side * 1.112, side * 1.13)), low + 0.098, G0 - 0.078, f0 + 0.088, f1 - 0.088, 'honey', 0.003, grain=1)
    path = [V(side * 1.139, (G0 + G1) / 2 + q, (f0 + f1) / 2 + p) for p, q in rounded(f1 - f0 - 0.19, G1 - G0 - 0.01, 0.05, 5)]
    door.sweep(path, rounded(0.03, 0.01, 0.004, 2), 'chrome', True, V(side, 0, 0))
    for hx, s in ((side * 1.145, side), (side * 1.1, -side)):
        door.block(V(hx, SILL + 0.62, DOOR[1] - 0.045), (AHEAD, UP, V(s, 0, 0)), (0.028, 0.16, 0.005), 'brass', 0.002)
        door.tube(curve([(hx, SILL + 0.64, DOOR[1] - 0.031), (hx + s * 0.03, SILL + 0.655, DOOR[1] - 0.031), (hx + s * 0.03, SILL + 0.745, DOOR[1] - 0.031), (hx, SILL + 0.76, DOOR[1] - 0.031)], 4), 0.0055, 'brass', 8)
    pane = part(f'part-glass-{word}', (side * 1.12, SILL, DOOR[0]))
    pane.quad((side * 1.122, G0, f0 + 0.09), (side * 1.122, G0, f1 - 0.09), (side * 1.122, G1, f1 - 0.09), (side * 1.122, G1, f0 + 0.09), 'glass', (side, 0, 0))
    x0, x1 = sorted((side * INNER, side * 1.14))
    solid(x0, x1, SILL, ROOF, *DOOR, name=f'door-{word}')
    for y in (deck_y(1.13, -0.2) + 0.03, 2.615):  # its rails
        boat.box(*sorted((side * 1.101, side * 1.146)), y - 0.008, y + 0.008, -0.6, DOOR[1] + 0.03, 'brass' if y < 2 else 'gold', 0.003)

    # the piece of roof above it lifts, so nobody has to duck
    lid = part(f'part-lid-{word}', (side * 0.62, ROOF - 0.03, 0.55))
    g0, g1 = DOOR[0] - 0.02, DOOR[1] + 0.02
    lid.sheet(lambda u, v: (side * (0.6 + 0.57 * u), roof_at(0.6 + 0.57 * u) + 0.022, g0 + (g1 - g0) * v), 6, 1, 'roof', out=UP, scale=(0.57, 0.74))
    lid.sheet(lambda u, v: (side * (0.6 + 0.56 * u), roof_at(0.6 + 0.57 * u) - 0.012, g0 + (g1 - g0) * v), 6, 1, 'white', out=-UP, scale=(0.57, 0.74))
    for f in (g0, g1):
        lid.sweep([(side * (0.6 + 0.57 * k / 6), roof_at(0.6 + 0.57 * k / 6) + 0.005, f) for k in range(7)], rounded(0.026, 0.044, 0.01, 3), 'gold')
    for q in (0.6, 1.17):
        lid.sweep([(side * q, roof_at(q) + 0.005, g0 - 0.012), (side * q, roof_at(q) + 0.005, g1 + 0.012)], rounded(0.026, 0.044, 0.01, 3), 'gold')
    x0, x1 = sorted((side * 0.62, side * 1.16))
    solid(x0, x1, ROOF - 0.08, ROOF, DOOR[0], DOOR[1], name=f'lid-{word}')
    # steps down into the house
    for near, far, top in ((0.93, 1.05, 0.92), (0.70, 0.93, 0.68)):
        x0, x1 = sorted((side * near, side * far))
        boat.box(x0, x1, FLOOR, top - 0.03, *DOOR, 'mahogany', 0.004, 'b')
        boat.box(*sorted((side * (near - 0.015), side * far)), top - 0.032, top, *DOOR, 'mahogany', 0.008)
        for k in range(3):  # strips for the feet
            q = near + 0.02 + k * 0.03
            boat.box(*sorted((side * q, side * (q + 0.012))), top - 0.002, top + 0.002, DOOR[0] + 0.05, DOOR[1] - 0.05, 'black', 0.001, 'b')
        solid(x0, x1, FLOOR - 0.1, top, *DOOR)

# ---------------------------------------------------------------- roof

o = HOUSE[0] - 0.08
for x0, x1, f0, f1 in ((-1.16, 1.16, o, DOOR[0]), (-0.62, 0.62, *DOOR), (-1.16, 1.16, DOOR[1], 2.36)):
    n = 14 if x1 > 1 else 8
    boat.sheet(lambda u, v: (x0 + (x1 - x0) * u, roof_at(x0 + (x1 - x0) * u), f0 + (f1 - f0) * v), n, 1, 'roof', out=UP, scale=(x1 - x0, f1 - f0))
    boat.sheet(lambda u, v: (x0 + (x1 - x0) * u, roof_at(x0 + (x1 - x0) * u) - 0.05, f0 + (f1 - f0) * v), n, 1, 'white', out=-UP, scale=(x1 - x0, f1 - f0))
    solid(x0, x1, ROOF - 0.06, ROOF, f0, min(f1, 2.34))
nose = rounded(0.05, 0.07, 0.022, 3)
across = [1.16 * k / 7 for k in range(-7, 8)]
boat.sweep([(x, roof_at(x) - 0.026, 2.36) for x in across], nose, 'gold')
boat.sweep([(x, roof_at(x) - 0.026, o) for x in across], nose, 'gold')
for side in (-1, 1):
    for f0, f1 in ((o - 0.02, DOOR[0]), (DOOR[1], 2.38)):
        boat.sweep([(side * 1.165, ROOF - 0.026, f0), (side * 1.165, ROOF - 0.026, f1)], nose, 'gold')
    boat.sweep([(side * 0.61, roof_at(0.61) - 0.03, DOOR[0]), (side * 0.61, roof_at(0.61) - 0.03, DOOR[1])], rounded(0.03, 0.055, 0.006, 2), 'mahogany')
    for f in DOOR:
        boat.sweep([(side * (0.6 + 0.55 * k / 6), roof_at(0.6 + 0.55 * k / 6) - 0.03, f) for k in range(7)], rounded(0.03, 0.055, 0.006, 2), 'mahogany')
    # grab rails on top, cut out below like a row of arches
    for f0 in (1.12, -1.35):
        y = roof_at(0.98)
        for k in range(4):
            f = f0 + 0.05 + k * 0.3
            boat.sweep([(side * 0.98, y - 0.004, f), (side * 0.98, y + 0.02, f), (side * 0.98, y + 0.038, f)], rounded(0.026, 0.1, 0.01, 2), 'gold', up=AHEAD, sizes=[1, 0.72, 0.95])
        boat.sweep([(side * 0.98, y + 0.046, f0 - 0.02), (side * 0.98, y + 0.05, f0 + 0.02), (side * 0.98, y + 0.05, f0 + 0.98), (side * 0.98, y + 0.046, f0 + 1.02)], rounded(0.028, 0.028, 0.012, 3), 'gold', sizes=[0.6, 1, 1, 0.6])
for f in (-1.42, -1.0, -0.58, -0.16, 1.14, 1.56, 1.96):  # beams, curved like the roof
    boat.sweep([(x * 0.905, roof_at(x * 0.905) - 0.082, f) for x in across], rounded(0.046, 0.066, 0.009, 2), 'mahogany', caps=False)
for f, deep in ((-1.565, 0.13), (2.09, 0.12)):  # and one at each end, closing the walls to the roof
    boat.sweep([(x * 0.905, roof_at(x * 0.905) - 0.045 - deep / 2, f) for x in across], rounded(0.05, deep, 0.009, 2), 'mahogany', caps=False)
for f in (0.38, 0.72):
    boat.sweep([(x * 0.52, roof_at(x * 0.52) - 0.082, f) for x in across], rounded(0.046, 0.066, 0.009, 2), 'mahogany', caps=False)
for x in (-0.6, 0.6):
    for f0, f1 in ((-1.55, 0.2), (0.9, 2.1)):
        boat.box(x - 0.02, x + 0.02, roof_at(x) - 0.103, roof_at(x) - 0.049, f0, f1, 'mahogany', 0.008, 't')
for side in (-1, 1):
    boat.sweep([(side * 1.03, HEAD - 0.035, -1.55), (side * 1.03, HEAD - 0.035, DOOR[0])], rounded(0.04, 0.09, 0.014, 3), 'mahogany')
    boat.sweep([(side * 1.03, HEAD - 0.035, DOOR[1]), (side * 1.03, HEAD - 0.035, 2.12)], rounded(0.04, 0.09, 0.014, 3), 'mahogany')

# on the roof: horn trumpets, a searchlight, lamps, and a low screen against the wind
y = roof_at(0.25)
for x, long in ((-0.42, 0.3), (-0.33, 0.24)):
    boat.lathe((x, y + 0.05, 1.95), AHEAD, [(0.0, 0), (0.016, 0.002), (0.018, 0.03), (0.011, 0.04), (0.012, long * 0.6), (0.02, long * 0.85), (0.042, long), (0.043, long + 0.004), (0.036, long - 0.004), (0.01, long * 0.7)], 'chrome', 20)
    boat.box(x - 0.012, x + 0.012, y - 0.03, y + 0.04, 2.0, 2.03, 'chrome', 0.003)
boat.lathe((0.36, y - 0.01, 2.08), UP, [(0.055, 0), (0.05, 0.012), (0.022, 0.02), (0.018, 0.075)], 'chrome', 18)
boat.lathe((0.36, y + 0.14, 2.0), AHEAD, [(0, 0), (0.03, 0.004), (0.06, 0.03), (0.075, 0.08), (0.077, 0.15), (0.082, 0.152), (0.082, 0.165), (0.072, 0.167)], 'chrome', 24)
boat.disc((0.36, y + 0.14, 2.15), AHEAD, 0.073, 0.008, 'glazed', 22)
boat.tube(curve([(0.28, y + 0.14, 2.08), (0.275, y + 0.09, 2.08), (0.3, y + 0.06, 2.08), (0.36, y + 0.058, 2.08), (0.42, y + 0.06, 2.08), (0.445, y + 0.09, 2.08), (0.44, y + 0.14, 2.08)], 3), 0.007, 'chrome', 8)
for word, f, way in (('ahead', 2.24, 1), ('behind', -1.56, -1)):
    y = roof_at(0)
    boat.lathe((0, y - 0.004, f), UP, [(0.04, 0), (0.036, 0.01), (0.014, 0.014), (0.014, 0.03)], 'chrome', 14)
    boat.lathe((0, y + 0.062, f - 0.03 * way), AHEAD * way - UP * 0.35, [(0, 0), (0.025, 0.002), (0.04, 0.02), (0.043, 0.06), (0.046, 0.062), (0.046, 0.07), (0.038, 0.071)], 'chrome', 20)
    boat.lathe((0, y + 0.062, f - 0.03 * way), AHEAD * way - UP * 0.35, [(0.039, 0.062), (0.03, 0.069), (0, 0.072)], 'lamp-deck', 18)
    spot(f'lamp-{word}', 0, 3.3, f + (1.2 if way > 0 else -1.6))
    LIGHTS['deck'].append((V(0, 3.3, f + (1.2 if way > 0 else -1.6)), 1.0))
screen = -0.98
for x in (-1.08, 1.08):
    boat.box(x - 0.022, x + 0.022, roof_at(x) - 0.02, ROOF + 0.23, screen - 0.022, screen + 0.022, 'gold', 0.008)
    boat.sweep([(x, roof_at(x) + 0.0, -1.62), (x, ROOF + 0.07, -1.5), (x, ROOF + 0.17, -1.2), (x, ROOF + 0.205, screen)], rounded(0.026, 0.05, 0.01, 3), 'gold')
for k in range(4):
    x0 = -1.06 + k * 0.53
    boat.panelled((x0, ROOF + 0.03, screen + 0.012), X, UP, (0.53, 0.18), 1, 1, 'gold', 'honey', 0.045, 0.02, 0.006)
    boat.block((x0, ROOF + 0.03, screen + 0.012), (X, UP, AHEAD), (0.53, 0.18, 0.012), 'gold', 0.003)
boat.sweep([(x * 0.95, ROOF + 0.222, screen + 0.006) for x in across], rounded(0.05, 0.026, 0.011, 3), 'gold')
for side, name in ((-1, 'port'), (1, 'starboard')):  # side lights, in their own dark boxes
    x0, x1 = sorted((side * 1.098, side * 1.185))
    boat.box(*sorted((side * 1.098, side * 1.112)), 2.40, 2.56, 1.86, 2.08, 'black', 0.004)
    boat.box(x0, x1, 2.40, 2.56, 1.86, 1.875, 'black', 0.004)
    boat.box(x0, x1, 2.398, 2.41, 1.86, 2.08, 'black', 0.004)
    boat.lathe((side * 1.148, 2.41, 1.96), UP, [(0.036, 0), (0.036, 0.014), (0.031, 0.016)], 'chrome', 18)
    boat.lathe((side * 1.148, 2.426, 1.96), UP, [(0.03, 0), (0.033, 0.03), (0.033, 0.06), (0.03, 0.085)], f'lamp-{name}', 18)
    boat.lathe((side * 1.148, 2.51, 1.96), UP, [(0.037, 0), (0.037, 0.01), (0.012, 0.022), (0, 0.024)], 'chrome', 18)

# ---------------------------------------------------------------- front: a bulkhead with a way down, and three raked windows

top_of_way = deck(at(2.4)) - 0.08
boat.slab((-INNER, -0.75, 2.4), (1, 0, 0), (0, 1, 0), (2 * INNER, 1.55 + 0.75), -0.05, 'boards', [(WAY[0] + INNER, WAY[1] + INNER, 0, top_of_way + 0.75), (1, 1, 0.16, 0.29)], 'mahogany', 1)
boat.box(-1.09, 1.09, deck_y(1, 2.44) - 0.02, 1.56, 2.445, 2.462, 'gold', 0.006, 'b')
boat.sweep([(x * 0.95, deck_y(x * 0.95, 2.47) + 0.014, 2.468) for x in across], rounded(0.036, 0.028, 0.011, 3), 'gold')
rake = V(0, HEAD - 1.55, -0.3)
tall = rake.length
unit = rake.normalized()
OUT = V(0, 0.3, HEAD - 1.55).normalized()
panes = [(0.1, 0.68, 0.075, tall - 0.115), (0.76, 1.34, 0.075, tall - 0.115), (1.42, 2.0, 0.075, tall - 0.115)]
boat.slab((-INNER, 1.55, 2.4), (1, 0, 0), rake, (2 * INNER, tall), -0.045, 'gold', panes, 'mahogany', 0)
for u0, u1, v0, v1 in panes:
    place = lambda u, v, out: V(-INNER + u, 1.55, 2.4) + unit * v + OUT * out  # noqa: E731
    outline = rounded(u1 - u0, v1 - v0, 0.075, 5, ((u0 + u1) / 2, (v0 + v1) / 2))
    for out, name in ((0.0455, 'gold'), (-0.0005, 'mahogany')):  # the corners
        for k, (cu, cv) in enumerate(((u1, v1), (u0, v1), (u0, v0), (u1, v0))):
            points = [place(cu, cv, out)] + [place(u, v, out) for u, v in outline[6 * k:6 * k + 6]]
            boat.add(points, [OUT if out > 0 else -OUT] * 7, [(p.x, p.z) for p in points], [(0, j, j + 1) for j in range(1, 6)], name)
    boat.sweep([place(u, v, 0.049) for u, v in outline], [(p + 0.004, q) for p, q in rounded(0.036, 0.016, 0.005, 2)], 'chrome', True, OUT)
    boat.sweep([place(u, v, 0.022) for u, v in outline], rounded(0.008, 0.045, 0.003, 2), 'dark', True, OUT)
    boat.sweep([place(u, v, -0.004) for u, v in outline], [(p + 0.012, q) for p, q in rounded(0.05, 0.022, 0.008, 3)], 'mahogany', True, OUT)
    glass.quad(place(u0, v0, 0.022), place(u1, v0, 0.022), place(u1, v1, 0.022), place(u0, v1, 0.022), 'glass', OUT)
# A wiper for each window. Two arms side by side keep the blade upright while it goes to and fro. They are made hanging
# straight down; walking-on-deck/shared/things.ts moves them, and weather-on-board/shared/wet.ts knows what they wipe.
SWING, BLADE = 0.52, 0.34  # length of the arms, and half that of the blades
PIVOT = tall - 0.05
hang = lambda x, down, out: V(x, 1.55, 2.4) + unit * (PIVOT - down) + OUT * out  # noqa: E731
blades = part('part-wiper', hang(0, SWING, 0.03))
for number, x in enumerate((u0 + u1) / 2 - INNER for u0, u1, _, _ in panes):
    for more, name in ((-0.018, 'arm'), (0.018, 'link')):
        boat.disc(hang(x + more, 0, 0.044), OUT, 0.013, 0.02, 'chrome', 14)
        arm = part(f'part-wiper-{name}-{number}', hang(x + more, 0, 0.066))
        arm.tube([hang(x + more, 0, 0.066), hang(x + more, 0.1, 0.065), hang(x + more, SWING, 0.049)], 0.0042 if name == 'arm' else 0.003, 'chrome', 7)
        arm.disc(hang(x + more, 0, 0.06), OUT, 0.009, 0.012, 'chrome', 12)
    blades.sweep([hang(x - 0.028, SWING, 0.045), hang(x + 0.028, SWING, 0.045)], rounded(0.012, 0.007, 0.002, 2), 'chrome', up=OUT)
    blades.sweep([hang(x, SWING - BLADE + 0.02, 0.041), hang(x, SWING + BLADE - 0.02, 0.041)], rounded(0.011, 0.006, 0.002, 2), 'chrome', up=OUT)
    blades.sweep([hang(x, SWING - BLADE, 0.032), hang(x, SWING + BLADE, 0.032)], rounded(0.005, 0.014, 0.002, 2), 'black', up=OUT)
solid(-INNER, WAY[0], -0.75, ROOF, 2.34, 2.42)
solid(WAY[1], INNER + 0.05, -0.75, ROOF, 2.34, 2.42)
solid(WAY[0], WAY[1], top_of_way, ROOF, 2.34, 2.42)
# round the opening, a moulding on both sides
for f in (2.39, 2.46):
    x0, x1 = WAY
    boat.sweep([(x0, -0.65, f), (x0, top_of_way - 0.12, f), (x0 + 0.035, top_of_way - 0.035, f), (x0 + 0.12, top_of_way, f), (x1 - 0.12, top_of_way, f), (x1 - 0.035, top_of_way - 0.035, f), (x1, top_of_way - 0.12, f), *((min(x1, half_at(at(f), y) - 0.1), y, f) for y in (-0.42, -0.47, -0.56, -0.65))], rounded(0.045, 0.024, 0.009, 3), 'mahogany', up=AHEAD)

# ---------------------------------------------------------------- aft: a bulkhead with a way down to port, and two windows

for y0, y1, skins, holes in ((-0.45, 1.75, ('mahogany', 'mahogany'), [(AFT_WAY[0] + INNER, AFT_WAY[1] + INNER, 0, 1.62 + 0.45)]),
                             (1.75, HEAD, ('mahogany', 'gold'), [(0.2, 0.95, 0.25, 0.75), (1.15, 1.9, 0.25, 0.75)])):
    boat.slab((-INNER, y0, -1.6), (1, 0, 0), (0, 1, 0), (2 * INNER, y1 - y0), -0.05, skins[0], holes, skins[1], 0)
for x0, x1 in ((-0.85, -0.1), (0.1, 0.85)):
    outline = rounded(x1 - x0, 0.5, 0.06, 5, ((x0 + x1) / 2, 2.25))
    for f, way, name in ((-1.6005, -1, 'gold'), (-1.5495, 1, 'mahogany')):
        for k, (cu, cv) in enumerate(((x1, 2.5), (x0, 2.5), (x0, 2.0), (x1, 2.0))):
            points = [V(cu, cv, f)] + [V(u, v, f) for u, v in outline[6 * k:6 * k + 6]]
            boat.add(points, [V(0, 0, way)] * 7, [(p.x, p.z) for p in points], [(0, j, j + 1) for j in range(1, 6)], name)
    boat.sweep([(u, v, -1.604) for u, v in outline], [(p + 0.004, q) for p, q in rounded(0.036, 0.016, 0.005, 2)], 'chrome', True, AHEAD)
    boat.sweep([(u, v, -1.575) for u, v in outline], rounded(0.01, 0.05, 0.003, 2), 'dark', True, AHEAD)
    boat.sweep([(u, v, -1.546) for u, v in outline], [(p + 0.012, q) for p, q in rounded(0.05, 0.022, 0.008, 3)], 'mahogany', True, AHEAD)
    glass.quad((x0, 2.0, -1.575), (x1, 2.0, -1.575), (x1, 2.5, -1.575), (x0, 2.5, -1.575), 'glass', (0, 0, -1))
boat.box(-0.95, 0.95, arch(0.5) - 0.01, arch(0.5) + 0.03, -1.625, -1.6, 'gold', 0.008)
solid(AFT_WAY[1], INNER, -0.45, ROOF, -1.62, -1.54)
solid(-INNER - 0.05, AFT_WAY[0], -0.45, ROOF, -1.62, -1.54)
solid(AFT_WAY[0], AFT_WAY[1], 1.62, ROOF, -1.62, -1.54)
for f in (-1.61, -1.545):
    x0, x1 = AFT_WAY
    boat.sweep([(x0, -0.35, f), (x0, 1.62, f), (x1, 1.62, f), (x1, -0.35, f)], rounded(0.045, 0.024, 0.009, 3), 'mahogany', up=AHEAD)

# ---------------------------------------------------------------- floor and steps

boat.slab((-INNER, BASE, HOUSE[0]), (0, 0, 1), (1, 0, 0), (4.0, 2 * INNER), -0.05, 'sole',
          [(WELL[0] + 1.6, 4.0, WAY[0] + INNER, 2 * INNER), (0, AFT_WELL[1] + 1.6, 0, AFT_WAY[1] + INNER)], 'white', 0)
for f in (-0.42, 0.75, 1.15):  # hatches in the floor: their edges and lifting rings
    boat.box(-0.62 if f < 0 else -0.95, 0.2, FLOOR - 0.001, FLOOR + 0.0006, f - 0.002, f + 0.002, 'black', 0, 'baflr')
for x, f in ((-0.3, 0.86), (-0.3, 0.62)):
    boat.disc((x, FLOOR - 0.001, f), UP, 0.026, 0.0035, 'brass', 18)
    boat.disc((x, FLOOR + 0.0015, f), UP, 0.016, 0.0018, 'dark', 16)
solid(-INNER, WAY[0], FLOOR - 0.1, FLOOR, WELL[0], 2.4)
solid(-INNER, INNER, FLOOR - 0.1, FLOOR, AFT_WELL[1], WELL[0])
solid(AFT_WAY[1], INNER, FLOOR - 0.1, FLOOR, -1.6, AFT_WELL[1])


def step(x0, x1, y, f0, f1, drop, skip):
    boat.box(x0, x1, y - drop, y - 0.03, f0 + 0.012, f1 - 0.012, 'mahogany', 0.003, 'b' + skip)
    boat.box(x0, x1, y - 0.032, y, f0, f1, 'mahogany', 0.009, skip)
    for k in range(3):
        g = f0 + (f1 - f0) * (0.3 + 0.2 * k)
        boat.box(x0 + 0.05, x1 - 0.05, y - 0.002, y + 0.002, g - 0.007, g + 0.007, 'black', 0.001, 'b')


for i in range(4):
    f0, y = WELL[0] + i * 0.275, FLOOR - 0.22 * (i + 1)
    step(WAY[0], INNER, y, f0 - 0.01, f0 + 0.285, 0.22, 'lr')
    solid(WAY[0], INNER, y - 0.5, y, f0, f0 + 0.3)
for i in range(3):
    f1, y = AFT_WELL[1] - i * 0.333, FLOOR - 0.2 * (i + 1)
    step(-INNER, AFT_WAY[1], y, f1 - 0.345, f1 + 0.01, 0.2, 'lr')
    solid(-INNER, AFT_WAY[1], y - 0.5, y, f1 - 0.35, f1)
for x, f0, f1 in ((WAY[0], WELL[0], 2.4), (AFT_WAY[1], *AFT_WELL)):  # sides of the wells
    boat.box(x - 0.02, x + 0.02, -0.75, FLOOR + 0.02, f0, f1, 'mahogany', 0.006)
boat.box(WAY[0] - 0.02, WAY[0] + 0.02, FLOOR, 1.22, WELL[0], 2.4, 'mahogany', 0.006)
boat.panelled((WAY[0] + 0.02, FLOOR, WELL[0]), AHEAD, UP, (1.05, 0.76), 2, 1, 'mahogany', 'honey')
boat.sweep([(WAY[0], FLOOR, WELL[0] - 0.012), (WAY[0], 1.17, WELL[0] - 0.012), (WAY[0], 1.225, WELL[0] + 0.03), (WAY[0], 1.235, WELL[0] + 0.12), (WAY[0], 1.235, 2.36)], rounded(0.062, 0.03, 0.012, 3), 'mahogany', up=X)
solid(WAY[0] - 0.03, WAY[0] + 0.03, FLOOR, 1.35, WELL[0], 2.4)
for side, f0, f1 in ((1, WELL[0], 2.4), (-1, *AFT_WELL)):
    x = side * INNER
    levels = [-0.75, -0.6, -0.52, -0.45, -0.38, -0.3, -0.2, FLOOR]
    for y0, y1 in zip(levels, levels[1:]):  # in steps, as the ship's side cuts the lowest corner
        boat.quad((x, y0, f0), (x, y0, f1), (x, y1, f1), (x, y1, f0), 'mahogany', (-side, 0, 0))
    solid(min(x, x + side * 0.05), max(x, x + side * 0.05), -0.8, FLOOR, f0, f1)
boat.quad((WAY[0], -0.75, WELL[0]), (INNER, -0.75, WELL[0]), (INNER, FLOOR, WELL[0]), (WAY[0], FLOOR, WELL[0]), 'mahogany', (0, 0, 1))
boat.quad((-INNER, -0.5, AFT_WELL[1]), (AFT_WAY[1], -0.5, AFT_WELL[1]), (AFT_WAY[1], FLOOR, AFT_WELL[1]), (-INNER, FLOOR, AFT_WELL[1]), 'mahogany', (0, 0, -1))
for x0, x1, f in ((WAY[0], INNER, WELL[0]), (-INNER, AFT_WAY[1], AFT_WELL[1])):  # brass along the edge of the floor
    boat.box(x0, x1, FLOOR - 0.012, FLOOR + 0.003, f - 0.012, f + 0.012, 'brass', 0.003)
# handholds beside the steps
for x, y0, y1, f, out in ((WAY[0] + 0.05, 0.66, 1.0, 2.449, 0.05), (AFT_WAY[1] + 0.055, 0.75, 1.15, -1.599, -0.05)):
    boat.tube(curve([(x, y0, f), (x, y0 + 0.02, f + out), (x, y1 - 0.02, f + out), (x, y1, f)], 5), 0.009, 'brass', 10)

# wainscot under the windows
boat.panelled((INNER, FLOOR + 0.0, 0.13), -AHEAD, UP, (1.1, 1.03), 3, [1, 0.42], 'mahogany', 'honey')
boat.panelled((-INNER, FLOOR + 0.0, -0.58), AHEAD, UP, (0.71, 1.03), 2, [1, 0.42], 'mahogany', 'honey')
boat.panelled((-INNER, FLOOR + 0.0, 0.97), AHEAD, UP, (0.95, 1.03), 2, [1, 0.42], 'mahogany', 'honey')
boat.panelled((INNER, FLOOR + 0.02, 2.36), -AHEAD, UP, (1.39, 1.01), 3, [1, 0.42], 'mahogany', 'honey')
boat.panelled((-INNER, FLOOR + 0.02, -1.55), AHEAD, UP, (0.95, 1.01), 2, [1, 0.42], 'mahogany', 'honey')

# ---------------------------------------------------------------- the helm

DASH = WAY[0] - 0.02
boat.box(-INNER, DASH, FLOOR + 0.06, 1.12, 1.945, 2.36, 'mahogany', 0.004, 'blft')
boat.box(-INNER, DASH, FLOOR, FLOOR + 0.07, 1.98, 2.36, 'dark', 0.004, 'blft')
boat.panelled((-INNER, FLOOR + 0.07, 1.945), X, UP, (DASH + INNER, 0.6), [1, 1.15, 1], 1, 'mahogany', 'honey', 0.06, 0.024)
for x in (-0.66, -0.16):
    boat.lathe((x, 0.9, 1.92), -AHEAD, [(0.008, 0), (0.008, 0.012), (0.015, 0.02), (0.014, 0.028), (0, 0.031)], 'brass', 14)
SLOPE = V(0, 0.24, 0.16).normalized()
FACE = V(0, 0.16, -0.24).normalized()
boat.block(V(-INNER, 1.12, 1.92) - FACE * 0.03, (X, SLOPE, FACE), (DASH + INNER, 0.2885, 0.03), 'honey', 0.006)
for k in range(5):  # planks on top, with dark seams
    f0 = 2.082 + k * 0.057
    boat.box(-INNER, DASH, 1.33, 1.36, f0, f0 + 0.054, 'mahogany', 0.003, 'l')
boat.box(-INNER, DASH, 1.325, 1.355, 2.08, 2.36, 'black', 0, 'lbaf')
boat.box(-INNER, DASH + 0.01, 1.352, 1.38, 2.34, 2.362, 'mahogany', 0.006)
boat.add([V(DASH, 1.12, 1.93), V(DASH, 1.12, 2.36), V(DASH, 1.35, 2.36), V(DASH, 1.35, 2.08)], [X] * 4, [(1.93, 1.12), (2.36, 1.12), (2.36, 1.35), (2.08, 1.35)], [(0, 1, 2, 3)], 'mahogany')
solid(-INNER, WAY[0], FLOOR, 1.36, 1.9, 2.36, name='helm')


def panel(x, along):
    """A place on the sloping panel of the helm."""
    return V(x, 1.12, 1.92) + SLOPE * along


def wheel(name, x, y, f, radius, fine=1.0):
    around, sides = round(40 * fine) // 2 * 2, max(5, round(10 * fine))
    p = part(name, (x, y, f)) if name else boat
    c = V(x, y, f)
    k = radius / 0.24
    p.ring(c, AHEAD, radius, 0, 'mahogany', around, section=rounded(0.042 * k, 0.028 * k, 0.010 * k, 3 if fine == 1 else 1))
    for s in (-1, 1):
        p.ring(c + AHEAD * 0.0142 * k * s, AHEAD, radius, 0, 'brass', around, section=rounded(0.012 * k, 0.0024 * k, 0.001, 1))
    p.lathe(c - AHEAD * 0.05 * k, AHEAD, [(0, 0), (0.02 * k, 0.001), (0.03 * k, 0.010 * k), (0.034 * k, 0.02 * k), (0.05 * k, 0.024 * k), (0.052 * k, 0.03 * k), (0.052 * k, 0.07 * k), (0.05 * k, 0.076 * k), (0.03 * k, 0.08 * k), (0.026 * k, 0.1 * k)], 'brass', 24)
    for i in range(8):
        a = 2 * math.pi * i / 8
        out = X * math.sin(a) + UP * math.cos(a)
        p.lathe(c, out, [(r * k, h * k) for r, h in ((0.009, 0.045), (0.0105, 0.06), (0.014, 0.068), (0.010, 0.078), (0.0085, 0.12), (0.0125, 0.165), (0.0095, 0.19), (0.013, 0.205), (0.013, 0.222))], 'mahogany', sides)
        p.lathe(c, out, [(r * k, h * k) for r, h in ((0.012, 0.258), (0.0095, 0.266), (0.0135, 0.275), (0.0095, 0.285), (0.0125, 0.31), (0.0155, 0.335), (0.0135, 0.36), (0.008, 0.375), (0.0, 0.378))], 'brass' if i == 0 else 'mahogany', sides)


wheel('part-wheel', -0.45, 1.24, 1.76, 0.24)
boat.lathe((-0.45, 1.24, 1.8), AHEAD, [(0.024, 0), (0.024, 0.13), (0.045, 0.14), (0.045, 0.17)], 'brass', 18)
wheel('part-wheel-out', -0.6, 2.62, -1.78, 0.22, 0.8)
boat.lathe((-0.6, 2.62, -1.74), AHEAD, [(0.02, 0), (0.02, 0.1), (0.04, 0.115), (0.04, 0.14)], 'brass', 18)
boat.box(-0.66, -0.54, 2.54, 2.7, -1.63, -1.6, 'gold', 0.01)
spot('helm', -0.45, FLOOR, 1.36, 0)


def knob(name, middle, axis, pieces):
    p = part(name, (middle.x, middle.z, middle.y))
    for outline, material in pieces:
        p.lathe(middle, axis, outline, material, 18)
    return p


collar = [(0.03, 0), (0.03, 0.006), (0.026, 0.011), (0.021, 0.012), (0.02, 0.006)]
knob('part-engine', panel(0.17, 0.09), FACE, [(collar, 'chrome'), ([(0.019, 0.004), (0.019, 0.026), (0.016, 0.030), (0, 0.031)], 'signal')])
knob('part-horn', panel(0.17, 0.2), FACE, [([(r * 0.86, h) for r, h in collar], 'chrome'), ([(0.016, 0.004), (0.016, 0.024), (0.013, 0.028), (0, 0.029)], 'black')])
for i, word in enumerate(('cabin', 'deck', 'nav', 'wiper')):
    p = panel(-0.97 + i * 0.09, 0.09)
    boat.lathe(p, FACE, [(0.024, 0), (0.024, 0.003), (0.021, 0.006), (0.012, 0.007), (0.01, 0.012), (0, 0.012)], 'chrome', 18)
    lever = part(f'part-switch-{word}', (p.x, p.z, p.y))
    lever.lathe(p, FACE - SLOPE * 0.4, [(0.0045, 0.006), (0.0055, 0.03), (0.0085, 0.046), (0.0075, 0.053), (0, 0.055)], 'chrome', 12)
boat.block(panel(-1.02, 0.03), (X, SLOPE, FACE), (0.36, 0.028, 0.0015), 'black', 0.0006, ('2-',))
boat.picture(panel(-1.02, 0.03) + FACE * 0.0017, X, SLOPE, 0.27, 0.028, (WORDS[0], WORDS[1] + 0.052, WORDS[0] + 0.297, WORDS[3]), 'decal')
boat.picture(panel(-0.75, 0.03) + FACE * 0.0017, X, SLOPE, 0.09, 0.028, (WORDS[0], WORDS[1] + 0.008, WORDS[0] + 0.099, WORDS[1] + 0.05), 'decal')


def gauge(x, along, r, where):
    p = panel(x, along)
    boat.lathe(p, FACE, [(r * 1.18, 0), (r * 1.18, 0.006), (r * 1.1, 0.013), (r * 1.0, 0.014), (r * 0.96, 0.008)], 'chrome', 28)
    face(boat, p + FACE * 0.0085, FACE, SLOPE, r * 0.97, where)
    glass.lathe(p, FACE, [(r * 0.99, 0.012), (r * 0.7, 0.0145), (0, 0.016)], 'glass', 20)
    return p


for x, word, where in ((-0.78, 'speed', SPEED), (-0.14, 'engine', REVS)):  # dials with needles
    p = gauge(x, 0.176, 0.05, where)
    needle = part(f'part-needle-{word}', (p.x, p.z, p.y))
    needle.sweep([p + FACE * 0.0105 - SLOPE * 0.012, p + FACE * 0.0105 + SLOPE * 0.04], rounded(0.005, 0.0012, 0.0004, 1), 'signal', up=FACE, sizes=[1, 0.35])
    needle.lathe(p + FACE * 0.009, FACE, [(0.006, 0), (0.005, 0.0035), (0, 0.004)], 'black', 12)
    if word == 'engine':  # the starboard engine has a needle of its own, just under the other
        needle = part('part-needle-engine-2', (p.x, p.z, p.y))
        needle.sweep([p + FACE * 0.0095 - SLOPE * 0.01, p + FACE * 0.0095 + SLOPE * 0.034], rounded(0.004, 0.0008, 0.0003, 1), 'brass', up=FACE, sizes=[1, 0.35])
for x, along, where in ((-0.95, 0.205, OIL), (-0.66, 0.225, HEAT), (-0.245, 0.235, AMPS), (-0.245, 0.09, FUEL)):
    gauge(x, along, 0.029, where)
for x, name in ((0.0, 'part-throttle'), (0.04, 'part-throttle-2')):  # one lever for each engine
    lever = part(name, (x, 1.33, 2.02))
    lever.sweep([(x, 1.33, 2.02), (x, 1.43, 2.02), (x, 1.5, 2.02)], rounded(0.007, 0.018, 0.003, 2), 'chrome', up=AHEAD, sizes=[1.2, 0.9, 0.7])
    lever.ball((x, 1.52, 2.02), 0.0175, 'signal', 18, 10)
    lever.lathe((x, 1.495, 2.02), UP, [(0.009, 0), (0.009, 0.01), (0.007, 0.012)], 'chrome', 14)
for x in (-0.012, 0.052):  # the engine controls: two cheeks and a drum
    boat.lathe((x - 0.011, 1.315, 2.02), X, [(0, 0), (0.062, 0), (0.066, 0.004), (0.066, 0.018), (0.062, 0.022), (0, 0.022)], 'chrome', 28)
boat.box(-0.012, 0.052, 1.27, 1.37, 1.985, 2.055, 'chrome', 0.004)
# the compass: a card that turns under a glass dome, in a brass bowl
c = V(-0.45, 1.36, 2.2)
boat.lathe(c, UP, [(0.112, 0), (0.112, 0.01), (0.1, 0.018), (0.094, 0.04), (0.098, 0.055), (0.098, 0.062), (0.088, 0.066), (0.086, 0.05), (0, 0.045)], 'brass', 32)
card = part('part-compass', (-0.45, 1.445, 2.2))
face(card, c + UP * 0.078, UP, AHEAD, 0.07, CARD)
card.lathe(c + UP * 0.062, UP, [(0.02, 0), (0.07, 0.0145), (0.0715, 0.0155)], 'black', 28)
card.lathe(c + UP * 0.078, UP, [(0.005, 0), (0.004, 0.006), (0, 0.009)], 'brass', 10)
boat.sweep([c + UP * 0.066 - AHEAD * 0.076, c + UP * 0.092 - AHEAD * 0.074], rounded(0.003, 0.002, 0.0008, 1), 'signal')
glass.ball((-0.45, 1.424, 2.2), 0.09, 'glass', 24, 8, low=0.0)

# ---------------------------------------------------------------- sofa, table, shelf with the radio

S0, S1 = AFT_WAY[1] + 0.03, INNER - 0.005
boat.panelled((S1, FLOOR, -1.02), -X, UP, (S1 - S0, 0.27), 4, 1, 'mahogany', 'honey', 0.045, 0.018)
boat.box(S0, S1, 0.70, 0.725, -1.55, -0.995, 'mahogany', 0.008)
third = (S1 - S0 - 0.01) / 2
for i in range(2):
    x0 = S0 + 0.005 + i * third
    boat.cushion((x0 + 0.002, 0.725, -0.985), (X, -AHEAD, UP), (third - 0.004, 0.56, 0.115), 'slate', 0.034, 0.02, (10, 8), seam='navy')
    buttons = [((c + 0.5 + (r % 2) * 0.5) / 5.0, (r + 0.6) / 3.2) for r in range(3) for c in range(5 - r % 2)]
    boat.cushion((x0 + third - 0.002, 0.82, -1.545), (-X, UP, (0, 0.12, 1)), (third - 0.004, 0.55, 0.115), 'slate', 0.04, 0.02, (24, 16), [(u, v, 0.05, 0.022) for u, v in buttons])
    m = Matrix((X, UP - AHEAD * 0.12, AHEAD))
    for u, v in buttons:
        p = V(x0 + third - 0.002, 0.82, -1.545) - X * (u * (third - 0.004)) + UP * (v * 0.55) + AHEAD * 0.108
        boat.ball(p, 0.011, 'navy', 8, 3, AHEAD, low=-0.2)
end = [(-1.55, FLOOR), (-1.55, 1.22), (-1.47, 1.225), (-1.4, 1.19), (-1.3, 1.1), (-1.18, 1.045), (-1.06, 1.03), (-0.995, 1.015), (-0.985, 0.98), (-0.985, FLOOR)]  # the arm at the end, sawn from a plank
for x, way in ((AFT_WAY[1] - 0.02, -1), (AFT_WAY[1] + 0.028, 1)):
    mid = V(x, 0.8, -1.3)
    ring = [V(x, y, f) for f, y in end]
    boat.add([mid, *ring], [X * way] * 11, [(p.y, p.z) for p in [mid, *ring]], [(0, i, i + 1) for i in range(1, 10)] + [(0, 10, 1)], 'mahogany')
boat.sweep([V(AFT_WAY[1] + 0.004, y, f) for f, y in end[1:]], rounded(0.062, 0.022, 0.009, 3), 'gold', up=UP)
solid(AFT_WAY[1] - 0.02, INNER, FLOOR, 0.86, -1.55, -1.0)
solid(AFT_WAY[1] - 0.03, AFT_WAY[1] + 0.03, FLOOR, 1.12, -1.55, AFT_WELL[1])
boat.box(AFT_WAY[1] - 0.012, AFT_WAY[1] + 0.012, FLOOR, 1.0, -0.99, AFT_WELL[1], 'mahogany', 0.004)
boat.sweep([(AFT_WAY[1], 1.01, -0.99), (AFT_WAY[1], 1.01, AFT_WELL[1] - 0.05), (AFT_WAY[1], 0.98, AFT_WELL[1] + 0.012), (AFT_WAY[1], FLOOR, AFT_WELL[1] + 0.012)], rounded(0.05, 0.03, 0.012, 3), 'mahogany', up=X)
use('sofa', AFT_WAY[1] + 0.05, INNER, 0.6, 1.36, -1.55, -1.0)
spot('sofa', 0.35, 0.86, -1.24, 0)
spot('sofa-stand', -0.6, FLOOR, -0.3, 0)
tilt = lambda a: (X * math.cos(a) + UP * math.sin(a), UP * math.cos(a) - X * math.sin(a))  # noqa: E731


def cushion(name, middle, u, v, wide, tall, thick, cloth, where, cells=10):
    """A scatter cushion that can be picked up."""
    u, v = vec(u).normalized(), vec(v).normalized()
    v = (v - u * u.dot(v)).normalized()
    it = loose(name, middle, 26000 * wide * tall * thick, 'soft', ('box', middle, (wide * 0.43, tall * 0.43, thick * 0.4), (u, v, u.cross(v))))
    it.pillow(middle, u, v, wide, tall, thick, cloth, where, cells)


for i, (x, y, f, a, where, name) in enumerate(((0.79, 1.04, -1.31, 0.2, FLORAL, 'print'), (-0.14, 1.035, -1.31, -0.13, CURTAIN, 'print'), (0.02, 1.0, -1.23, 0.32, None, 'linen'))):
    u, v = tilt(a)
    cushion(f'cushion-{i + 1}', (x, y, f), -u, v - AHEAD * 0.33, 0.4, 0.38, 0.15, name, where)

boat.box(-0.24, 0.84, 1.135, 1.17, -0.88, -0.36, 'mahogany', 0.012)
boat.box(-0.17, 0.77, 1.09, 1.136, -0.65, -0.59, 'mahogany', 0.006)
for x in (-0.05, 0.65):  # a foot, a sawn post and a head at each end
    boat.box(x - 0.03, x + 0.03, FLOOR, FLOOR + 0.055, -0.84, -0.40, 'mahogany', 0.014, 'b')
    boat.box(x - 0.026, x + 0.026, 1.085, 1.136, -0.82, -0.42, 'mahogany', 0.012)
    boat.sweep([(x, FLOOR + 0.05, -0.62), (x, 0.58, -0.62), (x, 0.72, -0.62), (x, 0.85, -0.62), (x, 1.0, -0.62), (x, 1.09, -0.62)], rounded(0.036, 0.17, 0.008, 3), 'mahogany', up=AHEAD, sizes=[1.15, 0.9, 0.72, 0.72, 0.9, 1.1])
boat.box(-0.02, 0.62, FLOOR + 0.13, FLOOR + 0.19, -0.632, -0.608, 'mahogany', 0.005)
solid(-0.24, 0.84, FLOOR, 1.17, -0.88, -0.36)
use('table', -0.24, 0.84, 1.13, 1.18, -0.88, -0.36)
# a bowl, a book lying open and a magazine on the table
walls = []
for k in range(8):  # what holds the fruit in: a floor and eight sloping sides
    a = 2 * math.pi * k / 8
    out, side = V(math.cos(a), 0, math.sin(a)), V(-math.sin(a), 0, math.cos(a))
    slope = (out * 0.048 + UP * 0.052).normalized()
    walls.append(('box', V(0.44, 1.206, -0.66) + out * 0.081, (0.036, 0.0035, 0.034), (slope, side.cross(slope), side)))
bowl_ = loose('bowl', (0.44, 1.19, -0.66), 420, 'china', ('round', (0.44, 1.177, -0.66), UP, 0.052, 0.007), *walls)
bowl_.lathe((0.44, 1.17, -0.66), UP, [(0.04, 0), (0.042, 0.006), (0.05, 0.012), (0.085, 0.035), (0.106, 0.062), (0.108, 0.064), (0.103, 0.062), (0.08, 0.036), (0.045, 0.016), (0, 0.013)], 'glazed', 36)
for k, (x, f, r) in enumerate(((0.425, -0.68, 0.031), (0.47, -0.645, 0.03), (0.428, -0.625, 0.029), (0.45, -0.665, 0.03))):
    q = V(x, 1.17 + (0.045 if k < 3 else 0.088), f)
    a = Vector((math.sin(k * 2.0), math.cos(k * 2.0), 0.3))
    loose(f'lemon-{k + 1}', q, 110, 'fruit', ('ball', q, r * 1.04)).lathe(q - a.normalized() * r * 1.25, a, [(0, 0), (0.005, 0.001), (0.008, 0.005)] + [(max(0.01, r * math.sin(t)), r * (1.24 - 1.1 * math.cos(t))) for t in (math.pi * j / 12 for j in range(1, 12))] + [(0.006, r * 2.42), (0.004, r * 2.5), (0, r * 2.52)], 'lemon', 26)
a = 0.03
u, v = V(math.cos(a), 0, math.sin(a)), V(-math.sin(a), 0, math.cos(a))
q = V(0.615, 1.172, -0.876) + u * 0.1 + v * 0.135
paper = loose('magazine', q, 180, 'paper', ('box', q, (0.1, 0.0035, 0.135), (u, UP, v)))
paper.block(V(0.615, 1.17, -0.876), (u, UP, v), (0.2, 0.004, 0.27), 'glazed', 0.0015)
paper.picture(V(0.615, 1.1743, -0.876), u, v, 0.2, 0.27, COVER)

# a tray for playing cards on one's lap: at sea they would slide off a table. The page lays the cards (pastimes/shared/patience.ts)
TRAY = (0.0, 1.17, -0.62)  # the middle of its underside
tw, tl = 0.46, 0.34
edges = [('box', V(TRAY[0] + s * (tw / 2 - 0.006), 1.181, TRAY[2]), (0.006, 0.011, tl / 2), (X, UP, AHEAD)) for s in (-1, 1)]
edges += [('box', V(TRAY[0], 1.181, TRAY[2] + s * (tl / 2 - 0.006)), (tw / 2, 0.011, 0.006), (X, UP, AHEAD)) for s in (-1, 1)]
tray = loose('tray', (TRAY[0], 1.177, TRAY[2]), 620, 'wood', ('box', V(TRAY[0], 1.1735, TRAY[2]), (tw / 2, 0.0035, tl / 2), (X, UP, AHEAD)), *edges)
tray.box(TRAY[0] - tw / 2 + 0.004, TRAY[0] + tw / 2 - 0.004, 1.17, 1.1765, TRAY[2] - tl / 2 + 0.004, TRAY[2] + tl / 2 - 0.004, 'mahogany', 0.002)
tray.quad((TRAY[0] - tw / 2 + 0.008, 1.1772, TRAY[2] - tl / 2 + 0.008), (TRAY[0] + tw / 2 - 0.008, 1.1772, TRAY[2] - tl / 2 + 0.008), (TRAY[0] + tw / 2 - 0.008, 1.1772, TRAY[2] + tl / 2 - 0.008), (TRAY[0] - tw / 2 + 0.008, 1.1772, TRAY[2] + tl / 2 - 0.008), 'baize', (0, 1, 0))
for s in (-1, 1):
    x = TRAY[0] + s * (tw / 2 - 0.006)
    tray.box(x - 0.006, x + 0.006, 1.17, 1.192, TRAY[2] - tl / 2, TRAY[2] + tl / 2, 'gold', 0.003)
    f = TRAY[2] + s * (tl / 2 - 0.006)
    tray.box(TRAY[0] - tw / 2 + 0.0115, TRAY[0] + tw / 2 - 0.0115, 1.17, 1.1915, f - 0.006, f + 0.006, 'gold', 0.003)

# a small wireless speaker, with a loop to carry it by
q, a = V(0.725, 1.2065, -0.47), 0.3
u, v = V(math.cos(a), 0, math.sin(a)), V(-math.sin(a), 0, math.cos(a))
speaker = loose('speaker', q, 560, 'rubber', ('box', q, (0.087, 0.0365, 0.033), (u, UP, v)))
speaker.sweep([q - u * 0.08, q + u * 0.08], rounded(0.064, 0.071, 0.026, 5), 'slate', up=UP, caps=False)
for s in (-1, 1):
    ends = [q + u * s * (0.074 + d) for d in (0, 0.004, 0.0105, 0.013)]
    speaker.sweep(ends, rounded(0.066, 0.073, 0.027, 5), 'black', up=UP, sizes=[0.985, 1, 1, 0.93])
    speaker.lathe(q + u * s * 0.0868, u * s, [(0.022, 0), (0.0235, 0.0012), (0.021, 0.0006), (0, 0.0002)], 'steel', 24)
for k in (-1, 0, 1):
    speaker.lathe(q + u * (0.022 * k) + UP * 0.0352, UP, [(0.0068, 0), (0.0068, 0.0009), (0.006, 0.0014), (0, 0.0014)], 'black', 16)
loop = [q + u * 0.08 + v * 0.02 + UP * 0.02, q + u * 0.1 + v * 0.026 + UP * 0.012, q + u * 0.112 + v * 0.012 - UP * 0.012, q + u * 0.1 - v * 0.006 - UP * 0.018, q + u * 0.084 - v * 0.004 - UP * 0.002]
speaker.tube(curve(loop, 5), 0.0021, 'signal-cloth', 6)

boat.box(S0 - 0.01, INNER, 1.405, 1.425, -1.55, -1.375, 'mahogany', 0.006)
boat.box(S0 - 0.01, INNER, 1.425, 1.45, -1.386, -1.372, 'mahogany', 0.005)  # a low edge so that nothing slides off
for x in (S0 + 0.06, 0.36, INNER - 0.05):
    boat.sweep([(x, 1.376, -1.545), (x, 1.38, -1.5), (x, 1.4, -1.42)], rounded(0.018, 0.02, 0.006, 2), 'mahogany', up=X)
use('shelf', AFT_WAY[1] + 0.02, INNER, 1.42, 1.46, -1.55, -1.38)
RADIO = 0.62
R0 = 1.425
boat.block((RADIO - 0.17, R0, -1.548), (X, UP, AHEAD), (0.34, 0.225, 0.13), 'honey', 0.018, grain=0)
boat.block((RADIO - 0.155, R0 + 0.017, -1.4185), (X, UP, AHEAD), (0.31, 0.19, 0.004), 'brass', 0.0015)
boat.picture((RADIO + 0.15, R0 + 0.022, -1.4130), -X, UP, 0.3, 0.18, RADIO_FACE, 'print')
DIAL = (RADIO_FACE[0] + 15 / 1024, RADIO_FACE[3] - 85 / 1024, RADIO_FACE[0] + 305 / 1024, RADIO_FACE[3] - 15 / 1024)
boat.picture((RADIO + 0.15 - 0.3 * 15 / 320, R0 + 0.022 + 0.18 * 107 / 192, -1.4126), -X, UP, 0.3 * 290 / 320, 0.18 * 70 / 192, DIAL, 'dial-radio')
boat.tube(curve([(RADIO + s * x, R0 + y, -1.485) for s, x, y in ((-1, 0.1, 0.22), (-1, 0.099, 0.236), (-1, 0.09, 0.248), (-1, 0.074, 0.252), (0, 0, 0.254), (1, 0.074, 0.252), (1, 0.09, 0.248), (1, 0.099, 0.236), (1, 0.1, 0.22))], 3), 0.0055, 'brass', 8)
knurl = [(0.0, 0), (0.0145, 0), (0.0155, 0.003), (0.0155, 0.017), (0.0135, 0.02), (0, 0.02)]
knob('part-radio', V(RADIO, 1.464, -1.414), AHEAD, [([(r * 0.62, h * 0.9) for r, h in knurl], 'brass')])
for word, x in (('volume', RADIO + 0.11), ('tuner', RADIO - 0.11)):
    dial = knob(f'part-{word}', V(x, 1.501, -1.414), AHEAD, [([(r * 1.55, h * 1.35) for r, h in knurl], 'brass')])
    dial.box(x - 0.0015, x + 0.0015, 1.508, 1.522, -1.388, -1.386, 'black', 0.0005)
# books beside it, leaning on the wall
shelf_books = [(-0.36 + 0.034 * i, 0.15 + 0.02 * ((i * 7) % 4), 0.024 + 0.004 * ((i * 5) % 3)) for i in range(9)]


def books(row, place, along, out, tops, first=0):
    """Books in a row: cloth covers with a printed back. `tops` is a list of height, thickness, depth."""
    along, out = vec_(along), vec_(out)
    x = 0.0
    for i, (tall, thick, deep) in enumerate(tops):
        k = (first + i * 5) % 16
        lean = chance.uniform(-0.01, 0.015) * 0.1
        up = (UP + along * lean).normalized()
        side = (along - up * along.dot(up)).normalized()
        o = vec_(place) + along * x
        w = SPINES[2] - SPINES[0]
        where = (SPINES[0] + w * k / 16, SPINES[1], SPINES[0] + w * (k + 1) / 16, SPINES[3])
        middle = ((where[0] + where[2]) / 2, where[1] + 0.012)
        heart = o + out * (deep / 2) + side * (thick / 2) + up * (tall / 2)
        book = loose(f'book-{row}-{i + 1}', heart, 650000 * tall * thick * deep, 'book', ('box', heart, (thick / 2 - 0.0003, tall / 2, deep / 2), (side, up, out)))
        book.quad(o, o + out * deep, o + out * deep + side * thick, o + side * thick, 'print', -up, spot=[middle] * 4)
        book.quad(o, o + side * thick, o + side * thick + up * tall, o + up * tall, 'linen', -out)
        book.quad(o + out * deep, o + out * deep + side * thick, o + out * deep + side * thick + up * tall, o + out * deep + up * tall, 'print', out,
                  spot=[(where[0], where[1]), (where[2], where[1]), (where[2], where[3]), (where[0], where[3])])
        for s, sign in ((0.0, -1), (thick, 1)):
            book.quad(o + side * s, o + side * s + out * deep, o + side * s + out * deep + up * tall, o + side * s + up * tall, 'print', side * sign, spot=[middle] * 4)
        book.quad(o + side * 0.002 + up * (tall - 0.004), o + side * (thick - 0.002) + up * (tall - 0.004), o + side * (thick - 0.002) + out * (deep - 0.004) + up * (tall - 0.004), o + side * 0.002 + out * (deep - 0.004) + up * (tall - 0.004), 'linen', up)
        x += thick + 0.0015


vec_ = lambda p: p if isinstance(p, Vector) else V(*p)  # noqa: E731
books('shelf', (-0.36, 1.426, -1.545), X, AHEAD, [(t, w, 0.12) for _, t, w in shelf_books])


def clock(x, y, where, hands, f=-1.548):
    c = V(x, y, f)
    boat.lathe(c, AHEAD, [(0.105, 0), (0.105, 0.012), (0.098, 0.018)], 'honey', 36)
    boat.lathe(c, AHEAD, [(0.088, 0.012), (0.088, 0.034), (0.082, 0.042), (0.076, 0.042), (0.073, 0.03)], 'brass', 36)
    face(boat, c + AHEAD * 0.03, AHEAD, UP, 0.074, where)
    glass.lathe(c, AHEAD, [(0.075, 0.0405), (0.05, 0.045), (0, 0.047)], 'glass', 24)
    for word, long, wide, out in hands:
        hand = part(f'part-{word}', (x, y, -1.518 + out))
        p = c + AHEAD * (0.03 + out)
        hand.sweep([p - UP * 0.012, p + UP * long * 0.8, p + UP * long], rounded(wide * 2, 0.0008, 0.0003, 1), 'black', up=AHEAD, sizes=[1, 1.0, 0.3])
        hand.disc(p - AHEAD * 0.0005, AHEAD, 0.005, 0.0016, 'brass', 12)


clock(0.12, 0.44, BAROMETER, (), 2.4505)
barometer = V(0.12, 0.44, 2.4505) + AHEAD * 0.034
boat.sweep([barometer - X * 0.012 - UP * 0.01, barometer + X * 0.044 + UP * 0.036], rounded(0.004, 0.0008, 0.0003, 1), 'black', up=AHEAD, sizes=[1, 0.3])
clock(0, 2.25, CLOCK, (('hour', 0.042, 0.0035, 0.003), ('minute', 0.062, 0.0025, 0.0055)))
use('clock', -0.09, 0.09, 2.16, 2.34, -1.56, -1.5)

# lamps: a frosted dome in a chrome ring, as in the photographs


def dome(word, x, y, f):
    boat.lathe((x, y + 0.004, f), -UP, [(0.098, 0), (0.098, 0.012), (0.09, 0.022), (0.078, 0.03), (0.072, 0.03)], 'chrome', 32)
    boat.lathe((x, y + 0.004, f), -UP, [(0.074, 0.026), (0.062, 0.044), (0.034, 0.054), (0, 0.057)], 'lamp-cabin', 28)
    spot(f'lamp-{word}', x, y - 0.14, f)
    LIGHTS['cabin'].append((V(x, y - 0.085, f), 1.0))


dome('house', 0, roof_at(0) - 0.05, 0.12)
# a fire extinguisher beside the steps, and a pair of binoculars on the helm
e = V(0.408, FLOOR + 0.42, 1.42)
boat.lathe(e, UP, [(0, 0), (0.034, 0.002), (0.041, 0.012), (0.041, 0.2), (0.034, 0.225), (0.014, 0.24), (0.014, 0.255)], 'signal', 24)
boat.lathe(e + UP * 0.25, UP, [(0.018, 0), (0.018, 0.02), (0, 0.022)], 'black', 14)
boat.sweep([e + UP * 0.262 - AHEAD * 0.03, e + UP * 0.275 + AHEAD * 0.045], rounded(0.018, 0.008, 0.002, 1), 'black')
for y in (0.05, 0.17):
    boat.ring(e + UP * y, UP, 0.043, 0, 'chrome', 24, section=rounded(0.003, 0.014, 0.001, 1))
b = V(-0.86, 1.362, 2.22)
# a phone on top of the helm, its top pointing forward
q = V(-0.2, 1.36 + 0.0044, 2.21)
phone = loose('phone', q, 210, 'rubber', ('box', q, (0.0375, 0.0043, 0.0785), (X, UP, AHEAD)))
edge = lambda grow: rounded(0.075 * grow, 0.157 * grow, 0.0095, 4)  # noqa: E731
phone.sweep([q + UP * h for h in (-0.0042, -0.003, 0.0032, 0.0042)], edge(1), 'cobalt', up=AHEAD, sizes=[0.965, 1, 1, 0.985])
face_ = [q + UP * 0.0051 + X * x + AHEAD * y for x, y in rounded(0.0705, 0.1525, 0.0075, 5)]
where_ = lambda p: (SCREEN[0] + (SCREEN[2] - SCREEN[0]) * ((p - q).dot(X) / 0.0705 + 0.5), SCREEN[1] + (SCREEN[3] - SCREEN[1]) * ((p - q).dot(AHEAD) / 0.1525 + 0.5))  # noqa: E731
ring_ = [q + UP * 0.0051, *face_]
phone.add(ring_, [UP] * len(ring_), [where_(p) for p in ring_], [(0, 1 + i, 1 + (i + 1) % len(face_)) for i in range(len(face_))], 'screen')
for x, y, r in ((-0.022, 0.06, 0.0065), (-0.022, 0.042, 0.0065), (-0.006, 0.051, 0.0035)):  # the cameras on its back
    phone.lathe(q - UP * 0.0041 + X * x + AHEAD * y, -UP, [(r, 0), (r, 0.0006), (r * 0.85, 0.0009), (0, 0.0008)], 'black', 16)
glasses = loose('binoculars', b + UP * 0.058, 780, 'rubber', ('box', b + UP * 0.058, (0.062, 0.058, 0.027), (X, UP, AHEAD)))
for x in (-0.034, 0.034):
    glasses.lathe(b + X * x, UP, [(0, 0), (0.027, 0.0), (0.029, 0.004), (0.029, 0.035), (0.022, 0.05), (0.02, 0.085), (0.017, 0.09), (0.017, 0.115), (0.012, 0.118), (0, 0.112)], 'black', 18)
glasses.box(b.x - 0.03, b.x + 0.03, 1.41, 1.435, 2.212, 2.228, 'black', 0.004)
