# Measures how much light reaches every surface. Run by export.py.

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'OPTIX'
scene.cycles.device = 'GPU'
scene.cycles.max_bounces = 10
scene.cycles.diffuse_bounces = 10
scene.cycles.sample_clamp_indirect = 0
scene.render.bake.margin = 0
scene.render.bake.margin_type = 'EXTEND'
scene.render.bake.use_pass_direct = True
scene.render.bake.use_pass_indirect = True
scene.render.bake.use_pass_color = False
for t in panes:
    t.hide_render = True

sheet = bpy.data.images.new('sheet', SIZE, SIZE, float_buffer=True, alpha=True)
sheet.colorspace_settings.name = 'Non-Color'
plain = {}
for name, m in made.items():
    """While light is measured every material is matt, in its own mean colour."""
    layer, tint, metal, *_ = MATERIALS[name]
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    end = nodes.new('ShaderNodeOutputMaterial')
    matt = nodes.new('ShaderNodeBsdfDiffuse')
    links.new(matt.outputs[0], end.inputs[0])
    target = nodes.new('ShaderNodeTexImage')
    target.image = sheet
    nodes.active = target
    colour = [min(0.9, a * b) for a, b in zip(tint, MEAN[layer])]
    plain[name] = (matt, [0.8 * c for c in colour] if metal else colour)


def paints(grey):
    for matt, colour in plain.values():
        c = [0.3 * colour[0] + 0.55 * colour[1] + 0.15 * colour[2]] * 3 if grey else colour
        matt.inputs[0].default_value = (*c, 1)


world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
w_nodes, w_links = world.node_tree.nodes, world.node_tree.links


def sky(mode):
    w_nodes.clear()
    end, light = w_nodes.new('ShaderNodeOutputWorld'), w_nodes.new('ShaderNodeBackground')
    w_links.new(light.outputs[0], end.inputs[0])
    if mode == 'dark':
        light.inputs[1].default_value = 0
        return
    where, split = w_nodes.new('ShaderNodeTexCoord'), w_nodes.new('ShaderNodeSeparateXYZ')
    w_links.new(where.outputs['Generated'], split.inputs[0])
    level = w_nodes.new('ShaderNodeMapRange')
    level.inputs['From Min'].default_value, level.inputs['From Max'].default_value = -0.12, 0.02
    level.inputs['To Min'].default_value, level.inputs['To Max'].default_value = 0.22, 1.0
    w_links.new(split.outputs[2], level.inputs[0])
    w_links.new(level.outputs[0], light.inputs[1])
    if mode == 'white':
        light.inputs[0].default_value = (1, 1, 1, 1)
        return
    mix = w_nodes.new('ShaderNodeCombineColor')
    mix.inputs[2].default_value = 1
    for i in (0, 1):
        half_ = w_nodes.new('ShaderNodeMapRange')
        half_.inputs['From Min'].default_value, half_.inputs['From Max'].default_value = -1, 1
        w_links.new(split.outputs[i], half_.inputs[0])
        w_links.new(half_.outputs[0], mix.inputs[i])
    w_links.new(mix.outputs[0], light.inputs[0])


