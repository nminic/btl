/* A CANCELLATION THAT LEAVES THE CREDIT REMEMBERS WHERE THE BOOK OF BALANCE STOOD.
 *
 * The owner, 20.12.2026 (PDL, „tri pitanja posle PR-a 936”, chosen with the recommendation): „Granica u tragu
 * storna: zapis storna pamti dokle je knjiga balansa stigla, pa kasniji storno iste sezone (npr. „Greška u
 * evidenciji” nove uplate) ne skida višak koji je raniji storno ostavio.” And the same day: „Storno plaćene
 * članarine stornira samo iznos knjižen kao članarina; višak knjižen u balans ostaje”, for „Stornirana uplata” and
 * for „Drugi razlog” with the payment undone.
 *
 * WHY THE TRAIL HAS TO SAY IT. A season's lines of the book are read after its last reversal
 * (`ReversingAMembership.whatTheSeasonHolds`), because a reversal nets the season to nothing. A cancellation that
 * leaves the credit writes no line when the season took nothing off the balance, so nothing in the book closes that
 * payment's pass: paid again and cancelled for „Greška u evidenciji”, the season would still hold the old surplus and
 * take it back. Measured on PR 936 before this file: a balance of 700 went to nought.
 *
 * ONE THRESHOLD, WRITTEN BY EVERY ACT THAT ENDS A PASS OF A SEASON. The key of the last line of the member's book,
 * taken after the act has written whatever it writes to the book, is written by every act that ends the payment a
 * season stood on: a cancellation that undoes the payment („Stornirana uplata”, „Greška u evidenciji”, „Drugi
 * razlog” undoing it) and the change of a payment into an exemption, whether or not anything came off the balance.
 * Every reading of a season (`ReversingAMembership.whatTheSeasonHolds`: the reversal, the window's amount, the line
 * an error frees) starts after the latest such key, so a pass that ended is never read again. A withdrawal and
 * „Drugi razlog” that leaves the payment write none: the payment stands and a reactivation on it is the same pass.
 * Nothing is written for a member whose book is empty.
 *
 * Why one threshold for all of them and not a key for each case (the fifth round of review of PR 936, 20.12.2026):
 * „Greška u evidenciji” over a credit spent whole writes no reversal, and the change into an exemption over one
 * writes none either, so until then the next „Greška” of the season found the old surplus again and freed its line a
 * second time, or took an old surplus back out of a later, unrelated credit. The rule
 * `membership_change_book_reached_by_a_pass_that_ended` says which acts may carry the key, and the route writes it on
 * every one of them. It follows from the owner's decisions „Granica u tragu storna” (PDL „1a” (a)) and „1g”.
 *
 * NO FOREIGN KEY, on purpose: the key is a mark of how far the book had come, compared with other keys of the same
 * book and never followed, and a line of the book is never deleted (V38, written once).
 *
 * THE ROWS THAT ARE ALREADY THERE, production of 20.12.2026, measured read only: eight rows of the trail, four
 * cancellations and four changes of basis, every one with no reason (written before V121). The column arrives empty
 * on every one of them and the rule holds of an empty column, so nothing standing can refuse it.
 * `db/ACancellationRemembersTheBookCarriedOverTest` runs this file over rows of those shapes.
 *
 * AND A SURPLUS REMEMBERS THE LINE OF A BANK STATEMENT IT CAME FROM, AND ONE LINE GIVES ONE SURPLUS.
 *
 * The owner, 20.12.2026 (PDL, „Jedan bankovni prenos daje najviše jedan višak”): „svaki višak u knjizi balansa pamti
 * stavku izvoda iz koje je nastao, a baza ne dozvoljava drugi višak iz iste stavke, bez obzira na redosled radnji.”
 * Three rounds of review of PR 936 had each found one more order of acts in which the same transfer became a credit
 * twice; the rule is put where no order of acts can go around it.
 *
 * `balance_entry.statement_line_id` names the line. A surplus carries it, and so does the reversal that takes a
 * surplus back for „Greška u evidenciji” (`balance_entry_only_a_surplus_and_its_reversal_name_a_line`). The line is
 * never deleted (no route deletes one), so the foreign key restricts.
 *
 * A SURPLUS TAKEN BACK FOR „GREŠKA U EVIDENCIJI” FREES THE LINE. The owner, 20.12.2026 (PDL „1f” (b)): „Višak koji
 * „Greška u evidenciji” skine oslobađa stavku izvoda: ista stavka sme ponovo da da višak pravom članu; protivstavka
 * pamti stavku, a pravilo u bazi broji samo višak koji nije skinut.” And the next decision the same day (PDL „1g”):
 * „„Greška u evidenciji” uvek oslobađa stavku izvoda, i kad je pogrešni član kredit potrošio ceo ili delimično: pravi
 * član uvek može da dobije članarinu i svoj višak iz te stavke; ono što je pogrešni član potrošio ostaje greška koja
 * se rešava ručno (balans i dalje ne ide u minus).” A credit spent whole leaves nothing to take back, so no reversal is
 * written (V63 refuses a line of nought), and the freeing cannot live on the reversal. It lives on the TRAIL of the
 * cancellation instead: `membership_change.freed_statement_line_id` names the line every „Greška u evidenciji” of a
 * payment frees, whatever came off the balance (`membership_change_only_an_error_frees_a_line`). The reversal still
 * names the line when it takes something back, as „1f” says, but it is the trail that is counted.
 *
 * So the rule is not one surplus a line for good but ONE STANDING SURPLUS A LINE: the surpluses naming a line, less
 * the cancellations that freed it, are never more than one; a line is freed only while a surplus of it stands; and a
 * reversal names a line only while a surplus of it stands. A unique key cannot count that, so it is a trigger
 * (`balance_entry_one_standing_surplus_a_line`), and the trigger first takes the line of the statement `for update`:
 * two bookings of one line for two different members hold two different members' rows, and only the line's own row
 * makes them take turns, so the count is right in every order and at every instant. Its refusal is SQLSTATE 23505,
 * the code of a unique violation, which is what it says. A change of a payment into an exemption takes the surplus
 * back as well, but the owner's sentence names „Greška u evidenciji” and no other act, so that reversal names no line
 * and the line stays spent.
 *
 * THE BOUNDARY, THE OWNER'S OWN WORDS (PDL „1f” (a), 20.12.2026): „Ručna uplata koja je posle stornirana sa viškom,
 * pa ista uplata stigne i kao stavka izvoda, prihvata se kao greška administratora (isti prenos uknjižen dvaput),
 * granica se zapisuje, bez novog koda.” A surplus of a payment typed by hand names no line, so this rule does not
 * reach it, and the same transfer recorded by hand and then confirmed from its line can credit twice. Measured on
 * PR 936: 700 to 2500.
 *
 * THE BOOK OF PRODUCTION, 20.12.2026, measured read only: 21 lines (19 rewards, one membership, one reversal), and
 * no surplus; QA likewise (15, 1, 1). The column arrives empty on every one of them.
 * `db/ACancellationRemembersTheBookCarriedOverTest` runs this file over lines of those shapes.
 *
 * CHANGED IN PLACE AFTER THE FILE WAS FIRST PUSHED, ON 20.12.2026, TWICE, and that is allowed here for one reason:
 * V126 had been applied to no database. Measured read only before each change: `flyway_schema_history` of production
 * stood at 122 and then 123, of QA at 123, and neither held 124 (`ADL` A2 protects an applied migration, whose
 * checksum a database keeps; this one was kept by none).
 *
 * WRITTEN AS V124 AND RENUMBERED 126 on 20.12.2026: main took 124 (the sponsors, PR 937) and PR 938 holds 125.
 */

