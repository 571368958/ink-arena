# scripts/build_phoenix_hall.py
import math
import random
import sys
from pathlib import Path
from mathutils import Vector
import bpy

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from phoenix_hall_core import (
    STONE, WOOD, PLASTER, TILE, GOLD, PAPER, SILK,
    RED, DARK, CINN, IVORY, SLATE, RIDGE, GRANITE, PALE, GILT, AMBER,
    GeometryBuilder, build_courtyard_and_chudo,
)

OUT = ROOT.parent / "tmp_phoenix_hall"
OUT.mkdir(parents=True, exist_ok=True)
PI = math.pi


def profile(b, mat, color, x, y, rings, sides=16):
    for (z0, r0), (z1, r1) in zip(rings, rings[1:]):
        b.cyl(mat, color, x, y, z0, z1, r0, r1, sides)


def beam(b, mat, color, a, c, z, width, height):
    b.box(mat, color, (a[0]+c[0])/2, (a[1]+c[1])/2, z,
          abs(c[0]-a[0]) or width, abs(c[1]-a[1]) or width, height)


def gallery(b, a, c, bays, seen):
    dx, dy = c[0]-a[0], c[1]-a[1]
    length = math.hypot(dx, dy)
    nx, ny = dy/length, -dx/length

    def point(t, d=0):
        return a[0]+dx*t+nx*d, a[1]+dy*t+ny*d

    for z, w, h in [(1.54, .09, .10), (3.31, .20, .23),
                    (3.51, .25, .15), (4.11, .12, .11), (4.92, .22, .20)]:
        beam(b, WOOD, RED, a, c, z, w, h)
    for i in range(bays+1):
        x, y = point(i/bays)
        key = round(x, 4), round(y, 4)
        if key in seen:
            continue
        seen.add(key)
        b.cyl(STONE, GRANITE, x, y, 1.05, 1.21, .235, .19, 10)
        b.cyl(WOOD, RED, x, y, 1.21, 3.50, .135, .115, 12)
        b.cyl(GOLD, GILT, x, y, 1.22, 1.27, .143, sides=12)
        b.box(WOOD, RED, x, y, 4.23, .17, .17, 1.55)
        b.tokyō_bracket(x, y, 4.30, math.atan2(dy, dx), .60)
    for i in range(bays):
        lo, hi = (i+.045)/bays, (i+.955)/bays
        for mat, color, z, d, w, h in [
            (PLASTER, IVORY, 3.83, -.035, .09, .47),
            (PAPER, AMBER, 4.48, -.48, .055, .61),
            (WOOD, DARK, 4.82, -.47, .10, .09),
            (WOOD, CINN, 4.17, -.47, .10, .08),
        ]:
            if b.low_poly:
                b.strip(mat, color, point(lo, d), point(hi, d), z, h)
                continue
            beam(b, mat, color, point(lo, d), point(hi, d), z, w, h)
        for j in range(6):
            x, y = point((i+(j+.5)/6)/bays, -.435)
            if b.low_poly:
                u, v = -.0175*ny, .0175*nx
                b.strip(WOOD, DARK, (x-u, y-v), (x+u, y+v), 4.48, .65)
                continue
            b.box(WOOD, DARK, x, y, 4.48, .035, .035, .65)
        p, q = point(i/bays, .19), point((i+1)/bays, .19)
        b.balustrade_seg(*p, *q, 3.57, posts=3)
        for j in range(0 if b.low_poly else 3):
            x, y = point((i+j/3)/bays, .19)
            b.cyl(GOLD, GILT, x, y, 4.19, 4.26, .060, .035, 8)


def onigawara(b, x, y, z):
    b.box(TILE, RIDGE, x, y, z+.10, .29, .24, .24, .025)
    profile(b, TILE, SLATE, x, y, [(z+.19, .16), (z+.31, .115), (z+.40, .035)], 8)
    b.cyl(GOLD, GILT, x, y, z+.30, z+.345, .09, .065, 8)


