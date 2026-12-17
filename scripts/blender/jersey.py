"""Tailored back of the gold 2009–10 Lakers jersey, in millimetres from the neck."""
from math import cos, exp, hypot, sin, tau

import bpy
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


# The tall, narrow name and the two different feet on the numbers are specific
# to this kit. Draw the twill pieces directly so the build needs no local font.
LETTERS = {
    'B': [(0,0),(23,0),(31,8),(31,32),(25,38),(32,45),(32,68),(24,76),(0,76)],
    'R': [(0,0),(23,0),(31,8),(31,35),(25,41),(32,76),(20,76),(14,44),(11,44),(11,76),(0,76)],
    'Y': [(0,0),(12,0),(18,30),(24,0),(36,0),(24,44),(24,76),(12,76),(12,44)],
    'A': [(0,76),(10,0),(28,0),(38,76),(26,76),(24,60),(13,60),(11,76)],
    'N': [(0,76),(0,0),(12,0),(24,43),(24,0),(35,0),(35,76),(23,76),(11,34),(11,76)],
    'T': [(0,0),(35,0),(35,11),(23,11),(23,76),(12,76),(12,11),(0,11)],
}
COUNTERS = {
    'B': [[(11,10),(20,10),(20,32),(11,32)], [(11,44),(21,44),(21,66),(11,66)]],
    'R': [[(11,10),(20,10),(20,33),(11,33)]],
    'A': [[(14,49),(19,13),(23,49)]],
}
TWO = [(0,0),(109,0),(156,46),(156,92),(60,235),(110,235),(110,218),
       (158,218),(158,280),(0,280),(0,224),(98,77),(85,62),(65,62),(55,73),(55,94),(0,94)]
FOUR = [(0,138),(83,0),(139,0),(139,129),(157,129),(157,188),(139,188),
        (139,226),(157,226),(157,280),(53,280),(53,226),(71,226),(71,188),(15,188)]


def drape(x, t):
    """Pins at both shoulders, diagonal tension at the armholes, loose lower folds."""
    def ridge(center, width):
        return exp(-((x-center)/width)**2)

    hem = (t/910)**2
    side = exp(-((t-300)/210)**2)
    depth = 11 + 4*sin(x*.042 + .8*sin(t*.013)) + 2*cos(x*.072-t*.012)
    depth += side * (10*ridge(-152-.24*t, 19) + 7*ridge(133+.32*t, 16)
                     - 6*ridge(114+.28*t, 18) - 5*ridge(-124-.25*t, 13))
    depth += hem * (13*ridge(-142+.27*(t-840), 25) - 7*ridge(-108+.23*(t-840), 18)
                    + 11*ridge(107-.25*(t-840), 25) + 5*sin(x*.091 + t*.01))
    depth += 7*exp(-((t-540-.4*x)/27)**2) * ridge(-172, 96)
    depth -= 6*exp(-((t-597+.55*x)/24)**2) * ridge(210, 85)
    depth += 6*exp(-((t-60)/90)**2) * sin(x*.105-t*.018)
    depth += 3*sin(.026*t + .009*x) * (abs(x)/300)**2
    return (x + 3*sin(t*.015+x*.004) + hem*3*sin(.033*x), depth,
            t + hem*(4*sin(.043*x)+2*sin(.087*x)) + 2*cos(.018*x+.008*t))


def arc(a, b, c, steps):
    return [tuple((1-s)**2*u + 2*(1-s)*s*v + s*s*w for u,v,w in zip(a,b,c))
            for s in (i/steps for i in range(steps+1))]


def offset(points, width):
    """Mitered edge of the contrasting border around a piece of twill."""
    pts = [Vector(p) for p in points]
    edges = [(b-a).normalized() for a,b in zip(pts, pts[1:]+pts[:1])]
    result = []
    for i, p in enumerate(pts):
        a, b = edges[i-1], edges[i]
        normal = Vector((a.y+b.y, -a.x-b.x))
        result.append(tuple(p + width*normal/(1+a.dot(b))))
    return result


def mesh_knit(mat):
    """One seamless repeat of staggered eyelets and knitted loops."""
    tile = bpy.data.images.new('Jersey · open knit', width=64, height=64)
    pixels = []
    for j in range(64):
        for i in range(64):
            x, y = i/64, j/64
            radius = min(((x-u)/.10)**2+((y-v)/.145)**2 for u,v in ((.25,.25),(.75,.75)))
            loop = sin(tau*8*x + 1.4*cos(tau*8*y))
            shade = (.976 + .024*loop) * (1-.43*exp(-radius**2))
            pixels.extend((shade,.695*shade,.027*shade,1))
    tile.pixels.foreach_set(pixels)
    tile.pack()
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    knit = nodes.new('ShaderNodeTexImage')
    knit.image = tile
    links.new(knit.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])


