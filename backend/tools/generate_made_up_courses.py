"""Writes the courses the cases read. Nobody has ever run them: they lie in the middle of the Black Sea.

    python -I backend/tools/generate_made_up_courses.py

It writes three files as an organiser's planner would, `backend/src/test/resources/courses/{light,thirty,marathon}.gpx`, and
the answer of `GET /api/events/{slug}/courses` for the five of them, `frontend/src/test/nigdina.json`. The same every time.

A real course is not kept in a public repository: what is once in its history cannot be taken down when its organiser asks
for that. So the shape is made up here and only what is hard about the real ones is imitated: points at uneven steps, a
few of them two hundred metres apart, points written twice, heights with noise and here and there one far off, a stretch
passed twice, roads that more courses share, a named point beside the road, two of them close to one another, and a start
that is not where the finish is.

The measures the cases expect are NOT taken from here nor from the portal: they were measured on the written files by
another program (the one the accepted drawing was measured with).
"""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FILES = ROOT / 'backend/src/test/resources/courses'
ANSWER = ROOT / 'frontend/src/test/nigdina.json'

LAT0, LON0 = 43.2, 31.0
A, E2 = 6378137, 0.00669438

# Kilometres east and north of the finish. X is passed twice by the two longest.
NODES = {'F': (0, 0), 'N': (.25, .35), 'P': (1.9, 1.3), 'X': (3.6, .7), 'C': (5, -2.2), 'D': (7.6, -2.6), 'E': (9.3, -.6),
         'G': (8.2, 1.5), 'H': (6.3, 3.4), 'I': (5.2, 1.9), 'K': (3, 3.2), 'L': (.9, 2.7), 'M': (-.3, 1.4), 'S': (1.6, -1.2)}

# What a course goes through, how long it should come out, and the legs of its own that are bent until it does.
COURSES = [
    ('marathon', 'FPXCDEGHIXKLMNF', 42.66, ('DE', 'EG', 'GH', 'HI')),
    ('thirty', 'FPXCDIXKLMNF', 32.49, ('DI',)),
    ('fifteen', 'FPXKMNF', 15.88, ('KM',)),
    ('light', 'SPMNF', 8.36, ('SP', 'PM')),
    ('short', 'SNF', 3.39, ('SN',)),
]
SHARED = 1.32

CONTROL, AID = 'Ellenőrzőpont', 'Frissítőpont'
AT_X = 'Bukova međa'
LAST = 'Baštenska ulica'
# Name, words, where along the file in kilometres, and how many metres beside it.
BESIDE = {
    'marathon': [('Jozina čuka', CONTROL, 3.0, 2), (AT_X, CONTROL, 'X', 1), ('Ribnjak Žabokrek', AID, 10.6, 1),
                 ('Gavrino', AID, 14.9, 31), ('Medena poljana', CONTROL, 18.1, 2), ('Ladovina', AID, 21.7, 1),
                 ('Kukov vrh', CONTROL, 26.4, 2), ('Žuto-plavi putokaz', CONTROL, 30.1, 0), ('Grnčarska dolja', AID, 31.2, 1),
                 ('Krst na vidikovcu', AID, 35.8, 1), (LAST, CONTROL, 41.2, 1)],
    'thirty': [('Jozina čuka', CONTROL, 3.0, 1), (AT_X, CONTROL, 'X', 1), ('Ribnjak Žabokrek', AID, 10.6, 2),
               ('Gavrino', AID, 14.9, 28), ('Žuto-plavi putokaz', CONTROL, 19.9, 1), ('Grnčarska dolja', AID, 21.0, 2),
               ('Krst na vidikovcu', AID, 25.6, 1), (LAST, CONTROL, 31.0, 1)],
    'fifteen': [('Jozina čuka', CONTROL, 3.0, 1), (AT_X, CONTROL, 'X', 1), ('Krst na vidikovcu', AID, 9.4, 1),
                (LAST, CONTROL, 14.4, 1)],
    'light': [('Mesarov salaš', AID, 3.6, 6), ('Mali Budžak', CONTROL, 4.8, 2), (LAST, CONTROL, 6.9, 0)],
    'short': [('Vinarija Stare Nemanje', AID, 1.9, 1)],
}


def metres_of_a_degree(lat):
    w = 1 - E2 * math.sin(math.radians(lat)) ** 2
    return math.radians(A * (1 - E2) / w ** 1.5), math.radians(A / math.sqrt(w) * math.cos(math.radians(lat)))


