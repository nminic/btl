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
 * from him too. The account may go and the name stays (V16's reason). THE MAN MAY GO AND THE ROW STAYS: the row says
 * who unbound a line from him and when, which is a fact about the line and about the person who decided, and it
 * outlives him as the name of the account does, so his key is emptied (`on delete set null`) and the row is no
 * longer keyed by it (a surrogate key, and one row a line and a man while he stands). A line goes and its rows go
 * with it. Review of PR 943, N3 (21.12.2026): until then the row went with the man by `on delete cascade`.
 *
 *
 * A MAN WHO LEAVES WHILE A LINE IS PAIRED WITH HIM
 * ------------------------------------------------
 * The owner, 20.12.2026, phase 3 (a): „Uparena uplata sprečava samo administraciju da obriše prijavu, ne i člana da
 * sam obriše nalog; ako se član obriše, stavka ostaje bez kandidata u „Ručnoj proveri”.” The line is paired with
 * him when it waits and names him alone, which is read off the men that stand, so the moment he goes the line names
 * nobody, and nothing but the line could say that it ever named him: without it the line meets the definition of
 * „Verovatno nije članarina” (phase 3 (e), „ni poziv na broj ni ime uplatioca ne odgovaraju nijednom članu ni
 * prijavi”) and lands in the wrong group (review of PR 943, V1, 21.12.2026). So a row of its own says WHICH LINE
 * was paired with a man who went, and WHEN: the line and the moment, and nothing of him. Written by the one road
 * that deletes a member (`CompetitorWriteApi.takeAway`), over the lines that wait and that were paired with him at
 * that moment.
 *
 * NOT A COLUMN ON THE LINE, AND NO FOREIGN KEY AT ALL. Until review of PR 943, round 3, this was a column on the
 * line, so the deleting wrote the row of the line, and every road that holds a line beside another row (a
 * confirmation, „Odveži stavku”, a booking for a partner through „Ispravi”) made a new cycle of locks with it, three
 * rounds in a row. A key from this table to the line would take a share lock on the row of the line with every
 * insert, the same lock under another name, and a key to the man would go with him; so there is neither, and the
 * deleting only reads lines and inserts here. Lines are never deleted by the portal, so the row has nobody to
 * outlive.
 *
 * NOTHING OF HIM, NEITHER HIS NAME NOR HIS NUMBER: „Kod izričitog brisanja mora se ukloniti i članski broj, i
 * obrisati veza broj naspram osobe” (PDL, P23). The line itself is a money trace the portal keeps anyway, and this
 * row adds only that it was paired with somebody who is gone.
 *
 *
 * A LINE CREDITED TO THE BALANCE
 * ------------------------------
 * The owner, 20.12.2026: „Uplata od člana koji je za tu sezonu već oslobođen: „Potvrdi” predlaže da ceo iznos uđe
 * u njegov balans kao kredit, a oslobođenje ostaje.”, and of phase 3: „poništavanje takvog kredita je ručna
 * ispravka knjige”. Such a line names no payment, and what settles it is when and by whom it was credited, the
 * shape of „Nije članarina”; the man it went to is the line of his book that names this line (V126,
 * `balance_entry.statement_line_id`), and not a key from the line to the book, which would make the two tables
 * point at each other and leave no order to pour them in (`PouringFromQaTest`). A line is booked, set aside or
 * credited, never two of them. Every line that stands today is credited to nobody, so the new checks meet only
 * empty columns.
 */

alter table bank_statement_line drop constraint bank_statement_line_booked_or_waiting;

alter table bank_statement_line drop constraint bank_statement_line_waits_for_a_known_reason;

alter table bank_statement_line drop column waits_because;

alter table bank_statement_line add column credited_at timestamptz;

alter table bank_statement_line add column credited_by bigint;

alter table bank_statement_line add column credited_by_name text collate sr_latn;

alter table bank_statement_line
    add constraint bank_statement_line_credited_by_fk foreign key (credited_by) references account (id)
        on delete set null;

alter table bank_statement_line
    add constraint bank_statement_line_credited_says_who check ((credited_at is null) = (credited_by_name is null));

alter table bank_statement_line
    add constraint bank_statement_line_credited_by_name_not_blank
        check (credited_by_name is null or btrim(credited_by_name) <> '');

alter table bank_statement_line
    add constraint bank_statement_line_credited_is_neither_booked_nor_set_aside
        check (credited_at is null or (payment_id is null and set_aside_at is null));

create index bank_statement_line_credited_by_idx on bank_statement_line (credited_by);

comment on column bank_statement_line.credited_at is
    'When the whole amount of this line went onto the balance of a man exempt from the fee of the season (owner, '
        '20.12.2026); the line of his book that names this line says who and how much. Empty for every other line.';

create table bank_statement_line_unbound (
    id              bigserial,
    line_id         bigint      not null,
    competitor_id   bigint,
    unbound_at      timestamptz not null,
    unbound_by      bigint,
    unbound_by_name text        collate sr_latn not null,

    constraint bank_statement_line_unbound_pk primary key (id),
    constraint bank_statement_line_unbound_one_man_once unique (line_id, competitor_id),
    constraint bank_statement_line_unbound_line_fk foreign key (line_id) references bank_statement_line (id)
        on delete cascade,
    constraint bank_statement_line_unbound_competitor_fk foreign key (competitor_id) references competitor (id)
        on delete set null,
    constraint bank_statement_line_unbound_by_fk foreign key (unbound_by) references account (id)
        on delete set null,
    constraint bank_statement_line_unbound_by_name_not_blank check (btrim(unbound_by_name) <> '')
);

create index bank_statement_line_unbound_competitor_idx on bank_statement_line_unbound (competitor_id);

create index bank_statement_line_unbound_by_idx on bank_statement_line_unbound (unbound_by);

create table bank_statement_line_man_gone (
    id      bigserial,
    line_id bigint      not null,
    gone_at timestamptz not null,

    constraint bank_statement_line_man_gone_pk primary key (id)
);

comment on table bank_statement_line_man_gone is
    'A line of a bank statement that waited paired with a man who was then deleted, and when (owner, 20.12.2026, '
        'phase 3 (a): the line stays without a candidate in „Ručna provera”). No foreign key, so the deleting takes no '
        'lock on the line, and nothing of the man (PDL, P23).';

comment on table bank_statement_line_unbound is
    'A line of a bank statement unbound from the man it was paired with, with who and when (owner, 20.12.2026: '
        '„Odvezivanje uplate od prijave: stavka izvoda se vraća u „Ručnu proveru”, uz zapis ko i kad”). The man''s key '
        'empties when he is deleted and the row stays (review of PR 943, N3).';
