package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * What the axis does, as opposed to what it refuses.
 *
 * AxisConstraintsTest owns the refusals, one row per constraint. This file owns
 * the sentences that no single constraint can carry, and every one of them is
 * here because reverting it would otherwise leave the suite green:
 *
 * <ul>
 * <li><b>O5.</b> A town is a table and a foreign key, and a typed town is text
 * with an empty key, so the country of an event is reachable either way.</li>
 * <li><b>O6.</b> Two runnings of one race share an explicit link and nothing
 * else, and deleting the parent empties the link instead of taking the
 * copy.</li>
 * <li><b>O7.</b> The address of an event is its identity, and its name is
 * not.</li>
 * <li><b>O10.</b> Which country a result was run in is a join and not a
 * column.</li>
 * <li><b>O11.</b> A result carries no state and no reason, because a refused
 * report never becomes one.</li>
 * <li><b>O1, the second half.</b> A member's deletion takes his results and
 * leaves a tombstone where a name was published, and no hard cascade may reach
 * anything that is meant to survive him.</li>
 * <li><b>ADL A12, 2c.</b> The day of the race is on the result, and it is the
 * race's day rather than a copy of it that has drifted.</li>
 * </ul>
 *
 * Four of them are asked of {@code information_schema} and {@code pg_constraint}
 * rather than of a list written here, which is what makes them complete: a
 * column added to any of the six tables fails whatever it is called, and a
 * deletion rule added anywhere in the schema fails wherever somebody puts it.
 */
class CompetitorEventRaceAndResultTest extends DatabaseTest {

	/* Two towns out of the codebook that are certainly in two different
	   countries, picked by country and then by the codebook's own order so the
	   answer cannot depend on which row a "limit 1" happened to land on. */
	private static final String A_TOWN_IN_SERBIA = "(select id from place where country_id ="
			+ " (select id from country where code = 'RS') order by rank limit 1)";
	private static final String A_TOWN_IN_CROATIA = "(select id from place where country_id ="
			+ " (select id from country where code = 'HR') order by rank limit 1)";
	/* A third country, and a third on purpose: a typed town in Serbia would be the
	   same country as the codebook town above, and counting distinct countries
	   would then give the same answer whether the typed one was reached or not. */
	private static final String A_THIRD_COUNTRY = "(select id from country where code = 'BA')";

	private static final String AN_INSTANT = "timestamptz '2027-04-04 09:00:00+00'";

	private int nextMember = 900;

	/**
	 * The six column lists, and they are the guard rather than the description.
	 *
	 * Complete by construction rather than by a list of forbidden names: a
	 * column added to any of these tables fails here whatever it is called. What
	 * that holds, table by table:
	 *
	 * <ul>
	 * <li>An event does not list its races. It did, in {@code raceIds}, the same
	 * link was written a second time on the race, and the two drifted apart on
	 * every race entered by hand (ADL A7, 06.08.2026). The entry asking for both
	 * to be written is still open in the decision log and would be read by
	 * whoever writes the first migration, so the refusal has to be measured and
	 * not stated.</li>
	 * <li>A result carries no country. That is O10: the country is a join
	 * through the race, the event, the town and the country, and a column would
	 * be a fourth copy on a row whose three others have already drifted in two
	 * hundred and twenty three places.</li>
	 * <li>A result carries no state and no reason. That is O11 landing here: the
	 * row that keeps them belongs to the verification queue, and a status column
	 * would be a second answer to a question the row's existence already
	 * answers.</li>
	 * <li>A member carries no team and no season he joined one. That is O3: team
	 * membership through the seasons is a table with a season from and a season
	 * to, and the two columns here are the shape it rejected.</li>
	 * <li>A member carries no name of a town beside a key to one, and neither
	 * does an event: exactly one of the two answers, which is O5.</li>
	 * </ul>
	 */
	@Test
	void theSixTablesCarryTheseColumnsAndNoOthers() {
		assertThat(columnsOf("competitor")).containsExactlyInAnyOrder("id", "member_number", "first_name",
				"last_name", "gender", "place_id", "city", "country_id", "first_season",
				"referral_code", "referred_by", "bio",
				"profile_hidden", "birthday_shown",
				/* AND NO BASIS OF A MEMBERSHIP. `membership_basis` stood here from V7 until V62
				   dropped it: the basis is a fact about a season and its one home is
				   `membership.basis` (PDL P8, 18.10.2026). */
				/* V8, the thirteen things registration collects. `birth_year` is here too and is no
				   longer written by anybody: it is generated from `birth_date`, so the date is the
				   fact and the year is a way of saying it. */
				"birth_date", "birth_year", "father_name", "address", "phone", "shirt_size",
				"health_statement_at", "photo_id",
				/* V106: the moment he asked to join the league's community on Viber, empty where he has not
				   (owner, PDL P36, 20.11.2026). */
				"viber_community_at");

		assertThat(columnsOf("btl_event")).containsExactlyInAnyOrder("id", "slug", "name", "date", "place_id",
				"city", "country_id", "kind", "featured", "description", "link", "copied_from",
				/* V134: when what a calendar in a phone shows of it last changed. */
				"changed_at",
				/* V137: when a training or a gathering starts; of a race it is on the race (owner, 26.12.2026). */
				"start_time");

		/* `season` is V19 and is generated from the day, for one reason: it is half of the
		   key that ties a league of one year to a race of that year, so the schema says the
		   rule instead of somebody remembering it. */
		assertThat(columnsOf("race")).containsExactlyInAnyOrder("id", "event_id", "name", "renamed", "date", "kind",
				"limit_seconds", "distance_km", "ascent_m", "descent_m", "category", "season",
				/* V137: when it starts and how long its course is open (owner, 26.12.2026). */
				"start_time", "cutoff_seconds");

		assertThat(columnsOf("result")).containsExactlyInAnyOrder("id", "competitor_id", "race_id", "race_date",
				"distance_km", "ascent_m", "descent_m", "seconds", "points", "category",
				/* V97: when and how the result came in, empty for the history. */
				"brought_at", "brought_by");

		/* V119: an announcement is for a race and no longer for an event (owner, 28.11.2026). */
		assertThat(columnsOf("attending")).containsExactlyInAnyOrder("id", "race_id", "competitor_id");

		assertThat(columnsOf("event_comment")).containsExactlyInAnyOrder("id", "event_id", "competitor_id", "who",
				"published_at", "rating_organisation", "rating_value", "rating_ambience", "body");
	}

	/**
	 * The category is the length, at every boundary PDL P5 draws.
	 *
	 * Recognised by the exact value with no tolerance: 42.2 is a marathon and
	 * 42.19 is a long race, 21.1 is a half and 21.09 is a short one. That is why
	 * the column is NUMERIC and not a floating point number, and the two rows
	 * either side of each boundary are what would fail the day somebody changes
	 * it.
	 *
	 * Generated and not written, so the length is the fact and the category is a
	 * way of saying it (ADL A31). Six races rather than one, because with a
	 * single row every answer would be the same answer and the case would say
	 * nothing about which distance produced it.
	 */
	/**
	 * The year a member was born is said by his date of birth, and cannot be
	 * written beside it.
	 *
	 * <p>V7 carried `birth_year` as a column of its own while registration collects
	 * the whole date, so one fact had two homes and they could drift. V8 made the
	 * date the fact and the year a way of saying it. Without this case that change
	 * has no guard at all: the column list two cases up says only that a column
	 * called `birth_year` exists, and it would go on saying that if the expression
	 * behind it were the constant 2000.
	 *
	 * <p>Both halves are here because either alone can be satisfied by the wrong
	 * schema. That the year answers correctly is satisfied by an ordinary column
	 * somebody happened to fill in right; that writing to it is refused is
	 * satisfied by a column that is generated from anything at all.
	 */
	@Test
	void theYearOfBirthIsSaidByTheDateAndNeverWrittenBesideIt() {
		long member = member("Rodjen", "Osamdesete", A_TOWN_IN_SERBIA + ", null, null");

		db.sql("update competitor set birth_date = date '1983-11-27' where id = " + member).update();

		assertThat(db.sql("select birth_year from competitor where id = " + member).query(Integer.class).single())
				.as("the year does not follow the date it is supposed to be read from")
				.isEqualTo(1983);

		assertThatThrownBy(() -> db.sql("update competitor set birth_year = 1999 where id = " + member).update())
				.as("the year can be written beside the date, so the two can disagree")
				.hasMessageContaining("birth_year");
	}

