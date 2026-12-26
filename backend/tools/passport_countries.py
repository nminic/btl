"""THE COUNTRIES OF THE RUNNING PASSPORT: where each stands, which touch it, and its outline.

    python -I backend/tools/passport_countries.py <ne_50m_admin_0_countries.geojson>

writes backend/src/main/resources/passport/countries.tsv, one line per country the portal knows
(frontend/src/data/countries.json), tab separated:

    code  longitude  latitude  neighbours  width  height  outline

The map is Natural Earth, admin 0 countries, 1:50m, which is in the public domain. The outline is one SVG
path of straight lines, in a box whose longer side is 1000. A country the map does not draw on its own has
its position written below by hand and no outline. Kosovo is part of the outline of Serbia (ADL A16; owner,
11.08.2026).

Two countries the map does draw are written with no outline, because it draws Crimea with Russia and the owner has not
said how the portal should: the passport of a member who lives there stands without one. That is the coordinator's reasoning
of 26.12.2026, not a decision of the owner; on the day he decides, UNDECIDED is what changes.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CODEBOOK = json.loads((ROOT / 'frontend/src/data/countries.json').read_text(encoding='utf-8'))
MAP = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
OUT = ROOT / 'backend/src/main/resources/passport/countries.tsv'

# Longitude and latitude of the twelve the map does not draw.
BY_HAND = {'CX': (105.7, -10.5), 'GF': (-53.1, 4), 'GI': (-5.35, 36.1), 'GP': (-61.5, 16.2), 'BQ': (-68.3, 12.2),
           'CC': (96.9, -12.2), 'YT': (45.2, -12.8), 'MQ': (-61, 14.6), 'RE': (55.5, -21.1), 'CQ': (-2.4, 49.4),
           'SJ': (17, 78.5), 'TK': (-171.8, -9)}

UNDECIDED = {'RU', 'UA'}


def doubled(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))


def area(ring):
    return abs(doubled(ring)) / 2


def joined(rings):
    """Edges two rings share in opposite directions cancel; what is left is tied back into rings."""
    edges = {}
    for ring in rings:
        ring = [tuple(p) for p in ring]
        ring = ring if ring[0] == ring[-1] else ring + ring[:1]
        if doubled(ring) < 0:
            ring = ring[::-1]
        for a, b in zip(ring, ring[1:]):
            if a != b and edges.pop((b, a), None) is None:
                edges[(a, b)] = True
    onward = {}
    for a, b in edges:
        onward.setdefault(a, []).append(b)
    out = []
    while onward:
        start = at = next(iter(onward))
        ring = [start]
        while at in onward:
            step = onward[at].pop()
            if not onward[at]:
                onward.pop(at)
            ring.append(step)
            at = step
            if at == start:
                break
        out.append([list(p) for p in ring])
    return out


def simpler(line, by):
    """Douglas and Peucker."""
    if len(line) < 3:
        return line
    (x1, y1), (x2, y2) = line[0], line[-1]
    d = math.hypot(x2 - x1, y2 - y1)
    most = at = 0
    for i in range(1, len(line) - 1):
        x, y = line[i]
        h = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / d if d else math.hypot(x - x1, y - y1)
        if h > most:
            most, at = h, i
    return simpler(line[:at + 1], by)[:-1] + simpler(line[at:], by) if most > by else [line[0], line[-1]]


def box(ring):
    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
    return min(xs), min(ys), max(xs), max(ys)


rings, label = {}, {}
for feature in MAP['features']:
    facts = feature['properties']
    code = 'XK' if facts.get('ADM0_A3') == 'KOS' else facts.get('ISO_A2_EH') or facts.get('ISO_A2')
    if not code or code == '-99':
        continue
    shape = feature['geometry']
    polygons = [shape['coordinates']] if shape['type'] == 'Polygon' else shape['coordinates']
    rings.setdefault(code, []).extend(p[0] for p in polygons)
    label.setdefault(code, (facts['LABEL_X'], facts['LABEL_Y']))

rings['RS'] = sorted(joined(rings['RS'] + rings.pop('XK')), key=area, reverse=True)[:1]

# Two countries touch when they share at least two points of the map.
at_point, shared = {}, {}
for code, own in rings.items():
    for ring in own:
        for p in ring:
            at_point.setdefault(tuple(p[:2]), set()).add(code)
for codes in at_point.values():
    for a in codes:
        for b in codes - {a}:
            shared[a, b] = shared.get((a, b), 0) + 1


def outline(own):
    own = [[list(p[:2]) for p in ring] for ring in own]
    xs = [p[0] for ring in own for p in ring]
    if max(xs) - min(xs) > 300:
        own = [[[x + 360 if x < 0 else x, y] for x, y in ring] for ring in own]
    largest = max(own, key=area)
    b = box(largest)
    c = math.cos(math.radians((b[1] + b[3]) / 2))
    across = math.hypot((b[2] - b[0]) * c, b[3] - b[1])
    cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    kept = []
    for ring in own:
        q = box(ring)
        away = math.hypot(((q[0] + q[2]) / 2 - cx) * c, (q[1] + q[3]) / 2 - cy)
        # Distant territories and small islands are left out.
        if ring is largest or (area(ring) > .008 * area(largest) and away < .9 * across):
            kept.append(ring)
    flat = [[[x * c, -y] for x, y in ring] for ring in kept]
    left, top = min(p[0] for r in flat for p in r), min(p[1] for r in flat for p in r)
    wide, high = max(p[0] for r in flat for p in r) - left, max(p[1] for r in flat for p in r) - top
    s = 1000 / max(wide, high)
    d = ''
    for ring in flat:
        ring = [[(x - left) * s, (y - top) * s] for x, y in ring]
        half = len(ring) // 2
        ring = simpler(ring[:half + 1], 4)[:-1] + simpler(ring[half:], 4)
        if len(ring) > 3:
            d += 'M' + 'L'.join(f'{x:.0f} {y:.0f}' for x, y in ring[:-1]) + 'Z'
    return round(wide * s), round(high * s), d


lines = []
for country in CODEBOOK['region'] + CODEBOOK['rest']:
    code = country['code']
    if code in rings:
        x, y = label[code]
        w, h, d = (0, 0, '') if code in UNDECIDED else outline(rings[code])
        touching = ','.join(sorted(b for (a, b), n in shared.items() if a == code and n > 1))
        lines.append(f'{code}\t{round(x, 2)}\t{round(y, 2)}\t{touching}\t{w}\t{h}\t{d}')
    else:
        x, y = BY_HAND[code]
        lines.append(f'{code}\t{x}\t{y}\t\t0\t0\t')
OUT.write_text('\n'.join(lines) + '\n', encoding='utf-8', newline='\n')
print(len(lines), 'countries,', sum(1 for one in lines if one.endswith('\t')), 'with no outline')
