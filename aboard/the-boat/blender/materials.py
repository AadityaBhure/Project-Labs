"""
Makes the boat's materials: small pictures of wood, cloth, paint, metal and rope that repeat without a seam.

    blender --background --factory-startup --python aboard/the-boat/blender/materials.py -- FOLDER

FOLDER holds the nine files from Poly Haven named in THIRD_PARTY_NOTICES.md. For each material it writes two
pictures into ../shared/materials: NAME.webp, the colour, and NAME-relief.webp, which has the slope of the
surface in red and green and how rough it is in blue.
"""

import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FROM = sys.argv[sys.argv.index('--') + 1]
TO = os.path.join(HERE, '..', 'shared', 'materials')
os.makedirs(TO, exist_ok=True)
N = 1024
rng = np.random.default_rng(1948)


def load(name):
    """Rows from the bottom up, values as stored in the file."""
    image = bpy.data.images.load(os.path.join(FROM, name + '.jpg'))
    image.colorspace_settings.name = 'Non-Color'
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[..., :3].copy()


def save(name, px, quality):
    image = bpy.data.images.new(name, px.shape[1], px.shape[0], alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    full = np.ones((*px.shape[:2], 4), np.float32)
    full[..., :3] = np.clip(px, 0, 1)
    image.pixels.foreach_set(full.ravel())
    image.file_format = 'WEBP'
    path = os.path.join(TO, name + '.webp')
    image.save(filepath=path, quality=quality)
    print(f'MATERIAL {name} {os.path.getsize(path) / 1000:.0f} kB, average {px.reshape(-1, 3).mean(0).round(3)}')


linear = lambda c: np.where(c < 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)  # noqa: E731
stored = lambda c: np.where(c < 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)  # noqa: E731


def half(px):
    return (px[::2, ::2] + px[1::2, ::2] + px[::2, 1::2] + px[1::2, 1::2]) / 4


def cloud(across, along, seed=0):
    """Soft noise that repeats, with about this many blobs each way; spread about 1 around 0."""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((N, N)))
    x, y = np.fft.fftfreq(N, 1 / N)[None, :], np.fft.fftfreq(N, 1 / N)[:, None]
    f *= np.exp(-((x / across) ** 2 + (y / along) ** 2) / 2)
    out = np.real(np.fft.ifft2(f))
    return ((out - out.mean()) / out.std()).astype(np.float32)


