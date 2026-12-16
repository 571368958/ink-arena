"""Byōdō-in Phoenix Hall — courtyard, Chūdō and Birō. Blender 5.3.1, metres, Z-up."""

from collections import defaultdict
from math import atan2, cos, dist, hypot, pi, sin, tau
from mathutils import Vector

STONE, WOOD, PLASTER = 'gate_granite', 'gate_lacquer', 'gate_plaster'
TILE, GOLD, PAPER, SILK = 'gate_slate', 'gate_bronze', 'gate_paper', 'gate_silk'

RED, DARK, CINN = '#AE3023', '#65251E', '#D14A30'
IVORY, SLATE, RIDGE = '#EAE1CB', '#39434A', '#536069'
GRANITE, PALE, GILT, AMBER = '#918D84', '#B6B0A2', '#E5B653', '#FFD68A'


def _mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def _dz(p, h):
    return p[0], p[1], p[2] + h


def _surface(a, b, c, d, sag, lift):
    def point(u, v):
        p = _mix(_mix(a, b, u), _mix(d, c, u), v)
        return _dz(p, (1 - v) * (lift * (2*u - 1)**4 - 4*sag*v))
    return point


class GeometryBuilder:
    def __init__(self, low_poly=False):
        self.parts = defaultdict(list)
        self.low_poly = low_poly

    def face(self, mat, pts, color, shade=1.0):
        pts = list(dict.fromkeys(tuple(p) for p in pts))
        if len(pts) >= 3:
            self.parts[mat].append((pts, color, float(shade)))

    def _loft(self, mat, color, rings, caps=True):
        rings = list(rings)
        if caps:
            self.face(mat, rings[0][::-1], color, .78)
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)):
                self.face(mat, [a[i-1], a[i], b[i], b[i-1]], color, .96)
        if caps:
            self.face(mat, rings[-1], color)

    def _block(self, mat, color, x, y, z, sx, sy, sz, angle=0., bevel=0.):
        c, s = cos(angle), sin(angle)
        w, d, h = sx/2, sy/2, sz/2
        k = 0.0 if self.low_poly else min(max(bevel, 0.), .85*min(w, d, h))

        def ring(t, inset):
            a, b, q = w-inset, d-inset, k-inset
            if k <= 0.0:
                xy = [(-a, -b), (a, -b), (a, b), (-a, b)]
            else:
                xy = [(-a+q, -b), (a-q, -b), (a, -b+q), (a, b-q),
                      (a-q, b), (-a+q, b), (-a, b-q), (-a, -b+q)]
            return [(x+c*u-s*v, y+s*u+c*v, z+t) for u, v in xy]

        levels = [(-h, k), (-h+k, 0), (h-k, 0), (h, k)] if k else [(-h, 0), (h, 0)]
        self._loft(mat, color, [ring(t, i) for t, i in levels])

    def box(self, mat, color, cx, cy, cz, sx, sy, sz, bevel=0.0):
        self._block(mat, color, cx, cy, cz, sx, sy, sz, bevel=bevel)

    def cyl(self, mat, color, cx, cy, z0, z1, r0, r1=None, sides=10):
        if self.low_poly:
            sides = 5 if r0 <= 0.12 else 6
        r1 = r0 if r1 is None else r1
        angles = [tau*i/sides for i in range(sides)]
        self._loft(mat, color, [
            [(cx+r*cos(a), cy+r*sin(a), z) for a in angles]
            for z, r in ((z0, r0), (z1, r1))])

    def pipe(self, mat, color, pts, r, sides=6):
        if self.low_poly and sides > 4:
            sides = 4
        path = []
        for p in pts:
            v = Vector(p)
            if not path or (v-path[-1]).length > 1e-6:
                path.append(v)
        if len(path) < 2:
            return
        rings, ref = [], Vector((0, 0, 1))
        for i, p in enumerate(path):
            t = (path[min(i+1, len(path)-1)]-path[max(i-1, 0)]).normalized()
            if abs(t.dot(ref)) > .995:
                ref = Vector((1, 0, 0)) if abs(t.x) < .9 else Vector((0, 1, 0))
            u = ref.cross(t).normalized()
            ref = t.cross(u).normalized()
            radius = r[i] if isinstance(r, (list, tuple)) else r
            rings.append([tuple(p + radius*(u*cos(tau*j/sides) +
                          ref*sin(tau*j/sides))) for j in range(sides)])
        self._loft(mat, color, rings)

    def strip(self, mat, color, a, b, z, h):
        lo, hi = z-h/2, z+h/2
        self.face(mat, [
            (*a, lo), (*b, lo), (*b, hi), (*a, hi)
        ], color)

    def curved_roof_panel(self, mat, color, p00, p10, p11, p01, sag=0.22,
                          corner_lift=0.24, nu=6, nv=5, tile_ribs=True, nu_cap=7):
        if self.low_poly:
            nu = max(4, min(nu, nu_cap))
            nv = max(2, min(nv, 3))
        f = _surface(p00, p10, p11, p01, sag, corner_lift)
        rows = [[f(i/nu, j/nv) for i in range(nu+1)] for j in range(nv+1)]
        for j, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(nu):
                self.face(mat, [a[i], a[i+1], b[i+1], b[i]], color,
                          .96 + .012*((i+3*j) % 4))
        self.pipe(mat, RIDGE, rows[0], .085, 8)
        self.pipe(WOOD, DARK, [_dz(p, -.115) for p in rows[0]], .085, 8)
        if tile_ribs:
            step = .74 if self.low_poly else .255
            n = max(2, round(dist(p00, p10)/step))
            for i in range(n+1):
                path = [_dz(f(i/n, j/nv), .035) for j in range(nv+1)]
                if self.low_poly:
                    d = (Vector(p10)-Vector(p00)).normalized()*.047
                    for a, b in zip(path, path[1:]):
                        a, b = Vector(a), Vector(b)
                        self.face(
                            mat, [a-d, a+d, b+d, b-d],
                            RIDGE if i % 4 else '#606A70'
                        )
                    continue
                self.pipe(mat, RIDGE if i % 4 else '#606A70', path, .047, 8)
                if not self.low_poly:
                    self.pipe(mat, RIDGE, [path[0], _mix(path[0], path[1], .24)], .062, 8)
        return f

    def tokyō_bracket(self, cx, cy, z, rot_z=0.0, scale=1.0):
        c, s, k = cos(rot_z), sin(rot_z), scale

        def piece(x, y, h, w, d, t, color=RED):
            self._block(WOOD, color, cx+k*(c*x-s*y), cy+k*(s*x+c*y),
                        z+k*h, k*w, k*d, k*t, rot_z, .018*k)

        if self.low_poly:
            piece(0, -.26, .30, .74, .86, .60, CINN)
            piece(0, -.53, .72, 1.26, .36, .24)
            return
        piece(0, 0, .09, .46, .46, .18, DARK)
        for i in range(3):
            y, h, span = -.27*i, .23+.24*i, .68+.29*i
            piece(0, y-.14, h, .19, .76, .14, CINN)
            piece(0, y-.27, h+.065, span, .20, .13)
            for x in (-span*.37, 0, span*.37):
                piece(x, y-.27, h+.17, .205, .245, .115, DARK)
                piece(x, y-.27, h+.225, .235, .27, .055, CINN)

    def balustrade_seg(self, x0, y0, x1, y1, z, posts=3):
        angle, length = atan2(y1-y0, x1-x0), hypot(x1-x0, y1-y0)
        if self.low_poly:
            u, v = cos(angle), sin(angle)
            for h, t in ((.13, .11), (.39, .075), (.66, .105)):
                self.strip(WOOD, CINN, (x0, y0), (x1, y1), z+h, t)
            for i in range(posts+1):
                x, y = _mix((x0, y0), (x1, y1), i/posts)
                x, y = x+.025*v, y-.025*u
                a = (x-.0625*u, y-.0625*v)
                b = (x+.0625*u, y+.0625*v)
                self.strip(WOOD, RED, a, b, z+.36, .72)
                self.strip(GOLD, GILT, a, b, z+.78, .12)
            return
        for h, w, t in ((.13, .105, .11), (.39, .075, .075), (.66, .12, .105)):
            self._block(WOOD, CINN, (x0+x1)/2, (y0+y1)/2, z+h,
                        length+.08, w, t, angle, .014)
        for i in range(posts+1):
            x, y = _mix((x0, y0), (x1, y1), i/posts)
            self.box(WOOD, RED, x, y, z+.36, .125, .125, .72, .012)
            self.cyl(GOLD, GILT, x, y, z+.72, z+.77, .099, .078, 8)
            self.cyl(GOLD, GILT, x, y, z+.77, z+.84, .078, .012, 8)


