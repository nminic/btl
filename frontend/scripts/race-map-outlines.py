"""THE OUTLINES OF THE COUNTRIES UNDER THE MAP OF RACES: every country of the codebook where it stands in the world.

    python -I frontend/scripts/race-map-outlines.py <ne_50m_admin_0_countries.zip>

writes frontend/src/pages/profile/raceMap/outlines.json:

    { "RS": ["AL BA BG ...", [x, y, dx, dy, ...], ...], ... }

the codes of the countries it touches, and then its rings, in hundredths of a degree of longitude and latitude, the
first point whole and every next one as the step from the one before. A country the map does not draw has no line.

The map is Natural Earth, admin 0 countries, 1:50m, in the public domain, the one the running passport is cut out of
(backend/tools/passport_countries.py). THE BORDERS ARE THE PASSPORT'S, and what it left out is left out here: Kosovo is
part of the outline of Serbia and no line is drawn between them (ADL A16; owner, 11.08.2026); Russia and Ukraine have no
outline, because the map draws Crimea with Russia (owner, 26.12.2026: „Nikako Krim uz Ukrajinu, necu se baviti time");
and what the map gives no ISO code, the north of Cyprus among it, is not drawn.

What differs from the passport is only that nothing is moved into a box of its own, and that the lands of France, Norway
and the Netherlands far from them, which the codebook has under codes of their own, are drawn under those codes.

A border two countries share is simplified ONCE, as one line, so that no gap opens between them.
"""
import json
import math
import struct
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'frontend/src/pages/profile/raceMap/outlines.json'
CODEBOOK = json.loads((ROOT / 'frontend/src/data/countries.json').read_text(encoding='utf-8'))
KNOWN = {one['code'] for one in CODEBOOK['region'] + CODEBOOK['rest']}

UNDECIDED = {'RU', 'UA'}

# Where the country itself stands (west, south, east, north), and the places away from it that have a code of their own.
AWAY = {'FR': ((-6, 41, 10, 52), {'GF': (-53.1, 4), 'GP': (-61.5, 16.2), 'MQ': (-61, 14.6), 'RE': (55.5, -21.1), 'YT': (45.2, -12.8)}),
        'NO': ((4, 57, 32, 72), {'SJ': (17, 78.5)}),
        'NL': ((3, 50, 8, 54), {'BQ': (-68.3, 12.2)})}

# Around home, where the members run, the line is kept closer than elsewhere; degrees.
HOME = (-12, 33, 46, 72)
CLOSE, FAR = .02, .06
SMALLEST_NEAR, SMALLEST_FAR = .006, .05


def shapes(archive):
    """The outer rings and the facts of every country, out of the two files of the archive that hold them."""
    name = next(one[:-4] for one in archive.namelist() if one.endswith('.shp'))
    dbf, shp = archive.read(f'{name}.dbf'), archive.read(f'{name}.shp')
    count, head, size = struct.unpack('<IHH', dbf[4:12])
    fields, at = [], 32
    while dbf[at] != 13:
        fields.append((dbf[at:at + 11].split(b'\0')[0].decode(), dbf[at + 16]))
        at += 32
    facts = []
    for i in range(count):
        row, at = {}, head + i * size + 1
        for field, long in fields:
            row[field] = dbf[at:at + long].decode('utf-8').strip('\0 ')
            at += long
        facts.append(row)
    at = 100
    for row in facts:
        words = struct.unpack('>i', shp[at + 4:at + 8])[0]
        body = shp[at + 8:at + 8 + words * 2]
        at += 8 + words * 2
        parts, points = struct.unpack('<2i', body[36:44])
        starts = [*struct.unpack(f'<{parts}i', body[44:44 + 4 * parts]), points]
        flat = struct.unpack(f'<{2 * points}d', body[44 + 4 * parts:44 + 4 * parts + 16 * points])
        rings = [[(flat[2 * i], flat[2 * i + 1]) for i in range(a, b - 1)] for a, b in zip(starts, starts[1:])]
        # A shapefile winds an outer ring clockwise and a hole the other way.
        yield row, [ring for ring in rings if doubled(ring) < 0]


def doubled(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))


def area(ring):
    return abs(doubled(ring)) / 2


def middle(ring):
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2


def inside(point, box):
    return box[0] <= point[0] <= box[2] and box[1] <= point[1] <= box[3]