def wing_roof(b, s):
    x, y, w = s*23.2, -.2, 1.64
    for k in (-1, 1):
        corner = (x+s*k*w, y+k*w, 5.0)
        panels = [
            ((s*6.65, y+k*w, 5), corner, (x, y, 6.30), (s*6.65, y, 6.30)),
            ((x+s*k*w, -7.2, 5), corner, (x, y, 6.30), (x, -7.2, 6.30)),
        ]
        for i, (p, q, r, t) in enumerate(panels):
            if (Vector(q)-Vector(p)).cross(Vector(t)-Vector(p)).z < 0:
                p, q, r, t = q, p, t, r
            nu = round(math.dist(p, q)/.74) if i == 0 and b.low_poly else 24
            roof = b.curved_roof_panel(
                TILE, SLATE, p, q, r, t,
                sag=.19, corner_lift=.08, nu=nu, nv=7, nu_cap=25 if i == 0 else 7
            )
            if i == 0:
                u = 0 if p[0] == s*6.65 else 1
                m = 3 if b.low_poly else 7
                for j in range(m):
                    a = roof(u, j/m)
                    c = roof(u, (j+1)/m)
                    face = [(*a[:2], 4.96), (*c[:2], 4.96), c, a]
                    b.face(PLASTER, face if s*k > 0 else face[::-1], IVORY)
            b.pipe(WOOD, DARK, [p, q], .085, 8)
        edge = []
        for j in range(9):
            u = j/8
            edge.append((x+s*k*w*(1-u), -7.23,
                         5+1.30*u-.76*u*(1-u)+.08*(1-u)))
        for p, q in zip(edge, edge[1:]):
            b.face(PLASTER, [p, q, (q[0], -7.23, 4.98),
                             (p[0], -7.23, 4.98)], IVORY)
        b.pipe(WOOD, DARK, edge, .105, 8)
        b.pipe(GOLD, GILT, [(X, Y-.07, Z-.075) for X, Y, Z in edge], .023)
    b.pipe(TILE, RIDGE, [(s*6.65, y, 6.32), (x, y, 6.32),
                         (x, -7.30, 6.32)], .14, 10)
    b.box(WOOD, RED, x, -7.24, 5.02, 3.34, .15, .16)
    b.box(WOOD, RED, x, -7.26, 5.60, .13, .13, 1.18)
    profile(b, GOLD, GILT, x, -7.39, [(5.40, .015), (5.62, .17),
            (5.76, .10), (5.89, .19), (6.17, .06)], 8)
    onigawara(b, x, -7.28, 6.31)


def tower(b, x, y):
    b.box(WOOD, DARK, x, y, 5.73, 4.52, 4.52, .26)
    b.box(WOOD, RED, x, y, 5.88, 4.48, 4.48, .10)
    b.box(PLASTER, IVORY, x, y, 6.56, 3.40, 3.40, 1.98)
    for z, w, h in [(5.96, 3.63, .15), (6.22, 3.51, .10),
                    (7.05, 3.56, .14), (7.43, 3.85, .22)]:
        b.box(WOOD, RED, x, y, z, w, w, h)
    for i in range(4):
        a = i*PI/2
        ux, uy = round(math.cos(a)), round(math.sin(a))

        def p(t, d):
            return x+ux*t+uy*d, y+uy*t-ux*d

        b.box(WOOD, RED, *p(-1.70, 1.70), 6.56, .22, .22, 2.03)
        b.balustrade_seg(*p(-2.2, 2.2), *p(2.2, 2.2), 5.90, posts=7)
        for j in range(0 if b.low_poly else 7):
            b.cyl(GOLD, GILT, *p(-2.2+j*4.4/7, 2.2), 6.52, 6.60, .065, .035, 8)
        beam(b, PAPER, AMBER, p(-1.13, 1.715), p(1.13, 1.715), 6.64, .045, .73)
        for j in range(-5, 6):
            w = .085 if abs(j) == 5 else .038
            if b.low_poly:
                b.strip(WOOD, DARK, p(j*.23-w/2, 1.76), p(j*.23+w/2, 1.76), 6.64, .82)
                continue
            b.box(WOOD, DARK, *p(j*.23, 1.76), 6.64, w, w, .82)
        for z in (6.25, 6.63, 7.02):
            beam(b, WOOD, CINN, p(-1.20, 1.76), p(1.20, 1.76), z, .075, .065)
        for j in range(-2, 3):
            b.tokyō_bracket(*p(j*.78, 1.74), 6.70, a, .74)
        e0, e1 = (*p(-3.2, 3.2), 7.55), (*p(3.2, 3.2), 7.55)
        b.curved_roof_panel(TILE, SLATE, e0, e1, (*p(.09, .09), 9.55),
                            (*p(-.09, .09), 9.55), sag=.36,
                            corner_lift=.43, nu=22, nv=10)
        eave, hip = [], []
        steps = 6 if b.low_poly else 16
        for j in range(steps+1):
            u = j/steps
            eave.append((*p(6.4*u-3.2, 3.2), 7.55+.43*(2*u-1)**4 - .10))
            d = 3.2-3.11*u
            hip.append((*p(-d, d), 7.55+2*u-1.44*u*(1-u)+.43*(1-u)+.045))
        b.pipe(WOOD, DARK, eave, .115, 8)
        b.pipe(TILE, RIDGE, hip, .115, 8)
        onigawara(b, *p(-3.2, 3.2), 7.96)
    b.box(GOLD, GILT, x, y, 9.59, .55, .55, .12, .025)
    profile(b, GOLD, GILT, x, y, [(9.63, .24), (9.71, .29), (9.80, .15),
            (9.89, .10), (9.97, .19), (10.09, .21), (10.23, .115), (10.35, .012)])
    for j in range(12):
        a = j*PI/6
        b.cyl(GOLD, GILT, x+.20*math.cos(a), y+.20*math.sin(a),
              9.68, 9.86, .075, .012, 7)


