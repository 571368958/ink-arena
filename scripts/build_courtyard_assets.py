"""Blender 5.3+: E:\blender\blender.exe -b --factory-startup --python scripts/build_courtyard_assets.py
Builds authentic Tang-Song / Kyoto mountain temple (山岳古刹) architecture matching vermilion_gate.glb:
  1. assets/models/temple_wings.glb  — Compact, historically grounded layout:
       • Low traditional tiled enclosure walls (黛瓦朱柱矮院墙 / Tsukijibei) flanking the compact central gate
         so the temple is NO LONGER a stretched 40m box and forest/mountain borrowed scenery breathes above!
       • Rhythmic glowing lattice peep-windows (暖光花窗) & hanging eaves wall lanterns (挂壁宫灯) for rich bokeh!
       • Asymmetrical East-side traditional open-timber Bell Tower (古刹重檐钟楼 / Shoro) with 4 inward-canted
         vermilion pillars, upturned barrel-tile roof, hanging antique bronze bell (梵钟) & warm interior lantern!
       • Twin bronze fire braziers / incense cauldrons (青铜烈火香炉) flanking the central mountain gate stairs!
  2. assets/models/valley_hills.glb  — Seamless surrounding autumn foothills synced with renderer_hd2d.js.
  3. assets/models/susuki_clump.glb  — Grounded multi-blade autumn susuki grass clump.
"""
from collections import defaultdict
from math import cos, sin, pi, tau, exp, sqrt
from pathlib import Path
from random import Random
import bpy
from mathutils import Vector

OUT_DIR = Path(__file__).resolve().parents[1] / 'assets' / 'models'


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_to_linear(tint, shade=1.0):
    return tuple(min(1.0, (int(tint[k:k + 2], 16) / 255.0) ** 2.2 * shade) for k in (0, 2, 4))


def export_mesh_parts(mesh_parts, out_path, smooth_mats=()):
    for name, parts in mesh_parts.items():
        positions, faces, colors, uvs = [], [], [], []
        for entry in parts:
            pts, tint, shade = entry[0], entry[1], entry[2]
            custom_uvs = entry[3] if len(entry) > 3 else None
            first = len(positions)
            positions.extend((x, -z, y) for x, y, z in pts)
            faces.append(list(range(first, len(positions))))
            if isinstance(tint, tuple):
                colors.extend((*c, 1.0) for c in tint)
            else:
                rgb = hex_to_linear(tint, shade)
                colors.extend([(*rgb, 1.0)] * len(pts))
            if custom_uvs is not None:
                uvs.extend(custom_uvs)
            else:
                a, b, c = map(Vector, pts[:3])
                n = (b - a).cross(c - a)
                axis = max(range(3), key=lambda i: abs(n[i]))
                for x, y, z in pts:
                    u, v = ((z, y), (x, -z), (x, y))[axis]
                    uvs.append((u / 3.0, v / 3.0))

        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(positions, [], faces)
        mesh.update()

        if name in smooth_mats:
            for poly in mesh.polygons:
                poly.use_smooth = True

        uv_layer = mesh.uv_layers.new()
        for loop, uv in zip(uv_layer.data, uvs):
            loop.uv = uv

        attr = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='POINT')
        for item, rgba in zip(attr.data, colors):
            item.color = rgba

        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        bsdf = nodes.get('Principled BSDF')
        paint = nodes.new('ShaderNodeVertexColor')
        paint.layer_name = 'Paint'
        mat.node_tree.links.new(paint.outputs['Color'], bsdf.inputs['Base Color'])
        if name == 'susuki_foliage':
            bsdf.inputs['Roughness'].default_value = 0.88
            bsdf.inputs['Specular IOR Level'].default_value = 0.14
        elif name == 'valley_terrain':
            bsdf.inputs['Roughness'].default_value = 0.96
            bsdf.inputs['Specular IOR Level'].default_value = 0.08
        mesh.materials.append(mat)

        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)

    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_animations=False,
        export_vertex_color='ACTIVE',
        export_yup=True,
    )
    print(f'[Blender] Exported {out_path} ({out_path.stat().st_size:,} bytes)')