	@Test
	void theCategoryOfARaceIsItsLength() {
		long event = event("duzine-2027", A_TOWN_IN_SERBIA + ", null, null");

		race(event, "Kratka", "5.00");
		race(event, "Skoro pola", "21.09");
		race(event, "Pola", "21.10");
		race(event, "Duga", "21.11");
		race(event, "Skoro maraton", "42.19");
		race(event, "Maraton", "42.20");
		race(event, "Ultra", "42.21");

		assertThat(db.sql("select name || ' ' || category from race order by distance_km").query(String.class).list())
				.containsExactly("Kratka short", "Skoro pola short", "Pola half", "Duga long", "Skoro maraton long",
						"Maraton marathon", "Ultra ultra");
	}

	/**
	 * And the category of a result is the length that runner actually covered.
	 *
	 * Not read off the race, and that is the whole point on a race that fixes no
	 * length: a timed race carries the category of a distance nobody ran, so the
	 * result answers from what was covered
	 * (pages/event/reportedResult.ts). The race here is a timed one and carries
	 * the shortest category with a distance of zero, while the two results on it
	 * come out a marathon and an ultra - which is exactly the swap that would
	 * pass if the result read its category off the race.
	 */
	@Test
	void theCategoryOfAResultIsWhatThatRunnerCovered() {
		long event = event("vremenska-2027", A_TOWN_IN_SERBIA + ", null, null");
		long race = timedRace(event, "Dvadeset cetiri sata");

		result(member("Prvi", "Trkac", A_TOWN_IN_SERBIA + ", null, null"), race, "42.20");
		result(member("Drugi", "Trkac", A_TOWN_IN_SERBIA + ", null, null"), race, "80.00");

		assertThat(db.sql("select category from race where id = " + race).query(String.class).single())
				.isEqualTo("short");
		assertThat(db.sql("select category from result order by distance_km").query(String.class).list())
				.containsExactly("marathon", "ultra");
	}

	/**
	 * Which country a result was run in is a join, and it works through both
	 * kinds of town (O5, O10).
	 *
	 * The member below ran three races in three events: one in a town out of the
	 * codebook, one in another town out of the codebook in another country, and
	 * one in a town somebody typed because the codebook does not have it. Three
	 * countries, and each of the three arrives by a different road.
	 *
	 * Three things could make this pass while saying nothing, and each has been
	 * taken away. Reading only the town's country would give two, so the typed
	 * town is load bearing; reading only the row's own country would give one, so
	 * the codebook is; and a second member with one result is here so the answer
	 * cannot be "how many countries are there in the calendar".
	 */
	@Test
	void theCountryOfAResultIsAJoinThroughTheRaceTheEventAndTheTown() {
		long here = event("domaci-2027", A_TOWN_IN_SERBIA + ", null, null");
		long across = event("preko-2027", A_TOWN_IN_CROATIA + ", null, null");
		long typed = event("zaselak-2027", "null, 'Zaselak', " + A_THIRD_COUNTRY);

		long traveller = member("Putnik", "Trkac", A_TOWN_IN_SERBIA + ", null, null");
		long stayer = member("Domaci", "Trkac", A_TOWN_IN_SERBIA + ", null, null");

		result(traveller, race(here, "Prva", "10.00"), "10.00");
		result(traveller, race(across, "Druga", "10.00"), "10.00");
		result(traveller, race(typed, "Treca", "10.00"), "10.00");
		result(stayer, race(here, "Cetvrta", "10.00"), "10.00");

		assertThat(countriesRunIn(traveller)).isEqualTo(3);
		assertThat(countriesRunIn(stayer)).isEqualTo(1);
	}

	/**
	 * The day on a result is the day of its race, and it stays that way when the
	 * race moves.
	 *
	 * ADL A12, 2c, asks for an index over the member and the day of the race, so
	 * the day has to be on the result; the shipped data shows what happens when
	 * such a copy is written independently, with one hundred and sixty one of its
	 * two hundred and twenty three drifts in that one column. The reference is
	 * composite, so the database refuses a day that is not that race's, and moving
	 * the race rewrites the copy.
	 *
	 * The second race is the source that would otherwise answer for the first: a
	 * cascade that moved every result would pass a test that only looked at the
	 * one that was supposed to move.
	 */
	@Test
	void aResultCarriesItsRacesDayAndFollowsItWhenTheRaceMoves() {
		long event = event("pomeranje-2027", A_TOWN_IN_SERBIA + ", null, null");
		long moving = race(event, "Trka koja se pomera", "10.00");
		long staying = race(event, "Trka koja ostaje", "10.00");

		db.sql("update race set date = date '2027-04-10' where id = " + staying).update();

		long runner = member("Prvi", "Trkac", A_TOWN_IN_SERBIA + ", null, null");
		result(runner, moving, "10.00");
		result(runner, staying, "10.00");

		db.sql("update race set date = date '2027-06-06' where id = " + moving).update();

		assertThat(db.sql("select ra.name || ' ' || r.race_date from result r join race ra on ra.id = r.race_id"
				+ " order by ra.name").query(String.class).list())
				.containsExactly("Trka koja ostaje 2027-04-10", "Trka koja se pomera 2027-06-06");

		/* And the copy cannot be written by hand into something else, which is the
		   only way it could ever disagree with the race again. */
		assertThatThrownBy(() -> db.sql("update result set race_date = date '2027-07-07' where race_id = " + moving)
				.update())
				.hasMessageContaining("result_race_fk");
	}

	/**
	 * Deleting one running of a race empties the link on the next one and does
	 * not take it (O6).
	 *
	 * The link between two runnings is explicit and is the only thing that says
	 * they are the same race; the analysis asks in as many words that deleting the
	 * parent set the child's link to null rather than leave a reference into
	 * nothing. The second pair is here because a cascade that took every copy, or
	 * a rule that emptied every link, would pass a case with one pair in it.
	 */
	@Test
	void deletingOneRunningOfARaceEmptiesTheLinkOnTheNextAndDoesNotTakeIt() {
		long firstParent = event("stara-trka-2026", A_TOWN_IN_SERBIA + ", null, null");
		long secondParent = event("druga-stara-trka-2026", A_TOWN_IN_SERBIA + ", null, null");
		copy("nova-trka-2027", firstParent);
		copy("druga-nova-trka-2027", secondParent);

		db.sql("delete from btl_event where id = " + firstParent).update();

		assertThat(db.sql("select e.slug || ' ' || coalesce(p.slug, '-') from btl_event e"
				+ " left join btl_event p on p.id = e.copied_from order by e.slug").query(String.class).list())
				.containsExactly("druga-nova-trka-2027 druga-stara-trka-2026", "druga-stara-trka-2026 -",
						"nova-trka-2027 -");
	}