def build_wings_and_towers(b: GeometryBuilder, include_decor=True, include_inline_lamps=True):
    rng = random.Random(1053)
    for s in (-1, 1):
        seen = set()
        for cx, cy, w, d in [(15.65, -.2, 17.7, 2.6), (23.2, -4.25, 2.6, 5.5)]:
            b.box(WOOD, DARK, s*cx, cy, 3.48, w+.12, d+.12, .18)
            b.box(WOOD, CINN, s*cx, cy, 4.95, w, d, .12)
        path = [(6.8, -1.5), (21.9, -1.5), (21.9, -7.0), (24.5, -7.0),
                (24.5, -1.5), (24.5, 1.1), (23.2, 1.1), (21.9, 1.1), (6.8, 1.1)]
        for a, c, n in zip(path, path[1:], (8, 3, 2, 3, 2, 1, 1, 8)):
            a, c = (s*a[0], a[1]), (s*c[0], c[1])
            gallery(b, *( (a, c) if s > 0 else (c, a) ), n, seen)
        beam(b, WOOD, RED, (s*21.9, -1.5), (s*23.2, -1.5), 3.33, .20, .23)
        wing_roof(b, s)
        tower(b, s*23.2, -.2)

        if include_inline_lamps:
            x, y = s*4.5, -5.1
            b.cyl(WOOD, DARK, x, y, 3.98, 4.67, .024)
            profile(b, SILK, "#FF5224", x, y, [(3.12, .15), (3.25, .29),
                    (3.54, .34), (3.83, .29), (3.98, .15)], 16)
            for z, r in [(3.10, .18), (3.53, .345), (3.96, .18)]:
                b.cyl(GOLD, GILT, x, y, z, z+.045, r, sides=16)
            b.cyl(SILK, RED, x, y, 2.81, 3.12, .045, .025, 8)

        if include_decor:
            x, y = s*27.5, -7.5
            b.pipe(WOOD, DARK, [(x, y, 0), (x+s*.14, y, 1.65), (x, y, 3.47)], .105)
            for j in range(13):
                a, r = j*2.4, rng.uniform(.35, 1.24)
                X, Y, Z = x+r*math.cos(a), y+r*math.sin(a), rng.uniform(2.45, 4.08)
                b.pipe(WOOD, DARK, [(x, y, 1.6), ((x+X)/2, (y+Y)/2, Z-.60),
                                    (X, Y, Z)], .037)
                for k in range(32):
                    cx, cy, cz = X+rng.uniform(-.42,.42), Y+rng.uniform(-.42,.42), Z+rng.uniform(-.22,.22)
                    a, r = rng.random()*2*PI, rng.uniform(.095,.21)
                    pts = [(cx+r*math.cos(a+i*PI/3), cy+r*math.sin(a+i*PI/3),
                            cz+.65*r*math.sin(i*PI/3)) for i in range(6)]
                    b.face(WOOD, pts, "#B8221A", rng.uniform(.65, 1.20))

    x, y = 23.2, -.2
    b.box(WOOD, DARK, x, y, 3.32, 2.72, .20, .22)
    b.cyl(GOLD, "#6B5A3C", x, y, 3.04, 3.27, .055)
    profile(b, GOLD, "#6B5A3C", x, y, [(2, .49), (2.08, .49), (2.16, .43),
            (2.72, .39), (2.91, .34), (3.02, .23), (3.08, .085)], 24)
    for z, r in [(2.08, .495), (2.22, .44), (2.78, .39)]:
        b.cyl(GOLD, GILT, x, y, z, z+.035, r, sides=24)


