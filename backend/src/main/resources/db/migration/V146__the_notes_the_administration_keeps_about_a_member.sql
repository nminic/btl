/*
 * THE NOTES THE ADMINISTRATION KEEPS ABOUT A MEMBER.
 *
 * The owner: „interne beleške o članu vidljive samo administraciji” (P21), and on 27.12.2026 he accepted the draft of the
 * front page of the administration, where the last three stand: a note is changed and deleted, goes with a deleted member,
 * and is read by the administrator alone. No route a member or a moderator reaches reads this table
 * (`TheNotesReachOnlyTheAdministratorTest`).
 *
 * A MEMBER HAS AS MANY AS ARE WRITTEN, so a row has a key of its own.
 *
 * 500 CHARACTERS, the length of the other note the administration writes about a member (`MemberMembershipApi`, the
 * reason of a deactivation).
 *
 * `revision` IS THE GUARD OF TWO WINDOWS OVER ONE NOTE: it goes up by one with every change, and a change or a deletion
 * says which one it was made over.
 *
 * WHO CHANGED IT STANDS BESIDE WHO WROTE IT, because a text one administrator rewrote is not the other's words. Both names
 * stay when the accounts go, as on every trail of the portal (V9, V16, V35, V63, V140).
 *
 * Nothing that stands is read or changed.
 */
create table competitor_note (
    id              bigserial   not null,
    competitor_id   bigint      not null,
    body            text        not null,
    revision        integer     not null default 1,
    written_at      timestamptz not null,
    written_by      bigint,
    written_by_name text        collate sr_latn not null,
    edited_at       timestamptz,
    edited_by       bigint,
    edited_by_name  text        collate sr_latn,

    constraint competitor_note_pk primary key (id),
    constraint competitor_note_competitor_fk foreign key (competitor_id) references competitor (id) on delete cascade,
    constraint competitor_note_written_by_fk foreign key (written_by) references account (id) on delete set null,
    constraint competitor_note_edited_by_fk foreign key (edited_by) references account (id) on delete set null,
    constraint competitor_note_body_shape check (btrim(body) <> '' and char_length(body) <= 500),
    constraint competitor_note_revision_from_one check (revision >= 1),
    constraint competitor_note_written_by_name_not_blank check (btrim(written_by_name) <> ''),
    constraint competitor_note_edited_by_name_not_blank check (btrim(edited_by_name) <> ''),
    /* A day of a change with nobody who made it, a name with no day, and an account with neither, are none of them a change. */
    constraint competitor_note_edited_together check ((edited_at is null) = (edited_by_name is null)
        and (edited_by is null or edited_at is not null))
);

create index competitor_note_competitor_idx on competitor_note (competitor_id);
create index competitor_note_written_by_idx on competitor_note (written_by);
create index competitor_note_edited_by_idx on competitor_note (edited_by);

comment on table competitor_note is 'What the administration wrote about a member for itself. Read by the superadmin alone, never by the member or a moderator.';
