# What moves in the wind, and trimming what stands in the hull to its shape. Run by boat.py.


def most_at(p, below=0.1):
    """How far out something may go here, or nothing where the hull does not hold it."""
    if -5.44 < p.y < 6.03 and p.z < deck(at(p.y)) - below:
        return max(0.0, half_at(at(p.y), p.z) - 0.03)
    return None


def in_strips(low, high):
    """Heights that cut a face into strips, so that its edge can follow the bend of the hull."""
    n = math.ceil((high - low) / 0.07)
    return [low + (high - low) * k / n for k in range(1, n)]


# Faces that reach through the hull are cut into strips first. Moving only their corners would leave gaps beside them.
over = {i for i in range(HULL_ENDS, len(boat.points)) if (m := most_at(boat.points[i])) is not None and abs(boat.points[i].x) > m + 0.004}
extra = {}
for number in range(len(boat.faces)):
    face = boat.faces[number]
    heights = [boat.points[i].z for i in face]
    if not over.intersection(face) or max(heights) - min(heights) < 0.1:
        continue
    pieces_, rest_ = [], [(boat.points[i], boat.ways[i], boat.spots[i]) for i in face]
    for y in in_strips(min(heights), max(heights)):
        under, above = [], []
        for a, b in zip(rest_, rest_[1:] + rest_[:1]):
            (under if a[0].z <= y else above).append(a)
            if (a[0].z <= y) != (b[0].z <= y):
                k = (y - a[0].z) / (b[0].z - a[0].z)
                cut = (a[0].lerp(b[0], k), a[1].lerp(b[1], k), tuple(c + (d - c) * k for c, d in zip(a[2], b[2])))
                under.append(cut)
                above.append(cut)
        pieces_.append(under)
        rest_ = above
    extra.setdefault(boat.piece_of(face[0]), []).append((number, [q for q in (*pieces_, rest_) if len(q) > 2]))
gone, whole_ = set(), len(boat.points)
for cut_up in extra.values():
    boat.pieces.append(len(boat.points))
    for number, rings_ in cut_up:
        gone.add(number)
        for ring_of in rings_:
            first = len(boat.points)
            boat.points += [p.copy() for p, _, _ in ring_of]
            boat.ways += [w.normalized() for _, w, _ in ring_of]
            boat.spots += [s for _, _, s in ring_of]
            for k in range(1, len(ring_of) - 1):
                boat.faces.append((first, first + k, first + k + 1))
                boat.names.append(boat.names[number])
boat.faces = [f for i, f in enumerate(boat.faces) if i not in gone]
boat.names = [n for i, n in enumerate(boat.names) if i not in gone]
for i in range(HULL_ENDS, len(boat.points)):
    p = boat.points[i]
    if (most := most_at(p, 0.1 if i < whole_ else 0.002)) is not None:
        p.x = max(-most, min(most, p.x))
flag = part('part-flag', (-1.2, yd + 1.45, -7.04))
flag.sheet(lambda u, v: (-1.2 + 0.012 * math.sin(7 * u + 2 * v), yd + 1.06 + 0.42 * v - 0.03 * u, -7.05 - 0.62 * u), 18, 8, 'signal-cloth', True, X, (0.62, 0.42))