def slopes(height, scale):
    """Red and green for a height map; `scale` is pixels a unit of height is worth."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5 * scale
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5 * scale
    long = np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([0.5 - 0.5 * dx / long, 0.5 - 0.5 * dy / long], -1)


def pack(slope, rough):
    return np.dstack([slope, np.broadcast_to(rough, slope.shape[:2])])


def graded(px, average, contrast=1.0, colour=1.0):
    """The same picture around another average colour (linear), with its contrast kept or changed."""
    c = linear(px)
    mean = c.reshape(-1, 3).mean(0)
    grey = c.mean(-1, keepdims=True) / mean.mean()
    ratio = c / mean
    ratio = grey + (ratio - grey) * colour
    return stored(np.array(average) * np.maximum(ratio, 0.02) ** contrast)


def upright(px, slope=False):
    """Turns a picture so that its grain runs up; slopes turn with it."""
    out = np.rot90(px).copy()
    if slope:
        out[..., 0], out[..., 1] = 1 - np.rot90(px)[..., 1], np.rot90(px)[..., 0]
    return out


def grain_way(px):
    g = px.mean(-1)
    return 'up' if np.abs(np.diff(g, axis=1)).mean() > np.abs(np.diff(g, axis=0)).mean() else 'across'


# ---------------------------------------------------------------- mahogany, from sapele

d, n, r = (load(f'sapele_veneer_02_{k}_2k') for k in ('diff', 'nor_gl', 'rough'))
print('GRAIN sapele', grain_way(d))
if grain_way(d) == 'across':
    d, n, r = upright(d), upright(n, True), upright(r)
wood, wood_n, wood_r = d, n, r
# Under varnish the plain veneer comes alive: broad ribbons that catch the light, and dark pores.
ribbon = cloud(26, 1.6, 41) * 0.55 + cloud(80, 3, 42) * 0.45
pores = np.clip(cloud(500, 26, 43) - 1.1, 0, 2)
fine = cloud(330, 5, 44)
shape = linear(graded(half(d), (0.30, 0.098, 0.031), 3.0, 1.15))
shape = shape * np.exp(ribbon[..., None] * np.array([0.13, 0.17, 0.2]) + fine[..., None] * 0.06 - pores[..., None] * 0.3)
save('mahogany', stored(shape), 90)
save('mahogany-relief', pack(np.clip(slopes(-pores * 0.10 + fine * 0.03, 1.0) + (half(n)[..., :2] - 0.5) * 0.5, 0, 1), 0.24 + ribbon * 0.02 + pores * 0.05), 80)

# ---------------------------------------------------------------- the deck: bleached teak, ten planks to half a metre, black seams

d, n, r = (load(f'grey_lati_veneer_{k}_2k') for k in ('diff', 'nor_gl', 'rough'))
print('GRAIN lati', grain_way(d))
if grain_way(d) == 'across':
    d, n, r = upright(d), upright(n, True), upright(r)


def planks(count, seam, source, shuffle):
    """Cuts strips from a picture of wood and lays them side by side. Returns them and the distance to a seam."""
    d, n, r = source
    size = d.shape[0]
    wide = N / count
    x = np.arange(N) + 0.5
    which = np.floor(x / wide).astype(int)
    inside = x - which * wide
    starts = shuffle.integers(0, size, count)
    lifts = shuffle.integers(0, size, count)
    # the pictures are 1 m across 2048; a plank keeps its true scale across, and is a little denser along
    columns = (starts[which] + (inside * (0.5 / N) * size).astype(int)) % size
    rows = (np.arange(N)[:, None] * size // N + lifts[which][None, :]) % size
    take = lambda px: px[rows, columns[None, :]]  # noqa: E731
    edge = np.minimum(inside, wide - inside) - seam / 2
    tone = shuffle.normal(0, 1, count)[which]
    return take(d), take(n), take(r), np.broadcast_to(edge, (N, N)), np.broadcast_to(tone, (N, N))


c, s, q, edge, tone = planks(10, 9, (d, n, r), np.random.default_rng(4))
shape = graded(c, (0.33, 0.285, 0.235), 1.9, 0.55)
weather = cloud(5, 2.5, 1) * 0.07 + cloud(40, 5, 2) * 0.05 + tone * 0.075
fibre = cloud(420, 9, 3)
shape = stored(linear(shape) * np.exp(weather + fibre * 0.13)[..., None])
gap = np.clip(edge + 0.5, 0, 1)[..., None]
worn = np.clip(edge / 7, 0, 1)[..., None]
shape = shape * (0.86 + 0.14 * worn)
shape = shape * gap + np.array([0.125, 0.122, 0.12]) * (1 - gap)
height = np.clip(edge / 3.5, -0.4, 1) * 1.1 + fibre * 0.13
save('deck', shape, 84)
save('deck-relief', pack(np.clip(slopes(height, 1.0) + (s[..., :2] - 0.5) * 0.6, 0, 1), 0.80 * gap[..., 0] + 0.5 * (1 - gap[..., 0])), 80)

# ---------------------------------------------------------------- cabin floors: varnished teak with light strips of holly

c, s, q, edge, tone = planks(8, 0, (wood, wood_n, wood_r), np.random.default_rng(7))
shape = graded(c, (0.30, 0.125, 0.05), 1.15, 1.0)
shape = stored(linear(shape) * np.exp(tone * 0.13)[..., None])
holly = np.clip(5.5 - edge, 0, 1)[..., None]
light = stored(np.array([0.60, 0.44, 0.25]) * np.exp(cloud(200, 6, 5) * 0.05)[..., None])
line = np.exp(-((edge - 5.5) / 0.9) ** 2)[..., None]
shape = (shape * (1 - holly) + light * holly) * (1 - 0.4 * line)
save('sole', shape, 84)
save('sole-relief', pack(np.clip(slopes(-line[..., 0] * 0.25, 1.0) + (s[..., :2] - 0.5) * 0.35, 0, 1), 0.27 + 0.05 * cloud(8, 5, 6)), 80)

# ---------------------------------------------------------------- cloth, without a colour of its own

d, n, r = (load(f'rough_linen_{k}_1k') for k in ('diff', 'nor_gl', 'rough'))
d, n, r = (px[:N, :N] for px in (d, n, r))
grey = linear(d).mean(-1, keepdims=True)
save('cloth', np.repeat(stored(0.72 * (grey / grey.mean()) ** 1.1), 3, -1), 78)
save('cloth-relief', pack(n[..., :2], 0.75 + 0.25 * r[..., 0]), 78)

# ---------------------------------------------------------------- paint: brushed on by hand, over and over

brush = cloud(260, 5, 11) * 0.5 + cloud(90, 3, 12) * 0.6
patch = cloud(6, 4, 13)
save('paint', np.repeat(stored(0.86 * np.exp(brush * 0.012 + patch * 0.02))[..., None], 3, -1), 76)
save('paint-relief', pack(slopes(brush * 0.075 + cloud(18, 14, 14) * 0.35, 1.0), 0.30 + 0.03 * patch + 0.015 * brush), 78)

# ---------------------------------------------------------------- painted boards with a groove between them, eight to 0.8 m

x = (np.arange(N) + 0.5) / N * 8
edge = np.minimum(x % 1, 1 - x % 1) * N / 8
tone = np.random.default_rng(15).normal(0, 1, 8)[np.floor(x).astype(int)]
groove = np.exp(-(edge / 2.6) ** 2)[None, :]
save('boards', np.repeat(stored(0.86 * np.exp(brush * 0.012 + patch * 0.018 + tone[None, :] * 0.012) * (1 - 0.55 * groove))[..., None], 3, -1), 78)
save('boards-relief', pack(slopes(-np.maximum(0, 1 - edge / 6)[None, :] * 3.2 + brush * 0.075 + cloud(60, 2, 16) * 0.12, 1.0), 0.32 + 0.03 * patch), 80)

# ---------------------------------------------------------------- metal: polished by hand, fingerprints and fine scratches

smear = cloud(9, 9, 21) * 0.5 + cloud(34, 30, 22) * 0.5
fine = cloud(480, 10, 23) + cloud(10, 480, 24)
save('metal', np.repeat(stored(0.9 * np.exp(-0.012 * np.abs(smear)))[..., None], 3, -1), 74)
save('metal-relief', pack(slopes(fine * 0.02 + cloud(40, 40, 25) * 0.05, 1.0), np.clip(0.27 + 0.035 * smear + 0.02 * fine, 0.05, 1)), 76)

# ---------------------------------------------------------------- rope: strands laid slantwise, three turns up and four across

u, v = np.meshgrid((np.arange(N) + 0.5) / N, (np.arange(N) + 0.5) / N)
lay = (u * 4 + v * 8) % 1
strand = np.sqrt(np.maximum(0, 1 - (2 * lay - 1) ** 2))
yarn = np.sin(2 * np.pi * (u * 44 - v * 28)) * 0.5 + 0.5
fuzz = cloud(300, 300, 31)
save('rope', np.repeat(stored(0.75 * (0.35 + 0.65 * strand) * (0.86 + 0.14 * yarn) * np.exp(fuzz * 0.05))[..., None], 3, -1), 76)
save('rope-relief', pack(slopes(strand * 34 + yarn * 2.2 + fuzz * 0.6, 0.8), 0.9), 76)
