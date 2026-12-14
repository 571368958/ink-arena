"""Blender 5.3+: E:\blender\blender.exe -b --factory-startup --python scripts/build_courtyard_assets.py
Generates cohesive HD-2D temple complex assets sharing 100% identical architectural grammar with vermilion_gate.glb:
  1. assets/models/temple_wings.glb  — Seamless West & East covered vermilion corridors + matching wing halls (东西连廊配殿)
                                       physically joining vermilion_gate.glb at x = ±6.2 into ONE unified ancient temple!
  2. assets/models/valley_hills.glb  — Seamless surrounding autumn foothills using an exact closed-form height function
                                       mirrored in renderer_hd2d.js so ZERO trees/plants can ever float!
  3. assets/models/susuki_clump.glb  — Dense grounded multi-blade autumn susuki clump.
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
# Mirrored identically in src/renderer_hd2d.js -> guarantees ZERO floating trees/plants anywhere!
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
    # Keep the unified north temple complex terrace (x in [-20, 20], z in [-19, -12.4]) cleanly level at y ~ 1.24!
    temple_pad = exp(-((x / 20.5) ** 4)) * exp(-(((z + 15.8) / 4.8) ** 2))
    raw_y = -0.12 + ramp * (base_terrace + far_rise + undulation * min(1.0, edge_d / 8.5))
    return raw_y * (1.0 - temple_pad * 0.92) + 1.24 * (temple_pad * 0.92)


# ==================== 1. UNIFIED TEMPLE WINGS & VERMILION CORRIDORS ====================
# Uses the EXACT same material IDs, colors, turned columns, fine warm lattice screens,
# curved barrel-tile roofs & bronze finials as scripts/build_gate.py!
def build_temple_wings():
    reset_scene()
    rng = Random(736)
    parts = defaultdict(list)
    STONE, WOOD, GOLD, TILE, GLASS = (
        'gate_granite', 'gate_lacquer', 'gate_bronze', 'gate_slate', 'gate_paper'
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

    def pipe(mat, color, path, r, sides=6):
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

    def add_column(x, z, base_y=1.23, col_h=2.92, col_r=0.26):
        turned(STONE, 'beb9af', x, base_y, z, [(col_r + 0.14, 0), (col_r + 0.14, 0.15), (col_r + 0.05, 0.22), (col_r + 0.02, 0.36)])
        turned(WOOD, 'ee4020', x, base_y + 0.34, z, [(col_r, 0), (col_r * 0.91, col_h)], 14)
        for dy in (0.43, 0.58, col_h + 0.10, col_h + 0.22):
            turned(GOLD, 'efaa4c', x, base_y + dy, z, [(col_r + 0.015, 0), (col_r + 0.015, 0.05)])

    def add_lattice_bay(cx, z_front, width, base_y=1.43, glass_h=1.82):
        """Exact vermilion_gate.glb warm amber-orange gradient shoji lattice bay!"""
        bands = ('a04b19', 'c97325', 'e58930', 'db832a', 'ba6120', '9b4518')
        band_h = glass_h / len(bands)
        y0 = base_y + 0.72
        for i, tint in enumerate(bands):
            box(GLASS, tint, cx, y0 + (i + 0.5) * band_h, z_front - 0.10, width - 0.12, band_h, 0.10)
        # Fine dark-lacquer vertical & horizontal shoji lattice mullions (matching central gate density!)
        v_count = max(6, int(round(width / 0.28)))
        for i in range(v_count + 1):
            mx = cx - width * 0.48 + (width * 0.96) * (i / v_count)
            box(WOOD, '603023', mx, y0 + glass_h * 0.5, z_front, 0.046, glass_h + 0.06, 0.09)
        for i in range(7):
            my = y0 + glass_h * (i / 6.0)
            box(WOOD, '612717', cx, my, z_front - 0.01, width - 0.06, 0.052, 0.085)
        # Red lacquer apron & lintel rails
        for y in (base_y, base_y + 0.66, y0 + glass_h + 0.08):
            box(WOOD, '9f3120', cx, y, z_front + 0.04, width + 0.12, 0.18, 0.24, 0.02)
        # Solid red wainscoting panel below lattice
        box(WOOD, '8e2517', cx, base_y + 0.33, z_front - 0.04, width, 0.54, 0.14)

    def add_barrel_roof(x0, x1, eave_y, ridge_h, z_front, depth, flare_left=0.0, flare_right=0.0):
        """Exact vermilion_gate.glb curved slate roof with cylindrical barrel tiles (筒瓦) & gold trim!"""
        span = x1 - x0
        ribs = max(12, int(round(span / 0.31)))
        def pt(i, j):
            frac = i / ribs
            u = j / 6.0
            x = x0 + span * frac
            # Subtle eaves corner flare only at outer free ends!
            fl = flare_left * ((1.0 - frac) ** 4) + flare_right * (frac ** 4)
            y = eave_y + fl + ridge_h * (u ** 1.85)
            z = z_front - depth * u
            return (x, y, z)

        for i in range(ribs + 1):
            path = [pt(i, j) for j in range(7)]
            pipe(TILE, '8d8d90', path, 0.078, 6)
            px, py, pz = path[0]
            disk(GOLD, 'cc9247', px, py, pz + 0.012, 0.045)
            if i < ribs:
                for j in range(6):
                    face(TILE, [path[j], pt(i + 1, j), pt(i + 1, j + 1), path[j + 1]], '5c5e64')
                a, b = path[0], pt(i + 1, 0)
                face(WOOD, [(a[0], a[1] - 0.19, a[2]), (b[0], b[1] - 0.19, b[2]), b, a], '5e2719')
        pipe(GOLD, 'edab4d', [(x, y - 0.14, z + 0.02) for x, y, z in (pt(i, 0) for i in range(ribs + 1))], 0.032)
        pipe(TILE, '686160', [pt(i, 6) for i in range(ribs + 1)], 0.145)

    # Build BOTH symmetrical connected temple wings (Left s = -1, Right s = +1) anchored straight to central gate (x = ±6.2)!
    for s in (-1, 1):
        # 1. Continuous granite stone foundation podium joining seamlessly to central gate podium (x = ±6.2..±19.4)
        cx_pod = s * 12.8
        box(STONE, '99968d', cx_pod, 0.62, -4.55, 13.4, 1.24, 5.95, 0.04)

        # 2. Covered Vermilion Connecting Corridor (朱漆连廊: x = ±6.1..±10.6)
        corr_cx = s * 8.35
        # Solid deep-crimson back hall wall behind corridor
        box(WOOD, '462423', corr_cx, 2.75, -4.75, 4.65, 3.05, 3.65)
        add_lattice_bay(corr_cx, -2.55, 4.10, base_y=1.40, glass_h=1.55)
        add_column(s * 8.35, -2.18, base_y=1.23, col_h=2.55, col_r=0.23)
        # Corridor front beam + bracket eaves
        box(WOOD, 'b43417', corr_cx, 3.92, -2.25, 4.75, 0.34, 0.62)
        for bx in (s * 7.1, s * 8.35, s * 9.6):
            box(WOOD, 'ce4021', bx, 4.10, -2.05, 0.44, 0.18, 0.95)
            box(GOLD, 'd4933c', bx, 4.10, -1.56, 0.20, 0.07, 0.03)
        # Corridor low wooden veranda balustrade
        box(WOOD, '9f3120', corr_cx, 1.72, -1.96, 4.45, 0.10, 0.12)
        box(WOOD, '7a2315', corr_cx, 1.48, -1.96, 4.45, 0.07, 0.08)
        # Corridor curved barrel-tile roof tucked cleanly under the central gate & side hall eaves!
        cx0, cx1 = (6.0, 10.75) if s > 0 else (-10.75, -6.0)
        add_barrel_roof(cx0, cx1, eave_y=4.34, ridge_h=1.18, z_front=-0.85, depth=3.85)

        # 3. Matching Vermilion Side Wing Hall (东西配殿: x = ±10.5..±18.9)
        hall_cx = s * 14.7
        box(WOOD, '462423', hall_cx, 3.00, -4.55, 8.45, 3.55, 4.45)
        # Twin ornate vermilion side-hall doors in center of wing hall
        for ds in (-1, 1):
            for i in range(4):
                box(WOOD, rng.choice(['c0331d', 'a62c15', 'bb2b18']),
                    hall_cx + ds * (0.14 + i * 0.27), 2.78, -2.28, 0.26, 2.86, 0.18, 0.015)
            for y in (1.56, 2.04, 3.56, 4.02):
                box(WOOD, '8c2416', hall_cx + ds * 0.56, y, -2.16, 1.06, 0.12, 0.09)
                for i in range(3):
                    disk(GOLD, 'ffc16a', hall_cx + ds * (0.24 + i * 0.30), y, -2.11, 0.042)
            # Brass door ring
            disk(GOLD, 'ffbc51', hall_cx + ds * 0.34, 2.82, -2.11, 0.17, 10)
            disk(GOLD, '6a270c', hall_cx + ds * 0.34, 2.82, -2.10, 0.11, 10)

        # Two glowing warm-orange fine shoji lattice bays flanking the wing hall doors!
        add_lattice_bay(hall_cx - 2.65, -2.25, 2.48, base_y=1.43, glass_h=1.84)
        add_lattice_bay(hall_cx + 2.65, -2.25, 2.48, base_y=1.43, glass_h=1.84)

        # Four cylindrical turned vermilion columns with stone drum bases & gold bands!
        for off in (-3.95, -1.28, 1.28, 3.95):
            add_column(hall_cx + off, -1.96, base_y=1.23, col_h=2.92, col_r=0.26)

        # Wing hall lintel beam, gilded plaque & dougong eaves brackets
        box(WOOD, 'b43417', hall_cx, 4.30, -2.02, 8.75, 0.38, 0.68)
        for i in range(-3, 4):
            bx = hall_cx + i * 1.24
            for j in range(2):
                box(WOOD, 'ce4021', bx, 4.48 + j * 0.12, -1.86 + j * 0.14, 0.40 + j * 0.24, 0.14, 0.98 + j * 0.34)
                box(GOLD, 'd4933c', bx, 4.48 + j * 0.12, -1.36 + j * 0.31, 0.21, 0.068, 0.03)
        # Gold-framed dark-lacquer plaque over wing hall doorway
        box(GOLD, 'f6b654', hall_cx, 4.26, -1.62, 1.86, 0.44, 0.11)
        box(WOOD, '451b12', hall_cx, 4.26, -1.56, 1.76, 0.36, 0.05)

        # Wing hall curved barrel-tile roof with outer upturned bronze horn finial!
        hx0, hx1 = (10.15, 19.35) if s > 0 else (-19.35, -10.15)
        add_barrel_roof(
            hx0, hx1,
            eave_y=4.82,
            ridge_h=1.42,
            z_front=-0.38,
            depth=4.35,
            flare_left=0.58 if s < 0 else 0.14,
            flare_right=0.58 if s > 0 else 0.14,
        )
        # Upturned bronze eaves tip at outer corner
        outer_x = s * 19.35
        pipe(GOLD, 'd79836', [(outer_x, 5.40, -0.38), (outer_x + s * 0.18, 5.56, -0.38), (outer_x + s * 0.22, 5.78, -0.38)], 0.055)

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
        c_earth = (0.28, 0.22, 0.17)
        c_moss = (0.19, 0.22, 0.15)
        c_ridge = (0.13, 0.16, 0.18)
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


# ==================== 3. SCULPTED NATURAL AUTUMN SUSUKI CLUMP ====================
def build_susuki_clump():
    reset_scene()
    rng = Random(918)
    parts = defaultdict(list)

    def add_blade(base_x, base_z, yaw, length, width, arch, lean_x, c_base, c_mid, c_tip):
        segs = 4
        dx, dz = cos(yaw), sin(yaw)
        px, pz = -dz, dx
        prev_l = prev_r = prev_c = None
        for i in range(segs + 1):
            u = i / segs
            r_out = length * (0.28 * u + 0.72 * arch * (u ** 1.45))
            y = length * (1.10 * u - 0.46 * arch * (u ** 2.15))
            w = width * (1.0 - 0.85 * (u ** 1.3)) * (0.75 + 0.35 * sin(u * pi))
            cx = base_x + dx * r_out + lean_x * (u ** 1.9)
            cz = base_z + dz * r_out
            p_l = (cx - px * w, max(-0.08, y), cz - pz * w)
            p_r = (cx + px * w, max(-0.08, y), cz + pz * w)
            if u < 0.5:
                k = u * 2.0
                col = tuple(c_base[j] * (1 - k) + c_mid[j] * k for j in range(3))
            else:
                k = (u - 0.5) * 2.0
                col = tuple(c_mid[j] * (1 - k) + c_tip[j] * k for j in range(3))
            if prev_l is not None:
                parts['susuki_foliage'].append((
                    [prev_l, prev_r, p_r, p_l],
                    (prev_c, prev_c, col, col),
                    1.0,
                    [(0, (i - 1) / segs), (1, (i - 1) / segs), (1, u), (0, u)],
                ))
            prev_l, prev_r, prev_c = p_l, p_r, col

    def add_plume_stalk(base_x, base_z, yaw, height, arch, lean_x):
        c_stem_b = hex_to_linear('383526')
        c_stem_t = hex_to_linear('685d44')
        c_plume_b = hex_to_linear('8a7a5c')
        c_plume_m = hex_to_linear('b5a587')
        c_plume_t = hex_to_linear('cec3ac')
        add_blade(base_x, base_z, yaw, height * 0.70, 0.022, arch * 0.65, lean_x * 0.7, c_stem_b, c_stem_t, c_plume_b)
        u_start = 0.66
        dx, dz = cos(yaw), sin(yaw)
        r0 = height * (0.24 * u_start + 0.55 * arch * (u_start ** 1.45))
        y0 = height * (1.02 * u_start - 0.36 * arch * (u_start ** 2.15))
        sx = base_x + dx * r0 + lean_x * 0.52
        sz = base_z + dz * r0
        plume_len = height * 0.40
        for fin in range(3):
            fyaw = yaw + fin * (pi / 3.0)
            px, pz = -sin(fyaw), cos(fyaw)
            segs = 4
            prev_l = prev_r = prev_c = None
            for i in range(segs + 1):
                u = i / segs
                env = sin(u * pi) ** 0.72
                w = 0.060 * env + 0.005
                cx = sx + (dx * 0.24 * plume_len + lean_x * 0.48) * (u ** 1.2)
                cz = sz + (dz * 0.24 * plume_len) * (u ** 1.2)
                cy = y0 + plume_len * (u * 0.90 - 0.16 * (u ** 2))
                p_l = (cx - px * w, cy, cz - pz * w)
                p_r = (cx + px * w, cy, cz + pz * w)
                col = tuple(
                    (c_plume_b[j] * (1 - u * 2) + c_plume_m[j] * (u * 2)) if u < 0.5
                    else (c_plume_m[j] * (1 - (u - 0.5) * 2) + c_plume_t[j] * ((u - 0.5) * 2))
                    for j in range(3)
                )
                if prev_l is not None:
                    parts['susuki_foliage'].append((
                        [prev_l, prev_r, p_r, p_l],
                        (prev_c, prev_c, col, col),
                        1.0,
                        [(0, (i - 1) / segs), (1, (i - 1) / segs), (1, u), (0, u)],
                    ))
                prev_l, prev_r, prev_c = p_l, p_r, col

    # Deeply rooted mossy root mound (extends to y=-0.12 so clumps NEVER float on sloped banks!)
    mound_sides = 8
    mound_r = 0.36
    c_mound_b = hex_to_linear('26231a')
    c_mound_t = hex_to_linear('3e3d28')
    top_pt = (0.0, 0.12, 0.0)
    for i in range(mound_sides):
        a0, a1 = tau * i / mound_sides, tau * (i + 1) / mound_sides
        p0 = (cos(a0) * mound_r, -0.12, sin(a0) * mound_r)
        p1 = (cos(a1) * mound_r, -0.12, sin(a1) * mound_r)
        parts['susuki_foliage'].append(([p0, p1, top_pt], (c_mound_b, c_mound_b, c_mound_t), 1.0, [(0, 0), (1, 0), (0.5, 1)]))

    leaf_palettes = [
        (hex_to_linear('26291c'), hex_to_linear('4b4c2d'), hex_to_linear('7a6b42')),
        (hex_to_linear('2c261c'), hex_to_linear('56462e'), hex_to_linear('8c6d44')),
        (hex_to_linear('232820'), hex_to_linear('3c452e'), hex_to_linear('686541')),
    ]
    for i in range(28):
        ang = tau * (i / 28.0) + rng.uniform(-0.14, 0.14)
        rad = rng.uniform(0.03, 0.24)
        cb, cm, ct = rng.choice(leaf_palettes)
        add_blade(cos(ang) * rad, sin(ang) * rad, ang, rng.uniform(0.50, 0.98), rng.uniform(0.032, 0.052),
                  rng.uniform(0.55, 1.05), rng.uniform(0.12, 0.28), cb, cm, ct)

    for i in range(8):
        ang = tau * (i / 8.0) + rng.uniform(-0.22, 0.22)
        rad = rng.uniform(0.02, 0.16)
        add_plume_stalk(cos(ang) * rad, sin(ang) * rad, ang, rng.uniform(0.88, 1.28),
                        rng.uniform(0.38, 0.68), rng.uniform(0.18, 0.36))

    export_mesh_parts(parts, OUT_DIR / 'susuki_clump.glb')


if __name__ == '__main__':
    build_temple_wings()
    build_valley_hills()
    build_susuki_clump()
    print('[Blender] Unified temple wings, synced valley hills & susuki clumps built successfully!')
