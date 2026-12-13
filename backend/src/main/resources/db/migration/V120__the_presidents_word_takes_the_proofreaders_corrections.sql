/* THE PRESIDENT'S WORD TAKES THE PROOFREADER'S CORRECTIONS: THREE SENTENCES IN SERBIAN AND THREE IN ENGLISH CHANGE EXACTLY AS THE OWNER
   APPROVED THEM, AND NOTHING ELSE OF THE PAGE MOVES.

   WHOSE DECISION, AND WHERE IT IS WRITTEN. PDL, the entry „„Reč predsednika” dobija ispravke, i na portalu i u FB objavi” (owner,
   13.12.2026, chose between the proofreader's proposals the assistant offered, with the assistant's recommendation; the English
   was approved on the same day). The entry reads, old text then new text, word for word:

     Serbian
       (1) „Rangiranje takmičara zavisi od brzine za koju takmičari pređu deonicu određene dužine i vertikalnih nagiba” becomes
           „Rangiranje zavisi od vremena za koje učesnici pređu deonicu određene dužine i visinske razlike”;
       (2) „o maratonu, krosu, ili bilo kojem” becomes „o maratonu, krosu ili bilo kojem”;
       (3) „ali članstvo zavisi isključivo od toga koliko” becomes „ali članstvo se zasniva isključivo na tome koliko”.
     English
       (1) „Competitors are ranked by the speed at which they cover a stretch of a set length and vertical climb, whether at a
           marathon, a cross-country race, or any other” becomes „Ranking depends on the time participants take to cover a stretch
           of a set length and elevation difference, whether at a marathon, a cross-country race or any other”;
       (2) „but membership depends solely on how ready” becomes „but membership rests solely on how ready”;
       (3) „write to us at, [info@” becomes „write to us at [info@”.

   WHAT THE ENTRY SAYS STAYS AS IT IS, and is not touched here: „piši nam” stays (owner, 13.12.2026: „pišite” would overturn the
   decision of 21.11.2026 that the site does not address the reader as „vi”, and V107 gave the sentence its „piši nam na”); the quotation
   marks of the portal stay "BTL" (PDL P18, 18.10.2026); the half-quotation marks are for the Facebook post only. The proposals the owner
   did not choose („okupljalo i okupljaće” becoming „godinama okuplja”, and the matching of the heading of the card) are not made. The
   president's word carries no „Poslednja izmena” and no „Last amended”, so no day moves in this file.

   HOW. The shape of V118: every edit is asked how many times its old text stands in the text it is aimed at, and anything but exactly
   once is a problem. A section that already carries the new text is a problem too, asked of the section with the old text taken out
   first. The edits are all asked and not stopped at the first problem; if there is any, one error lists every edit and what it found,
   the statement is rolled back with nothing changed, and Flyway refuses to start the backend. A replace() that matched nothing would be
   recorded as a migration that succeeded while the old text went on being published (V57 has the whole argument). THE STATIC PAGES ARE
   NOT EDITED THROUGH ANY SCREEN: the only door to static_page_section is a migration and PageApi only reads (GET /api/pages), so no text
   can have been changed by hand; a database whose text is not the text this was written against stops the migration, it does not skip
   the edit.

   MEASURED BEFORE IT WAS WRITTEN, on 13.12.2026, by reading only: GET /api/pages and GET /api/pages?lang=en on production gave the one
   section of rec-predsednika, and each of the six old texts stands in it EXACTLY ONCE, in its own language, and none of the six new
   texts stands in it. The English text there carries the comma the third edit takes out („write to us at, [info@”, since V95, whose
   edit left the comma that stood after „our official address”). QA answers that route only behind a password this work was not given,
   so QA was not measured; the migration measures every database it runs on by itself, as above, and stops where the text is not this.

   WHAT IT DOES NOT TOUCH: no schema, no constraint, no key, no index, no row added or removed; the body of the one section of the
   president's word, in both languages, and in it only the three phrases of each. Not the heading, not the name and the office under the
   speech, not the link to the rulebook, not the address.

   WHY A NEW FILE AND NOT AN EDIT OF V24, V43, V95 OR V107: ADL A2. They have been applied, their checksums are in flyway_schema_history,
   and MigrationsAreImmutableTest holds Flyway to them. V120 and not another number: main stood at V119 on 13.12.2026.

   WHAT HOLDS THE HOMES OF THIS TEXT TOGETHER. frontend/src/test/mock/pages.json, which PageApiTest compares the Serbian answer of this
   server to, field by field; frontend/src/test/writtenPages.snapshot.json, which writtenVerification.test.ts holds that fixture to in the
   other direction; and TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordTest and its carried-over twin, for every edit. */