def _courtyard(b, include_ground=True):
    if include_ground:
        b.box(STONE, '#575A57', 0, 4, -.105, 44, 28, .21)
        for i in range(173):
            b.box(STONE, '#656762', 0, -9.88+.161*i, .002, 43.96, .018, .004)
        b.box(TILE, '#193638', 0, -13, -.225, 44, 6, .09)
        for i in range(44):
            b.box(STONE, GRANITE, i-21.5, -9.94, -.025, .994, .26, .31, .025)

    # One continuous stepped footprint keeps the wing junctions seamless (widened 1.5x courtyard).
    right = [
        (7.4, -5.3),
        (7.4, -1.9),
        (21.6, -1.9),
        (21.6, -7.6),
        (25.0, -7.6),
        (25.0, 1.5),
        (7.4, 1.5),
        (7.4, 5.3),
        (2.1, 5.3),
        (2.1, 15.0),
    ]
    outline = right + [(-x, y) for x, y in reversed(right)]

    def terrace(z, inset):
        ring = []
        for i, (x, y) in enumerate(outline):
            a, c = outline[i-1], outline[(i+1) % len(outline)]
            dx, dy = c[0]-a[0], c[1]-a[1]
            ring.append((x-inset*(1 if dy > 0 else -1),
                         y+inset*(1 if dx > 0 else -1), z))
        return ring

    levels = [(0,.025), (.17,0), (.23,.045), (.29,.14), (.84,.14),
              (.89,.055), (.99,.035), (1.05,.095)]
    b._loft(STONE, GRANITE, [terrace(z, k) for z, k in levels])
    for i in range(6):
        h, y = .175*(i+1), -6.95+.30*i
        b.box(STONE, PALE, 0, y, h/2, 4.4, .30, h, .018)
        for s in (-1, 1):
            b.box(STONE, GRANITE, s*2.32, y, (h+.18)/2, .24, .30, h+.18, .02)


