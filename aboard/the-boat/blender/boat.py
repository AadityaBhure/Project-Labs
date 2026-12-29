"""
Builds the detailed boat in Blender, works out its soft light, and exports it for the page.

    blender --background --factory-startup --python aboard/the-boat/blender/boat.py -- [quick]

It writes ../shared/boat-*.bin, the shape, and ../shared/light/*.webp, how much light from the sky and from
the lamps reaches every place. `quick` makes a rough version of the light in much less time.

Everything a person can stand on, bump into or use is where it is in the simple boat of Walking on deck, so
the same walking and the same things work on both. The names mean the same as there:
  part-*    moves or can be used; its origin is what it turns around
  loose-*   can be picked up and falls about; made with loose(), which says what it weighs and its rough shape
  solid-*   a box that stops a person, or carries them; not drawn
  use-*     a box to aim at, for things that are not parts, such as seats
  spot-*    a place to stand, sit or put a lamp
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
from kit import AHEAD, UP, V, X, Shape, chance, circle, curve, rounded, vec  # noqa: E402

LENGTH, BEAM = 14.0, 3.4

# ---------------------------------------------------------------- the hull; the same numbers are in walking-on-deck/shared/hull.ts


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
    """Half width at a height: a smooth line through the same places as the simple boat's straight ones."""
    k, w = keel(s), half(s)
    p = [(k, 0.06 * w), (0.75 * k, 0.55 * w), (0.35 * k, 0.86 * w), (0.05, 0.97 * w), (0.22, w), (deck(s), deck_half(s))]
    if y <= k:
        return p[0][1]
    if y >= deck(s):
        return p[-1][1]
    d = [(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(p, p[1:])]
    m = [d[0]] + [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])] + [d[-1]]
    for i in range(5):
        (y0, w0), (y1, w1) = p[i], p[i + 1]
        if y <= y1:
            h = y1 - y0
            t = (y - y0) / h
            return (w0 * (1 + 2 * t) * (1 - t) ** 2 + m[i] * h * t * (1 - t) ** 2 + w1 * t * t * (3 - 2 * t) + m[i + 1] * h * t * t * (t - 1))


def at(f):
    return f / (LENGTH / 2)


CROWN = 0.03


def deck_y(x, f):
    """Decks are a little higher in the middle, so that water runs off."""
    s = at(f)
    return deck(s) - CROWN * min(1.0, abs(x) / max(0.2, deck_half(s))) ** 2


# ---------------------------------------------------------------- materials

