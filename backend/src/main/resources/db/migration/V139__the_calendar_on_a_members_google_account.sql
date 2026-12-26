/* THE BTL CALENDAR ON A MEMBER'S OWN GOOGLE ACCOUNT.

   The owner, 26.12.2026: „ALI JA NE ZELIM TRKU PO TRKU, JA ZELIM CEO KALENDAR KAO NOVI LAYER!”, and „Kreni” to: the member
   gives his permission once, the portal makes one calendar on his account, writes the races into it and keeps it. The
   permission is `calendar.app.created` and no other: it reaches the calendar this portal made and nothing else he has.

   THE PERMISSION IS KEPT SEALED (`sealed_grant`: AES-256-GCM under a key that is in the settings of the server and never
   in the database, bound to the number of the member). A copy of this table opens nobody's calendar.

   FOUR TABLES, because they live for four different lengths of time:

     google_calendar_start    ten minutes: he was sent to Google and has not come back. One a member, so a second start
                              takes the place of the first. What Google is given (`state`) and what his browser is given
                              are both kept as hashes, and both have to come back.
     google_calendar          as long as he keeps it.
     google_calendar_entry    what stands in it, so what has not changed is not sent again. An entry whose day has passed
                              stays here as it stays in his calendar.
     google_calendar_leaving  until Google has been told: the calendar is to be deleted from his account and the
                              permission given back. Written by the trigger below, so switching it off and deleting the
                              member are one road; and a permission another one takes the place of is a third, because
                              the calendar it was given for may be on another account. It names no member by a key,
                              because he may be gone; his number is kept because the permission is sealed to it.

   `held_by` and `held_until` are the hold of the one run that is writing this calendar now. Two runs at once would make
   two calendars on his account, and the table is what both of them ask.

   Nothing that stands is read or changed. */
create table google_calendar_start (
    competitor_id  bigint      not null,
    state_sha256   text        not null,
    browser_sha256 text        not null,
    contents       text        not null,
    language       text        not null,
    expires_at     timestamptz not null,

    constraint google_calendar_start_pk primary key (competitor_id),
    constraint google_calendar_start_competitor_fk foreign key (competitor_id) references competitor (id)
        on delete cascade,
    constraint google_calendar_start_state_unique unique (state_sha256),
    constraint google_calendar_start_state_is_a_sha256 check (state_sha256 ~ '^[0-9a-f]{64}$'),
    constraint google_calendar_start_browser_is_a_sha256 check (browser_sha256 ~ '^[0-9a-f]{64}$'),
    constraint google_calendar_start_contents_known check (contents in ('all', 'mine')),
    constraint google_calendar_start_language_known check (language in ('sr', 'en'))
);

create table google_calendar (
    competitor_id   bigint      not null,
    contents        text        not null,
    state           text        not null default 'connecting',
    sealed_grant    text        not null,
    calendar_id     text,
    last_written_at timestamptz,
    checked_at      timestamptz,
    failures        integer     not null default 0,
    retry_at        timestamptz,
    held_by         uuid,
    held_until      timestamptz,

    constraint google_calendar_pk primary key (competitor_id),
    constraint google_calendar_competitor_fk foreign key (competitor_id) references competitor (id) on delete cascade,
    constraint google_calendar_contents_known check (contents in ('all', 'mine')),
    constraint google_calendar_state_known check (state in ('connecting', 'on', 'broken')),
    constraint google_calendar_grant_is_sealed check (sealed_grant ~ '^v1\.[A-Za-z0-9_-]+$'),
    constraint google_calendar_on_stands_somewhere check (state <> 'on' or calendar_id is not null),
    constraint google_calendar_failures_counted check (failures >= 0),
    constraint google_calendar_held_until_a_moment check ((held_by is null) = (held_until is null))
);

create table google_calendar_entry (
    competitor_id bigint not null,
    google_id     text   not null,
    day           date   not null,
    sent_sha256   text   not null,

    constraint google_calendar_entry_pk primary key (competitor_id, google_id),
    constraint google_calendar_entry_calendar_fk foreign key (competitor_id) references google_calendar (competitor_id)
        on delete cascade,
    /* What Google takes as the name of an entry: the digits and a to v, and no other letter. Google's own limit is 1024,
       and 255 is the longest a pattern of PostgreSQL counts to; the names this portal gives are far below both. */
    constraint google_calendar_entry_id_shape check (google_id ~ '^[0-9a-v]{5,255}$'),
    constraint google_calendar_entry_sent_is_a_sha256 check (sent_sha256 ~ '^[0-9a-f]{64}$')
);

create table google_calendar_leaving (
    id           bigserial   not null,
    member       bigint      not null,
    sealed_grant text        not null,
    calendar_id  text,
    left_at      timestamptz not null default now(),
    retry_at     timestamptz,

    constraint google_calendar_leaving_pk primary key (id),
    constraint google_calendar_leaving_grant_is_sealed check (sealed_grant ~ '^v1\.[A-Za-z0-9_-]+$')
);

create function google_is_told_a_calendar_is_left() returns trigger
    language plpgsql
as
$$
begin
    /* While a run may be making the calendar (nothing has been seen under this permission yet, and the row is held), Google
       is not told: the permission given back first would leave that calendar on his account for good. */
    insert into google_calendar_leaving (member, sealed_grant, calendar_id, retry_at)
    values (old.competitor_id, old.sealed_grant, old.calendar_id,
            case when old.checked_at is null then old.held_until end);

    return null;
end;
$$;

create trigger google_calendar_is_left
    after delete
    on google_calendar
    for each row
execute function google_is_told_a_calendar_is_left();

create trigger google_calendar_is_permitted_anew
    after update of sealed_grant
    on google_calendar
    for each row
    when (old.sealed_grant <> new.sealed_grant)
execute function google_is_told_a_calendar_is_left();

comment on table google_calendar_start is 'A member sent to Google who has not come back yet. Ten minutes.';
comment on table google_calendar is 'The BTL calendar the portal keeps on a member''s own Google account.';
comment on table google_calendar_entry is 'What stands in that calendar, by the name Google knows it under.';
comment on table google_calendar_leaving is 'A calendar to be deleted from the account of whoever left, and his permission given back.';
