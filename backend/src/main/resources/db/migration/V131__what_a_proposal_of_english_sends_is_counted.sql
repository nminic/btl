/* EVERY REQUEST FOR THE ENGLISH OF A SECTION OF A WRITTEN PAGE IS COUNTED: WHO ASKED, WHEN, AND HOW MANY CHARACTERS WENT.

   WHY. The portal has two million free characters of translation a month and the texts of its members are translated out
   of the same ones (PDL P18). A proposal is made whenever somebody with the right over the pages presses for one, and
   until this file nothing remembered that he had, so one section asked for a hundred times took the month from everybody
   (security review of PR 982, 23.12.2026, S3). How much the proposals of the whole portal may take together, 200,000
   characters in thirty days, is the portal's number and stands in PageTranslationAllowance, not here: it is a decision
   that may move, and no row is wrong when it does.

   WHY IN THE DATABASE AND NOT IN MEMORY, where the portal keeps its other counts of attempts: those are over an hour, and
   the price of forgetting them at a deploy is an hour. This one is over thirty days and the portal is deployed daily.

   WHAT IS NOT KEPT: the text, the page and the section. A draft is nobody's to read, and none of it is needed to count.

   THE ACCOUNT MAY GO AND THE CHARACTERS STAY SPENT, so its key empties and the row remains.

   A row is of use for as long as it is counted, and is deleted once it is not.

   Nothing that stands is read or changed. */
create table page_translation_request (
    id         bigserial   not null,
    account_id bigint,
    asked_at   timestamptz not null,
    characters integer     not null,

    constraint page_translation_request_pk primary key (id),
    constraint page_translation_request_account_fk foreign key (account_id) references account (id) on delete set null,
    constraint page_translation_request_sent_something check (characters > 0)
);

create index page_translation_request_account_idx on page_translation_request (account_id);

comment on table page_translation_request is
    'One request for the English of a section of a written page: who asked, when, and how many characters went to the '
        'translator or may have. Counted against what the proposals of the whole portal may take of the free month.';
