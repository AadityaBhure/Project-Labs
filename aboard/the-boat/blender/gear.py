# What moves in the wind, and trimming what stands in the hull to its shape. Run by boat.py.

for i in range(HULL_ENDS, len(boat.points)):
    p = boat.points[i]
    if -5.44 < p.y < 6.03 and p.z < deck(at(p.y)) - 0.1:
        most = max(0.0, half_at(at(p.y), p.z) - 0.03)
        p.x = max(-most, min(most, p.x))
flag = part('part-flag', (-1.2, yd + 1.45, -7.04))
flag.sheet(lambda u, v: (-1.2 + 0.012 * math.sin(7 * u + 2 * v), yd + 1.06 + 0.42 * v - 0.03 * u, -7.05 - 0.62 * u), 18, 8, 'signal-cloth', True, X, (0.62, 0.42))