# ==================== SHARED EXACT TERRAIN HEIGHT FUNCTION ====================
def sample_valley_height(x, z):
    dx = max(0.0, abs(x) - 17.1)
    dz_n = max(0.0, (-12.4) - z)
    if z > 12.2:
        south_drop = max(0.0, 1.0 - (z - 12.2) / 6.0)
        side_bank = min(1.0, dx / 7.5) * 0.60 * south_drop
        return -0.09 + side_bank + 0.06 * sin(x * 0.18) * cos(z * 0.22)

    if dx == 0.0 and dz_n == 0.0:
        return -0.14

    edge_d = sqrt(dx * dx + dz_n * dz_n)
    ramp = 1.0 - exp(-((edge_d / 3.0) ** 1.6))
    base_terrace = 0.92 + 0.44 * (1.0 - exp(-((dz_n / 3.8) ** 1.4)))

    north_hill = max(0.0, (-19.5 - z) / 36.0)
    flank_hill = max(0.0, (abs(x) - 21.0) / 44.0)
    undulation = (
        1.15 * sin(x * 0.095 + 0.6) * cos(z * 0.085 - 0.4)
        + 0.55 * sin(x * 0.21 - z * 0.17 + 1.1)
    )
    far_rise = (north_hill ** 1.45) * 8.2 + (flank_hill ** 1.55) * 5.8
    temple_pad = exp(-((x / 20.5) ** 4)) * exp(-(((z + 15.8) / 4.8) ** 2))
    raw_y = -0.12 + ramp * (base_terrace + far_rise + undulation * min(1.0, edge_d / 8.5))
    return raw_y * (1.0 - temple_pad * 0.92) + 1.24 * (temple_pad * 0.92)


