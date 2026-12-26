/*
 * A member adds the calendar of the league to his phone once, and the races come to it by themselves.
 *
 * Owner, 25.12.2026 (PDL, „ODLUKE 25.12.2026 uveče, vlasnik, kalendar u telefonu"): the member chooses what goes in,
 * the races he said he is going to at first, or the whole calendar. The older rules of the feed stand: „pretplatni
 * iCal feed sa stalnim URL-om po članu", „Svaki događaj zadržava isti `UID` kroz sve izmene", „Obrisan događaj se u
 * feedu šalje kao `STATUS:CANCELLED`, ne briše se nemo" (PDL), and „`SEQUENCE` se uvećava pri svakoj izmeni", „URL
 * feeda je tajna koja vredi kao pristup, pa nosi nepogodljiv token i mora da se može poništiti" (ADL).
 *
 * THREE THINGS THE SCHEMA DID NOT HOLD, and this file adds each:
 *
 *   calendar_address      whose address it is and what he chose. The address itself is NOT here: it is worked out of
 *                         a secret of the server and the salt of this row, and what is kept is its hash, so a copy of
 *                         the database opens nobody's calendar. A new address is a new salt and a new hash in the same
 *                         row, and the old one is then an address nobody has.
 *   calendar_cancelled    what is left of a race that was deleted. Deleting an event leaves nothing behind and takes
 *                         the announcements with it by cascade, so without this row a phone could only be left with a
 *                         race that vanished without a word.
 *   btl_event.changed_at  when what a calendar shows of the event last changed, which the number of a change is made
 *                         of.
 *
 * WRITTEN BY TRIGGERS AND NOT BY THE ROUTES, because four classes write an event or a race and a hand on production
 * writes the fifth way; a road that forgot would lose a cancellation silently, and nothing later could tell.
 *
 * THE TRIGGERS TAKE NO ROW OF A MEMBER, and that is why `calendar_cancelled.competitor_id` is no foreign key. The key
 * would take his row, and it would take it while the event is held for its deletion, which is the hardest hold there
 * is: a member who is rating the event at that moment holds his own row and wants the event (`CommentWriteApi`), and
 * the two would wait for each other. His rows here go with his calendar instead (the last trigger of this file), and
 * one that a deletion of an event and a deletion of a member wrote past each other is a number nobody answers to any
 * more, taken away by the run that forgets old cancellations.
 */

alter table btl_event
    add column changed_at timestamptz not null default now();

comment on column btl_event.changed_at is
    'When what a calendar in a phone shows of the event last changed: its name, day, town or address, or a race of it '
        'added, changed or deleted. Moved by triggers and never backwards, because the SEQUENCE of the event in every '
        'calendar is worked out of it (ADL: „SEQUENCE se uvećava pri svakoj izmeni”). An event written before this '
        'column carries the moment the column was made.';

create table calendar_address (
    competitor_id  bigint       not null,
    contents       text         not null,
    salt           text         not null,
    token_hash     text         not null,
    contents_since timestamptz  not null default clock_timestamp(),
    changed_at     timestamptz  not null default clock_timestamp(),
    constraint calendar_address_pk primary key (competitor_id),
    constraint calendar_address_competitor_fk foreign key (competitor_id) references competitor (id) on delete cascade,
    constraint calendar_address_token_hash_unique unique (token_hash),
    constraint calendar_address_contents_known check (contents in ('mine', 'whole')),
    constraint calendar_address_salt_shape check (salt ~ '^[A-Za-z0-9_-]{43}$'),
    constraint calendar_address_token_hash_is_a_sha256 check (token_hash ~ '^[0-9a-f]{64}$')
);

comment on table calendar_address is
    'The calendar a member carries in his phone (owner, 25.12.2026): one row a member, made when he asks for it. Gone '
        'with the member, and his address then answers as one that never was.';
comment on column calendar_address.contents is
    'What he chose: „mine”, the races he said he is going to, or „whole”, the whole calendar.';
comment on column calendar_address.salt is
    'Thirty two random bytes. With the secret of the server they give the address; alone they give nothing.';
comment on column calendar_address.token_hash is
    'SHA-256 of the secret part of the address, which is how an address that arrives is looked up. The address itself '
        'is kept nowhere.';
comment on column calendar_address.contents_since is
    'When he chose it. A race of the whole calendar deleted before that was never in his phone, so it is not told of.';
comment on column calendar_address.changed_at is
    'When something of his own changed what his calendar holds: what he chose, or a race he said he is going to or is '
        'no longer going to. The later of this and the event''s own is the number of a change.';

create table calendar_cancelled (
    id            bigserial    not null,
    event_id      bigint       not null,
    competitor_id bigint,
    name          text         not null collate sr_latn,
    first_day     date         not null,
    last_day      date         not null,
    cancelled_at  timestamptz  not null,
    constraint calendar_cancelled_pk primary key (id),
    constraint calendar_cancelled_once unique nulls not distinct (competitor_id, event_id),
    constraint calendar_cancelled_days_in_order check (first_day <= last_day)
);

comment on table calendar_cancelled is
    'What a calendar in a phone is told of an event that is not there any more, STATUS:CANCELLED under the UID it '
        'always had (PDL: „ne briše se nemo”). Written before the deletion by triggers, forgotten once nobody can be '
        'shown it.';
comment on column calendar_cancelled.event_id is
    'The key the event had. No foreign key, because the event is gone; a key is never given twice.';
comment on column calendar_cancelled.competitor_id is
    'Whose calendar it was in, or empty for the whole calendar. A member has a row only if he had a calendar and was '
        'going to a race that was deleted. No foreign key, and the head of V134 says why.';
