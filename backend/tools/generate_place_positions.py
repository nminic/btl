# -*- coding: utf-8 -*-
"""Writes V153: where every town of the codebook stands, and where the towns typed by hand stand.

    python -I backend/tools/generate_place_positions.py <directory with the GeoNames exports>

The directory holds the files as GeoNames publishes them (download.geonames.org/export/dump, CC BY 4.0; the
credit is on the terms of use page): cities500.zip, and one <COUNTRY>.zip for every country named in
TYPED below whose place cities500 does not carry. They are not kept in the repository, because they are
data somebody else publishes and 28 MB of it; what the portal needs of them is the migration.

The codebook itself is generate_reference_migrations.py's and is not touched here. A position is looked up by
`geonames_id` and never by a name, so this file does not care what a town is called, and V153 says the same
thing before and after a migration that renames towns.

WHAT IS IN TYPED, AND HOW A TOWN GOT THERE
------------------------------------------
An event may carry a town somebody typed (`btl_event.city`), and it is typed because the codebook does not have
it: a village, a mountain, a spa. The names below are the ones production held on 28.12.2026, each tied to ONE
row of GeoNames by its number. Where the country has several places of that name the number was chosen by what
the event itself proves, and the proof is written beside it. A name nothing proved is not here, and an event in
it is drawn by its country alone.
"""
import io
import json
import sys
import zipfile
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PLACES = REPO / 'frontend' / 'src' / 'test' / 'mock' / 'places.json'
TARGET = (REPO / 'backend' / 'src' / 'main' / 'resources' / 'db' / 'migration'
          / 'V153__a_town_knows_where_it_stands.sql')

# (country, the name as it is typed, the number of GeoNames, why this one where the name alone does not say)
TYPED = [
    ('AT', 'Bad Blumau', 2781668, ''),
    ('AT', 'Langenzersdorf', 2772998, ''),
    ('AT', 'Rauchwart', 2767871, ''),
    ('BA', 'Mrakovica', 3194776, ''),
    ('BE', 'Hofstade', 2795617, 'the race is run in Zemst, 31.05.2025; the other Hofstade is part of Aalst'),
    ('BG', 'Bilka', 11342564, 'the courses are named after Kodzha Kaya and Cheresha in the Rhodopes, and one climbs '
                              '500 m in 3.6 km; the other Bilka lies in a plain 79 m above the sea'),
    ('DE', 'Greding', 2917833, ''),
    ('HR', 'Mošćenička Draga', 3194856, ''),
    ('HR', 'Mukinje', 3275447, ''),
    ('HU', 'Balatonszőlős', 3055524, ''),
    ('HU', 'Csillagó', 3054072, ''),
    ('HU', 'Drégelypalánk', 3053514, ''),
    ('HU', 'Mátraháza', 3048296, ''),
    ('HU', 'Zobákpuszta', 3042534, ''),
    ('IT', 'Borgo Val di Taro', 3181746, ''),
    ('IT', 'Castel Bolognese', 3179735, ''),
    ('IT', 'Porto Recanati', 3170075, ''),
    ('RS', 'Aleksandrovac', 793142, 'the wine races of Župa'),
    ('RS', 'Babušnica', 793034, ''),
    ('RS', 'Cer', 3202736, 'the race is named after the battle of Cer, fought on the mountain'),
    ('RS', 'Deliblato', 836988, ''),
    ('RS', 'Donji Dušnik', 791194, ''),
    ('RS', 'Fruška Gora', 3200811, ''),
    ('RS', 'Goč', 790669, 'the mountain by Vrnjačka Banja: RunTrace holds races on Goč at 43.5601, 20.8471'),
    ('RS', 'Grgurevci', 3199574, ''),
    ('RS', 'Hajdukovo', 3196115, 'GeoNames has no village of the name; the start was the visitor centre on the shore of '
                                 'Lake Ludaš, and this is the lake'),
    ('RS', 'Ivanjica', 789988, ''),
    ('RS', 'Jelašnica', 789814, 'the gorge by Niš: RunTrace holds Jelašnica at 43.2948, 22.0581'),
    ('RS', 'Kopaonik', 8436574, ''),
    ('RS', 'Kosjerić', 3197622, ''),
    ('RS', 'Kostolac', 789210, ''),
    ('RS', 'Kučevo', 788937, ''),
    ('RS', 'Kula', 3196973, 'the town in Bačka: the organiser is the marathon of Sombor'),
    ('RS', 'Lipovac', 788642, 'by the monastery of Saint Stephen, near Aleksinac, under Leskovik'),
    ('RS', 'Mrsać', 862649, ''),
    ('RS', 'Niška Banja', 834855, ''),
    ('RS', 'Odžaci', 3194209, 'the town in Bačka: the half marathon starts in its centre'),
    ('RS', 'Petrovac na Mlavi', 787078, ''),
    ('RS', 'Pribojska Banja', 3303273, ''),
    ('RS', 'Prijepolje', 3192404, ''),
    ('RS', 'Radunje', 786553, ''),
    ('RS', 'Ram', 786494, ''),
    ('RS', 'Rtanj', 11280179, ''),
    ('RS', 'Rudno', 835708, 'both rows of the name are the one village, a kilometre apart'),
    ('RS', 'Sićevo', 785928, ''),
    ('RS', 'Sokobanja', 785704, ''),
    ('RS', 'Sopot', 785671, 'the races on Kosmaj, in the municipality of Belgrade'),
    ('RS', 'Svilajnac', 785184, ''),
    ('RS', 'Šid', 3190922, ''),
    ('RS', 'Takovo', 785143, 'the race is named after the uprising of Takovo; RunTrace holds Takovo at 44.0445, 20.3878'),
    ('RS', 'Tara', 3189202, 'the mountain'),
    ('RS', 'Topola', 785013, 'the races on Oplenac'),
    ('RS', 'Tornička Bobija', 3188959, ''),
    ('RS', 'Tutin', 784800, ''),
    ('RS', 'Veliko Gradište', 784535, ''),
    ('RS', 'Vitovnica', 784361, ''),
    ('RS', 'Zlot', 783831, ''),
    ('RS', 'Žagubica', 784031, ''),
    ('RS', 'Žiča', 837576, ''),
    ('SE', 'Enhörna', 8131766, ''),
    ('SK', 'Ivanka pri Dunaji', 3059767, ''),
    ('SK', 'Kolárovo', 3059448, ''),
    ('SK', 'Kordíky', 3059392, ''),
    ('SK', 'Kráľová pri Senci', 6640415, ''),
    ('SK', 'Marianka', 3058786, ''),
    ('SK', 'Most pri Bratislave', 3058632, ''),
    ('SK', 'Rajec', 3057910, ''),
    ('SK', 'Rovinka', 3057831, ''),
    ('SK', 'Stupava', 3057384, ''),
    ('SK', 'Šamorín', 3057757, ''),
    ('SK', 'Štrbské Pleso', 723465, ''),
    ('SK', 'Tešedíkovo', 3057205, ''),
    ('SK', 'Vrbové', 3056697, ''),
]

