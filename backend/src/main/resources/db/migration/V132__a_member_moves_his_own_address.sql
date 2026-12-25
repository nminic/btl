/* A MEMBER MOVES HIS OWN ADDRESS OF ELECTRONIC MAIL, AND THE NEW ONE WAITS HERE UNTIL IT IS CONFIRMED.

   The owner, 24.09.2026 (PDL P28b): „adresu elektronske pošte član menja sam, ali mora da potvrdi novu”, because „Pošta
   je ujedno prijava na portal, pa izmena bez potvrde znači preuzimanje naloga.” So the address that is asked for is kept
   beside the account and not in it: the old one signs him in until the link sent to the new one is opened.

   THE ACCOUNT IS THE KEY, so an account has one request or none, and a new one takes the place of the one before it. The
   link of the replaced one then opens nothing, which is said by the shape of the table and by no statement anybody has to
   remember.

   ONE HOUR, the hour the owner chose for a link that sets a password, and for his reason: it is the one that hands over
   an account. An address typed with a mistake belongs to somebody else, and whoever opens the link there receives every
   later link for a new password.

   WHICH SESSION ASKED IS KEPT, as the hash the session itself is kept under: „ostale sesije se odjavljuju” (10.10.2026)
   when the address moves, and the others are all but that one. It is not a key to `account_session`: the session may be
   gone by then, and then there is nothing to spare.

   THE ROW IS DELETED WHEN THE LINK IS SPENT and is not marked as used: it holds an address of a person, and nobody reads
   it afterwards.

   Nothing that stands is read or changed. */
create table email_change_token (
    account_id   bigint      not null,
    new_email    text        not null,
    token_hash   text        not null,
    session_hash text        not null,
    created_at   timestamptz not null default now(),
    expires_at   timestamptz not null default now() + interval '1 hour',

    constraint email_change_token_pk primary key (account_id),
    constraint email_change_token_account_fk foreign key (account_id) references account (id) on delete cascade,
    constraint email_change_token_hash_unique unique (token_hash),
    constraint email_change_token_email_shape check (new_email ~ '^[\x21-\x3f\x41-\x7e]+@[\x21-\x3f\x41-\x7e]+$'),
    constraint email_change_token_hash_shape check (token_hash ~ '^[0-9a-f]{64}$'),
    constraint email_change_token_session_hash_shape check (session_hash ~ '^[0-9a-f]{64}$'),
    constraint email_change_token_ends_after_it_began check (expires_at > created_at)
);

comment on table email_change_token is
    'The address a member asked to move his account to, until he opens the link sent to it. One request per account.';
