/* HOW MANY VISITS THE PORTAL HAS, KEPT AS TOTALS AND AS NOTHING ELSE.

   The owner, 27.12.2026, took the proposal and asked for it to be made: the portal counts for itself, in totals only, with
   no cookie, no account, no IP address and no third party. So no row here is about a visit or a person. A row is a day and a
   few words from closed lists, with how many times that happened, and the only thing ever done to it is adding one.

   A VISIT IS ONE OPENING OF THE PORTAL. Whether it was signed in is what the session said when it began, for the whole of it.
   A refresh and a new tab opened from the portal itself begin a visit whose source is 'reopened': written down, and left out
   of every number of visits.

   The days are Belgrade's. How many rows a day may leave is bounded by the lists: at most five sources, by the kinds of pages,
   by two, by two; and the posts of a day by the server (`VisitCounter`).

   THE KIND OF PAGE IS A WORD FROM THE ROUTER OF THE PORTAL, and the check asks for its shape only: the list lives in
   `VisitedPage`, held against the router by a test, so that a new page needs a word there and not a migration here.

   Nothing that stands is read or changed. */
create table visit_day (
    day                 date    not null,
    source              text    not null,
    first_page          text    not null,
    signed_in           boolean not null,
    on_phone            boolean not null,
    visits              integer not null default 0,
    went_on             integer not null default 0,
    opened_registration integer not null default 0,

    constraint visit_day_pk primary key (day, source, first_page, signed_in, on_phone),
    constraint visit_day_source_known check (source in ('direct', 'facebook', 'search', 'site', 'reopened')),
    constraint visit_day_first_page_shape check (first_page ~ '^[a-zA-Z]{1,40}$'),
    constraint visit_day_counts_not_negative check (visits >= 0 and went_on >= 0 and opened_registration >= 0)
);

create table visit_page_day (
    day       date    not null,
    page      text    not null,
    signed_in boolean not null,
    opened    integer not null default 0,
    went_on   integer not null default 0,

    constraint visit_page_day_pk primary key (day, page, signed_in),
    constraint visit_page_day_page_shape check (page ~ '^[a-zA-Z]{1,40}$'),
    constraint visit_page_day_counts_not_negative check (opened >= 0 and went_on >= 0)
);

/* The hour stands alone, tied to no source, page or member. */
create table visit_hour (
    day    date    not null,
    hour   integer not null,
    visits integer not null default 0,

    constraint visit_hour_pk primary key (day, hour),
    constraint visit_hour_of_a_day check (hour between 0 and 23),
    constraint visit_hour_visits_not_negative check (visits >= 0)
);

/* 'unknown' is a registration whose browser said nothing of the visit it came from. No hour, on purpose. */
create table visit_registration_day (
    day           date    not null,
    source        text    not null,
    registrations integer not null default 0,

    constraint visit_registration_day_pk primary key (day, source),
    constraint visit_registration_day_source_known
        check (source in ('direct', 'facebook', 'search', 'site', 'reopened', 'unknown')),
    constraint visit_registration_day_registrations_not_negative check (registrations >= 0)
);

/* A post is the day it was published on, as its link carries it: `?fb=270314`, and `270314b` for a second one that day. */
create table visit_post_day (
    day           date    not null,
    post          text    not null,
    visits        integer not null default 0,
    registrations integer not null default 0,

    constraint visit_post_day_pk primary key (day, post),
    constraint visit_post_day_post_shape check (post ~ '^[0-9]{6}[a-z]?$'),
    constraint visit_post_day_counts_not_negative check (visits >= 0 and registrations >= 0)
);

/* What the administrator calls a post. Without a row the screen says the day. */
create table visit_post_name (
    post text not null,
    name text not null,

    constraint visit_post_name_pk primary key (post),
    constraint visit_post_name_post_shape check (post ~ '^[0-9]{6}[a-z]?$'),
    constraint visit_post_name_name_said check (length(name) between 1 and 80 and name = btrim(name))
);

comment on table visit_day is 'Visits by the day, where they came from, the page they began on, signed in or not, phone or not.';
comment on table visit_page_day is 'Openings of a kind of page by the day, and how many of them were gone on from.';
comment on table visit_hour is 'Visits begun in an hour of a day, Belgrade time.';
comment on table visit_registration_day is 'Registrations by the day and the source of the visit they were sent from.';
comment on table visit_post_day is 'Visits and registrations that came through the link of a Facebook post.';
comment on table visit_post_name is 'What the administrator calls a Facebook post.';