NORTH, EAST = metres_of_a_degree(LAT0)


def between(a, b):
    north, east = metres_of_a_degree((a[0] + b[0]) / 2)
    return math.hypot(north * (b[0] - a[0]), east * (b[1] - a[1]), b[2] - a[2])


# THE GROUND ---------------------------------------------------------------------------------------------

_hills = random.Random(1912)
WAVES = [(2 * math.pi / _hills.uniform(1.3, 4.2), _hills.uniform(0, 2 * math.pi), _hills.uniform(0, 2 * math.pi)) for _ in range(9)]


def hill(x, y):
    """Nought at the finish and between nought and one elsewhere."""
    swing = sum(math.sin(k * (x * math.cos(turn) + y * math.sin(turn)) + phase) for k, turn, phase in WAVES) / 4.5
    return (1 - math.exp(-(x * x + y * y) / 1.6)) * (.5 + .5 * math.tanh(swing * 1.3))


# THE ROADS ----------------------------------------------------------------------------------------------

class Leg:
    """From one crossing to the next, bent by as much as it is asked to be, and always walked in the same steps."""

    def __init__(self, name):
        self.ends = NODES[name[0]], NODES[name[1]]
        self.far = math.dist(*self.ends)
        own = random.Random('leg ' + name)
        waves = max(3, int(self.far * 5))
        self.bends = [(k, own.gauss(0, 1) / (k + 1.5) ** .9) for k in range(1, waves)]
        self.steps = [0.0]

        while self.steps[-1] < 1:
            step = min(150, own.lognormvariate(math.log(23), .85))
            self.steps.append(self.steps[-1] + max(3, step) / 1000 / self.far / 1.35)

        # A few long steps over nothing: a planner puts no points on a straight road.
        for _ in range(int(self.far / 1.2)):
            at = own.randrange(3, len(self.steps) - 4)
            del self.steps[at:at + 3]

        self.steps = [step / self.steps[-1] for step in self.steps]

    def bent(self, by):
        (ax, ay), (bx, by_) = self.ends
        ux, uy = (bx - ax) / self.far, (by_ - ay) / self.far
        line = []

        for t in self.steps:
            off = by * self.far / 10 * sum(a * math.sin(k * math.pi * t) for k, a in self.bends)
            line.append((ax + (bx - ax) * t - uy * off, ay + (by_ - ay) * t + ux * off))

        return line


def length(line):
    return sum(math.dist(a, b) for a, b in zip(line, line[1:]))


def solved(low, high, wanted, measured):
    for _ in range(60):
        middle = (low + high) / 2
        low, high = (middle, high) if measured(middle) < wanted else (low, middle)

    return low


def track(name, legs, steepness):
    """As the planner of one course writes it: to a millionth of a degree, with its own noise."""
    own = random.Random('course ' + name)
    points, drift = [], 0

    for leg in legs:
        for x, y in (leg if not points else leg[1:]):
            drift = .7 * drift + own.gauss(0, .22)
            far_off = own.choice((-1, 1)) * own.uniform(3, 7) if own.random() < .006 else 0
            points.append((round(LAT0 + y * 1000 / NORTH + own.gauss(0, 4e-6), 6), round(LON0 + x * 1000 / EAST + own.gauss(0, 4e-6), 6),
                           round(105 + steepness * hill(x, y) + drift + far_off, 2)))

            if own.random() < .032:
                points.append((points[-1][0], points[-1][1], round(points[-1][2] + own.choice((0, 0, .01)), 2)))

    return points


def climbed(points):
    up, stood = 0, points[0][2]

    for *_, height in points:
        if abs(height - stood) >= 2:
            up, stood = up + max(0, height - stood), height

    return up


def made():
    legs = {}
    made_up = {}

    def of(through):
        return [through[at:at + 2] for at in range(len(through) - 1)]

    names = sorted({leg for _, through, _, _ in COURSES for leg in of(through)})
    bent = {}

    for name in names:
        legs[name] = Leg(name)
        bent[name] = legs[name].bent(solved(0, 9, SHARED * legs[name].far, lambda by: length(legs[name].bent(by))))

    steepness = 190

    for _ in range(4):
        for course, through, wanted, own in COURSES:
            def whole(by):
                for name in own:
                    bent[name] = legs[name].bent(by)
                line = track(course, [bent[name] for name in of(through)], steepness)
                return sum(between(a, b) for a, b in zip(line, line[1:])) / 1000
            whole(solved(0, 9, wanted, whole))
        longest = [bent[name] for name in of(COURSES[0][1])]
        steepness = solved(50, 500, 1052, lambda by: climbed(track('marathon', longest, by)))

    for course, through, _, _ in COURSES:
        made_up[course] = track(course, [bent[name] for name in of(through)], steepness)

    return made_up


