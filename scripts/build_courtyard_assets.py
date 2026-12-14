"""Blender 5.3+: E:\blender\blender.exe -b --factory-startup --python scripts/build_courtyard_assets.py
Generates three cohesive HD-2D courtyard assets matching vermilion_gate.glb:
  1. assets/models/valley_hills.glb   — Seamless surrounding autumn foothills eliminating all horizon/ground cutoff seams.
  2. assets/models/east_pavilion.glb  — Weathered northeast temple wing pavilion (歇山瓦顶禅阁) seated on the NE terrace.
  3. assets/models/susuki_clump.glb   — Dense, natural multi-blade autumn susuki grass clump replacing sparse procedural spikes.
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
    """Build Blender meshes from game-space (X, Y-up, Z-toward-camera) faces & export Y-up GLB."""
    for name, parts in mesh_parts.items():
        positions, faces, colors, uvs = [], [], [], []
        for entry in parts:
            pts, tint, shade = entry[0], entry[1], entry[2]
            custom_uvs = entry[3] if len(entry) > 3 else None
            first = len(positions)
            # Game (x, y_up, z_cam) -> Blender (x, -z_cam, y_up) so glTF export_yup=True restores exact game coords!
            positions.extend((x, -z, y) for x, y, z in pts)
            faces.append(list(range(first, len(positions))))
            if isinstance(tint, tuple):
                # Per-vertex RGB tuples already in linear space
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
                    uvs.append((u / 3.2, v / 3.2))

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
            bsdf.inputs['Specular IOR Level'].default_value = 0.15
        elif name == 'valley_terrain':
            bsdf.inputs['Roughness'].default_value = 0.96
            bsdf.inputs['Specular IOR Level'].default_value = 0.10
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


# ==================== 1. SEAMLESS SURROUNDING VALLEY HILLS & TERRACE TERRAIN ====================
def build_valley_hills():
    reset_scene()
    parts = defaultdict(list)

    # Courtyard footprint: x in [-17.2, 17.2], z in [-12.3, 12.7]
    # Build a continuous smooth-shaded undulating terrain mesh from x=-66..66, z=-56..30
    # that stays cleanly tucked underneath the courtyard floor inside the walls and rises organically
    # outside the north/east/west retaining walls into autumn mossy hillsides (ZERO horizon seam!).
    nx, nz = 58, 44
    x_min, x_max = -66.0, 66.0
    z_min, z_max = -56.0, 30.0

    def sample_height(x, z):
        # Distance outside the inner courtyard arena box
        dx = max(0.0, abs(x) - 17.1)
        dz_n = max(0.0, (-12.4) - z)
        dz_s = max(0.0, z - 13.0)
        # Keep foreground south cleanly low so camera sightlines are never blocked!
        if z > 12.2:
            south_drop = max(0.0, 1.0 - (z - 12.2) / 6.0)
            side_bank = min(1.0, dx / 7.5) * 0.65 * south_drop
            return -0.09 + side_bank + 0.08 * sin(x * 0.18) * cos(z * 0.22)

        # Inside courtyard: sit cleanly below cobblestones (-0.12)
        if dx == 0.0 and dz_n == 0.0:
            return -0.14

        # Smooth embankment rising immediately outside retaining walls (matches wall terrace height ~0.9-1.45)
        edge_d = sqrt(dx * dx + dz_n * dz_n)
        ramp = 1.0 - exp(-(edge_d / 3.4) ** 1.6)
        base_terrace = 0.92 + 0.52 * (1.0 - exp(-(dz_n / 4.2) ** 1.4))

        # Rolling autumn foothills rising gently toward far north (-Z) and far flanks (+/-X)
        north_hill = max(0.0, (-18.5 - z) / 37.5)
        flank_hill = max(0.0, (abs(x) - 21.0) / 45.0)

        # Gentle scenic valley dip between main gate (x=0) and east pavilion (x=12) so distant misty mountains show through!
        valley_pass = 1.0 - 0.42 * exp(-((x - 5.8) / 8.5) ** 2) * exp(-((z + 24.0) / 14.0) ** 2)

        undulation = (
            1.65 * sin(x * 0.095 + 0.6) * cos(z * 0.085 - 0.4)
            + 0.85 * sin(x * 0.21 - z * 0.17 + 1.1)
            + 0.35 * cos(x * 0.39 + z * 0.33)
        )
        far_rise = (north_hill ** 1.45 * 8.6 + flank_hill ** 1.55 * 6.4) * valley_pass
        # Keep the immediate terrace behind the NW hall (x=-13.2, z=-17.7) and NE pavilion (x=13.2, z=-17.5) level & flush!
        nw_pad = exp(-((x + 13.2) / 5.4) ** 2 - ((z + 17.4) / 4.6) ** 2)
        ne_pad = exp(-((x - 13.2) / 5.4) ** 2 - ((z + 17.4) / 4.6) ** 2)
        gate_pad = exp(-(x / 6.2) ** 2 - ((z + 15.6) / 3.8) ** 2)
        pad_blend = max(nw_pad, ne_pad, gate_pad)

        raw_y = -0.12 + ramp * (base_terrace + far_rise + undulation * min(1.0, edge_d / 9.0))
        return raw_y * (1.0 - pad_blend * 0.88) + 1.38 * (pad_blend * 0.88)

    def sample_color(x, y, z):
        # Rich mossy autumn-earth -> shadowy conifer-slate foothills as elevation increases
        moss = 0.5 + 0.5 * sin(x * 0.23 + z * 0.19)
        elev = max(0.0, min(1.0, (y - 0.8) / 7.2))
        # Base warm autumn woodland earth (linear-ready)
        c_earth = (0.34, 0.27, 0.21)
        c_moss = (0.24, 0.27, 0.19)
        c_ridge = (0.17, 0.20, 0.23)
        r = (c_earth[0] * (1 - moss * 0.45) + c_moss[0] * (moss * 0.45)) * (1 - elev * 0.65) + c_ridge[0] * (elev * 0.65)
        g = (c_earth[1] * (1 - moss * 0.45) + c_moss[1] * (moss * 0.45)) * (1 - elev * 0.65) + c_ridge[1] * (elev * 0.65)
        b = (c_earth[2] * (1 - moss * 0.45) + c_moss[2] * (moss * 0.45)) * (1 - elev * 0.65) + c_ridge[2] * (elev * 0.65)
        # Subtle darkening near wall foot for natural contact AO
        return (r, g, b)

    grid = []
    cols = []
    for iz in range(nz + 1):
        z = z_min + (z_max - z_min) * (iz / nz)
        row_p, row_c = [], []
        for ix in range(nx + 1):
            x = x_min + (x_max - x_min) * (ix / nx)
            y = sample_height(x, z)
            row_p.append((x, y, z))
            row_c.append(sample_color(x, y, z))
        grid.append(row_p)
        cols.append(row_c)

    for iz in range(nz):
        for ix in range(nx):
            p00 = grid[iz][ix]
            p10 = grid[iz][ix + 1]
            p11 = grid[iz + 1][ix + 1]
            p01 = grid[iz + 1][ix]
            c00 = cols[iz][ix]
            c10 = cols[iz][ix + 1]
            c11 = cols[iz + 1][ix + 1]
            c01 = cols[iz + 1][ix]
            # Skip inner-courtyard completely hidden quads to keep triangle count lean
            if max(p00[1], p10[1], p11[1], p01[1]) < -0.135 and abs(p00[0]) < 15.2 and -10.8 < p00[2] < 10.8:
                continue
            uvs = [
                (p00[0] / 9.5, -p00[2] / 9.5),
                (p10[0] / 9.5, -p10[2] / 9.5),
                (p11[0] / 9.5, -p11[2] / 9.5),
                (p01[0] / 9.5, -p01[2] / 9.5),
            ]
            # Winding so normals point UP (+Y in game coords -> +Z in Blender)
            parts['valley_terrain'].append(([p00, p01, p11, p10], (c00, c01, c11, c10), 1.0, [uvs[0], uvs[3], uvs[2], uvs[1]]))

    export_mesh_parts(parts, OUT_DIR / 'valley_hills.glb', smooth_mats=('valley_terrain',))


# ==================== 2. NORTHEAST WING TEMPLE PAVILION (东厢禅阁) ====================
def build_east_pavilion():
    reset_scene()
    rng = Random(409)
    parts = defaultdict(list)
    STONE, WOOD, GOLD, TILE, PAPER = (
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
            face(mat, [low[i], low[j], high[j], high[i]], color, 0.84)
            if bevel > 0:
                face(mat, [high[i], high[j], top[j], top[i]], color, 1.2)
        face(mat, top, color, 1.0)
        face(mat, low[::-1], color, 0.48)

    # 1. Grounded weathered granite stone foundation plinth (seated flush on the NE terrace!)
    box(STONE, 'a8a49c', 0, 0.42, 0, 7.6, 0.84, 5.8, 0.06)
    box(STONE, '969289', 0, 0.88, 0, 7.1, 0.14, 5.3, 0.03)
    # Front stone step leading down to terrace
    box(STONE, 'b2ada4', 0, 0.22, 3.18, 2.8, 0.44, 0.72, 0.04)

    # 2. Dark weathered timber & aged vermilion columns + veranda deck
    box(WOOD, '4f271e', 0, 1.02, 0, 6.8, 0.16, 5.0, 0.02)
    pillar_xs = (-3.1, -1.05, 1.05, 3.1)
    pillar_zs = (-2.2, 2.2)
    for px in pillar_xs:
        for pz in pillar_zs:
            # Stone column plinth base
            box(STONE, '8e8980', px, 1.18, pz, 0.42, 0.22, 0.42, 0.03)
            # Weathered crimson-lacquer timber pillar
            box(WOOD, '7a2a1e', px, 2.82, pz, 0.28, 3.12, 0.28, 0.02)

    # Low veranda railing on front & flanks (leaving center doorway open)
    for sx in (-1, 1):
        box(WOOD, '5c241b', sx * 2.08, 1.48, 2.2, 2.02, 0.11, 0.12)
        box(WOOD, '46211a', sx * 2.08, 1.24, 2.2, 2.02, 0.08, 0.08)
        for bx in (sx * 1.55, sx * 2.08, sx * 2.60):
            box(WOOD, '512219', bx, 1.32, 2.2, 0.08, 0.46, 0.08)
        box(WOOD, '5c241b', sx * 3.1, 1.48, 0.0, 0.12, 0.11, 4.35)
        box(WOOD, '46211a', sx * 3.1, 1.24, 0.0, 0.08, 0.08, 4.35)

    # 3. Inner hall plastered walls + warm amber glowing shoji lattice windows + timber doors
    box(STONE, 'b9b2a4', 0, 2.62, -0.25, 5.7, 3.05, 3.9, 0.02)
    # Recessed front wall timber framing
    box(WOOD, '3c1f19', 0, 4.18, 1.78, 6.4, 0.26, 0.34)
    box(WOOD, '6b261c', 0, 4.34, 2.2, 6.8, 0.22, 0.32)
    box(WOOD, '6b261c', 0, 4.34, -2.2, 6.8, 0.22, 0.32)
    for sx in (-1, 1):
        box(WOOD, '6b261c', sx * 3.1, 4.34, 0, 0.32, 0.22, 4.7)

    # Center twin sliding temple doors
    box(WOOD, '4d2018', 0, 2.48, 1.76, 1.88, 2.62, 0.12)
    box(WOOD, '341712', 0, 2.48, 1.83, 0.08, 2.58, 0.06)
    box(GOLD, 'cfa14a', -0.24, 2.38, 1.86, 0.11, 0.11, 0.04)
    box(GOLD, 'cfa14a',  0.24, 2.38, 1.86, 0.11, 0.11, 0.04)

    # Two warm glowing lattice shoji windows flanking the door (front) + side windows!
    for sx in (-1, 1):
        wx = sx * 1.98
        box(PAPER, 'ffd07a', wx, 2.72, 1.76, 1.38, 1.38, 0.06)
        # Crisp dark-wood window frame & lattice mullions
        box(WOOD, '351b15', wx, 3.43, 1.80, 1.50, 0.10, 0.10)
        box(WOOD, '351b15', wx, 2.01, 1.80, 1.50, 0.10, 0.10)
        for mx in (-0.68, -0.23, 0.23, 0.68):
            box(WOOD, '351b15', wx + mx, 2.72, 1.80, 0.055, 1.44, 0.08)
        for my in (-0.34, 0.0, 0.34):
            box(WOOD, '351b15', wx, 2.72 + my, 1.80, 1.42, 0.05, 0.08)
        # Side glowing shoji window on West face (-X facing courtyard!)
        if sx == -1:
            box(PAPER, 'ffc86b', -2.87, 2.72, -0.1, 0.06, 1.32, 1.55)
            for mz in (-0.75, -0.25, 0.25, 0.75):
                box(WOOD, '351b15', -2.90, 2.72, -0.1 + mz, 0.08, 1.38, 0.055)
            for my in (-0.32, 0.0, 0.32):
                box(WOOD, '351b15', -2.90, 2.72 + my, -0.1, 0.08, 0.05, 1.56)

    # 4. Sweeping Traditional Upturned Clay-Tile Hip-and-Gable Roof (歇山顶)
    eave_y = 4.46
    ridge_y = 6.72
    half_w_bot, half_d_bot = 4.45, 3.45
    half_w_top, half_d_top = 2.35, 0.22

    # Subtle upturned eaves soffit timber under-deck
    box(WOOD, '3b1d17', 0, eave_y - 0.06, 0, 8.2, 0.18, 6.1)

    # Curved 4-slope roof skin (front, back, left, right) with graceful catenary sag!
    steps = 5
    def slope_pt(u, v):
        # u in [0,1] from ridge -> eave; sag creates authentic concave Eastern temple roofline!
        sag = sin(u * pi) * 0.32
        y = ridge_y + (eave_y - ridge_y) * u - sag
        hw = half_w_top + (half_w_bot - half_w_top) * (u ** 0.92)
        hd = half_d_top + (half_d_bot - half_d_top) * (u ** 0.92)
        # Upturned corner flare at very tip of eaves
        corner_lift = 0.22 * (u ** 3) * (abs(v) ** 2.2)
        return hw, hd, y + corner_lift

    # Front (+Z) & Back (-Z) main tiled slopes
    for side_z in (1, -1):
        for iu in range(steps):
            u0, u1 = iu / steps, (iu + 1) / steps
            for iv in range(-3, 3):
                v0, v1 = iv / 3.0, (iv + 1) / 3.0
                hw0, hd0, y00 = slope_pt(u0, v0)
                _, _, y01 = slope_pt(u0, v1)
                hw1, hd1, y10 = slope_pt(u1, v0)
                _, _, y11 = slope_pt(u1, v1)
                p00 = (v0 * hw0, y00, side_z * hd0)
                p01 = (v1 * hw0, y01, side_z * hd0)
                p11 = (v1 * hw1, y11, side_z * hd1)
                p10 = (v0 * hw1, y10, side_z * hd1)
                tint = rng.choice(['5d646f', '656c78', '555c66'])
                pts = [p00, p10, p11, p01] if side_z > 0 else [p00, p01, p11, p10]
                face(TILE, pts, tint, 0.92 if side_z > 0 else 0.78)

    # Left (-X) & Right (+X) hip slopes
    for side_x in (-1, 1):
        for iu in range(steps):
            u0, u1 = iu / steps, (iu + 1) / steps
            for iv in range(-2, 2):
                v0, v1 = iv / 2.0, (iv + 1) / 2.0
                hw0, hd0, y00 = slope_pt(u0, v0)
                _, _, y01 = slope_pt(u0, v1)
                hw1, hd1, y10 = slope_pt(u1, v0)
                _, _, y11 = slope_pt(u1, v1)
                p00 = (side_x * hw0, y00, v0 * hd0)
                p01 = (side_x * hw0, y01, v1 * hd0)
                p11 = (side_x * hw1, y11, v1 * hd1)
                p10 = (side_x * hw1, y10, v0 * hd1)
                tint = rng.choice(['565d68', '5f6672'])
                pts = [p00, p01, p11, p10] if side_x > 0 else [p00, p10, p11, p01]
                face(TILE, pts, tint, 0.85)

    # Top main roof ridge beam & bronze ridge finials (鸱吻)
    box(TILE, '444a54', 0, ridge_y + 0.16, 0, half_w_top * 2.08, 0.30, 0.34, 0.04)
    for sx in (-1, 1):
        box(GOLD, 'c99e49', sx * (half_w_top + 0.08), ridge_y + 0.44, 0, 0.24, 0.42, 0.24, 0.04)

    # Decorative eaves plaque above door
    box(WOOD, '2c1612', 0, 3.88, 2.34, 1.38, 0.56, 0.10, 0.02)
    box(GOLD, 'cfa24c', 0, 3.88, 2.40, 1.18, 0.38, 0.04)

    export_mesh_parts(parts, OUT_DIR / 'east_pavilion.glb')


# ==================== 3. SCULPTED NATURAL AUTUMN SUSUKI / GRASS CLUMP (成簇秋芒草丛) ====================
def build_susuki_clump():
    reset_scene()
    rng = Random(918)
    parts = defaultdict(list)

    def add_blade(base_x, base_z, yaw, length, width, arch, lean_x, c_base, c_mid, c_tip):
        """Build a graceful 4-segment arching 3D grass leaf blade with organic vertex color gradient."""
        segs = 4
        dx, dz = cos(yaw), sin(yaw)
        px, pz = -dz, dx
        prev_l = prev_r = None
        prev_c = None
        for i in range(segs + 1):
            u = i / segs
            # Graceful fountain arch radiating outward + gentle unified wind lean (+X)
            r_out = length * (0.28 * u + 0.72 * arch * (u ** 1.45))
            y = length * (1.12 * u - 0.48 * arch * (u ** 2.15))
            w = width * (1.0 - 0.86 * (u ** 1.3)) * (0.75 + 0.35 * sin(u * pi))
            cx = base_x + dx * r_out + lean_x * (u ** 1.9)
            cz = base_z + dz * r_out
            p_l = (cx - px * w, max(0.0, y), cz - pz * w)
            p_r = (cx + px * w, max(0.0, y), cz + pz * w)
            # Smooth linear RGB gradient base -> mid -> tip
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
        """Slender stem topped with a lush 3D cross-feathered autumn pampas seed plume (soft warm tan-ivory)."""
        c_stem_b = hex_to_linear('383526')
        c_stem_t = hex_to_linear('685d44')
        c_plume_b = hex_to_linear('9b8b6d')
        c_plume_m = hex_to_linear('c4b79b')
        c_plume_t = hex_to_linear('d8d0be')

        # Stem
        add_blade(base_x, base_z, yaw, height * 0.72, 0.022, arch * 0.65, lean_x * 0.7, c_stem_b, c_stem_t, c_plume_b)

        # Anchor point where plume begins
        u_start = 0.68
        dx, dz = cos(yaw), sin(yaw)
        r0 = height * (0.24 * u_start + 0.55 * arch * (u_start ** 1.45))
        y0 = height * (1.05 * u_start - 0.36 * arch * (u_start ** 2.15))
        sx = base_x + dx * r0 + lean_x * 0.55
        sz = base_z + dz * r0

        # 3 crossed feathered plume fins (looks lush & volumetric from EVERY camera angle, zero flat paper-strip look!)
        plume_len = height * 0.44
        for fin in range(3):
            fyaw = yaw + fin * (pi / 3.0)
            px, pz = -sin(fyaw), cos(fyaw)
            segs = 4
            prev_l = prev_r = prev_c = None
            for i in range(segs + 1):
                u = i / segs
                # Soft tear-drop / wheat-plume envelope
                env = sin(u * pi) ** 0.72
                w = 0.068 * env + 0.006
                cx = sx + (dx * 0.24 * plume_len + lean_x * 0.55) * (u ** 1.2)
                cz = sz + (dz * 0.24 * plume_len) * (u ** 1.2)
                cy = y0 + plume_len * (u * 0.92 - 0.16 * (u ** 2))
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

    # Small grounded mossy tussock mound at the root so grass never floats on stone!
    mound_sides = 8
    mound_r = 0.34
    mound_h = 0.12
    c_mound_b = hex_to_linear('2c291f')
    c_mound_t = hex_to_linear('43412b')
    top_pt = (0.0, mound_h, 0.0)
    for i in range(mound_sides):
        a0 = tau * i / mound_sides
        a1 = tau * (i + 1) / mound_sides
        p0 = (cos(a0) * mound_r, -0.02, sin(a0) * mound_r)
        p1 = (cos(a1) * mound_r, -0.02, sin(a1) * mound_r)
        parts['susuki_foliage'].append(([p0, p1, top_pt], (c_mound_b, c_mound_b, c_mound_t), 1.0, [(0, 0), (1, 0), (0.5, 1)]))

    # Layer A: 28 dense arching autumn olive-ochre-umber grass blades fanning in a natural clump
    leaf_palettes = [
        (hex_to_linear('26291c'), hex_to_linear('4b4c2d'), hex_to_linear('7d6e44')),
        (hex_to_linear('2c261c'), hex_to_linear('58482f'), hex_to_linear('947448')),
        (hex_to_linear('232820'), hex_to_linear('3e4730'), hex_to_linear('6b6944')),
    ]
    for i in range(28):
        ang = tau * (i / 28.0) + rng.uniform(-0.14, 0.14)
        rad = rng.uniform(0.03, 0.24)
        bx, bz = cos(ang) * rad, sin(ang) * rad
        length = rng.uniform(0.55, 1.08)
        width = rng.uniform(0.032, 0.054)
        arch = rng.uniform(0.55, 1.05)
        lean = rng.uniform(0.14, 0.34)
        cb, cm, ct = rng.choice(leaf_palettes)
        add_blade(bx, bz, ang, length, width, arch, lean, cb, cm, ct)

    # Layer B: 9 soft golden-ivory autumn susuki seed plumes rising gracefully out of the dense clump!
    for i in range(9):
        ang = tau * (i / 9.0) + rng.uniform(-0.22, 0.22)
        rad = rng.uniform(0.02, 0.16)
        bx, bz = cos(ang) * rad, sin(ang) * rad
        height = rng.uniform(0.95, 1.42)
        arch = rng.uniform(0.38, 0.72)
        lean = rng.uniform(0.22, 0.44)
        add_plume_stalk(bx, bz, ang, height, arch, lean)

    export_mesh_parts(parts, OUT_DIR / 'susuki_clump.glb')


if __name__ == '__main__':
    build_valley_hills()
    build_east_pavilion()
    build_susuki_clump()
    print('[Blender] All 3 courtyard assets built successfully!')