def add_swinging_silk_lamps():
    """Create separate SilkLeft / SilkRight pivot meshes under Chūdō eaves for Three.js wind sway."""
    lb = GeometryBuilder(low_poly=True)
    lb.cyl(SILK, "#6E3216", 0, 0, -.69, 0.0, .026, sides=6)
    profile(lb, SILK, "#FF5224", 0, 0, [(-1.55, .15), (-1.42, .29),
            (-1.13, .34), (-.84, .29), (-.69, .15)], 12)
    for z, r in [(-1.57, .18), (-1.14, .345), (-.71, .18)]:
        lb.cyl(SILK, "#E5B653", 0, 0, z, z+.045, r, sides=12)
    lb.cyl(SILK, "#AE3023", 0, 0, -1.86, -1.55, .045, .025, 6)
    records = lb.parts[SILK]
    verts, faces, colors = {}, [], []
    for record in records:
        pts = next(v for v in record if not isinstance(v, (str, int, float)))
        color = next(v for v in record if isinstance(v, str)).lstrip("#")
        shade = next((v for v in record if isinstance(v, (int, float))), 1.0)
        face = list(dict.fromkeys(verts.setdefault(tuple(p), len(verts)) for p in pts))
        if len(face) < 3:
            continue
        faces.append(face)
        colors.append(tuple(min(1, (int(color[i:i+2], 16)/255)**2.2*shade)
                            for i in (0, 2, 4))+(1,))
    mesh = bpy.data.meshes.new("PhoenixSilkLamp")
    mesh.from_pydata(list(verts), [], faces)
    mesh.update()
    mesh.uv_layers.new(name="UVMap")
    paint = mesh.color_attributes.new(name="Paint", type='BYTE_COLOR', domain='CORNER')
    mesh.color_attributes.active_color_index = 0
    for poly, color in zip(mesh.polygons, colors):
        for j in poly.loop_indices:
            paint.data[j].color = color
    mesh.materials.append(material(SILK))
    out_objs = []
    for side, name in ((-1, "SilkLeft"), (1, "SilkRight")):
        obj = bpy.data.objects.new(name, mesh)
        obj.location = (side * 4.5, -5.1, 4.67)
        bpy.context.collection.objects.link(obj)
        out_objs.append(obj)
    return out_objs


