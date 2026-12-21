/* Every letter of four kinds is remembered when it went (owner, 21.12.2026, PDL „Ekran „Takmičari” u
 * administraciji”, phase 4 of the screen: the letters and the column Akcije).
 *
 *
 * WHAT IS REMEMBERED
 * ------------------
 * The owner, 21.12.2026, chosen between the outcomes put to him, with my recommendation: „„Poslednje slanje” je
 * svako slanje tog pisma, ko god ga je pokrenuo (registracija, član sam, administracija); traži tabelu zapisa
 * slanja, a slanja pre izmene nemaju zapis.” The four letters the column Akcije sends are the link to confirm an
 * address, the invitation of a member the administration entered, the link to set a new password, and the reminder
 * of an unpaid fee („Podsetnik za uplatu šalje administrator klikom, jednom čoveku po klik”, 19.12.2026). A row is
 * one letter that the relay took: which account it went to, which of the four it was, and when.
 *
 * WHY NOT THE ROWS OF THE LINKS: a reminder carries no link at all, a link to confirm (V6) keeps no moment it was
 * written, and a new invitation deletes every earlier link of the account (owner, 25.10.2026), so the links say
 * neither that a letter went nor when. And a link written whose letter the relay refused is no letter that went.
 *
 * WHAT THE ROWS ARE READ FOR: the window before a letter says when that letter last went („Vreme poslednjeg slanja
 * stoji u prozoru pre slanja”, 19.12.2026); the work list takes a reminder out for fourteen days after one went
 * („Posle slanja izlazi iz liste na 14 dana”, 19.12.2026); and a second sending is refused when a newer one went
 * since the window was opened („Server odbija drugo slanje ako je u međuvremenu poslato novije”, 21.12.2026), which
 * the key of the newest row says.
 *
 * A FIFTH WORD, AND IT IS NOT A FIFTH LETTER OF THE COLUMN: 'afterTheAddress' is the letter sent the moment an
 * address is confirmed for the first time, when it asks for money. The owner, 21.12.2026: „(i) važi samo za prozor
 * „poslednje slanje”: prvi podsetnik u radnoj listi dolazi 7 dana posle registracije ... a pismo posle potvrde
 * adrese se ne računa za rok radne liste”. So the window of the reminder shows it as the last sending, and the work
 * list does not count it: the two readers read two words. The letter that says the balance covers the fee has no
 * row at all („Pismo „balans pokriva” ... se ne računa kao slanje podsetnika, ni za prozor ni za rok”).
 *
 *
 * NO ROW FOR WHAT WENT BEFORE THIS: „slanja pre izmene nemaju zapis” (21.12.2026), so nothing is read back out of
 * the links that stand, and the table begins empty.
 *
 * THE ACCOUNT GOES AND ITS ROWS GO WITH IT: a row says only that a letter went to that account, which is nothing
 * once the account is gone, and an address or a name is never kept here.
 */
create table letter_sent (
    id         bigserial,
    account_id bigint      not null,
    kind       text        not null,
    sent_at    timestamptz not null,

    constraint letter_sent_pk primary key (id),
    constraint letter_sent_account_fk foreign key (account_id) references account (id) on delete cascade,
    constraint letter_sent_kind_known check (kind in ('confirmation', 'invitation', 'newPassword', 'reminder', 'afterTheAddress'))
);

create index letter_sent_account_idx on letter_sent (account_id, kind, id);

comment on table letter_sent is
    'One letter of four kinds that the relay took: the link to confirm an address, the invitation of a member, the '
        'link to set a new password, or the reminder of an unpaid fee (owner, 21.12.2026). Read for when a letter '
        'last went, and nothing before this table was written is in it.';