# Places GeoNames does not have, or has only as something else of the name, where RunTrace, the portal that timed
# the race, holds the point of the very event: (country, name, latitude, longitude, the event it is read from).
TIMED_BY_RUNTRACE = [
    ('RS', 'Devojački Bunar', '44.9981', '20.9490', 'Jesenji Fox Trail 2021'),
    ('RS', 'Tamnava', '44.4877', '20.2557', 'Military Experience Challenge 2023, at the shooting range Tamnava'),
]


def say(message):
    print(message, file=sys.stderr)


def rows(archive):
    """The rows of one GeoNames export, as lists of its nineteen columns."""
    with zipfile.ZipFile(archive) as export:
        with export.open(archive.stem + '.txt') as text:
            for line in io.TextIOWrapper(text, encoding='utf-8', newline='\n'):
                yield line.rstrip('\n').split('\t')


def rounded(degrees):
    """Four decimals, about eleven metres: finer than any town is a point."""
    return str(Decimal(degrees).quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP))


def positions(directory, wanted):
    """{number: (latitude, longitude)} of the wanted numbers, cities500 first and the countries after it."""
    found = {}
    archives = sorted(directory.glob('*.zip'), key=lambda path: (path.stem != 'cities500', path.stem))

    for archive in archives:
        with zipfile.ZipFile(archive) as export:
            if archive.stem + '.txt' not in export.namelist():
                say(f'{archive.name} is not a GeoNames export and is passed over')
                continue
        for row in rows(archive):
            number = int(row[0])
            if number in wanted and number not in found:
                found[number] = (rounded(row[4]), rounded(row[5]))

    return found


def sql_text(value):
    return "'" + value.replace("'", "''") + "'"