def _lantern(b):
    y = -8.4
    def stone(z, h, r, q=None):
        b.cyl(STONE, PALE, 0, y, z, z+h, r, q, 6)

    for row in [(0,.12,.46,.46), (.12,.14,.44,.27), (.26,.10,.28,.21),
                (.36,.73,.155,.135), (1.09,.13,.17,.34), (1.22,.12,.37,.37)]:
        stone(*row)
    b.cyl(PAPER, AMBER, 0, y, 1.34, 1.81, .26, .26, 6)
    for i in range(6):
        a = tau*i/6
        b.cyl(STONE, GRANITE, .275*cos(a), y+.275*sin(a), 1.33, 1.83, .038, sides=6)
    stone(1.81,.075,.32,.36)
    rings = []
    for r, z, lift in ((.49,1.86,.09), (.47,1.93,.075), (.29,1.99,.025), (.105,2.15,0)):
        ring = []
        for i in range(12):
            a, k = tau*i/12, .8660254 if i % 2 else 1
            ring.append((r*k*cos(a), y+r*k*sin(a), z+lift*(1-i%2)))
        rings.append(ring)
    b._loft(STONE, GRANITE, rings)
    stone(2.15,.09,.105,.13)
    stone(2.24,.11,.13,.012)


def _sanctuary(b):
    b.box(PAPER, AMBER, 0, -4.55, 2.60, 3.3, .07, 2.90)
    def disc(x, z, rx, rz, y, color):
        b.face(GOLD, [(x+rx*cos(tau*i/32), y, z+rz*sin(tau*i/32))
                      for i in range(32)], color)

    disc(0, 2.91, .72, .91, -4.595, '#D99B36')
    disc(0, 2.91, .65, .84, -4.601, '#FFE7A1')
    for x, z, w, h in [(0,2.45,.46,.58), (0,3.12,.265,.31), (0,3.43,.125,.12),
                       (-.29,2.13,.46,.20), (.29,2.13,.46,.20), (0,1.91,.77,.105)]:
        disc(x, z, w, h, -4.615, '#AC7127')
    for s in (-1, 1):
        b.pipe(GOLD, GILT, [(s*.32,-4.64,2.72), (s*.43,-4.64,2.37),
                            (s*.12,-4.64,2.28), (0,-4.64,2.32)], .072, 8)
        for i in range(5):
            b.box(WOOD, DARK, s*(.85+i*.19), -4.69, 2.6, .042, .07, 2.88)
        for i in range(10):
            b.box(WOOD, DARK, s*1.24, -4.69, 1.35+i*.28, .82, .075, .036)
    for z in (1.21, 3.73, 3.92, 4.04):
        b.box(WOOD, DARK, 0, -4.69, z, 3.3, .105, .075)