	/**
	 * Deleting a member takes his results and his intentions, and leaves the
	 * comment he published WITH HIS NAME TAKEN OUT OF IT.
	 *
	 * The owner, 11.08.2026, and two outcomes with no third: either the profile is
	 * hidden because the membership is not active, and everything is untouched; or
	 * the member goes for good, „obrisan zauvek sa svim svojim profilom i
	 * rezultatima, a na mestima gde se pominje bice ANONIMIZOVAN". So the results
	 * go, the stated intention goes with them because an intention of a member who
	 * no longer exists is nothing, and the comment STAYS - with neither his author
	 * nor his name.
	 *
	 * <b>The last clause is the correction of 25.09.2026 and it reverses what this
	 * case used to measure.</b> Until V33 the column kept the name it was published
	 * under, which is the sentence V7 wrote for a member who LEFT the league and
	 * which V13 copied for a message. Read across to a member who was DELETED it is
	 * the second half of the owner's own sentence going unkept, and PDL P23 says
	 * what that is worth: „Ako igde ostane zapis da je 000127 bio odredjena osoba,
	 * nista nije obrisano nego samo sakriveno." The replacement text is ADL A37's,
	 * chosen by the owner on 06.09.2026 with the brackets that tell a reader it is
	 * not a name.
	 *
	 * The member who stays is what makes each half a half: a cascade that took
	 * every result, or one that took none, would pass a case with one member in
	 * it. And his comment is read back beside the other, so a trigger that emptied
	 * every author cannot pass either. The member he brought is the third: the
	 * credit is already paid, and what must not remain is the pointer at a deleted
	 * person.
	 */
	@Test
	void deletingAMemberTakesHisResultsAndAnonymisesTheCommentHePublished() {
		long event = event("brisanje-2027", A_TOWN_IN_SERBIA + ", null, null");
		long race = race(event, "Trka", "10.00");

		long goes = member("Odlazi", "Trkac", A_TOWN_IN_SERBIA + ", null, null");
		long stays = member("Ostaje", "Trkac", A_TOWN_IN_SERBIA + ", null, null");
		long broughtByTheOneWhoGoes = member("Doveden", "Trkac", A_TOWN_IN_SERBIA + ", null, null", goes);
		long broughtByTheOneWhoStays = member("Drugi", "Doveden", A_TOWN_IN_SERBIA + ", null, null", stays);

		result(goes, race, "10.00");
		result(stays, race, "10.00");
		attend(race, goes);
		attend(race, stays);
		comment(event, goes, "Odlazi Trkac");
		comment(event, stays, "Ostaje Trkac");

		db.sql("delete from competitor where id = " + goes).update();

		assertThat(lastNamesOf("select c.first_name from result r join competitor c on c.id = r.competitor_id"))
				.containsExactly("Ostaje");
		assertThat(lastNamesOf("select c.first_name from attending a join competitor c on c.id = a.competitor_id"))
				.containsExactly("Ostaje");

		/* The comment outlives its author and what is left of him is not his name.
		   Both comments are read back, so a rule that took every comment, emptied
		   every author or rewrote every name cannot pass. The man's word, because
		   every member this fixture writes is one. */
		assertThat(db.sql("select who || ' ' || case when competitor_id is null then 'bez profila' else 'sa profilom'"
				+ " end from event_comment order by who").query(String.class).list())
				.containsExactly("<Obrisani član> bez profila", "Ostaje Trkac sa profilom");

		assertThat(referrerOf(broughtByTheOneWhoGoes)).isEqualTo("bez onoga ko ga je doveo");
		assertThat(referrerOf(broughtByTheOneWhoStays)).isEqualTo("Ostaje");
	}

	/**
	 * Deleting an event takes its races, the results run in them, the intentions
	 * to go and the comments about it.
	 *
	 * That is what the portal already does from two different screens, and it does
	 * it because a race deleted alone belongs to nothing and a result left behind
	 * points at an event that is gone. Unlike a member, an event is not personal
	 * data and is never deleted on request (A37), so nothing about it is a
	 * tombstone.
	 *
	 * The second event is what makes the counts mean anything: with one event the
	 * same four numbers would be the answer to "is the database empty".
	 */
	@Test
	void deletingAnEventTakesItsRacesResultsIntentionsAndComments() {
		long goes = event("odlazi-2027", A_TOWN_IN_SERBIA + ", null, null");
		long stays = event("ostaje-2027", A_TOWN_IN_SERBIA + ", null, null");
		long runner = member("Prvi", "Trkac", A_TOWN_IN_SERBIA + ", null, null");

		for (long event : List.of(goes, stays)) {
			long race = race(event, "Trka " + event, "10.00");

			result(runner, race, "10.00");
			attend(race, runner);
			comment(event, runner, "Prvi Trkac");
		}

		db.sql("delete from btl_event where id = " + goes).update();

		assertThat(slugsBehind("race", "event_id")).containsExactly("ostaje-2027");
		/* V119: the intention goes with its race, and the race with its event. */
		assertThat(db.sql("select e.slug from attending a join race ra on ra.id = a.race_id"
				+ " join btl_event e on e.id = ra.event_id order by e.slug").query(String.class).list())
				.containsExactly("ostaje-2027");
		assertThat(slugsBehind("event_comment", "event_id")).containsExactly("ostaje-2027");
		assertThat(db.sql("select e.slug from result r join race ra on ra.id = r.race_id"
				+ " join btl_event e on e.id = ra.event_id order by e.slug").query(String.class).list())
				.containsExactly("ostaje-2027");
	}

	/**
	 * A RESULT THAT GOES TAKES NOTHING ELSE WITH IT FROM A BADGE: the badge stays and its pointer is empty.
	 *
	 * <p>V91's {@code ducat_award_result_fk}. The result is deleted for real here, and both halves are
	 * read afterwards: the award is still there with its tier and its day, and only {@code result_id} is
	 * null. CASCADE would leave no award; RESTRICT would refuse the delete; and a second result that
	 * won nothing is left standing to show the delete did not reach it.
	 */
	@Test
	void aBadgeStaysWhenTheResultThatWonItGoes() {
		long member = member("Dukat", "Pobednik", A_TOWN_IN_SERBIA + ", null, null");
		long race = race(event("dukat-rezultat-2027", A_TOWN_IN_SERBIA + ", null, null"), "Dukat trka", "10.00");
		long other = race(event("dukat-drugi-2027", A_TOWN_IN_SERBIA + ", null, null"), "Druga trka", "5.00");
		result(member, race, "10.00");
		result(member, other, "5.00");
		long won = db.sql("select id from result where race_id = " + race).query(Long.class).single();
		long left = db.sql("select id from result where race_id = " + other).query(Long.class).single();

		db.sql("insert into ducat_award (competitor_id, ducat_id, kind, threshold, reached, period, season, month,"
				+ " tier, won_on, result_id) select " + member + ", id, 'totalKm', 1000, 1000, 'season', 2027, null,"
				+ " 2, date '2027-04-03', " + won + " from ducat where code = 'duk-sezonski-km'").update();
		db.sql("insert into ducat_award (competitor_id, ducat_id, kind, threshold, reached, period, season, month,"
				+ " tier, won_on, result_id) select " + member + ", id, 'totalKm', 125, 125, 'month', 2027, 4,"
				+ " 1, date '2027-04-03', " + left + " from ducat where code = 'duk-mesecni-km'").update();

		db.sql("delete from result where id = " + won).update();

		assertThat(db.sql("select count(*) from ducat_award where competitor_id = " + member)
				.query(Long.class).single())
				.as("the delete emptied competitor_id or took the badge: only result_id may be emptied")
				.isEqualTo(2L);

		assertThat(db.sql("select tier || ' ' || won_on || ' ' || coalesce(result_id::text, 'none') from ducat_award"
				+ " where threshold = 1000").query(String.class).list())
				.as("the badge did not stay standing with its tier and its day and an empty pointer")
				.containsExactly("2 2027-04-03 none");
		assertThat(db.sql("select result_id from ducat_award where threshold = 125").query(Long.class).single())
				.as("the delete reached a badge that another result won")
				.isEqualTo(left);

		db.sql("delete from competitor where id = " + member).update();

		assertThat(db.sql("select count(*) from ducat_award").query(Long.class).single())
				.as("deleting the member did not take his badges with him (the cascade of V15)")
				.isZero();
	}

