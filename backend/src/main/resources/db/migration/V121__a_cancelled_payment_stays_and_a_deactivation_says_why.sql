/* A CANCELLED PAYMENT STAYS, MARKED, AND A DEACTIVATION SAYS WHY.
 *
 * The owner, 19.12.2026 (PDL, the section „Ekran „Takmičari” u administraciji”), each chosen between
 * the outcomes put to him and with the recommendation:
 *
 *   „Storno ne briše uplatu: zapis ostaje sa iznosom, označen kao storniran, uz razlog, ko i kad, i cela
 *   istorija se vidi u „Sve sezone”. Traži migraciju.” It overturns, for the cancellation, the decision
 *   of 18.10.2026 („zapis o uplati se BRIŠE”) that V64 carried out.
 *
 *   „Deaktiviranje članstva ima četiri razloga: Stornirana uplata i Greška u evidenciji poništavaju
 *   uplatu (zapis ostaje, označen); Odustajanje: članstvo prestaje, uplata ostaje zabeležena, bez
 *   povraćaja; Drugi razlog: obavezno obrazloženje. Uz svaki napomena po želji.”
 *
 *   „Ponovno aktiviranje posle odustajanja koristi postojeću uplatu iste sezone kao osnov, bez nove
 *   finansijske transakcije.”
 *
 * The change of basis from a payment to an exemption is NOT touched here: the decision of 18.10.2026 is
 * overturned „za storno” (its crossing out in the PDL says so in those words), so a change still deletes
 * the payment, by `membership_payment_fk`.
 *
 *
 * ---------------------------------------------------------------------------------------------
 * ONE. THE TRAIL SAYS WHY, AND A REACTIVATION IS ONE MORE ACT ON IT
 * ---------------------------------------------------------------------------------------------
 *
 * The four reasons are the four words below, and a cancellation written from this file on carries one.
 * The note is the owner's „napomena po želji”, and it is not optional for „Drugi razlog”, whose
 * explanation is „obavezno”. Only a cancellation carries either: a change of basis and a reactivation
 * have no reason in any decision.
 *
 * WHY THE REASON LIVES ON THE TRAIL AND NOT ON THE PAYMENT. Two of the four reasons leave the payment as
 * it was, so the payment cannot be the home of the reason; the trail is written for every cancellation,
 * whatever it stood on. The payment points at the trail row that cancelled it (part two), so „razlog, ko i
 * kad” of a cancelled payment has ONE home, and it is this table.
 *
 * „Stornirana uplata” names money paid, so a trail row giving it stood on a payment or on a balance, and a
 * season on a balance is left for exactly two reasons: „Član aktiviran iz balansa ima samo dva razloga
 * deaktiviranja, „Stornirana uplata” i „Greška u evidenciji”, i oba vraćaju balans” (owner, 19.12.2026, chosen
 * between the outcomes put to him, with the recommendation). The four rows of production that stood on
 * something before this file carry no reason, and both rules let a row without one through.
 *
 * A REACTIVATION starts from nothing: no season stood before it. So `basis_before` may be empty, and only
 * for a reactivation.
 *
 * THE ROWS THAT ARE ALREADY THERE. On the production database of 19.12.2026, measured read only: eight
 * rows, four of them cancellations, none of them with a reason, because no reason existed. Nobody gave
 * one, and writing one now would be a false record of a decision; so the rule that a cancellation says why
 * is added NOT VALID, which is the true statement that every cancellation from this file on says why and
 * the four before it cannot (the precedent is V35's `membership_free_of_the_fee_says_who`). Every other
 * rule below is WIDER than what stood or speaks only of columns those rows leave empty, and is added
 * valid. `db/ACancellationSaysWhyCarriedOverTest` runs this file over the rows production holds.
 *
 * Written once: the trigger of V63 compares the whole row through `to_jsonb`, so the two new columns are
 * guarded the day they arrive.
 */

alter table membership_change add column reason text;
alter table membership_change add column note text;

alter table membership_change
    add constraint membership_change_reason_known
        check (reason is null or reason in ('paymentReversed', 'recordingError', 'withdrawal', 'other'));

alter table membership_change
    add constraint membership_change_only_a_cancellation_says_why
        check (action = 'cancelled' or (reason is null and note is null));

alter table membership_change
    add constraint membership_change_a_cancellation_says_why
        check (action <> 'cancelled' or reason is not null) not valid;

alter table membership_change
    add constraint membership_change_another_reason_is_explained
        check (reason is distinct from 'other' or note is not null);

alter table membership_change
    add constraint membership_change_note_not_blank
        check (note is null or btrim(note) <> '');

alter table membership_change
    add constraint membership_change_a_reversed_payment_held_money
        check (reason is distinct from 'paymentReversed' or basis_before in ('payment', 'balance'));

alter table membership_change
    add constraint membership_change_a_balance_is_left_two_ways
        check (basis_before is distinct from 'balance' or reason is null
            or reason in ('paymentReversed', 'recordingError'));

alter table membership_change
    drop constraint membership_change_action_known;

alter table membership_change
    add constraint membership_change_action_known
        check (action in ('cancelled', 'basisChanged', 'reactivated'));