def _hall(b):
    _sanctuary(b)
    xs, ys = (-6.8,-5.1,-3.4,-1.65,1.65,3.4,5.1,6.8), (-4.8,-2.4,0,2.4,4.8)
    for s in (-1, 1):
        b.box(PLASTER, IVORY, 6.56*s, 0, 2.64, .15, 9.16, 3.16)
        b.box(PLASTER, IVORY, 3.98*s, 4.56, 2.64, 5.14, .15, 3.16)
        for a, d in ((1.65,3.4), (3.4,5.1), (5.1,6.8)):
            x, w = s*(a+d)/2, d-a
            b.box(WOOD, RED, x, -4.56, 2.35, w, .13, 2.55)
            b.box(PLASTER, IVORY, x, -4.56, 3.91, w, .13, .53)
            for dx in (-.24*w, .24*w):
                b.box(WOOD, '#912B21', x+dx, -4.637, 2.38, .42*w, .035, 2.18, .016)
            for z in (1.42, 2.36, 3.31, 3.61):
                b.box(WOOD, DARK, x, -4.68, z, w, .09, .085)
                for i in range(5):
                    u = x+w*(i-2)*.17
                    b.pipe(GOLD, GILT, [(u,-4.725,z), (u,-4.76,z)], .038, 8)
        for z in (1.24, 3.61, 4.10):
            b.box(WOOD, RED, 0, 4.8*s, z, 13.95, .23, .18)
            b.box(WOOD, RED, 6.8*s, 0, z, .23, 9.62, .18)
        b.balustrade_seg(s*2.5,-5.12,s*7.05,-5.12,1.05,5)
        b.balustrade_seg(s*7.12,-5.04,s*7.12,-2.05,1.05,3)

    columns = [(x, s*4.8) for x in xs for s in (-1,1)]
    columns += [(s*6.8, y) for y in ys[1:-1] for s in (-1,1)]
    for x, y in columns:
        b.cyl(STONE, PALE, x,y,1.05,1.23,.255,.225,12)
        b.cyl(WOOD, CINN, x,y,1.23,4.25,.17,.155,14)
        b.cyl(WOOD, DARK, x,y,3.91,4.08,.21,.23,12)

    b.box(PLASTER, IVORY, 0,0,6.125,9.8,6.8,1.95)
    for s in (-1,1):
        for z in (5.36,6.32,6.92):
            b.box(WOOD, RED, 0,s*3.43,z,10.08,.22,.18)
            b.box(WOOD, RED, s*4.93,0,z,.22,6.93,.18)
        for i in range(7):
            x = (i-3)*4.9/3
            b.cyl(WOOD, CINN, x,s*3.44,5.17,7.10,.125,sides=12)
            b.tokyō_bracket(x,s*3.44,6.22,pi if s > 0 else 0,.89)
        for i in range(5):
            y = (i-2)*1.7
            b.cyl(WOOD, CINN, s*4.94,y,5.17,7.10,.125,sides=12)
            b.tokyō_bracket(s*4.94,y,6.22,s*pi/2,.89)


