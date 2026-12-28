package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Two questions {@link ConstraintsTest} does not ask, and neither did anything else.
 *
 * <p><b>Whether a key may be deferred.</b> {@code ConstraintsTest} proves that
 * every key rejects a duplicate. It says nothing about <em>when</em> the rejection
 * happens, and for a column that carries an order that is the whole question.
 * Measured on 08.09.2026 against the schema as it was: {@code update place set
 * rank = rank + 1 where rank >= 46900}, which is what inserting a town at position
 * 46,900 is, came back {@code ERROR: duplicate key value violates unique
 * constraint "place_rank_unique", Key (rank)=(46901)}. A plain UNIQUE is checked
 * as each row is written, so the first row to move lands on a neighbour that has
 * not moved yet, and there is no order of rows that avoids it. Nor could it be put
 * off: a constraint not declared DEFERRABLE cannot be deferred. The order the
 * whole town field depends on was therefore unmaintainable, and no test said so.
 *
 * <p><b>Whether an index exists at all.</b> {@code ConstraintsTest} reads
 * {@code pg_constraint} and {@code ConventionsTest} reads {@code pg_tables}, and
 * before 08.09.2026 nothing read {@code pg_indexes}: deleting the one index in the
 * schema left the build at BUILD SUCCESS.
 *
 * <p>Both lists below are written by hand and both have a floor that is not
 * another list: the catalogue. A key added without a line here fails, an index
 * added without a line here fails, and a line here for something that no longer
 * exists fails too.
 */
class KeysAndIndexesTest extends DatabaseTest {

	/**
	 * One key of the schema, and the decision about deferring it.
	 *
	 * @param constraint its name
	 * @param deferrable whether it may be put off to the end of the statement,
	 *                   which is the only way a range of an order can move
	 * @param why        the reason, in words, because the answer is a decision and
	 *                   not a fact anybody can look up
	 */
	record Key(String constraint, boolean deferrable, String why) {

		@Override
		public String toString() {
			return constraint;
		}
	}