# WHAT IS READ OFF THEM, for the answer the page is given --------------------------------------------------

def laid(points):
    along = [0]

    for a, b in zip(points, points[1:]):
        along.append(along[-1] + between(a, b))

    middle = (min(p[0] for p in points) + max(p[0] for p in points)) / 2
    north, east = metres_of_a_degree(middle)
    return [((p[1] - LON0) * east, (p[0] - LAT0) * north, p[2], d) for p, d in zip(points, along)]


def off(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    square = dx * dx + dy * dy
    part = 0 if square == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / square))
    return math.hypot(p[0] - a[0] - part * dx, p[1] - a[1] - part * dy)


def fewer(way):
    kept, ends = {0, len(way) - 1}, [(0, len(way) - 1)]

    while ends:
        first, last = ends.pop()
        a, b = way[first], way[last]
        worst, where = 1, None

        for at in range(first + 1, last):
            p = way[at]
            level = a[2] + (b[2] - a[2]) * (p[3] - a[3]) / ((b[3] - a[3]) or 1)
            here = max(off(p, a, b) / 4, abs(p[2] - level) / 2)
            if here > worst:
                worst, where = here, at

        if where is not None:
            kept.add(where)
            ends += [(first, where), (where, last)]

    return sorted(kept)


def longest_climb(way):
    low = high = 0
    rising, best = False, None

    def higher(best):
        gain = round(way[high][2] - way[low][2])
        return best if best and best[0] >= gain else (gain, way[low][3], way[high][3])

    for at, (_, _, z, _) in enumerate(way):
        if rising:
            if z > way[high][2]:
                high = at
            elif way[high][2] - z >= 12:
                best, rising, low = higher(best), False, at
        elif z <= way[low][2]:
            low = at
        elif z - way[low][2] >= 12:
            rising, high = True, at

    return higher(best) if rising else best


def named(course, points):
    """
    Beside the course at the kilometre it is asked for, to the right of the way there. The one at the crossing stands by the
    road of the second pass, and so nearer to it than to the first, which is the one the order of the file means.
    """
    way = laid(points)
    found = []

    for name, words, km, beside in BESIDE[course]:
        if km == 'X':
            near = [one for one in range(len(way)) if math.dist(way[one][:2], [1000 * part for part in NODES['X']]) < 60]
            first = [one for one in near if way[one][3] - way[near[0]][3] < 300]
            at = max(near, key=lambda one: way[one][3] - math.dist(way[one][:2], [1000 * part for part in NODES['X']]) * 4)
            at += 1
            stands = min(first, key=lambda one: math.dist(way[one][:2], way[at][:2]))
        else:
            at = stands = min(range(1, len(way) - 1), key=lambda one: abs(way[one][3] - km * 1000))

        a, b = way[max(0, at - 2)], way[at + 2]
        far = math.dist(a[:2], b[:2])
        found.append((name, words, way[stands][3], round(points[at][0] - (b[0] - a[0]) / far * beside / NORTH, 6),
                      round(points[at][1] + (b[1] - a[1]) / far * beside / EAST, 6)))

    return found


def frame(points, wide, url):
    width, height, edge_x, edge_y = (700, 470, 46, 40) if wide else (326, 300, 24, 26)
    lats, lons = [p[0] for p in points], [p[1] for p in points]
    lat, lon = (min(lats) + max(lats)) / 2, (min(lons) + max(lons)) / 2
    north, east = metres_of_a_degree(lat)
    scale = max(1.5, (max(lons) - min(lons)) * east / (width - 2 * edge_x), (max(lats) - min(lats)) * north / (height - 2 * edge_y))
    x, y = width * scale / 2 / east, height * scale / 2 / north
    return {'url': f'/api/photos/{url}', 'width': width, 'height': height, 'west': round(lon - x, 6), 'north': round(lat + y, 6),
            'east': round(lon + x, 6), 'south': round(lat - y, 6), 'metersPerPixel': round(scale, 4)}


def differences(numbers):
    return numbers[:1] + [b - a for a, b in zip(numbers, numbers[1:])]