alter table membership_change
    add column book_reached bigint;

alter table membership_change
    add constraint membership_change_book_reached_by_a_pass_that_ended
        check (book_reached is null
            or (action = 'cancelled' and reason in ('paymentReversed', 'recordingError', 'other'))
            or (action = 'basisChanged' and basis_before = 'payment'));

comment on column membership_change.book_reached is
    'The key of the last line of the member''s book of balance when a cancellation of a payment left the surplus it '
        'had credited (owner, 20.12.2026); the season''s lines are read after it. Empty for every other act, and for '
        'a member whose book was empty.';

alter table balance_entry
    add column statement_line_id bigint;

alter table balance_entry
    add constraint balance_entry_statement_line_fk foreign key (statement_line_id) references bank_statement_line (id);

alter table balance_entry
    add constraint balance_entry_only_a_surplus_and_its_reversal_name_a_line
        check (statement_line_id is null or reason = 'overpayment' or (reason = 'reversal' and amount < 0));

create index balance_entry_statement_line_idx on balance_entry (statement_line_id);

create function a_line_has_one_standing_surplus() returns trigger
    language plpgsql
as $body$
declare
    standing bigint;
begin
    /* THE LINE'S OWN ROW FIRST, so two bookings of one line take turns whoever they are for. */
    perform 1 from bank_statement_line where id = new.statement_line_id for update;

    select (select count(*) from balance_entry
            where statement_line_id = new.statement_line_id and reason = 'overpayment')
        - (select count(*) from membership_change where freed_statement_line_id = new.statement_line_id)
    into standing;

    if new.reason = 'overpayment' and standing <> 0 then
        raise exception using
            errcode = '23505',
            message = 'balance_entry_one_standing_surplus_a_line: line ' || new.statement_line_id
                || ' of a bank statement has a surplus standing already',
            hint = 'Owner, 20.12.2026: „Jedan bankovni prenos daje najviše jedan višak”.';
    end if;

    if new.reason = 'reversal' and standing <> 1 then
        raise exception using
            errcode = '23505',
            message = 'balance_entry_one_standing_surplus_a_line: line ' || new.statement_line_id
                || ' of a bank statement has no surplus standing to take back',
            hint = 'Owner, 20.12.2026, PDL „1f” (b): only a surplus taken back frees its line.';
    end if;

    return new;
