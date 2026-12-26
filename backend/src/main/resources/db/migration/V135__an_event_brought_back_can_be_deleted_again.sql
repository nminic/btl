/*
 * An event restored by hand under the key it had can be deleted again.
 *
 * V134 writes what the whole calendar is told of a deleted event without saying what to do where such a row already
 * stands, and the rows of the members beside it do say it. A row stands where the event was deleted once and put back
 * from a copy under the same key, which is how production is mended, so its next deletion failed on
 * `calendar_cancelled_once` until the row was forgotten. The newer deletion takes the place of the older one, as it does
 * for a member.
 *
 * AND WHAT THE CALENDARS WERE TOLD OF ITS DELETION IS FORGOTTEN THE MOMENT IT IS PUT BACK (review of PR 1025, S1).
 * Kept, the event that stands reached a phone as cancelled, and a row of a member left there could make the deletion of
 * him and of the event wait for each other. A key is never given twice, so an insert finds a row only when it brings an
 * event back.
 *
 * No row that stands is touched: the trigger acts on what is inserted from now on.
 *
 * CHANGED IN PLACE ON 26.12.2026, after it was merged and before any database had run it (production and QA stood at
 * V133, asked that day), which is what ADL A2 allows.
 */

create or replace function an_event_deleted_is_told_to_the_calendars() returns trigger
    language plpgsql
as $body$
begin
    insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)
    select old.id, null, old.name, old.date,
           greatest(old.date, (select max(r.date) from race r where r.event_id = old.id)),
           greatest(clock_timestamp(), old.changed_at + interval '1 second')
        on conflict on constraint calendar_cancelled_once do update
       set name = excluded.name, first_day = excluded.first_day, last_day = excluded.last_day,
           cancelled_at = excluded.cancelled_at;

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

create function an_event_put_back_is_no_longer_told_as_gone() returns trigger
    language plpgsql
as $body$
begin
    delete from calendar_cancelled where event_id = new.id;
    return null;
end;
$body$;

create trigger btl_event_put_back_is_no_longer_told_as_gone
    after insert on btl_event
    for each row
execute function an_event_put_back_is_no_longer_told_as_gone();
