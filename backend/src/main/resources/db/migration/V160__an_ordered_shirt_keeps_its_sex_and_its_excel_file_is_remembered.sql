/*
 * WHOSE SHIRT WAS ORDERED IS FROZEN WITH ITS SIZE, AND WHAT THE LAST EXCEL FILE SAID IS REMEMBERED.
 *
 * The maker is sent a number of men's and of women's shirts of every size (owner, 28.12.2026: „Tako da vidim koliko muških i
 * ženskih majica ide po narudžini”), so a sex put right after the order would move a shirt that is being made from one
 * column to the other. `member_shirt` therefore keeps it, as V159 keeps the size.
 *
 * WHAT WAS ORDERED BEFORE THIS takes the sex its member has now, which is the only one written down anywhere. Every row has
 * its member (`member_shirt_competitor_fk` cascades), so none is left without.
 *
 * `shirt_file` IS THE LAST EXCEL FILE OF A SEASON, one row, written over by the next: when it was taken, by whom, and the
 * numbers in it, so that the question before an order can say what has changed since. NUMBERS AND NOBODY'S NAME: the file
 * itself has no more in it. `men` and `women` are the seven sizes of `member_shirt_size_known` in their order.
 *
 * `ordered_at` is the order that was written down after it (`member_shirt.ordered_at`), from which moment the file belongs
 * to that order and is no file of the next one; an order taken back empties it again.
 */
alter table member_shirt add column gender text;

update member_shirt set gender = competitor.gender from competitor where competitor.id = member_shirt.competitor_id;

alter table member_shirt alter column gender set not null;

alter table member_shirt add constraint member_shirt_gender_known check (gender in ('M', 'F'));

create table shirt_file (
    season        integer     not null,
    men           integer[]   not null,
    women         integer[]   not null,
    taken_at      timestamptz not null,
    taken_by      bigint,
    taken_by_name text        collate sr_latn not null,
    ordered_at    timestamptz,

    constraint shirt_file_pk primary key (season),
    constraint shirt_file_taken_by_fk foreign key (taken_by) references account (id) on delete set null,
    constraint shirt_file_season_not_before_the_league check (season >= 2027),
    constraint shirt_file_men_of_seven_sizes check (cardinality(men) = 7 and array_position(men, null) is null and 0 <= all (men)),
    constraint shirt_file_women_of_seven_sizes check (cardinality(women) = 7 and array_position(women, null) is null and 0 <= all (women)),
    constraint shirt_file_taken_by_name_not_blank check (btrim(taken_by_name) <> '')
);

create index shirt_file_taken_by_idx on shirt_file (taken_by);

comment on column member_shirt.gender is 'The sex the shirt was ordered in, frozen with the size.';

comment on table shirt_file is 'The last Excel file of the shirts of a season: when and by whom it was taken, its numbers of men''s and women''s shirts of the seven sizes, and the order that was written down after it.';