def material(name, cel=False):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    new, link = tree.nodes.new, tree.links.new
    paint, out = new("ShaderNodeVertexColor"), new("ShaderNodeOutputMaterial")
    paint.layer_name = "Paint"
    glow = {PAPER: 3.8, SILK: 3.2}.get(name, 0)
    if not cel:
        bs = new("ShaderNodeBsdfPrincipled")
        link(paint.outputs["Color"], bs.inputs["Base Color"])
        bs.inputs["Roughness"].default_value = .38 if name == GOLD else .79
        bs.inputs["Metallic"].default_value = .62 if name == GOLD else 0
        if glow:
            link(paint.outputs["Color"], bs.inputs["Emission Color"])
            bs.inputs["Emission Strength"].default_value = glow
        link(bs.outputs[0], out.inputs["Surface"])
        return mat

    em = new("ShaderNodeEmission")
    link(em.outputs[0], out.inputs["Surface"])
    if glow:
        link(paint.outputs[0], em.inputs["Color"])
        em.inputs["Strength"].default_value = glow
        return mat
    diffuse, rgb, ramp = new("ShaderNodeBsdfDiffuse"), new("ShaderNodeShaderToRGB"), new("ShaderNodeValToRGB")
    link(paint.outputs[0], diffuse.inputs["Color"])
    link(diffuse.outputs[0], rgb.inputs[0])
    link(rgb.outputs[0], ramp.inputs[0])
    cr = ramp.color_ramp
    cr.interpolation = 'CONSTANT'
    cr.elements.remove(cr.elements[1])
    for pos, v in [(0, .24), (.035, .55), (.12, .88), (.34, 1.08)]:
        stop = cr.elements[0] if pos == 0 else cr.elements.new(pos)
        stop.color = (v*.78, v*.87, v, 1) if pos == 0 else (v, v, v, 1)
    mul, add = new("ShaderNodeMixRGB"), new("ShaderNodeMixRGB")
    mul.blend_type, add.blend_type = 'MULTIPLY', 'ADD'
    mul.inputs[0].default_value = 1
    link(paint.outputs[0], mul.inputs[1])
    link(ramp.outputs[0], mul.inputs[2])
    rim, power = new("ShaderNodeLayerWeight"), new("ShaderNodeMath")
    power.operation = 'POWER'
    power.inputs[1].default_value = 4
    link(rim.outputs["Facing"], power.inputs[0])
    link(power.outputs[0], add.inputs[0])
    link(mul.outputs[0], add.inputs[1])
    add.inputs[2].default_value = (.22, .1496, .0748, 1)
    link(add.outputs[0], em.inputs[0])
    return mat


def assemble(b):
    objects = []
    for name, records in b.parts.items():
        verts, faces, colors = {}, [], []
        for record in records:
            pts = next(v for v in record if not isinstance(v, (str, int, float)))
            color = next(v for v in record if isinstance(v, str)).lstrip("#")
            shade = next((v for v in record if isinstance(v, (int, float))), 1.0)
            face = list(dict.fromkeys(verts.setdefault(tuple(p), len(verts)) for p in pts))
            if len(face) < 3:
                continue
            faces.append(face)
            colors.append(tuple(min(1, (int(color[i:i+2], 16)/255)**2.2*shade)
                                for i in (0, 2, 4))+(1,))
        if not faces:
            continue
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(list(verts), [], faces)
        mesh.validate(verbose=False)
        mesh.update()
        mesh.uv_layers.new(name="UVMap")
        paint = mesh.color_attributes.new(name="Paint", type='BYTE_COLOR', domain='CORNER')
        mesh.color_attributes.active_color_index = 0
        uv = mesh.uv_layers["UVMap"].data
        for poly, color in zip(mesh.polygons, colors):
            axis = max(range(3), key=lambda i: abs(poly.normal[i]))
            u, v = ((1, 2), (0, 2), (0, 1))[axis]
            for j in poly.loop_indices:
                co = mesh.vertices[mesh.loops[j].vertex_index].co
                uv[j].uv = (co[u]/3, co[v]/3)
                paint.data[j].color = color
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(material(name))
        objects.append(obj)
    return objects


def aim_camera(cam_obj, loc, target, lens):
    cam_obj.location = loc
    cam_obj.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam_obj.data.lens = lens


