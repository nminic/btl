/*
 * WHO WAS GIVEN THE SHIRT OF A SEASON, WHEN, AND WHO WROTE IT DOWN.
 *
 * The owner, 27.12.2026: „Evidencija majica moze”. Every member is given one (03.12.2026: „dobiće je svaki član”), so
 * nothing here asks about points. Medals and prizes are not in it: „Medalje i nagrade ce se urucivati ipak na svecanoj
 * dodeli na kraju godine.” (27.12.2026).
 *
 * A ROW IS A SHIRT THAT WAS GIVEN, and no row is a shirt that was not. One entered by mistake is deleted, so there is
 * no third state.
 *
 * THE SIZE IS THE ONE HE WAS GIVEN, frozen from `competitor.shirt_size` in the statement that writes the row: a member
 * changes his size himself, and the shirts that are left are counted by what left the box.
 *
 * NOT HUNG OFF `membership`: a season cancelled after the shirt was handed over leaves the shirt where it is. That he
 * holds the season is asked when the row is written. The row goes with the member, and the name of whoever wrote it
 * down stays when the account goes, as on every trail of the portal (V9, V16, V35, V63).
 *
 * Nothing that stands is read or changed: the first shirts are given from 1.1.2027.
 */
create table shirt_given (
    competitor_id bigint      not null,
    season        integer     not null,
    size          text        not null,
    given_at      timestamptz not null,
    given_by      bigint,
    given_by_name text        collate sr_latn not null,

    constraint shirt_given_pk primary key (competitor_id, season),
    constraint shirt_given_competitor_fk foreign key (competitor_id) references competitor (id) on delete cascade,
    constraint shirt_given_given_by_fk foreign key (given_by) references account (id) on delete set null,
    constraint shirt_given_season_not_before_the_league check (season >= 2027),
    /* The seven of `competitor_shirt_size_known` (V8). */
    constraint shirt_given_size_known check (size in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
    constraint shirt_given_given_by_name_not_blank check (btrim(given_by_name) <> '')
);

create index shirt_given_given_by_idx on shirt_given (given_by);

comment on table shirt_given is 'The shirt of a season a member was given: which size, when and who wrote it down. No row means not given.';