	/**
	 * A BADGE CANNOT POINT AT THE RESULT OF ANOTHER MEMBER, and deleting its owner still deletes it.
	 *
	 * <p>V91's key is (result_id, competitor_id) onto (id, competitor_id). Member B's badge naming member
	 * A's result is refused by {@code ducat_award_result_fk}; the same badge with its own member's result
	 * goes in.
	 */
	@Test
	void aBadgeCannotNameAResultOfSomebodyElse() {
		long a = member("Prvi", "Vlasnik", A_TOWN_IN_SERBIA + ", null, null");
		long b = member("Drugi", "Vlasnik", A_TOWN_IN_SERBIA + ", null, null");
		long raceId = race(event("dukat-vlasnik-2027", A_TOWN_IN_SERBIA + ", null, null"), "Vlasnik trka", "10.00");
		result(a, raceId, "10.00");
		long aResult = db.sql("select id from result where competitor_id = " + a).query(Long.class).single();
		String award = "insert into ducat_award (competitor_id, ducat_id, kind, threshold, reached, period, season,"
				+ " month, tier, won_on, result_id) select %d, id, 'totalKm', 1000, 1000, 'season', 2027, null, 2,"
				+ " date '2027-04-03', " + aResult + " from ducat where code = 'duk-sezonski-km'";

		assertThat(db.sql(award.formatted(a)).update())
				.as("a badge naming its own member's result was refused")
				.isOne();
		assertThatThrownBy(() -> db.sql(award.formatted(b)).update())
				.as("a badge of one member named the result of another")
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining("ducat_award_result_fk");
	}

