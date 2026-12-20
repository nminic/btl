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
