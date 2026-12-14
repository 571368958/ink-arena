"""Blender 5.3+: E:\blender\blender.exe -b --factory-startup --python scripts/fix_maple_trunk.py
Replaces the disconnected stacked-cylinder trunk & root cones in assets/models/autumn_maple_red.glb
with ONE seamless, smooth-shaded, organically fluted single-piece maple trunk (z = -0.28..3.52),
preserving 100% of the existing upper branches and crimson maple foliage canopy!
"""
from math import cos, sin, tau, exp
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

GLB_PATH = Path(__file__).resolve().parents[1] / 'assets' / 'models' / 'autumn_maple_red.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(GLB_PATH))

obj = bpy.data.objects['Mesh_0']
mesh = obj.data

bm = bmesh.new()
bm.from_mesh(mesh)
bm.faces.ensure_lookup_table()
bm.verts.ensure_lookup_table()

# 1. Identify and remove ONLY the disconnected central trunk cylinders & base root cones (mat_bark == 0)
seen = set()
faces_to_delete = []
for f in bm.faces:
    if f.material_index != 0 or f.index in seen:
        continue
    stack = [f]
    comp = []
    while stack:
        cur = stack.pop()
        if cur.index in seen:
            continue
        seen.add(cur.index)
        comp.append(cur)
        for e in cur.edges:
            for nf in e.link_faces:
                if nf.material_index == 0 and nf.index not in seen:
                    stack.append(nf)
    vs = [v.co for cf in comp for v in cf.verts]
    zmin = min(v.z for v in vs)
    zmax = max(v.z for v in vs)
    cx = sum(v.x for v in vs) / len(vs)
    cy = sum(v.y for v in vs) / len(vs)
    # Remove the 5 base root cones (zmax < 0.9) and the 3 stacked central trunk cylinders (|cx|<0.2, |cy|<0.2, zmax<=3.55)
    is_root_cone = zmin < 0.05 and zmax < 0.95
    is_trunk_seg = abs(cx) < 0.20 and abs(cy) < 0.20 and zmax <= 3.55
    if is_root_cone or is_trunk_seg:
        faces_to_delete.extend(comp)

bmesh.ops.delete(bm, geom=faces_to_delete, context='FACES')

# 2. Build ONE continuous, seamless, smooth-shaded organic maple trunk with fluted root buttresses (z = -0.28..3.52)
uv_layer = bm.loops.layers.uv.verify()
sides = 14
rings_z = [-0.28, -0.05, 0.16, 0.40, 0.68, 1.00, 1.35, 1.72, 2.08, 2.44, 2.80, 3.16, 3.52]
ring_verts = []

for rz in rings_z:
    u = max(0.0, min(1.0, (rz + 0.28) / 3.80))
    # Graceful gentle S-curve organic lean matching upper branch crown center
    cx = 0.06 * sin(u * 3.1) - 0.03 * u
    cy = -0.04 * sin(u * 2.5 + 0.4)
    # Continuous smooth taper from root flare -> waist -> upper crown (ZERO steps or shelves!)
    base_r = 0.36 * (1.0 - 0.54 * (u ** 0.85))
    # Seamless organic 5-lobe root buttress flare near ground (fades smoothly to 0 above z=1.1)
    flare = exp(-max(0.0, rz + 0.10) * 2.15)
    verts_row = []
    for i in range(sides):
        ang = tau * i / sides
        flute = 1.0 + flare * (0.58 + 0.42 * cos(ang * 5.0 + 0.45))
        # Subtle organic bark gnarl
        gnarl = 1.0 + 0.04 * sin(ang * 3.0 + rz * 2.2)
        r = base_r * flute * gnarl
        v = bm.verts.new((cx + cos(ang) * r, cy + sin(ang) * r, rz))
        verts_row.append(v)
    ring_verts.append((rz, verts_row))

# Connect adjacent rings into smooth seamless bark quads with continuous UVs
for k in range(len(ring_verts) - 1):
    z0, r0 = ring_verts[k]
    z1, r1 = ring_verts[k + 1]
    for i in range(sides):
        j = (i + 1) % sides
        f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        f.material_index = 0
        f.smooth = True
        u0, u1 = i / sides, (i + 1) / sides
        v0, v1 = (z0 + 0.28) * 0.42, (z1 + 0.28) * 0.42
        for loop, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            loop[uv_layer].uv = uv

# Cap top cleanly inside the upper branch cluster (invisible from outside)
top_z, top_ring = ring_verts[-1]
top_center = bm.verts.new((0.0, 0.0, top_z + 0.14))
for i in range(sides):
    j = (i + 1) % sides
    f = bm.faces.new((top_ring[i], top_ring[j], top_center))
    f.material_index = 0
    f.smooth = True

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(mesh)
bm.free()
mesh.update()

bpy.ops.export_scene.gltf(
    filepath=str(GLB_PATH),
    export_format='GLB',
    export_animations=False,
    export_yup=True,
)
print(f'[Blender] Seamless maple trunk exported -> {GLB_PATH} ({GLB_PATH.stat().st_size:,} bytes)')
