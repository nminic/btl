/*
 * THE SHIRT OF A SEASON IS ORDERED, AND LATER GIVEN: ONE ROW THAT KNOWS BOTH.
 *
 * The owner, 28.12.2026: „možda treba u koloni Majice na pregledu takmičara da budu dva checkboxa, prvi da govori da li je
 * majica naručena, a drugi da li je predata.”
 *
 * `shirt_given` (V140) is replaced, because a row of it says „given” and most rows are now of a shirt that is only
 * ordered. ONE ROW AND NOT TWO TABLES: a given shirt is an ordered one, so the two facts cannot disagree, and there is one
 * size. No row is still a shirt nobody ordered.
 *
 * THE SIZE IS THE ONE THAT WAS ORDERED, frozen in the statement that writes the row, as V140 froze the one given: a member
 * changes his size himself, and the shirt that comes from the maker is the one that was ordered.
 *
 * A SHIRT GIVEN WITHOUT AN ORDER BEFORE IT IS ORDERED BY THE SAME PRESS: `ordered_at` is then `given_at` to the instant,
 * which is how taking that press back knows to leave nothing behind. What V140 wrote down is carried over as exactly
 * that, so nobody is said to have ordered anything on a day nobody did.
 *
 * What V140 decided stands: it goes with the member, it outlives a cancelled season, and the names outlive the accounts.
 */
create table member_shirt (
    competitor_id   bigint      not null,
    season          integer     not null,
    size            text        not null,
    ordered_at      timestamptz not null,
    ordered_by      bigint,
    ordered_by_name text        collate sr_latn not null,
    given_at        timestamptz,
    given_by        bigint,
    given_by_name   text        collate sr_latn,

    constraint member_shirt_pk primary key (competitor_id, season),
    constraint member_shirt_competitor_fk foreign key (competitor_id) references competitor (id) on delete cascade,
    constraint member_shirt_ordered_by_fk foreign key (ordered_by) references account (id) on delete set null,
    constraint member_shirt_given_by_fk foreign key (given_by) references account (id) on delete set null,
    constraint member_shirt_season_not_before_the_league check (season >= 2027),
    /* The seven of `competitor_shirt_size_known` (V8). */
    constraint member_shirt_size_known check (size in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
    constraint member_shirt_ordered_by_name_not_blank check (btrim(ordered_by_name) <> ''),
    constraint member_shirt_given_by_name_not_blank check (btrim(given_by_name) <> ''),
    /* The day and the name of the giving are there together or not at all; the account may have gone since. */
    constraint member_shirt_given_is_whole check ((given_at is null) = (given_by_name is null)),
    constraint member_shirt_nobody_gave_what_was_not_given check (given_by is null or given_at is not null)
);

insert into member_shirt (competitor_id, season, size, ordered_at, ordered_by, ordered_by_name, given_at, given_by,
                          given_by_name)
select competitor_id, season, size, given_at, given_by, given_by_name, given_at, given_by, given_by_name
from shirt_given;

drop table shirt_given;

create index member_shirt_ordered_by_idx on member_shirt (ordered_by);

create index member_shirt_given_by_idx on member_shirt (given_by);

comment on table member_shirt is 'The shirt of a season of a member: the size that was ordered, when and by whom, and when and by whom it was given. No row means not ordered.';
