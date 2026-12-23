/* THE WRITTEN PAGES GET VERSIONS, AND FROM HERE ON THEIR TEXT BELONGS TO THE PORTAL AND NOT TO THE MIGRATIONS.

   WHOSE DECISION. Owner, 23.12.2026: „Zelim da i staticne strane mogu da se uređuju i online.” Between the outcomes
   offered to him the same day he chose, for the rulebook, the terms of use and the privacy policy too, that he edits
   them himself with a draft and a history: nobody else sees the draft, before publishing the differences from the text
   in force are read, and every published version is kept with its day and can be brought back. That overturns the
   entry of 18.09.2026 („Nijedna pisana strana se ne uređuje u portalu”, ADL) and the part of the entry of 11.09.2026
   that kept the pages the content of the repository.

   ============================================================================================================
   THE RULE FOR EVERY MIGRATION AFTER THIS ONE: NO MIGRATION WRITES, CHANGES OR DELETES THE TEXT OF A PAGE AGAIN.
   ============================================================================================================
   Not in the five old tables (static_page, static_page_section, static_page_include, static_page_translation,
   static_page_section_translation), which nothing reads for its words any more, and not in the five tables below.
   The text that is in force on a database may have been written by the owner after this file ran, so a migration that
   edits it either finds a text it was not written against or overwrites his. A page is changed on the portal, by
   publishing a version. NoLaterMigrationWritesAPageTest runs every migration after this one over a database whose
   tables of the pages refuse every insert, update, delete and truncate, so a later file that writes one fails there,
   whatever way the statement is spelt. The structure (a column, an index) may change like that of any table.

   WHAT THIS FILE DOES TO THE TEXT THAT STANDS. It is carried, character for character and in every language it is
   written in, into Version 1 of its page, FROM THE DATABASE THIS RUNS ON and not from anything written here: QA and
   production may differ from each other and from the migrations, and each keeps its own. The old tables are left as
   they are. They are not read for the words, and the guards over the migrations before this one build their cases in
   them.

   WHAT IS NOT KNOWN IS SAID AS NOT KNOWN. Who published the text that is carried, and since what day it has been in
   force, was never written down. So Version 1 has no name and no day it is in force from; published_at is the moment
   it was carried. Every later version has both.

   WHY THE SHAPE OF V24 AND V37 AND NOT A LANGUAGE COLUMN ON EVERY ROW. The Serbian original binds (PDL P18: „merodavna
   … srpska”), so it stands in the base row, where it cannot be missing, and a translation stands beside it.

   NAMED page_ AND NOT static_page_: the longest name of a constraint would not fit in 63 characters, and a name that
   begins otherwise keeps apart what the migrations wrote and what the portal writes. */

create table page_version (
    id                bigserial   not null,
    page_id           bigint      not null,
    number            integer     not null,
    title             text        not null,
    published_at      timestamptz not null,
    published_by      bigint,
    published_by_name text,
    valid_from        date,
    note              text,
    material          boolean     not null default false,
    withdrawn_at      timestamptz,
    withdrawn_by      bigint,
    withdrawn_by_name text,

    constraint page_version_pk primary key (id),
    constraint page_version_page_fk foreign key (page_id)
        references static_page (id) on delete restrict,

    /* The number of a withdrawn version is not given to another one, so „Version 7” names one text for good. It is also
       what stops two publications that got past each other: the second one finds its number taken. */
    constraint page_version_number_unique unique (page_id, number),

    /* What the draft names its version by, together with whose version it is. */
    constraint page_version_of_its_page_unique unique (id, page_id),

    /* The name is written beside the key because an account can be deleted and the version stays. */
    constraint page_version_published_by_fk foreign key (published_by)
        references account (id) on delete set null,
    constraint page_version_withdrawn_by_fk foreign key (withdrawn_by)
        references account (id) on delete set null,

    constraint page_version_number_positive check (number > 0),
    constraint page_version_title_not_blank check (btrim(title) <> ''),
    constraint page_version_note_shape check (btrim(note) <> '' and char_length(note) <= 300),
    constraint page_version_published_by_name_not_blank check (btrim(published_by_name) <> ''),

    /* Version 1 that this file carries has neither a day nor a name, and no other version is without them. */
    constraint page_version_only_the_carried_one_has_no_day
        check (valid_from is not null or number = 1),
    constraint page_version_says_who_exactly_when_it_says_since_when
        check ((valid_from is null) = (published_by_name is null)),
    constraint page_version_an_account_goes_with_its_name
        check (published_by is null or published_by_name is not null),

    /* „Važi od” is the day of publishing or a later one, never an earlier: a text cannot have bound anybody before it
       could be read. The day is the one in Belgrade, like every day of the league. */
    constraint page_version_never_in_force_before_it_was_published
        check (valid_from >= (published_at at time zone 'Europe/Belgrade')::date),

    /* Only a version that has not come into force yet may be withdrawn. The moment is the one the portal says, so the
       rule holds in the row itself and not only in the code that writes it. */
    constraint page_version_withdrawn_only_before_its_day
        check (withdrawn_at is null or (valid_from is not null
            and (withdrawn_at at time zone 'Europe/Belgrade')::date < valid_from)),
    constraint page_version_withdrawn_after_it_was_published check (withdrawn_at >= published_at),
    constraint page_version_a_withdrawal_says_who
        check ((withdrawn_at is null) = (withdrawn_by_name is null)),
    constraint page_version_only_a_withdrawal_has_a_withdrawer
        check (withdrawn_by is null or withdrawn_at is not null),
    constraint page_version_withdrawn_by_name_not_blank check (btrim(withdrawn_by_name) <> '')
);