def _roof(b, corners, sag, lift, rows=1):
    f = b.curved_roof_panel(TILE, SLATE, *corners, sag, lift, 24, 9)
    if b.low_poly:
        return f
    n = max(4, round(dist(*corners[:2])/.36))
    for j in range(rows):
        for i in range(n):
            u, v = (i+.5)/n, .025+.105*j
            p = _dz(f(u,v), -.205-.135*j)
            q = _dz(f(u,.64+.12*j), -.21-.135*j)
            b.pipe(WOOD, CINN, [p,q], .068, 4)
            if rows == 2:
                b.pipe(GOLD, GILT, [p,_mix(p,q,.055)], .074, 4)
    return f


def _hip(b, w, d, z, W, D, Z, sag, lift, rows):
    def rect(x, y, h):
        return [(-x,-y,h), (x,-y,h), (x,y,h), (-x,y,h)]
    lo, hi = rect(w,d,z), rect(W,D,Z)
    for i in range(4):
        j = (i+1) % 4
        f = _roof(b, (lo[i],lo[j],hi[j],hi[i]), sag, lift, rows)
        b.pipe(TILE, RIDGE, [_dz(f(0,k/12),.085) for k in range(13)], .125, 10)


def _phoenix(b, x, z, s):
    def p(a, y, h):
        return x+s*a, y, z+h
    def plume(points, radii, color=GILT):
        b.pipe(GOLD, color, [p(*q) for q in points], radii, 9)

    for side in (-1,1):
        plume([(-.05,.09*side,0), (.02,.085*side,.23)], .034)
        for i in range(6):
            t = i/5
            plume([(0,.09*side,.36), (-.10,.25*side,.48),
                   (-.22-.34*t,side*(.39+.16*t),.91-.34*t)],
                  [.070,.085,.008], '#F2C86A' if i % 2 else GILT)
        for i in range(3):
            plume([(-.16,0,.31), (-.45,side*.10*i,.26),
                   (-.78,side*.13*i,.05+.055*i), (-1.02,side*.14*i,.22+.11*i)],
                  [.074,.064,.039,.007])
    plume([(-.29,0,.28), (0,0,.34), (.17,0,.45), (.20,0,.68), (.30,0,.77)],
          [.055,.185,.126,.075,.108])
    plume([(.29,0,.77), (.50,0,.74), (.54,0,.70)], [.078,.031,.005])
    for i in range(3):
        plume([(.26,0,.81), (.16-.06*i,.05*(i-1),.99+.045*i)], [.038,.004])