	/**
	 * Every rule in the schema about what a deletion takes with it is named here.
	 *
	 * This is the second half of O1 held as a measurement, and it is over the
	 * WHOLE schema rather than over the six tables of this migration, because the
	 * table it is really about does not exist yet. A frozen season is a snapshot
	 * with hard coded values and a member's name written into it as text (A37),
	 * and the one thing that must never happen to it is a cascade arriving from a
	 * member who has been deleted. Until it is written, the only honest guard is
	 * this: a deletion rule added anywhere in the schema fails here, and somebody
	 * has to say out loud what it does.
	 *
	 * Read out of the catalogue and not remembered, so the list cannot quietly
	 * lose an entry either.
	 */
	@Test
	void everyDeletionRuleInTheSchemaIsNamed() {
		List<String> rules = db
				.sql("select rel.relname || '.' || con.conname || ' ' || case con.confdeltype"
						+ " when 'a' then 'no action' when 'r' then 'restrict' when 'c' then 'cascade'"
						+ " when 'n' then 'set null' when 'd' then 'set default' end"
						+ " from pg_constraint con"
						+ " join pg_class rel on rel.oid = con.conrelid"
						+ " join pg_namespace ns on ns.oid = rel.relnamespace"
						+ " where ns.nspname = current_schema() and con.contype = 'f'"
						+ " order by rel.relname, con.conname")
				.query(String.class)
				.list();

		assertThat(rules).containsExactly(
				/* V23, and it is the one RESTRICT on this whole list that guards a PERSON rather
				   than a codebook. „Baza odbija brisanje clana dok se njegov nalog ne resi."
				   (owner, 14.09.2026). All three answers passed the suite, so it was a question
				   about meaning and went to him with the cost of each: CASCADE would take the
				   ADMINISTRATIVE account of a moderator who also races on the day his competitor
				   record goes, and SET NULL would leave his first name, his last name and his
				   address alive on a row nothing distinguishes from a moderator who never raced -
				   against „na mestima gde se pominje bice anonimizovan" (11.08.2026, ADL A12).
				   The price he bought: deleting a member is always two steps, and the database is
				   what makes the first one impossible to forget. */
				"account.account_competitor_fk restrict",
				// V6, and its cascade is the one place a link may not outlive its account
				"account.account_role_fk no action",
				/* V18. Sesija i pravo idu SA nalogom, jer bez naloga ne znace nista; ali pravo
				   dato nalogu NE ide sa samim pravom, jer bi inace brisanje jednog reda matrice
				   tiho uklonilo tudju dozvolu, i zato je jedini RESTRICT ovde. */
				"account_admin_right.account_admin_right_account_fk cascade",
				"account_admin_right.account_admin_right_right_fk restrict",
				"account_session.account_session_account_fk cascade",
				// mine: an intention is nothing once either end of it is gone
				"attending.attending_competitor_fk cascade",
				// V119: the race, which goes with its event, for the same reason
				"attending.attending_race_fk cascade",
				/* V38, UNTIL V79. The book of balance goes with the member it is about: a liability of the
				   association towards somebody who is gone is not a liability, which is the direction
				   `membership_competitor_fk` takes for the same reason. But the CREDIT survives the
				   person it was earned FOR - V7's own sentence about `competitor.referred_by`, „the
				   credit survives" - because somebody who brought in a member who later left did the
				   thing he was paid for. And the account that wrote a line may go while the line still
				   says who wrote it, which is why `recorded_by_name` is frozen beside the key, exactly
				   as `payment_recorded_by_fk` already does it.
				   TWO RULES HAD TO GIVE WAY FOR THE SET NULL TO BE POSSIBLE AT ALL, and both were found
				   by a case rather than in production: a trigger refusing every `update` made the
				   cascade itself fail, and a check demanding that a reward always name somebody made it
				   fail one layer further down. See V38 and `BalanceConstraintsTest`. */
				/* V79 (PDL, 29.10.2026, „Brisanje profila više ne sme da briše uplate, članstva ni
				   balans: ostaju bez imena"): the book no longer goes with the member. It stays, and
				   only the pointer at him empties, so the same direction as the credit beside it. */
				"balance_entry.balance_entry_competitor_fk set null",
				"balance_entry.balance_entry_recorded_by_fk set null",
				"balance_entry.balance_entry_referred_fk set null",
				/* V126: the line a surplus came from (owner, 20.12.2026, „Jedan bankovni prenos daje najviše jedan višak”).
				   No route deletes a line or a statement, so nothing is said for it: a deletion that would take the line of
				   a surplus away is refused rather than taking the one-surplus rule with it. */
				"balance_entry.balance_entry_statement_line_fk no action",
				"balance_promise.balance_promise_competitor_fk cascade",
				/* V74. The account that took a statement may go and its name stays (PDL P23); a statement's
				   lines go with it; and a cancelled payment leaves its line, which then waits again. */
				"bank_statement.bank_statement_loaded_by_fk set null",
				"bank_statement_line.bank_statement_line_credited_by_fk set null",
				"bank_statement_line.bank_statement_line_payment_fk set null",
				"bank_statement_line.bank_statement_line_set_aside_by_fk set null",
				"bank_statement_line.bank_statement_line_statement_fk cascade",
				"bank_statement_line_unbound.bank_statement_line_unbound_by_fk set null",
				"bank_statement_line_unbound.bank_statement_line_unbound_competitor_fk set null",
				"bank_statement_line_unbound.bank_statement_line_unbound_line_fk cascade",
				// O6: the next running of the race stays, its link empties
				"btl_event.btl_event_copied_from_fk set null",
				/* A codebook never disappears under a row that names it, and RESTRICT
				   says so where NO ACTION was only the default nobody had changed.
				   Both refuse the same DELETE today; RESTRICT is the one that cannot
				   be put off, which is what lets a delta's header say the deferral
				   at the top of it does not reach these four
				   (generate_reference_migrations.py, DeltaMigrationAppliesTest). Set
				   on 09.09.2026: `place.place_country_fk` below is V3's and stays as
				   it is, because a merged migration is not rewritten (ADL A2). */
				"btl_event.btl_event_country_fk restrict",
				"btl_event.btl_event_place_fk restrict",
				/* V134. The calendar in his phone is his alone and goes with him. What it was told of a deleted event has
				   no key at all, and its trigger takes it away (the head of V134). */
				"calendar_address.calendar_address_competitor_fk cascade",
				/* V81. The category a member wants is part of his profile and no bookkeeping, so it
				   goes with him; V79 keeps only the rows of money. The frozen category of a season
				   stays in `season_competitor.category`, which loses only its pointer. */
				"category_wish.category_wish_competitor_fk cascade",
				/* V30. A waiting comment goes with the event it was written about (V10's own
				   sentence, applied one table over) and with its member, the same as a waiting
				   result (PDL P21) and unlike a PUBLISHED comment, which V7 tombstones instead:
				   this row is what a comment is BEFORE it exists, so nothing about it survives
				   being decided at all. */
				"comment_submission.comment_submission_competitor_fk cascade",
				"comment_submission.comment_submission_event_fk cascade",
				"competitor.competitor_country_fk restrict",
				/* V8: a photograph may be taken away without taking the member, which is what
				   moderation does when it refuses a picture. The other direction is not a rule
				   here at all - deleting a member leaves the row in `photo` behind, and the file
				   on disk with it, which is the one thing this list cannot say and step six will
				   have to. */
				"competitor.competitor_photo_fk set null",
				"competitor.competitor_place_fk restrict",
				// the credit is paid; the pointer at a deleted person is what goes
				"competitor.competitor_referred_by_fk set null",
				/* V8, and both are CASCADE for the same reason: neither is a fact about the
				   league, both are the register of members, and the register keeps nothing about
				   somebody who is no longer in it. */
				"competitor_document.competitor_document_competitor_fk cascade",
				/* V146. A note about him goes with him (owner, 27.12.2026: the draft of the front page of the administration);
				   whoever wrote or changed it may go and the names stay. */
				"competitor_note.competitor_note_competitor_fk cascade",
				"competitor_note.competitor_note_edited_by_fk set null",
				"competitor_note.competitor_note_written_by_fk set null",
				/* V15. Vrsta velicine je sifarnik pa RESTRICT, kao i svaki drugi. Priznanje ide sa
				   clanom, ali definicija NE odlazi dok je neko ima: sta je osvojeno ostaje osvojeno,
				   pa prepisivanje spiska znacaka ne sme tiho da odnese tudja priznanja. */
				/* V150. A course is of its race and its points are of the course. */
				"course.course_race_fk cascade",
				"course_point.course_point_course_fk cascade",
				"ducat.ducat_kind_fk restrict",
				"ducat_award.ducat_award_competitor_fk cascade",
				"ducat_award.ducat_award_ducat_fk restrict",
				"ducat_award.ducat_award_kind_fk restrict",
				/* V91. The result that won the badge. SET NULL: CASCADE would take the badge of a frozen
				   season with the result, and that one stays (PDL: "Dukat se oduzima kad se njegov rezultat
				   obriše ili ispravi ispod uslova, osim mesečnog i sezonskog dukata zamrznute sezone");
				   RESTRICT would stop a result being deleted, which happens in several places. Which
				   badges are taken away is decided by the reconciliation, not by the database. */
				"ducat_award.ducat_award_result_fk set null",
				/* V132. A request to move the address goes with the account that made it. */
				"email_change_token.email_change_token_account_fk cascade",
				"email_verification_token.email_verification_token_account_fk cascade",
				// the comment outlives its author and keeps his name as text
				"event_comment.event_comment_competitor_fk set null",
				"event_comment.event_comment_event_fk cascade",
				/* V150. A map is of its event, a picture of it of the map and of the course it shows, and it empties when
				   its photo goes, as every other holder does. */
				"event_map.event_map_event_fk cascade",
				"event_map_picture.event_map_picture_course_fk cascade",
				"event_map_picture.event_map_picture_map_fk cascade",
				"event_map_picture.event_map_picture_photo_fk set null",
				/* V139. The calendar on a member's Google account, what stands in it and a start he has not come back
				   from are his alone and go with him; what Google is still to be told of it names nobody by a key. */
				"google_calendar.google_calendar_competitor_fk cascade",
				"google_calendar_entry.google_calendar_entry_calendar_fk cascade",
				"google_calendar_start.google_calendar_start_competitor_fk cascade",
				/* V13. Sanduce ide sa onim kome je pisano i sa pitanjem o kom pita, a ime
				   posiljaoca se PRAZNI: poruka prezivi svog posiljaoca isto kao komentar (V7) i
				   odluka (V9), jer clan sme da trazi brisanje naloga a tudji sanducici se time ne
				   prepravljaju. */
				/* V19 i V20. Spisak trka koje liga broji ide sa obe strane, jer nijedna od njih
				   nije cinjenica o toj vezi: brisanje trke ne sme da ostavi ligu koja je broji,
				   a brisanje lige ne sme da ostavi red koji je imenuje. Imenovanog administratora
				   nema od V19 ("NE POSTOJI ADMINISTRATOR PROPRATNE LIGE"), pa ni kljuca koji bi
				   se praznio; a `league_event` od V20 nema uopste, jer liga broji trke. */
				/* V108. A league's mark empties when its picture goes, as a team's does (`team_logo_fk`):
				   a league with no mark is an ordinary league, drawn with its initials. */
				"league.league_logo_fk set null",
				"league_race.league_race_league_fk cascade",
				"league_race.league_race_race_fk cascade",
				/* V128. A letter that went is a fact about an account and nothing once the account is gone. */
				"letter_sent.letter_sent_account_fk cascade",
				/* V159. The shirt of a season is a fact about him and goes with him; whoever wrote it down may go and
				   the name it was written under stays, as V35 and V63 have it. */
				"member_shirt.member_shirt_competitor_fk cascade",
				"member_shirt.member_shirt_given_by_fk set null",
				"member_shirt.member_shirt_ordered_by_fk set null",
				/* V22, AND ITS FIRST HALF HELD UNTIL V79. A membership is a fact ABOUT a member and
				   means nothing without him, the same as his payment and his team membership, so both
				   keys CASCADE - until the owner decided on 29.10.2026 that the bookkeeping outlives
				   the member, so the membership and the payment now stay without him. The receipt
				   one does as well, and that is not a preference: deleting a member takes his
				   payments and his memberships in the same statement, so a RESTRICT towards the
				   payment would make that delete succeed or fail depending on which of the two
				   cascades PostgreSQL walked first. By the owner's decision of 18.10.2026 a cancelled
				   payment is deleted as well (PDL P8, „zapis o uplati se BRIŠE”; V64 took the state
				   `reversed` away), and the same CASCADE is what takes its membership with it, so the
				   two go together or not at all.
				   What survives a deleted member is the frozen season (and since V79 his money),
				   and it survives WITHOUT him: those four keys are `set null` below and the trigger of V17 empties the
				   name beside them (FrozenSeasonConstraintsTest). */
				/* And the line in the book that paid for a season goes with the season, for the reason
				   V22 gives about the receipt: evidence and the membership it evidences go together or
				   not at all. */
				"membership.membership_balance_entry_fk cascade",
				/* V79: the membership stays without its member, for the reason the book does. */
				"membership.membership_competitor_fk set null",
				/* V35. The account that entered an exemption EMPTIES and the name it was entered
				   under stays, which is the same sentence V9 wrote for a decision and V16 for a
				   receipt: a moderator has the same right to have his account deleted as anybody
				   else (PDL P23), and the exemption stays given. */
				"membership.membership_decided_by_fk set null",
				"membership.membership_payment_fk cascade",
				/* V79. The triple above is not checked once the member is forgotten, so the receipt
				   alone keeps V22's rule for the row he leaves behind: it goes with its payment. */
				"membership.membership_payment_id_fk cascade",
				/* V63, UNTIL V79. The trail of a change on a member's row goes with the member, the direction his
				   seasons and his book take (PDL P23); the account that did it may go and the name it was
				   done under stays, the same sentence V35 wrote for an exemption. */
				/* V79: and the trail stays as well, without him. */
				"membership_change.membership_change_competitor_fk set null",
				"membership_change.membership_change_decided_by_fk set null",
				"message.message_from_fk set null",
				"message.message_pair_invite_fk cascade",
				"message.message_team_invitation_fk cascade",
				"message.message_to_fk cascade",
				"message_read.message_read_competitor_fk cascade",
				"message_read.message_read_message_fk cascade",
				/* V129. A version of a written page is kept for good and an account is not (owner, 23.12.2026: every
				   published version is kept), so the key goes to null and the name written beside it stays; the draft
				   belongs to the page and not to whoever saved it last. Nothing else here is ever deleted under what
				   stands on it. */
				"page_draft.page_draft_based_on_fk restrict",
				"page_draft.page_draft_page_fk restrict",
				"page_draft.page_draft_saved_by_fk set null",
				/* V131. The characters stay spent when whoever asked for them is gone. */
				"page_translation_request.page_translation_request_account_fk set null",
				"page_version.page_version_page_fk restrict",
				"page_version.page_version_published_by_fk set null",
				"page_version.page_version_withdrawn_by_fk set null",
				"page_version_section.page_version_section_version_fk restrict",
				"page_version_section_translation.page_version_section_translation_section_fk restrict",
				"page_version_translation.page_version_translation_version_fk restrict",
				/* V12. Pitanje ide sa onim ko pita i sa onim koga pita. */
				"pair_invite.pair_invite_from_fk cascade",
				"pair_invite.pair_invite_to_fk cascade",
				"parental_consent.parental_consent_competitor_fk cascade",
				/* V16. Uplata je isla sa osobom do V79, a od tada ostaje bez nje; red cenovnika koji imenuje ne sme da ode dok je tu,
				   a nalog blagajnika se PRAZNI i ime ostaje - isto kao odluka u V9. */
				/* V18. Link za lozinku ide sa nalogom iz istog razloga kao sesija. */
				"password_reset_token.password_reset_token_account_fk cascade",
				/* V79: the payment no longer goes with its member; it stays, without him and without
				   the reference that carried his number. */
				"payment.payment_cancelled_by_change_fk restrict",
				"payment.payment_competitor_fk set null",
				"payment.payment_price_row_fk restrict",
				"payment.payment_recorded_by_fk set null",
				"place.place_country_fk no action",
				/* V130. A change of the price list stays when the account that made it goes, under the name written beside
				   the key; the row it is about is a row of a codebook and is never deleted. */
				"price_change.price_change_changed_by_fk set null",
				"price_change.price_change_price_row_fk restrict",
				"race.race_event_fk cascade",
				// PDL P21: deleting a member takes his results with him
				/* V12, i to su dva kljuca koja nose vise od brisanja: idu na (id, gender), pa
				   sema sama odbija par koji nije mesovit. */
				"racing_pair.racing_pair_man_fk cascade",
				"racing_pair.racing_pair_woman_fk cascade",
				"result.result_competitor_fk cascade",
				"result.result_race_fk cascade",
				/* V10, and the run that is waiting obeys the same two sentences the finished one
				   does: it goes with its member (PDL P21) and it goes with its race. The two
				   codebooks RESTRICT exactly as they do from `competitor` and `btl_event`, which is
				   what stops a delta dropping a town a waiting run names. */
				/* V32, and it is the same sentence V10 wrote for `verification`: a correction of a
				   result that is gone is a correction of nothing. Reachable on purpose - PDL,
				   owner, 27.08.2026, lets the member delete the very result he is correcting - and
				   the cascade carries on through `verification_result_submission_fk`, so no queue
				   item is left pointing at a run nobody can see. */
				"result_submission.result_submission_amends_fk cascade",
				"result_submission.result_submission_competitor_fk cascade",
				"result_submission.result_submission_country_fk restrict",
				/* V66. An event deleted while a member's run waits on it does not take the run: the run
				   names no event any more, the shape of every run sent before V66, and the moderator
				   chooses one for it (ResultSubmissionConstraintsTest measures it). */
				"result_submission.result_submission_event_fk set null",
				"result_submission.result_submission_place_fk restrict",
				"result_submission.result_submission_race_fk cascade",
				/* V30 gave a reported change of term the identical pair, cascade off both the
				   event it was about and the member who sent it - the same two reasons the
				   comment submission above carries, applied one table over. PDL P10a,
				   22.09.2026 took the table away with the tab it served (V31), so neither key
				   is here to name any more. */
				/* V11, i svaki od njih kaze nesto drugo o tome sta je tim. Sastav i predlozi idu sa
				   timom i sa clanom; oba sifarnika RESTRICT, kao svuda; a znak i imenovani
				   administrator se PRAZNE, jer slika sme da se obrise a administrator sme da trazi
				   brisanje naloga (PDL P23) - i ni u jednom od ta dva slucaja tim ne nestaje. */
				/* V17. Sve cetiri PRAZNE pokazivac i ostavljaju red: zamrznuta sezona je istorija i
				   ne brise se nikad (P13). Ime tima i lige ostaje jer nisu osobe; ime clana
				   uklanja OKIDAC, jer strani kljuc ume da isprazni pokazivac a ne i drugu kolonu. */
				/* V84. Every pointer to a member, a race, an event, a league or a pair EMPTIES and leaves
				   the frozen row, for V17's reason; the name goes by the trigger of V84 and the job that
				   deletes after five years empties the pointer first and keeps the name (ADL,
				   05.11.2026). Only what hangs off a frozen row of the snapshot itself goes with it. */
				"season_award.season_award_competitor_fk set null",
				"season_board.season_board_competitor_fk set null",
				"season_board.season_board_race_fk set null",
				"season_competitor.season_competitor_fk set null",
				/* V136. The months of a member go only with his frozen row, which nothing deletes. */
				"season_competitor_month.season_competitor_month_standing_fk cascade",
				"season_league_cell.season_league_cell_column_fk cascade",
				"season_league_cell.season_league_cell_standing_fk cascade",
				"season_league_column.season_league_column_event_fk set null",
				"season_league_column.season_league_column_league_fk set null",
				"season_league_standing.season_league_standing_competitor_fk set null",
				"season_league_standing.season_league_standing_league_fk set null",
				"season_pair.season_pair_fk set null",
				"season_pair_half.season_pair_half_competitor_fk set null",
				"season_pair_half.season_pair_half_pair_fk cascade",
				/* V83. What a member held in a frozen season goes with him: a deleted member has no
				   category to work out, and V79 keeps only the rows of money. The season it was frozen
				   in is never deleted while points of it stand. */
				"season_points_at_freeze.season_points_at_freeze_competitor_fk cascade",
				"season_points_at_freeze.season_points_at_freeze_season_fk restrict",
				"season_team.season_team_fk set null",
				/* V85. The ring of a frozen team goes only with the team's frozen row, which nothing deletes. */
				"season_team_length.season_team_length_team_fk cascade",
				"season_team_member.season_team_member_competitor_fk set null",
				"season_team_member.season_team_member_team_fk cascade",
				/* V103. What Facebook was last asked about a profile carries his name in the address, and goes with him. */
				"shared_card.shared_card_member_fk cascade",
				/* V160. The administrator who took the file goes, and the name he took it under stays. */
				"shirt_file.shirt_file_taken_by_fk set null",
				/* V111. A sponsor's logo empties when its picture goes, as a league's mark does (`league_logo_fk`): a
				   sponsor with no logo is a row the administration still has, and the front page leaves it out. */
				"sponsor.sponsor_logo_fk set null",
				/* V123. A cut of a sponsor's logo goes with its sponsor, and empties when its picture goes, as the logo
				   does: a place with no cut of its own draws the original. */
				"sponsor_logo_cut.sponsor_logo_cut_photo_fk set null",
				"sponsor_logo_cut.sponsor_logo_cut_sponsor_fk cascade",
				/* V24. Both CASCADE: nothing writes to this table yet (no page uses `includes`
				   today), and a page that takes another in, or is taken in, is not a person -
				   deleting either side of the relation is the administrator deleting a page,
				   which is PDL P28a, 06.08.2026, „Podaci drže sedam stavki" (Statične strane
				   among them) plus PDL P28a, 30.07.2026, „Svaki red u entitetima ima dugme za
				   brisanje", reaching a row that only ever names two pages. */
				"static_page_include.static_page_include_included_fk cascade",
				"static_page_include.static_page_include_page_fk cascade",
				// V24. A page's own blocks go with it; nothing keeps a section past its page.
				"static_page_section.static_page_section_page_fk cascade",
				/* V37. Both CASCADE, the same direction static_page_section_page_fk takes one
				   line up: a translation of a page, or of a block, that has been deleted is not
				   a record that stops an administrator from deleting it. The Serbian is what
				   binds (PDL P18) and it goes with the page; a translation of text that no
				   longer exists is text with nothing to translate. */
				"static_page_section_translation.static_page_section_translation_section_fk cascade",
				"static_page_translation.static_page_translation_page_fk cascade",
				"team.team_admin_fk set null",
				"team.team_country_fk restrict",
				/* V125. A founder whose record is deleted leaves the team standing, naming no founder, as the seat does. */
				"team.team_founder_fk set null",
				"team.team_logo_fk set null",
				"team.team_place_fk restrict",
				/* V12. Trazenje i pozivanje idu i sa clanom i sa timom. */
				"team_application.team_application_competitor_fk cascade",
				"team_application.team_application_team_fk cascade",
				"team_invitation.team_invitation_competitor_fk cascade",
				"team_invitation.team_invitation_team_fk cascade",
				"team_membership.team_membership_competitor_fk cascade",
				"team_membership.team_membership_team_fk cascade",
				"team_proposal.team_proposal_competitor_fk cascade",
				"team_proposal.team_proposal_country_fk restrict",
				"team_proposal.team_proposal_logo_fk set null",
				"team_proposal.team_proposal_place_fk restrict",
				"team_proposal.team_proposal_team_fk cascade",
				/* V113 AND V115, in the order the catalogue gives them. A translation of an event, and the stamp of when it
				   was sent, go with the event: they are copies of words nobody can read any more. V115 gave every other
				   kind of thing a translation belongs to the same rule: the biography of a member goes with the member,
				   which the privacy policy promises, and the rest are copies of words nobody can read any more. */
				"text_translation.text_translation_competitor_fk cascade",
				"text_translation.text_translation_ducat_fk cascade",
				"text_translation.text_translation_event_comment_fk cascade",
				"text_translation.text_translation_event_fk cascade",
				"text_translation.text_translation_league_fk cascade",
				"text_translation.text_translation_price_row_fk restrict",
				"text_translation.text_translation_team_fk cascade",
				"text_translation_asked.text_translation_asked_competitor_fk cascade",
				"text_translation_asked.text_translation_asked_event_comment_fk cascade",
				"text_translation_asked.text_translation_asked_event_fk cascade",
				"text_translation_asked.text_translation_asked_league_fk cascade",
				"text_translation_asked.text_translation_asked_price_row_fk restrict",
				"text_translation_asked.text_translation_asked_team_fk cascade",
				"typed_town_position.typed_town_position_country_fk restrict",
				/* V9, and each of the four says something different about what a queue row is.
				   The member's rows go with him, as his results do (owner, 11.09.2026, ADL A42).
				   The moderator's name empties rather than taking the decision with it, because the
				   decision was made and stays made. The photograph empties for the same reason and
				   because a decided row may not hold one at all. And the tab itself RESTRICTS: a
				   right cannot be taken away while rows are still filed under it. */
				/* V30, no different from V10's own fifth key below: a decision about a
				   comment submission that is gone is a decision about nothing. */
				"verification.verification_comment_submission_fk cascade",
				"verification.verification_competitor_fk cascade",
				"verification.verification_decided_by_fk set null",
				"verification.verification_photo_fk set null",
				"verification.verification_queue_fk restrict",
				/* And V10's fifth: a decision about a run that is gone is a decision about
				   nothing, so it goes with it. */
				"verification.verification_result_submission_fk cascade",
				/* V30's other pointer carried the same sentence once more,
				   `verification_schedule_proposal_fk cascade`, until PDL P10a, 22.09.2026 took
				   it away with the column it stood on (V31). */
				/* I sesti kljuc reda za verifikaciju, iz istog razloga kao peti: predlog koga nema
				   je predlog ni o cemu. */
				/* And V112's, which sorts before it: a team's logo that waits for a team that is gone is a decision about
				   nothing, so it goes with the team, and the picture it held goes by V54's rule. */
				"verification.verification_team_fk cascade",
				"verification.verification_team_proposal_fk cascade",
				/* A HOLD IS SOMEBODY READING SOMETHING RIGHT NOW, so it goes when either end
				   of it goes. This is where it differs from the DECISION one column over,
				   which survives its moderator and keeps his name: a hold is worth nothing
				   once its holder is gone, and an item nobody can free is the exact failure
				   the owner refused when he chose expiry over explicit release (18.09.2026). */
				"verification_lock.verification_lock_account_fk cascade",
				"verification_lock.verification_lock_verification_fk cascade");
	}