create index page_version_published_by_idx on page_version (published_by);
create index page_version_withdrawn_by_idx on page_version (withdrawn_by);

create table page_version_translation (
    id         bigserial not null,
    version_id bigint    not null,
    language   text      not null,
    title      text      not null,

    constraint page_version_translation_pk primary key (id),
    constraint page_version_translation_version_fk foreign key (version_id)
        references page_version (id) on delete restrict,
    constraint page_version_translation_once_per_language unique (version_id, language),
    constraint page_version_translation_not_serbian check (language <> 'sr'),
    constraint page_version_translation_language_shape check (language ~ '^[a-z]{2,3}$'),
    constraint page_version_translation_title_not_blank check (btrim(title) <> '')
);

create table page_version_section (
    id         bigserial not null,
    version_id bigint    not null,
    position   integer   not null,
    key        text      not null,
    heading    text      not null,
    body       text      not null,
    gallery    text,

    constraint page_version_section_pk primary key (id),
    constraint page_version_section_version_fk foreign key (version_id)
        references page_version (id) on delete restrict,
    constraint page_version_section_position_unique unique (version_id, position),

    /* WHICH SECTION THIS IS, through every version of the page. A position says where a section stands and a heading is
       a text that is edited, so neither can say that the section moved, or that it is the one whose words changed. */
    constraint page_version_section_key_unique unique (version_id, key),

    constraint page_version_section_position_positive check (position > 0),
    constraint page_version_section_key_shape check (key ~ '^[a-z0-9-]{1,40}$'),
    constraint page_version_section_heading_not_blank check (btrim(heading) <> ''),
    constraint page_version_section_gallery_known check (gallery in ('ducats', 'prices'))
);

create table page_version_section_translation (
    id               bigserial not null,
    section_id       bigint    not null,
    language         text      not null,
    heading          text      not null,
    body             text      not null,
    origin           text      not null default 'person',
    follows_original boolean   not null default true,

    constraint page_version_section_translation_pk primary key (id),
    constraint page_version_section_translation_section_fk foreign key (section_id)
        references page_version_section (id) on delete restrict,
    constraint page_version_section_translation_once_per_language unique (section_id, language),
    constraint page_version_section_translation_not_serbian check (language <> 'sr'),
    constraint page_version_section_translation_language_shape check (language ~ '^[a-z]{2,3}$'),
    constraint page_version_section_translation_heading_not_blank check (btrim(heading) <> ''),
    constraint page_version_section_translation_body_not_blank check (btrim(body) <> ''),
    constraint page_version_section_translation_origin_known check (origin in ('person', 'machine'))
);

comment on column page_version_section_translation.follows_original is
    'False where the Serbian of this section was changed after its translation and nobody said that the translation '
        'still says the same. What a reader of the other language is told about it is decided by the screen.';

/* ONE DRAFT A PAGE, IN A TABLE OF ITS OWN, so that no question about what is published can ever return it.

   The content is one document and not rows, because a draft is saved whole, is read whole, may be unfinished in any way,
   and is not a record of anything: nothing refers to a piece of it. A field it gains needs no migration.

   `revision` is a number no draft of any page ever had before, taken from its sequence at every save, and not a count
   that begins at one again with the next draft: two devices with the same number in their hands must mean the same
   text, and also after the draft one of them was reading was published and another one begun. */
create table page_draft (
    page_id       bigint      not null,
    revision      bigserial   not null,
    based_on      bigint      not null,
    content       jsonb       not null,
    saved_at      timestamptz not null,
    saved_by      bigint,
    saved_by_name text        not null,

    constraint page_draft_pk primary key (page_id),
    constraint page_draft_page_fk foreign key (page_id)
        references static_page (id) on delete restrict,
    constraint page_draft_based_on_fk foreign key (based_on, page_id)
        references page_version (id, page_id) on delete restrict,
    constraint page_draft_saved_by_fk foreign key (saved_by)
        references account (id) on delete set null,
    constraint page_draft_revision_unique unique (revision),
    constraint page_draft_saved_by_name_not_blank check (btrim(saved_by_name) <> '')
);