def joined(rings):
    """The edges two rings share cancel; what is left is tied back into rings."""
    edges = set()
    for ring in rings:
        for a, b in zip(ring, ring[1:] + ring[:1]):
            if (b, a) in edges:
                edges.remove((b, a))
            else:
                edges.add((a, b))
    onward = {}
    for a, b in sorted(edges):
        onward.setdefault(a, []).append(b)
    out = []
    while onward:
        start = at = next(iter(onward))
        ring = []
        while at in onward:
            ring.append(at)
            step = onward[at].pop()
            if not onward[at]:
                onward.pop(at)
            at = step
        if at == start:
            out.append(ring)
    return out


def simpler(line, by):
    """Douglas and Peucker, the sideways degree counted as short as it is at that latitude."""
    if len(line) < 3:
        return line
    c = math.cos(math.radians(min(75, abs(line[0][1]))))
    (x1, y1), (x2, y2) = line[0], line[-1]
    dx, dy = (x2 - x1) * c, y2 - y1
    long = math.hypot(dx, dy)
    most = at = 0
    for i in range(1, len(line) - 1):
        px, py = (line[i][0] - x1) * c, line[i][1] - y1
        off = abs(dx * py - dy * px) / long if long else math.hypot(px, py)
        if off > most:
            most, at = off, i
    return simpler(line[:at + 1], by)[:-1] + simpler(line[at:], by) if most > by else [line[0], line[-1]]


def close(line):
    """A line is walked the same way from whichever of the two countries it is met, so both keep the same points."""
    turned = line[0] > line[-1]
    line = line[::-1] if turned else line
    line = simpler(line, CLOSE if inside(line[0], HOME) else FAR)
    return line[::-1] if turned else line


land = {}
with zipfile.ZipFile(sys.argv[1]) as archive:
    for facts, own in shapes(archive):
        code = 'XK' if facts['ADM0_A3'] == 'KOS' else facts['ISO_A2_EH']
        if code != '-99':
            land.setdefault(code, []).extend(own)

serbia = joined(land['RS'] + land.pop('XK'))
land['RS'] = [max(serbia, key=area)]

for parent, (home, others) in AWAY.items():
    for ring in [one for one in land[parent] if not inside(middle(one), home)]:
        land[parent].remove(ring)
        x, y = middle(ring)
        nearest = min(others, key=lambda code: math.hypot(others[code][0] - x, others[code][1] - y))
        land.setdefault(nearest, []).append(ring)

owners = {}
for code, own in land.items():
    for ring in own:
        for a, b in zip(ring, ring[1:] + ring[:1]):
            owners.setdefault(frozenset((a, b)), set()).add(code)

touching = {code: set() for code in land}
for codes in owners.values():
    for a in codes:
        touching[a] |= codes - {a}


def simplified(ring):
    sides = [owners[frozenset((a, b))] for a, b in zip(ring, ring[1:] + ring[:1])]
    turns = [i for i in range(len(ring)) if sides[i] != sides[i - 1]]
    if not turns:
        turns = [0, len(ring) // 2]
        first = min(range(len(ring)), key=lambda i: ring[i])
        ring = ring[first:] + ring[:first]
    out = []
    for a, b in zip(turns, turns[1:] + [turns[0] + len(ring)]):
        out += close([ring[i % len(ring)] for i in range(a, b + 1)])[:-1]
    return out


def written(ring):
    points = []
    for x, y in ring:
        p = round(x * 100), round(y * 100)
        if not points or points[-1] != p:
            points.append(p)
    flat = list(points[0])
    for (x, y), (nx, ny) in zip(points, points[1:]):
        flat += [nx - x, ny - y]
    return flat


world, points = {}, 0
for code in sorted((land.keys() & KNOWN) - UNDECIDED):
    largest = max(land[code], key=area)
    rings = []
    for ring in sorted(land[code], key=area, reverse=True):
        smallest = SMALLEST_NEAR if inside(middle(ring), HOME) else SMALLEST_FAR
        if ring is largest or area(ring) > smallest:
            flat = written(simplified(ring))
            if len(flat) >= 6:
                rings.append(flat)
                points += len(flat) // 2
    world[code] = [' '.join(sorted(touching[code] & KNOWN - UNDECIDED)), *rings]

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(world, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
print(len(world), 'countries,', points, 'points,', OUT.stat().st_size, 'bytes; no outline:', *sorted(KNOWN - world.keys()))
