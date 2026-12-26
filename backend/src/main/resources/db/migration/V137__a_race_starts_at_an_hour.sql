/*
 * The hour a race starts at, how long its course stays open, and the hour of a training or a gathering.
 *
 * Owner, 26.12.2026 (PDL, „vreme starta i kraj trke"), chosen among the outcomes offered: the start is written beside
 * every race, a training and a gathering have one, a limit is typed and the end is worked out of it, and both may be
 * left out.
 *
 *   race.start_time       the clock of the place the race is run at. NULL where nobody has written it.
 *   race.cutoff_seconds   how long a runner may stay on a course of a set length. Nought where there is no limit, as
 *                         `limit_seconds` says it. It is NOT `limit_seconds`: that one is what a timed race IS, it is
 *                         scored on and a race is recognised by it, and this one changes neither.
 *   btl_event.start_time  of a training or a gathering, which hold no race to carry it.
 *
 * NO CONSTRAINT TIES ANY OF THE THREE TO A KIND, and that is on purpose: the server before this one knows none of them,
 * and turning a race with a limit into a timed race, or a training into a race, would fail under it after a return to
 * the older version. Who reads them asks the kind first (`WhenARaceRuns`).
 *
 * EVERY ROW THAT STANDS SATISFIES WHAT IS ADDED, because every one of them gets NULL and nought.
 */

alter table race
    add column start_time time,
    add column cutoff_seconds integer not null default 0,
    add constraint race_start_is_a_whole_minute check (start_time = date_trunc('minute', start_time) and start_time < '24:00'),
    add constraint race_cutoff_not_negative check (cutoff_seconds >= 0);

alter table btl_event
    add column start_time time,
    add constraint btl_event_start_is_a_whole_minute check (start_time = date_trunc('minute', start_time) and start_time < '24:00');

comment on column race.start_time is
    'When the race starts, by the clock of the place it is run at. Empty where it has not been written. It decides no '
        'rule about a day: a result may be entered on the day of the race whatever the hour.';
comment on column race.cutoff_seconds is
    'How long the course stays open, in seconds, and nought where there is no limit. Of a race that is not timed: what a '
        'timed race lasts is limit_seconds, and this is not read on one.';
comment on column btl_event.start_time is
    'When a training or a gathering starts, by the clock of its place. Not read on an event that holds races, where every '
        'race has its own.';

/* AN HOUR WRITTEN, MOVED OR TAKEN AWAY IS A CHANGE OF THE ENTRY IN A PHONE, so the number of a change has to grow with it.
   Both of these are V134's with the new columns among those compared. The kind is among those of an event as well,
   because the hour of the event is read by its kind. */
drop trigger btl_event_calendar_entry_changes on btl_event;

create trigger btl_event_calendar_entry_changes
    before update on btl_event
    for each row
    when ((old.name, old.date, old.slug, old.place_id, old.city, old.country_id, old.kind, old.start_time)
        is distinct from (new.name, new.date, new.slug, new.place_id, new.city, new.country_id, new.kind, new.start_time))
execute function the_calendar_entry_of_an_event_changes();

create or replace function the_calendar_entry_changes_with_a_race() returns trigger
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
         where (e.name, e.date, e.kind, e.limit_seconds, e.distance_km, e.ascent_m, e.start_time, e.cutoff_seconds)
            is distinct from
               (w.name, w.date, w.kind, w.limit_seconds, w.distance_km, w.ascent_m, w.start_time, w.cutoff_seconds);
    end if;

    update btl_event
       set changed_at = greatest(clock_timestamp(), changed_at + interval '1 second')
     where id = any(events);

    return null;
end;
$body$;
