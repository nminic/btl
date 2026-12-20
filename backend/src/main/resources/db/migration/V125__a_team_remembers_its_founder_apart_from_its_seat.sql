/*
 * A TEAM REMEMBERS WHO FOUNDED IT, APART FROM WHO SITS IN ITS SEAT.
 *
 * Owner, PDL 20.12.2026, „Druga recenzija administracije R2”: „Organizator tima: ručno izabrani član ima prednost
 * dok je u timu; posle njegovog izlaska vodi osnivač ako je član, pa član sa najdužim stažom. Isti obračun važi u
 * tabeli, prozorima, pravima organizatora i obradi izmena.”
 *
 * Until this file the founder was written nowhere. `team.admin_id` (V11) held the founder at the founding and
 * whoever the administration chose afterwards, in one column, so once a choice was made the founder was gone, and
 * a seat that emptied fell straight through to the member longest in the team. The rule above needs the two apart:
 * the seat says who was CHOSEN, and this column says who FOUNDED it, and the portal reads the chosen one while he
 * stands in the team, then the founder while he does, then the longest (`TeamApi.WHO_ADMINISTERS_IT`).
 *
 * NULLABLE AND `on delete set null`, the seat's own shape (V11, `team_admin_fk`): a founder may have his record
 * deleted like anybody else (PDL P23), and the team does not go with him; it simply stops naming one.
 *
 * WHO FOUNDED THE TEAMS THAT ALREADY STAND, read off the rows themselves (the repository's `CLAUDE.md`, section 11).
 * `FoundingATeam.found` writes the team and then, in the same transaction, the founder's membership, so the first
 * membership row a team ever had (`team_membership.id` is a sequence) is the founder's while it stands; where it no
 * longer does, the seat is what is left of him, since the seat was the founder until somebody changed it.
 * Measured read only on production on 20.12.2026: four teams, every one seated, and for every one the seat and the
 * first membership row name the same member, so both readings give the same founder there.
 */
alter table team add column founder_id bigint;

alter table team add constraint team_founder_fk foreign key (founder_id) references competitor (id) on delete set null;

create index team_founder_idx on team (founder_id);

/*
 * AND WHETHER THE SEAT WAS FILLED BY THE TURN OF A SEASON RATHER THAN BY HAND (owner, PDL 20.12.2026, „Timovi faza 1,
 * PR 938” (b): „Osnivač koji se vrati u tim posle 1. januara NE preuzima vođenje automatski: vodi onaj kome je posao
 * od 1. januara javio da vodi, dok se ručno ne promeni.”). The job of 1 January writes the member it names into the
 * seat, so the seat goes on leading before the founder while he stands, which is the whole of that exception; this
 * column says only that it was the job and not the administration, so the table does not call him chosen by hand.
 * False on every team that stands: the job first runs on 1 January 2028 (`ASeasonBegins`), so no seat was ever
 * filled by it.
 */
alter table team add column admin_named_by_the_turn boolean not null default false;

update team t
   set founder_id = coalesce(
       (select m.competitor_id from team_membership m where m.team_id = t.id order by m.id limit 1),
       t.admin_id);
