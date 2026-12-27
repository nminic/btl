/* How many letters the portal gave the relay each day, how many the relay refused, and what they were about.
 *
 * The owner, 27.12.2026: "Pocetni panel moze, napravi nacrt i ukljuci brojac mailova", and after the drawing: "Predobro si sve
 * uradio, pokreni izrade i Admin panela i Poseta". The rule is older (ADL, 11.08.2026): "Portal broji poslato po danu i to se
 * vidi u administraciji", because the relay takes 300 a day and refuses the rest.
 *
 * A COUNT AND NOT A LOG: a day, one of three words, and three numbers. No address, no name, no word of a letter, and no key to
 * anybody, so nothing here has to go when a member does. `letter_sent` (V128) is another thing: five letters to one account,
 * read for when the last one went, and it knows nothing of the letters about results and nothing of a refusal.
 *
 *   sent     letters the relay took. That it took one does not say that it arrived.
 *   refused  letters it did not take, and letters that could not be made ready for it.
 *   copies   of those sent, how many carried a blind copy to the league. Counted apart because the panel says how many
 *            LETTERS went and how much of the day's limit is spent, and a copy is one more of the second and none of the first.
 *
 * THE DAY IS THE DAY IN BELGRADE, the one the portal goes by everywhere.
 *
 * THE FIRST DAY IS WRITTEN HERE, with nothing in it, and that is how the panel knows since when it has been counted: a day before
 * it is not a day on which nothing went, it is a day nobody counted. Nothing that stands is read or changed.
 */
create table mail_count (
    day     date    not null,
    kind    text    not null,
    sent    integer not null default 0,
    refused integer not null default 0,
    copies  integer not null default 0,

    constraint mail_count_pk primary key (day, kind),
    constraint mail_count_kind_known check (kind in ('account', 'payment', 'result')),
    constraint mail_count_counts_up check (sent >= 0 and refused >= 0),
    constraint mail_count_copies_of_what_went check (copies between 0 and sent)
);

insert into mail_count (day, kind)
select (now() at time zone 'Europe/Belgrade')::date, kind
from unnest(array['account', 'payment', 'result']) as kinds (kind);

comment on table mail_count is
    'How many letters went, were refused and carried a blind copy, by day in Belgrade and by what they were about (owner, '
        '27.12.2026). A count and not a log: nobody is named here. The earliest day is the day the counting began.';
