/* EVERY CHANGE OF THE PRICE LIST IS REMEMBERED: WHO, WHEN, AND WHAT THE ROW SAID BEFORE AND AFTER.

   WHOSE DECISION. The owner accepted the plan of the price list on 23.12.2026 with „Prihvatam sve”, and the second
   question of that plan was whether a history of the changes is kept (PDL, „planovi Statične strane i Cenovnik”).

   NOTHING IS WRITTEN HERE ABOUT THE PRICES THAT STAND. When they were last changed and by whom was never kept, so a row
   nobody has changed since this file ran has no history, and the portal says exactly that. No row is invented for it.

   A migration that renames a row (V49, V75 and V92 did) writes nothing here: this is what administrators did. */

create table price_change (
    id              bigserial     not null,

    /* Rows of the list are never added and never deleted (owner, 30.07.2026), and `price_row` is a codebook, so what
       points at it restricts, like `payment_price_row_fk`. */
    price_row_id    bigint        not null,

    /* WHEN, from the portal's own clock and never from a form. */
    changed_at      timestamptz   not null,

    /* WHO, and his name written beside the key because an account can be deleted and the change stays. */
    changed_by      bigint,
    changed_by_name text          collate sr_latn not null,

    /* The whole row on both sides, whatever part of it moved: the reader compares, and nothing has to say which. */
    label_before    text          collate sr_latn not null,
    label_after     text          collate sr_latn not null,
    eur_before      numeric(10,2) not null,
    eur_after       numeric(10,2) not null,
    rsd_before      numeric(10,2),
    rsd_after       numeric(10,2),

    constraint price_change_pk primary key (id),

    constraint price_change_price_row_fk foreign key (price_row_id) references price_row (id) on delete restrict,

    constraint price_change_changed_by_fk foreign key (changed_by) references account (id) on delete set null,

    constraint price_change_changed_by_name_not_blank check (btrim(changed_by_name) <> ''),

    constraint price_change_labels_not_blank check (btrim(label_before) <> '' and btrim(label_after) <> ''),

    /* The fee has no dinar side before a change and none after it; every other row has both. */
    constraint price_change_dinars_on_both_sides_or_on_neither check ((rsd_before is null) = (rsd_after is null)),

    constraint price_change_amounts_not_negative
        check (least(eur_before, eur_after, rsd_before, rsd_after) >= 0),

    /* A save that says what the row already said is not a change. */
    constraint price_change_changes_something
        check ((label_before, eur_before, rsd_before) is distinct from (label_after, eur_after, rsd_after))
);

create index price_change_price_row_idx on price_change (price_row_id);
create index price_change_changed_by_idx on price_change (changed_by);
