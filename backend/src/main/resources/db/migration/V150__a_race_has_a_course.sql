/* THE COURSE OF A RACE, AND THE MAP UNDER IT.

   Owner, 27.12.2026: „Hocu ovaj tvoj predlog sa mapom, prebrutalan je." The administration puts a file on a race; the page
   of the event draws the course over a map and its heights under it. And the same day, about offering that file for a watch:
   „Necu da trazim dozvolu organizatora, zanemari tu oznaku. Ukoliko budem imao problem, skinucu gpx", so there is no mark of
   consent here: a course that stands is offered, and one that is deleted is gone with everything made from it.

   FOUR TABLES, because they live for different lengths of time and are written by different hands:

     course             the file of one race and what was read off it, written by the administration. One race, one course;
                        a new file is a NEW ROW, so a row never changes what it was drawn from.
     course_point       the named points of that course, whose kind the administration confirms or changes.
     event_map          the map of one event: which courses it was last drawn of, and when to try again where it failed.
     event_map_picture  the pictures it consists of, two sizes for each course and two for all of them together.

   NOTHING IS WRITTEN INTO `race`: its length and climb are typed by hand and the points are counted from those, and the file
   never changes them.

   WHETHER A MAP IS UP TO DATE IS A COMPARISON AND NOT A MARK. `drawn_of` is the courses it was drawn of; when that is no
   longer the courses of the event (one added, replaced, deleted, or gone with its race), the map is drawn anew by whoever
   compares, so no road that changes a course or a race has to say so.

   A PICTURE IS HELD AS EVERY OTHER ONE IS (V54, V108, V111, V123): a nullable pointer into `photo`, `on delete set null`, an
   index on it, `a_photo_is_held` taught to ask, and the deferred trigger that takes away a photo nobody holds.

   Every table is new, so no row stood before this file that a constraint below could meet (CLAUDE.md, section 11). The
   function replaced answers one more question and changes no row. */
create table course (
    id            bigserial   not null,
    race_id       bigint      not null,
    file_name     text        not null,
    original      bytea       not null,
    /* What is offered for a watch: written anew from the course, with no author, program or time in it. */
    for_a_watch   bytea       not null,
    added_at      timestamptz not null,
    length_m      integer     not null,
    /* Null, with the heights of the line and the climb, where the file does not say how high the course is: such a course
       is drawn on the map and has no profile. */
    ascent_m      integer,
    descent_m     integer,
    climb_gain_m  integer,
    climb_from_m  integer,
    climb_to_m    integer,
    apart_m       integer     not null,
    /* The line, one place in the four for one point: hundred thousandths of a degree, metres of height, metres from the
       start. */
    line_lat      integer[]   not null,
    line_lon      integer[]   not null,
    line_ele      integer[],
    line_along    integer[]   not null,

    constraint course_pk primary key (id),
    constraint course_one_per_race unique (race_id),
    constraint course_race_fk foreign key (race_id) references race (id) on delete cascade,
    constraint course_file_name_shape check (btrim(file_name) <> '' and char_length(file_name) <= 200),
    constraint course_original_at_most_five_megabytes check (octet_length(original) between 1 and 5242880),
    constraint course_measures_not_negative check (length_m > 0 and ascent_m >= 0 and descent_m >= 0 and apart_m >= 0),
    constraint course_climb_whole_or_none check (num_nonnulls(climb_gain_m, climb_from_m, climb_to_m) in (0, 3)),
    constraint course_heights_whole_or_none check (num_nonnulls(ascent_m, descent_m, line_ele) in (0, 3)
        and (climb_gain_m is null or line_ele is not null)),
    constraint course_line_of_one_length check (cardinality(line_lat) >= 2 and cardinality(line_lon) = cardinality(line_lat)
        and cardinality(line_ele) = cardinality(line_lat) and cardinality(line_along) = cardinality(line_lat))
);

create table course_point (
    id        bigserial        not null,
    course_id bigint           not null,
    position  integer          not null,
    name      text             not null,
    kind      text             not null,
    lat       double precision not null,
    lon       double precision not null,
    along_m   integer          not null,

    constraint course_point_pk primary key (id),
    constraint course_point_course_fk foreign key (course_id) references course (id) on delete cascade,
    constraint course_point_one_per_place unique (course_id, position),
    constraint course_point_name_length check (char_length(name) <= 120),
    constraint course_point_kind_known check (kind in ('aid', 'control', 'other')),
    constraint course_point_along_not_negative check (along_m >= 0)
);

create table event_map (
    event_id bigint   not null,
    drawn_of bigint[] not null default '{}',
    tried_of bigint[] not null default '{}',
    failures integer  not null default 0,
    retry_at timestamptz,
    /* The names of towns and hills round the courses, as the page is given them. */
    places   jsonb    not null default '[]',

    constraint event_map_pk primary key (event_id),
    constraint event_map_event_fk foreign key (event_id) references btl_event (id) on delete cascade,
    constraint event_map_failures_counted check (failures >= 0),
    constraint event_map_places_are_a_list check (jsonb_typeof(places) = 'array')
);

create table event_map_picture (
    id               bigserial        not null,
    event_id         bigint           not null,
    /* Null for the picture of all the courses together. */
    course_id        bigint,
    size             text             not null,
    width            integer          not null,
    height           integer          not null,
    west             double precision not null,
    north            double precision not null,
    east             double precision not null,
    south            double precision not null,
    meters_per_pixel double precision not null,
    photo_id         bigint,

    constraint event_map_picture_pk primary key (id),
    constraint event_map_picture_map_fk foreign key (event_id) references event_map (event_id) on delete cascade,
    constraint event_map_picture_course_fk foreign key (course_id) references course (id) on delete cascade,
    constraint event_map_picture_photo_fk foreign key (photo_id) references photo (id) on delete set null,
    constraint event_map_picture_once unique nulls not distinct (event_id, course_id, size),
    constraint event_map_picture_size_known check (size in ('wide', 'narrow')),
    constraint event_map_picture_covers_ground check (width > 0 and height > 0 and west < east and south < north
        and meters_per_pixel > 0)
);

create index event_map_picture_course_idx on event_map_picture (course_id);
create index event_map_picture_photo_idx on event_map_picture (photo_id);


/* Does any of the EIGHT columns point at this photo: V123's function with `event_map_picture.photo_id` added last. */
create or replace function a_photo_is_held(the_photo bigint) returns boolean
    language sql
    stable
as $body$
    select exists (select 1 from competitor where photo_id = the_photo)
        or exists (select 1 from verification where photo_id = the_photo)
        or exists (select 1 from team where logo_id = the_photo)
        or exists (select 1 from team_proposal where logo_id = the_photo)
        or exists (select 1 from league where logo_id = the_photo)
        or exists (select 1 from sponsor where logo_id = the_photo)
        or exists (select 1 from sponsor_logo_cut where photo_id = the_photo)
        or exists (select 1 from event_map_picture where photo_id = the_photo)
$body$;


create constraint trigger event_map_picture_leaves_a_photo_nobody_holds
    after update of photo_id or delete on event_map_picture
    deferrable initially deferred
    for each row
    execute function a_photo_nobody_holds_goes();


comment on table course is 'The course of one race: the file the administration put on it and what was read off it.';
comment on table course_point is 'The named points of a course: aid stations, controls and the rest.';
comment on table event_map is 'The map of an event: the courses it was last drawn of, and when to try again.';
comment on table event_map_picture is 'One picture of that map: of one course or of all of them, wide or narrow.';
