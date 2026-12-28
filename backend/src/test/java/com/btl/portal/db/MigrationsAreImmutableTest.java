package com.btl.portal.db;

import org.flywaydb.core.api.MigrationInfo;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A migration that has been merged is never changed again (ADL A2), and this is
 * what says so.
 *
 * <p>Not a style rule. Flyway stores a checksum of every migration it applies and
 * refuses to start against a database where a stored checksum and the file no
 * longer agree:
 *
 * <pre>Validate failed: Migrations have failed validation</pre>
 *
 * <p>Measured on 08.09.2026, both halves. A one character fix in
 * {@code frontend/src/data/countries.json} followed by a re-run of the generator
 * leaves {@code ./mvnw --batch-mode verify} at BUILD SUCCESS, here and on CI,
 * because Testcontainers hands every run an empty database and an empty database
 * has no checksum to disagree with. The same two commits stop the backend from
 * starting on QA, where V2 has been applied since the day it merged. A green
 * build was therefore evidence about nothing, and the repository documented the
 * rewrite as the way to change a codebook.
 *
 * <p>The number pinned below is the one Flyway itself computed, not one this test
 * works out: it is the number that decides whether the server starts. The floor
 * under the list is Flyway's own history table, so a migration added without a
 * line here fails, and a line here for a migration that is gone fails too.
 *
 * <p><b>When this test fails.</b> Almost never for a good reason. A codebook is
 * changed by writing the next migration,
 *
 * <pre>python backend/tools/generate_reference_migrations.py --delta</pre>
 *
 * and the generator refuses to rewrite a migration that {@code main} carries for
 * the same reason this refuses to accept the rewrite. Changing a pinned number
 * below is saying out loud, in a diff somebody reviews, that a database which has
 * already run that file is being asked to run a different one.
 *
 * <p><b>And on 27.09.2026 that last sentence was measured to have one exception,
 * which is written here because leaving it out is what would make it dangerous.</b>
 * V35 merged and then FAILED on QA, on
 * {@code check constraint "membership_free_of_the_fee_says_who" ... is violated by
 * some row}. Every statement in it is transactional DDL, so Flyway rolled the group
 * back and wrote NO history row at all: QA's history topped out at 34, and no
 * database anywhere held V35's checksum. A later migration could not repair it
 * either, because V35 fails before any later one is reached. So V35 was corrected
 * in place and its number below changed, and for that one file the sentence above
 * was FALSE - no database had already run it.
 *
 * <p>That case is now named in ADL A2 itself, addendum of 27.09.2026: "migracija
 * koja je PALA nije primenjena, pa se sme menjati u mestu", which is not a
 * loosening but the case the rule never named - the boundary is merge BECAUSE merge
 * is when QA comes to remember the checksum, and a migration that failed never got
 * that far. The condition is <b>checked</b> against Flyway's own history table - the
 * one {@link DatabaseTest#flywayTable()} names, since it is a setting and this is
 * Java - on every reachable database, and never assumed; and the changed file has to
 * carry a sentence saying why. From the day V35 succeeds on QA it is as immutable as
 * the rest, and a correction is the next migration.
 */
class MigrationsAreImmutableTest extends DatabaseTest {

	/**
	 * One migration as Flyway recorded it.
	 *
	 * @param version  the number in the file name
	 * @param script   the file name
	 * @param checksum what Flyway computed over the file, which is what it compares
	 *                 against on every start
	 */
	record Applied(String version, String script, Integer checksum) {

		@Override
		public String toString() {
			return script + " (" + checksum + ")";
		}
	}

	private static final List<Applied> PINNED = List.of(
			new Applied("1", "V1__conventions_and_extensions.sql", 1828764489),
			new Applied("2", "V2__country.sql", 1858027338),
			new Applied("3", "V3__place.sql", 614394979),
			new Applied("4", "V4__price_list.sql", -1093755363),
			new Applied("5", "V5__role_and_admin_right.sql", -574827303),
			new Applied("6", "V6__account_and_email_verification.sql", 1366519447),
			new Applied("7", "V7__competitor_event_race_result.sql", 1147204228),
			new Applied("8", "V8__registration_document_consent_photo.sql", 2127338092),
			new Applied("9", "V9__verification_queue.sql", -118383452),
			new Applied("10", "V10__result_submission.sql", -1474520025),
			new Applied("11", "V11__team_and_membership.sql", -1487104354),
			new Applied("12", "V12__joining_a_team_and_a_pair.sql", -558654437),
			new Applied("13", "V13__inbox_and_notification_settings.sql", -457962498),
			new Applied("14", "V14__league.sql", 422203957),
			new Applied("15", "V15__ducat_and_award.sql", -861292233),
			new Applied("16", "V16__payment_and_the_member_number.sql", -2078925003),
			new Applied("17", "V17__frozen_season.sql", -1225196709),
			new Applied("18", "V18__authentication.sql", -1849138827),
			new Applied("19", "V19__league_counts_races.sql", 537350301),
			new Applied("20", "V20__league_reads_races.sql", 1786309952),
			new Applied("21", "V21__crop_is_a_circle.sql", 2045503899),
			new Applied("22", "V22__membership_is_a_fact_about_a_season.sql", -1073658510),
			new Applied("23", "V23__the_account_carries_its_name_and_its_member.sql", -789812097),
			new Applied("24", "V24__static_pages.sql", 1064403721),
			new Applied("25", "V25__the_exact_distance_is_kept.sql", 1913240119),
			new Applied("26", "V26__the_policy_names_the_cookie_it_sets.sql", 1404863051),
			new Applied("27", "V27__the_coin_carries_its_own_legend.sql", -1219505638),
			new Applied("28", "V28__holding_an_item_while_it_is_read.sql", -1101042005),
			new Applied("29", "V29__the_event_begins_with_its_first_race.sql", 1719152331),
			new Applied("30", "V30__comments_and_schedule_get_something_to_point_at.sql", 1321307942),
			new Applied("31", "V31__the_schedule_queue_and_its_proposal_are_gone.sql", -35821361),
			new Applied("32", "V32__a_member_writes_his_own_result.sql", 1492171060),
			new Applied("33", "V33__a_deleted_member_takes_his_name_with_him.sql", -1251992971),
			new Applied("34", "V34__the_price_list_row_carries_its_name.sql", 1229579551),
			/* CHANGED IN PLACE on 27.09.2026, from -1373574365, and the paragraph above is why that
			   was allowed for this one file: it had merged but never applied anywhere, because it
			   failed on QA. Nothing else in this list has ever been repinned. */
			new Applied("35", "V35__freeing_a_member_of_the_fee_says_who_and_when.sql", 1372522848),
			new Applied("37", "V37__the_written_page_carries_its_translation.sql", 1461414038),
			/* RENUMBERED 36 -> 38 on 27.09.2026, and the CHECKSUM IS UNCHANGED BY THAT because Flyway
			   computes it over the CONTENT and not the name. Which is why this row still pins both:
			   the number and the script are what a renumbering moves, and renaming the file back
			   without editing this line has to fail here.

			   AND 36 IS A GAP THAT NOTHING FILLS, which is a fact about this list rather than a defect
			   in it. Three branches held a migration at once and the ones that were ready first took
			   37; nothing in this repo asks the numbers to be contiguous - Flyway asks only that what
			   it APPLIES be increasing, and this is a list of pairs rather than a sequence. Measured
			   rather than assumed: it is this very list that would have to say otherwise, and the
			   assertion below is `containsExactlyElementsOf`, which is about ORDER and never about
			   arithmetic between neighbours. */
			new Applied("38", "V38__the_balance_is_a_book.sql", 2032527406),
			new Applied("39", "V39__the_money_arrives_two_ways_and_the_slip_is_ips.sql", -1797253810),
			new Applied("40", "V40__a_price_row_is_free_in_both_currencies_or_in_neither.sql",
					-1581242756),
			/* REPINNED 28.09.2026, from 1973092509: V41 gained a third statement (politika-privatnosti
			   position 5, the "kartično" home the independent review of PR 410 found) and a fourth
			   (the shared sign-off date on positions 7/12/19). V41 had not merged to main at either
			   point - checked with `git ls-tree origin/main` and `git merge-base`, not assumed - so
			   ADL A2's protection for applied migrations does not cover it yet and this is not a
			   rewrite of a migration anyone has run. */
			new Applied("41", "V41__the_card_leaves_the_public_pages.sql", 1470407484),
			new Applied("42", "V42__the_balance_is_one_amount_in_one_currency.sql", -1505949912),
			/* REPINNED 28.09.2026, from 287136958: two comment citations pointed at PDL.md by line
			   number ("PDL.md :3213") instead of by literal text, and a merge that lands after this
			   one is written would move that number silently. Replaced with the decisive phrase
			   itself, quoted, which is what PDL.md :3213 said when read for this fix and cannot go
			   stale the same way. V43 had not merged to main at either point - the same condition
			   V41's own repin note above checks rather than assumes - so this is not a rewrite of a
			   migration anyone has run. */
			new Applied("43", "V43__the_written_pages_speak_english.sql", -1054379915),
			/* REPINNED TWICE on 28.09.2026, same session, both before merge.
			   First, from -605669233 to -1737375022: an independent review of PR 434 found the
			   header asserting a decision PDL.md had already reversed (both "photo" and "bio"
			   left WhatRegistrationAsksFor together on 28.09.2026, not one staying while the
			   other left) plus a mistranslation of the owner's own quote that propped that claim
			   up, and asked for the prose corrected - see the file's own header for what changed.
			   Second, from -1737375022 to 373307075: the owner then settled the still-open
			   question the same review had left alone, PDL.md "Pravni osnov za profilnu sliku je
			   PRISTANAK, ne izvrsenje ugovora" - the "Profilna fotografija" / "Profile picture"
			   row's ground cell moves from "Izvršenje ugovora" / "Performance of contract" to
			   "Vaš pristanak" / "Your consent" on both languages, and three more header passages
			   were corrected to match. V44 had not merged to main at any of these points - checked
			   with `git ls-tree origin/main` and `git merge-base --is-ancestor`, not assumed - so
			   neither repin is a rewrite of a migration anyone has run, the same condition V41's
			   and V43's repin notes above check. */
			new Applied("44", "V44__the_picture_leaves_what_you_enter_at_joining.sql", 373307075),
			/* V46, not V45: V44 is taken on main by the migration above, and V45 by the results
			   queue on branch b177, which renumbered onto it from V44 for the same reason. Checked
			   with `git ls-tree origin/main` and across every ref rather than taking "the first
			   free number", which is what produced the V44 collision in the first place. Pinned
			   LAST, with the file final, because a later commit correcting even one sentence of
			   its header changes the bytes and this number with them - which is exactly what
			   happened twice before this number settled, both times before merge and neither a
			   rewrite of anything anyone has run: first when Article 9 was added to this same
			   migration (owner, 29.09.2026), and then when the owner sent his final wording of
			   Article 56 and the explanatory paragraph I had opened it with came out.

			   [THE SENTENCE ABOUT V45 ABOVE STOPPED BEING TRUE ON 29.09.2026, and it is corrected
			   here rather than deleted because the reasoning it records is still why this file is
			   46.] 45 is now a number nothing uses: the results queue moved off it to 47, because
			   THIS migration reached the QA database first and Flyway does not take a lower
			   version afterwards. What has not changed is that 46 was the right number to take
			   when it was taken, and 46 is applied now, so it is the one number here that may
			   not move. */
			new Applied("46", "V46__the_rulebook_stops_claiming_a_penalty_that_is_gone.sql", 426098328),
			/* PINNED LAST, when the file was final. This migration's header quotes V25 and V32 at
			   length and both quotations were settled before this number was taken: a commit that
			   afterwards corrects one sentence of that prose changes the bytes, and the gate then
			   fails on a checksum that was right when it was written.

			   RENUMBERED TWICE, and the second time is the one that explains why this row sits
			   BELOW 46 in a list that has to stay in version order:

			   44 -> 45, on 29.09.2026, before this migration merged: main took 44 for
			   V44__the_picture_leaves_what_you_enter_at_joining.sql (PR 434) while this branch was
			   in review, and two files at one version is a refusal to start.

			   45 -> 47, on 29.09.2026, AFTER this migration had merged to main. V46 merged after
			   it and reached the QA database BEFORE it, so Flyway - which does not allow an
			   out-of-order arrival by default - refused to start with 46 recorded and 45 only
			   resolved on disk: "Detected resolved migration not applied to database: 45". The
			   backend sat in a restart loop. The condition that makes this legal is not that the
			   file had not merged, because it had; it is that the file was applied NOWHERE. That
			   was measured, not assumed: QA's history runs 43, 44, 46 with no 45, and production
			   has no backend yet. So this is not a rewrite of a migration anyone has run (ADL A2),
			   and a later migration could not have repaired it either - Flyway fails validation
			   before it runs anything, so it never reaches one.

			   Renumbering on its own moves no content, so it would have left this number alone -
			   git reports the rename as 0 changed lines and Flyway checksums what a migration
			   SAYS, not what it is called. What moved it is the paragraph recording all of the
			   above, which this commit wrote into the migration's header: 1500230178 -> the
			   number below, read from the gate afterwards rather than carried over. */
			new Applied("47", "V47__a_moderator_decides_a_result.sql", 1296295678),

			/* V48. The six social notices lose their mail, so the six switches and the table
			   holding them go with it (owner, 29.09.2026: „da funkcionise samo kao poruke u
			   inbox portala").

			   RENUMBERED 47 -> 48 on 29.09.2026, before this migration merged, and the CHECKSUM
			   IS UNCHANGED BY THAT because Flyway computes it over the CONTENT and not the name.
			   It took 47 in the first place by measurement rather than by asking for the first
			   free number: V45 stood on branch b177 and V46 on b178, both open, checked with
			   `git ls-tree` over origin/main and over every ref - which is how two branches
			   collided on one the day before. Then V45 merged AFTER V46 (02:26 against 01:55 on
			   29.09.2026, read off `git log` on main), and the results migration was moved up to
			   47 by branch b182-v45-na-v47; the note on its row says why. This one has to run
			   after it, and 48 is what says so.

			   Not a rewrite of a migration anyone has run (ADL A2: the line is the merge). The
			   commit that added this file is not an ancestor of origin/main - `git merge-base
			   --is-ancestor` exits 1, checked and not assumed - so no database that follows main
			   has recorded it under 47. Renaming the file back without editing this row has to
			   fail here, and so does editing this row without renaming the file.

			   That this entry and V46's arrived as an add/add conflict at the tail of this very
			   list was the `.properties` intersection in another costume, and it was resolved by
			   keeping both in version order rather than by either side winning. The full gate was
			   run again afterwards, because a list that merges cleanly is not a list that is
			   right. */
			new Applied("48", "V48__the_social_notices_go_only_to_the_inbox.sql", -1376320615),

			/* V49. The selling year opens on 15 October and no longer on the first (owner,
			   29.09.2026). Three price rows, their names, and five sentences in three sections of
			   the rulebook and the terms of use, in both languages.

			   Pinned LAST, when the file was final, which is the rule this list teaches: the
			   number is read off the gate after the migration has stopped changing, because a
			   commit that afterwards corrects one sentence in its header moves the bytes and
			   fails here on a checksum that was right when it was written.

			   49 and not 45, which is the free number: V45 does not exist and V46, V47 and V48 do,
			   so a migration numbered into the gap would run BEFORE the three that are already on
			   main - and this one has to run after V34, which wrote the names it rewrites, and
			   after V46, which last rewrote the article it edits. */
			new Applied("49", "V49__the_selling_year_opens_on_the_fifteenth_of_october.sql", 618253647),

			/* V50. The member number sequence is moved above the numbers already written, so the next
			   draw is a number nobody holds (seen on QA on 29.09.2026: one member holding 000001 and a
			   sequence standing at 1 | false). No schema, no row.

			   50 because it is the next free number, and that was MEASURED rather than taken: every
			   local and remote ref, every worktree and the list of open pull requests were searched on
			   01.10.2026 and none held a migration at V50 or above.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file:
			   it was worked out with a copy of Flyway's algorithm (CRC32 over the lines, with line
			   breaks and a BOM left out), which reproduces six numbers pinned above to the digit, and
			   this list is what confirms it on the gate. */
			new Applied("50", "V50__the_member_number_sequence_stands_above_the_numbers_already_written.sql",
					-955843776),

			/* V51. Towns of one country that carried one name are renamed, and each carries the nearest
			   bigger town in brackets (owner, 02.10.2026). Data only: 4094 rows, one UPDATE, the rank, the
			   country and the English name of every one of them untouched. Written by
			   `generate_reference_migrations.py --delta` out of the codebook that
			   btl-produkt/istorijski-podaci/oznaci-istoimena-mesta.py labelled, and it is the first delta
			   the generator has written that a database applies.

			   51 because it is the next free number, and that was MEASURED rather than taken: every local
			   and remote ref, every worktree and the four open pull requests were searched on 02.10.2026
			   and none held a migration at V51 or above, and origin/main stands at V50.

			   Pinned LAST, when the file was final. Regenerating it, which the generator does freely for a
			   migration main does not carry yet, moves this number, and so does a labelling that changes. */
			new Applied("51", "V51__reference_data_update.sql", 503069300),

			/* V52. The key that refuses two towns of one country under one name, deferrable initially
			   immediate like the order key beside it, and it runs after V51 and only then: over V3 alone it
			   would fail on the first pair. No data.

			   52 for the reason 51 is, and because it has to run after the delta that makes it true.

			   Pinned LAST. The number is the one Flyway computes over the file, worked out with a copy of
			   its algorithm (CRC32 over the lines, with line breaks and a BOM left out), which reproduced
			   four numbers pinned above to the digit before it was trusted for these two, and this list is
			   what confirms it on the gate. */
			new Applied("52", "V52__a_town_is_told_apart_from_its_namesakes.sql", -358289886),

			/* V53. One text of one member waits for a moderator at a time: a partial unique index on the
			   queue, under the condition MeWriteApi already asked in Java (PDL, „Nov tekst o sebi se ODBIJA
			   dok prethodni ceka odluku moderatora", 19.09.2026, struck 18.10.2026: the index is now the
			   conflict target of the overwrite, `MeWriteApi.queued`). No data.

			   53 because it is the next free number, and that was MEASURED rather than taken: every local
			   and remote ref was searched on 02.10.2026 after PR 468 merged, origin/main stands at V52, and
			   no branch but this one holds V53 or above.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   worked out with the copy of its algorithm the rows above describe (CRC32 over the lines, line
			   breaks and a BOM left out), which reproduced V9, V50 and V52 to the digit before it was
			   trusted here, and this list is what confirms it on the gate. */
			new Applied("53", "V53__one_text_of_a_member_waits_at_a_time.sql", -191224091),

			/* V54. A photo row that no holder points at is deleted by the database at the end of the
			   transaction that let go of it: four deferred constraint triggers, one on each table that
			   can hold a picture, one function that asks once, and one statement over the rows already
			   there (ADL A68, 03.10.2026). It deletes data on QA, once, which the owner approved.

			   54 because it is the number N1 was given in A68, and it is MEASURED to be free: every
			   local and remote ref and every worktree was searched on 03.10.2026 and only this branch
			   holds V54 or above, and origin/main stands at V53.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   worked out with a copy of its algorithm (CRC32 over the lines, line breaks and a BOM left
			   out), which reproduced V40, V46, V52 and V53 to the digit before it was trusted here, and
			   this list is what confirms it on the gate. */
			new Applied("54", "V54__a_photo_goes_with_its_last_holder.sql", -971747939),

			/* V55. One picture of one member waits for a moderator at a time: a partial unique index on
			   the queue, under the condition MePhotoApi already asks in Java (PDL, „Ponovno slanje
			   pregazi red koji ceka, ne pravi drugi", 27.09.2026), as the floor under the turn that
			   route makes the sends of one member take. No data.

			   55 because it is the next free number, and that was MEASURED rather than taken: every
			   local and remote branch, every one of the 306 worktrees and the three open pull
			   requests were searched on 09.10.2026 and none held a migration at V55 or above, and
			   origin/main stands at V54.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the
			   file, worked out with the copy of its algorithm the rows above describe (CRC32 over the
			   lines, line breaks and a BOM left out), which reproduced V9, V50, V52, V53 and V54 to the
			   digit before it was trusted here, and this list is what confirms it on the gate. */
			new Applied("55", "V55__one_picture_of_a_member_waits_at_a_time.sql", 16641354),

			/* V56. A membership held on a balance carries its trail whole or not at all: one check
			   constraint, scoped to the basis by name, and the three column comments V35 wrote replaced
			   because they spoke of an exemption alone (the owner's decision of 03.10.2026, chosen among
			   the options put to him: PDL P8, the entry „Trag (ko je odobrio i kada) ide uz svaku radnju
			   koja prasta novac"; ADL, the entries of 03.10.2026 and 09.10.2026). No column and no data.

			   56 because it is the number this branch was given on 09.10.2026 (ADL, the entry of that day
			   under the decision of 03.10.2026), and it is MEASURED to be free: all 1378 refs, local and
			   remote, and all 324 worktrees were searched that day and none held a migration at V56 or
			   above, and origin/main stands at V55. It is not V57 because this branch merges before the
			   one that removes competitor.active, and Flyway refuses a lower version after a higher one;
			   that branch takes the next free number when it starts.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   worked out with the copy of its algorithm the rows above describe (CRC32 over the lines,
			   line breaks and a BOM left out), which reproduced V54 and V55 to the digit before it was
			   trusted here, and this list is what confirms it on the gate. */
			new Applied("56", "V56__a_membership_on_a_balance_carries_its_trail_whole_or_not_at_all.sql",
					559365428),

			/* V57. The written pages follow what the owner decided on 10.10.2026: thirty-nine edits of the
			   three legal documents, in Serbian and in English, each of which stops the migration unless its
			   old text stands exactly once where it is written. No schema, no row; the file's own header says
			   whose words each edit carries and what was left out on purpose. The last two edits (the count
			   above the awards list, "Tri pravila" and "Three rules") were added to the file after the pull
			   request was opened, on the owner's answer of the same day. V57 had not merged, so no database
			   had run the file with thirty-seven edits, and the number below is the only one pinned for it.

			   57 because it is the next free number, and that was MEASURED rather than taken: all 1402 refs,
			   local and remote, every worktree and the eight open pull requests were searched on 10.10.2026
			   and none held a migration at V57 or above, and origin/main stands at V56.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   worked out with the copy of its algorithm the rows above describe (CRC32 over the lines, line
			   breaks and a BOM left out), which reproduced V46, V49 and V56 to the digit before it was trusted
			   here, and this list is what confirms it on the gate. */
			new Applied("57", "V57__the_written_pages_follow_the_decisions_of_the_tenth_of_october.sql",
					722394376),

			/* V58. The written pages say that moving to an older age category between two seasons reveals
			   the exact year of birth (item BR): one sentence, the owner's words of 16.10.2026 (PDL, the
			   entry "Reči za BR"), placed directly after the sentence that says the category is always
			   public, in Article 74 of the rulebook and in section 3 of the privacy policy, in Serbian and
			   in English. Four edits, each of which stops the migration unless its anchor stands exactly
			   once where it is written and the sentence is not already there; and four more that move the
			   sign-off of the policy and of the rulebook from 10.10.2026 to 16.10.2026 (PDL, the entry
			   "Datum Poslednja izmena se pomera", owner, 16.10.2026), in both languages, the terms of use
			   keeping theirs. The file was changed for the date after the pull request was opened and before
			   it merged, so no database has run the file with four edits. No schema, no row.

			   58 because it is the next free number, and that was MEASURED rather than taken: every remote
			   ref, every worktree and the open pull requests were searched on 16.10.2026 and none held a
			   migration at V58 or above, and origin/main stands at V57.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file. */
			new Applied("58", "V58__moving_to_an_older_category_between_seasons_reveals_the_year_of_birth.sql",
					951555262),

			/* V59. An account says which language its mail is written in: one column on account,
			   `mail_language`, `sr` by default and NOT NULL, with a check on the two languages the
			   portal writes in (owner, PDL P18, 03.10.2026, and the answers of 10.10.2026 on the
			   language of the mail, JM). Every account standing when it runs is given `sr` by the
			   default, which MailLanguageCarriedOverTest measures over rows written before it.

			   59 because it is the next free number, and that was MEASURED rather than taken: every
			   remote ref, every worktree and the three open pull requests were searched on 17.10.2026
			   and none held a migration at V59 or above, and origin/main stands at V58.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the
			   file, worked out with the copy of its algorithm the rows above describe (CRC32 over the
			   lines, line breaks and a BOM left out), which reproduced V58 to the digit before it was
			   trusted here, and this list is what confirms it on the gate. */
			new Applied("59", "V59__an_account_says_which_language_its_mail_is_written_in.sql",
					-1673487001),

			/* V60. The privacy policy names Zoho as a processor: one row in the table of processors of
			   section 5, directly under the row for Brevo, in Serbian and in English, the owner's words of
			   17.10.2026 (PDL, the entry "Nove reči dopune politike za Zoho (američki region)"), and the
			   policy's sign-off moved from 16.10.2026 to 18.10.2026 (the same entry), in both languages,
			   the rulebook and the terms of use keeping theirs. Four edits, each of which stops the
			   migration unless its old text stands exactly once where it is written and its new text is not
			   already there. No schema, no row.

			   60 because it is the next free number, and that was MEASURED rather than taken: every remote
			   ref, every worktree and the open pull requests were searched on 18.10.2026 and none held a
			   migration at V60 or above, and origin/main stands at V59.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file, read
			   off this very assertion when it ran before the entry existed and then confirmed by it. */
			new Applied("60", "V60__the_privacy_policy_names_zoho_as_a_processor.sql",
					-1729292466),

			/* V61. The written pages use the English quotation mark: the low Serbian opening mark U+201E
			   (and U+201C and U+201D, which no page carries) is replaced by the plain `"` in the body of
			   ten sections, six in Serbian and four in English (owner, PDL P18, the section "Navodnici",
			   18.10.2026). No word, space, line break or date moves; the sign-offs stay as V57, V58 and V60
			   left them. The migration first asks how many marks stand in each text column and stops unless
			   the answer is the ten places it was measured over. No schema.

			   61 because it is the next free number, and that was MEASURED rather than taken: every remote
			   ref, every worktree and the open pull requests were searched on 18.10.2026 and none held a
			   migration at V61 or above, and origin/main stands at V60.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file, read
			   off this very assertion when it ran before the entry existed and then confirmed by it. */
			new Applied("61", "V61__the_written_pages_use_the_english_quotation_mark.sql",
					-1802649289),

			/* V62. The basis of a membership has one home, the row of a season: the per-person column
			   `competitor.membership_basis` (V7) is dropped together with its one rule,
			   `competitor_membership_basis_known`, in the change that moves every reader to
			   `membership` for the season on sale (owner, 18.10.2026, PDL P8, „Osnov clanstva ima
			   jedan dom, zapis po sezoni; stara kolona po coveku se brise"). No row of `membership` is
			   touched, which `TheBasisHasOneHomeTest` measures over the shape a real database holds.

			   62 because it is the next free number, and that was MEASURED rather than taken: every ref
			   this clone knows was searched on 18.10.2026 after a fetch and none held a migration at V62
			   or above, there was no open pull request, and origin/main stands at V61.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("62", "V62__the_basis_of_a_membership_has_one_home.sql", -777830705),

			/* V63. A change on a member's row leaves a trail and the book reverses what a season held
			   (owner, 18.10.2026, PDL P8, „Osnov clanstva ima jedan dom, zapis po sezoni"): the table
			   `membership_change`, written once and without an amount, and the reason `reversal` in the
			   book, with the two rules it joins widened and one sign rule of its own. No line that stood
			   is touched, which `ReversalArrivesOverTheBookAlreadyThereTest` measures.

			   63 because it is the next free number, measured on 18.10.2026 after a fetch: origin/main
			   stands at V62 and the one open pull request (564) carries no migration.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("63",
					"V63__a_change_on_a_members_row_leaves_a_trail_and_the_book_reverses_what_a_season_held.sql",
					635495128),

			/* V64. A cancelled payment leaves no row, so `reversed` is not a state a payment can be in
			   (owner, 18.10.2026, PDL P8, „zapis o uplati se BRIŠE”): `payment_state_known` narrowed to
			   `awaited` and `recorded`, with the sentences of V16, V22 and V42 it overturns named in its
			   header and the current one on the rule itself. No payment that stands is touched, and one
			   reading `reversed` stops it rather than being cleared away, which
			   `TheReversedStateGoesOverThePaymentsAlreadyThereTest` measures.

			   64 because it is the next free number, measured on 18.10.2026 after a fetch: origin/main
			   stands at V63 and the one open pull request (569) carries no migration.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("64", "V64__a_cancelled_payment_leaves_no_row_so_reversed_is_no_state.sql",
					-1467614539),

			/* V65. A member has at most one result on one race (owner, PDL P6, 09.09.2026, „Član ima
			   najviše jedan rezultat na jednoj trci"): one unique key over (competitor_id, race_id), which
			   the approval names in `on conflict`. No row is touched, and QA was measured to hold no pair
			   (18.10.2026); `ResultOnePerRaceCarriedOverTest` runs the file over the rows a real table holds.

			   65 because 64 is taken by pull request 570, measured on 19.10.2026 after a fetch; 570 was
			   merged before this one, so V64 stands before it here too.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("65", "V65__a_member_has_one_result_on_one_race.sql", 847671403),

			/* V66. A run on a race the calendar does not hold names its event, chosen by its key or
			   typed (owner, PDL P9, 19.10.2026: „Prijava pamti događaj koji je član izabrao"): two empty
			   columns and four rules any row with both empty satisfies, so no waiting run is touched;
			   `ResultSubmissionEventCarriedOverTest` runs the file over the shapes the table holds.

			   66 because it is the next free number, measured on 19.10.2026 after a fetch: origin/main
			   stands at V65, and the two open pull requests (575, 576) carry no migration.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("66", "V66__a_described_run_names_its_event.sql", 430932300),

			/* V67. A run on an event the member chose carries no town of its own: the town lives on the
			   event (Q4 of 7a, the coordinator's derivation from ADL A31, 19.10.2026). V10's „a described
			   race names its town" goes, its other half stands as a rule of its own, and a run that
			   carried a chosen event and a town loses the town, which is the one row it changes;
			   `ARunOnAChosenEventCarriedOverTest` runs the file over every shape the table can hold.

			   67 because it is the next free number, measured on 19.10.2026 after a fetch: origin/main
			   stands at V66, and the three open pull requests (578, 579, 580) carry no migration.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("67", "V67__a_run_on_a_chosen_event_has_the_events_town.sql", -1056513802),

			/* V68. A payment's reference is exactly ten digits (owner, PDL P8, 20.10.2026,
			   `YYYYNNNNNN`: the server takes exactly ten, on the route and in the database, and nine or
			   eleven are refused). The rule is added `not valid`, so a reference of the old shape that a
			   database may hold is neither checked nor changed; `PaymentReferenceCarriedOverTest` runs
			   the file over rows of eight, seven and ten digits and over none, and over the new rows the
			   database must refuse.

			   68 because it is the next free number, measured on 20.10.2026 after a fetch: origin/main
			   stands at V67, and the five open pull requests (597, 599, 600, 601, 602) carry no
			   migration.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("68", "V68__a_payment_reference_is_exactly_ten_digits.sql", 601235041),

			/* V69. The two Stari Grads of Croatia carry the town they stand by (owner, PDL, 20.10.2026,
			   „Stari Grad (Omiš)” i „Stari Grad (Gospić)” postaju „Stari Grad (Hvar)” i „Stari Grad
			   (Pag)”, ručno, po presedanu Kočevja; PENDING 28046). An UPDATE of one column over a VALUES
			   list keyed by the GeoNames mark and guarded by the old name, so no row that points at a town
			   moves and no constraint is added; `StariGradIsRenamedCarriedOverTest` runs the file over a
			   member and an event in each town, and `SameNamedTownsAreToldApartTest` pins both names by
			   mark. The source file `frontend/src/test/mock/places.json` carries the same two names.

			   69 because it is the next free number, measured on 21.10.2026 after a fetch: origin/main
			   stands at V68.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file,
			   read off this very assertion when it ran before the entry existed. */
			new Applied("69", "V69__the_two_stari_grads_carry_the_town_they_stand_by.sql", -1305469360),

			/* V70. The row of the privacy policy that names Cloudflare also names the storage of the encrypted
			   backups of the database and photos, in Serbian and in English (the words the owner approved on
			   20.10.2026, PDL, the entry "Red o Cloudflare-u u politici privatnosti postaje"), and the policy's
			   sign-off moves from 18.10.2026 to 22.10.2026 in both languages by the entry of 16.10.2026 (the
			   documents whose text changes), the rulebook and the terms of use keeping theirs. Four edits, each of
			   which stops the migration unless its old text stands exactly once where it is written and its new
			   text is not already there. No schema, no row.

			   70 because it is the next free number, and that was MEASURED rather than taken: every remote ref,
			   every worktree and the open pull requests were searched on 21.10.2026 and none held a migration at
			   V70 or above, and origin/main stands at V69.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file, read off
			   this very assertion when it ran before the entry existed and then confirmed by it. */
			new Applied("70", "V70__the_cloudflare_row_names_the_backups_of_the_database_and_photos.sql",
					-1597104966),

			/* V71. The three legal pages say each thing in one place, in Serbian and in English (the owner approved
			   the proposal on 22.10.2026, PDL, the entry "Uprošćavanje pravnih tekstova (22.10.2026)"): the rulebook
			   loses ten articles into the ones that already said the same and is renumbered from 78 to 68, the terms
			   of use lose their section on awards and the four after it move up, the privacy policy names the session
			   cookie, and all three are signed off on 22.10.2026. Every edit stops the migration unless its old text
			   stands exactly once and its new text is not already there; the section of the terms is removed only if
			   it is word for word the one this file was written for. No schema.

			   71 because it is the next free number, MEASURED on 22.10.2026: no remote ref, no worktree and no open
			   pull request held a migration at V71 or above, and origin/main stands at V70.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file, read off
			   this very assertion when it ran before the entry existed. */
			new Applied("71", "V71__the_legal_pages_say_each_thing_in_one_place.sql", -1120675458),

			/* V72. An unconfirmed registration lasts seven days (owner, 23.10.2026, PDL „Poruka posle potvrde
			   adrese i rok nedovršene registracije"): the confirmation link's default moves from twenty four hours
			   to seven days; every account standing unconfirmed when it runs is kept seven days from that
			   moment in a column of its own (derived 24.10.2026, PDL IZVEDENO); and an account says when it
			   was written, from which an unconfirmed registration goes fourteen days later at the latest
			   (owner, 24.10.2026, PDL „Rok nepotvrđene prijave").

			   72 because it is the next free number, MEASURED on 24.10.2026: no remote branch, no worktree and
			   no open pull request held a migration at V72 or above, and origin/main stands at V71.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("72", "V72__an_unconfirmed_registration_lasts_seven_days.sql", -317542150),

			/* V73. The privacy policy says the date of birth is not shown to others, in Serbian and in English
			   (the owner, 24.10.2026, PDL, the entry "Politika privatnosti, odeljak 3": add the word "drugima"):
			   the word "drugima" in the sentence of section 3 about the date of birth, in the cell about the document
			   and in the item of the list of what is never shown that names the document and the father, because a member sees his own date on
			   his own card. Eight edits, each stopping the migration unless its old text stands exactly once and its
			   new text is not already there. Two of them move the sign-off of the policy, and only the policy, to 24.10.2026. No schema.

			   73 and not 72, MEASURED on 24.10.2026: the pull request that carries V72 (an unconfirmed registration
			   lasts seven days) is merged before this one, and no other remote ref held a migration at V73. V72
			   therefore stands just above, and the two entries are neighbours that do not touch.

			   Pinned LAST, when the file was final. The number is the one Flyway computes over the file, read off
			   this very assertion when it ran before the entry existed. */
			new Applied("73", "V73__the_privacy_policy_says_the_date_of_birth_is_not_shown_to_others.sql",
					-936128839),

			/* V74. A bank statement is remembered and its file is not (owner, 24.10.2026, PDL „Učitavanje
			   izvoda iz banke na ekranu Uplate": „Server pamti broj izvoda i stavke (da se isti izvod ne
			   knjiži dvaput), a sam PDF ne čuva.").

			   74 and not 73, MEASURED on 25.10.2026: V73 (pull request 644) was merged on 25.10.2026 and stands just
			   above; no remote branch holds V74, measured again that day when main was merged into this branch.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("74", "V74__a_bank_statement_is_remembered_and_its_file_is_not.sql", -1979659123),

			/* V75. The selling year opens on 11 November (owner, 27.10.2026, PDL „Novi godišnji ciklus od 11.
			   novembra"): the days, the names and the ranking of the four periods of the price list and nothing
			   else - no amount, no column, no constraint.

			   75 and not 76: V76 stands just above and is the page text of the same decision. Both are numbered
			   after V74, which main held on 27.10.2026 (a3a556a1); no remote branch held V75 or V76 then.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("75", "V75__the_selling_year_opens_on_the_eleventh_of_november.sql", 356515742),

			/* V76. The rulebook says the cycle opens on 11 November (owner, 27.10.2026, PDL „Reči Pravilnika za novi
			   ciklus"): twelve edits of the rulebook in both languages (Articles 10, 11 and 49 and the sign-off, which
			   moves to 27.10.2026), each stopping the migration unless its old text stands exactly once.

			   Pinned LAST, when the file was final, off this very assertion. If the owner changes a word of it
			   before it merges, the file is changed in place and this number is read again; after the merge it is
			   immutable like the others. */
			new Applied("76", "V76__the_rulebook_says_the_cycle_opens_on_the_eleventh_of_november.sql", 3181062),

			/* V77. The three legal pages drop their explanations and the familiar phrases, no longer offer the
			   exemption from the fee, and name the one exception to "no refund" (owner, 29.10.2026, PDL „Urednička
			   revizija Pravilnika, Uslova i Politike privatnosti (29.10.2026)"): sixty-one edits of the rulebook,
			   the terms and the policy in both languages, each stopping the migration unless its old text stands
			   exactly once, and the sign-off of all three moving to 29.10.2026.

			   77 and no other: main stood at V76 on 29.10.2026 (eaeccf46) and no remote branch held V77.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("77", "V77__the_legal_pages_drop_explanations_and_the_fee_exemption.sql", 351982592),

			/* V78. The rulebook says in one sentence who keeps the ducats and the policy no longer mentions a map of
			   countries visited (owner, 29.10.2026, PDL „Urednička revizija Pravilnika, Uslova i Politike privatnosti
			   (29.10.2026)", the item „Preostala pitanja posle provere pravnih strana prema kodu"): two edits in both
			   languages, each stopping the migration unless its old text stands exactly once. The sign-off stays at
			   29.10.2026, where V77 put it.

			   78 and no other: main stood at V77 on 29.10.2026 (03028557) and no branch of the remote held V78.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("78", "V78__the_rulebook_keeps_the_ducats_in_one_sentence_and_the_policy_loses_the_map.sql", -50931346),

			/* V79. A deleted member's payments, memberships, book and trail stay without his name and his
			   number (owner, 29.10.2026, PDL „Brisanje profila više ne sme da briše uplate, članstva ni
			   balans"): four keys set null, the membership's key becomes a surrogate beside the pair, and
			   the triggers that forget a deleted member and his account.

			   79 and not 78: V78 is the branch of PR 657, open while this was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("79", "V79__the_money_of_a_deleted_member_stays_without_his_name.sql", 1899883250),

			/* V80. The rulebook says in the owner's two sentences who pays in which currency (Article 11), and its
			   sign-off moves from 29.10.2026 to 30.10.2026 (owner, 30.10.2026, PDL „Urednička revizija Pravilnika,
			   Uslova i Politike privatnosti (29.10.2026)", the item „Član 11, konačan oblik"): two edits in both
			   languages, each stopping the migration unless its old text stands exactly once.

			   80 and no other: main stood at V79 on 30.10.2026 (b70a4759) and no branch of the remote held V80.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("80", "V80__the_rulebook_says_who_pays_in_which_currency_in_the_owners_words.sql", -535520445),

			/* V81. The category a member wants is kept per member and season (`category_wish`), every
			   member's wish becomes his wish for 2027, and `competitor.first_season_2027` goes (owner,
			   30.10.2026, PDL „Kategorija se čuva po sezoni, strukturno, odmah").

			   81 and no other: main stood at V80 on 30.10.2026 (6ced3b44) and no branch of the remote held V81.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("81", "V81__the_category_a_member_wants_is_kept_per_season.sql", 636849562),

			/* V82. A change of basis keeps the day the season was first activated: the change route
			   carries it onto the row it writes, with a flag that says it carried one (owner,
			   30.10.2026, PDL „Promena osnova članstva ... zadržava dan prve aktivacije te sezone").

			   82 and no other: main stood at V81 on 30.10.2026 (2b25a7d1) and no branch of the remote held V82.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("82", "V82__a_change_of_basis_keeps_the_day_the_season_was_first_activated.sql", 1982317120),

			/* V83. The threshold of twelve counts a frozen season at its freeze: `season_frozen` and
			   `season_points_at_freeze`, written by the first piece of the 1 January job (PDL 30.10.2026).
			   83 and no other: main stood at V82 on 31.10.2026 (4d712ebb) and no branch of the remote held V83. */
			new Applied("83", "V83__the_threshold_of_a_frozen_season_is_its_points_at_the_freeze.sql", -99725440),

			/* V84. The frozen season keeps every table it draws: V17's three filled out, the top lists, the
			   awards, a team's roster, the board of pairs and a league's grid (PDL 31.07.2026, 05.11.2026).
			   84 and no other: main stood at V83 on 05.11.2026 (fc550fcf) and no branch of the remote held V84. */
			new Applied("84", "V84__the_frozen_season_keeps_every_table_it_draws.sql", 1263605275),
			/* V85. A frozen team keeps how many races of each length it ran, the ring of its page (PDL, owner,
			   06.11.2026). 85 and no other: main stood at V84 on 06.11.2026 (61d7d7de) and no branch of the remote
			   held V85. */
			new Applied("85", "V85__a_frozen_team_keeps_its_races_by_length.sql", 1853638019),

			/* V86. Whether a member is active has no column: `competitor.active` is dropped, and every reader
			   already asks the seasons he holds (AF-2 after AF-1; PDL „Članstvo je činjenica po sezoni",
			   13.09.2026). 86 and no other: main stood at V85 on 06.11.2026 (539307e6) and no branch of the
			   remote held V86.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("86", "V86__whether_a_member_is_active_is_read_off_his_seasons.sql", 1495915210),

			/* V87. A reset link is spent once and never given more time, enforced by the table (ADL,
			   technical decision, 06.11.2026). 87 after PR 684's V86, which the owner told this branch to leave room for. */
			new Applied("87", "V87__a_reset_link_is_spent_once_and_never_lengthened.sql", 8154542),

			/* V88. A picture stored before the portal took metadata off is marked so the one-time clean-up
			   reaches it (ADL, owner, 06.11.2026, „postojeće slike na produkciji se jednom očiste"). 88 because
			   main stood at V87 on 06.11.2026 (3945bff3) and no open branch held a migration.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("88", "V88__a_photo_stored_before_its_metadata_went_may_carry_it.sql", 1848344939),

			/* V89. The privacy policy says the profile fields, the picture and the text about oneself are changed and
			   deleted on the page Moji podaci, and its sign-off moves to 07.11.2026 (owner, 07.11.2026, PDL
			   „Politika privatnosti odmah dobija rečenicu koja postaje tačna kad stigne meni“ and „Datum Poslednja
			   izmena na pravnom tekstu pomera se uvek kad se reči tog teksta promene“): two edits and two sign-offs,
			   in both languages, each stopping the migration unless its old text stands exactly once.

			   89 and no other: main stood at V88 on 07.11.2026 (b70d7dfe) and no open pull request held a migration.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("89", "V89__the_privacy_policy_says_the_profile_is_edited_on_the_page_moji_podaci.sql", -939250551),

			/* V90. The privacy policy says „Moji podaci" where it said the card Podaci (sections 2 and 3), links the sentence of
			   section 6 to /moji-podaci, and its sign-off moves to 08.11.2026 (owner, 07.11.2026, PDL „Politika privatnosti odmah
			   dobija rečenicu koja postaje tačna kad stigne meni“, and 08.11.2026, „Uz meni „Moji podaci” u politici se menjaju i dva
			   mesta sa „karticom Podaci”“): four edits in both languages, each stopping the migration unless its old text stands
			   exactly once.

			   90 and no other: main stood at V89 on 08.11.2026 (c898e39d).

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("90", "V90__the_privacy_policy_says_moji_podaci_where_it_said_the_card_podaci_and_links_it.sql", 491027654),

			/* V91. A ducat award remembers its tier, the day of the race that won it and the result that won it
			   (A36 O13; PDL, owner, „Dukat pamti dan trke kojom je prag pređen“ and „Dukat se oduzima kad se njegov
			   rezultat obriše“): the schema of the first of seven steps, nothing writes to the table yet. 91 and no
			   other: main stood at V90 on 08.11.2026 (1eea9c16).

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("91", "V91__a_ducat_award_remembers_its_tier_the_day_of_the_race_and_the_result_that_won_it.sql", -1262018098),

			/* V92. The selling year opens on 21 November every year (owner, 10.11.2026, PDL „Ciklus od 21. novembra
			   (10.11.2026)“): the days and the names of the rows early, regular and season, and nothing else. 92 because
			   main stood at V91 on 10.11.2026 (47bb2d28); pull request 707 also names a V92, and whichever is merged
			   second renumbers.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("92", "V92__the_selling_year_opens_on_the_twenty_first_of_november.sql", -336720837),

			/* V93. The rulebook says the transfer window for teams opens on 21 November (Article 49), and its sign-off
			   moves to 10.11.2026 (the same entry of the PDL): two edits in both languages, each stopping the migration
			   unless its old text stands exactly once.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("93", "V93__the_rulebook_says_the_transfer_window_opens_on_the_twenty_first_of_november.sql", 1000337619),

			/* V94. The rulebook's Article 56 says the trophies are presented at the Association's New Year cocktail session
			   (the PDL entry on the A6 flyer, 10.11.2026): one sentence in both languages, each edit stopping the
			   migration unless its old text stands exactly once. The sign-off is not touched, V93 gave it the day.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("94", "V94__the_rulebook_presents_the_trophies_at_the_new_year_cocktail_session.sql", -670754178),

			/* V95. The owner's rewrite of the portal's words (PDL, "Ton ekrana bez objašnjavanja posledica", 10.11.2026), the
			   part that lives in the written pages: eight sentences of the policy, the terms, the rulebook and the president's
			   word, and the sign-offs of the policy, the terms and the rulebook, in both languages: twenty-two edits, each
			   stopping the migration unless its old text stands exactly once and its new text does not stand already.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("95", "V95__the_written_pages_state_the_fact_and_not_its_consequences.sql", -1536741561),

			/* V96. The rulebook says that a ducat stays for as long as the results that won it stand, and its sign-off moves to
			   12.11.2026 (owner, 08.11.2026, PDL "Pravilnik, odeljak 18, dobija rečenicu" and „Datum Poslednja izmena na
			   pravnom tekstu pomera se uvek kad se reči tog teksta promene“): one edit and one sign-off, in both languages,
			   each stopping the migration unless its old text stands exactly once. 96 and no other: written as V92 and
			   renumbered when main reached V95.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("96", "V96__the_rulebook_says_a_ducat_stays_while_the_results_that_won_it_stand.sql", -74488312),

			/* V97. A result remembers when and how it was brought in, the moment of its approval or of the league's entry
			   and which of the two (owner, 12.11.2026, PDL "Portal pamti koji je rezultat doneo dukat i kad je rezultat
			   odobren"): two nullable columns and two rules, the history left empty and nothing made up. 97 and no other:
			   main stood at V96 when it was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("97", "V97__a_result_remembers_when_and_how_it_was_brought_in.sql", -645330917),

			/* V98. The rulebook names the rookie category in English with the letter of the gender in front, 'M Rookies' and
			   'F Rookies', and its sign-off moves to 14.11.2026 (owner, 13.11.2026, PDL 'Početnička kategorija' and „Datum Poslednja
			   izmena na pravnom tekstu pomera se uvek kad se reči tog teksta promene“): one edit of Article 36 in English and one
			   sign-off in each language, each stopping the migration unless its old text stands exactly once.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("98", "V98__the_rulebook_names_the_rookie_category_with_the_letter_of_the_gender.sql", 1520798233),

			/* V99. An unscored race is a fourth kind of event, and the view every count of results joins asks the
			   kind (owner, 14.11.2026, PDL "Ostale discipline kao lična evidencija"): the kind constraint widened by
			   one value, and two views over the key of a race, nothing already standing changed. 99 and no other:
			   main stood at V98 when it was written, and the rulebook's change of the same increment is V100.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("99", "V99__an_unscored_race_is_a_kind_of_event_and_only_a_scored_one_is_counted.sql", 1387120764),

			/* V100. The rulebook says in Article 15 that an unscored race is kept on the portal as a personal record and does not count
			   (owner, 14.11.2026, PDL 'drugi krug pitanja o planu', item 7): one line added to the end of the list of Article 15 in each
			   language, each stopping the migration unless its old text stands exactly once. The sign-off of the rulebook moves from
			   14.11.2026 (V98) to 15.11.2026, the day of the merge to QA, in both languages. V99 belongs to step 1 of the same increment
			   and V101 to a later one; V100 is merged last.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("100", "V100__the_rulebook_says_an_unscored_race_is_a_personal_record_and_does_not_count.sql", 1281853427),

			/* V101. A described run carries the kind of its event, a scored or an unscored race (owner, 14.11.2026
			   and 15.11.2026, PDL "Ostale discipline kao lična evidencija": „Vrsta je onakva kakvu je član
			   izabrao"): one column on result_submission, every described run already standing given the scored
			   kind it was sent under, and two rules. 101 and not 100: V100 is the rulebook's change of the same
			   increment, merged last (PR 727).

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("101", "V101__a_described_run_carries_the_kind_of_its_event.sql", 411634573),

			/* V102. The privacy policy says in section 3 what a network shows when somebody shares the link of his
			   profile (owner, 16.11.2026, PDL „Profil ima deljivu sliku za društvene mreže (OG sliku)", item 12): one
			   paragraph in each language, the owner's sentence in Serbian and the assistant's translation in English,
			   and the policy's sign-off moves from 11.11.2026 (V95) to 16.11.2026 in both.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("102", "V102__the_privacy_policy_says_what_a_shared_profile_shows.sql", 1391585080),

			/* V103. What Facebook holds at every address of a profile its crawler has read (owner, 15.11.2026 and
			   16.11.2026, the same entry, items 10, 14 and 16): one table, one row per address, keyed by the member
			   number and the address, whose rows go with the member they name, and whose card is empty where Facebook
			   holds the front page. Changed in place three times on 16.11.2026, before the merge, while applied
			   nowhere.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("103", "V103__facebook_remembers_which_card_it_was_last_asked_about.sql", 156348676),

			/* V104. When the server last asked Facebook about an address (owner, 16.11.2026, the same entry, item 16;
			   the review of PR 744, fourth round): one empty column on shared_card, which decides only the order a run
			   takes the rows in, so rows Facebook keeps refusing go behind the others instead of holding the head of
			   every run.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("104", "V104__facebook_is_asked_first_about_the_address_it_was_asked_about_longest_ago.sql",
					1569969929),

			/* V105. An imported result says it was imported and when (owner, 16.11.2026, PDL „dukati iz uvoza”,
			   „Mešovit slučaj od 2027: tiho, uvoz se označi”): result_brought_by_known written again under its own
			   name with a third word, 'import', and nothing already standing touched. 105 and no other: main stood
			   at V104 when it was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("105", "V105__an_imported_result_says_it_was_imported_and_when.sql", 267399578),

			/* V106. A member may ask to join the league's community on Viber (owner, PDL P36, 20.11.2026, „Pored
			   telefona stoji kvadratić za BTL zajednicu na Viberu"): one empty column on competitor, the moment the
			   wish was given, and the rule that a wish needs a telephone. Nothing already standing touched. 106 and
			   no other: main stood at V105 when it was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("106", "V106__a_member_may_ask_to_join_the_viber_community.sql", 2075345268),

			/* V107. The Serbian legal pages speak to the reader as „ti" and not as „Vi" (owner, PDL, 21.11.2026, „Pravni
			   tekstovi prelaze na „ti"": 119 sentences approved as proposed, 27 of them without the gender of the verb),
			   and the sign-off of the three documents whose words change moves to 21.11.2026. Serbian sections only, the
			   English words are not touched, the English sign-offs move with the Serbian ones (owner, 14.11.2026); no schema, row, key or index touched. 107 and no other: main stood at V106 when it
			   was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("107", "V107__the_legal_pages_speak_to_the_reader_as_ti.sql", -1819520597),

			/* V108. A league carries a mark of its own (owner, PDL 23.11.2026, „Pravi logo lige"): `league.logo_id`
			   with its key and index, and V54's rule taught the fifth holder (both functions replaced whole, one
			   more deferred trigger). Every league standing comes in NULL (LeagueMarkCarriedOverTest). 108 and no
			   other: main stood at V107 when it was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("108", "V108__a_league_carries_a_mark_of_its_own.sql", 1388687629),

			/* V109. A league may highlight its events in the calendar (owner, PDL 24.11.2026, „Istakni događaje"):
			   `league.highlights_events`, NOT NULL with a default of false, so every league standing comes in not
			   highlighting (LeagueHighlightCarriedOverTest). No key, index or trigger. 109 and no other: main stood
			   at V108 when it was written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("109", "V109__a_league_may_highlight_its_events.sql", -926804880),

			/* V110. The privacy policy loses the row about the choice of theme from the table of section 2, in both
			   languages, with no new text (owner, PDL 24.11.2026, „Tema": „Red o izboru teme (`btl-theme`, lokalno
			   skladište) se briše iz Politike privatnosti, srpske i engleske, bez ikakvog novog teksta."), and the policy's
			   sign-off moves to 24.11.2026 in both languages (owner, 07.11.2026, „Datum Poslednja izmena [...] pomera se
			   uvek kad se reči tog teksta promene"). The paragraph of section 4 that names the store goes too, in both languages
			   (owner, 24.11.2026, „Briše se i rečenica o temi u odeljku 4”). No schema, row, key or index touched. 110 and no other: main stood at V109 when it was
			   written.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("110", "V110__the_privacy_policy_loses_the_row_about_the_choice_of_theme.sql", -406290229),

			/* V111. The league keeps its sponsors (owner, PDL 24.11.2026, „Strana za upravljanje sponzorima u
			   Administraciji → Podaci → Sponzori”): the table `sponsor`, the right `entity:sponsors` and V54's rule
			   taught the sixth holder. Pinned last, once the file was final (CLAUDE.md, section 9). */
			new Applied("111", "V111__the_league_keeps_its_sponsors.sql", 859302859),

			/* V112. A team's logo waits in the teams queue (owner, PDL 25.11.2026, „Urednik tima postavlja znak tima
			   slikom”): `verification.team_id`, its four rules and the index that keeps one logo of a team waiting.
			   Every row standing comes out of it with no team (TeamLogoCarriedOverTest). Pinned last, once the file
			   was final (CLAUDE.md, section 9). */
			new Applied("112", "V112__a_team_logo_waits_in_the_teams_queue.sql", -708902578),

			/* V113. A text a visitor reads is translated by a machine (owner, PDL P18, 25.11.2026, „Automatski prevod
			   sadržaja koji posetilac vidi"): the tables `text_translation` and `text_translation_asked`, keyed today by
			   the event and nothing else. Two tables made and none touched, so no row standing refuses it
			   (TextTranslationCarriedOverTest). Written as V112 and moved to 113 when PR 836 took 112 (the team's
			   logo) first. Pinned last, once the file was final (CLAUDE.md, section 9). */
			new Applied("113", "V113__a_text_a_visitor_reads_is_translated_by_a_machine.sql", 1863875101),

			/* V114. The privacy policy names Microsoft (Azure Translator) as a processor in the table of section 5,
			   under Zoho and above the bank, in both languages, and its sign-off moves to 25.11.2026 in both (owner,
			   25.11.2026, PDL P18, „Red u Politici privatnosti, odeljak 5”, who approved the assistant's words
			   without a change: „Upiši ovako”). No schema, row, key or index touched. 114 and no other: main stood
			   at V112 when it was written and the pull request with the translation (835) takes V113.

			   Pinned LAST, when the file was final, off this very assertion. */
			new Applied("114", "V114__the_privacy_policy_names_microsoft_as_a_translator.sql", -2077906867),

			/* V115. Every other text a visitor reads is translated too (owner, PDL P18, 25.11.2026): six more kinds of
			   thing a translation belongs to, the three rules of both tables rewritten to name them, and the English
			   of the fifteen ducats, written by hand. Written as V115 because V114 is the privacy policy's
			   (PR 837). Rules rewritten over rows that stand, so it is measured over them
			   (TextTranslationOfEveryKindCarriedOverTest). Pinned last, once the file was final (CLAUDE.md, section 9). */
			new Applied("115", "V115__every_text_a_visitor_reads_is_translated.sql", -1812897269),

			/* V116. Every run already standing is counted again by the formula of 26.11.2026 (owner, PDL P4, „Nova
			   formula bodova, na produkciju”: „Uradi 0.39 i 4.25 i podigni sve i na produkciju”). The first migration
			   in Java, and on purpose: the points are asked of the one home of the formula, BtlScoreCalculator through
			   PointsOfARun, never worked out by a statement of SQL. Flyway keeps no checksum for a Java migration, so
			   the row pins none, and its script is the class Flyway was handed. Data only, measured over rows that
			   stand (EveryRunCountedByTheNewFormulaCarriedOverTest). 116 and no other: main stood at V115 when it
			   was written. */
			new Applied("116", "com.btl.portal.web.V116__Every_run_is_counted_by_the_formula_of_26_11_2026", null),

			/* V117. Every run already standing is counted again by the formula of 27.11.2026, V3c (owner, PDL P4,
			   „Izabrana varijanta V3c” and „Napisi i podigni”). A Java migration as V116 was, for V116's reason, and
			   V116 itself is not edited here: it ran on production and its record stands. It reads the kind of the
			   race with the row, because a race to a limit is counted by its own formula from this one. Flyway keeps
			   no checksum for it, so the row pins none. Data only, measured over rows that stand
			   (EveryRunCountedByTheFormulaOf27112026CarriedOverTest). 117 and no other: main stood at V116. */
			new Applied("117", "com.btl.portal.web.V117__Every_run_is_counted_by_the_formula_of_27_11_2026", null),

			/* V118. The rulebook says that a result may be proved by a comment alone: Article 35 gets a third sentence
			   and Article 33 names „dokaz: link ka zvaničnim rezultatima, sliku ili komentar", in both languages, and
			   the rulebook's sign-off moves to 28.11.2026 in both (owner, 28.11.2026: „Potvrđujem član 35 i 33.”, PDL,
			   „Pravilnik o tekstu kao dokazu”; the Serbian is the assistant's proposal approved without a change, the
			   English is the assistant's). No schema, row, key or index touched; measured over text that stands
			   (TheWrittenPagesAcceptACommentAsProofCarriedOverTest). 118 and no other: main stood at V117.

			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("118", "V118__the_rulebook_accepts_a_comment_as_proof_of_a_result.sql", 1215484529),

			/* V119. A member says he is going to a RACE and no longer to an event (owner, 28.11.2026, PDL P6, „Najava
			   dolaska ide na nivo TRKE”: „Želim da se takmicari prijavljuju ubuduće na nivou trke, a ne događaja”).
			   `attending.event_id` becomes `race_id`, with `attending_race_fk` and `attending_said_once` over the race;
			   the rows standing are carried where their event has one race still ahead and deleted otherwise, as the
			   owner settled the twenty measured on production (PDL, „Izgled i zatečene najave”), measured over rows
			   that stand (AnAnnouncementOfARaceCarriedOverTest). 119 and no other: main stood at V118.

			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("119", "V119__a_member_says_he_is_going_to_a_race.sql", -847643548),

			/* V120. The president's word takes the proofreader's corrections: three sentences in Serbian and three in English change
			   as the owner approved them (owner, 13.12.2026, PDL, the entry „„Reč predsednika” dobija ispravke, i na portalu i u FB
			   objavi”). No sign-off moves, because the president's word carries none. No schema, row, key or index touched; measured
			   over text that stands (TheWrittenPagesTakeTheProofreadersCorrectionsOfThePresidentsWordCarriedOverTest). 120 and no
			   other: main stood at V119.

			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("120", "V120__the_presidents_word_takes_the_proofreaders_corrections.sql", 298253643),

			/* V121. A cancelled payment stays, marked, and a deactivation says why (owner, 19.12.2026, PDL „Storno ne briše
			   uplatu” and „Deaktiviranje članstva ima četiri razloga”); a reactivation is one more act on the trail.
			   Measured over the rows production holds (ACancellationSaysWhyCarriedOverTest). 121 and no other: main stood at
			   V120.

			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("121", "V121__a_cancelled_payment_stays_and_a_deactivation_says_why.sql", 615978170),

			/* V122. An activated membership confirms the address, for the members activated before the portal did it by
			   itself (owner, 19.12.2026, PDL „Aktiviranje članstva potvrđuje adresu e-pošte”). No schema touched; measured
			   over the accounts production holds (AnActivationConfirmsTheAddressCarriedOverTest). 122 and no other: main
			   stood at V120, and V121 is this branch's.

			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("122", "V122__an_activated_membership_confirms_the_address.sql", -949223153),

			/* V123. A sponsor keeps its logo cut for each place the front page draws it in (owner, PDL 19.12.2026,
			   „Sponzor čuva sliku pogodnu za boks „Sponzor dana” i sliku pogodnu za traku na dnu”): the table
			   `sponsor_logo_cut` and V54's rule taught the seventh holder. One table made and none touched, so no
			   row standing can refuse it. 123 and not 121: PR 932 (phase 2 of Takmicari) holds 121 and 122 and was
			   merged first. Pinned LAST, when the file was final (CLAUDE.md,
			   section 9). */
			new Applied("123", "V123__a_sponsor_keeps_its_logo_cut_for_each_place.sql", -1014223166),

			/* V124. A sponsor's description is at most 200 characters (owner, PDL 20.12.2026, „Opis sponzora sme da
			   ima do 200 znakova, na srpskom i engleskom; obara granicu od 80 iz odluke od 18.11.2026.”): V111's two
			   description constraints, same names, the bound raised. No row standing can refuse a bound that goes
			   up. 124 is also what PR 936 and PR 938 hold: whoever merges second renumbers. Pinned LAST, when the
			   file was final (CLAUDE.md, section 9). */
			new Applied("124", "V124__a_sponsors_description_is_at_most_two_hundred_characters.sql", 676038691),

			/* V125. A team remembers its founder apart from its seat (owner, PDL 20.12.2026, R2: „ručno izabrani član
			   ima prednost dok je u timu; posle njegovog izlaska vodi osnivač ako je član, pa član sa najdužim stažom”), and
			   whether the seat was filled by the turn of a season (PR 938 (b)). Numbered 125 because PR 937 merged its V124 first, and applied on QA
			   before this one. */
			new Applied("125", "V125__a_team_remembers_its_founder_apart_from_its_seat.sql", 383022217),

			/* V126. A cancellation of a payment that leaves the credit remembers where the book of balance stood (owner,
			   20.12.2026, PDL „tri pitanja posle PR-a 936”, „Granica u tragu storna”): one column of the trail and its rule.
			   Measured over the rows production holds (ACancellationRemembersTheBookCarriedOverTest). Written as 124 while main
			   stood at V123; renumbered 126 on 20.12.2026, because main took 124 (sponsors, PR 937) and PR 938 holds 125. Changed in place on 20.12.2026 (one transfer, one surplus: the line a surplus came from and
			   its rule), and again for one standing surplus a line (PDL „1f”), while it had been applied to no database
			   (production at 122 and then 123, QA at 123, measured read only before each change), and once more for
			   „Greška u evidenciji” always freeing the line (PDL „1g”), and once more for one threshold written by every act
			   that ends a pass (review of PR 936, round five; production at 123 and QA at 124, measured read only).

			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("126", "V126__a_cancellation_that_leaves_the_credit_remembers_where_the_book_stood.sql",
					1109379119),
			/* V127. A statement books nothing by itself, a line may be unbound from the man it was paired with, and the
			   line of an exempt member may go whole onto his balance (owner, 19.12.2026 and 20.12.2026, phase 3 of
			   „Takmičari”): the kept reason of a waiting line goes (empty on all 8 lines of production, measured read only
			   on 20.12.2026), the who and when of a credit, and the table of unbinding. Measured over the rows production
			   holds (AStatementLineCarriedOverTest). Changed in place on 21.12.2026 for the review of PR 943 (V1: the line
			   remembers that the man it was paired with went; N3: the row of an unbinding outlives the man it names), while it had
			   been applied to no database (production and QA at 126, read only over ssh on 21.12.2026). Changed in place again
			   the same day for round 3 of that review: the column on the line became a table of its own with no key, so the
			   deletion of a man writes no line (production and QA still at 126, read again only over ssh). Pinned LAST, when
			   the file was final (CLAUDE.md, section 9). */
			new Applied("127", "V127__a_statement_books_nothing_by_itself_a_line_may_be_unbound_or_credited.sql",
					-260106346),
			/* V128. Every letter of four kinds is remembered when it went (owner, 21.12.2026, phase 4 of „Takmičari”:
			   „Poslednje slanje je svako slanje tog pisma, ko god ga je pokrenuo”). A new table and nothing read back out
			   of what stands; measured over accounts that carry links of every kind (EveryLetterSentCarriedOverTest).
			   Changed in place on 21.12.2026 (the fifth word 'afterTheAddress', owner tačke i, k and l), which the rule allows
			   only because no database had run it: production and QA were both at 127, read over ssh from
			   the table of Flyway's own history that day. Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("128", "V128__every_letter_of_four_kinds_is_remembered_when_it_went.sql", 2022943633),
			/* V129. The written pages get versions and a draft (owner, 23.12.2026: „Zelim da i staticne strane mogu da se
			   uređuju i online”). The text that stands on each database becomes version 1, measured over texts no migration
			   wrote (TheWrittenPagesBecomeVersionOneCarriedOverTest), and no later migration writes a page
			   (NoLaterMigrationWritesAPageTest). Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("129", "V129__the_written_pages_get_versions.sql", 510636641),
			/* V130. Every change of the price list is remembered (owner, 23.12.2026, „Prihvatam sve” over the plan of the
			   price list). A new table and nothing read back: a price that stands has no history, and none is invented
			   (PriceChangeCarriedOverTest). Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("130", "V130__every_change_of_the_price_list_is_remembered.sql", 901153119),
			/* V131. What every request for the English of a written page sent to the translator is counted (security review
			   of PR 982, S3). A table of its own and nothing read of what stands; run over accounts that stood before it
			   (PageTranslationRequestConstraintsTest). Pinned LAST, when the file was final (CLAUDE.md,
			   section 9). */
			new Applied("131", "V131__what_a_proposal_of_english_sends_is_counted.sql", -2118752),
			/* V132. The address a member asked to move to, until he confirms it (owner, 24.09.2026 and 10.10.2026, PDL
			   P28b). A table of its own and nothing read of what stands; run over accounts that stood before it
			   (EmailChangeTokenConstraintsTest). Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("132", "V132__a_member_moves_his_own_address.sql", 148975984),
			/* Which article is which in a version: a column beside the words, null for the versions that stood before it.
			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("133", "V133__a_version_remembers_which_articles_its_sections_hold.sql", -1693983503),
			/* V134. The calendar a member carries in his phone (owner, 25.12.2026).
			   Run over events, races and announcements that stood before it
			   (TheCalendarInAPhoneArrivesOverEventsAlreadyThereTest). Pinned LAST, when the file was final (CLAUDE.md,
			   section 9). */
			new Applied("134", "V134__a_member_carries_the_calendar_in_his_phone.sql", 864427274),
			/* V135. An event restored by hand under its key can be deleted again (review of PR 1017, R-S3), and what was
			   told of its deletion is forgotten once it is back (review of PR 1025, S1). One function replaced, one added
			   with its trigger, and no row touched; run over the rows of an earlier deletion
			   (AnEventPutBackIsDeletedAgainTest). Changed in place on 26.12.2026, before any database had run it.
			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("135", "V135__an_event_brought_back_can_be_deleted_again.sql", 395886621),
			/* V136. A frozen season keeps where everybody stood at the end of each month (owner, 26.12.2026, PDL „Od sezone
			   2027. portal trajno čuva mesto na kraju svakog meseca”). A new table and nothing read of what stands: the first
			   season freezes on 1.1.2028. Pinned LAST, when the
			   file was final (CLAUDE.md, section 9). */
			new Applied("136", "V136__a_frozen_season_keeps_where_everybody_stood_month_by_month.sql", 1112263180),
			/* V137. A race carries when it starts and how long its course is open, and a training or a gathering when it
			   starts (owner, 26.12.2026). Three columns and nothing read of what stands; run over races, events and phones
			   that stood before it (ARaceStartsAtAnHourOverRacesAlreadyThereTest). Pinned LAST, when the file was final
			   (CLAUDE.md, section 9). */
			new Applied("137", "V137__a_race_starts_at_an_hour.sql", 251436560),
			/* V138. A moderator holds whole sections (owner, 26.12.2026: „Moderatori treba da imaju pune pristupe gornjim
			   sekcijama, tako da je potrebno da imaju ukupno 7 kolona sa pravima”). Whoever held a queue holds its section,
			   and a row of the queue names the section it is worked in; run over accounts and rows of every tab that stood
			   before it (SectionRightsCarriedOverTest). Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("138", "V138__a_moderator_holds_whole_sections.sql", -1283121433),
			/* V139. The calendar on a member's own Google account (owner, 26.12.2026): four new tables and the two triggers
			   that write down a permission that is over. Nothing that stands is read or changed. Pinned LAST, when the file was final
			   (CLAUDE.md, section 9). */
			new Applied("139", "V139__the_calendar_on_a_members_google_account.sql", -937497366),
			/* V140. Who was given the shirt of the season (owner, 27.12.2026: „Evidencija majica moze”): one new table, and
			   nothing that stands is read or changed (ShirtGivenCarriedOverTest). Pinned LAST, when the file was final
			   (CLAUDE.md, section 9). */
			new Applied("140", "V140__who_was_given_the_shirt_of_the_season.sql", 1476786480),
			/* V145. Visits counted as totals (owner, 27.12.2026): six new tables. Nothing that stands is read or changed.
			   Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("145", "V145__visits_are_counted_as_totals.sql", -1602840015),
			/* V146. The notes the administration keeps about a member (owner, P21 and 27.12.2026): one new table, and nothing that
			   stands is read or changed (CompetitorNoteCarriedOverTest). Pinned LAST, when the file was final (CLAUDE.md,
			   section 9). */
			new Applied("146", "V146__the_notes_the_administration_keeps_about_a_member.sql", 1962627816),
			/* V148. How many letters went and were refused each day (owner, 27.12.2026): one new table with the day the counting
			   began in it. Nothing that stands is read or changed. Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("148", "V148__how_many_letters_went_and_were_refused_each_day.sql", 1861296368),
			/* V149. The errors of the server, counted by the minute (PDL P21, 27.12.2026): one new table and nothing read of what
			   stands. Pinned LAST, when the file was final (CLAUDE.md, section 9). */
			new Applied("149", "V149__errors_of_the_server_are_counted.sql", -1216247130),
			/* the course of a race and the map under it (27.12.2026); 141 to 149 are of other branches */
			new Applied("150", "V150__a_race_has_a_course.sql", 245811688),
			/* V152. Foreign towns are called by their Serbian names (owner, 27.12.2026): forty four rows of the town
			   codebook renamed, typed towns of that list tied to them, and nothing added to the schema. 150 is another
			   branch's and goes to production first; 151 is skipped. */
			new Applied("152", "V152__foreign_towns_are_called_by_their_serbian_names.sql", -2020164551),
			new Applied("153", "V153__a_town_knows_where_it_stands.sql", 1082649083),
			/* V154. Nineteen towns of the region and of the brackets are called correctly (owner, 28.12.2026), typed
			   towns of that list are tied to them and Glavica takes a position; nothing is added to the schema. */
			new Applied("154", "V154__towns_of_the_region_are_called_correctly.sql", 1642834516),
			/* V155. Thirteen more towns are called correctly (owner, 28.12.2026), typed towns of that list are tied to them;
			   nothing is added to the schema. */
			new Applied("155", "V155__more_towns_are_called_correctly.sql", -1250056944),
			/* V156. The English names of nine Croatian towns lose the Eth (owner, 28.12.2026), typed towns of that list
			   are tied to them; nothing is added to the schema. */
			new Applied("156", "V156__the_english_names_of_nine_croatian_towns_lose_the_eth.sql", -940887142),
			/* V157. Naples is called Napulj, typed towns of Napulj and Valeta are tied to their towns and Jahorina takes a
			   position (owner, 28.12.2026); nothing is added to the schema. */
			new Applied("157", "V157__naples_is_called_napulj_and_three_towns_stand_on_the_map.sql", -1455038551),
			/* V158. Warsaw, Alicante, Rio de Janeiro and Shanghai have Serbian names and typed towns of theirs are tied to
			   them (owner, 28.12.2026); nothing is added to the schema. */
			new Applied("158", "V158__warsaw_alicante_rio_and_shanghai_have_serbian_names.sql", 82651974),
			/* V159. The shirt of a season is ordered before it is given (owner, 28.12.2026): `shirt_given` becomes `member_shirt`
			   with every row carried over (MemberShirtCarriedOverTest). */
			new Applied("159", "V159__the_shirt_of_a_season_is_ordered_before_it_is_given.sql", 1989101415),
			/* V160. An ordered shirt keeps the sex it was ordered in, and `shirt_file` remembers the last Excel file of a
			   season (OrderedShirtTakesItsSexCarriedOverTest). Pinned LAST. */
			new Applied("160", "V160__an_ordered_shirt_keeps_its_sex_and_its_excel_file_is_remembered.sql", -1391929426));

	@Test
	void noMigrationHasChangedSinceItWasWritten() {
		List<Applied> applied = Arrays.stream(flyway.info().applied())
				.filter(one -> one.getVersion() != null)
				.map(one -> new Applied(one.getVersion().getVersion(), one.getScript(), one.getChecksum()))
				.toList();

		assertThat(applied)
				.as("a changed migration stops Flyway from starting against every database that ran the old one; "
						+ "write the next migration instead (ADL A2)")
				.containsExactlyElementsOf(PINNED);
	}
}