create index page_draft_based_on_idx on page_draft (based_on, page_id);
create index page_draft_saved_by_idx on page_draft (saved_by);


/* ---------------------------------------------------------------------------------------------
 * WHAT WAS PUBLISHED IS KEPT AS IT WAS
 * ---------------------------------------------------------------------------------------------
 *
 * Like the book of the balance (V38), the trail of a membership (V63) and a cancelled payment (V121). Two things may
 * happen to a version: a day that has not come is withdrawn, once, and the key of an account that is deleted goes to
 * null. The words of a version are written in the transaction that writes the version and never after it, so a version
 * cannot be given one more section later either. Asked of `xmin`, the transaction that wrote the row, and not of a
 * column, so that the rows poured from one database into another (deploy/pour-from-qa.sh, one transaction) pass.
 *
 * WHAT THIS DOES NOT STOP, written down: `truncate`, which the pour uses on a production nobody has used yet, a person
 * at the console who disables the triggers, and one who deletes the account that published a version and writes words to
 * that version in the same transaction, because the key that goes to null is a new `xmin` too.
 */
create function a_version_of_a_page_is_kept_as_it_was() returns trigger
    language plpgsql
as $body$
declare
    may_change text[] := array['published_by', 'withdrawn_by'];
begin
    if tg_op = 'UPDATE' then
        if old.withdrawn_at is null and new.withdrawn_at is not null then
            may_change := may_change || array['withdrawn_at', 'withdrawn_by_name'];
        elsif new.withdrawn_by is not null and new.withdrawn_by is distinct from old.withdrawn_by then
            may_change := array['published_by'];
        end if;

        if (to_jsonb(new) - may_change) is not distinct from (to_jsonb(old) - may_change)
                and (new.published_by is null or new.published_by is not distinct from old.published_by) then
            return new;
        end if;
    end if;

    raise exception using
        errcode = '23514',
        message = tg_name || ': version ' || old.number || ' of page ' || old.page_id || ' is kept as it was published',
        hint = 'Owner, 23.12.2026: every published version is kept. A page is changed by publishing the next version.';
end;
$body$;

create trigger page_version_is_kept_as_it_was
    before update or delete on page_version
    for each row
execute function a_version_of_a_page_is_kept_as_it_was();

create function the_words_of_a_version_come_with_it() returns trigger
    language plpgsql
as $body$
declare
    of_version bigint;
begin
    if tg_op = 'INSERT' then
        if tg_table_name = 'page_version_section_translation' then
            select s.version_id into of_version from page_version_section s where s.id = new.section_id;
        else
            of_version := new.version_id;
        end if;

        if not exists (select 1 from page_version v
                where v.id = of_version and (v.withdrawn_at is not null or v.xmin <> pg_current_xact_id()::xid)) then
            return new;
        end if;
    end if;

    raise exception using
        errcode = '23514',
        message = tg_name || ': the words of a published version of a page do not change',
        hint = 'Owner, 23.12.2026: every published version is kept. A page is changed by publishing the next version.';
end;
$body$;

create trigger page_version_translation_comes_with_its_version
    before insert or update or delete on page_version_translation
    for each row
execute function the_words_of_a_version_come_with_it();

create trigger page_version_section_comes_with_its_version
    before insert or update or delete on page_version_section
    for each row
execute function the_words_of_a_version_come_with_it();

create trigger page_version_section_translation_comes_with_its_version
    before insert or update or delete on page_version_section_translation
    for each row
execute function the_words_of_a_version_come_with_it();


/* ---------------------------------------------------------------------------------------------
 * THE TEXT THAT STANDS BECOMES VERSION 1
 * ---------------------------------------------------------------------------------------------
 */
insert into page_version (page_id, number, title, published_at)
select p.id, 1, p.title, now()
from static_page p
order by p.id;

insert into page_version_translation (version_id, language, title)
select v.id, t.language, t.title
from static_page_translation t
join page_version v on v.page_id = t.page_id
order by v.id, t.language;

insert into page_version_section (version_id, position, key, heading, body, gallery)
select v.id, s.position, 's' || s.position, s.heading, s.body, s.gallery
from static_page_section s
join page_version v on v.page_id = s.page_id
order by v.id, s.position;

insert into page_version_section_translation (section_id, language, heading, body)
select vs.id, t.language, t.heading, t.body
from static_page_section_translation t
join static_page_section s on s.id = t.section_id
join page_version v on v.page_id = s.page_id
join page_version_section vs on vs.version_id = v.id and vs.position = s.position
order by vs.id, t.language;
