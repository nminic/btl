/* A bank statement books nothing by itself, a line that waits may be unbound from the man it was paired with,
 * and the line of an exempt member may go whole onto his balance (owner, 19.12.2026 and 20.12.2026, PDL „Ekran
 * „Takmičari” u administraciji”, phase 3 of the screen).
 *
 *
 * WHY A LINE WAITS IS NO LONGER KEPT
 * ----------------------------------
 * „Uvoz izvoda ne knjiži ništa sam. Sve stavke idu u predlog; pouzdano uparene se potvrđuju jednim klikom
 * („Potvrdi sve pouzdane (N)”).” (owner, 19.12.2026). Until then `waits_because` held why a line had not booked
 * itself, as it stood the moment the statement was taken (V74). No line books itself any more, so every line
 * waits, and whether it is reliable or which check sends it to a person depends on what the man holds TODAY
 * („ako osoba za istu sezonu već ima aktivno članstvo, evidentiranu uplatu ili oslobođenje, nova stavka ide na
 * ručnu proveru”, and „Dve različite stavke izvoda za istog takmičara i istu sezonu idu obe na ručnu proveru”).
 * A reason kept from the day of the taking would be a second home of a fact that moves, so the reason is read
 * whenever the line is shown (`StatementApi`, `WhyALineWaits`) and the column goes, with its two checks.
 * Measured on production on 20.12.2026, before this was written: 8 lines, every one of them with the column empty
 * (5 booked, 3 set aside), so nothing a person ever saw is lost.
 *
 *
 * A LINE UNBOUND FROM A MAN
 * -------------------------
 * The owner, 20.12.2026: „Odvezivanje uplate od prijave: stavka izvoda se vraća u „Ručnu proveru”, uz zapis ko i
 * kad, bez obaveznog razloga.” A line is paired with a man when it waits and names him alone; unbinding is a row
 * here, the line and the man, who and when, and from then on the line does not name him. A table and not a column,
 * because a line that named two men (two namesakes) and was unbound from one names the other, and may be unbound
 * from him too. The account may go and the name stays (V16's reason); a man deleted takes his rows with him, and
 * so does a line.
 *
 *
 * A LINE CREDITED TO THE BALANCE
 * ------------------------------
 * The owner, 20.12.2026: „Uplata od člana koji je za tu sezonu već oslobođen: „Potvrdi” predlaže da ceo iznos uđe
 * u njegov balans kao kredit, a oslobođenje ostaje.”, and of phase 3: „poništavanje takvog kredita je ručna
 * ispravka knjige”. Such a line names no payment; it names the line of his book it became, and that settles it
 * as a payment does. A line is booked, set aside or credited, never two of them. Every line that stands today
 * names no credit, so the two new checks meet only the empty column (`BankStatementCreditedCarriedOverTest`).
 */

alter table bank_statement_line drop constraint bank_statement_line_booked_or_waiting;

alter table bank_statement_line drop constraint bank_statement_line_waits_for_a_known_reason;

alter table bank_statement_line drop column waits_because;

alter table bank_statement_line add column credited_entry_id bigint;

alter table bank_statement_line
    add constraint bank_statement_line_credited_entry_fk foreign key (credited_entry_id) references balance_entry (id);

alter table bank_statement_line
    add constraint bank_statement_line_credited_is_neither_booked_nor_set_aside
        check (credited_entry_id is null or (payment_id is null and set_aside_at is null));

alter table bank_statement_line
    add constraint bank_statement_line_one_line_a_credit unique (credited_entry_id);

comment on column bank_statement_line.credited_entry_id is
    'The line of the book of balance this line became, when the man it paid for was exempt from the fee of the season '
        'and the whole amount went onto his balance (owner, 20.12.2026). Empty for every other line.';

create table bank_statement_line_unbound (
    line_id         bigint      not null,
    competitor_id   bigint      not null,
    unbound_at      timestamptz not null,
    unbound_by      bigint,
    unbound_by_name text        collate sr_latn not null,

    constraint bank_statement_line_unbound_pk primary key (line_id, competitor_id),
    constraint bank_statement_line_unbound_line_fk foreign key (line_id) references bank_statement_line (id)
        on delete cascade,
    constraint bank_statement_line_unbound_competitor_fk foreign key (competitor_id) references competitor (id)
        on delete cascade,
    constraint bank_statement_line_unbound_by_fk foreign key (unbound_by) references account (id)
        on delete set null,
    constraint bank_statement_line_unbound_by_name_not_blank check (btrim(unbound_by_name) <> '')
);

create index bank_statement_line_unbound_competitor_idx on bank_statement_line_unbound (competitor_id);

create index bank_statement_line_unbound_by_idx on bank_statement_line_unbound (unbound_by);

comment on table bank_statement_line_unbound is
    'A line of a bank statement unbound from the man it was paired with, with who and when (owner, 20.12.2026: '
        '„Odvezivanje uplate od prijave: stavka izvoda se vraća u „Ručnu proveru”, uz zapis ko i kad”).';
