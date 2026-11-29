/*
 * A member says he is going to a RACE, and no longer to an event.
 *
 * Owner, 28.11.2026 (PDL P6, „Najava dolaska ide na nivo TRKE"): „Želim da se takmicari prijavljuju ubuduće na
 * nivou trke, a ne događaja." That overturns the level of 11.08.2026, „to dugme ostaje uključeno na nivou
 * događaja", on which V7 keyed `attending` by the event. The switch and the list stay; they stand beside each race
 * of the event, a member may say he is going to more than one race of one event, and each race is a switch of its
 * own (the owner's choice of the same day, between offered outcomes).
 *
 * WHAT HAPPENS TO THE ANNOUNCEMENTS ALREADY STANDING, as the owner settled them on 28.11.2026 over the twenty rows
 * measured on production that day (PDL, „Izgled i zatečene najave"): the two on events of a single race are carried
 * to that race, and every other one is deleted, and nobody is sent a message about it („Brisati, neka se najave
 * ponovo", „Brisati, najaviću se ponovo"). The rule is written over the shape of the rows and names no key: a row
 * is carried when its event has EXACTLY ONE race and that race is still ahead in the league's own day, and every
 * other row goes. „Still ahead" is the boundary the list has always read (`AttendanceApi.STILL_AHEAD`, a race run
 * today included, PDL 07.11.2026), because PDL deletes the announcements on events already run as well, and a row
 * nobody can ever be shown is a row nobody keeps.
 *
 * WHAT IS NOT KEPT: the event of the row. A race names its event (`race_event_fk`), so the column would be a second
 * home of a fact the race already holds, and the two could disagree.
 *
 * THE RULES AFTER THIS FILE, under the names V7 gave them where the meaning is the same:
 *   attending_race_fk       the row goes with its race, as it went with its event (`on delete cascade`): an
 *                           intention about a race that no longer exists is nothing.
 *   attending_said_once     one row per member and race, so the switch is a state and not a log (V7's reason).
 *   attending_race_id_not_null
 *                           written after the rows that cannot be carried are gone, so it holds over every row
 *                           left standing.
 * `attending_competitor_fk` and `attending_competitor_idx` are untouched.
 */

alter table attending add column race_id bigint;

/* The one race of an event that has exactly one, grouped first: a condition over a subquery that may return two
   rows is not guaranteed to be skipped for the events that have two. */
update attending a
   set race_id = sole.race_id
  from (select r.event_id, min(r.id) as race_id, min(r.date) as date
          from race r
         group by r.event_id
        having count(*) = 1) sole
 where sole.event_id = a.event_id
   and sole.date >= (now() at time zone 'Europe/Belgrade')::date;

delete from attending where race_id is null;

alter table attending drop column event_id;

alter table attending alter column race_id set not null;

alter table attending
    add constraint attending_race_fk foreign key (race_id) references race (id) on delete cascade;

alter table attending
    add constraint attending_said_once unique (race_id, competitor_id);