# ==================== 1. AUTHENTIC COMPACT MOUNTAIN TEMPLE: LOW TILED WALLS + EAST BELL TOWER + BRAZIERS ====================
def build_temple_wings():
    reset_scene()
    parts = defaultdict(list)
    STONE, WOOD, GOLD, TILE, GLASS, LAMP = (
        'gate_granite', 'gate_lacquer', 'gate_bronze', 'gate_slate', 'gate_paper', 'gate_silk'
    )

    def face(mat, pts, color, shade=1.0):
        parts[mat].append((pts, color, shade))

    def box(mat, color, x, y, z, w, h, d, bevel=0.0):
        def loop(hy, inset):
            return [
                (x + a * (w / 2 - inset), y + hy, z + b * (d / 2 - inset))
                for a, b in ((-1, 1), (1, 1), (1, -1), (-1, -1))
            ]
        low = loop(-h / 2, 0.0)
        high = loop(h / 2 - bevel, 0.0)
        top = loop(h / 2, bevel)
        for i in range(4):
            j = (i + 1) % 4
            face(mat, [low[i], low[j], high[j], high[i]], color, 0.83)
            if bevel > 0:
                face(mat, [high[i], high[j], top[j], top[i]], color, 1.22)
        face(mat, top, color, 1.0)
        face(mat, low[::-1], color, 0.45)

    def turned(mat, color, x, y, z, profile, sides=12):
        rings = [
            [(x + r * cos(tau * i / sides), y + dy, z + r * sin(tau * i / sides)) for i in range(sides)]
            for r, dy in profile
        ]
        for k, (lo, hi) in enumerate(zip(rings, rings[1:])):
            for i in range(sides):
                j = (i + 1) % sides
                face(mat, [lo[i], hi[i], hi[j], lo[j]], color[k] if isinstance(color, list) else color, 1.0)
        face(mat, rings[0], color[0] if isinstance(color, list) else color)
        face(mat, rings[-1][::-1], color[-1] if isinstance(color, list) else color)

    def disk(mat, color, x, y, z, r, sides=8):
        face(mat, [(x + r * cos(tau * i / sides), y + r * sin(tau * i / sides), z) for i in range(sides)], color)

    def pipe(mat, color, path, r, sides=5):
        prev = None
        up = Vector((1, 0, 0) if abs(path[0][2] - path[-1][2]) > 1 else (0, 0, 1))
        for i, p in enumerate(path):
            tangent = (Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(0, i - 1)])).normalized()
            u = tangent.cross(up).normalized()
            v = tangent.cross(u)
            ring = [tuple(Vector(p) + r * (cos(tau * k / sides) * u + sin(tau * k / sides) * v)) for k in range(sides)]
            if prev:
                for j in range(sides):
                    face(mat, [prev[j - 1], prev[j], ring[j], ring[j - 1]], color)
            else:
                face(mat, ring[::-1], color)
            prev = ring
        face(mat, prev, color)

    def add_hanging_lantern(x, y, z, scale=1.0):
        """Warm crimson-amber palace lantern matching vermilion_gate.glb SilkLeft/SilkRight."""
        s = scale
        turned(LAMP, '6e3216', x, y, z, [(0.025 * s, -0.34 * s), (0.025 * s, 0.0)], 6)
        turned(LAMP, ['e09331', '752612', 'fcab30'], x, y - 0.34 * s, z,
               [(0.18 * s, -0.05 * s), (0.16 * s, 0.02 * s), (0.07 * s, 0.09 * s)], 10)
        turned(LAMP, ['a81804', 'f03208', 'ff7018', 'ff9b2e', 'ff6014', 'c41c06'],
               x, y - 0.72 * s, z,
               [(0.14 * s, -0.34 * s), (0.28 * s, -0.24 * s), (0.35 * s, -0.08 * s),
                (0.35 * s, 0.08 * s), (0.28 * s, 0.24 * s), (0.14 * s, 0.34 * s)], 14)
        turned(LAMP, ['ffb434', '712613'], x, y - 1.09 * s, z,
               [(0.10 * s, -0.08 * s), (0.17 * s, 0.04 * s)], 10)
        turned(LAMP, ['d42608', 'ff8414'], x, y - 1.24 * s, z,
               [(0.06 * s, -0.22 * s), (0.03 * s, 0.0)], 6)

    def add_low_tiled_wall(x0, x1, z_wall=-2.25, base_y=1.22):
        """Authentic Kyoto / Tang-Song low Tsukijibei courtyard enclosure wall (黛瓦朱柱矮院墙).
        Low height (~2.05m above podium) lets the compact central gate shine & borrowed forest scenery breathe!
        """
        cx = (x0 + x1) * 0.5
        span = abs(x1 - x0)
        # Weathered granite wall base plinth
        box(STONE, '969188', cx, base_y + 0.24, z_wall, span, 0.48, 0.72, 0.03)
        # Warm aged cream-earth / plaster wall body (classic Kyoto/Song contrast against dark tiles & crimson posts!)
        box(STONE, 'b8aea0', cx, base_y + 1.16, z_wall, span - 0.10, 1.38, 0.54)
        # Vermilion timber top beam & lower sill trim
        box(WOOD, '9a2c1c', cx, base_y + 1.88, z_wall, span + 0.16, 0.18, 0.68, 0.02)
        box(WOOD, '7d2216', cx, base_y + 0.50, z_wall, span + 0.08, 0.12, 0.62)

        # Rhythmic vermilion timber pilasters dividing wall into clean bays + small warm glowing lattice peep-windows!
        bays = max(2, int(round(span / 4.2)))
        bay_w = span / bays
        for i in range(bays + 1):
            px = x0 + i * bay_w
            box(WOOD, 'b5321a', px, base_y + 1.18, z_wall, 0.24, 1.48, 0.64, 0.02)
            box(GOLD, 'd69a44', px, base_y + 1.82, z_wall + 0.33, 0.16, 0.08, 0.03)

        for i in range(bays):
            bx = x0 + (i + 0.5) * bay_w
            # Small authentic recessed temple flower-lattice window (花窗) emitting warm amber bokeh glow!
            box(GLASS, 'f5a53c', bx, base_y + 1.24, z_wall + 0.24, 1.12, 0.64, 0.08)
            box(WOOD, '5a2216', bx, base_y + 1.58, z_wall + 0.28, 1.24, 0.08, 0.09)
            box(WOOD, '5a2216', bx, base_y + 0.90, z_wall + 0.28, 1.24, 0.08, 0.09)
            for mx in (-0.56, -0.19, 0.19, 0.56):
                box(WOOD, '5a2216', bx + mx, base_y + 1.24, z_wall + 0.28, 0.055, 0.68, 0.08)
            box(WOOD, '5a2216', bx, base_y + 1.24, z_wall + 0.28, 1.16, 0.05, 0.08)
            # Warm hanging eaves wall lantern centered above alternate bays!
            if i % 2 == 0:
                box(WOOD, '8b2718', bx, base_y + 2.02, z_wall + 0.56, 0.10, 0.10, 0.64)
                add_hanging_lantern(bx, base_y + 1.98, z_wall + 0.80, scale=0.68)

        # Sloped double-sided curved dark slate barrel-tile wall coping roof (黛瓦墙檐)
        eave_y = base_y + 2.04
        ridge_y = base_y + 2.58
        ribs = max(14, int(round(span / 0.38)))
        for side_z in (1, -1):
            def wpt(i, j):
                frac = i / ribs
                u = j / 3.0
                x = x0 + span * frac
                y = eave_y + (ridge_y - eave_y) * (u ** 1.35)
                z = z_wall + side_z * (0.94 * (1.0 - u))
                return (x, y, z)
            for i in range(ribs + 1):
                path = [wpt(i, j) for j in range(4)]
                pipe(TILE, '82848a', path, 0.058, 5)
                if side_z > 0:
                    px, py, pz = path[0]
                    disk(GOLD, 'c99044', px, py, pz + 0.01, 0.036, 6)
                if i < ribs:
                    for j in range(3):
                        pts = [path[j], wpt(i + 1, j), wpt(i + 1, j + 1), path[j + 1]]
                        face(TILE, pts if side_z > 0 else pts[::-1], '55585f')
        # Top tile ridge capping beam
        pipe(TILE, '626063', [(x0, ridge_y + 0.04, z_wall), (x1, ridge_y + 0.04, z_wall)], 0.11, 6)

    def add_bell_tower(cx, cz, base_y=1.24):
        """Traditional Open-Timber 2-Tier Mountain Temple Bell Tower (东侧古刹钟楼 / Shoro)
        Compact square footprint (4.6m x 4.6m), rising proudly above the east tiled wall!
        """
        # 1. Stepped battered granite stone platform (石台基)
        box(STONE, '969188', cx, base_y + 0.65, cz, 5.4, 1.30, 5.4, 0.06)
        box(STONE, 'b2aba0', cx, base_y + 1.36, cz, 4.9, 0.18, 4.9, 0.04)
        deck_y = base_y + 1.46

        # 2. Four sturdy inward-inclined (侧脚) cylindrical vermilion columns with bronze collars!
        p_off = 1.85
        col_h = 3.25
        for sx in (-1, 1):
            for sz in (-1, 1):
                bx, bz = cx + sx * p_off, cz + sz * p_off
                turned(STONE, 'beb9af', bx, deck_y, bz, [(0.36, 0), (0.36, 0.14), (0.28, 0.24)], 10)
                # Slight inward cant at top (real Tang/Kyoto shoro engineering!)
                rings = []
                for k in range(4):
                    u = k / 3.0
                    rx = bx - sx * 0.10 * u
                    rz = bz - sz * 0.10 * u
                    r = 0.24 - 0.025 * u
                    rings.append([(rx + r * cos(tau * i / 12), deck_y + 0.22 + u * col_h, rz + r * sin(tau * i / 12)) for i in range(12)])
                for lo, hi in zip(rings, rings[1:]):
                    for i in range(12):
                        j = (i + 1) % 12
                        face(WOOD, [lo[i], hi[i], hi[j], lo[j]], 'ee4020')
                turned(GOLD, 'efaa4c', bx - sx * 0.09, deck_y + col_h, bz - sz * 0.09, [(0.24, 0), (0.24, 0.07)], 12)

        # Low vermilion timber parapet around the open belfry deck
        for sz in (-1, 1):
            box(WOOD, '9a2c1c', cx, deck_y + 0.62, cz + sz * p_off, p_off * 2.0, 0.12, 0.12)
            box(WOOD, '741f14', cx, deck_y + 0.34, cz + sz * p_off, p_off * 2.0, 0.08, 0.09)
        for sx in (-1, 1):
            box(WOOD, '9a2c1c', cx + sx * p_off, deck_y + 0.62, cz, 0.12, 0.12, p_off * 2.0)
            box(WOOD, '741f14', cx + sx * p_off, deck_y + 0.34, cz, 0.09, 0.08, p_off * 2.0)

        # Upper tie beams & dougong brackets supporting the sweeping hip-and-gable roof
        beam_y = deck_y + col_h + 0.28
        for sz in (-1, 1):
            box(WOOD, 'b43417', cx, beam_y, cz + sz * (p_off - 0.10), 4.1, 0.32, 0.36)
        for sx in (-1, 1):
            box(WOOD, 'b43417', cx + sx * (p_off - 0.10), beam_y, cz, 0.36, 0.32, 4.1)
        # Cross beam holding the bronze bell
        box(WOOD, '7d2216', cx, beam_y + 0.06, cz, 3.8, 0.28, 0.32)

        # 3. Sculpted Antique Bronze Temple Bell (梵钟) suspended in center + warm golden interior lanterns!
        turned(GOLD, '5a4b34', cx, beam_y - 0.24, cz, [(0.12, 0.0), (0.14, 0.26)], 8)  # bell hanger
        turned(GOLD, ['7b6742', '9c824e', '6f5c3a', '8e7647', 'c29d52'],
               cx, deck_y + 1.15, cz,
               [(0.72, 0.0), (0.68, 0.35), (0.62, 0.85), (0.56, 1.35), (0.42, 1.65), (0.14, 1.82)], 16)
        # Warm glowing interior amber lantern illuminating the bronze bell from within (gorgeous upper bokeh beacon!)
        add_hanging_lantern(cx - 1.15, beam_y - 0.12, cz + 1.15, scale=0.72)
        add_hanging_lantern(cx + 1.15, beam_y - 0.12, cz + 1.15, scale=0.72)

        # 4. Sweeping Upturned Square Hip-and-Gable Barrel-Tile Roof (重檐钟楼飞檐)
        eave_y = beam_y + 0.42
        ridge_y = eave_y + 2.35
        hw_bot, hd_bot = 3.65, 3.65
        hw_top, hd_top = 1.45, 0.16
        steps = 5

        def rpt(u, v):
            sag = sin(u * pi) * 0.28
            y = ridge_y + (eave_y - ridge_y) * u - sag
            hw = hw_top + (hw_bot - hw_top) * (u ** 0.90)
            hd = hd_top + (hd_bot - hd_top) * (u ** 0.90)
            lift = 0.44 * (u ** 3.2) * (abs(v) ** 2.4)
            return hw, hd, y + lift

        # Front & Back slopes with rib lines
        for sz in (1, -1):
            for iu in range(steps):
                u0, u1 = iu / steps, (iu + 1) / steps
                for iv in range(-4, 4):
                    v0, v1 = iv / 4.0, (iv + 1) / 4.0
                    hw0, hd0, y00 = rpt(u0, v0)
                    _, _, y01 = rpt(u0, v1)
                    hw1, hd1, y10 = rpt(u1, v0)
                    _, _, y11 = rpt(u1, v1)
                    p00 = (cx + v0 * hw0, y00, cz + sz * hd0)
                    p01 = (cx + v1 * hw0, y01, cz + sz * hd0)
                    p11 = (cx + v1 * hw1, y11, cz + sz * hd1)
                    p10 = (cx + v0 * hw1, y10, cz + sz * hd1)
                    face(TILE, [p00, p10, p11, p01] if sz > 0 else [p00, p01, p11, p10], '5c5e64')
            # Prominent barrel-tile ribs on front slope
            if sz > 0:
                for iv in range(-6, 7):
                    v = iv / 6.0
                    rib = [(cx + v * rpt(u / 4.0, v)[0], rpt(u / 4.0, v)[2] + 0.04, cz + rpt(u / 4.0, v)[1]) for u in range(5)]
                    pipe(TILE, '8a8c90', rib, 0.055, 5)
                    disk(GOLD, 'd19644', rib[-1][0], rib[-1][1], rib[-1][2] + 0.015, 0.042, 6)

        # Left & Right hip slopes
        for sx in (-1, 1):
            for iu in range(steps):
                u0, u1 = iu / steps, (iu + 1) / steps
                for iv in range(-3, 3):
                    v0, v1 = iv / 3.0, (iv + 1) / 3.0
                    hw0, hd0, y00 = rpt(u0, v0)
                    _, _, y01 = rpt(u0, v1)
                    hw1, hd1, y10 = rpt(u1, v0)
                    _, _, y11 = rpt(u1, v1)
                    p00 = (cx + sx * hw0, y00, cz + v0 * hd0)
                    p01 = (cx + sx * hw0, y01, cz + v1 * hd0)
                    p11 = (cx + sx * hw1, y11, cz + v1 * hd1)
                    p10 = (cx + sx * hw1, y10, cz + v0 * hd1)
                    face(TILE, [p00, p01, p11, p10] if sx > 0 else [p00, p10, p11, p01], '55575d')

        # Main ridge + gilded finials (鸱吻) + gold upturned corner horns
        pipe(TILE, '686160', [(cx - hw_top - 0.1, ridge_y + 0.08, cz), (cx + hw_top + 0.1, ridge_y + 0.08, cz)], 0.15, 6)
        for sx in (-1, 1):
            box(GOLD, 'e6ad4c', cx + sx * (hw_top + 0.12), ridge_y + 0.34, cz, 0.22, 0.42, 0.22, 0.03)
            # Front upturned bronze eaves tips
            _, _, cy = rpt(1.0, 1.0)
            pipe(GOLD, 'e0a13e', [
                (cx + sx * hw_bot, cy, cz + hd_bot),
                (cx + sx * (hw_bot + 0.18), cy + 0.18, cz + hd_bot + 0.12),
                (cx + sx * (hw_bot + 0.22), cy + 0.40, cz + hd_bot + 0.16),
            ], 0.052, 5)

    def add_bronze_brazier(x, y, z):
        """Ornate Temple Bronze Fire Brazier / Incense Cauldron (青铜烈火香炉) with glowing ember bowl!"""
        # 3 bronze tripod legs
        for k in range(3):
            a = tau * k / 3.0 + 0.3
            lx, lz = x + cos(a) * 0.28, z + sin(a) * 0.28
            turned(GOLD, '4a3e2c', lx, y, lz, [(0.075, 0), (0.06, 0.42)], 6)
        # Main rounded bronze cauldron belly
        turned(GOLD, ['3e3426', '5e4f36', '8a7246', '544630'],
               x, y + 0.36, z,
               [(0.22, 0.0), (0.44, 0.14), (0.48, 0.34), (0.40, 0.48), (0.48, 0.54)], 12)
        # Glowing incandescent fiery ember coal mound inside cauldron!
        turned(LAMP, ['ff4c0a', 'ff9b24', 'ffe37a'],
               x, y + 0.84, z,
               [(0.34, 0.0), (0.28, 0.12), (0.14, 0.22), (0.02, 0.26)], 10)

    # 1. Flanking Low Traditional Tiled Courtyard Walls (compact & authentic — NO 40m long hall!)
    add_low_tiled_wall(-18.2, -6.25, z_wall=-2.25, base_y=1.22)
    add_low_tiled_wall(  6.25, 18.2, z_wall=-2.25, base_y=1.22)

    # 2. Asymmetrical East-Side Open-Timber Bell Tower (东侧重檐钟楼) rising behind the low east tiled wall!
    add_bell_tower(cx=12.4, cz=-6.2, base_y=1.24)

    # 3. Twin Bronze Fire Braziers flanking the central gate stone steps!
    add_bronze_brazier(-5.2, 0.0, 0.85)
    add_bronze_brazier( 5.2, 0.0, 0.85)

    export_mesh_parts(parts, OUT_DIR / 'temple_wings.glb')