comment on column calendar_cancelled.first_day is
    'The first day his calendar showed: of the races he was going to, or of the event for the whole calendar.';

/* NEVER BACKWARDS AND NEVER THE SAME SECOND TWICE, because the number is counted in seconds: a clock set back, or two
   changes in one second, would leave a phone with two states of one race under one number. */
create function the_calendar_entry_of_an_event_changes() returns trigger
    language plpgsql
as $body$
begin
    new.changed_at := greatest(clock_timestamp(), old.changed_at + interval '1 second');
    return new;
end;
$body$;

create trigger btl_event_calendar_entry_changes
    before update on btl_event
    for each row
    when ((old.name, old.date, old.slug, old.place_id, old.city, old.country_id)
        is distinct from (new.name, new.date, new.slug, new.place_id, new.city, new.country_id))
execute function the_calendar_entry_of_an_event_changes();

/* ONCE A STATEMENT AND NOT ONCE A RACE: moving an event moves every race of it in one statement, and that is one
   change. A race deleted with its event finds no event to write on, and that is as it should be. */
create function the_calendar_entry_changes_with_a_race() returns trigger
    language plpgsql
as $body$
declare
    events bigint[];
begin
    if tg_op = 'INSERT' then
        select array_agg(distinct event_id) into events from written;
    elsif tg_op = 'DELETE' then
        select array_agg(distinct event_id) into events from erased;
    else
        select array_agg(distinct w.event_id) into events
          from written w
          join erased e on e.id = w.id
         where (e.name, e.date, e.kind, e.limit_seconds, e.distance_km, e.ascent_m)
            is distinct from (w.name, w.date, w.kind, w.limit_seconds, w.distance_km, w.ascent_m);
    end if;

    update btl_event
       set changed_at = greatest(clock_timestamp(), changed_at + interval '1 second')
     where id = any(events);

    return null;
end;
$body$;

create trigger race_added_changes_the_calendar_entry
    after insert on race
    referencing new table as written
    for each statement
execute function the_calendar_entry_changes_with_a_race();

create trigger race_changed_changes_the_calendar_entry
    after update on race
    referencing old table as erased new table as written
    for each statement
execute function the_calendar_entry_changes_with_a_race();

create trigger race_deleted_changes_the_calendar_entry
    after delete on race
    referencing old table as erased
    for each statement
execute function the_calendar_entry_changes_with_a_race();

/* THE EVENT GOES: one row for the whole calendar, and one for every member with a calendar who was going to a race of
   it, under the days HIS calendar showed. Before the delete, while the races and the announcements still stand. */
create function an_event_deleted_is_told_to_the_calendars() returns trigger
    language plpgsql
as $body$
begin
    insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)
    select old.id, null, old.name, old.date,
           greatest(old.date, (select max(r.date) from race r where r.event_id = old.id)),
           greatest(clock_timestamp(), old.changed_at + interval '1 second');

    insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)
    select old.id, his.competitor_id, old.name, min(r.date), max(r.date),
           greatest(clock_timestamp(), old.changed_at + interval '1 second', his.changed_at + interval '1 second')
      from calendar_address his
      join attending a on a.competitor_id = his.competitor_id
      join race r on r.id = a.race_id
     where r.event_id = old.id
     group by his.competitor_id
        on conflict on constraint calendar_cancelled_once do update
       set name = excluded.name, first_day = excluded.first_day, last_day = excluded.last_day,
           cancelled_at = excluded.cancelled_at;

    return old;
end;
$body$;

create trigger btl_event_deleted_is_told_to_the_calendars
    before delete on btl_event
    for each row
execute function an_event_deleted_is_told_to_the_calendars();

/* ONLY A RACE GOES AND THE EVENT STAYS: whoever was going to that race and to no other of the event has nothing of it
   left, so he is told; whoever is going to another one keeps the event in his calendar with one race less. A race that
   goes WITH its event finds the event gone already, and the function above has told everybody. */
create function a_race_deleted_is_told_to_the_calendars() returns trigger
    language plpgsql
as $body$
begin
    insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)
    select e.id, his.competitor_id, e.name, old.date, old.date,
           greatest(clock_timestamp(), e.changed_at + interval '1 second', his.changed_at + interval '1 second')
      from calendar_address his
      join attending a on a.competitor_id = his.competitor_id
      join btl_event e on e.id = old.event_id
     where a.race_id = old.id
       and not exists (select 1
                         from attending other
                         join race r on r.id = other.race_id
                        where r.event_id = old.event_id
                          and r.id <> old.id
                          and other.competitor_id = his.competitor_id)
        on conflict on constraint calendar_cancelled_once do update
       set name = excluded.name, first_day = excluded.first_day, last_day = excluded.last_day,
           cancelled_at = excluded.cancelled_at;

    return old;
end;
$body$;

create trigger race_deleted_is_told_to_the_calendars
    before delete on race
    for each row
execute function a_race_deleted_is_told_to_the_calendars();

/* HIS CALENDAR GOES, WHICH IT DOES ONLY WITH HIM: what it was told goes with it. */
create function a_calendar_gone_takes_what_it_was_told() returns trigger
    language plpgsql
as $body$
begin
    delete from calendar_cancelled where competitor_id = old.competitor_id;
    return null;
end;
$body$;

create trigger calendar_address_gone_takes_what_it_was_told
    after delete on calendar_address
    for each row
execute function a_calendar_gone_takes_what_it_was_told();