end;
$body$;

create trigger balance_entry_one_standing_surplus_a_line
    before insert on balance_entry
    for each row
    when (new.statement_line_id is not null)
execute function a_line_has_one_standing_surplus();

comment on column balance_entry.statement_line_id is
    'The line of a bank statement a surplus came from (owner, 20.12.2026: „svaki višak u knjizi balansa pamti stavku '
        'izvoda iz koje je nastao”), and of the reversal that took it back for „Greška u evidenciji”; one surplus of a '
        'line stands at a time (balance_entry_one_standing_surplus_a_line). Empty for every other line and for a '
        'surplus of a payment typed by hand.';

alter table membership_change
    add column freed_statement_line_id bigint;

/* NO FOREIGN KEY OF ITS OWN, on purpose: the trigger below lets a line be named here only while a surplus naming it
   stands, and that surplus names the line through `balance_entry_statement_line_fk`, so the line exists by then; a
   key of its own could never be the one that refuses, and a rule nothing can break is no rule to keep. */

alter table membership_change
    add constraint membership_change_only_an_error_frees_a_line
        check (freed_statement_line_id is null or (action = 'cancelled' and reason = 'recordingError'));

create index membership_change_freed_line_idx on membership_change (freed_statement_line_id);

create function a_line_is_freed_only_while_its_surplus_stands() returns trigger
    language plpgsql
as $body$
declare
    standing bigint;
begin
    /* THE LINE'S OWN ROW FIRST, the lock the booking of a surplus takes, so the two take turns. */
    perform 1 from bank_statement_line where id = new.freed_statement_line_id for update;

    select (select count(*) from balance_entry
            where statement_line_id = new.freed_statement_line_id and reason = 'overpayment')
        - (select count(*) from membership_change where freed_statement_line_id = new.freed_statement_line_id)
    into standing;

    if standing <> 1 then
        raise exception using
            errcode = '23505',
            message = 'balance_entry_one_standing_surplus_a_line: line ' || new.freed_statement_line_id
                || ' of a bank statement has no surplus standing to free',
            hint = 'Owner, 20.12.2026, PDL „1g”: „Greška u evidenciji” frees the line of the surplus that stands.';
    end if;

    return new;
end;
$body$;

create trigger membership_change_frees_a_line_once
    before insert on membership_change
    for each row
    when (new.freed_statement_line_id is not null)
execute function a_line_is_freed_only_while_its_surplus_stands();

comment on column membership_change.freed_statement_line_id is
    'The line of a bank statement a cancellation for „Greška u evidenciji” freed (owner, 20.12.2026, PDL „1g”): the '
        'surplus it gave stops counting, whatever came off the balance. Empty for every other act.';