	/**
	 * The unique key over a race and its day exists to be a target, and it is the
	 * one constraint in this migration that no row can break.
	 *
	 * Over (id, date) where id is already the key, so any row that broke the pair
	 * would break the key first. What it does is let the result name its race and
	 * its day in one reference, which is what keeps the day from being a copy that
	 * can drift. Dropping it therefore looks harmless and is not, and this is the
	 * mutation that says so.
	 *
	 * The reference is put back first, so that a statement which simply does not
	 * work cannot pass for a statement the missing key refused.
	 */
	@Test
	void theKeyOverARaceAndItsDayIsWhatTheResultsReferenceNeeds() {
		db.sql("alter table result drop constraint result_race_fk").update();
		db.sql(addTheReference()).update();

		db.sql("alter table result drop constraint result_race_fk").update();
		/* And the second key standing on the same index, which V10 added: a waiting run points
		   at (id, date) for the same reason a finished one does. PostgreSQL refuses to drop an
		   index another key depends on, so without this line the case fails on the DROP rather
		   than on what it is about. That refusal is itself the fact: the key below is now load
		   bearing for two tables and not one. */
		db.sql("alter table result_submission drop constraint result_submission_race_fk").update();
		db.sql("alter table race drop constraint race_day_unique").update();

		/* The stack rather than the message: Spring words a statement the database
		   would not take as bad grammar and puts what PostgreSQL actually said
		   underneath, and what PostgreSQL said is the whole of the point. */
		assertThatThrownBy(() -> db.sql(addTheReference()).update())
				.hasStackTraceContaining("no unique constraint matching given keys for referenced table \"race\"");
	}