def lamps(kind):
    for o in [o for o in bpy.data.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(o)
    if kind == 'cabin':
        for p, power in LIGHTS['cabin']:
            lamp = bpy.data.lights.new('lamp', 'POINT')
            lamp.energy, lamp.shadow_soft_size = 10 * power, 0.05
            o = bpy.data.objects.new('lamp', lamp)
            o.location = p
            scene.collection.objects.link(o)
    if kind == 'deck':
        for way, f in ((1, 2.33), (-1, -1.65)):
            lamp = bpy.data.lights.new('lamp', 'SPOT')
            lamp.energy, lamp.shadow_soft_size = 60, 0.05
            lamp.spot_size, lamp.spot_blend = math.radians(165), 0.6
            o = bpy.data.objects.new('lamp', lamp)
            o.location = V(0, roof_at(0) + 0.075, f)
            o.rotation_euler = (AHEAD * way - UP * 0.35).to_track_quat('-Z', 'Y').to_euler()
            scene.collection.objects.link(o)


def joined(name, things):
    """One mesh of all these: objects baked one by one would paint over each other's edges."""
    copies = []
    for t in things:
        c = t.copy()
        c.data = t.data.copy()
        scene.collection.objects.link(c)
        copies.append(c)
    only(copies)
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    whole.name = name
    whole.data.uv_layers.active = whole.data.uv_layers['light']
    return whole


fixed_all, loose_all = joined('fixed', [t for t in lit if t.name not in LOOSE]), joined('loose', [t for t in lit if t.name in LOOSE])
for t in lit:
    t.hide_render = True


def tame(px, known):
    """No point may be much brighter than the second brightest beside it: those are chance hits of the sampling."""
    for _ in range(2):
        glow = np.where(known, px.mean(-1), 0)
        beside = np.sort([np.roll(glow, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx], 0)[-3]
        most = 1.15 * beside + 0.002
        px = np.where((known & (glow > most) & (beside > 0))[..., None], px * (most / np.maximum(glow, 1e-6))[..., None], px)
    return px


def calm(px, known):
    """Takes the grain out of dim places, where it shows most. Never reaches across the gap to another piece."""
    dim_ = np.clip(1.25 - px.mean(-1, keepdims=True) / 0.16, 0, 1)
    out = px
    for _ in range(7):
        total, near = np.zeros_like(px), np.zeros(known.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                weight = np.roll(known, (dy, dx), (0, 1)).astype(np.float32) * (2 - abs(dy)) * (2 - abs(dx))
                total += np.roll(out, (dy, dx), (0, 1)) * weight[..., None]
                near += weight
        out = np.where(known[..., None], total / np.maximum(near, 1e-6)[..., None], out)
    px = px + (out - px) * dim_
    # Colour changes slowly from place to place, so it can be evened out much further than brightness.
    glow = px.mean(-1, keepdims=True)
    even = px
    for _ in range(24):
        total, near = np.zeros_like(px), np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0)):
            weight = np.roll(known, (dy, dx), (0, 1)).astype(np.float32)
            total += np.roll(even, (dy, dx), (0, 1)) * weight[..., None]
            near += weight
        even = np.where(known[..., None], total / np.maximum(near, 1e-6)[..., None], even)
    evened = even / np.maximum(even.mean(-1, keepdims=True), 1e-6) * glow
    return px + (evened - px) * np.maximum(dim_, 0.5)


def spread(px, known):
    """Carries what is known a few points outwards, so that no edge mixes with the dark around it."""
    for _ in range(6):
        total, near = np.zeros_like(px), np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            weight = np.roll(known, (dy, dx), (0, 1)).astype(np.float32) * (1.0 if dx * dy == 0 else 0.5)
            total += np.roll(px, (dy, dx), (0, 1)) * weight[..., None]
            near += weight
        new = ~known & (near > 0)
        px[new] = total[new] / near[new][:, None]
        known = known | new
    return px


def bake(samples):
    """The fixed boat first, as if the loose things were not there, and then those."""
    scene.cycles.samples = samples // 16 if QUICK else samples
    loose_all.hide_render = True
    only([fixed_all])
    bpy.ops.object.bake(type='DIFFUSE', use_clear=True)
    loose_all.hide_render = False
    only([loose_all])
    bpy.ops.object.bake(type='DIFFUSE', use_clear=False)
    pixels = np.empty(SIZE * SIZE * 4, np.float32)
    sheet.pixels.foreach_get(pixels)
    pixels = pixels.reshape(SIZE, SIZE, 4)
    known = pixels[..., 3] > 0.5
    say('covered', round(float(known.mean()), 3))
    return spread(calm(tame(pixels[..., :3].copy(), known), known), known)[::-1].copy()


paints(False)
sky('white')
lamps('')
white = bake(3000)
say('sky')
paints(True)
sky('ways')
ways_ = bake(1500)
say('ways')
paints(False)
sky('dark')
lamps('cabin')
cabin = bake(2500)
say('cabin lamps')
paints(True)
lamps('deck')
on_deck = bake(1000)
say('deck lamps')
os.makedirs(raw, exist_ok=True)
np.savez(os.path.join(raw, 'light.npz'), sky=white, ways=ways_, cabin=cabin, deck=on_deck)
for t in (fixed_all, loose_all):
    bpy.data.objects.remove(t)
only(lit)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(raw, 'boat.blend'))
say('largest', white.max(), np.percentile(white, 99.9), cabin.max(), np.percentile(cabin, 99.5), on_deck.max(), np.percentile(on_deck, 99.5))