def _roofs(b):
    _hip(b,7.68,5.68,4.15,4.9,3.4,5.35,.17,.29,1)
    f = _roof(b, ((-2.1,-5.96,4.70),(2.1,-5.96,4.70),
                  (2.1,-3.4,5.90),(-2.1,-3.4,5.90)), .17,.15)
    b.box(WOOD, RED, 0,-5.52,4.475,4.17,.15,.45,.025)
    b.box(GOLD, GILT, 0,-5.61,4.49,.78,.045,.22,.018)
    for s in (-1,1):
        for i in range(9):
            a, d = f((s+1)/2,i/9), f((s+1)/2,(i+1)/9)
            b.face(WOOD, [a,d,_dz(d,-.66),_dz(a,-.66)], RED)
    _hip(b,7.8,5.7,6.95,4.48,2.36,8.66,.29,.42,2)
    for s in (-1,1):
        x = 4.48*s
        _roof(b, ((x,2.36*s,8.66),(-x,2.36*s,8.66),
                  (-x,0,10.65),(x,0,10.65)), .205,0)
        b.pipe(TILE, RIDGE, [(-4.48,2.36*s,8.71),(4.48,2.36*s,8.71)], .105, 9)
        g = 4.31*s
        b.face(PLASTER, [(g,-2.35,8.55),(g,2.35,8.55),(g,0,10.56)], IVORY)
        b.box(WOOD, RED, g,0,8.74,.19,4.76,.19)
        b.box(WOOD, RED, g,0,9.54,.17,.15,1.65)
        for side in (-1,1):
            path = [(x,side*2.36*(1-t/12),8.55+1.99*t/12-.82*(t/12)*(1-t/12))
                    for t in range(13)]
            b.pipe(WOOD, DARK, path, .125, 8)
            b.pipe(GOLD, GILT, [_dz(p,-.084) for p in path], .035, 7)
            b.cyl(GOLD,GILT,x,side*1.72,8.52,8.79,.022,.093,8)
        b.pipe(TILE,RIDGE,[(x,0,10.76),(x+s*.23,0,10.80)],.205,12)
        b.pipe(GOLD,GILT,[(x+s*.23,0,10.80),(x+s*.255,0,10.80)],.094,10)
        _phoenix(b,4.07*s,10.93,s)
    b.pipe(TILE,RIDGE,[(4.55*i/16,0,10.72+.12*(i/16)**4)
                       for i in range(-16,17)],.15,12)


def _biro(b):
    for s in (-1,1):
        x = 1.68*s
        b.box(PLASTER,IVORY,x,9.75,2.51,.14,9.7,2.92)
        for z in (1.23,3.70,3.94):
            b.box(WOOD,RED,x,9.75,z,.23,9.82,.17)
        for i in range(6):
            y = 4.9+1.94*i
            b.cyl(STONE,PALE,x,y,1.05,1.20,.18,sides=10)
            b.cyl(WOOD,CINN,x,y,1.20,4.08,.115,sides=12)
        for i in range(5):
            y = 5.87+1.94*i
            half = [(.51,1.72),(.51,2.69),(.49,2.87),(.40,3.02),
                    (.25,3.10),(.11,3.16),(.045,3.27),(0,3.39)]
            profile = half + [(-u,h) for u,h in half[-2::-1]]
            pts = [(x+s*.083,y+u,h) for u,h in profile]
            b.face(PAPER,pts if s > 0 else pts[::-1],AMBER)
            b.pipe(WOOD,DARK,pts+[pts[0]],.055,8)
            for u in (-.23,0,.23):
                b.box(WOOD,RED,x+s*.106,y+u,2.40,.045,.038,1.34)
        _roof(b, ((2.25*s,4.9 if s > 0 else 14.6,3.90),
                  (2.25*s,14.6 if s > 0 else 4.9,3.90),
                  (0,14.6 if s > 0 else 4.9,5.30),
                  (0,4.9 if s > 0 else 14.6,5.30)), .19,.15)
    b.box(PLASTER,IVORY,0,14.52,2.52,3.36,.15,2.94)
    b.face(PLASTER,[(-2.2,14.55,3.91),(0,14.55,5.27),(2.2,14.55,3.91)],IVORY)
    b.pipe(TILE,RIDGE,[(0,4.9,5.32),(0,14.65,5.32)],.13,10)


def build_courtyard_and_chudo(b: GeometryBuilder, include_ground=True, include_lantern=True):
    _courtyard(b, include_ground=include_ground)
    if include_lantern:
        _lantern(b)
    _hall(b)
    _biro(b)
    _roofs(b)