	private static String addTheReference() {
		return "alter table result add constraint result_race_fk foreign key (race_id, race_date)"
				+ " references race (id, date) on update cascade on delete cascade";
	}

	/**
	 * The schema chooses one default and it is the one O17 wrote.
	 *
	 * A member shows nothing of his birthday unless he chooses otherwise, which is
	 * what section 3 of the published privacy policy already
	 * says, so the column carries it. Nothing else here does: a default nobody
	 * wrote down is a decision taken quietly, in a file that cannot be edited once
	 * it is merged.
	 *
	 * The generated keys are the other direction, so a query answering "no
	 * default" to everything cannot pass for a schema that has one.
	 */
	@Test
	void theOnlyDefaultInTheSchemaIsTheOneThePrivacyDecisionWrote() {
		List<String> withDefaults = db
				.sql("select table_name || '.' || column_name from information_schema.columns"
						+ " where table_schema = current_schema() and column_default is not null"
						+ " and table_name = any (array['competitor', 'btl_event', 'race', 'result', 'attending',"
						+ " 'event_comment']) order by table_name, column_name")
				.query(String.class)
				.list();

		/* V137: `race.cutoff_seconds` is nought where nobody named it, because the server that ran before the column
		   writes a race without knowing of it, and goes on doing so after a way back. */
		/* V134: `btl_event.changed_at` carries the moment it was written, and no route says it. */
		assertThat(withDefaults).containsExactly("attending.id", "btl_event.changed_at", "btl_event.id",
				"competitor.birthday_shown", "competitor.id", "event_comment.id", "race.cutoff_seconds", "race.id", "result.id");

		assertThat(db.sql("select column_default from information_schema.columns where table_schema ="
				+ " current_schema() and table_name = 'competitor' and column_name = 'birthday_shown'")
				.query(String.class).single())
				.startsWith("'none'");
	}

