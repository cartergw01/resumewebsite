"""The parchment roll at the foot of the Writing page's newspaper.

A sheet of the newspaper's cream paper wound tight on a wooden rod, with a
turned walnut knob on each end, lying on the desk and seen from straight above
(the newspaper itself is a sheet lying flat, seen from above). Rendered with a
transparent background and its own soft shadow, so the page can lay it over the
foot of the sheet. The roll is uniform along its length, so the page slices the
image in three (knob, paper, knob) and stretches the middle to any width.

Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/parchment_roll.py -- OUT.png
"""

import math
import sys

import bpy
import bmesh

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/tmp/parchment-roll.png"

ROLL_R = 1.0         # the wound paper's outer radius
CORE_R = .42         # the rod's radius inside the paper
LENGTH = 22.0        # the paper's length; the page stretches the middle anyway
TURNS = 9            # turns of paper, so the outer edge is a real step
PX_PER_UNIT = 54     # 2 units of roll ≈ 36 CSS px at 3x

scene = bpy.context.scene
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)


def material(name, build):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    build(nodes, links, bsdf)
    return mat


def paper_nodes(nodes, links, bsdf):
    # Cream newspaper stock with a faint mottle and a fibre bump, aging a
    # little toward the ends where hands have held it.
    coord = nodes.new("ShaderNodeTexCoord")
    mottle = nodes.new("ShaderNodeTexNoise")
    mottle.inputs["Scale"].default_value = 24.0
    mottle.inputs["Detail"].default_value = 6.0
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.87, 0.80, 0.63, 1)
    ramp.color_ramp.elements[1].color = (0.89, 0.82, 0.66, 1)
    ramp.color_ramp.elements[0].position = .35
    ramp.color_ramp.elements[1].position = .7
    links.new(coord.outputs["Object"], mottle.inputs["Vector"])
    links.new(mottle.outputs["Fac"], ramp.inputs["Fac"])
    # Darker toward each end: |x| / half-length through a ramp.
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coord.outputs["Object"], sep.inputs["Vector"])
    absx = nodes.new("ShaderNodeMath")
    absx.operation = "ABSOLUTE"
    links.new(sep.outputs["Z"], absx.inputs[0])
    edge = nodes.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value = LENGTH / 2 - .6
    edge.inputs["From Max"].default_value = LENGTH / 2
    links.new(absx.outputs[0], edge.inputs["Value"])
    tint = nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    tint.inputs["B"].default_value = (0.66, 0.55, 0.38, 1)
    edge_soft = nodes.new("ShaderNodeMath")
    edge_soft.operation = "MULTIPLY"
    edge_soft.inputs[1].default_value = .55
    links.new(edge.outputs["Result"], edge_soft.inputs[0])
    links.new(edge_soft.outputs[0], tint.inputs["Factor"])
    links.new(ramp.outputs["Color"], tint.inputs["A"])
    links.new(tint.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = .82
    fibres = nodes.new("ShaderNodeTexNoise")
    fibres.inputs["Scale"].default_value = 60.0
    fibres.inputs["Detail"].default_value = 8.0
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .08
    links.new(coord.outputs["Object"], fibres.inputs["Vector"])
    links.new(fibres.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def wood_nodes(nodes, links, bsdf):
    # Oiled walnut, its grain running along the knob.
    coord = nodes.new("ShaderNodeTexCoord")
    wave = nodes.new("ShaderNodeTexWave")
    wave.wave_type = "RINGS"
    wave.inputs["Scale"].default_value = 2.2
    wave.inputs["Distortion"].default_value = 6.0
    wave.inputs["Detail"].default_value = 4.0
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.10, 0.045, 0.018, 1)
    ramp.color_ramp.elements[1].color = (0.30, 0.15, 0.065, 1)
    links.new(coord.outputs["Object"], wave.inputs["Vector"])
    links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = .38
    bsdf.inputs["Coat Weight"].default_value = .35
    bsdf.inputs["Coat Roughness"].default_value = .25


paper = material("Paper", paper_nodes)
wood = material("Walnut", wood_nodes)


# The wound paper: an Archimedean spiral of sheet, extruded along the rod, so the
# last turn ends in a real edge with a little step and shadow.
def spiral_roll():
    curve = bpy.data.curves.new("RollSpiral", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "NONE"
    curve.extrude = LENGTH / 2
    spline = curve.splines.new("POLY")
    steps = TURNS * 96
    # End the outer edge just past the top as seen from above (angle pi lands
    # on world +Z once the roll is laid along X), so its step shows.
    end = 2 * math.pi * TURNS + math.pi - math.radians(32)
    spline.points.add(steps)
    for i in range(steps + 1):
        t = i / steps
        a = end * t
        r = CORE_R + (ROLL_R - CORE_R) * t
        spline.points[i].co = (r * math.cos(a), r * math.sin(a), 0, 1)
    obj = bpy.data.objects.new("Roll", curve)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    solid = obj.modifiers.new("Thickness", "SOLIDIFY")
    solid.thickness = (ROLL_R - CORE_R) / TURNS * .9
    solid.offset = -1
    bpy.ops.object.modifier_apply(modifier=solid.name)
    bpy.ops.object.shade_smooth()
    # Lay the roll along X, lying on the desk at z = 0.
    obj.rotation_euler = (0, math.radians(90), 0)
    obj.location = (0, 0, ROLL_R)
    obj.data.materials.append(paper)
    return obj


def lathe(name, profile, x0, direction):
    """A turned part: profile is [(distance along the rod, radius)]."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    segs = 64
    rings = []
    for d, r in profile:
        ring = []
        for s in range(segs):
            a = 2 * math.pi * s / segs
            ring.append(bm.verts.new((x0 + direction * d, r * math.cos(a), ROLL_R + r * math.sin(a))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for s in range(segs):
            bm.faces.new((a[s], a[(s + 1) % segs], b[(s + 1) % segs], b[s]))
    for ring in (rings[0], rings[-1]):
        bm.faces.new(ring if direction > 0 else list(reversed(ring)))
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(wood)
    return obj


def knob_profile():
    # From the paper's end outward: the rod, a flat collar against the paper,
    # a neck, a bead, then a rounded finial.
    p = [(-.3, CORE_R * .9), (.1, CORE_R * .9), (.1, .9), (.18, .96), (.3, .9), (.3, .44),
         (.42, .4), (.52, .54), (.62, .4)]
    # The finial: a squashed ball.
    for i in range(1, 17):
        a = math.pi * i / 16
        p.append((.66 + .55 * (1 - math.cos(a)), .1 + .74 * math.sin(a)))
    p.append((1.78, .001))
    return p


spiral_roll()
for direction in (-1, 1):
    lathe("Knob", knob_profile(), direction * LENGTH / 2, direction)

# The desk under it, catching only the roll's shadow.
bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
floor = bpy.context.active_object
floor.is_shadow_catcher = True

# Light from the top of the page (where the sheet is) and a little to the left,
# like the light on the rest of the paper; a dim warm fill from the room.
# Both are long strips along the roll, so its paper is lit the same all along
# (the page stretches the middle).
def strip(location, tilt, energy, depth):
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.active_object
    light.data.shape = "RECTANGLE"
    light.data.size = 80
    light.data.size_y = depth
    light.data.energy = energy
    light.data.color = (1.0, 0.96, 0.89)
    light.rotation_euler = (math.radians(tilt), 0, 0)
    return light


strip((0, 9, 7), -52, 5000, 4)
strip((0, -12, 4), 72, 700, 10)
scene.world = bpy.data.worlds.new("Room")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.45, 0.4, 1)
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .3

# Straight down, orthographic: the roll's middle is the same all along.
width_units = LENGTH + 2 * 1.78 + .3
height_units = 2.8
cam_data = bpy.data.cameras.new("Camera")
cam_data.type = "ORTHO"
cam_data.ortho_scale = width_units
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
# Centre the frame a little below the roll's axis so the shadow fits.
cam.location = (0, -.15, 30)
scene.camera = cam

scene.render.engine = "CYCLES"
scene.cycles.samples = 1024
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = round(width_units * PX_PER_UNIT)
scene.render.resolution_y = round(height_units * PX_PER_UNIT)
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = OUT
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
    scene.cycles.device = "GPU"
except Exception:
    pass
bpy.ops.render.render(write_still=True)
print("rendered", OUT, scene.render.resolution_x, scene.render.resolution_y)

# The three pieces the page lays side by side: each knob end with a little of
# the paper, and a strip of the middle to stretch between them. The middle is
# the average of the render's central columns, so it is perfectly even along
# the roll (a render always has faint blotches, and stretching shows them), and
# each end fades into that average over its last few pixels, so no seam shows.
# Written next to OUT as -left, -middle and -right, in lossless WebP.
import numpy as np

END = 170    # px: the knob, its collar and the start of the paper
MIDDLE = 16
BLEND = 56   # px at the inner edge of each end that fade into the middle
render = bpy.data.images.load(OUT)
w, h = render.size
pixels = np.array(render.pixels[:], dtype=np.float32).reshape(h, w, 4)
centre = pixels[:, w // 2 - 320:w // 2 + 320].mean(axis=1, keepdims=True)
fade = np.linspace(0, 1, BLEND, dtype=np.float32)[None, :, None]
left = pixels[:, :END].copy()
left[:, END - BLEND:] = left[:, END - BLEND:] * (1 - fade) + centre * fade
right = pixels[:, w - END:].copy()
right[:, :BLEND] = right[:, :BLEND] * (1 - fade[:, ::-1]) + centre * fade[:, ::-1]
middle = np.repeat(centre, MIDDLE, axis=1)
base = OUT.rsplit(".", 1)[0]
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 100
for name, part in (("left", left), ("middle", middle), ("right", right)):
    img = bpy.data.images.new(name, part.shape[1], h, alpha=True)
    img.pixels = part.ravel().tolist()
    path = f"{base}-{name}.webp"
    img.save_render(path, scene=scene)
    print("wrote", path, part.shape[1], h)