alter table membership_change
    alter column basis_before drop not null;

alter table membership_change
    add constraint membership_change_only_a_reactivation_starts_from_nothing
        check ((action = 'reactivated') = (basis_before is null));

comment on column membership_change.reason is
    'Why a season was deactivated (PDL, 19.12.2026): paymentReversed (Stornirana uplata), recordingError '
        '(Greška u evidenciji), withdrawal (Odustajanje) or other (Drugi razlog). Empty for a change of '
        'basis and a reactivation, and for the cancellations written before V121, when no reason existed.';

comment on column membership_change.note is
    'The note of a deactivation, optional except for the reason other, whose explanation it is.';


/* ---------------------------------------------------------------------------------------------
 * TWO. A CANCELLED PAYMENT STAYS, AND NAMES THE ACT THAT CANCELLED IT
 * ---------------------------------------------------------------------------------------------
 *
 * The third state comes back, under the word the portal uses for it now, `cancelled` (V16 called it
 * `reversed` and V64 took it out). A cancelled payment keeps everything it had: the amount, what arrived,
 * who recognised it and when. What it gains is the trail row that cancelled it, which says the reason, who
 * and when, and nothing beside that row says them again.
 *
 * ONE LIVING PAYMENT A SEASON, NOT ONE PAYMENT. „Broj člana ostaje njegov” and it comes back when he pays
 * again (14.09.2026), so a season whose payment was cancelled may be paid for again, and the cancelled row
 * stays beside the new one. `payment_one_a_season` becomes a unique index over the payments that are not
 * cancelled, which still says „Paying twice for one season is not two payments” (V16) of every payment
 * that stands. The reference does the same: it is the season and the number run together (V68), so the
 * new payment of the same season carries the same reference as the one cancelled, and one line of a
 * statement still names one payment that stands.
 *
 * A CANCELLED PAYMENT DOES NOT CHANGE. Like the trail (V63) and the book (V38), compared as the whole row,
 * with the keys the schema may forget allowed to go to null and never to point elsewhere: the member and the
 * reference that carries his number, which V79 empties together when the member is deleted (the money of a
 * deleted member stays without his name), and the account that recognised it.
 *
 * THE ROWS THAT ARE ALREADY THERE. Production of 19.12.2026: thirty payments, every one `recorded`, none
 * with a reference. Every rule here is wider than what stood or speaks of a column those rows leave empty,
 * and the two uniquenesses become narrower only over cancelled rows, of which there are none.
 */

alter table payment add column cancelled_by_change bigint;

alter table payment drop constraint payment_state_known;

alter table payment
    add constraint payment_state_known
        check (state in ('awaited', 'recorded', 'cancelled'));

comment on constraint payment_state_known on payment is
    'Waiting, recognised, or cancelled. A cancelled payment stays with its amount, marked (PDL, 19.12.2026, '
        '„Storno ne briše uplatu”), and names the trail row that says why, who and when. Between V64 and V121 '
        'a cancelled payment was deleted.';

alter table payment
    add constraint payment_cancelled_by_change_fk foreign key (cancelled_by_change)
        references membership_change (id) on delete restrict;

alter table payment
    add constraint payment_a_cancellation_is_named
        check ((state = 'cancelled') = (cancelled_by_change is not null));

/* One act cancels one payment. */
create unique index payment_cancelled_by_change_unique on payment (cancelled_by_change);

alter table payment drop constraint payment_one_a_season;

create unique index payment_one_living_a_season on payment (competitor_id, season)
    where state <> 'cancelled';

alter table payment drop constraint payment_reference_unique;

create unique index payment_living_reference_unique on payment (reference)
    where state <> 'cancelled';

comment on column payment.cancelled_by_change is
    'The trail row (membership_change) that cancelled this payment, which says the reason, who and when; '
        'empty while the payment stands.';

create function a_cancelled_payment_is_kept_as_it_was() returns trigger
    language plpgsql
as $body$
begin
    if old.state <> 'cancelled' then
        return new;
    end if;

    if (to_jsonb(new) - 'competitor_id' - 'reference' - 'recorded_by')
            is distinct from (to_jsonb(old) - 'competitor_id' - 'reference' - 'recorded_by') then
        raise exception using
            errcode = '23514',
            message = tg_name || ': cancelled payment ' || old.id || ' cannot be changed',
            hint = 'PDL, 19.12.2026: a cancelled payment stays as it was, marked.';
    end if;

    if (new.competitor_id is not null and new.competitor_id is distinct from old.competitor_id)
            or (new.reference is not null and new.reference is distinct from old.reference)
            or (new.recorded_by is not null and new.recorded_by is distinct from old.recorded_by) then
        raise exception using
            errcode = '23514',
            message = tg_name || ': cancelled payment ' || old.id || ' cannot be made to name somebody else',
            hint = 'A key on a kept row may be forgotten when its row goes, never re-pointed.';
    end if;

    return new;
end;
$body$;

create trigger payment_cancelled_is_kept_as_it_was
    before update on payment
    for each row
execute function a_cancelled_payment_is_kept_as_it_was();
