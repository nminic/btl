/*
 * An event restored by hand under the key it had can be deleted again.
 *
 * V134 writes what the whole calendar is told of a deleted event without saying what to do where such a row already
 * stands, and the rows of the members beside it do say it. A row stands where the event was deleted once and put back
 * from a copy under the same key, which is how production is mended, so its next deletion failed on
 * `calendar_cancelled_once` until the row was forgotten. The newer deletion takes the place of the older one, as it does
 * for a member. Nothing else of the function changes, and no row is touched.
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