def places():
    own = random.Random('places')
    starts = ['Bre', 'Vla', 'Gor', 'Dub', 'Zla', 'Jas', 'Kru', 'Lip', 'Mra', 'Osi', 'Pla', 'Rad', 'Sta', 'Tis', 'Ća', 'Šlji', 'Žu', 'Čuka']
    ends = ['rica', 'novo', 'dol', 'kovac', 'vina', 'nište', 'šica', 'čevo', 'njak', 'dža', 'bara', 'đevo']
    second = ['', '', '', ' brdo', ' polje', ' potok', ' salaši', ' međa']
    said = [('Nigdograd', 'town', 1.9, -2.3, None), ('Tamnovac', 'town', -1.6, 3.6, None)]

    for kind, count in (('village', 11), ('peak', 4), ('suburb', 18), ('hamlet', 9), ('locality', 73)):
        for _ in range(count):
            name = own.choice(starts) + own.choice(ends) + ('-vrh' if kind == 'peak' else own.choice(second))
            x, y = own.uniform(-1.8, 11), own.uniform(-4.4, 5)
            said.append((name, kind, x, y, round(105 + 200 * hill(x, y)) if kind == 'peak' else None))

    return [{'name': name, 'kind': kind, 'lat': round(LAT0 + y * 1000 / NORTH, 5), 'lon': round(LON0 + x * 1000 / EAST, 5), 'ele': ele}
            for name, kind, x, y, ele in said]


def main():
    made_up = made()
    beside = {course: named(course, points) for course, points in made_up.items()}

    for course in ('light', 'thirty', 'marathon'):
        lines = ['<?xml version="1.0" encoding="UTF-8"?>',
                 '<gpx version="1.1" creator="somebody\'s program" xmlns="http://www.topografix.com/GPX/1/1">',
                 '<metadata><author><name>Somebody</name></author><time>2026-01-02T03:04:05Z</time></metadata>']
        lines += [f'<wpt lat="{lat}" lon="{lon}"><name>{name}</name><cmt>{words}</cmt></wpt>' for name, words, _, lat, lon in beside[course]]
        lines += ["<trk><name>Somebody's run</name><trkseg>"]
        lines += [f'<trkpt lat="{lat}" lon="{lon}"><ele>{ele:g}</ele></trkpt>' for lat, lon, ele in made_up[course]]
        lines += ['</trkseg></trk></gpx>', '']
        (FILES / f'{course}.gpx').write_bytes('\n'.join(lines).encode())

    races = {'marathon': (8121, 42.7), 'thirty': (8122, 32.5), 'fifteen': (8123, 15.9), 'light': (8124, 8.4), 'short': (8125, 3.4)}
    answered, number = [], 3100

    for course, points in made_up.items():
        race, km = races[course]
        way = laid(points)
        to_typed = km * 1000 / way[-1][3]
        kept = fewer(way)
        climb = longest_climb(way)
        stands = []

        for name, words, metres, lat, lon in beside[course]:
            number += 1
            stands.append({'id': number, 'name': name, 'kind': 'aid' if words == AID else 'control', 'km': round(metres * to_typed / 1000, 1),
                           'lat': lat, 'lon': lon})

        answered.append({
            'raceId': race, 'lengthKm': km,
            'line': {'lat': differences([round(points[at][0] * 1e5) for at in kept]), 'lon': differences([round(points[at][1] * 1e5) for at in kept]),
                     'ele': differences([round(points[at][2]) for at in kept]), 'm': differences([round(way[at][3] * to_typed) for at in kept])},
            'points': stands,
            'climb': {'gainM': climb[0], 'fromKm': round(climb[1] * to_typed / 1000, 2), 'toKm': round(climb[2] * to_typed / 1000, 2)},
            'apartM': round(math.dist(way[0][:2], way[-1][:2])),
            'maps': {'wide': frame(points, True, course + '-d'), 'narrow': frame(points, False, course + '-m')},
            'file': {'url': f'/api/events/nigdina-2027/courses/{race}/gpx', 'bytes': 90 * len(points)},
        })

    everything = [point for points in made_up.values() for point in points]
    answer = {'map': {'state': 'ready', 'all': {'wide': frame(everything, True, 'all-d'), 'narrow': frame(everything, False, 'all-m')},
                      'places': places()}, 'courses': answered}
    ANSWER.write_bytes(json.dumps(answer, ensure_ascii=False, separators=(',', ':')).encode())


if __name__ == '__main__':
    main()
