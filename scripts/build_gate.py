"""Blender 5: blender -b --factory-startup --python scripts/build_gate.py
Generate the north gate. Coordinates are game units (X, height, towards camera).
Materials store paint and wear as vertex tints; the renderer adds tiling PBR maps.
"""
from collections import defaultdict
from math import cos, sin, pi, tau
from pathlib import Path
from random import Random
import sys
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(735)
mesh_parts = defaultdict(list)
STONE, WOOD, GOLD, TILE, GLASS, LAMP = ('gate_' + n for n in
    ('granite', 'lacquer', 'bronze', 'slate', 'paper', 'silk'))


def face(mat, pts, color, shade=1):
    mesh_parts[mat].append((pts, color, shade))


def box(mat, color, x, y, z, w, h, d, bevel=0, slope=0):
    """Optional beveled upper edge catches sunlight on worn steps."""
    def loop(height, inset):
        return [(x+a*(w/2-inset), y+height+b*(d/2-inset)*slope, z+b*(d/2-inset))
                for a, b in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    low = loop(-h/2, 0)
    high = loop(h/2-bevel, 0)
    top = loop(h/2, bevel)
    for i in range(4):
        j = (i+1) % 4
        face(mat, [low[i], low[j], high[j], high[i]], color, .83)
        if bevel:
            face(mat, [high[i], high[j], top[j], top[i]], color, 1.25)
    face(mat, top, color)
    face(mat, low[::-1], color, .45)


def turned(mat, color, x, y, z, profile, sides=12):
    # Ring profile: radius, height. Optional per-band colors.
    rings = [[(x+r*cos(tau*i/sides), y+dy, z+r*sin(tau*i/sides))
              for i in range(sides)] for r, dy in profile]
    for k, (lo, hi) in enumerate(zip(rings, rings[1:])):
        for i in range(sides):
            j = (i+1) % sides
            face(mat, [lo[i], hi[i], hi[j], lo[j]],
                 color[k] if isinstance(color, list) else color,
                 .56+.44*abs(sin(tau*(i+.5)/sides))**3 if mat == LAMP else 1)
    face(mat, rings[0], color[0] if isinstance(color, list) else color)
    face(mat, rings[-1][::-1], color[-1] if isinstance(color, list) else color)


def pipe(mat, color, path, r, sides=6):
    # Run a trim along an XY curve (or along Z for roof tiles).
    prev = None
    up = Vector((1, 0, 0) if abs(path[0][2]-path[-1][2]) > 1 else (0, 0, 1))
    for i, p in enumerate(path):
        tangent = (Vector(path[min(i+1, len(path)-1)]) - Vector(path[max(0, i-1)])).normalized()
        u = tangent.cross(up).normalized()
        v = tangent.cross(u)
        ring = [tuple(Vector(p)+r*(cos(tau*k/sides)*u+sin(tau*k/sides)*v)) for k in range(sides)]
        if prev:
            for j in range(sides):
                face(mat, [prev[j-1], prev[j], ring[j], ring[j-1]], color)
        else:
            face(mat, ring[::-1], color)
        prev = ring
    face(mat, prev, color)


def disk(mat, color, x, y, z, r, sides=8):
    face(mat, [(x+r*cos(tau*i/sides), y+r*sin(tau*i/sides), z) for i in range(sides)], color)


def lotus(y, z, scale):
    for i in range(-2, 3):
        a = i*.57
        def pt(u, v):
            return (scale*(u*cos(a)+v*sin(a)), y+scale*(v*cos(a)-u*sin(a)), z)
        face(GOLD, [pt(0, 0), pt(.079, .24), pt(0, .47), pt(-.079, .24)], 'ffca72')
    disk(GOLD, 'ffe09d', 0, y, z+.01, .07*scale)


def stairs():
    box(STONE, '99968d', 0, .61, -4.58, 13.1, 1.23, 6.04, .04)
    for step in range(6):
        y, z = (step+1)*.205, .95-step*.42
        left = -3.19
        for right in [j*1.28+rng.uniform(-.38, .38) for j in (-2, -1, 0, 1, 2)] + [3.19]:
            stone = rng.choice(['b1a995', 'cbc3b0', 'aaa79c', 'd3cabb', 'beb9af'])
            box(STONE, stone, (left+right)/2, y/2-.012, z-.21, right-left-.015,
                y+.024, .423, rng.uniform(.019, .046))
            # Chipped lip and olive moss in the recessed corners.
            for _ in range(4):
                x = rng.uniform(left+.04, right-.04)
                face(STONE, [(x-.045, y-.03, z+.002), (x, y-.07, z+.002),
                                       (x+.03, y-.03, z+.002)], '676255')
            if abs(left) > 1.25:
                for _ in range(8):
                    x = left+rng.random()*.35
                    disk(STONE, rng.choice(['747644', '838152', '555739']), x,
                         y-.135+rng.random()*.05, z+.003, rng.uniform(.02, .075), 5)
            left = right
        for side in (-1, 1):
            for _ in range(8):
                x = side*(3.12-rng.random()**2*1.05)
                p = z-rng.uniform(.07, .38)
                a, r = rng.random()*tau, rng.uniform(.045, .11)
                pts = [(x+r*cos(a+j*pi/3), y+.006, p-r*sin(a+j*pi/3)) for j in range(6)]
                face(GOLD, pts, rng.choice(['e54713', 'ac210e', 'ffa31c']))
    for s in (-1, 1):
        x = 3.51*s
        box(STONE, '777367', x, .24, -.3, .68, 1.48, 2.46, slope=-.48)
        box(STONE, 'c9c3b4', x, 1.08, -.3, .7, .24, 2.46, .045, -.48)
        box(STONE, 'c6beaf', x, 1.52, -.3, .32, .23, 2.46, .045, -.48)
        for i in range(5):
            box(STONE, 'a9a398', x, .92+i*.19, .52-i*.39, .19, .6, .19)
        for z, base in ((.78, 0), (-1.58, 1.21)):
            box(STONE, 'aaa292', x, base+.55, z, .75, 1.13, .74, .05)
            box(STONE, 'c8c3b0', x, base+1.1, z, .88, .2, .87, .05)
            box(STONE, '686557', x, base+.56, z+.374, .52, .65, .02)
            disk(STONE, 'd4c7ad', x, base+.56, z+.392, .23, 4)
            turned(STONE, 'd3cbb9', x, base+1.2, z,
                   [(.23, 0), (.2, .1), (.29, .25), (.16, .42), (.025, .56)], 8)
            for i in range(8):
                a = i*pi/4
                turned(STONE, 'e7ddca', x+.21*cos(a), base+1.21, z+.21*sin(a),
                       [(.05, 0), (.115, .14), (.01, .36)], 5)


def hall():
    box(WOOD, '462423', 0, 3.04, -4.65, 12.54, 3.6, 4.42)
    for s in (-1, 1):
        # Door panels and gilded knockers.
        for i in range(8):
            box(WOOD, rng.choice(['c0331d', 'a62c15', 'bb2b18']), s*(.154+i*.277),
                2.91, -2.39, .268, 3.1, .2, .018)
        for y in (1.54, 2.07, 3.7, 4.19):
            box(WOOD, '8c2416', s*1.13, y, -2.253, 2.19, .136, .103)
            for i in range(7):
                disk(GOLD, 'ffc16a', s*(.27+i*.288), y, -2.194, .047)
        x = s*.53
        disk(GOLD, '803d18', x, 2.92, -2.205, .32, 12)
        disk(GOLD, 'ffbc51', x, 2.94, -2.198, .253)
        disk(GOLD, '6a270c', x, 2.92, -2.19, .185)
        pipe(GOLD, 'ffb650', [(x+.18*cos(i*pi/8), 2.77+.22*sin(i*pi/8), -2.1)
                              for i in range(17)], .039)
        disk(GOLD, 'ffe589', x, 2.985, -2.046, .071)
        # Lattice and aprons.
        for i, tint in enumerate(('a04b19', 'c97325', 'e58930', 'db832a', 'ba6120', '9b4518')):
            box(GLASS, tint, s*4.24, 2.355+i*.31, -2.42, 2.95, .31, .12)
        for i in range(11):
            box(WOOD, '603023', s*(2.82+i*.286), 3.14, -2.316, .05, 1.99, .11)
        for i in range(7):
            box(WOOD, '612717', s*4.26, 2.2+i*.31, -2.326, 2.94, .059, .096)
        for y in (1.43, 2.06, 4.18):
            box(WOOD, '9f3120', s*4.28, y, -2.27, 3.06, .19, .27, .02)
        for x in (s*2.52, s*5.96):
            turned(STONE, 'beb9af', x, 1.23, -2.05,
                   [(.48, 0), (.48, .16), (.36, .22), (.4, .3), (.32, .4)])
            turned(WOOD, 'ee4020', x, 1.59, -2.05, [(.3, 0), (.27, 2.99)], 16)
            for y in (1.68, 1.84, 4.04, 4.16):
                turned(GOLD, 'efaa4c', x, y, -2.05, [(.306, 0), (.306, .055)])
            for _ in range(18):
                a = rng.uniform(.34, 2.8)
                y = rng.uniform(1.86, 3.98)
                disk(WOOD, rng.choice(['eb7536', '742914']), x+.29*cos(a), y,
                     -2.05+.3*sin(a), rng.uniform(.009, .027), 5)
    box(STONE, 'c7b699', 0, 1.32, -2.18, 4.63, .18, .7, .04)
    box(WOOD, 'b43417', 0, 4.4, -2.12, 12.82, .41, .71)
    for i in range(-5, 6):
        for j in range(3):
            box(WOOD, 'ce4021', i*1.2, 4.59+j*.118, -1.97+j*.15,
                .42+j*.26, .15, 1.03+j*.42)
            box(GOLD, 'd4933c', i*1.2, 4.59+j*.118, -1.446+j*.36, .24, .073, .032)
    box(GOLD, 'f6b654', 0, 4.38, -1.68, 2.78, .52, .12)
    box(WOOD, '451b12', 0, 4.38, -1.61, 2.68, .44, .052)
    lotus(4.24, -1.55, .62)
    for s in (-1, 1):
        for i in range(2):
            pipe(GOLD, 'ffbb60', [(s*(.37+k*.083), 4.38+.046*sin(k*.83)+.11*(i-.5), -1.55)
                                  for k in range(11)], .024, 4)
        for x in (s*.063, s*2.14):
            box(WOOD, '9e2511', x, 2.86, -2.25, .098, 2.92, .14)
            box(GOLD, 'd69748', x, 2.86, -2.17, .024, 2.83, .03)
        for y in (1.76, 3.95):
            for x in (s*.27, s*1.96):
                disk(GOLD, 'ffa940', x, y, -2.227, .086, 4)

def roof():
    def point(i, j):
        t, u = abs(i)/25, j/6
        return (i*(.295-.05*u), 5.04+.85*t**5+1.53*u**2, -.21-4.42*u)
    for i in range(-25, 26):
        path = [point(i, j) for j in range(7)]
        pipe(TILE, '8d8d90', path, .088)
        x, y, z = path[0]
        disk(GOLD, 'cc9247', x, y, z+.012, .051)
        if i == 25:
            continue
        for j in range(6):
            face(TILE, [path[j], point(i+1, j), point(i+1, j+1), path[j+1]], '5c5e64')
        a, b = path[0], point(i+1, 0)
        face(WOOD, [(a[0], a[1]-.21, a[2]), (b[0], b[1]-.21, b[2]), b, a], '5e2719')
    pipe(GOLD, 'edab4d', [(x, y-.16, z+.022) for x, y, z in
         (point(i, 0) for i in range(-25, 26))], .036)
    pipe(TILE, '686160', [point(i, 6) for i in range(-25, 26)], .164)
    # Raised central gable with double gold bargeboards.
    curve = [(i*.275, 5.29+1.24*(1-abs(i)/10)**2+.23*(i/10)**6, -.04)
             for i in range(-10, 11)]
    for a, b in zip(curve, curve[1:]):
        face(TILE, [(a[0], 5, -.09), (b[0], 5, -.09), b, a], '515053')
    for offset, mat, col, r in ((0, TILE, '55545a', .11), (-.08, GOLD, 'febf60', .035),
                                (-.25, GOLD, 'e4a34f', .033)):
        pipe(mat, col, [(x, h+offset, z+.085) for x, h, z in curve], r)
    lotus(5.38, .21, 1.07)
    disk(GOLD, 'ffd368', 0, 6.56, .21, .107, 8)
    for s in (-1, 1):
        for x, y, z in ((7.3, 5.87, -.21), (2.71, 5.49, .01)):
            pipe(GOLD, 'd79836', [(s*x, y, z), (s*(x+.18), y+.16, z),
                                  (s*(x+.2), y+.38, z)], .06)


def ivy():
    # Sun-bleached runners at the ends of the eaves, well away from the door.
    for side in (-1, 1):
        for start, count in ((4.95, 4), (5.44, 7), (5.74, 5), (6.16, 8)):
            path = [(side*(start+.106*sin(k*.85+start)), 5.03-.16*k, -.29)
                    for k in range(count)]
            pipe(GOLD, '6b581e', path, .021, 4)
            for j, (x, y, z) in enumerate(path):
                for sign in (-1, 1):
                    size = rng.uniform(.09, .22)*(1-.4*j/count)
                    tip = (x+sign*size, y-size*1.26, z+.08)
                    mid = (x+sign*size*.32, y-size*.68, z+.16)
                    col = rng.choice(['8a932c', '82852b', '6a831d', 'a9a023'])
                    a = [(x, y, z), (x, y-size*.84, z+.04), tip, mid]
                    b = [(x, y, z), mid, tip, (x+sign*size, y-size*.25, z+.04)]
                    face(GOLD, a[::sign], col, .55)
                    face(GOLD, b[::sign], col)


def lamp():
    # Local origin at the eave hook. Each lamp shares the same mesh.
    turned(LAMP, '6e3216', 0, 0, 0, [(.03, -.59), (.03, 0)], 6)
    turned(LAMP, ['e09331', '752612', 'fcab30'], 0, -.56, 0,
           [(.29, -.08), (.28, -.02), (.22, .064), (.092, .14)])
    turned(LAMP, ['780802', 'c31102', 'fb2004', 'ff4b09', 'f41c04', 'd31504', '980802'],
           0, -1.13, 0, [(.21, -.53), (.41, -.47), (.54, -.33), (.62, -.13),
                          (.62, .13), (.54, .33), (.41, .47), (.21, .53)], 24)
    for h in (-.463, .463):
        turned(LAMP, 'ffb126', 0, -1.13+h, 0, [(.427, -.017), (.427, .017)], 24)
    for i in range(12):
        a = pi*i/6
        pipe(LAMP, '841502', [(r*cos(a), -1.13+h, r*sin(a)) for r, h in
             ((.25, -.53), (.55, -.33), (.64, -.13), (.64, .13), (.55, .33), (.25, .53))], .017, 4)
    turned(LAMP, ['ffb434', '712613', 'ffa537'], 0, -1.7, 0,
           [(.13, -.14), (.24, -.09), (.26, .015), (.29, .075)])
    turned(LAMP, ['c32904', 'fc8c0a', 'f74706'], 0, -1.83, 0,
           [(.106, -.47), (.06, -.15), (.079, -.08), (.034, 0)])


def build(name, parts):
    positions, faces, colors, uvs = [], [], [], []
    for pts, tint, shade in parts:
        first = len(positions)
        positions.extend((x, -z, y) for x, y, z in pts)
        faces.append(list(range(first, len(positions))))
        rgb = tuple(min(1, (int(tint[k:k+2], 16)/255)**2.2*shade) for k in (0, 2, 4))
        colors.extend([(*rgb, 1)]*len(pts))
        a, b, c = map(Vector, pts[:3])
        n = (b-a).cross(c-a)
        axis = max(range(3), key=lambda i: abs(n[i]))
        for x, y, z in pts:
            u, v = ((z, y), (x, -z), (x, y))[axis]
            uvs.append((u/3, v/3))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(positions, [], faces)
    mesh.update()
    layer = mesh.uv_layers.new()
    for loop, uv in zip(layer.data, uvs):
        loop.uv = uv
    attr = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='POINT')
    for item, rgba in zip(attr.data, colors):
        item.color = rgba
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    paint = nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Paint'
    mat.node_tree.links.new(paint.outputs['Color'], nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(mat)
    for side in ((-1, 1) if name == LAMP else (0,)):
        obj = bpy.data.objects.new(('SilkLeft' if side < 0 else 'SilkRight') if side else name, mesh)
        if side:
            obj.location = (3.96*side, .81, 4.89)
        bpy.context.scene.collection.objects.link(obj)


stairs()
hall()
roof()
ivy()
lamp()
for name, parts in mesh_parts.items():
    build(name, parts)
out = Path(__file__).resolve().parents[1] / 'assets' / 'models' / 'vermilion_gate.glb'
if '--blend-copy' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(out.with_suffix('.blend')), compress=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_animations=False,
                          export_vertex_color='ACTIVE', export_yup=True)