# ==================== 2. SEAMLESS SURROUNDING VALLEY HILLS ====================
def build_valley_hills():
    reset_scene()
    parts = defaultdict(list)

    nx, nz = 60, 46
    x_min, x_max = -66.0, 66.0
    z_min, z_max = -56.0, 30.0

    def sample_color(x, y, z):
        moss = 0.5 + 0.5 * sin(x * 0.23 + z * 0.19)
        elev = max(0.0, min(1.0, (y - 0.9) / 6.5))
        c_earth = (0.26, 0.20, 0.16)
        c_moss = (0.18, 0.21, 0.14)
        c_ridge = (0.12, 0.15, 0.18)
        r = (c_earth[0] * (1 - moss * 0.48) + c_moss[0] * (moss * 0.48)) * (1 - elev * 0.65) + c_ridge[0] * (elev * 0.65)
        g = (c_earth[1] * (1 - moss * 0.48) + c_moss[1] * (moss * 0.48)) * (1 - elev * 0.65) + c_ridge[1] * (elev * 0.65)
        b = (c_earth[2] * (1 - moss * 0.48) + c_moss[2] * (moss * 0.48)) * (1 - elev * 0.65) + c_ridge[2] * (elev * 0.65)
        return (r, g, b)

    grid, cols = [], []
    for iz in range(nz + 1):
        z = z_min + (z_max - z_min) * (iz / nz)
        row_p, row_c = [], []
        for ix in range(nx + 1):
            x = x_min + (x_max - x_min) * (ix / nx)
            y = sample_valley_height(x, z)
            row_p.append((x, y, z))
            row_c.append(sample_color(x, y, z))
        grid.append(row_p)
        cols.append(row_c)

    for iz in range(nz):
        for ix in range(nx):
            p00, p10 = grid[iz][ix], grid[iz][ix + 1]
            p11, p01 = grid[iz + 1][ix + 1], grid[iz + 1][ix]
            c00, c10 = cols[iz][ix], cols[iz][ix + 1]
            c11, c01 = cols[iz + 1][ix + 1], cols[iz + 1][ix]
            if max(p00[1], p10[1], p11[1], p01[1]) < -0.135 and abs(p00[0]) < 15.2 and -10.8 < p00[2] < 10.8:
                continue
            uvs = [
                (p00[0] / 9.5, -p00[2] / 9.5),
                (p01[0] / 9.5, -p01[2] / 9.5),
                (p11[0] / 9.5, -p11[2] / 9.5),
                (p10[0] / 9.5, -p10[2] / 9.5),
            ]
            parts['valley_terrain'].append(([p00, p01, p11, p10], (c00, c01, c11, c10), 1.0, uvs))

    export_mesh_parts(parts, OUT_DIR / 'valley_hills.glb', smooth_mats=('valley_terrain',))


if __name__ == '__main__':
    build_temple_wings()
    build_valley_hills()
    print('[Blender] Compact mountain temple walls, east bell tower, braziers & hills exported!')