HEAD = """--
-- GENERATED FILE, and immutable from the day it merges (ADL A2).
--
-- Written by backend/tools/generate_place_positions.py out of
--   the GeoNames exports cities500 and one per country (CC BY 4.0), and frontend/src/test/mock/places.json
--
-- Do not edit this file and do not regenerate it over itself.
--

/* A TOWN KNOWS WHERE IT STANDS (owner, 28.12.2026, the map of races on a member's profile: „Kreni sa izradom mape,
   pravac Svetla”).

   Three things, and no name anywhere on the portal changes by any of them:

     1. `place` carries the latitude and the longitude of its town, looked up by the mark of the town
        (`geonames_id`) and never by its name, so it does not matter whether the migration that calls foreign
        towns by their Serbian names has run before this one;
     2. an event whose town was typed although the codebook has that very town, the same name in the same
        country, is tied to it. A country and a name are one town (V52), so the tie is not a guess;
     3. `typed_town_position` knows where the towns stand that are typed because the codebook has no such town.

   THE COLUMNS ARE NULLABLE, AND THAT IS THE ONE THING A READER MUST KNOW. A town the next delta of the codebook
   adds arrives without a position, and MISSING_COUNT towns of today have none in the exports either. A race in such a
   town is drawn by its country. */
alter table place
    add column latitude numeric(7, 4),
    add column longitude numeric(7, 4),
    /* The two numbers are one fact. A town that knows half of where it stands knows nothing. */
    add constraint place_position_is_whole check ((latitude is null) = (longitude is null)),
    add constraint place_position_is_on_the_earth
        check (latitude between -90 and 90 and longitude between -180 and 180);

create temporary table place_position_import (
    geonames_id bigint primary key,
    latitude numeric(7, 4) not null,
    longitude numeric(7, 4) not null
) on commit drop;

copy place_position_import (geonames_id, latitude, longitude) from stdin;
"""

AFTER_THE_TOWNS = """\\.

update place p
   set latitude = i.latitude, longitude = i.longitude
  from place_position_import i
 where i.geonames_id = p.geonames_id;

/* THE EVENTS WHOSE TYPED TOWN THE CODEBOOK HAS. The name stays what it was, letter for letter, because that is
   what the join asks for. */
update btl_event e
   set place_id = p.id, city = null, country_id = null
  from place p
 where p.country_id = e.country_id
   and p.name = e.city;

/* THE TOWNS THAT ARE TYPED BECAUSE THE CODEBOOK HAS NONE OF THE NAME: villages, mountains, spas.

   A table of its own and not more rows of `place`, because a row of `place` is offered in every field that asks for
   a town, is compared with the codebook the frontend ships, and is what an event is TIED to. None of that is wanted
   here: the event goes on carrying the name somebody typed, and this only says where that name is. An event typed
   tomorrow with the same name in the same country is found by it too.

   `geonames_id` is where the position was read, and is null for the two GeoNames does not have. */
create table typed_town_position (
    id          bigserial     not null,
    country_id  bigint        not null,
    name        text          not null collate sr_latn,
    geonames_id bigint,
    latitude    numeric(7, 4) not null,
    longitude   numeric(7, 4) not null,

    constraint typed_town_position_pk primary key (id),
    constraint typed_town_position_country_fk foreign key (country_id) references country (id)
        on delete restrict,
    constraint typed_town_position_country_name_unique unique (country_id, name),
    constraint typed_town_position_name_not_blank check (btrim(name) <> ''),
    constraint typed_town_position_is_on_the_earth
        check (latitude between -90 and 90 and longitude between -180 and 180)
);

insert into typed_town_position (country_id, name, geonames_id, latitude, longitude)
select c.id, t.name, t.geonames_id, t.latitude, t.longitude
  from (values
"""

TAIL = """       ) as t (country_code, name, geonames_id, latitude, longitude)
  join country c on c.code = t.country_code;
"""


def main(directory):
    towns = json.loads(PLACES.read_text(encoding='utf-8'))
    known = {town[0] for town in towns}
    wanted = known | {number for _, _, number, _ in TYPED}
    found = positions(Path(directory), wanted)

    nowhere = [town for town in towns if town[0] not in found]
    for town in nowhere:
        say(f'no position: {town}')

    lines = [HEAD.replace('MISSING_COUNT', str(len(nowhere))).rstrip('\n')]
    lines += ['\t'.join((str(town[0]), *found[town[0]])) for town in towns if town[0] in found]
    lines.append(AFTER_THE_TOWNS.rstrip('\n'))

    typed = []
    for country, name, number, why in TYPED:
        if number in known:
            raise SystemExit(f'{name} ({country}) is in the codebook: tie the event to it instead')
        typed.append((country, name, f'{number}::bigint', *found[number], why))
    for country, name, latitude, longitude, event in TIMED_BY_RUNTRACE:
        typed.append((country, name, 'null', latitude, longitude, f'RunTrace, {event}'))
    typed.sort(key=lambda row: (row[0], row[1]))

    for index, (country, name, number, latitude, longitude, why) in enumerate(typed):
        if why:
            lines.append(f'        /* {why} */')
        comma = ',' if index + 1 < len(typed) else ''
        lines.append(f'        ({sql_text(country)}, {sql_text(name)}, {number}, {latitude}, {longitude}){comma}')
    lines.append(TAIL.rstrip('\n'))

    TARGET.write_text('\n'.join(lines) + '\n', encoding='utf-8', newline='\n')
    say(f'{TARGET.name}: {len(towns) - len(nowhere)} towns, {len(typed)} typed ones, {TARGET.stat().st_size} bytes')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