def setup_night(scene):
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 24
    scene.render.use_freestyle = True
    fs = bpy.context.view_layer.freestyle_settings
    fs.crease_angle = math.radians(130)
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new("Sumi")
    ls.select_silhouette = ls.select_border = ls.select_crease = True
    if not ls.linestyle:
        ls.linestyle = bpy.data.linestyles.new("Sumi Ink")
    ls.linestyle.color, ls.linestyle.thickness = (.035, .025, .025), 1.4
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = .15
    scene.world = world = bpy.data.worlds.new("Twilight")
    world.use_nodes = True
    tree = world.node_tree
    new, link = tree.nodes.new, tree.links.new
    tex, sep = new("ShaderNodeTexCoord"), new("ShaderNodeSeparateXYZ")
    link(tex.outputs["Generated"], sep.inputs[0])
    ramp = new("ShaderNodeValToRGB")
    lo, hi = ramp.color_ramp.elements
    lo.position, hi.position = .02, .56
    lo.color, hi.color = (.095, .042, .052, 1), (.012, .018, .044, 1)
    link(sep.outputs["Z"], ramp.inputs[0])
    link(ramp.outputs[0], tree.nodes["Background"].inputs["Color"])

    def light(name, kind, loc, color, energy, radius):
        data = bpy.data.lights.new(name, kind)
        obj = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(obj)
        obj.location, data.color, data.energy = loc, color, energy
        if kind == 'SUN':
            obj.rotation_euler = Vector((-6, 5, -9)).to_track_quat('-Z', 'Y').to_euler()
            data.angle = math.radians(6)
        else:
            data.shadow_soft_size = radius

    light("Moon", 'SUN', (12, -14, 22), (.55, .70, 1), 2.35, 0)
    for i, (loc, energy, radius) in enumerate([
        ((0, -4.8, 3.2), 780, 1.5), ((0, -8.4, 1.9), 190, .55),
        ((-15.2, -2.5, 3.6), 460, 1.2), ((15.2, -2.5, 3.6), 460, 1.2),
    ]):
        light(f"Amber {i}", 'POINT', loc, (1, .43, .13), energy, radius)


def main():
    game_glb = "--game-glb" in sys.argv
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    b = GeometryBuilder(low_poly=game_glb)
    build_courtyard_and_chudo(b, include_ground=not game_glb, include_lantern=not game_glb)
    build_wings_and_towers(b, include_decor=not game_glb, include_inline_lamps=not game_glb)
    objects = assemble(b)
    if game_glb:
        objects.extend(add_swinging_silk_lamps())
    bpy.context.view_layer.update()
    bounds = [Vector(p) for obj in objects for p in obj.bound_box]
    bbox = [tuple(round(f(p[i] for p in bounds), 3) for i in range(3)) for f in (min, max)]
    tris = sum(len(poly.vertices)-2 for obj in objects for poly in obj.data.polygons)
    if game_glb:
        game_out = ROOT.parent / "assets" / "models" / "phoenix_hall.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(game_out), export_format='GLB',
            export_animations=False, export_vertex_color='ACTIVE', export_yup=True,
        )
        print(f"Game GLB exported: {game_out} | {len(objects)} meshes | {tris:,} triangles | bbox={bbox}", flush=True)
        return
    bpy.ops.export_scene.gltf(
        filepath=str(OUT/"phoenix_hall_preview.glb"), export_format='GLB',
        export_animations=False, export_vertex_color='ACTIVE', export_yup=True,
    )
    setup_night(scene)
    for obj in objects:
        material(obj.data.materials[0].name, cel=True)
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    cam = bpy.data.objects.new("Phoenix Camera", bpy.data.cameras.new("Phoenix Camera"))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    views = [
        ("01_hero_3q_night", (23, -49, 16), (0, -.8, 4.0), 39),
        ("02_front_elevation", (0, -57, 6.3), (0, -.4, 4.6), 43),
        ("03_aerial_top", (0, -12, 56), (0, 0, 1.5), 41),
        ("04_corner_pavilion_closeup", (24, -18, 9.5), (14.7, -1.8, 5.1), 35),
    ]
    bounds = [Vector(p) for obj in objects for p in obj.bound_box]
    bbox = [tuple(round(f(p[i] for p in bounds), 3) for i in range(3)) for f in (min, max)]
    tris = sum(len(poly.vertices)-2 for obj in objects for poly in obj.data.polygons)
    print(f"Phoenix Hall | {len(objects)} meshes | {tris:,} triangles | bbox={bbox}", flush=True)
    aim_camera(cam, *views[0][1:])
    scene.render.filepath = str(OUT/f"render_{views[0][0]}.png")
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"phoenix_hall_preview.blend"))
    for name, loc, target, lens in views:
        aim_camera(cam, loc, target, lens)
        scene.render.filepath = str(OUT/f"render_{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