	/**
	 * The names on a member sort by the Serbian Latin alphabet (O21).
	 *
	 * The same pair ConventionsTest uses on the codebooks, and here because the
	 * collation has to be written on each column that holds a name: a surname
	 * column left without it would sort by whatever the database was created
	 * with, and under both the ICU root and libc en_US these two come out the
	 * other way round.
	 */
	@Test
	void theNamesOfAMemberSortBySerbianLatin() {
		member("Cvetko", "Cvetkovic", A_TOWN_IN_SERBIA + ", null, null");
		member("Čedomir", "Čačanin", A_TOWN_IN_SERBIA + ", null, null");

		/* Both columns, and both pairs come out the other way round under the ICU
		   root and under libc en_US: there the caron is an accent, the two words
		   are one letter at the primary level, and what decides is the letter
		   after it. */
		assertThat(db.sql("select last_name from competitor order by last_name").query(String.class).list())
				.containsExactly("Cvetkovic", "Čačanin");
		assertThat(db.sql("select first_name from competitor order by first_name").query(String.class).list())
				.containsExactly("Cvetko", "Čedomir");
	}

	private long member(String firstName, String lastName, String town) {
		return member(firstName, lastName, town, null);
	}

	private long member(String firstName, String lastName, String town, Long referredBy) {
		int number = nextMember++;
		return db
				.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values ('000" + number
						+ "', '" + firstName + "', '" + lastName + "', 'M', date '1990-05-05', " + town
						+ ", 2027, '0000000000000" + number + "', "
						+ (referredBy == null ? "null" : referredBy) + ", '', false, 'none', "
						+ "'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.query(Long.class)
				.single();
	}

	private long event(String slug, String town) {
		return db
				.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured,"
						+ " description, link, copied_from) values ('" + slug + "', 'Dogadjaj " + slug
						+ "', date '2027-04-03', " + town + ", 'race', false, '', '', null) returning id")
				.query(Long.class)
				.single();
	}

	private void copy(String slug, long parent) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
				+ " link, copied_from) values ('" + slug + "', 'Dogadjaj " + slug + "', date '2027-04-03', "
				+ A_TOWN_IN_SERBIA + ", null, null, 'race', false, '', '', " + parent + ")").update();
	}

	private long race(long event, String name, String distanceKm) {
		return db
				.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (" + event + ", '" + name + "', false, date '2027-04-03', 'length',"
						+ " 0, " + distanceKm + ", 100, 100) returning id")
				.query(Long.class)
				.single();
	}

	private long timedRace(long event, String name) {
		return db
				.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (" + event + ", '" + name + "', false, date '2027-04-03', 'time',"
						+ " 86400, 0.00, 0, 0) returning id")
				.query(Long.class)
				.single();
	}

	private void result(long competitor, long race, String distanceKm) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds,"
				+ " points) select " + competitor + ", id, date, " + distanceKm + ", 100, 100, 3600, 12.34"
				+ " from race where id = " + race).update();
	}

	private void attend(long race, long competitor) {
		db.sql("insert into attending (race_id, competitor_id) values (" + race + ", " + competitor + ")").update();
	}

	private void comment(long event, long competitor, String who) {
		db.sql("insert into event_comment (event_id, competitor_id, who, published_at, rating_organisation,"
				+ " rating_value, rating_ambience, body) values (" + event + ", " + competitor + ", '" + who + "', "
				+ AN_INSTANT + ", 5, 4, 5, '')").update();
	}

	private Long countriesRunIn(long competitor) {
		return db
				.sql("select count(distinct coalesce(e.country_id, p.country_id)) from result r"
						+ " join race ra on ra.id = r.race_id"
						+ " join btl_event e on e.id = ra.event_id"
						+ " left join place p on p.id = e.place_id"
						+ " where r.competitor_id = " + competitor)
				.query(Long.class)
				.single();
	}

	private List<String> lastNamesOf(String sql) {
		return db.sql(sql + " order by 1").query(String.class).list();
	}

	private List<String> slugsBehind(String table, String column) {
		return db
				.sql("select e.slug from " + table + " t join btl_event e on e.id = t." + column + " order by e.slug")
				.query(String.class)
				.list();
	}

	/**
	 * Asked so that "nobody brought him" is a word and not a null: a null read
	 * back through a single column is a null whether the row is there or not, and
	 * a member who has been deleted would answer the same as a member who was
	 * never brought by anybody.
	 */
	private String referrerOf(long competitor) {
		return db
				.sql("select coalesce(b.first_name, 'bez onoga ko ga je doveo') from competitor c"
						+ " left join competitor b on b.id = c.referred_by where c.id = " + competitor)
				.query(String.class)
				.single();
	}

	private List<String> columnsOf(String table) {
		return db
				.sql("select column_name from information_schema.columns"
						+ " where table_schema = current_schema() and table_name = ?")
				.param(table)
				.query(String.class)
				.list();
	}
}