	/**
	 * The decision, one line per key, and the shortest true reason for it.
	 *
	 * The rule the lines follow: a key over a column that carries an <b>order</b>
	 * is deferrable, because an order is maintained by moving a range of it and a
	 * plain UNIQUE makes that impossible rather than awkward. A key over a column
	 * that is <b>looked up</b> is not, and there are two prices for getting that
	 * side wrong rather than the one this file named until 09.09.2026:
	 *
	 * <ol>
	 * <li>a deferrable key is no {@code ON CONFLICT} arbiter, {@code ON CONFLICT
	 * does not support deferrable unique constraints/exclusion constraints as
	 * arbiters};
	 * <li>and nothing may point at one at all: {@code ERROR: cannot use a
	 * deferrable unique constraint for referenced table}, refused when the
	 * referring table is created. A column declared deferrable is a column no
	 * foreign key can ever name.
	 * </ol>
	 *
	 * <p>Both are measured below rather than asserted here, and the second decided
	 * a question the schema did not have when this was written and has now. The
	 * town codebook was given a speaking mark of its own on 08.09.2026, so that
	 * ADL A36 O5 can give an event a foreign key to a place, and that mark's
	 * unique key is <b>plain</b>: it exists to be pointed at, and price 2 says a
	 * deferrable one cannot be. See {@link PlaceIdentityTest}, which holds the two
	 * halves of that over the codebook itself.
	 *
	 * <p><b>One key breaks the rule on purpose, and says so where it is written.</b>
	 * {@code place_country_name_unique} is over a name, which is looked up, and it is
	 * deferrable all the same: a name is not counted from one end, but a delta moves it, and
	 * two towns exchanging names is one statement that a plain key refuses. The prices above
	 * are paid and cost nothing here, because nothing needs to point at a town's name: a town
	 * is pointed at by its mark, which is plain.
	 */
	private static final List<Key> KEYS = List.of(
			new Key("country_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("country_code_unique", false, "a country is looked up by its code; codes are not a sequence"),
			new Key("country_name_unique", false, "a name is looked up, not counted from one end"),
			new Key("country_sort_order_unique", true,
					"the order countries are listed in: a country joining the region moves every one below it"),
			new Key("place_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("place_geonames_id_unique", false,
					"a town is looked up by its GeoNames mark, and the mark is there to be pointed at"),
			new Key("place_rank_unique", true,
					"the order towns are suggested in: inserting one town moves the rank of every smaller town"),
			new Key("place_country_name_unique", true,
					"a town is told apart from its namesakes by its name in its country, and a delta moves names:"
							+ " two towns exchanging them is one UPDATE, which a plain key refuses on the first row"
							+ " (measured 02.10.2026). Looked up by nobody who needs it plain: a town is pointed at"
							+ " by its mark"),
			new Key("price_row_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("price_row_key_unique", false, "a price row is looked up by its key"),
			new Key("price_row_sort_order_unique", true,
					"the order the price list is drawn in: a row inserted between two moves the rest"),
			new Key("role_pk", false, "a surrogate key nothing outside the portal sees, and account.role_id names it"),
			new Key("role_code_unique", false, "a role is looked up by its code, and V5 carries no order at all"),
			new Key("admin_right_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("admin_right_code_unique", false,
					"a right is looked up by the key the portal writes it down under, entity:members"),
			new Key("account_pk", false,
					"a surrogate key nothing outside the portal sees, and the token table points at it"),
			new Key("account_competitor_unique", false,
					"one member hangs off at most one account: a link that is looked up, never counted "
							+ "from one end, and nulls stay distinct so any number of accounts may name nobody"),
			new Key("email_verification_token_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("email_verification_token_hash_unique", false,
					"a link is looked up by the digest it hashes to, and one digest may open one account"),
			new Key("competitor_pk", false,
					"a surrogate key nothing outside the portal sees, and four tables of V7 point at it"),
			new Key("competitor_member_number_unique", false,
					"a member is looked up by the number his profile address is built from; numbers are handed out, "
							+ "never renumbered"),
			new Key("competitor_referral_code_unique", false,
					"a member is looked up by the code the link carries, and one code is one member"),
			new Key("btl_event_pk", false,
					"a surrogate key nothing outside the portal sees, and the race and the comment point at it"),
			new Key("btl_event_slug_unique", false, "an event is looked up by its address, which is the mark O7 makes"),
			/* V134, the calendar in a phone. */
			new Key("calendar_address_pk", false, "one member has one calendar, and the row is his"),
			new Key("calendar_address_token_hash_unique", false,
					"an address is looked up by the digest it hashes to, and one digest may open one calendar"),
			new Key("calendar_cancelled_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("calendar_cancelled_once", false,
					"one calendar is told of one deleted event once, and a second race of it deleted later rewrites that row"),
			/* V145, the totals of visits: the key is the words the total stands under, and adding one is looking it up. */
			new Key("visit_day_pk", false, "one total for a day and the four words a visit is counted under"),
			new Key("visit_page_day_pk", false, "one total for a day, a kind of page and a side"),
			new Key("visit_hour_pk", false, "one total for an hour of a day"),
			new Key("visit_registration_day_pk", false, "one total for a day and a source"),
			new Key("visit_post_day_pk", false, "one total for a day and a post"),
			new Key("visit_post_name_pk", false, "a post is called one thing"),
			/* V139, the calendar on a member's Google account. */
			new Key("google_calendar_pk", false, "one member has one calendar there, and the row is his"),
			new Key("google_calendar_entry_pk", false,
					"an entry stands once in a calendar, and what was sent is looked up by its name"),
			new Key("google_calendar_leaving_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("google_calendar_start_pk", false,
					"one start a member, so a second one takes the place of the first"),
			new Key("google_calendar_start_state_unique", false,
					"whoever comes back is looked up by the digest of what he brings, and one digest is one member"),
			/* V153, where the towns stand that are typed because the codebook has none of the name. */
			new Key("typed_town_position_pk", false,
					"a surrogate key; its negative is the mark of the town on the map, so nothing moves it"),
			new Key("typed_town_position_country_name_unique", false,
					"an event finds its typed town by the country and the name, and one name there is one place"),
			/* V149, the errors of the server. */
			new Key("server_error_pk", false,
					"one minute, one place and one kind are one row, and the second error of them adds to its number"),
			new Key("race_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("race_day_unique", false,
					"it exists only to be pointed at: result_race_fk names (id, date) so a race that moves carries "
							+ "the day on its results with it, and a deferrable key may be named by nothing"),
			new Key("result_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			/* V91. The target of ducat_award_result_fk, which names (result_id, competitor_id) so a badge of
			   one member cannot point at the result of another; V22's payment_competitor_season_unique is the
			   precedent, and a deferrable key may be named by nothing. */
			new Key("result_competitor_unique", false,
					"it exists only to be pointed at: ducat_award_result_fk names (id, competitor_id) so a badge"
							+ " cannot carry another member's result, and a deferrable key may be named by nothing"),
			/* V65. The one key on `result` that IS the fact: a member has at most one result on
			   one race (PDL P6, 09.09.2026), and the approval names it in `on conflict`. */
			new Key("result_one_per_member_on_a_race", false,
					"one member, one race, one result; a pair is looked up as it is written and carries no order"),
			new Key("attending_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("attending_said_once", false,
					"one member says once that he is going to one race (V119; one event until then); a pair is looked"
							+ " up, and it carries no order"),
			new Key("event_comment_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			/* V8. The first two are the member's own id borrowed as a key, which is what says a
			   member has at most one of each: one document number, one consent. The third is a
			   surrogate, and it is also the NAME OF THE FILE on disk (ADL A36 O8), which is what
			   keeps A12a's first rule keepable - the server never uses the name a browser sent. */
			new Key("competitor_document_pk", false,
					"the member's own id, which is what says he has one document number and not a list"),
			new Key("parental_consent_pk", false,
					"the member's own id, which is what says one consent was given and not several"),
			new Key("photo_pk", false,
					"a surrogate key, and the name the file is written under, so nothing may move it"),
			// V9: a surrogate, because a queue row is looked up by nothing a person types
			new Key("verification_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("verification_lock_pk", false,
					"the item itself, because one hold at a time is the whole of what a hold is"),
			/* V10. The first is a surrogate like every other. The second is the one key in the
			   schema that exists to say ONE: a run waits in the queue once, because a run
			   approved twice is a result written twice with nothing to say which was meant. */
			new Key("result_submission_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("verification_result_submission_unique", false,
					"one run waits once; a pointer is looked up as it is written and carries no order"),
			/* V11. Two surrogates, the address a team is looked up by, and the same "waits once"
			   the run has. The exclusion that says a member is in one team at a time is not here:
			   it is not a unique key and deferring it was never a question, because it is checked
			   against rows that are already written rather than against the one being written. */
			new Key("team_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("team_slug_unique", false,
					"a team is looked up by its address, which is the rule O7 says an event copied FROM it"),
			new Key("team_membership_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("team_proposal_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("verification_team_proposal_unique", false,
					"one proposal waits once; a pointer is looked up as it is written and carries no order"),

			/* V12. The first is the one key in the schema that exists only to be pointed at:
			   without it a foreign key cannot name (id, gender), and without that a racing pair
			   is mixed only because a service remembered to check. The rest say "asked once" and
			   "one pair a season", and every one of them is looked up as it is written. */
			new Key("competitor_id_gender_unique", false,
					"it exists only to be pointed at: racing_pair names (id, gender) so the database"
							+ " refuses a pair that is not mixed, and a deferrable key may be named by nothing"),
			new Key("team_application_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("team_application_asked_once", false,
					"one member asks one team once for one season; a triple is looked up, and it carries no order"),
			new Key("team_invitation_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("team_invitation_sent_once", false,
					"one team asks one member once for one season; a triple is looked up, and it carries no order"),
			new Key("racing_pair_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("racing_pair_one_man_a_season", false,
					"one pair a season from his side; a pair is looked up by season and member"),
			new Key("racing_pair_one_woman_a_season", false,
					"one pair a season from her side; a pair is looked up by season and member"),
			new Key("pair_invite_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("pair_invite_asked_once", false,
					"one open question between two people in that direction, looked up as it is written"),

			/* V13. Two surrogates and one key that IS the fact: who has read what is the pair
			   itself. The third key V13 wrote here, `notification_setting_pk`, is gone with its
			   table in V48: the six social notices travel the portal inbox and nothing else, so
			   there is no mail to switch on and no set of switches to key by the member. */
			new Key("message_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("message_read_pk", false,
					"the message and the member together, which is what says reading twice is one fact"),

			/* V14. A surrogate and the address a league is looked up by. The key that WAS the
			   fact here, `league_event_pk`, is gone with its table in V20: what a league counts
			   is races, and the pair that says so is `league_race_pk` below. */
			new Key("league_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("league_slug_unique", false,
					"a league is looked up by its address, the same rule an event and a team follow"),

			/* V19. A league counts RACES, and the season is carried in the key so that the
			   composite foreign keys can say "a league of 2027 counts a race of 2027" without
			   any rule anybody has to remember. The two uniques below are not uniqueness: they
			   are the targets those keys need, the same reason `race_day_unique` exists. */
			new Key("league_race_pk", false,
					"the league and the race together; one race may be in several leagues"),
			new Key("league_season_unique", false,
					"the target of the league half of the key in league_race"),
			new Key("race_season_unique", false,
					"the target of the race half of the key in league_race"),

			/* V15. The first IS the quantity, which is what makes the kinds a codebook rather
			   than eleven words inside a CHECK. The last is the only key in the schema written
			   NULLS NOT DISTINCT, and without that a badge that stands for ever - no season, no
			   month - could be won twice at the same threshold, because two nulls do not
			   normally collide. */
			new Key("ducat_kind_pk", false, "the quantity itself, which is what a badge names"),
			new Key("ducat_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("ducat_code_unique", false,
					"a badge is looked up by the code its drawing is keyed on"),
			new Key("ducat_award_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("ducat_award_won_once", false,
					"one badge per threshold per period, looked up as it is written and carrying no order"),

			/* V16. The reference is what a machine reads off a bank statement, so one line of
			   that statement has to name one payment; and one payment a season, because paying
			   twice for a season is not two payments but a conversation. */
			new Key("payment_pk", false, "a surrogate key nothing outside the portal sees"),
			/* `payment_reference_unique` and `payment_one_a_season` stood here until V121, and are unique
			   INDEXES over the payments that are not cancelled since then (below), because a cancelled payment
			   stays beside the one written after it (owner, 19.12.2026). */

			/* V81. The wish for a category is one per member per season, and it goes with him (it is
			   his profile, not bookkeeping), so the pair is the whole key, the shape V22 had before
			   V79 needed a membership to outlive its member. Read by the member, the first column. */
			new Key("category_wish_pk", false,
					"the member and the season together: one wish per member per season, read by the member"),

			/* V83. The freeze of a season is one row per season, taken with ON CONFLICT DO NOTHING,
			   and a deferrable key is no ON CONFLICT arbiter; what a member held in it is one row per
			   season and member, read by the season the job wrote. */
			new Key("season_frozen_pk", false,
					"one freeze per season, the arbiter of the job's ON CONFLICT DO NOTHING"),
			new Key("season_points_at_freeze_pk", false,
					"the season and the member together: one total per member per frozen season"),

			/* V22 made the member and the year the whole key, and V79 had to stop: a membership now
			   outlives its member without a pointer at him (PDL, 29.10.2026), and a primary key cannot
			   hold a null. So the shape is `payment`'s - a surrogate, and the pair beside it - and the
			   pair still refuses a second row for a living member. Beside them, the target V19's trick
			   needs: a membership names a receipt AND whose it is AND which season, all in one key, so
			   a row cannot carry somebody else's. */
			new Key("membership_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("membership_one_a_season", false,
					"the member and the season together, which is what says he is a member of one"
							+ " season once; looked up by the pair and carrying no order"),
			new Key("payment_competitor_season_unique", false,
					"it exists only to be pointed at: membership names (id, competitor_id, season) so"
							+ " the database refuses a membership carrying another member's receipt or"
							+ " another year's, and a deferrable key may be named by nothing"),

			/* V17. Two surrogates and two keys that say what a PLACE is: one first among the
			   men and one among the women, because the standings are drawn by gender and
			   nothing else; and one first team, because the team standings are not. */
			new Key("season_competitor_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_competitor_one_per_place", false,
					"one place per gender per season, written once when the season freezes and never moved"),
			new Key("season_team_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_team_one_per_place", false,
					"one place per season, written once when the season freezes and never moved"),
			new Key("season_league_standing_pk", false,
					"a surrogate key nothing outside the portal sees"),
			new Key("season_league_standing_one_per_place", false,
					"one place per league per gender per season, written once when the season freezes"),
			/* And the other axis of the same three tables: one member, one place. */
			new Key("season_competitor_one_place_each", false,
					"one place per member per season; a standing is looked up by both and carries no order"),
			new Key("season_team_one_place_each", false,
					"one place per team per season; a standing is looked up by both and carries no order"),
			new Key("season_league_standing_one_place_each", false,
					"one place per member per league per season, written once when the season freezes"),
			/* V84. The rest of the snapshot, every one plain for V17's reason: written once by the freeze, in
			   order, and never moved, so nothing ever has two rows in one place for a moment. */
			new Key("season_competitor_one_per_place_in_category", false, "one place per category per gender per season, written once when the season freezes"),
			new Key("season_team_member_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_team_member_one_per_place", false, "one place on one frozen team's page, written once"),
			new Key("season_team_member_one_place_each", false, "one place per member on one frozen team's page"),
			new Key("season_board_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_board_one_per_place", false, "one place per top list per season, written once when the season freezes"),
			new Key("season_pair_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_pair_one_per_place", false, "one place on the board of pairs per season, written once"),
			new Key("season_pair_one_place_each", false, "one place per pair per season"),
			new Key("season_pair_half_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_pair_half_once", false, "the two halves of one frozen pair, each once"),
			new Key("season_pair_half_one_place_each", false, "one member once in one frozen pair"),
			new Key("season_league_column_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("season_league_column_one_per_place", false, "one column per place in one frozen league, written once"),
			new Key("season_league_column_once", false, "one event once among the columns of one frozen league"),
			new Key("season_league_cell_pk", false, "one cell per row and column of one frozen league"),
			new Key("season_award_pk", false, "a surrogate key nothing outside the portal sees"),
			/* V85. One count per length of one frozen team, written once by the freeze. */
			new Key("season_team_length_pk", false, "one count per length of one frozen team, written once"),
			/* V136. Where one member stood at the end of one month of a frozen season. */
			new Key("season_competitor_month_pk", false, "one month of one frozen row of a member, written once by the freeze"),
			/* V103. One address of a member's profile that Facebook's crawler read, and what it was last given there. */
			new Key("shared_card_pk", false, "one address Facebook read of one member, never two in one row"),
			/* V146. A note of the administration about a member, who may have several. */
			new Key("competitor_note_pk", false, "a surrogate key: a member has as many notes as are written, and none has a place"),
			/* V159. The shirt of a season, and also the other end of member_shirt_competitor_fk, which it leads with. */
			new Key("member_shirt_pk", false, "one shirt of a season to one member, written when it is ordered and deleted when it was a mistake"),
			/* V160. The last Excel file of the shirts of a season. */
			new Key("shirt_file_pk", false, "one file of a season, the next one written over it"),
			/* V111. A sponsor is looked up by its surrogate from the administration's routes, and its place in the
			   strip is an order that is NOT deferred: it moves one swap at a time, through a free place past the
			   end, so no statement moves a range (V111 says why). */
			new Key("sponsor_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("sponsor_position_unique", false,
					"the manual order of the strip, moved one swap at a time through a free place, never a range"),
			/* V123. A cut of a sponsor's logo is looked up by its sponsor and its place, and holds no order. */
			new Key("sponsor_logo_cut_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("sponsor_logo_cut_one_per_place", false,
					"one cut of a sponsor's logo for each place, replaced whole, never counted along"),
			/* V150. A course is looked up by its race and read whole with its points; a point's place is written once with
			   the file it came in, and a new file is a new course. The map of an event is one row, and its pictures are
			   replaced together. */
			new Key("course_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("course_one_per_race", false, "one course of one race, looked up by it; a new file is a new row"),
			new Key("course_point_pk", false, "a surrogate key the administration's page names a point by"),
			new Key("course_point_one_per_place", false, "the place of a point in its file, written once and never moved"),
			new Key("event_map_pk", false, "one map of one event"),
			new Key("event_map_picture_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("event_map_picture_once", false,
					"one picture of each size of a course, or of all of them, replaced together and never counted along"),
			/* V113. A translation and the stamp of when a text was sent are looked up by what they translate, and
			   neither holds an order: nothing is ever moved along a range of them. */
			new Key("text_translation_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("text_translation_once", false,
					"one translation per thing, field, language and origin, looked up and never counted"),
			new Key("text_translation_asked_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("text_translation_asked_once", false,
					"one stamp per thing and field, replaced each time the text is sent, never counted"),
			/* V18. Nijedan se ne odlaze: sesija se trazi po otisku na svakom zahtevu, pa se
			   sudar mora znati odmah; a pravo u matrici je jedan red i nema sta da ceka. */
			new Key("account_session_pk", false, "one session, looked up by its own number"),
			new Key("account_session_token_hash_unique", false,
					"the digest a cookie hashes to, which is how a session is found at all"),
			new Key("password_reset_token_pk", false, "one reset link, looked up by its own number"),
			new Key("password_reset_token_hash_unique", false,
					"the digest a link hashes to, which is how a reset is found at all"),
			new Key("account_admin_right_pk", false,
					"one tick of the matrix: this account has this right, and the pair is the key"),

			/* V24. A page is looked up by its address, like a team or a league. Its own
			   blocks are looked up by nothing outside the portal, so the surrogate is not
			   deferrable, but their ORDER is a decision (which block is read first) and
			   moves the same way place.rank and price_row.sort_order do. The include table
			   repeats the split: a surrogate for identity, and its own order deferrable for
			   the same reason. */
			new Key("static_page_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("static_page_slug_unique", false,
					"a page is looked up by its address, the same rule an event, a team and a league follow"),
			new Key("static_page_section_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("static_page_section_position_unique", true,
					"the order a page's own blocks are read in: a block inserted between two moves the rest"),
			new Key("static_page_include_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("static_page_include_position_unique", false,
					"an order in principle (ADL A7, 30.07.2026, „Pisana strana sme da preuzme\"), but"
							+ " not deferred: no row of this table exists yet to move, and the day an admin"
							+ " screen reorders one is the day this becomes one too, against data that can"
							+ " prove it"),
			new Key("static_page_include_once_per_page", false,
					"whether one page already takes another in is looked up, not counted from one end"),

			/* V37. The same split once more, and NEITHER order is deferrable because neither
			   table holds an order at all: a translation is identified by what it translates
			   and the language it is in, and the order a page's blocks are read in stays on
			   the block (V37's header: position is the document's and not the language's). */
			/* V129. Nothing here is deferrable, the order of the sections among it: a version is written once, with its
			   sections in the order they stand, and never moved after. */
			new Key("page_version_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("page_version_number_unique", false,
					"a version is looked up by its number, which is how the administration names it"),
			new Key("page_version_of_its_page_unique", false,
					"what a draft names its version by, together with whose version it is"),
			new Key("page_version_translation_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("page_version_translation_once_per_language", false,
					"one title of one version in one language, which is how the answer is joined"),
			new Key("page_version_section_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("page_version_section_position_unique", false,
					"the order a version is read in, which is written once with it and does not move"),
			new Key("page_version_section_key_unique", false,
					"which section this is through every version of the page, which is how two of them are compared"),
			new Key("page_version_section_translation_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("page_version_section_translation_once_per_language", false,
					"the words of one section in one language, which is how the answer is joined"),
			new Key("page_draft_pk", false, "one draft a page, and the draft is looked up by its page"),
			new Key("page_draft_revision_unique", false,
					"the number a save is made from, which no draft of any page ever had before"),
			new Key("static_page_translation_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("static_page_translation_once_per_language", false,
					"one page has one title per language, and which language is looked up rather"
							+ " than counted"),
			new Key("static_page_section_translation_pk", false,
					"a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("static_page_section_translation_once_per_language", false,
					"one block has one set of words per language, and which language is looked up"
							+ " rather than counted"),

			/* V30. One surrogate, following the shape V10 and V11 both already have, and the
			   key that says "one waits once" over the new pointer - the same reason
			   `verification_result_submission_unique` and `verification_team_proposal_unique`
			   exist: without it the same comment could sit in the queue twice and be decided
			   twice. V30 gave the schedule tab the identical pair, `schedule_proposal_pk` and
			   `verification_schedule_proposal_unique`, and PDL P10a, 22.09.2026 took both away
			   with the tab (V31). */
			new Key("comment_submission_pk", false, "a surrogate key nothing outside the portal sees, so nothing moves it"),
			new Key("verification_comment_submission_unique", false,
					"one comment waits once; a pointer is looked up as it is written and carries no order"),

			/* V38. The book of balance, and what the code a member is looking at promises him. */
			new Key("balance_entry_pk", false,
					"a surrogate key a membership names when it stands on the balance; a line in a book is"
							+ " written once and never moved, so there is no order to maintain"),
			new Key("balance_entry_one_a_referral", false,
					"ONE REWARD PER PERSON BROUGHT IN however many seasons he then pays for: the rule is the"
							+ " key rather than a question the service asks, and it is answered as each line is"
							+ " written rather than at the end of anything"),
			new Key("balance_promise_pk", false,
					"the member and the season, because he is looking at one screen showing one amount; the"
							+ " next code REPLACES the last through an upsert onto this key, which is what"
							+ " settles two codes minted for one season"),

			/* V63. The trail of a cancelled membership and of a change of basis (PDL P8, 18.10.2026). */
			new Key("membership_change_pk", false,
					"a surrogate key nothing outside the portal sees; a line of the trail is written once and"
							+ " never moved, so there is no order to maintain"),

			/* V74. A bank statement the Payments screen took, and its payments (PDL 24.10.2026). */
			new Key("bank_statement_pk", false, "a surrogate key nothing outside the portal sees"),
			new Key("bank_statement_one_of_a_kind", false,
					"a statement is looked up by its account, its number and its day, which is how the bank"
							+ " names one and what keeps it from being taken twice"),
			new Key("bank_statement_line_pk", false, "a surrogate key the screen names a line by"),
			new Key("bank_statement_line_one_order_once", false,
					"a payment is looked up by the bank's own order number, over every statement, so one"
							+ " printed on two statements is one line"),
			new Key("bank_statement_line_one_position_once", false,
					"the place of a payment on its statement, as the bank printed it; read, never moved"),
			new Key("bank_statement_line_man_gone_pk", false,
					"a surrogate key: the row names a line and a moment and has no key to anybody, so that the deletion"
							+ " of a man takes no lock on a line (review of PR 943, round 3)"),
			new Key("bank_statement_line_unbound_pk", false,
					"a surrogate key: the row outlives the man it was made for (his key empties, review of PR 943, N3)"),
			new Key("bank_statement_line_unbound_one_man_once", false,
					"a line is unbound from one man once (V127), and „Odveži” asks the line and the man together"),
			new Key("mail_count_pk", false,
					"one count a day of what one kind of letter came to, so the next letter adds to it and never writes a second"),
			new Key("letter_sent_pk", false,
					"the key of one sending (V128), which a window sends back so that a newer sending is refused"),
			new Key("price_change_pk", false,
					"the number of one change of the price list (V130), which is also the order they were made in"),
			new Key("page_translation_request_pk", false,
					"the key of what one request took (V131), by which it is given back where nothing was counted"),
			new Key("email_change_token_pk", false, "one waiting change of address per account (V132), so a new one takes its place"),
			new Key("email_change_token_hash_unique", false, "the hash the link is looked up by (V132)"));

	/** One index of the schema that no key owns, and what it is for. */
	record Index(String name, String forWhat) {

		@Override
		public String toString() {
			return name;
		}
	}

	private static final List<Index> INDEXES = List.of(
			new Index("balance_entry_competitor_idx",
					"the one question the book is asked in anger: what this member's balance adds up to,"
							+ " which every invoice and every activation asks before it does anything"),
			new Index("place_country_idx", "narrowing the town field by the country already chosen on the form"),
			new Index("role_only_one_holds_every_right",
					"at most one role may hold every right; a partial index because a unique constraint takes no WHERE"),
			new Index("account_email_unique",
					"one address is one account whatever case it is typed in; an index because the uniqueness is over "
							+ "lower(email) and a unique constraint takes no expression"),
			new Index("account_role_idx", "the accounts of one role, which is how a role that cannot be dropped is found"),
			new Index("email_verification_token_account_idx",
					"the live links of one account, which is what re-sending the confirmation reads"),
			new Index("competitor_place_idx", "the members of one town, and the other end of competitor_place_fk"),
			new Index("membership_change_freed_line_idx", "the cancellations that freed one line of a bank statement,"
					+ " which the trigger of one standing surplus a line counts (V126)"),
			new Index("balance_entry_statement_line_idx", "the surpluses and the reversals of one line of a bank statement,"
					+ " which is what the trigger of one standing surplus a line counts (V126), and the other end of"
					+ " balance_entry_statement_line_fk"),
			new Index("competitor_country_idx", "the members of one country, and the other end of "
					+ "competitor_country_fk"),
			new Index("competitor_referred_by_idx", "who one member brought, which is what the referral programme "
					+ "counts"),
			new Index("btl_event_place_idx", "the events of one town, and the other end of btl_event_place_fk"),
			new Index("btl_event_country_idx", "the events of one country, which is how the calendar is narrowed"),
			new Index("btl_event_copied_from_idx", "what was copied from one event, and the other end of "
					+ "btl_event_copied_from_fk"),
			new Index("btl_event_date_idx", "the calendar itself: the events of one day, one month, one season"),
			new Index("race_event_idx", "the races of one event, which is how an event is drawn"),
			new Index("race_date_idx", "the races of one day, which is what a season and a league read"),
			new Index("result_competitor_race_date_idx", "ADL A12, 2c, in as many words: the results of one member "
					+ "by the day of the race"),
			new Index("season_points_at_freeze_competitor_idx", "what one member held at each freeze, which"
					+ " is how his right is read for him alone, and the other end of"
					+ " season_points_at_freeze_competitor_fk"),
			new Index("result_race_idx", "the results of one race, and the other end of result_race_fk, which is "
					+ "over two columns and so is this"),
			new Index("attending_competitor_idx", "the races one member said he is going to"),
			new Index("event_comment_event_idx", "the comments under one event, which is how they are drawn"),
			new Index("event_comment_competitor_idx", "what one member wrote, and the other end of "
					+ "event_comment_competitor_fk"),
			// V8, and the other end of competitor_photo_fk: whose picture this is
			new Index("competitor_photo_idx", "the member a photograph belongs to"),
			/* V9. The first is the only way the queue is ever drawn - one tab, oldest first - and the
			   other three are the ends of the three keys that point out of it. */
			new Index("verification_queue_raised_idx", "one tab of the queue, oldest waiting first"),
			new Index("verification_competitor_idx", "what is waiting on one member, which his own screen asks"),
			new Index("verification_photo_idx", "the queue row a photograph is waiting in"),
			new Index("verification_decided_by_idx", "what one moderator has decided"),
			new Index("verification_lock_held_by_idx",
					"whose holds these are, which is the side a superadmin takes one away from"),
			/* V10. The first is how a member's own screen draws what he has sent in, and the
			   other three are the ends of the three keys that point out of the submission. The
			   race one is over two columns because the key it answers is. */
			new Index("result_submission_amends_idx", "the corrections waiting on one result, which "
					+ "is the other end of result_submission_amends_fk and what a deletion of that "
					+ "result cascades through (V32)"),
			new Index("result_submission_competitor_idx", "the runs one member has sent in"),
			new Index("result_submission_race_idx", "what is waiting on one race, and the other end of "
					+ "result_submission_race_fk, which is over two columns and so is this"),
			new Index("result_submission_place_idx", "the waiting runs that name one town of the codebook"),
			new Index("result_submission_country_idx", "the waiting runs that name one country of the codebook"),
			// V66: the other end of result_submission_event_fk, which an event deleted reads to set it empty
			new Index("result_submission_event_idx", "the waiting runs that name one event the member chose"),
			/* V11. Every one of these is the other end of a key that points out of a team, a
			   membership or a proposal, and two of them are also how the portal draws a page:
			   the members of one team, and what one member has sent to moderation. */
			new Index("team_place_idx", "the teams that name one town of the codebook"),
			new Index("team_country_idx", "the teams that name one country of the codebook"),
			new Index("team_logo_idx", "the team a mark belongs to"),
			new Index("team_admin_idx", "the teams one member is named to administer"),
			/* V125. The teams one member founded, which `team_founder_fk` sets to null when he is deleted. */
			new Index("team_founder_idx", "the teams one member founded"),
			new Index("team_membership_competitor_idx",
					"every team one member has been in, which his own profile draws"),
			new Index("team_membership_team_idx", "the members of one team, which is the team page"),
			new Index("team_proposal_competitor_idx", "what one member has proposed"),
			new Index("team_proposal_team_idx", "the edits waiting on one team"),
			new Index("team_proposal_place_idx", "the proposals that name one town of the codebook"),
			new Index("team_proposal_country_idx", "the proposals that name one country of the codebook"),
			new Index("team_proposal_logo_idx", "the proposal a mark was attached to"),
			/* V12. Every one is the other end of a key that points out of an asking or a pair,
			   and the first two are also how a member's own screen draws what he has asked and
			   what he has been asked. */
			new Index("team_application_competitor_idx", "what one member has asked for"),
			new Index("team_application_team_idx", "who has asked to join one team"),
			new Index("team_invitation_team_idx", "who one team has invited"),
			new Index("team_invitation_competitor_idx", "what one member has been invited to"),
			new Index("racing_pair_man_idx", "every season one man has had a pair"),
			new Index("racing_pair_woman_idx", "every season one woman has had a pair"),
			new Index("pair_invite_from_idx", "who one member has asked to pair"),
			new Index("pair_invite_to_idx", "who has asked one member to pair"),
			/* V13. The first is the inbox itself, newest first, and the rest are the other ends
			   of the keys that point out of a message. */
			new Index("message_to_sent_idx", "one member's inbox in the order it arrived"),
			new Index("message_from_idx", "what one member has sent"),
			new Index("message_team_invitation_idx", "the message that asks about one invitation"),
			new Index("message_pair_invite_idx", "the message that asks about one request to pair"),
			new Index("message_read_competitor_idx", "what one member has already read"),
			/* V14. The leagues of one season, which is how the page is drawn. The two indexes
			   that stood beside it are gone with what they served: the administrator's in V19,
			   because a league has none, and `league_event_event_idx` in V20 with its table. */
			new Index("league_season_idx", "the leagues of one season, which is how they are listed"),
			/* V108. The league a mark belongs to, which is what the photo's last-holder trigger and the
			   picture route ask by. */
			new Index("league_logo_idx", "the league a mark belongs to"),
			/* V111. The sponsor a logo belongs to, asked by the photo's last-holder trigger and the picture route;
			   and the one main sponsor, „Glavni sponzor je najviše jedan” (PDL 24.11.2026), a partial index because
			   a unique constraint takes no WHERE. */
			new Index("sponsor_logo_idx", "the sponsor a logo belongs to"),
			new Index("sponsor_main_is_one",
					"at most one sponsor is the main one; a partial index because a unique constraint takes no WHERE"),
			/* V123. The cut a picture belongs to, asked by the photo's last-holder trigger and the picture route. */
			new Index("sponsor_logo_cut_photo_idx", "the cut of a sponsor's logo a picture belongs to"),
			/* V150. The pictures of a course, which go with it; and the one a photo belongs to, asked by the photo's
			   last-holder trigger and the picture route. */
			new Index("event_map_picture_course_idx", "the pictures drawn of one course, which go with it"),
			new Index("event_map_picture_photo_idx", "the picture of a map a photo belongs to"),

			/* V19. Asked from the race's side by the standings: which leagues does this race
			   count towards. The league's side is already served by the primary key. */
			new Index("league_race_race_idx", "every league one race counts towards"),
			/* V15. The other ends of the three keys that point out of a badge and an award. */
			new Index("ducat_kind_idx", "the badges written over one quantity"),
			new Index("ducat_award_competitor_idx", "every badge one member has won"),
			new Index("ducat_award_ducat_idx", "everybody who has won one badge"),
			new Index("ducat_award_kind_idx", "the recognitions given for one quantity"),
			/* V91. The end of ducat_award_result_fk: the badges one result won, which is what deleting the
			   result has to find so as to empty their pointer. */
			new Index("ducat_award_result_idx", "the badges one result won, the end of ducat_award_result_fk"),
			/* V16. Three ends of keys, and one the screen of payments is actually drawn from:
			   everything still waiting for one season. */
			new Index("payment_competitor_idx", "what one member has paid, season by season"),
			new Index("payment_price_row_idx", "the payments made at one price"),
			new Index("payment_recorded_by_idx", "what one person has recognised"),
			new Index("payment_season_state_idx", "everything still waiting for one season"),
			/* V121. The two uniquenesses of V16, over the payments that stand: a cancelled payment stays (owner,
			   19.12.2026), and the payment written after it for the same season carries the same reference.
			   And the end of payment_cancelled_by_change_fk, unique because one act cancels one payment. */
			new Index("payment_one_living_a_season",
					"one payment that stands per member per season; a cancelled one stays beside it"),
			new Index("payment_living_reference_unique",
					"one line of a bank statement names one payment that stands; looked up as the statement is read"),
			new Index("payment_cancelled_by_change_unique",
					"one act of the trail cancels one payment, and the end of payment_cancelled_by_change_fk"),
			/* V22. Asked from the season's side, which is how every table of a season is drawn.
			   The member's side - in which seasons was he a member, the question V22 was written
			   for - is already served by the key, whose first column he is. The receipt's side is
			   the join the book of accounts is made of (A12), and it is also what the cascade from
			   `payment` has to find; a foreign key builds no index on the referencing side. */
			new Index("membership_season_idx", "everybody who was a member in one season"),
			new Index("membership_payment_idx", "the membership one receipt stands behind"),
			/* V35. The same two reasons `payment_recorded_by_idx` has, and the second one is the
			   one that costs: `membership_decided_by_fk` is ON DELETE SET NULL, so deleting a
			   moderator's account has to find every membership he entered, and the key of this
			   table begins with the member rather than with him. */
			new Index("membership_decided_by_idx", "the memberships one person entered without a fee"),
			/* V17. The first of each pair is the whole page - one season, read and drawn - and
			   the rest are the ends of the keys that point out of a frozen row. */
			new Index("season_competitor_season_idx", "the frozen standings of one season"),
			new Index("season_competitor_competitor_idx", "every frozen season one member stands in"),
			new Index("season_team_season_idx", "the frozen team standings of one season"),
			new Index("season_team_team_idx", "every frozen season one team stands in"),
			new Index("season_league_standing_season_idx", "the frozen league standings of one season"),
			new Index("season_league_standing_league_idx", "the frozen standings of one league"),
			new Index("season_league_standing_competitor_idx",
					"every frozen league standing one member stands in"),
			/* V84. */
			new Index("season_team_member_competitor_idx", "every frozen team page one member stands on, the end of season_team_member_competitor_fk"),
			new Index("season_board_one_place_each", "one place per member on a top list other than the best races, plain over the pointer for V17's reason"),
			new Index("season_board_season_idx", "the frozen top lists of one season"),
			new Index("season_board_competitor_idx", "every frozen top list one member stands on, the end of season_board_competitor_fk"),
			new Index("season_board_race_idx", "the frozen places one race holds on the list of best races, the end of season_board_race_fk"),
			new Index("season_pair_season_idx", "the frozen board of pairs of one season"),
			new Index("season_pair_half_competitor_idx", "every frozen pair one member was in, the end of season_pair_half_competitor_fk"),
			new Index("season_league_column_league_idx", "the frozen columns of one league, the end of season_league_column_league_fk"),
			new Index("season_league_column_event_idx", "the frozen columns one event heads, the end of season_league_column_event_fk"),
			new Index("season_league_cell_column_idx", "the cells of one frozen column, the end of season_league_cell_column_fk"),
			new Index("season_award_one_each", "one award of one kind per member per season, plain over the pointer for V17's reason"),
			new Index("season_award_season_idx", "the frozen awards of one season"),
			new Index("season_award_competitor_idx", "every frozen award one member holds, the end of season_award_competitor_fk"),
			/* V18. */
			new Index("account_session_account_idx", "every session one account has open"),
			new Index("account_session_expires_idx", "the sessions that have run out, which is what gets swept"),
			new Index("password_reset_token_account_idx", "every reset link one account has asked for"),
			new Index("account_admin_right_right_idx", "everybody who has been given one right"),
			/* V24, the other end of static_page_include_included_fk: which pages take one
			   page in, the same shape league_race_race_idx serves for league_race. */
			new Index("static_page_include_included_idx", "every page that takes one page in"),
			/* V129, the other ends of the keys that go to null when an account is deleted, and of the draft's own. */
			new Index("page_version_published_by_idx", "every version one account has published"),
			new Index("page_version_withdrawn_by_idx", "every version one account has withdrawn"),
			new Index("page_draft_based_on_idx", "the draft written from one version"),
			new Index("page_draft_saved_by_idx", "every draft one account was the last to save"),
			/* V30. The first two are the other ends of the keys that point out of a waiting
			   comment, and the last is the end of the one pointer `verification` gained, the
			   same shape `result_submission_id`'s and `team_proposal_id`'s own ends already
			   have. V30 gave the schedule tab the identical three - `schedule_proposal_event_idx`,
			   `schedule_proposal_competitor_idx`, `verification_schedule_proposal_idx` - and
			   PDL P10a, 22.09.2026 took them away with the tab (V31). */
			new Index("comment_submission_event_idx", "the waiting comments about one event"),
			new Index("comment_submission_competitor_idx", "the waiting comments one member has sent in"),
			new Index("verification_comment_submission_idx", "the queue row a waiting comment is standing in"),
			/* V53. At most one text of one member waits, said by the database. It was written for the
			   owner's 409 of 19.09.2026, which he struck on 18.10.2026 (PDL P11, OBORENO): a text sent
			   over one that waits overwrites it. The index stays because it is the conflict target of that
			   overwrite (`MeWriteApi.queued`) and what makes "one row" a fact of the table. */
			new Index("verification_one_text_waits_per_member",
					"one text of one member waits for a moderator at a time; a partial index because a"
							+ " unique constraint takes no WHERE"),
			/* V55. The owner's „Red ostaje jedan" for a picture said by the database: the floor under
			   the turn MePhotoApi makes the sends of one member take, so a writer that does not take it
			   meets a unique violation and not a second picture of one member waiting. */
			new Index("verification_one_picture_waits_per_member",
					"one picture of one member waits for a moderator at a time; the complement of the"
							+ " text index above, told apart by photo_id, and a partial index for the"
							+ " same reason"),
			/* V112. A team's logo waits on the teams tab (owner, PDL 25.11.2026, „Urednik tima postavlja znak tima
			   slikom”): the end of verification_team_fk, which the deletion of a team cascades through, and the
			   owner's „Ponovno slanje pregazi red koji čeka, ne pravi drugi” for a team's logo, said by the
			   database under the turn TeamLogoApi takes on the team's row. */
			new Index("verification_team_idx", "the team a logo waits for, and the other end of verification_team_fk"),
			new Index("verification_one_logo_waits_per_team",
					"one logo of one team waits for a moderator at a time; a partial index for the reason of"
							+ " the two above"),
			new Index("bank_statement_loaded_by_idx",
					"the other end of bank_statement_loaded_by_fk, which a deleted account empties"),
			new Index("bank_statement_line_payment_idx",
					"the line a payment was booked from, and the other end of bank_statement_line_payment_fk,"
							+ " which a cancelled payment empties"),
			new Index("bank_statement_line_set_aside_by_idx",
					"the other end of bank_statement_line_set_aside_by_fk, which a deleted account empties"),
			new Index("bank_statement_line_credited_by_idx",
					"the other end of bank_statement_line_credited_by_fk, which a deleted account empties"),
			new Index("bank_statement_line_unbound_competitor_idx",
					"the other end of bank_statement_line_unbound_competitor_fk, which a deleted man takes with him"),
			new Index("bank_statement_line_unbound_by_idx",
					"the other end of bank_statement_line_unbound_by_fk, which a deleted account empties"),
			new Index("competitor_note_competitor_idx",
					"the notes of one member, and the other end of competitor_note_competitor_fk, which a deleted man takes with him (V146)"),
			new Index("competitor_note_written_by_idx",
					"the other end of competitor_note_written_by_fk, which a deleted account empties (V146)"),
			new Index("competitor_note_edited_by_idx",
					"the other end of competitor_note_edited_by_fk, which a deleted account empties (V146)"),
			new Index("member_shirt_ordered_by_idx",
					"the other end of member_shirt_ordered_by_fk, which a deleted account empties (V159)"),
			new Index("member_shirt_given_by_idx",
					"the other end of member_shirt_given_by_fk, which a deleted account empties (V159)"),
			new Index("shirt_file_taken_by_idx",
					"the other end of shirt_file_taken_by_fk, which a deleted account empties (V160)"),
			new Index("letter_sent_account_idx",
					"the newest sending of one kind to one account (V128), and the other end of letter_sent_account_fk"),
			new Index("price_change_price_row_idx",
					"the history of one row of the price list (V130), the other end of price_change_price_row_fk"),
			new Index("price_change_changed_by_idx",
					"the other end of price_change_changed_by_fk, which a deleted account empties"),
			new Index("page_translation_request_account_idx",
					"the other end of page_translation_request_account_fk, which a deleted account empties"));

	/**
	 * Every primary key and unique key in the schema, with what the catalogue says
	 * about deferring it and which single column it covers.
	 *
	 * The column comes from {@code conkey} rather than from the list above, so the
	 * list holds only the part that is a decision. A key over more than one column
	 * comes back with both names and the shift below refuses to guess.
	 */
	private List<Map<String, Object>> keysInTheSchema() {
		return db
				.sql("""
						select con.conname            as constraint_name,
						       con.condeferrable      as deferrable,
						       con.condeferred        as deferred,
						       cls.relname            as table_name,
						       string_agg(att.attname, ',' order by att.attnum) as columns,
						       string_agg(format_type(att.atttypid, att.atttypmod), '|' order by att.attnum)
						                              as column_types
						  from pg_constraint con
						  join pg_class cls on cls.oid = con.conrelid
						  join pg_namespace nsp on nsp.oid = cls.relnamespace
						  join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
						 where con.contype in ('p', 'u')
						   and nsp.nspname = current_schema()
						   and cls.relname <> ?
						 group by con.conname, con.condeferrable, con.condeferred, cls.relname
						 order by con.conname
						""")
				.param(flywayTable())
				.query()
				.listOfRows();
	}

	/**
	 * The floor: the catalogue and the list above name the same keys, and agree
	 * about every one of them.
	 *
	 * Both directions in one assertion, because both are the same mistake seen
	 * from either side: a key that arrives without a decision, and a decision that
	 * outlives its key. {@code condeferred} is asserted false throughout, which is
	 * the difference between INITIALLY IMMEDIATE and INITIALLY DEFERRED: a key that
	 * starts deferred moves its complaint to a COMMIT with no statement to blame.
	 */
	@Test
	void everyKeyInTheSchemaHasADecisionAboutDeferring() {
		Map<String, Boolean> decided = KEYS.stream().collect(Collectors.toMap(Key::constraint, Key::deferrable));

		Map<String, Boolean> declared = keysInTheSchema().stream()
				.collect(Collectors.toMap(row -> (String) row.get("constraint_name"),
						row -> (Boolean) row.get("deferrable")));

		assertThat(declared).isNotEmpty();
		assertThat(declared)
				.as("a key with no line in KEYS, or a line in KEYS with no key")
				.containsExactlyInAnyOrderEntriesOf(decided);

		assertThat(keysInTheSchema())
				.as("every key is checked at the end of its own statement, never first at COMMIT")
				.allSatisfy(row -> assertThat(row.get("deferred")).isEqualTo(false));
	}

	/** The keys the list above says may be deferred, as (table, column) to move. */
	static List<Key> orderKeys() {
		return KEYS.stream().filter(Key::deferrable).toList();
	}

	/**
	 * The subset of those that cover exactly one column.
	 *
	 * {@link #aRangeOfTheOrderMovesInOneStatement(Key)} and
	 * {@link #andAStatementThatEndsWithTwoRowsInOnePositionIsRefused(Key)} each build
	 * their statement by naming ONE column in a plain {@code set} and {@code where},
	 * and this file already says why neither guesses at more: "a deferrable key over
	 * more than one column needs a shift written for it, not guessed". V24's
	 * {@code static_page_section_position_unique} is the first composite deferrable
	 * key the schema has and needs exactly that - written by hand, over real seeded
	 * rows, in {@code StaticPageConstraintsTest} instead of here.
	 *
	 * <p>{@link #noForeignKeyMayPointAtADeferrableKey(Key)} is not filtered this way:
	 * {@code pointingAt} already builds a composite foreign key from as many columns
	 * as a key has, so it needs nothing written by hand and answers for all of them.
	 */
	static List<Key> singleColumnOrderKeys() {
		return orderKeys().stream()
				.filter(key -> !COMPOSITE_DEFERRABLE_KEYS.contains(key.constraint()))
				.toList();
	}

	/**
	 * The deferrable keys that cover two columns, each measured by hand in the class that answers for
	 * its table: a shift of one column cannot be written for a pair of them, and the two tests below
	 * refuse to guess ({@code doesNotContain(",")}), so a composite key that is not named here fails
	 * there and not silently.
	 *
	 * <p>{@code place_country_name_unique} is the second. It is not an order, and its two halves are
	 * {@code ConstraintsTest.twoTownsOfOneCountryExchangeNamesInOneStatement} and
	 * {@code ConstraintsTest.aStatementThatEndsWithTwoTownsOfOneCountryUnderOneNameIsStillRefused}.
	 */
	private static final Set<String> COMPOSITE_DEFERRABLE_KEYS =
			Set.of("static_page_section_position_unique", "place_country_name_unique");

	/** And the ones it says may not, which are the ones anything may point at. */
	static List<Key> lookedUpKeys() {
		return KEYS.stream().filter(key -> !key.deferrable()).toList();
	}

	private Map<String, Object> catalogue(Key key) {
		return keysInTheSchema().stream()
				.filter(row -> key.constraint().equals(row.get("constraint_name")))
				.findFirst()
				.orElseThrow();
	}

	/**
	 * A whole range of the order moves in one statement.
	 *
	 * This is the maintenance that a plain UNIQUE refuses and the reason these
	 * three keys are deferrable. It is written as the operation itself rather than
	 * as a question to {@code pg_constraint}, because what was broken was not the
	 * flag: it was that the work could not be done.
	 */
	@ParameterizedTest
	@MethodSource("singleColumnOrderKeys")
	void aRangeOfTheOrderMovesInOneStatement(Key key) {
		Map<String, Object> row = catalogue(key);
		String table = (String) row.get("table_name");
		String column = (String) row.get("columns");

		assertThat(column)
				.as("a deferrable key over more than one column needs a shift written for it, not guessed")
				.doesNotContain(",");

		int moved = db
				.sql("update " + table + " set " + column + " = " + column + " + 1"
						+ " where " + column + " >= (select max(" + column + ") - 5 from " + table + ")")
				.update();

		assertThat(moved).isEqualTo(6);
	}

	/**
	 * And the statement that ends with two rows in one position is still refused.
	 *
	 * The other half of the boundary, and the half that says the first test is not
	 * simply the constraint switched off. Deferrable moves the check to the end of
	 * the statement; it does not remove it, and nothing here says
	 * {@code SET CONSTRAINTS}. A key changed to INITIALLY DEFERRED lets this
	 * through to a COMMIT that never comes in a rolled back test, and a key that
	 * lost its UNIQUE lets it through for good.
	 */
	@ParameterizedTest
	@MethodSource("singleColumnOrderKeys")
	void andAStatementThatEndsWithTwoRowsInOnePositionIsRefused(Key key) {
		Map<String, Object> row = catalogue(key);
		String table = (String) row.get("table_name");
		String column = (String) row.get("columns");

		assertThatThrownBy(() -> db
				.sql("update " + table + " set " + column + " = 1 where " + column + " = 2")
				.update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(key.constraint());
	}

	/**
	 * The second price of deferring: nothing may point at such a key.
	 *
	 * The comment in V3 called itself a list of what deferring costs and named one
	 * item, the {@code ON CONFLICT} arbiter. This is the other, and it is the
	 * larger of the two: a foreign key to a deferrable unique constraint is
	 * refused outright, when the referring table is created, not when a row is
	 * written. So the column is one nothing can ever refer to, which is a fact
	 * about the whole schema rather than about one statement somebody might write.
	 *
	 * <p>Run against every deferrable key rather than against {@code place.rank},
	 * so a fourth order column arriving is measured too. The type comes from
	 * {@code format_type} for the same reason the column name does: guessing it
	 * would make this a test about the guess.
	 */
	@ParameterizedTest
	@MethodSource("orderKeys")
	void noForeignKeyMayPointAtADeferrableKey(Key key) {
		Map<String, Object> row = catalogue(key);

		assertThatThrownBy(() -> db.sql(pointingAt(row)).update())
				.as("a deferrable unique key is one no foreign key can name, and that is the price of deferring it")
				.hasMessageContaining("cannot use a deferrable unique constraint for referenced table");
	}

	/**
	 * And the keys that stayed plain can be pointed at, which is what they are for.
	 *
	 * The other half, and without it the test above is satisfied by a
	 * {@code create table} that fails for any reason at all: a typo in the
	 * statement it builds would pass it against every key and prove nothing. Here
	 * the same statement, built the same way, has to go through.
	 */
	@ParameterizedTest
	@MethodSource("lookedUpKeys")
	void aKeyThatStayedPlainIsOneAForeignKeyMayName(Key key) {
		Map<String, Object> row = catalogue(key);

		assertThat(db.sql(pointingAt(row)).update()).isZero();
	}

	/**
	 * A table whose only columns are a foreign key to that key, and nothing else.
	 *
	 * Written for as many columns as the key has, and until 09.09.2026 it refused
	 * anything but one and the schema had nothing else. V7 brought two composite
	 * keys and both are exactly the shape this asks about: {@code race_day_unique}
	 * exists so that {@code result_race_fk} can name {@code (id, date)}, and
	 * refusing to build a referring table for it would have left the one key in
	 * the schema whose whole purpose is being pointed at as the one key nothing
	 * measured. The columns and their types both come out of {@code format_type}
	 * and {@code conkey}, in {@code attnum} order on both sides, so the pairs line
	 * up without either being guessed.
	 */
	private String pointingAt(Map<String, Object> row) {
		String[] columns = ((String) row.get("columns")).split(",");
		/* Split on a bar and not on a comma: `numeric(12,2)` carries one of its own, and V15
		   is the first key in the schema over such a column. Before that every type here was
		   one word, so the comma worked by accident rather than by design. */
		String[] types = ((String) row.get("column_types")).split(java.util.regex.Pattern.quote("|"));

		assertThat(types).hasSameSizeAs(columns);

		String declarations = IntStream.range(0, columns.length)
				.mapToObj(at -> "c" + at + " " + types[at])
				.collect(Collectors.joining(", "));
		String referring = IntStream.range(0, columns.length)
				.mapToObj(at -> "c" + at)
				.collect(Collectors.joining(", "));

		return "create table points_here (" + declarations
				+ ", foreign key (" + referring + ") references " + row.get("table_name")
				+ " (" + String.join(", ", columns) + "))";
	}

	/**
	 * Every index that no key brought with it has a line above.
	 *
	 * A unique key and a primary key each create an index of their own, and those
	 * are decisions already held by {@link #everyKeyInTheSchemaHasADecisionAboutDeferring()};
	 * {@code conindid} is how the catalogue says which index belongs to which key,
	 * so what is left over is exactly the indexes somebody wrote on purpose.
	 * Flyway's own table brings an index of its own and is left out with it.
	 */
	@Test
	void everyIndexNoKeyOwnsHasALineHere() {
		List<String> standalone = db
				.sql("""
						select cls.relname
						  from pg_class cls
						  join pg_index idx on idx.indexrelid = cls.oid
						  join pg_class tbl on tbl.oid = idx.indrelid
						  join pg_namespace nsp on nsp.oid = cls.relnamespace
						 where cls.relkind = 'i'
						   and nsp.nspname = current_schema()
						   and tbl.relname <> ?
						   and not exists (select 1 from pg_constraint con where con.conindid = cls.oid)
						 order by cls.relname
						""")
				.param(flywayTable())
				.query(String.class)
				.list();

		assertThat(standalone)
				.as("an index with no line in INDEXES, or a line in INDEXES with no index")
				.containsExactlyInAnyOrderElementsOf(INDEXES.stream().map(Index::name).toList());
	}

	/**
	 * And the one index there is does its job: the towns of a country are found
	 * through it and not by reading all forty seven thousand.
	 *
	 * The plan and not the line in {@code pg_indexes}, because an index nobody can
	 * use is the same as no index. Sequential scans are turned off for this
	 * transaction so the answer does not depend on when autovacuum last collected
	 * statistics; that changes which plan is cheapest, not which plans exist, so a
	 * dropped index still leaves PostgreSQL reading the whole table and this still
	 * fails.
	 */
	@Test
	void theTownsOfOneCountryAreFoundThroughTheIndex() {
		db.sql("set local enable_seqscan = off").update();

		Long serbia = db.sql("select id from country where code = 'RS'").query(Long.class).single();

		String plan = String.join("\n",
				db.sql("explain (costs off) select id from place where country_id = " + serbia)
						.query(String.class)
						.list());

		assertThat(plan).contains("place_country_idx");
	}
}