def sew(cx, y, top, mesh, material, folded):
    # All seams, lettering and digits share the cloth's triangles. A flat
    # decal or an extra layer of type would cut through the deeper pleats.
    gold, purple, white, binding, seam = range(5)
    materials = [
        material('Jersey · gold mesh', (1,.425,.005), rough=.79),
        material('Jersey · purple twill', (.056,.009,.119), rough=.62),
        material('Jersey · white twill', (.98,.97,.95), rough=.56),
        material('Jersey · purple ribbing', (.084,.018,.16), rough=.83),
        material('Jersey · gold topstitch', (.63,.22,.003), rough=.78),
    ]
    mesh_knit(materials[gold])
    points, faces, fabrics = [], [], []

    def panel(mat, path):
        # Densify long seams, so a straight side of a number bends with the cloth.
        start = len(points)
        for (a,b),(c,d) in zip(path, path[1:]+path[:1]):
            n = 1 + int(hypot(c-a,d-b)/10)
            points.extend(Vector((a+(c-a)*k/n,b+(d-b)*k/n)) for k in range(n))
        indices = list(range(start, len(points)))
        if sum(a*d-b*c for (a,b),(c,d) in zip(path,path[1:]+path[:1])) < 0:
            indices.reverse()
        faces.append(indices)
        fabrics.append(mat)

    neck = arc((-102,0),(0,45),(102,0),24)
    shoulder = arc((102,0),(150,12),(201,43),12)
    arm = arc((201,43),(167,194),(288,283),28)
    side = arc((288,283),(258,515),(300,890),60)
    hem = arc((-300,890),(0,930),(300,890),64)
    right = shoulder + arm[1:] + side[1:]
    panel(gold, neck + right[1:] + hem[-2::-1] + [(-x,t) for x,t in right[-2:0:-1]])
    panel(binding, neck + [(x,t+14) for x,t in reversed(neck)])
    panel(seam, [(x,t+19) for x,t in neck] + [(x,t+21) for x,t in reversed(neck)])
    for sign in (-1,1):
        def band(mat, path, outer, inner):
            panel(mat, [(sign*(x-outer),t) for x,t in path]
                  + [(sign*(x-inner),t) for x,t in reversed(path)])
        # Extend the stripe beyond the cut so it meets both curved edges.
        stripe = [(291,221)] + side + [(302,915)]
        band(binding, stripe, 0, 39)
        band(white, stripe, 39, 51)
        band(purple, stripe, 51, 56)
        band(binding, arm, 0, 9)
        band(seam, arm[:-5], 15, 17)
    for h in (20,24):
        panel(seam, [(x,t-h) for x,t in hem] + [(x,t-h+1.5) for x,t in reversed(hem)])

    for i, letter in enumerate('BRYANT'):
        angle = (i-2.5)*.208
        half = max(x for x,t in LETTERS[letter])/2
        def arch(shape):
            return [((x-half)*cos(angle)+(297-t)*sin(angle),
                     374+(x-half)*sin(angle)-(297-t)*cos(angle)) for x,t in shape]
        panel(white, arch(offset(LETTERS[letter], 3.6)))
        panel(purple, arch(LETTERS[letter]))
        for counter in COUNTERS.get(letter, []):
            panel(white, arch(counter))
    for dx, digit in [(-178,TWO),(21,FOUR)]:
        def place(shape):
            return [(x+dx,t+245) for x,t in shape]
        panel(purple, place(offset(digit, 11)))
        panel(white, place(digit))
        if digit is FOUR:
            panel(purple, place([(32,139),(84,55),(84,139)]))
            panel(gold, place([(53,128),(73,95),(73,128)]))

    points.extend(Vector((x,t)) for x in range(-295,300,10) for t in range(5,910,10))
    verts, _, triangles, _, _, layers = delaunay_2d_cdt(points, [], faces, 1, .01)
    # The topmost piece owns each triangle. Discard any trim outside the cut.
    keep = [(tri[::-1], fabrics[max(ids)]) for tri,ids in zip(triangles,layers) if 0 in ids]
    used = sorted({i for tri,_ in keep for i in tri})
    index = {old:new for new,old in enumerate(used)}
    def location(x,t):
        x, depth, t = drape(x,t) if folded else (x,8,t)
        return cx+x*.001, y-depth*.001, top-t*.001
    cloth = mesh('Jersey · BRYANT 24', [location(*verts[i]) for i in used],
                 [tuple(index[i] for i in tri) for tri,_ in keep], materials[0])
    for mat in materials[1:]:
        cloth.data.materials.append(mat)
    uv = cloth.data.uv_layers.new(name='Knit')
    for loop in cloth.data.loops:
        u, v = verts[used[loop.vertex_index]]
        uv.data[loop.index].uv = u/5.5, -v/5.5
    for face, (_, fabric) in zip(cloth.data.polygons, keep):
        face.material_index = fabric
        face.use_smooth = True
    return cloth