# layer of the pictures, tint over it, metal, share of its roughness, varnish on top, relief, metres it covers across and along
WOOD, TEAK, SOLE, CLOTH, PAINT, BOARDS, METAL, ROPE, DECAL = range(9)
LAYERS = ['mahogany', 'deck', 'sole', 'cloth', 'paint', 'boards', 'metal', 'rope', 'decal']
MEAN = [(0.30, 0.098, 0.031), (0.27, 0.235, 0.2), (0.30, 0.135, 0.055), (0.72,) * 3, (0.86,) * 3, (0.82,) * 3, (0.88,) * 3, (0.55,) * 3, (0.45, 0.42, 0.36)]
MATERIALS = {
    'mahogany': (WOOD, (0.86, 0.80, 0.80), 0, 1, 1, 0.5, 0.62, 1.0),
    'gold': (WOOD, (1.36, 1.36, 1.10), 0, 1, 1, 0.5, 0.62, 1.0),
    'honey': (WOOD, (1.30, 1.32, 1.12), 0, 1, 1, 0.5, 0.62, 1.0),
    'dark': (WOOD, (0.5, 0.42, 0.42), 0, 1.3, 1, 0.5, 0.62, 1.0),
    'teak': (TEAK, (1, 1, 1), 0, 1, 0, 1, 0.5, 1.0),
    'slats': (TEAK, (1.05, 0.95, 0.82), 0, 1, 0, 0.4, 0.5, 1.0),
    'sole': (SOLE, (1, 1, 1), 0, 1, 0.8, 1, 0.544, 1.0),
    'cream': (PAINT, (0.88, 0.83, 0.70), 0, 0.75, 0.35, 0.35, 0.9, 0.9),
    'blue': (PAINT, (0.016, 0.075, 0.42), 0, 0.8, 0.3, 0.35, 0.9, 0.9),
    'red': (PAINT, (0.24, 0.03, 0.025), 0, 2.2, 0, 0.5, 0.9, 0.9),
    'white': (PAINT, (0.90, 0.89, 0.85), 0, 1, 0.3, 1, 0.6, 0.6),
    'roof': (PAINT, (0.88, 0.88, 0.85), 0, 2.3, 0, 1.6, 0.25, 0.25),
    'boards': (BOARDS, (0.92, 0.86, 0.72), 0, 1.1, 0.25, 1, 0.8, 1.2),
    'navy': (CLOTH, (0.075, 0.115, 0.235), 0, 1, 0, 1, 0.27, 0.27),
    'slate': (CLOTH, (0.105, 0.125, 0.185), 0, 1, 0, 1, 0.27, 0.27),
    'linen': (CLOTH, (1.12, 1.08, 1.0), 0, 1, 0, 0.8, 0.27, 0.27),
    'baize': (CLOTH, (0.018, 0.105, 0.062), 0, 1, 0, 0.8, 0.2, 0.2),
    'canvas': (CLOTH, (0.80, 0.62, 0.40), 0, 1, 0, 1.2, 0.2, 0.2),
    'signal-cloth': (CLOTH, (0.86, 0.03, 0.025), 0, 1, 0, 1, 0.2, 0.2),
    'chrome': (METAL, (0.72, 0.73, 0.75), 1, 0.35, 0, 1, 0.3, 0.3),
    'steel': (METAL, (0.60, 0.60, 0.61), 1, 1, 0, 0.35, 0.3, 0.3),
    'brass': (METAL, (0.92, 0.66, 0.30), 1, 0.7, 0, 1, 0.3, 0.3),
    'black': (PAINT, (0.018, 0.018, 0.02), 0, 1, 0, 1, 0.3, 0.3),
    'glazed': (PAINT, (0.98, 0.98, 0.95), 0, 0.3, 0.6, 0.3, 0.6, 0.6),
    'cobalt': (PAINT, (0.02, 0.05, 0.22), 0, 0.3, 0.6, 0.3, 0.6, 0.6),
    'signal': (PAINT, (0.62, 0.025, 0.015), 0, 0.6, 0.5, 0.5, 0.6, 0.6),
    'bottle': (PAINT, (0.02, 0.09, 0.03), 0, 0.15, 1, 0.1, 0.6, 0.6),
    'amber': (PAINT, (0.16, 0.05, 0.01), 0, 0.15, 1, 0.1, 0.6, 0.6),
    'lemon': (PAINT, (0.85, 0.60, 0.05), 0, 1.4, 0, 2.5, 0.12, 0.12),
    'drink': (PAINT, (0.85, 0.85, 0.8), 0, 0.2, 0.5, 0, 0.6, 0.6),
    'rope': (ROPE, (1.05, 0.98, 0.84), 0, 1, 0, 1, 0.05, 0.1),
    'rope-navy': (ROPE, (0.05, 0.07, 0.15), 0, 1, 0, 1, 0.05, 0.1),
    'decal': (DECAL, (1, 1, 1), 0, 1, 0, 0, 1, 1),
    'dial': (DECAL, (1, 1, 1), 0, 0.12, 0.5, 0, 1, 1),
    'print': (DECAL, (1, 1, 1), 0, 1.6, 0, 0, 1, 1),
    'dial-radio': (DECAL, (1, 1, 1), 0, 0.12, 0.4, 0, 1, 1),
    'screen': (DECAL, (1, 1, 1), 0, 0.1, 0.25, 0, 1, 1),
    'tv': (PAINT, (0.012, 0.012, 0.014), 0, 0.16, 0.5, 0, 0.6, 0.6),
    'lamp-cabin': (PAINT, (1.0, 0.9, 0.78), 0, 0.6, 0, 0, 0.6, 0.6),
    'lamp-deck': (PAINT, (1.0, 0.95, 0.88), 0, 0.6, 0, 0, 0.6, 0.6),
    'lamp-port': (PAINT, (0.6, 0.05, 0.03), 0, 0.2, 1, 0, 0.6, 0.6),
    'lamp-starboard': (PAINT, (0.03, 0.45, 0.14), 0, 0.2, 1, 0, 0.6, 0.6),
    'lamp-white': (PAINT, (1.0, 1.0, 0.95), 0, 0.2, 1, 0, 0.6, 0.6),
    'glass': (PAINT, (1, 1, 1), 0, 1, 0, 0, 1, 1),
}


