# Works out which blocks of the boat can be seen from where, so that the page need not draw the others. Run by write.py.
#
# The space on and in the boat is cut into cubes. From points in each cube, rays are sent to places on every block; a
# block that one of them reaches is seen from there. Doors and panes stop no ray, and each cube also gets what its
# neighbours see, so that nothing goes missing at an edge.

import random

CUBE = 0.7
LOW, MANY = (-2.1, 0.0, -7.7), (6, 7, 22)  # right, up and back
luck = random.Random(5)
whole = next(t for t in lit if t.name == 'boat')
shell = BVHTree.FromPolygons([v.co.copy() for v in whole.data.vertices], [list(p.vertices) for p in whole.data.polygons], epsilon=0)
targets = []
for cell in sold[[s['name'] for s in sold].index('boat')]['cells']:
    aims = []
    for _ in range(90):
        i = cell['first'] + 3 * luck.randrange(cell['count'] // 3)
        a, b, c = (Vector((columns['x'][k], -columns['z'][k], columns['y'][k])) / 4000 for k in order[i:i + 3])
        s, r = sorted((luck.random(), luck.random()))
        aims.append(a * s + b * (r - s) + c * (1 - r))
    targets.append(aims)
masks = {}
for x in range(MANY[0]):
    for y in range(MANY[1]):
        for z in range(MANY[2]):
            eyes = []
            for _ in range(8):
                p = [LOW[a] + CUBE * (k + luck.random()) for a, k in enumerate((x, y, z))]
                eyes.append(Vector((p[0], -p[2], p[1])))
            seen = 0
            for i, aims in enumerate(targets):
                for k, aim in enumerate(aims):
                    eye = eyes[k % 8]
                    way = aim - eye
                    far = way.length
                    if far < 0.02 or (hit := shell.ray_cast(eye, way / far, far - 0.01))[0] is None or (aim - hit[0]).length < 0.02:
                        seen |= 1 << i
                        break
            masks[x, y, z] = seen
sight = {'low': LOW, 'cube': CUBE, 'many': MANY, 'seen': []}
for x in range(MANY[0]):
    for y in range(MANY[1]):
        for z in range(MANY[2]):
            seen = 0
            for d in ((0, 0, 0), (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
                seen |= masks.get((x + d[0], y + d[1], z + d[2]), 0)
            sight['seen'].append(f'{seen:x}')
of = [bin(int(s, 16)).count('1') for s in sight['seen']]
say(len(targets), 'blocks;', round(sum(of) / len(of)), 'seen from a place on average')
for t_, small_ in ((sum(c['count'] for c in sold[0]['cells'] if c['small'] == k) // 3, k) for k in (True, False)):
    say(t_, 'triangles in small things' if small_ else 'in the rest')
