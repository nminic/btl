/*
 * SEVEN RIGHTS, ONE FOR EACH SECTION OF THE ADMINISTRATION.
 *
 * Owner, 26.12.2026: „Moderatori treba da imaju pune pristupe gornjim sekcijama, tako da je potrebno
 * da imaju ukupno 7 kolona sa pravima.”
 *
 * Until here the matrix held seven entities and five queues, so a moderator could be trusted to edit a
 * thing without being trusted to approve one. A right opens the whole section now: what is edited in it
 * and what waits in it. The five `queue:` rights go, whoever held one holds the section it is worked in,
 * and the five QUEUES stay as what they are on `verification`: which tab a row waits in.
 *
 *   payments, profiles -> entity:members
 *   results, comments  -> entity:events
 *   teams              -> entity:teams
 */

/* WHOEVER HELD A QUEUE HOLDS ITS SECTION. Two queues of one section are one right, given on the day of
   the earlier of them, and whoever already held the section keeps the row he has. */
insert into account_admin_right (account_id, right_code, granted_at)
select held.account_id, moved.section, min(held.granted_at)
  from account_admin_right held
  join (values ('queue:payments', 'entity:members'),
               ('queue:profiles', 'entity:members'),
               ('queue:results', 'entity:events'),
               ('queue:comments', 'entity:events'),
               ('queue:teams', 'entity:teams')) as moved (was, section)
    on moved.was = held.right_code
 group by held.account_id, moved.section
    on conflict (account_id, right_code) do nothing;

/* AND THE ROW GOES ON NAMING THE RIGHT THAT OPENS IT, waiting or decided: the section of its tab, where
   it used to be the tab's own name. A tab that is none of the five still names a right that does not
   exist, so `verification_queue_fk` goes on refusing it under the name it always had. */
alter table verification drop constraint verification_queue_fk;
alter table verification alter column right_code set expression as (
    case queue
        when 'payments' then 'entity:members'
        when 'profiles' then 'entity:members'
        when 'results' then 'entity:events'
        when 'comments' then 'entity:events'
        when 'teams' then 'entity:teams'
        else 'queue:' || queue
    end);
alter table verification add constraint verification_queue_fk
    foreign key (right_code) references admin_right (code) on delete restrict;

/* THE FIVE RIGHTS GO, in the only order the keys allow: the ticks, then the rights. */
delete from account_admin_right where right_code like 'queue:%';
delete from admin_right where scope = 'queue';

/* And a right over a queue is not a row that can be written any more. */
alter table admin_right drop constraint admin_right_scope_known;
alter table admin_right add constraint admin_right_scope_known check (scope = 'entity');