def picture(x, y, w, h):
    """A part of decal.svg, 1024 wide, as left, bottom, right, top from 0 to 1."""
    return (x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024)


CLOCK, BAROMETER, CARD, SPEED = (picture(256 * i, 0, 256, 256) for i in range(4))
REVS, OIL, HEAT, AMPS, FUEL = (picture(192 * i, 256, 192, 192) for i in range(5))
CHART, RADIO_FACE, SEASCAPE, SPINES = picture(0, 448, 512, 384), picture(512, 448, 320, 192), picture(832, 448, 192, 144), picture(512, 640, 512, 192)
FLORAL, CURTAIN, BLANKET, COVER = picture(0, 832, 192, 192), picture(192, 832, 192, 192), picture(384, 832, 192, 192), picture(576, 832, 144, 192)
SCREEN = picture(960, 256, 64, 137)
LABEL, WORDS, PAGES = picture(720, 832, 144, 96), picture(720, 928, 304, 96), picture(864, 832, 160, 96)

# ---------------------------------------------------------------- boxes and places that are not drawn


def empty(name, x, y, f, size=(1, 1, 1), turn=0.0, **more):
    thing = bpy.data.objects.new(name, None)
    thing.empty_display_type = 'CUBE'
    thing.location = V(x, y, f)
    thing.scale = (size[0], size[2], size[1])
    thing.rotation_euler = (0, 0, turn)
    for key, value in more.items():
        thing[key] = value
    bpy.context.collection.objects.link(thing)


count = 0


def solid(x0, x1, y0, y1, f0, f1, name='', turn=0.0, **more):
    global count
    count += 1
    empty(f'solid-{name or count}', (x0 + x1) / 2, (y0 + y1) / 2, (f0 + f1) / 2, ((x1 - x0) / 2, (y1 - y0) / 2, (f1 - f0) / 2), turn, **more)


def use(name, x0, x1, y0, y1, f0, f1):
    empty(f'use-{name}', (x0 + x1) / 2, (y0 + y1) / 2, (f0 + f1) / 2, ((x1 - x0) / 2, (y1 - y0) / 2, (f1 - f0) / 2))


def spot(name, x, y, f, way=0.0):
    empty(f'spot-{name}', x, y, f, (0.1, 0.1, 0.1), math.radians(way))


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
boat = Shape('boat')
glass = Shape('glass')
parts = []


def part(name, origin):
    parts.append(Shape(name, origin))
    return parts[-1]


def loose(name, origin, grams, feel, *pieces):
    """
    Something that nothing holds in its place. Its pieces are stand-ins to bump into things with:
    ('box', middle, half sizes, three axes), ('round', middle, axis, radius, half length) or ('ball', middle, radius).
    """
    shape = part('loose-' + name, origin)
    shape.body = weighs(grams, feel, *pieces)
    return shape


def weighs(grams, feel, *pieces):
    return {'mass': grams / 1000, 'feel': feel, 'pieces': pieces}


for piece in ('hull', 'deck', 'house', 'below', 'gear', 'apart'):
    exec(compile(open(os.path.join(HERE, piece + '.py'), encoding='utf8').read(), piece + '.py', 'exec'))
exec(compile(open(os.path.join(HERE, 'export.py'), encoding='utf8').read(), 'export.py', 'exec'))