do $edit$
declare
    edit         record;
    current_body text;
    seen         integer;
    already      boolean;
    total        integer := 0;
    problems     integer := 0;
    report       text := '';
begin
    for edit in
        select * from (values

            ('PRES-01 ranking', 'rec-predsednika', 1, 'sr',
             $old$Rangiranje takmičara zavisi od brzine za koju takmičari pređu deonicu određene dužine i vertikalnih nagiba$old$,
             $new$Rangiranje zavisi od vremena za koje učesnici pređu deonicu određene dužine i visinske razlike$new$),

            ('PRES-01 ranking', 'rec-predsednika', 1, 'en',
             $old$Competitors are ranked by the speed at which they cover a stretch of a set length and vertical climb, whether at a marathon, a cross-country race, or any other$old$,
             $new$Ranking depends on the time participants take to cover a stretch of a set length and elevation difference, whether at a marathon, a cross-country race or any other$new$),

            ('PRES-02 comma', 'rec-predsednika', 1, 'sr',
             $old$o maratonu, krosu, ili bilo kojem$old$,
             $new$o maratonu, krosu ili bilo kojem$new$),

            ('PRES-03 membership', 'rec-predsednika', 1, 'sr',
             $old$ali članstvo zavisi isključivo od toga koliko$old$,
             $new$ali članstvo se zasniva isključivo na tome koliko$new$),

            ('PRES-03 membership', 'rec-predsednika', 1, 'en',
             $old$but membership depends solely on how ready$old$,
             $new$but membership rests solely on how ready$new$),

            ('PRES-04 address', 'rec-predsednika', 1, 'en',
             $old$write to us at, [info@$old$,
             $new$write to us at [info@$new$)

        ) as edits (label, slug, section_position, in_language, old_text, new_text)
    loop
        total := total + 1;

        if edit.in_language = 'sr' then
            select s.body into current_body
            from static_page_section s
            join static_page p on p.id = s.page_id
            where p.slug = edit.slug and s.position = edit.section_position;
        else
            select t.body into current_body
            from static_page_section_translation t
            join static_page_section s on s.id = t.section_id
            join static_page p on p.id = s.page_id
            where p.slug = edit.slug and s.position = edit.section_position
              and t.language = edit.in_language;
        end if;

        if not found then
            problems := problems + 1;
            report := report || format(E'\n%s @ %s #%s %s: there is no such text',
                edit.label, edit.slug, edit.section_position, edit.in_language);
            continue;
        end if;

        /* How many times the old text stands in the text it is aimed at, counted by what taking it out takes away. */
        seen := (length(current_body) - length(replace(current_body, edit.old_text, '')))
                / length(edit.old_text);

        /* The new text is asked about too, for every edit, and a section that already holds it is a problem. It is asked of
           the section WITHOUT the old text, which is replaced by a character no page contains. */
        already := strpos(replace(current_body, edit.old_text, chr(1)), edit.new_text) > 0;

        report := report || format(E'\n%s @ %s #%s %s: found %s%s',
            edit.label, edit.slug, edit.section_position, edit.in_language,
            case seen when 1 then 'once' else seen::text || ' times' end,
            case when already then ', and its new text is already there' else '' end);

        if seen <> 1 or already then
            problems := problems + 1;
            continue;
        end if;

        if edit.in_language = 'sr' then
            update static_page_section s
            set body = replace(s.body, edit.old_text, edit.new_text)
            from static_page p
            where p.id = s.page_id and p.slug = edit.slug and s.position = edit.section_position;
        else
            update static_page_section_translation t
            set body = replace(t.body, edit.old_text, edit.new_text)
            from static_page_section s, static_page p
            where s.id = t.section_id and p.id = s.page_id
              and p.slug = edit.slug and s.position = edit.section_position
              and t.language = edit.in_language;
        end if;
    end loop;

    if problems > 0 then
        raise exception using
            message = format('the written pages were not edited: %s of %s edits did not find their old text exactly once where it is written',
                problems, total),
            detail = ltrim(report, E'\n'),
            hint = 'The text this migration was written against is not the text this database holds. Nothing was changed. Compare the old text of each edit above that was not found once with the section it names.';
    end if;
end
$edit$;
