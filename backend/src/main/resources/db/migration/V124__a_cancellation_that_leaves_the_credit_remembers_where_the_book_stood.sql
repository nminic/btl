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
 * WHAT IS WRITTEN: the key of the last line of the member's book at the moment of the cancellation, when the
 * cancellation leaves the credit; nothing otherwise, and nothing for a member whose book is empty. The season's
 * lines are read after that key as well as after its last reversal.
 *
 * ONLY A CANCELLATION OF A PAYMENT THAT LEAVES THE CREDIT carries it, and the rule says so in the one direction the
 * schema can see: a cancellation of a payment for „Stornirana uplata” or „Drugi razlog”. Whether „Drugi razlog” undid
 * the payment is the payment's to say (`payment.cancelled_by_change`), so a key on „Drugi razlog” that left the
 * payment standing is not refused here; the route writes none.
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
 * `balance_entry.statement_line_id` names the line; only a surplus carries one
 * (`balance_entry_only_a_surplus_names_a_line`), and no two lines of the book name the same line
 * (`balance_entry_one_surplus_a_line`). A surplus of a payment typed by hand names no line, and the rule does not
 * reach it: that is the boundary of this rule, measured and written down in the report of PR 936. The line is never
 * deleted (no route deletes one), so the foreign key restricts.
 *
 * THE BOOK OF PRODUCTION, 20.12.2026, measured read only: 21 lines (19 rewards, one membership, one reversal), and
 * no surplus; QA likewise (15, 1, 1). The column arrives empty on every one of them.
 * `db/ACancellationRemembersTheBookCarriedOverTest` runs this file over lines of those shapes.
 *
 * CHANGED IN PLACE AFTER THE FILE WAS FIRST PUSHED, ON 20.12.2026, and that is allowed here for one reason: V124 had
 * been applied to no database. Measured read only before the change: `flyway_schema_history` of production stands at
 * 122 and of QA at 123, and neither holds 124 (`ADL` A2 protects an applied migration, whose checksum a database
 * keeps; this one was kept by none).
 */

alter table membership_change
    add column book_reached bigint;

alter table membership_change
    add constraint membership_change_book_reached_by_a_credit_left
        check (book_reached is null
            or (action = 'cancelled' and basis_before = 'payment' and reason in ('paymentReversed', 'other')));

comment on column membership_change.book_reached is
    'The key of the last line of the member''s book of balance when a cancellation of a payment left the surplus it '
        'had credited (owner, 20.12.2026); the season''s lines are read after it. Empty for every other act, and for '
        'a member whose book was empty.';

alter table balance_entry
    add column statement_line_id bigint;

alter table balance_entry
    add constraint balance_entry_statement_line_fk foreign key (statement_line_id) references bank_statement_line (id);

alter table balance_entry
    add constraint balance_entry_only_a_surplus_names_a_line
        check (statement_line_id is null or reason = 'overpayment');

alter table balance_entry
    add constraint balance_entry_one_surplus_a_line unique (statement_line_id);

comment on column balance_entry.statement_line_id is
    'The line of a bank statement a surplus came from (owner, 20.12.2026: „svaki višak u knjizi balansa pamti stavku '
        'izvoda iz koje je nastao”), and no two lines of the book name one; empty for every other line and for a '
        'surplus of a payment typed by hand.';
