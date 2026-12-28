package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.TheEndOfTheTransaction;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.team.Membership;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * A MEMBER PUTTING A TEAM FORWARD, END TO END: what goes into the queue, who is sent away,
 * and what is left standing when somebody is.
 *
 * <p><b>NOBODY AND NOTHING HERE IS THE ONLY ONE OF ITS KIND</b>, on every axis an assertion
 * below reads a value along:
 *
 * <ul>
 * <li><b>Five competitors, and the one who proposes is written THIRD</b>, so „the member
 * asking" and „the first member" are different keys and a statement that lost its condition
 * answers differently.
 * <li><b>TWO of them are in a team, and BOTH are refused</b>, which is the axis a fixture
 * where nobody has a team cannot separate at all - and the axis a fixture with only ONE of
 * them separates only halfway. {@link #HAS_A_TEAM} joined for a season that has not begun
 * and {@link #IN_A_TEAM_NOW} for one that has; a rule reading the season instead of the
 * record answers one of them correctly and the other not, which is what a round on
 * 19.09.2026 measured.
 * <li><b>The two teams they are in are two different rows, and neither is the team whose
 * name is taken</b>, so „a team exists", „his team" and „the taken name" are three things
 * and not one.
 * <li><b>Four different years, never one.</b> The clock's year is 2027, the season a
 * membership would begin in is 2028, {@link #HAS_A_TEAM} joined for 2029 and every team
 * carries {@code first_season} 2030 - so „derived from the window" and „today's year" can
 * never hand back the same number. {@link #IN_A_TEAM_NOW}'s 2027 is the clock's year ON
 * PURPOSE, because being in a team NOW is what it means.
 * <li><b>Somebody else has a proposal and a queue row of the identical shape</b>, waiting,
 * written first, so „the proposal this request made" is never „the only proposal" and never
 * „the first one".
 * <li><b>And the queue holds a row that is not a team's at all</b>, so „the teams tab" and
 * „the queue" are two different counts.
 * <li><b>The name sent is never the name stored.</b> Every name a case sends that is meant to
 * be accepted carries spaces around it, so an answer echoed off the request and an answer
 * read off the row are two different strings.
 * </ul>
 *
 * <p><b>Authorisation as a rule is not measured here.</b> This route carries no
 * {@link RightIsNeeded} and needs none - every member may found a team - so
 * {@code RightsAtTheDoorTest} has nothing to sweep. What IS measured here is the one thing
 * that sweep could not see either way: that a stranger is refused before the handler runs,
 * which is {@code ApiSecurity} opening {@code /api/teams} for reading and not for writing.
 *
 * <p><b>A PHOTOS FOLDER OF THIS RUN'S OWN</b>, for the reason {@code MePhotoApiTest} keeps one:
 * the setting's default is shared by every run on the machine, and a file here is named by a
 * {@code bigserial} that starts again at one in every fresh Testcontainers database, so two
 * runs sharing the default would meet each other's files under the same name.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class TeamWriteApiTest {

	/**
	 * A folder of this run's own. See {@code MePhotoApiTest.PHOTOS} for the fault this avoids.
	 */
	private static final Path PHOTOS = aFolderOfThisRunsOwn();

	private static Path aFolderOfThisRunsOwn() {
		try {
			return Files.createTempDirectory("btl-photos-team-write-");
		}
		catch (java.io.IOException noFolder) {
			throw new IllegalStateException("no temporary folder to keep pictures in", noFolder);
		}
	}

	@org.springframework.test.context.DynamicPropertySource
	static void thePortalKeepsItsPicturesHere(
			org.springframework.test.context.DynamicPropertyRegistry registry) {

		registry.add("btl.photos.folder", PHOTOS::toString);
	}

	/** 11:00 in Belgrade on 20 October 2027, well inside the transfer window. */
	private static final Instant INSIDE_THE_WINDOW = Instant.parse("2027-11-26T09:00:00Z");

	/** Written first, has no team, and never asks for anything. */
	private static final String FIRST_WRITTEN = "000100";

	/**
	 * In a team from a season that has NOT begun, and refused for it.
	 *
	 * <p>The easier half of the axis, and the one a rule reading the season gets right by
	 * accident; {@link #IN_A_TEAM_NOW} is the other half.
	 */
	private static final String HAS_A_TEAM = "000200";

	/** The member every case asks with, written third. */
	private static final String ME = "000300";

	/** Has a proposal and a queue row already waiting, neither of which may move. */
	private static final String SOMEONE_ELSE = "000400";

	/**
	 * IN A TEAM RIGHT NOW, which is the half of the axis a round on 19.09.2026 found
	 * measured by nothing at all.
	 *
	 * <p>His membership is what an approval writes ({@code Membership.open}): it begins in
	 * a season that HAS begun and it has no end. With only {@link #HAS_A_TEAM} in the
	 * fixture, narrowing {@code membershipsOf} to {@code season_from > 2028} left the whole
	 * gate green - 2035 cases - while every member who really is in a team today could
	 * found a second one, and the approval would then break
	 * {@code team_membership_one_team_at_a_time}.
	 */
	private static final String IN_A_TEAM_NOW = "000500";

	/**
	 * A SECOND MEMBER OF WHICHEVER TEAM IS BEING LEFT, written by the case that needs him.
	 *
	 * <p>{@link #alsoInTheTeam} says why he cannot be in the fixture and what a team of one
	 * hides: two statements that may both drop {@code competitor_id} and take the whole team
	 * out on one member's button.
	 */
	private static final String A_TEAM_MATE = "000600";

	private static final String MODERATOR_WHO_DOES_NOT_RACE = "moderator@primer.rs";

	/**
	 * THE ADMINISTRATION'S WAY INTO {@code DELETE /api/teams/&#123;id&#125;}, WHICH IS PDL
	 * P13b'S SECOND CALLER.
	 *
	 * <p>He holds {@code entity:teams} and nothing else, and he names no member at all -
	 * which is V23's ordinary moderator and is on purpose: it separates „the administration
	 * may" from „somebody who happens to be in the team may", because he could not be in it
	 * if he tried.
	 */
	private static final String MODERATOR_OVER_TEAMS = "timovi@primer.rs";

	/**
	 * AND A MODERATOR WHO HOLDS A BOX THAT IS NOT THIS ONE, which is the axis a fixture made
	 * of somebody holding NOTHING cannot separate at all.
	 *
	 * <p>With only {@link #MODERATOR_WHO_DOES_NOT_RACE} beside the one above, „he holds
	 * {@code entity:teams}" and „he holds any box whatever" answer the same on every case,
	 * so a route asking {@code mayDoAnything()} instead of {@code may(OVER_THE_TEAMS)} would
	 * pass green while every moderator in the portal could delete any team there is.
	 */
	private static final String MODERATOR_OVER_SOMETHING_ELSE = "dogadjaji@primer.rs";

	/** The right that moderator holds, which is deliberately not the one the route asks for. */
	private static final String SOME_OTHER_BOX = "entity:events";

	/**
	 * The superadmin, who holds every right there is without a single tick - PDL P13b names
	 * him and the moderator side by side, and {@code role.rights_mode = 'all'} is what makes
	 * the two arrive here by different roads.
	 */
	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	/**
	 * THE MEMBER WHO SITS IN {@link #A_TEAM_WITH_TWO}'S SEAT, and he is the one who joined
	 * LATER of the two in it.
	 *
	 * <p>That is the whole point of him. PDL „Inkrement 133", 04.09.2026 makes the
	 * administrator the founder while he is still standing in the team, and only otherwise
	 * whoever has been in it longest. With the seat held by the longest-serving member the
	 * two arms of that rule give the same answer and neither is measured; here they give
	 * opposite answers and {@link #THE_LONGEST} is refused.
	 */
	private static final String THE_SEAT = "000800";

	/** In the same team since a season that HAS begun, and he administers nothing. */
	private static final String THE_LONGEST = "000900";

	/** The woman {@link #THE_SEAT} races with, and a member of the same team. */
	private static final String HIS_PARTNER = "001000";

	/**
	 * AND THE OTHER HALF OF A SECOND PAIR, WHO IS IN NO TEAM AT ALL.
	 *
	 * <p>With one pair in the fixture, „this pair still stands" and „some pair still stands"
	 * are the same number, so a route sweeping the deleted team's members' pairs would pass.
	 * This one has nothing to do with that team, so the two numbers part.
	 */
	private static final String A_WOMAN_WITH_NO_TEAM = "001100";

	/** A fourth team, the one every case about deleting a team deletes. */
	private static final String A_TEAM_WITH_TWO = "tim-sa-dva-clana";

	/** Its name, read back off the frozen row after the team itself is gone. */
	private static final String THE_NAME_THE_FROZEN_ROW_KEEPS = "Tim sa dva člana";

	/**
	 * The season the frozen rows below stand in, which is the one being run on this file's
	 * clock - the harder half, because „the season that is over" would be frozen by
	 * definition and would say nothing about the one the owner's sentence is about.
	 */
	private static final int THE_FROZEN_SEASON = 2027;

	/** The team whose name is taken, which is NOT the team anybody is in. */
	private static final String TAKEN_NAME = "Dunavski trkači";

	private static final String TAKEN_ADDRESS = "dunavski-trkaci";

	/** And the team {@link #HAS_A_TEAM} is in, which no case proposes the name of. */
	private static final String HIS_TEAM = "sava-runners";

	/**
	 * And a THIRD team, which is {@link #IN_A_TEAM_NOW}'s.
	 *
	 * <p>A third row rather than a second member of the same one, so „a team exists",
	 * „the team whose name is taken" and „the team each refused member is in" are four
	 * different rows and no assertion below can be satisfied by whichever came first.
	 */
	private static final String THE_OTHER_TEAM = "timocki-tim";

	/**
	 * The season every team in the fixture collects from.
	 *
	 * <p>Neither the clock's year nor the season a membership begins in, so „the season
	 * this route worked out" cannot be satisfied by reading one of those instead.
	 */
	private static final int A_SEASON_NO_CASE_COMPUTES = 2030;

	/**
	 * The season {@link #HAS_A_TEAM}'s membership begins in, which has not begun.
	 *
	 * <p>PDL P13, 05.09.2026: a member „upisan u Dunav sa {@code teamSince: 2027}" is not
	 * counted in the team on a day in 2026 and is still refused the founding of one, because
	 * the question is „imas li tim" and not „da li si bio u timu ove sezone".
	 */
	private static final int A_SEASON_STILL_TO_COME = 2029;

	/**
	 * The season {@link #IN_A_TEAM_NOW}'s membership begins in, which HAS begun.
	 *
	 * <p>2027 and not a choice: {@code team_membership_season_from_not_before_the_league}
	 * refuses anything earlier, and the league's first season is the only one that has
	 * begun while this file's clock reads 2027. It is the clock's year on purpose - being
	 * in a team NOW is what it means - and the other three numbers in this fixture are all
	 * different from it, so nothing below can read the wrong one and still be right.
	 */
	private static final int A_SEASON_ALREADY_RUNNING = 2027;

	/**
	 * The member's own form, read off the working tree rather than described.
	 *
	 * <p>The same place {@code WhatRegistrationAsksForTest} reads the registration's form
	 * from, for the same reason: what a screen asks for is a fact about a file, and a
	 * sentence in a comment claiming to know it is worth nothing.
	 */
	private static final Path THE_MEMBERS_FORM =
			Path.of("..", "frontend", "src", "forms", "definitions", "predlog-tima.form.json");

	/** No country is served under it, and the fixture says so out loud below. */
	private static final String A_COUNTRY_NOBODY_SERVES = "QQ";

	/**
	 * THE WORD A VOLUNTARY EXIT WRITES INTO {@code left_reason}, SPELLED OUT HERE AND NOT
	 * READ OFF {@link Membership#LEFT_ON_HIS_OWN}.
	 *
	 * <p><b>A mutation found this and nothing else would have.</b> Written as the constant,
	 * both sides of the assertion came from ONE source: changing the production value changed
	 * the expectation with it, so „the reason the portal writes" was measured by nothing at
	 * all and the mutation that replaces it passed green. That is „nikad jedna konstanta za
	 * dve uloge" in its plainest form, and the only way to tell the two roles apart is for the
	 * case to carry its own copy of what it expects.
	 *
	 * <p><b>Two homes is the price and it is the right one here.</b> The other home is the
	 * record's, and this one is a fixture: it says what a reader of the database will find,
	 * the way {@code pages/publicData.test.tsx} carries a hand written table of addresses. If
	 * somebody changes the word, this fails and asks whether the change was meant - which is
	 * exactly the question a column that has to tell a voluntary exit from the 1 January job
	 * should raise once.
	 */
	private static final String THE_REASON_A_MEMBER_LEAVING_WRITES = "izašao iz tima";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private AClockTheCaseMoves clock;

	@Value("${btl.photos.folder}")
	private String folder;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private int issued;

	/**
	 * A CLOCK THE CASE MOVES, because the window is a boundary in time and both of its
	 * edges have to be asked in one fixture.
	 *
	 * <p>It reports UTC as its zone on purpose, the same shape {@code ResultApiTest} uses:
	 * whoever asks whether the window is open has to re-read the instant in the league's own
	 * time, and a server that reads this zone instead answers with the wrong month on the two
	 * nights that matter.
	 */
	static final class AClockTheCaseMoves extends Clock {

		private Instant now;

		private AClockTheCaseMoves(Instant now) {
			this.now = now;
		}

		void moveTo(Instant when) {
			this.now = when;
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves(INSIDE_THE_WINDOW);
		}
	}

	@BeforeEach
	void fourMembersOfWhomOneIsInATeam() {
		clock.moveTo(INSIDE_THE_WINDOW);

		competitor(FIRST_WRITTEN);
		competitor(HAS_A_TEAM);
		competitor(ME);
		competitor(SOMEONE_ELSE);
		competitor(IN_A_TEAM_NOW);

		team(TAKEN_ADDRESS, TAKEN_NAME);
		team(HIS_TEAM, "Sava Runners");
		team(THE_OTHER_TEAM, "Timocki tim");

		/* BOTH HALVES OF ONE AXIS, and the two rows differ in nothing but the season they
		   begin in: one has not begun and one has. A rule that reads the season instead of
		   the record answers one of them correctly and the other not. */
		inATeam(HAS_A_TEAM, HIS_TEAM, A_SEASON_STILL_TO_COME);
		inATeam(IN_A_TEAM_NOW, THE_OTHER_TEAM, A_SEASON_ALREADY_RUNNING);

		account("prvi@primer.rs", FIRST_WRITTEN);
		account("ima-tim@primer.rs", HAS_A_TEAM);
		account("ja@primer.rs", ME);
		account("neko-drugi@primer.rs", SOMEONE_ELSE);
		account("u-timu-sada@primer.rs", IN_A_TEAM_NOW);
		moderatorWithNoCompetitor(MODERATOR_WHO_DOES_NOT_RACE);

		proposalWaitingFor(SOMEONE_ELSE, "Timocki trkaci");

		/* A row in the queue that is not a team's at all, so „the queue" and „the teams tab"
		   are two different numbers and a statement that lost its queue can be seen. */
		db.sql("insert into verification (queue, competitor_id, subject, body)"
						+ " values ('comments', (select id from competitor where member_number = ?),"
						+ " 'Komentar koji ceka', '')")
				.param(FIRST_WRITTEN).update();
	}

	// ----- PDL 30.10.2026: PROPOSING A TEAM ASKS FOR THE SEASON ON SALE ----------------------------

	/**
	 * A MEMBER WHO HOLDS ONLY THE SEASON BEING RUN MAY NOT PROPOSE A TEAM, AND IS TOLD WHY.
	 *
	 * <p>PDL, ODLUKA 30.10.2026, „U prelaznom roku svaki ulaz u tim traži plaćenu narednu sezonu":
	 * „Prijava u tim, prihvatanje poziva i predlog novog tima traže članstvo za sezonu za koju se
	 * plaća". Odbijeno: „predlog tima slobodan (osnivač ulazi u tim odmah po odobrenju, odluka od
	 * 05.09.2026)". The clock is inside the window of 2027, so the season on sale is 2028 and the
	 * season being run is 2027.
	 *
	 * <p><b>Both states on one member.</b> He holds 2027 alone and is refused, with nothing
	 * written; he holds 2028 alone (2027 taken away) and the same request goes through. Asking
	 * whether he is active, or the season being run, lets the first through.
	 */
	@Test
	void aMemberWhoHoldsOnlyTheSeasonBeingRunMayNotProposeATeamAndIsToldWhy() throws Exception {
		holdsOnly(ME, 2027);

		long proposalsBefore = howManyProposals();

		MockHttpServletResponse refused = proposeAs(ME, naming("Novi trkaci"));

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(reasonIn(refused)).isEqualTo(TeamWriteApi.THE_SEASON_IS_NOT_PAID)
				.isEqualTo(TeamJoiningWriteApi.THE_SEASON_IS_NOT_PAID);
		assertThat(howManyProposals()).as("nothing is written for a member who has not paid")
				.isEqualTo(proposalsBefore);

		alsoHolds(ME, 2028);
		holdsOnly(ME, 2028);

		assertThat(proposeAs(ME, naming("Novi trkaci")).getStatus())
				.as("the season on sale is the one that counts, and he holds it")
				.isEqualTo(201);
	}

	/**
	 * THE ORDER IS THE WINDOW AND THE TEAM HE HAS FIRST, AND THE FEE AFTER: a member who has not
	 * paid and could not found a team anyway is told what he can do something about first, with
	 * the empty answer those two have always had.
	 */
	@Test
	void theFeeIsAskedAfterTheWindowAndAfterTheTeamHeAlreadyHas() throws Exception {
		holdsOnly(HAS_A_TEAM, 2027);
		holdsOnly(ME, 2027);

		MockHttpServletResponse inATeam = proposeAs(HAS_A_TEAM, naming("Drugi tim"));

		assertThat(inATeam.getStatus()).isEqualTo(404);
		assertThat(inATeam.getContentAsString()).isEmpty();

		clock.moveTo(Instant.parse("2027-06-15T10:00:00Z"));

		MockHttpServletResponse shut = proposeAs(ME, naming("Treci tim"));

		assertThat(shut.getStatus()).isEqualTo(404);
		assertThat(shut.getContentAsString()).isEmpty();
	}

	private void competitor(String number) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, "
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Probic', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, "
						+ " ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-01-01 10:00:00+00')")
				.params(number, String.format("%016x", ++issued))
				.update();

		/* A MEMBER WHOSE FEE STANDS HOLDS THE SEASONS THIS FILE RUNS IN, 2027 AND 2028. Entering a team
		   asks for a membership of the season on sale (PDL 30.10.2026), and since AF-1 being active is a
		   season that counts. The member who holds only ONE of the two is made by `holdsOnly`; a member
		   whose fee has lapsed holds neither. The flag is written false for everybody on purpose: since
		   AF-1 nothing reads it. */
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " select c.id, s.season, 'feeExempt', 'Probni Probic',"
						+ " timestamptz '2026-09-01 10:00:00+00'"
						+ " from competitor c cross join (values (2027), (2028)) as s (season)"
						+ " where c.member_number = ?")
				.param(number)
				.update();
	}

	/** One more season held by the member, the fee paid or cancelled between two requests of a case. */
	private void alsoHolds(String memberNumber, int season) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " select c.id, ?, 'feeExempt', 'Probni Probic', timestamptz '2026-09-01 10:00:00+00'"
						+ " from competitor c where c.member_number = ?")
				.params(season, memberNumber)
				.update();
	}

	/**
	 * A MEMBER WHO HOLDS ONLY THE ONE SEASON GIVEN, which is the state a flag on the member
	 * cannot tell from a member who holds both: he is active either way. PDL 30.10.2026 asks for
	 * the season he would ENTER for, so the case that needs the difference makes it here.
	 */
	private void holdsOnly(String memberNumber, int season) {
		db.sql("delete from membership where season <> ? and competitor_id ="
						+ " (select id from competitor where member_number = ?)")
				.params(season, memberNumber)
				.update();
	}

	private void team(String slug, String name) {
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id,"
						+ " first_season, admin_id)"
						+ " values (?, ?, '', '', (select id from place where rank = 1), null, null,"
						+ " null, ?, null)")
				.params(slug, name, A_SEASON_NO_CASE_COMPUTES).update();
	}

	/** A fresh, valid picture row, standing for nobody until a case points something at it. */
	private long photo() {
		return db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y,"
						+ " crop_diameter) values ('image/jpeg', 100, ?, 0.5, 0.5, 1) returning id")
				.param("a".repeat(64))
				.query(Long.class)
				.single();
	}

	/**
	 * Whether the row is still there AT THE END of the transaction the door ran in. The row of a
	 * logo nobody holds any more is the database's to delete (V54), at that end, and this class
	 * rolls back and never reaches one, so it is brought forward before the table is read.
	 */
	private boolean photoRowExists(long photo) {
		TheEndOfTheTransaction.broughtForward(db);

		return db.sql("select exists(select 1 from photo where id = ?)").param(photo)
				.query(Boolean.class).single();
	}

	/**
	 * AN OPEN INVITATION A TEAM HAS SENT, AND THE MESSAGE THAT CARRIES IT INTO AN INBOX.
	 *
	 * <p>Two rows and not one, because what the cases about them measure is exactly the
	 * difference: {@code team_invitation_team_fk} and {@code message_team_invitation_fk} are
	 * both {@code on delete cascade} (V12 and V13), so a team going reaches {@code message}
	 * down a chain, and the owner decided on 06.09.2026 that the message is not the portal's
	 * to delete. The season is {@link #A_SEASON_STILL_TO_COME} rather than a literal because
	 * nothing here reads it; it only has to be a season the league has
	 * ({@code team_invitation_season_not_before_the_league}).
	 *
	 * <p><b>Both identities are handed back and the assertions compare against the one from the
	 * INSERT</b>, never against a value read back out of the row being asked about: „the
	 * pointer still names this invitation" and „the pointer names whatever it names" are two
	 * different claims and only the first one measures anything.
	 *
	 * @param teamSlug     the team doing the asking
	 * @param memberNumber the member asked, who must be somebody the case does NOT delete:
	 *                     {@code message_to_fk} is {@code on delete cascade} too, so an
	 *                     invitation to the member being removed would have its message taken
	 *                     by HIM and the case would measure nothing
	 */
	private AnInvitationSent anInvitationInTheInboxOf(String teamSlug, String memberNumber) {
		long invitation = db.sql("insert into team_invitation (team_id, competitor_id, season)"
						+ " values ((select id from team where slug = ?),"
						+ " (select id from competitor where member_number = ?), ?) returning id")
				.params(teamSlug, memberNumber, A_SEASON_STILL_TO_COME)
				.query(Long.class)
				.single();

		long message = db.sql("insert into message (to_id, from_id, from_name, subject, body,"
						+ " team_invitation_id)"
						+ " values ((select id from competitor where member_number = ?), null,"
						+ " 'Balkanska trkacka liga', 'Poziv u tim', 'Tekst poziva.', ?)"
						+ " returning id")
				.params(memberNumber, invitation)
				.query(Long.class)
				.single();

		return new AnInvitationSent(invitation, message);
	}

	/** The two rows {@link #anInvitationInTheInboxOf} writes, named so a case can read either. */
	private record AnInvitationSent(long invitation, long message) {
	}

	/** Whether the invitation row itself is still there, which the team's going takes. */
	private boolean invitationStands(long invitation) {
		return db.sql("select exists(select 1 from team_invitation where id = ?)").param(invitation)
				.query(Boolean.class).single();
	}

	/** Whether that message is still in the inbox at all, which is the owner's sentence. */
	private boolean messageStands(long message) {
		return db.sql("select exists(select 1 from message where id = ?)").param(message)
				.query(Boolean.class).single();
	}

	/** And whether it is still a question, which is what the pointer means (V13). */
	private Long pointerOf(long message) {
		return db.sql("select team_invitation_id from message where id = ?").param(message)
				.query(Long.class).optional().orElse(null);
	}

	/** An open membership, which is what an approval writes ({@code Membership.open}). */
	private void inATeam(String memberNumber, String teamSlug, int seasonFrom) {
		db.sql("insert into team_membership (competitor_id, team_id, season_from)"
						+ " values ((select id from competitor where member_number = ?),"
						+ " (select id from team where slug = ?), ?)")
				.params(memberNumber, teamSlug, seasonFrom)
				.update();
	}

	/** Somebody else's proposal, queued exactly the way V11 and V9 queue one together. */
	private void proposalWaitingFor(String memberNumber, String name) {
		long proposal = db.sql("insert into team_proposal (competitor_id, name, bio, link, place_id)"
						+ " values ((select id from competitor where member_number = ?), ?, '', '',"
						+ " (select id from place where rank = 1))"
						+ " returning id")
				.params(memberNumber, name)
				.query(Long.class).single();

		db.sql("insert into verification (queue, competitor_id, subject, body, team_proposal_id)"
						+ " values ('teams', (select id from competitor where member_number = ?), ?,"
						+ " '', ?)")
				.params(memberNumber, name, proposal).update();
	}

	private void account(String email, String memberNumber) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values"
						+ " ('Probni', 'Probic', ?, (select id from role where code = 'competitor'),"
						+ " (select id from competitor where member_number = ?))")
				.params(email, memberNumber).update();

		openSession(email);
	}

	/** An account naming no member at all, which V23 calls the ordinary case for a moderator. */
	private void moderatorWithNoCompetitor(String email) {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Moderator', 'Bezimeni', ?, (select id from role where code = 'moderator'))")
				.param(email).update();

		openSession(email);
	}

	private void openSession(String email) {
		SecretToken session = ASessionOfACase.openForAnyDay(db, email);

		sessions.put(email, session);
	}

	private String cookieOf(String memberNumber) {
		return sessions.get(db.sql("select a.email from account a join competitor c"
						+ " on c.id = a.competitor_id where c.member_number = ?")
				.param(memberNumber).query(String.class).single()).secret();
	}

	/** A town of the codebook typed under either of its names is kept as its row, at the first sending and over it. */
	@Test
	void aProposalInATownOfTheCodebookTypedByEitherNameStandsOnItsRow() throws Exception {
		long vienna = db.sql("select id from place where geonames_id = 2761369").query(Long.class).single();

		for (String typed : java.util.List.of("Vienna", "Beč")) {
			assertThat(proposeAs(ME, form("Bečki krug", null, null, typed, "AT")).getStatus()).as(typed).isBetween(200, 201);
			assertThat(db.sql("select coalesce(place_id, 0) || '|' || coalesce(city, '-') from team_proposal"
					+ " where name = 'Bečki krug'").query(String.class).list()).as(typed).isNotEmpty().containsOnly(vienna + "|-");
		}
	}

	private MockHttpServletResponse proposeAs(String memberNumber, String body) throws Exception {
		return sent(body, new Cookie(SessionCookie.NAME, cookieOf(memberNumber)));
	}

	/**
	 * @param carrying the session, or null for somebody who has none - which is not the same
	 *                 request with an empty list of cookies but a request with no cookie
	 *                 header at all, the way a browser that has never signed in sends one
	 */
	private MockHttpServletResponse sent(String body, Cookie carrying) throws Exception {
		MockHttpServletRequestBuilder asking = post("/api/teams").with(csrf())
				.contentType(MediaType.APPLICATION_JSON).content(body);

		return http.perform(carrying == null ? asking : asking.cookie(carrying))
				.andReturn().getResponse();
	}

	/** The ordinary request every case starts from, with one field replaced. */
	private String form(String name, String bio, String link, String city, String country) {
		return mapper.writeValueAsString(new TeamWriteApi.Proposed(name, bio, link, city, country));
	}

	private String naming(String name) {
		return form(name, null, null, "  Novosadsko Polje  ", "RS");
	}

	private String reasonIn(MockHttpServletResponse answer) throws Exception {
		return mapper.readTree(answer.getContentAsString()).path("reason").asString();
	}

	private long howManyProposals() {
		return db.sql("select count(*) from team_proposal").query(Long.class).single();
	}

	private long howManyWaitingInTheTeamsQueue() {
		return db.sql("select count(*) from verification where queue = 'teams'"
				+ " and state = 'waiting'").query(Long.class).single();
	}

	private long howManyTeams() {
		return db.sql("select count(*) from team").query(Long.class).single();
	}

	private long howManyMemberships() {
		return db.sql("select count(*) from team_membership").query(Long.class).single();
	}

	/** One proposal read back whole, as a list of column values in a fixed order. */
	private List<Object> proposalNamed(String name) {
		return db.sql("select tp.competitor_id, tp.team_id, tp.name, tp.bio, tp.link, tp.place_id,"
						+ " tp.city, tp.country_id, tp.logo_id from team_proposal tp where tp.name = ?")
				.param(name)
				.query((row, one) -> List.of(row.getObject(1), String.valueOf(row.getObject(2)),
						row.getString(3), row.getString(4), row.getString(5),
						String.valueOf(row.getObject(6)), String.valueOf(row.getObject(7)),
						String.valueOf(row.getObject(8)), String.valueOf(row.getObject(9))))
				.single();
	}

	private long competitorId(String memberNumber) {
		return db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).single();
	}

	/**
	 * THE FIXTURE SAYS WHAT IT CLAIMS TO SAY, asked of the database rather than trusted
	 * from the constants above.
	 *
	 * <p>Every assertion in this file rests on one of these, and each of them is a way the
	 * whole file could measure nothing: a member who is not really in a team makes the
	 * refusal below a claim about nothing, three years that are secretly one number makes
	 * „derived from the window" unmeasurable, and a country code somebody does serve makes
	 * the refusal of an unknown one a refusal of a known one.
	 */
	@Test
	void theFixtureSeparatesTheAxesItSaysItSeparates() {
		int joined = SeasonClock.seasonBeingPaidFor(INSIDE_THE_WINDOW.atZone(SeasonClock.ZONE));

		assertThat(db.sql("select c.member_number, m.season_from from team_membership m"
						+ " join competitor c on c.id = m.competitor_id"
						+ " where m.season_to is null and m.season_from > ?"
						+ " order by c.member_number")
				.param(joined)
				.query((row, one) -> row.getString(1)).list())
				.as("nobody in this fixture is in a team for a season still to come, so the half"
						+ " of the axis the owner's own example is about measures nothing")
				.containsExactly(HAS_A_TEAM);

		assertThat(db.sql("select c.member_number from team_membership m"
						+ " join competitor c on c.id = m.competitor_id"
						+ " where m.season_to is null and m.season_from <= ?"
						+ " order by c.member_number")
				.param(joined)
				.query(String.class).list())
				.as("nobody in this fixture is in a team ALREADY, so narrowing the lookup to"
						+ " memberships that have not begun leaves every case below green")
				.containsExactly(IN_A_TEAM_NOW);

		assertThat(db.sql("select count(*) from team_membership m join competitor c"
						+ " on c.id = m.competitor_id where c.member_number = ?")
				.param(ME).query(Long.class).single())
				.as("the member who proposes is in a team, so the ordinary case measures a refusal")
				.isZero();

		int year = INSIDE_THE_WINDOW.atZone(SeasonClock.ZONE).getYear();

		assertThat(List.of(year, joined, A_SEASON_NO_CASE_COMPUTES, A_SEASON_STILL_TO_COME))
				.as("two of the four years this fixture tells apart are the same number, so a"
						+ " route reading the wrong one answers correctly anyway")
				.doesNotHaveDuplicates();

		assertThat(A_SEASON_ALREADY_RUNNING)
				.as("the membership that is meant to have BEGUN begins after the season being"
						+ " joined, so it is a second copy of the other half of the axis")
				.isLessThan(joined);

		assertThat(db.sql("select count(*) from country where code = ?")
				.param(A_COUNTRY_NOBODY_SERVES).query(Long.class).single())
				.as("the country this file calls unknown is one the codebook serves")
				.isZero();

		assertThat(db.sql("select count(*) from verification").query(Long.class).single())
				.as("the queue holds nothing but the teams tab, so the whole queue and that one tab"
						+ " are the same number and a statement that lost its tab cannot be seen")
				.isGreaterThan(howManyWaitingInTheTeamsQueue());
	}

	/**
	 * A MEMBER WITH NO TEAM PUTS ONE FORWARD, AND IT IS STANDING IN THE TEAMS QUEUE.
	 *
	 * <p>The whole row is read back out of both tables, because the two halves of this write
	 * are two facts: a proposal nobody queued reaches no moderator and is dropped by
	 * {@code MyApplicationsApi} on purpose, and a queue row pointing at nothing is a card
	 * with nothing on it.
	 *
	 * <p><b>And the team itself is counted afterwards.</b> Approving is somebody else's act
	 * and writes the team and the founder's membership (PDL P13, 05.09.2026); a route that
	 * did any of it here would leave a team nobody decided on, visible in the league.
	 */
	@Test
	void aMemberWithNoTeamPutsOneForwardAndItWaitsInTheQueue() throws Exception {
		long proposalsBefore = howManyProposals();

		MockHttpServletResponse answer = proposeAs(ME,
				form("  Dunavski   TRKAČ  ", "  Ekipa sa Dunava  ", null, "  Novosadsko Polje  ", "RS"));

		assertThat(answer.getStatus()).isEqualTo(201);

		assertThat(howManyProposals())
				.as("the proposal was not written")
				.isEqualTo(proposalsBefore + 1);

		assertThat(proposalNamed("Dunavski   TRKAČ"))
				.as("the row does not hold what was sent: the town, the description and the link"
						+ " are the columns an approval builds the team out of, `team_id` being empty"
						+ " is what makes this a NEW team rather than a change to one")
				.containsExactly(competitorId(ME), "null", "Dunavski   TRKAČ",
						"Ekipa sa Dunava", "", "null", "Novosadsko Polje", String.valueOf(countryKey()), "null");

		assertThat(theQueueRowFor("Dunavski   TRKAČ"))
				.as("the queue row does not carry the proposal, the member it is about and the"
						+ " name, in the tab that is the only one V11 lets a proposal stand in, or it"
						+ " carries the description a second time in `body` (PDL P13, 23.11.2026: the"
						+ " note is gone and the description stays on the proposal alone)")
				.containsExactly("teams", competitorId(ME), "Dunavski   TRKAČ",
						"", "waiting", proposalIdNamed("Dunavski   TRKAČ"),
						"null", "null");

		assertThat(howManyTeams())
				.as("a team was written, and nobody has decided on this proposal yet")
				.isEqualTo(3);
		assertThat(howManyMemberships())
				.as("somebody was put into a team, and nobody has decided on this proposal yet")
				.isEqualTo(2);
	}

	/**
	 * AND THE NAME IN THE ANSWER COMES OUT OF THE ROW AND NOT OUT OF THE REQUEST.
	 *
	 * <p>The two differ on purpose: the name is stripped on the way in, because
	 * {@code team_proposal_name_not_blank} refuses a blank one and a name with spaces round
	 * it is not the name a team would be called. Handed back off the request, this answer
	 * would agree with the table on every request that worked and would therefore be a claim
	 * about nothing - which is the same reason {@code ModeratorWriteApi} reads its row of
	 * ticks back and {@code RegistrationApi} reads the address back off the account.
	 */
	@Test
	void theAnswerCarriesTheNameTheRowHoldsAndNotTheOneThatWasSent() throws Exception {
		String sent = "   Savski trkaci   ";

		MockHttpServletResponse answer = proposeAs(ME, naming(sent));

		assertThat(answer.getStatus()).isEqualTo(201);

		assertThat(mapper.readTree(answer.getContentAsString()).path("name").asString())
				.as("the answer carries the name as it was TYPED, which is a value this route"
						+ " never wrote down anywhere")
				.isNotEqualTo(sent)
				.isEqualTo(db.sql("select name from team_proposal where id = ?")
						.param(idIn(answer)).query(String.class).single());

		assertThat(idIn(answer))
				.as("the answer names somebody else's proposal, which is the one written first")
				.isEqualTo(proposalIdNamed("Savski trkaci"))
				.isNotEqualTo(proposalIdNamed("Timocki trkaci"));
	}

	/**
	 * A MEMBER WHO IS ALREADY IN A TEAM IS SENT AWAY, AND THE QUESTION IS ASKED OF BOTH
	 * HALVES OF THE AXIS.
	 *
	 * <p>PDL P13, 05.09.2026: „„Nema tim" se cita sa zapisa ({@code teamId}), ne po
	 * sezoni". The owner's own example is a member the portal does not count in his team
	 * today and still refuses, because founding one now would leave him in two on
	 * 1 January - that is {@link #HAS_A_TEAM}, whose membership begins in 2029.
	 *
	 * <p><b>And the ordinary member, who is in a team RIGHT NOW, is the half a round on
	 * 19.09.2026 found measured by nothing.</b> With only the first of the two in the
	 * fixture, narrowing {@code membershipsOf} to {@code season_from > 2028} passed the
	 * WHOLE gate, 2035 cases, while every member who really is in a team could found a
	 * second one - and the approval would then break
	 * {@code team_membership_one_team_at_a_time} with the member holding a proposal nobody
	 * could ever decide. Two halves, two rows, and they differ in nothing but the season
	 * their membership begins in.
	 */
	@ParameterizedTest
	@ValueSource(strings = {HAS_A_TEAM, IN_A_TEAM_NOW})
	void aMemberWhoIsInATeamOnTheRecordIsSentAway(String memberNumber) throws Exception {
		long proposalsBefore = howManyProposals();
		long waitingBefore = howManyWaitingInTheTeamsQueue();

		MockHttpServletResponse answer = proposeAs(memberNumber, naming("  Novi tim  "));

		assertThat(answer.getStatus())
				.as("%s is already in a team on the record and founded a second one", memberNumber)
				.isEqualTo(404);
		assertThat(answer.getContentAsString())
				.as("the refusal explains itself, and the owner deleted the sentence that did"
						+ " (PDL P13, 05.09.2026)")
				.isEmpty();

		assertThat(howManyProposals())
				.as("a refused proposal was written anyway")
				.isEqualTo(proposalsBefore);
		assertThat(howManyWaitingInTheTeamsQueue())
				.as("a refused proposal reached the queue anyway")
				.isEqualTo(waitingBefore);
	}

	/**
	 * THE CARD CARRIES THE MOMENT THE DOOR LET HIM IN, off the route's own clock and not the database's.
	 *
	 * <p>Since 22.12.2026 the day a proposal was sent is the season of the team it becomes (PDL P13, (e),
	 * {@link SeasonClock#seasonAProposedTeamIsOf}), and the season he was asked to have paid came off this
	 * clock. Left to V9's {@code now()} the two could fall on either side of midnight of 31 March; here they
	 * are a year apart, because the machine's day is not the fixture's.
	 */
	@Test
	void theProposalIsWrittenDownAsSentAtTheMomentTheDoorLetHimIn() throws Exception {
		assertThat(proposeAs(ME, naming("Tim sa danom")).getStatus()).isEqualTo(201);

		assertThat(db.sql("select raised_at from verification where queue = 'teams' and subject = 'Tim sa danom'")
				.query(java.sql.Timestamp.class).single().toInstant())
				.isEqualTo(INSIDE_THE_WINDOW);
	}

	/**
	 * AND SO IS AN ACCOUNT THAT NAMES NO MEMBER AT ALL.
	 *
	 * <p>V23 lets {@code account.competitor_id} be null for „a moderator who does not race,
	 * which is the ordinary case and not a fault", and {@code team_proposal.competitor_id} is
	 * NOT NULL because only a member may propose a team (V11). There is nobody to file it
	 * under, and the answer is the one {@code InboxApi} and {@code InboxWriteApi} already
	 * give him.
	 */
	@Test
	void anAccountThatNamesNoMemberIsSentAway() throws Exception {
		long proposalsBefore = howManyProposals();

		MockHttpServletResponse answer = sent(naming("  Moderatorski tim  "), new Cookie(
				SessionCookie.NAME, sessions.get(MODERATOR_WHO_DOES_NOT_RACE).secret()));

		assertThat(answer.getStatus()).isEqualTo(404);
		assertThat(howManyProposals())
				.as("a proposal was filed under an account with no member behind it")
				.isEqualTo(proposalsBefore);
	}

	/**
	 * THE WINDOW IS OPEN FROM 1 OCTOBER TO 31 DECEMBER, AND IT IS MEASURED IN BELGRADE.
	 *
	 * <p>Owner, 05.09.2026: „Tim se osniva samo u prelaznom roku, 1. oktobra do 31.
	 * decembra." Both edges are asked, and each is asked from both sides, because a rule
	 * written with the wrong comparison passes one side and fails the other.
	 *
	 * <p><b>And the two instants that open and shut it are chosen so that reading the
	 * server's own zone gives the wrong answer.</b> The moment the window opens is
	 * 14 October in UTC, and the moment it shuts is 31 December in UTC - so a route that
	 * asked the machine what month it is would refuse the first request of the window and
	 * accept the first request after it. That is ADL A36 O2's sentence about
	 * {@code Europe/Belgrade} written as two failures rather than as a comment.
	 */
	@ParameterizedTest
	@CsvSource({
			"2027-10-14T21:59:00Z, 404, the last minute of 14 October in Belgrade",
			"2027-11-20T23:00:00Z, 201, midnight opening 15 October in Belgrade",
			"2027-12-31T22:59:00Z, 201, the last minute of 31 December in Belgrade",
			"2027-12-31T23:00:00Z, 201, midnight opening 1 January in Belgrade: a member with no team (22.12.2026)",
			"2028-03-31T21:59:00Z, 201, the last minute of 31 March in Belgrade (summer time)",
			"2028-03-31T22:00:00Z, 404, midnight opening 1 April in Belgrade, still 31 March in UTC"})
	void aTeamIsFoundedOnlyInsideTheTransferWindow(String moment, int expected, String what)
			throws Exception {

		/* SINCE 22.12.2026 A MEMBER WITH NO TEAM ALSO FOUNDS ONE FROM 1 JANUARY TO 31 MARCH (PDL P13, the
		   owner's additions to „Od 1. januara do 31. marta član koji nema tim sme da uđe u tim”), so the
		   door shuts at midnight opening 1 April and no longer at the New Year. A session lasts thirty days,
		   so every one is opened again on the day the case moves to. */
		clock.moveTo(Instant.parse(moment));

		for (String email : List.copyOf(sessions.keySet())) {
			openSession(email);
		}

		long proposalsBefore = howManyProposals();

		assertThat(proposeAs(ME, naming("  Zimski trkaci  ")).getStatus())
				.as("%s (%s) was answered wrongly", what, moment)
				.isEqualTo(expected);

		assertThat(howManyProposals())
				.as("%s: the proposal was written when it should not have been, or not written"
						+ " when it should", what)
				.isEqualTo(expected == 201 ? proposalsBefore + 1 : proposalsBefore);
	}

	/**
	 * A NAME A TEAM ALREADY ANSWERS AT IS REFUSED, AND IT IS COMPARED AS AN ADDRESS.
	 *
	 * <p>ADL, 03.08.2026: „Naziv tima se proverava po adresi koju pravi, ne po slovima...
	 * „Dunavski trkaci" i „Dunavski Trkaci" su dva naziva i jedna adresa", and Cyrillic and
	 * Latin are one script for this purpose, so „Дунавски тркачи" is the same team again.
	 * Compared by the letters, every one of these would be let through to sit in a queue
	 * nobody could ever approve, because {@code team_slug_unique} would refuse the team.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"  Dunavski trkači  ", "  Dunavski Trkaci  ", "  DUNAVSKI-TRKACI  ",
			"  Дунавски тркачи  "})
	void aNameAnApprovedTeamAlreadyAnswersAtIsRefused(String name) throws Exception {
		long proposalsBefore = howManyProposals();

		MockHttpServletResponse answer = proposeAs(ME, naming(name));

		assertThat(answer.getStatus())
				.as("'%s' makes the address a team already holds and was accepted", name)
				.isEqualTo(409);
		assertThat(reasonIn(answer)).isEqualTo(TeamWriteApi.THE_ADDRESS_IS_TAKEN);
		assertThat(howManyProposals()).isEqualTo(proposalsBefore);
	}

	/**
	 * BUT A PROPOSAL WAITING FOR THAT NAME IS NOT A TEAM, SO THE NAME IS STILL FREE.
	 *
	 * <p>PDL P13: „Naziv ne sme biti zauzet nekim vec ODOBRENIM timom." This is the other
	 * side of the boundary the case above holds, and it is the answer to two members
	 * proposing one name on one day: both are written and both wait, because a proposal has
	 * no address to take and V11 gives {@code team_proposal} no {@code slug} for exactly that
	 * reason. Whoever decides refuses the second one then, when there really is a team.
	 *
	 * <p>Read the other way round - over {@code team_proposal} as well - this route would be
	 * holding a name for somebody a moderator may yet turn down.
	 */
	@Test
	void twoMembersMayProposeOneNameBecauseNeitherOfThemIsATeamYet() throws Exception {
		assertThat(proposeAs(SOMEONE_ELSE, naming("  Moravski trkaci  ")).getStatus())
				.isEqualTo(201);

		assertThat(proposeAs(ME, naming("  Moravski Trkaci  ")).getStatus())
				.as("the second proposal of one name was refused, so the portal is holding a name"
						+ " for somebody a moderator may yet turn down")
				.isEqualTo(201);

		assertThat(db.sql("select count(*) from team_proposal where name in (?, ?)")
				.params("Moravski trkaci", "Moravski Trkaci").query(Long.class).single())
				.as("one of the two proposals is not in the queue")
				.isEqualTo(2);
	}

	/**
	 * A NAME THAT MAKES NO ADDRESS AT ALL IS REFUSED ON THE FORM.
	 *
	 * <p>PDL P13: „naziv mora da sadrzi bar jedno slovo nase abecede ili cirilice ili cifru,
	 * jer se od njega pravi adresa strane. Naziv od samih znakova, ili napisan pismom koje
	 * portal ne prepisuje, nema stranu, pa se odbija na formi umesto da tiho napravi tim koji
	 * se ne moze otvoriti." Accepted, the first such team answers at an address with nothing
	 * in it and every one after it is told its name is taken though the two share nothing.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"  !!! ---  ", "  Υψηλάντειος  ", "  ...  "})
	void aNameNoPageCouldBeOpenedAtIsRefused(String name) throws Exception {
		MockHttpServletResponse answer = proposeAs(ME, naming(name));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer))
				.as("'%s' makes no address and was not refused for that", name)
				.isEqualTo(TeamWriteApi.THE_NAME_MAKES_NO_ADDRESS);
	}

	/**
	 * A FORM MISSING ONE OF THE THREE THINGS IT ASKS FOR IS REFUSED.
	 *
	 * <p>Absent, empty and a run of spaces are one answer and not three: JSON has a null, a
	 * form has an empty box and a person has a space bar, and a guard written against one of
	 * the three lets the other two through to a column whose {@code btrim(...) <> ''} would
	 * then refuse them as a server fault in the middle of a write.
	 */
	@ParameterizedTest
	@CsvSource(nullValues = "NIC", value = {
			"NIC, Novi Sad, RS", "'', Novi Sad, RS", "'   ', Novi Sad, RS",
			"Dobar tim, NIC, RS", "Dobar tim, '', RS", "Dobar tim, '   ', RS",
			"Dobar tim, Novi Sad, NIC", "Dobar tim, Novi Sad, ''", "Dobar tim, Novi Sad, '   '"})
	void aFormMissingSomethingIsRefused(String name, String city, String country) throws Exception {
		MockHttpServletResponse answer =
				proposeAs(ME, form(name, null, null, city, country));

		assertThat(answer.getStatus())
				.as("name=[%s] city=[%s] country=[%s] was accepted", name, city, country)
				.isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(TeamWriteApi.THE_FORM_IS_NOT_COMPLETE);
	}

	/**
	 * A COUNTRY THE CODEBOOK DOES NOT SERVE IS ANSWERED AS A SENTENCE AND NOT AS A SERVER
	 * FAULT.
	 *
	 * <p>{@code team_proposal_country_fk} would refuse it anyway, as a constraint violation
	 * arriving after the member had finished filling the form in. That is the same fault
	 * {@code EventWriteApi} turns into an answer one resource along.
	 */
	@Test
	void aCountryNobodyServesIsRefused() throws Exception {
		MockHttpServletResponse answer = proposeAs(ME,
				form("  Timski tim  ", null, null, "  Novosadsko Polje  ", A_COUNTRY_NOBODY_SERVES));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(TeamWriteApi.THE_COUNTRY_IS_NOT_KNOWN);
		assertThat(howManyProposals()).isOne();
	}

	/**
	 * AND SO IS A LINK THAT IS NOT ONE.
	 *
	 * <p>{@code team_proposal_link_shape} is the same expression {@code btl_event_link_shape}
	 * carries, and {@code WhatAnEventCarries.linkIsShaped} is the one home for it - measured
	 * against PostgreSQL's own verdict over every character of the basic plane by
	 * {@code EventShapesMatchTheSchemaTest}. A second spelling of the rule here would be one
	 * free to let through what the table refuses, which reaches the member as a 500.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"primer.rs/tim", "ftp://primer.rs", "https://", "https://a.rs/b c"})
	void aLinkThatIsNotOneIsRefused(String link) throws Exception {
		MockHttpServletResponse answer = proposeAs(ME,
				form("  Linkovani tim  ", "", link, "  Novosadsko Polje  ", "RS"));

		assertThat(answer.getStatus())
				.as("'%s' was accepted as a link", link)
				.isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(TeamWriteApi.THE_LINK_IS_NOT_SHAPED);
	}

	/**
	 * AND A LINK THAT IS ONE IS WRITTEN DOWN AS IT STANDS.
	 *
	 * <p>The other direction of the case above, which a route refusing every link would pass.
	 */
	@Test
	void aLinkThatIsOneIsKept() throws Exception {
		assertThat(proposeAs(ME, form("  Linkovani tim  ", "", "  https://primer.rs/tim  ",
				"  Novosadsko Polje  ", "RS")).getStatus()).isEqualTo(201);

		assertThat(db.sql("select link from team_proposal where name = ?").param("Linkovani tim")
				.query(String.class).single())
				.isEqualTo("https://primer.rs/tim");
	}

	/**
	 * AND NOBODY WHO IS NOT SIGNED IN REACHES THIS AT ALL.
	 *
	 * <p>{@code /api/teams} is on {@code ApiSecurity.READ_BY_ANYBODY}, and since 18.09.2026
	 * that list is opened by METHOD: {@code GET}, {@code HEAD} and {@code OPTIONS}. This is
	 * the first write to sit on an open path since that narrowing, so the sentence it was
	 * written for is measured here rather than assumed - and the number is 401 rather than
	 * 404, because a browser that got 404 could not tell an ended session from a wrong
	 * address and nothing could offer him the way back in.
	 */
	@Test
	void somebodyWhoIsNotSignedInIsAskedToSignIn() throws Exception {
		MockHttpServletResponse answer = sent(naming("  Tim bez naloga  "), null);

		assertThat(answer.getStatus()).isEqualTo(401);
		assertThat(howManyProposals())
				.as("a proposal was written by somebody the portal knows nothing about")
				.isOne();
	}

	/**
	 * AND A WRITE THAT NAMES NO TYPE IS AN ADDRESS THAT IS NOT THERE, NOT AN ADDRESS THAT
	 * WANTS A DIFFERENT TYPE.
	 *
	 * <p>415 says „this address is here and takes something else", which is the same
	 * sentence as saying it is there - the leak {@code NothingIsHereRatherThanAlmost} exists
	 * against, and the one branch of it that class says it cannot close, because a media
	 * type refused while a handler is already running is raised far from
	 * {@code handleNoMatch}. Declared on the mapping instead, the request never matches and
	 * the dispatcher raises it where the portal's rule can turn it into „no handler".
	 *
	 * <p><b>Asked of a signed in member</b>, because a stranger is refused 401 by the chain
	 * before any of this and would pass whatever the mapping said.
	 *
	 * <p>What this case cannot see is whether the two answers are the same BYTES: MockMvc
	 * does not run the container's ERROR dispatch. That half is
	 * {@code RightsOverRealHttpTest}, off a socket, and it is the case that found this.
	 */
	@Test
	void aWriteThatNamesNoTypeIsAnAddressThatIsNotThere() throws Exception {
		MockHttpServletResponse answer = http.perform(post("/api/teams").with(csrf())
						.content(naming("  Tim bez tipa  "))
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(ME))))
				.andReturn().getResponse();

		assertThat(answer.getStatus())
				.as("a write with no content type was told which type this address wants, which"
						+ " is the same sentence as telling him the address is there")
				.isEqualTo(404);

		assertThat(http.perform(post("/api/zzzzzz").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(ME))))
				.andReturn().getResponse().getStatus())
				.as("an address that maps nothing no longer answers 404, so there is nothing"
						+ " being compared here")
				.isEqualTo(answer.getStatus());
	}

	/**
	 * EVERY FIELD THE MEMBER'S FORM DEFINES IS ONE THIS ROUTE UNDERSTANDS, AND EVERY NAME
	 * THE ROUTE TAKES BESIDES IS ONE THE FORM REALLY DOES NOT ASK FOR.
	 *
	 * <p><b>Neither side is written here.</b> The form is read off the working tree, the
	 * shape of the request is read off the record's own components, and the two are held to
	 * each other in both directions - so a field added to the form tomorrow fails the build
	 * until somebody decides where it goes. ~~A list of names the route took before the form
	 * asked for them~~ stood beside it until 23.11.2026, when the form began to ask for the
	 * description and the link. It is the shape {@code WhatRegistrationAsksForTest}
	 * already uses for the registration's own form file.
	 *
	 * <p><b>It exists because the comparison was made by eye and was wrong.</b> The record
	 * said it was „what the form sends and nothing besides" while differing from that file
	 * in two of five names, and a member sending the form's own {@code note} was answered
	 * 201 with a queue card that had nothing on it: Jackson drops a field nothing is named
	 * for. A sentence claiming a file says something is worth exactly as much as whatever
	 * reads the file.
	 *
	 * <p><b>A TOWN IS ONE CONTROL AND TWO VALUES.</b> A field of type {@code place} writes
	 * its own value and {@code country} beside it ({@code forms/types.ts}), so a form that
	 * asks for its town that way has no field called {@code country}: it left this file on
	 * 03.10.2026, when {@code city} became a place (owner: „Na strani Predlog tima, potrebno
	 * je da se Drzava automatski popunjava kucanjem u mestu, kao sto radi na drugim
	 * mestima"). Read as the file spells its names, the route then takes a {@code country}
	 * that is neither on the form nor excused, and this case failed on exactly that name
	 * with the request unchanged - measured on the branch that moved the form, before the
	 * line below existed. The place counts as both of its values, which is the difference
	 * {@code GroupEntryTest} already names for the registration: the form has ONE control
	 * for the town and the request carries more keys for it. Asked of the field's TYPE and
	 * not of a list of forms. What this case does NOT see is a {@code country} that went
	 * back into the file beside the place, which would only make it count the name twice:
	 * that is a second control for a value the first one writes, and the frontend's own
	 * sweep refuses it ({@code forms/definitions.test.ts}).
	 */
	@Test
	void everyFieldTheFormDefinesIsOneThisRouteUnderstands() throws Exception {
		List<String> onTheForm = new ArrayList<>();

		for (JsonNode field : mapper.readTree(Files.readString(THE_MEMBERS_FORM)).path("fields")) {
			onTheForm.add(field.path("name").asString());

			if ("place".equals(field.path("type").asString())) {
				onTheForm.add("country");
			}
		}

		assertThat(onTheForm)
				.as("%s defines no field at all, so this compares nothing", THE_MEMBERS_FORM)
				.isNotEmpty();

		List<String> theRouteTakes = new ArrayList<>();

		for (RecordComponent one : TeamWriteApi.Proposed.class.getRecordComponents()) {
			theRouteTakes.add(one.getName());
		}

		/* BOTH DIRECTIONS AT ONCE, since 23.11.2026, when the form began to ask for the description
		   and the link and the list that excused them (`ASKED_FOR_BEFORE_THE_FORM_ASKS`) had nothing
		   left to excuse: a field on the form this route has no name for is dropped by Jackson with a
		   201, and a name this route takes that the form does not ask for is a field nobody fills. */
		assertThat(theRouteTakes)
				.as("the member's form and this route do not name the same fields")
				.containsExactlyInAnyOrderElementsOf(onTheForm);
	}

	/**
	 * THE DESCRIPTION IS AS LONG AS EVERY FORM THAT ASKS FOR IT ALLOWS, AND NO LONGER.
	 *
	 * <p>PDL P13, „[ODLUKE 23.11.2026 ...]", point 1: 360 characters, as a member's biography. The
	 * three forms that ask for it are read off the working tree, so a form whose box takes more than
	 * the route keeps is a member who types the 361st character and is refused after pressing.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"predlog-tima.form.json", "admin-tim.form.json"})
	void theDescriptionIsAsLongAsTheFormLetsItBe(String file) throws Exception {
		JsonNode bio = null;

		for (JsonNode field : mapper.readTree(Files.readString(THE_MEMBERS_FORM.resolveSibling(file)))
				.path("fields")) {
			if ("bio".equals(field.path("name").asString())) {
				bio = field;
			}
		}

		assertThat(bio).as("%s asks for no description", file).isNotNull();
		assertThat(bio.path("maxLength").asInt())
				.as("%s lets a description be a different length from the one the route keeps", file)
				.isEqualTo(TeamWriteApi.THE_LONGEST_DESCRIPTION);
	}

	@Test
	void aDescriptionOfThreeHundredAndSixtyIsKeptAndOneLongerIsRefused() throws Exception {
		assertThat(proposeAs(ME, form("  Opisani tim  ", " " + "a".repeat(360) + " ", "",
				"  Novosadsko Polje  ", "RS")).getStatus())
				.as("a description exactly as long as the form allows was refused, or the spaces"
						+ " round it were counted")
				.isEqualTo(201);
		assertThat(db.sql("select bio from team_proposal where name = ?").param("Opisani tim")
				.query(String.class).single())
				.isEqualTo("a".repeat(360));

		MockHttpServletResponse longer = proposeAs(ME, form("  Predugo opisani  ", "a".repeat(361),
				"", "  Novosadsko Polje  ", "RS"));

		assertThat(longer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(longer)).isEqualTo(TeamWriteApi.THE_TEXT_IS_TOO_LONG);
		assertThat(db.sql("select count(*) from team_proposal where name = ?")
				.param("Predugo opisani").query(Long.class).single())
				.isZero();
	}

	/**
	 * AND WHAT THE FORM REALLY SENDS REACHES THE MODERATOR.
	 *
	 * <p>The body below is written out with the form's own four names and nothing else -
	 * not built from {@code Proposed}, because a request built from the record would agree
	 * with the record whatever either of them said. That is the measurement the floor above
	 * cannot make: the floor says the names line up, this says the words arrive.
	 *
	 * <p>„Zasto ovaj tim" is what {@code teams.proposeNote} asks him, and
	 * {@code teams.proposeBody} draws it on the card. Answered 201 with it dropped, the
	 * member would be told his proposal was sent and the moderator would be shown a name
	 * and nothing else.
	 */
	@Test
	void whatTheFormSendsIsWhatTheModeratorReads() throws Exception {
		MockHttpServletResponse answer = proposeAs(ME, "{\"name\": \"  Pancevacki trkaci  \","
				+ " \"city\": \"  Pancevo  \", \"country\": \"RS\","
				+ " \"bio\": \"  Trcimo svake subote  \", \"link\": \"  https://pancevo.example  \"}");

		assertThat(answer.getStatus()).isEqualTo(201);

		assertThat(db.sql("select bio || ' ' || link from team_proposal where name = ?")
				.param("Pancevacki trkaci").query(String.class).single())
				.as("the description and the link the member wrote did not reach the proposal an"
						+ " approval copies them from")
				.isEqualTo("Trcimo svake subote https://pancevo.example");

		assertThat(db.sql("select v.body from verification v join team_proposal tp"
						+ " on tp.id = v.team_proposal_id where tp.name = ?")
				.param("Pancevacki trkaci").query(String.class).single())
				.as("the description was written into the queue row as well, a second home for it")
				.isEmpty();
	}

	private long countryKey() {
		return db.sql("select id from country where code = 'RS'").query(Long.class).single();
	}

	private long proposalIdNamed(String name) {
		return db.sql("select id from team_proposal where name = ?").param(name)
				.query(Long.class).single();
	}

	private long idIn(MockHttpServletResponse answer) throws Exception {
		return mapper.readTree(answer.getContentAsString()).path("id").asLong();
	}

	/**
	 * „IZADJI IZ TIMA", SENT THE WAY A BROWSER SENDS IT: no body and no content type.
	 *
	 * <p>Not {@link #sent}, which puts {@code application/json} and a body on every request
	 * it makes. A {@code DELETE} carries neither, and the difference is measurable rather
	 * than tidy: a {@code consumes} added to the mapping would match a request carrying a
	 * type and refuse this one, so a case that sent JSON would go on passing while the real
	 * button answered 404.
	 */
	private MockHttpServletResponse leaveAs(String memberNumber, String teamSlug)
			throws Exception {

		return http.perform(delete("/api/teams/" + teamId(teamSlug) + "/membership").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(memberNumber))))
				.andReturn().getResponse();
	}

	private long teamId(String slug) {
		return db.sql("select id from team where slug = ?").param(slug).query(Long.class).single();
	}

	/**
	 * EVERY MEMBERSHIP ROW THIS MEMBER HAS, WHOLE AND IN ORDER, as strings a case can read.
	 *
	 * <p>All of them and not the open one, which is the difference between the two things
	 * leaving can write: a membership that has BEGUN is still a row afterwards and one that
	 * has NOT is no row at all. Asked for „his open membership" instead, both answers would
	 * be „none" and the two branches would be one assertion.
	 *
	 * <p>The team, both seasons and the reason together, because each is a way the write
	 * could be wrong on its own: the wrong team ended, the wrong season written, or a row
	 * ended without saying why - which is the pair {@code team_membership_leaving_says_why}
	 * refuses one table along.
	 */
	private List<String> membershipsOf(String memberNumber) {
		return db.sql("select t.slug || ' ' || m.season_from || '-' || coalesce(m.season_to::text,"
						+ " 'open') || ' ' || coalesce(m.left_reason, 'still in it')"
						+ " from team_membership m join team t on t.id = m.team_id"
						+ " where m.competitor_id = ? order by m.id")
				.param(competitorId(memberNumber))
				.query(String.class).list();
	}

	/** Who is NAMED in the team's seat, which V11 keeps as a column that may be empty. */
	private String seatOf(String slug) {
		return db.sql("select coalesce(c.member_number, 'nobody') from team t"
						+ " left join competitor c on c.id = t.admin_id where t.slug = ?")
				.param(slug)
				.query(String.class).single();
	}

	/**
	 * A SECOND MEMBER OF THE TEAM BEING LEFT, WHICH IS THE ONE THING THE FIXTURE CANNOT GIVE.
	 *
	 * <p>{@code @BeforeEach} puts each of its two members in a team OF HIS OWN, so „his row in
	 * this team" and „every open row of this team" are the same row and neither write can be
	 * told from the other. <b>Measured by a review:</b> both statements in {@code leaving},
	 * the ending and the removal, stripped of {@code competitor_id = ?} and keyed on
	 * {@code team_id} alone, left all fifty-one cases green. <b>In production that is one
	 * member pressing a button and the WHOLE TEAM leaving</b>, each row carrying the reason
	 * „izašao iz tima".
	 *
	 * <p>It is added inside the cases that need it rather than to the fixture, because
	 * {@code theFixtureSeparatesTheAxesItSaysItSeparates} names exactly who holds an open
	 * membership and a third one would have to be written into that sentence as well - which
	 * would loosen the axis it is there to hold for forty other cases.
	 *
	 * @param seasonFrom his own, so that the team-mate is not a second copy of the leaver
	 */
	private void alsoInTheTeam(String memberNumber, String teamSlug, int seasonFrom) {
		competitor(memberNumber);
		account(memberNumber + "@primer.rs", memberNumber);
		inATeam(memberNumber, teamSlug, seasonFrom);
	}

	private void sitsInTheSeatOf(String memberNumber, String slug) {
		db.sql("update team set admin_id = (select id from competitor where member_number = ?)"
						+ " where slug = ?")
				.params(memberNumber, slug).update();
	}

	/**
	 * A MEMBERSHIP THAT HAS BEGUN IS ENDED WITH THIS SEASON AND NOT REMOVED.
	 *
	 * <p>Owner, 24.09.2026: „Iz tima se izlazi u istom prozoru u kom se i ulazi (1.10-31.12)",
	 * his reason being that „tim nosi bodove kroz sezonu, pa bi izlazak usred nje znacio da
	 * tabela u januaru i tabela u junu govore razlicito o istoj sezoni". So the row stays and
	 * says he was in the team for the whole of 2027, which V11's {@code season_to} spells as
	 * „the last season he is in it", and he is out of it from 2028.
	 *
	 * <p><b>This is the half a route that simply deleted the row would fail, and nothing else
	 * would notice.</b> A member gone from the table is a member gone from the season he ran
	 * in, and the table for 2027 would then say two different things in June and in November.
	 * So the case reads the ROW and not the absence of one.
	 *
	 * <p><b>And the team he leaves is not the only team, nor the one whose name is taken, nor
	 * the one anybody else is in</b> - the fixture keeps three - so „his membership ended" and
	 * „the table was emptied" are two different databases afterwards.
	 *
	 * <p><b>TWO MOMENTS AND NOT ONE, BECAUSE ON THIS FILE'S OWN DAY THE ANSWER HAS TWO
	 * SOURCES AND THEY ARE THE SAME NUMBER.</b> The fixture's clock reads October 2027 and
	 * {@link #IN_A_TEAM_NOW}'s membership begins in 2027, so „the season being run" and „the
	 * season the membership began in" are both 2027: a route writing
	 * {@code season_to = season_from} passes the first run and has ended every membership in
	 * the season it started. The second run is the same October a year later, where the two
	 * are 2028 and 2027, and only one of them is the answer.
	 *
	 * @param moment   the October the member presses in
	 * @param seasonTo the last season he is then in the team
	 */
	@ParameterizedTest
	@CsvSource({
			"2027-11-26T09:00:00Z, 2027, the season the membership also began in",
			"2028-11-26T09:00:00Z, 2028, a season that is not the one it began in"})
	void aMembershipThatHasBegunIsEndedWithThisSeasonAndNotRemoved(String moment, int seasonTo,
			String what) throws Exception {

		clock.moveTo(Instant.parse(moment));

		/* AND HE IS NOT THE ONLY ONE IN IT, which is what tells „his row in this team" from
		   „every open row of this team". Without it both statements in `leaving` may drop
		   `competitor_id` and nothing moves. */
		alsoInTheTeam(A_TEAM_MATE, THE_OTHER_TEAM, A_SEASON_ALREADY_RUNNING);

		long rowsBefore = howManyMemberships();

		assertThat(leaveAs(IN_A_TEAM_NOW, THE_OTHER_TEAM).getStatus())
				.as("a member inside the transfer window was refused the way out of his team")
				.isEqualTo(204);

		assertThat(membershipsOf(A_TEAM_MATE))
				.as("%s: the man beside him left the team he never pressed anything about, which"
						+ " is one member's button emptying a whole team", what)
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING
						+ "-open still in it");

		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.as("%s: the row was removed, or ended in the wrong season, or ended with the"
						+ " wrong reason", what)
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING + "-" + seasonTo
						+ " " + THE_REASON_A_MEMBER_LEAVING_WRITES);

		assertThat(howManyMemberships())
				.as("somebody else's membership went with his")
				.isEqualTo(rowsBefore);

		assertThat(membershipsOf(HAS_A_TEAM))
				.as("the other member's membership was touched")
				.containsExactly(HIS_TEAM + " " + A_SEASON_STILL_TO_COME + "-open still in it");
	}

	/**
	 * A MEMBERSHIP THAT HAS NOT BEGUN IS REMOVED RATHER THAN ENDED.
	 *
	 * <p>The ordinary case rather than an edge, and that is the point of it: joining writes
	 * {@code season_from = }{@link SeasonClock#seasonBeingPaidFor}, which inside the transfer
	 * window is NEXT year, so a member who joined in October and changed his mind in November
	 * has a membership that begins in a season nobody has run.
	 *
	 * <p>Ended with {@code season_to}, the smallest number the schema would take is
	 * {@code season_from} itself, and such a row says he WAS in the team for a season he
	 * never saw. There is no history in it to keep.
	 *
	 * <p><b>Both halves of this axis are in the fixture and they differ in nothing but the
	 * season</b>: {@link #IN_A_TEAM_NOW} began in 2027 and {@link #HAS_A_TEAM} begins in 2029,
	 * and the two cases read two different databases afterwards. A route that always ended the
	 * row fails here on the constraint; one that always removed it fails the case above.
	 */
	@Test
	void aMembershipThatHasNotBegunIsRemovedRatherThanEnded() throws Exception {
		/* THE SAME TEAM-MATE AS ON THE OTHER BRANCH, and for the identical reason: the
		   removal may lose `competitor_id` too, and a team of one cannot see it. */
		alsoInTheTeam(A_TEAM_MATE, HIS_TEAM, A_SEASON_STILL_TO_COME);

		long rowsBefore = howManyMemberships();

		assertThat(leaveAs(HAS_A_TEAM, HIS_TEAM).getStatus()).isEqualTo(204);

		assertThat(membershipsOf(HAS_A_TEAM))
				.as("a membership that never began was kept, saying he was in the team for a"
						+ " season he never saw")
				.isEmpty();

		assertThat(membershipsOf(A_TEAM_MATE))
				.as("the man beside him was removed from the team he never pressed anything"
						+ " about, which is one member's button emptying a whole team")
				.containsExactly(HIS_TEAM + " " + A_SEASON_STILL_TO_COME + "-open still in it");

		assertThat(howManyMemberships()).isEqualTo(rowsBefore - 1);

		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.as("the other member's membership went with his")
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING
						+ "-open still in it");
	}

	/**
	 * AND WHEN THE REMOVED MEMBERSHIP WAS THE LAST ONE, THE TEAM GOES WITH IT.
	 *
	 * <p>Owner, PDL P13a, 25.09.2026: „I tim (ako nema više ni jednog člana) i par (ako nema
	 * bar jednog člana) nestaju sa spiska", choosing out of three offered answers that the
	 * team goes of its own accord rather than waiting for an administrator or for the job of
	 * 1 January. This is the branch that can reach it from here: the case above is the same
	 * request with a team-mate beside him, and it measures that the team STAYS.
	 *
	 * <p><b>Three teams are read and not one</b>, which is what makes the assertion about
	 * this team rather than about deleting teams: {@link #THE_OTHER_TEAM} has a member whose
	 * membership has begun, {@link #TAKEN_ADDRESS} has never had a member at all, and neither
	 * may move because of a request about a third.
	 */
	@Test
	void aTeamGoesWhenTheMembershipRemovedFromItWasTheLastOne() throws Exception {
		assertThat(leaveAs(HAS_A_TEAM, HIS_TEAM).getStatus()).isEqualTo(204);

		assertThat(teamsThatExist())
				.as("the team he was the last of is still on the list, or a team that had"
						+ " nothing to do with him went instead")
				.containsExactlyInAnyOrder(TAKEN_ADDRESS, THE_OTHER_TEAM);
	}

	/**
	 * AND THE MESSAGE THAT TEAM HAD PUT IN SOMEBODY ELSE'S INBOX STAYS THERE, WHICH IS AN
	 * OWNER'S DECISION AND WAS A HOLE DOWN ALL THREE ROADS AT ONCE.
	 *
	 * <p>PDL, 06.09.2026: „**Poruka sa pozivom ostaje u sandučetu, sa razlogom umesto
	 * dugmadi.** Ne briše se: brisanje poruke iz tuđeg sandučeta je brisanje istorije, a
	 * pitanje „šta se desilo sa onim pozivom" mora da ima odgovor." A chain of two cascades
	 * took it instead - V12's {@code team_invitation_team_fk} and V13's
	 * {@code message_team_invitation_fk} - and {@link ATeamGoesWithItsLastMember} now empties
	 * the pointer first, which is {@code TeamJoiningWriteApi.theInvitationIsOver}'s shape.
	 *
	 * <p><b>BOTH HALVES OF WHAT „STAYS" MEANS, because either on its own would pass the wrong
	 * code.</b> The row is still in his inbox AND it is no longer a question: a statement that
	 * deleted the invitation without emptying the pointer takes the row, and one that left the
	 * pointer alone would leave a button pointing at a team that is not there, which is what
	 * V13's own note refuses.
	 *
	 * <p><b>The man asked is {@link #ME} and not the man leaving</b>, which is the axis this
	 * case cannot do without: {@code message_to_fk} is {@code on delete cascade} as well, so an
	 * invitation to somebody the request removes would lose its message to HIM and the
	 * assertion would be about the wrong cascade.
	 *
	 * <p><b>And a second team is holding a second invitation the whole time</b>
	 * ({@link #THE_OTHER_TEAM}, untouched by this request), so „his message survived" is told
	 * from „nothing in the table was touched", and a statement emptying every pointer there is
	 * fails on it.
	 */
	@Test
	void theInvitationThatTeamHadSentStaysInTheInboxWhenTheTeamGoes() throws Exception {
		AnInvitationSent his = anInvitationInTheInboxOf(HIS_TEAM, ME);
		AnInvitationSent somebodyElses = anInvitationInTheInboxOf(THE_OTHER_TEAM, FIRST_WRITTEN);

		assertThat(leaveAs(HAS_A_TEAM, HIS_TEAM).getStatus()).isEqualTo(204);

		assertThat(teamsThatExist()).as("the team did not go, so this case measures nothing")
				.containsExactlyInAnyOrder(TAKEN_ADDRESS, THE_OTHER_TEAM);

		assertThat(messageStands(his.message()))
				.as("the invited member's message was deleted out of his inbox with the team")
				.isTrue();
		assertThat(pointerOf(his.message()))
				.as("the message still offers a button about an invitation into a team that is"
						+ " gone")
				.isNull();
		assertThat(invitationStands(his.invitation()))
				.as("the invitation row outlived the team that sent it")
				.isFalse();

		assertThat(messageStands(somebodyElses.message()))
				.as("a message about a team this request never touched went too")
				.isTrue();
		assertThat(pointerOf(somebodyElses.message()))
				.as("a live invitation of a standing team lost its buttons")
				.isEqualTo(somebodyElses.invitation());
	}

	/**
	 * AND A TEAM THAT STAYS KEEPS ITS QUESTION A QUESTION, WHICH IS THE OTHER SIDE OF THE SAME
	 * CONDITION AND THE ONE AN EMPTYING WITHOUT IT WOULD BREAK.
	 *
	 * <p>{@code goIfEmpty} is asked about this team either way - the route calls it after every
	 * leave - and the team is spared because somebody is still in it. The emptying must be
	 * spared with it: run unconditionally, it would take the buttons off an invitation of a
	 * team that is standing, every time anybody left it. That is why the condition is one
	 * string read by both statements ({@code ATeamGoesWithItsLastMember.AND_NOBODY_IS_LEFT})
	 * rather than written out beside one of them.
	 *
	 * <p><b>The team-mate is written by this case rather than put in the fixture</b>, the same
	 * reason {@link #alsoInTheTeam} gives for the two cases that already use him.
	 */
	@Test
	void aTeamKeptByAnotherMemberKeepsItsInvitationAQuestion() throws Exception {
		alsoInTheTeam(A_TEAM_MATE, HIS_TEAM, A_SEASON_STILL_TO_COME);

		AnInvitationSent open = anInvitationInTheInboxOf(HIS_TEAM, ME);

		assertThat(leaveAs(HAS_A_TEAM, HIS_TEAM).getStatus()).isEqualTo(204);

		assertThat(teamsThatExist()).as("the team went, so there is no standing team to measure")
				.containsExactlyInAnyOrder(TAKEN_ADDRESS, HIS_TEAM, THE_OTHER_TEAM);

		assertThat(messageStands(open.message())).isTrue();
		assertThat(pointerOf(open.message()))
				.as("a standing team's open invitation stopped being a question because"
						+ " somebody else left it")
				.isEqualTo(open.invitation());
	}

	/**
	 * AND ITS LOGO GOES WITH IT, ROW AND FILE, THROUGH THE OTHER OF THE TWO ROADS A TEAM CAN
	 * EMPTY BY.
	 *
	 * <p>{@link ATeamGoesWithItsLastMember} is one method reached by two callers - a member
	 * deleted ({@code CompetitorWriteApi}) or a member who walks out (this route) - and its own
	 * class note names the fault of two homes for one fact. {@code CompetitorWriteApiTest}
	 * already measures the logo going by the first road; this measures the same method through
	 * the second, with a real file on disk, which is the branch that road alone exercises.
	 *
	 * <p>This is {@code ATeamGoesWithItsLastMember}'s own reasoning rather than a decision - no
	 * entry in either journal names a team's logo when the team disappears.
	 */
	@Test
	void theTeamsLogoGoesWithItWhenTheLastMembershipIsRemoved() throws Exception {
		long logo = photo();
		db.sql("update team set logo_id = ? where slug = ?").params(logo, HIS_TEAM).update();

		Files.createDirectories(Path.of(folder));
		Path file = Path.of(folder).resolve(String.valueOf(logo));
		Files.write(file, "bajtovi znaka tima".getBytes());

		assertThat(leaveAs(HAS_A_TEAM, HIS_TEAM).getStatus()).isEqualTo(204);

		assertThat(file).as("a file does not come back, so it waits for the going to be kept").exists();
		/* This case is never committed: what waits for that is run by hand. */
		TransactionSynchronizationUtils.triggerAfterCommit();

		assertThat(photoRowExists(logo))
				.as("the emptied team's logo row survived the team it belonged to")
				.isFalse();
		assertThat(Files.exists(file))
				.as("the emptied team's logo file survived the team it belonged to")
				.isFalse();
	}

	/**
	 * AND THE LOGO'S ROW IS STILL REMOVED WHEN ITS FILE WILL NOT LEAVE THE DISK, THE THIRD WAY
	 * {@code takeAwayTheFileOf} CAN GO.
	 *
	 * <p>A member and a team of his own, self-contained rather than reusing {@link #HIS_TEAM} -
	 * that team is spent by {@link #theTeamsLogoGoesWithItWhenTheLastMembershipIsRemoved}
	 * proving the ordinary success, and a second fault forced on the same team in the same run
	 * would not be a second case.
	 *
	 * <p><b>Forced the same way {@code TheRemovalStandsEvenWhenTheFileWontGoTest} forces it for
	 * {@code MePhotoApi}</b>: a non-empty directory where the file should be, which
	 * {@code Files.deleteIfExists} refuses to remove. The fault is logged and swallowed rather
	 * than thrown, so the leave itself still answers 204.
	 */
	@Test
	void theTeamsLogoIsRemovedEvenWhenItsFileCannotLeaveTheDisk() throws Exception {
		String member = "000700";
		String teamSlug = "tim-cija-slika-ne-moze-da-ode";

		competitor(member);
		team(teamSlug, "Tim cija slika ne moze da ode");
		inATeam(member, teamSlug, A_SEASON_STILL_TO_COME);
		account("nemoguc-fajl@primer.rs", member);

		long logo = photo();
		db.sql("update team set logo_id = ? where slug = ?").params(logo, teamSlug).update();

		Files.createDirectories(Path.of(folder));
		Path blocked = Path.of(folder).resolve(String.valueOf(logo));
		Files.createDirectory(blocked);
		Files.writeString(blocked.resolve("nemoguce-obrisati.txt"), "x");

		assertThat(leaveAs(member, teamSlug).getStatus())
				.as("a fault removing the team's logo file stopped a leave the schema allows")
				.isEqualTo(204);

		assertThat(photoRowExists(logo))
				.as("the team's logo row survived even though its file could not be removed"
						+ " from disk")
				.isFalse();

		// The file waits for the commit, and this case is rolled back: what waits is run here by hand, so
		// that the fault is met and swallowed inside this case and not nowhere.
		TransactionSynchronizationUtils.triggerAfterCommit();
		assertThat(blocked)
				.as("the file was removable after all, so this case forced no fault")
				.exists();
	}

	/**
	 * A TEAM WHOSE LAST MEMBERSHIP WAS MERELY ENDED STAYS, AND IT STAYS UNTIL THE SEASON
	 * TURNS.
	 *
	 * <p><b>This is the boundary of the rule above and the one case that separates the two
	 * readings of „empty".</b> Three resources already answer which team a member is in as
	 * {@code m.season_to is null} ({@code CompetitorApi}, {@code MeApi}, {@code TeamApi}'s
	 * {@code standing}), and asked that way here the team below would go TODAY - in October,
	 * while V11's row still says he is in it, because {@code season_to} is „the last season
	 * he is in it" and that season is the one being run.
	 *
	 * <p><b>{@link #IN_A_TEAM_NOW} is alone in {@link #THE_OTHER_TEAM} on purpose.</b> With a
	 * team-mate the team would survive for a reason that has nothing to do with the
	 * condition, and the mutation that swaps „any row" for „any OPEN row" would pass.
	 *
	 * <p>What the wait costs is written down in {@code ATeamGoesWithItsLastMember}: between
	 * October and 1 January that team is drawn with nobody in it, and what ends the gap is
	 * the job of 1 January at 16:00 CET that PDL P13, 19.09.2026 decided and nothing has
	 * written.
	 */
	@Test
	void aTeamWhoseLastMembershipWasEndedRatherThanRemovedStays() throws Exception {
		assertThat(leaveAs(IN_A_TEAM_NOW, THE_OTHER_TEAM).getStatus()).isEqualTo(204);

		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.as("the row this case rests on is not the row it thinks it is")
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING + "-"
						+ A_SEASON_ALREADY_RUNNING + " " + THE_REASON_A_MEMBER_LEAVING_WRITES);

		assertThat(teamsThatExist())
				.as("a team he is in until 31 December was taken away from him in October")
				.containsExactlyInAnyOrder(TAKEN_ADDRESS, HIS_TEAM, THE_OTHER_TEAM);
	}

	/** Every team there is, by address, in an order that is total. */
	private List<String> teamsThatExist() {
		return db.sql("select slug from team order by slug").query(String.class).list();
	}

	/**
	 * AND WHAT LEAVING BUYS HIM IS THE NEXT SEASON, WHICH IS THE TWO READINGS AGREEING.
	 *
	 * <p>„Nema tim" is read off the record (PDL, 05.09.2026), and the record after leaving is
	 * a membership ENDED in the season being run. {@code Membership.standsInTheWayOfJoiningIn}
	 * is the one place that turns it back into an answer, and the answer has to be: not for
	 * this season, yes for the next. That is the whole of what the transfer window is for.
	 *
	 * <p><b>It is measured through {@code POST /api/teams} rather than asserted</b>, because
	 * the two readings live in two places - this route writes {@code season_to} and that one
	 * reads it - and a case over one of them alone cannot see them drift. Narrow the write to
	 * „remove the row" and this passes for the wrong reason; widen the read to „has an open
	 * membership" and it passes while a member founds a second team for a season he is still
	 * in one for.
	 */
	@Test
	void leavingFreesHimForTheNextSeasonAndTheDatabaseAgrees() throws Exception {
		assertThat(proposeAs(IN_A_TEAM_NOW, naming("Zimski trkaci")).getStatus())
				.as("a member who is in a team was allowed to found another")
				.isEqualTo(404);

		assertThat(leaveAs(IN_A_TEAM_NOW, THE_OTHER_TEAM).getStatus()).isEqualTo(204);

		assertThat(proposeAs(IN_A_TEAM_NOW, naming("Zimski trkaci")).getStatus())
				.as("a member who has left is still held by the team he left")
				.isEqualTo(201);

		assertThat(db.sql("select count(*) from team_membership where competitor_id = ?"
						+ " and int4range(season_from, coalesce(season_to + 1, 2147483647))"
						+ " && int4range(?, 2147483647)")
				.params(competitorId(IN_A_TEAM_NOW), A_SEASON_ALREADY_RUNNING + 1)
				.query(Long.class).single())
				.as("the row he left behind still covers the season he would join for, which is"
						+ " the range team_membership_one_team_at_a_time refuses")
				.isZero();
	}

	/**
	 * THE ADMINISTRATOR'S SEAT EMPTIES WHEN IT IS HE WHO LEAVES, AND NOBODY ELSE'S DOES.
	 *
	 * <p>PDL P13, 11.08.2026: „Kad je administrator tima obrisan na zahtev ili
	 * diskvalifikovan, biva isto sto i kad ode sam", and PDL „Inkrement 133", 04.09.2026:
	 * „Administrator tima je onaj ko je tim osnovao, a kad se mesto isprazni preuzima ga clan
	 * koji je najduze u timu." V11 keeps {@code admin_id} as the record of who was NAMED -
	 * „It EMPTIES rather than blocking anything" - so leaving nulls it and the query that
	 * already answers succession takes it from there.
	 *
	 * <p><b>THREE SEATS, AND ONE OF THEM IS HIS OWN IN A TEAM HE IS NOT LEAVING.</b> Each is
	 * a way the condition {@code where id = ? and admin_id = ?} could be written with one
	 * half missing, and no two of them can be told apart by a fixture with one seat in it:
	 *
	 * <ul>
	 * <li><b>The team he leaves, where he sits</b> - the seat must empty.
	 * <li><b>Another team where HE sits and which he is not leaving</b> - the seat must
	 * stay, which is what {@code and id = ?} is for. A seat naming somebody who is not in
	 * the team is not a broken row: V11 keeps {@code admin_id} as who was NAMED and
	 * {@link TeamApi} works succession out from the roster, so this is an ordinary state and
	 * leaving a DIFFERENT team says nothing about it.
	 * <li><b>A team where somebody else sits</b> - the seat must stay, which is what
	 * {@code and admin_id = ?} is for.
	 * </ul>
	 */
	@Test
	void theAdministratorsSeatEmptiesWhenHeLeavesAndNobodyElsesDoes() throws Exception {
		sitsInTheSeatOf(IN_A_TEAM_NOW, THE_OTHER_TEAM);
		sitsInTheSeatOf(IN_A_TEAM_NOW, TAKEN_ADDRESS);
		sitsInTheSeatOf(HAS_A_TEAM, HIS_TEAM);

		assertThat(leaveAs(IN_A_TEAM_NOW, THE_OTHER_TEAM).getStatus()).isEqualTo(204);

		assertThat(seatOf(THE_OTHER_TEAM))
				.as("the seat still names a member who has left the team")
				.isEqualTo("nobody");

		assertThat(seatOf(TAKEN_ADDRESS))
				.as("his seat in a team he did NOT leave was emptied, which is leaving one team"
						+ " costing him another")
				.isEqualTo(IN_A_TEAM_NOW);

		assertThat(seatOf(HIS_TEAM))
				.as("another team's seat was emptied by somebody leaving a third one")
				.isEqualTo(HAS_A_TEAM);
	}

	/**
	 * AND A MEMBER WHO IS NOT IN THE SEAT LEAVES IT EXACTLY WHERE IT IS.
	 *
	 * <p>The other state of the same axis, and it is the one a route with no condition at all
	 * would fail: written {@code set admin_id = null where id = ?}, the ordinary member
	 * walking out takes the administrator's title with him.
	 */
	@Test
	void aMemberWhoIsNotInTheSeatLeavesItWhereItIs() throws Exception {
		sitsInTheSeatOf(HAS_A_TEAM, THE_OTHER_TEAM);

		assertThat(leaveAs(IN_A_TEAM_NOW, THE_OTHER_TEAM).getStatus()).isEqualTo(204);

		assertThat(seatOf(THE_OTHER_TEAM))
				.as("an ordinary member leaving took the administrator's seat with him")
				.isEqualTo(HAS_A_TEAM);
	}

	/**
	 * LEAVING HAPPENS ONLY INSIDE THE TRANSFER WINDOW, AND THE MEMBERSHIP IS UNTOUCHED
	 * OUTSIDE IT.
	 *
	 * <p>Owner, 24.09.2026: the same window joining is in. The four moments are
	 * {@code aTeamIsFoundedOnlyInsideTheTransferWindow}'s, to the minute, because it is the
	 * same window read for the other direction - and they are the minutes on either side of
	 * midnight in BELGRADE, which is ADL A36 O2 written as two failures rather than as a
	 * comment: a server reading its own zone accepts the last request before the window and
	 * refuses the first inside it.
	 *
	 * <p><b>And the refusal carries a reason, which the founding one does not.</b> There the
	 * window is one of two refusals told apart and a member is not to learn which stopped him;
	 * here the only caller who gets this far is somebody the portal agrees is in this team,
	 * asking about his own membership, so there is nothing left to hide.
	 *
	 * <p><b>AND IT IS ASKED OF BOTH MEMBERS, BECAUSE THE WINDOW GUARDS TWO BRANCHES AND A
	 * REVIEW FOUND ONLY ONE OF THEM MEASURED.</b> Leaving writes one of two things - it ends
	 * a membership that has begun, or it removes one that has not - and pressed only as
	 * {@link #IN_A_TEAM_NOW} this case covered three of the four cells: begun inside,
	 * begun outside, not-begun inside. Moving the window's question onto
	 * {@code his.get().covers(running)}, so that it guarded the ending alone, left all
	 * fifty-one cases green. <b>What that costs in production:</b> a member who joined a team
	 * in October for next season could delete that membership in June, which is the thing the
	 * owner's decision of 24.09.2026 exists to stop.
	 *
	 * @param who      which member presses, and therefore which of the two branches is asked
	 * @param expected 204 inside the window, 409 outside it
	 */
	@ParameterizedTest
	@CsvSource({
			"2027-10-14T21:59:00Z, 000500, 409, a begun membership, last minute of 14 October",
			"2027-11-20T23:00:00Z, 000500, 204, a begun membership, 15 October opening",
			"2027-12-31T22:59:00Z, 000500, 204, a begun membership, last minute of December",
			"2027-12-31T23:00:00Z, 000500, 409, a begun membership, 1 January opening",
			"2027-10-14T21:59:00Z, 000200, 409, a membership NOT begun, September",
			"2027-06-15T10:00:00Z, 000200, 409, a membership NOT begun, the middle of June",
			"2027-11-26T09:00:00Z, 000200, 204, a membership NOT begun, inside the window"})
	void aMemberLeavesHisTeamOnlyInsideTheTransferWindow(String moment, String who, int expected,
			String what) throws Exception {

		clock.moveTo(Instant.parse(moment));

		MockHttpServletResponse answer = leaveAs(who, teamOf(who));

		assertThat(answer.getStatus())
				.as("%s (%s) was answered wrongly", what, moment)
				.isEqualTo(expected);

		if (expected == 409) {
			assertThat(reasonIn(answer))
					.as("%s: the member was refused without being told what stopped him", what)
					.isEqualTo(TeamWriteApi.THE_WINDOW_IS_SHUT);

			assertThat(membershipsOf(who))
					.as("%s: the membership was written to on a day the window is shut", what)
					.containsExactly(theOpenMembershipOf(who));
		}
	}

	/** Which team each of the two members in the fixture is in. */
	private static String teamOf(String memberNumber) {
		return IN_A_TEAM_NOW.equals(memberNumber) ? THE_OTHER_TEAM : HIS_TEAM;
	}

	/** And what his untouched row reads as, which is the two halves of the axis apart. */
	private static String theOpenMembershipOf(String memberNumber) {
		return IN_A_TEAM_NOW.equals(memberNumber)
				? THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING + "-open still in it"
				: HIS_TEAM + " " + A_SEASON_STILL_TO_COME + "-open still in it";
	}

	/**
	 * A TEAM HE IS NOT IN ANSWERS WHAT AN ADDRESS THAT IS NOT THERE ANSWERS.
	 *
	 * <p>ADL A8: „prijavljen kome pravo nedostaje dobija 404, isti odgovor kao da adresa ne
	 * postoji." Four callers and one answer - a member in no team at all, a member in a
	 * DIFFERENT team, a team key nobody carries, and a member whose fee has lapsed - so a
	 * caller walking the keys learns neither which teams exist nor who is in them.
	 *
	 * <p><b>The second of the four is the one that matters</b>: a route that read „his open
	 * membership" and ignored the team in the address would end the wrong team's membership
	 * and answer 204, and a fixture with one team in it could not tell the two apart.
	 *
	 * <p><b>AND IT IS ASKED ON A DAY THE WINDOW IS SHUT AS WELL, WHICH IS THE ORDER OF THE TWO
	 * REFUSALS AND NOT A REPETITION.</b> {@code leaving} settles „is this membership yours"
	 * BEFORE it looks at the calendar, and a review found that nothing said so: every 404 case
	 * stood on a day inside the window, so asking the window first left all fifty-one green.
	 * <b>What it costs when they are the wrong way round:</b> in June a stranger asking about
	 * somebody else's team is answered 409 with a body naming the transfer window, while the
	 * same request in October is answered an empty 404 - and the difference between those two
	 * answers is ADL A8's whole subject, a caller learning that an address is there for
	 * somebody.
	 *
	 * @param moment the day the caller asks on, inside the window and outside it
	 */
	@ParameterizedTest
	@CsvSource({
			"2027-11-26T09:00:00Z, inside the transfer window",
			"2027-06-15T10:00:00Z, the middle of June, with the window shut"})
	void aTeamHeIsNotInAnswersWhatAnAddressThatIsNotThereAnswers(String moment, String what)
			throws Exception {

		clock.moveTo(Instant.parse(moment));

		long rowsBefore = howManyMemberships();

		MockHttpServletResponse noTeamAtAll = leaveAs(ME, THE_OTHER_TEAM);

		assertThat(noTeamAtAll.getStatus()).isEqualTo(404);
		assertThat(noTeamAtAll.getContentAsString())
				.as("the refusal said something, and there is nothing here to say")
				.isEmpty();

		assertThat(leaveAs(IN_A_TEAM_NOW, HIS_TEAM).getStatus())
				.as("a member ended his membership of a team that was not the one in the address")
				.isEqualTo(404);

		assertThat(http.perform(delete("/api/teams/" + (teamId(THE_OTHER_TEAM) + 100_000)
						+ "/membership").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(IN_A_TEAM_NOW))))
				.andReturn().getResponse().getStatus())
				.as("a team key nobody carries is told apart from a team he is not in")
				.isEqualTo(404);

		assertThat(howManyMemberships()).as("a membership went").isEqualTo(rowsBefore);
		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING
						+ "-open still in it");
	}

	/**
	 * AND AN ACCOUNT THAT NAMES NO MEMBER LEAVES NOTHING EITHER.
	 *
	 * <p>V23 lets {@code account.competitor_id} be null for „a moderator who does not race,
	 * which is the ordinary case and not a fault". There is nobody here whose membership this
	 * could be, so the answer is {@code propose}'s and {@link InboxApi}'s: 404 with nothing in
	 * it, by ADL A8.
	 *
	 * <p><b>This case exists because the coverage gate found the branch, not because the
	 * branch looked doubtful.</b> {@code JaCoCo} reported one line and one of two branches
	 * uncovered in {@code TeamWriteApi.leave}, and it was exactly this one: {@code propose}
	 * asks the same first question and has been measured since it was written, while the way
	 * out asked it and nobody ever arrived. A branch nothing reaches is a branch nothing holds
	 * - swap the {@code return away()} for anything at all and no case moves.
	 *
	 * <p>{@code PairWriteApi.breakUp} asks the identical question and
	 * {@code anAccountThatNamesNoMemberEndsNothing} is its case, which is why the report named
	 * one class and not two. The class was swept in both routes rather than in the one that
	 * was red.
	 */
	@Test
	void anAccountThatNamesNoMemberLeavesNothing() throws Exception {
		long rowsBefore = howManyMemberships();

		MockHttpServletResponse answer = http.perform(
						delete("/api/teams/" + teamId(THE_OTHER_TEAM) + "/membership").with(csrf())
								.cookie(new Cookie(SessionCookie.NAME,
										sessions.get(MODERATOR_WHO_DOES_NOT_RACE).secret())))
				.andReturn().getResponse();

		assertThat(answer.getStatus())
				.as("an account with no member behind it reached a membership that is not his")
				.isEqualTo(404);

		assertThat(answer.getContentAsString())
				.as("the refusal explains itself, and the owner deleted the sentence that did"
						+ " (PDL P13, 05.09.2026)")
				.isEmpty();

		assertThat(howManyMemberships())
				.as("a membership went on behalf of an account that names nobody")
				.isEqualTo(rowsBefore);

		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING
						+ "-open still in it");
	}

	/**
	 * A MEMBER WHOSE FEE HAS LAPSED IS NOBODY AT THIS ADDRESS.
	 *
	 * <p>PDL P13, 19.09.2026: „Clan kome je istekla clanarina dopire samo do strane za obnovu,
	 * i automatski ispada iz svih timova i parova kad pocne sezona... jer se sve akcije za
	 * njega brane." Leaving a team is such an action, and he needs no route for it: the same
	 * decision has him falling out of every team when the season turns.
	 */
	@Test
	void aMemberWhoseFeeHasLapsedIsNobodyAtThisAddress() throws Exception {
		/* HE DID NOT RENEW, which since AF-1 is the season taken away. */
		db.sql("delete from membership where competitor_id = (select id from competitor where member_number = ?)")
				.param(IN_A_TEAM_NOW).update();

		assertThat(leaveAs(IN_A_TEAM_NOW, THE_OTHER_TEAM).getStatus())
				.as("a member whose fee has lapsed reached a route that is not the renewal page")
				.isEqualTo(404);

		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING
						+ "-open still in it");
	}

	/**
	 * AND A STRANGER IS REFUSED BY THE CHAIN, BEFORE THIS CLASS RUNS.
	 *
	 * <p>401 and not 404, which is ADL A8's other half. The path is worth a word: it sits
	 * UNDER {@code /api/teams}, which is on {@link ApiSecurity#READ_BY_ANYBODY}, and that list
	 * holds whole addresses rather than prefixes - so this sub-path was never open to a
	 * visitor for any verb.
	 */
	@Test
	void somebodyWhoIsNotSignedInIsAskedToLeaveNothing() throws Exception {
		assertThat(http.perform(delete("/api/teams/" + teamId(THE_OTHER_TEAM) + "/membership")
						.with(csrf()))
				.andReturn().getResponse().getStatus())
				.as("a stranger reached a write under an address opened for reading")
				.isEqualTo(401);

		assertThat(membershipsOf(IN_A_TEAM_NOW))
				.containsExactly(THE_OTHER_TEAM + " " + A_SEASON_ALREADY_RUNNING
						+ "-open still in it");
	}

	/**
	 * „OBRISI": THE TEAM'S OWN ADMINISTRATOR TAKES IT AWAY, AND HE IS THE ONE IN THE SEAT
	 * RATHER THAN THE ONE WHO HAS BEEN IN IT LONGEST.
	 *
	 * <p>Owner, 04.09.2026: „Na strani tima, administrator tog tima ima „Izmeni" i „Obrisi".
	 * Nijedan drugi clan ih ne vidi", and „„Obrisi" trazi potvrdu pa brise tim i bodove tog
	 * tima iz tabele za tu sezonu."
	 *
	 * <p><b>{@link #THE_SEAT} joined LATER than {@link #THE_LONGEST}</b>, so this is not the
	 * arm of the rule a fixture gets right by accident: read as „whoever has been in it
	 * longest" with no regard for the seat, this case answers 404 and the next one 204, which
	 * is both of them the wrong way round.
	 *
	 * <p><b>Three teams stand afterwards and they are named</b>, so „a team went" cannot be
	 * satisfied by a statement that lost its key and emptied the table.
	 */
	@Test
	void theTeamsOwnAdministratorTakesItAway() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(deleteTheTeamAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO)).getStatus())
				.as("the member sitting in the team's seat could not delete his own team")
				.isEqualTo(204);

		assertThat(teamsThatExist())
				.as("the wrong team went, or every team did")
				.containsExactlyInAnyOrder(TAKEN_ADDRESS, HIS_TEAM, THE_OTHER_TEAM);
	}

	/**
	 * AND A MEMBER WHO IS IN THAT TEAM AND DOES NOT ADMINISTER IT IS TOLD THERE IS NOTHING
	 * THERE.
	 *
	 * <p>„Nijedan drugi clan ih ne vidi" (owner, 04.09.2026), answered 404 rather than 403 by
	 * ADL A8, 13.09.2026: „prijavljen kome pravo nedostaje dobija 404, isti odgovor kao da
	 * adresa ne postoji."
	 *
	 * <p><b>He is genuinely IN the team, which is what makes this a case at all.</b> A
	 * stranger to the team would be refused by any reading of the rule, including a wrong one
	 * that asks „is he a member of it" instead of „does he administer it". This member
	 * satisfies the first and not the second.
	 */
	@Test
	void aMemberOfTheTeamWhoDoesNotAdministerItIsToldNothingIsThere() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		MockHttpServletResponse answer =
				deleteTheTeamAs("najduze-u-timu@primer.rs", teamId(A_TEAM_WITH_TWO));

		assertThat(answer.getStatus())
				.as("a member who does not administer the team deleted it anyway")
				.isEqualTo(404);

		assertThat(answer.getContentAsString())
				.as("the refusal said which teams exist and who runs them")
				.isEmpty();

		assertThat(teamsThatExist())
				.contains(A_TEAM_WITH_TWO);
	}

	/**
	 * AND THE ADMINISTRATION PRESSES THE SAME BUTTON, BY BOTH OF THE TWO ROADS IT HAS.
	 *
	 * <p>PDL P13b, owner, 25.09.2026: „Superadmin i moderator sa pravom nad timovima imaju
	 * isto dugme i iste posledice kao administrator tog tima." The two arrive differently -
	 * one holds {@code entity:teams} as a ticked box, the other holds every right there is
	 * because {@code role.rights_mode} is {@code all} - and a route asking the wrong one of
	 * those two questions passes for one and fails for the other.
	 *
	 * <p><b>Neither of them names a member at all</b>, which is V23's ordinary moderator, so
	 * this cannot be satisfied by a rule that quietly reads the roster.
	 */
	@ParameterizedTest
	@ValueSource(strings = {MODERATOR_OVER_TEAMS, THE_SUPERADMIN})
	void theAdministrationPressesTheSameButton(String who) throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(deleteTheTeamAs(who, teamId(A_TEAM_WITH_TWO)).getStatus())
				.as("%s could not delete a team", who)
				.isEqualTo(204);

		assertThat(teamsThatExist())
				.containsExactlyInAnyOrder(TAKEN_ADDRESS, HIS_TEAM, THE_OTHER_TEAM);
	}

	/**
	 * AND A MODERATOR WHO HOLDS A BOX THAT IS NOT THIS ONE IS TOLD NOTHING IS THERE, WHICH IS
	 * THE AXIS AN EMPTY-HANDED MODERATOR CANNOT SEPARATE.
	 *
	 * <p>He holds {@link #SOME_OTHER_BOX} and is refused; the one above holds
	 * {@code entity:teams} and is not. Without this case a route asking
	 * {@code mayDoAnything()} - „is he a moderator at all" - would pass every case in this
	 * file while every moderator in the portal could delete any team there is.
	 */
	@Test
	void aModeratorHoldingSomeOtherBoxIsToldNothingIsThere() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(deleteTheTeamAs(MODERATOR_OVER_SOMETHING_ELSE, teamId(A_TEAM_WITH_TWO))
				.getStatus())
				.as("a moderator trusted with events deleted a team")
				.isEqualTo(404);

		assertThat(teamsThatExist()).contains(A_TEAM_WITH_TWO);
	}

	/**
	 * AND AN ACCOUNT THAT NAMES NO MEMBER AND HOLDS NO BOX DELETES NOTHING, which is the
	 * branch where both ways in are shut at once.
	 *
	 * <p>{@link #MODERATOR_WHO_DOES_NOT_RACE} is a moderator with not one tick, so
	 * {@code entity:teams} is false; and he names no member, so there is nobody for the
	 * team's own rule to be asked about. Written without the null check that second half is
	 * a comparison the database answers null to, and null is not false.
	 */
	@Test
	void anAccountThatNamesNoMemberAndHoldsNoBoxDeletesNothing() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(deleteTheTeamAs(MODERATOR_WHO_DOES_NOT_RACE, teamId(A_TEAM_WITH_TWO))
				.getStatus())
				.as("an account naming nobody and holding nothing deleted a team")
				.isEqualTo(404);

		assertThat(teamsThatExist()).contains(A_TEAM_WITH_TWO);
	}

	/**
	 * A TEAM NOBODY IS IN GOES ONLY BY THE ADMINISTRATION'S HAND, AND THAT IS THE CASE PDL
	 * P13b WAS WRITTEN FOR.
	 *
	 * <p>The decision names what it refused in as many words: „Odbijeno: da administracija tim
	 * samo uredjuje. Tada tim ciji je administrator otisao, a u kom nema nikoga, ne bi mogao
	 * niko da obrise." {@link #TAKEN_ADDRESS} is exactly that team - it has stood in this
	 * fixture since the file was written with nobody in it - so the derived rule answers
	 * „nobody administers it" and there is no member on earth this route could accept.
	 *
	 * <p><b>Both halves in one case on purpose.</b> The member's 404 and the moderator's 204
	 * are the two sides of one sentence, and split apart the first would pass over a route
	 * that refuses everybody.
	 */
	@Test
	void aTeamNobodyIsInGoesOnlyByTheAdministrationsHand() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(deleteTheTeamAs("sedi-u-sedistu@primer.rs", teamId(TAKEN_ADDRESS)).getStatus())
				.as("a member deleted a team he has nothing to do with")
				.isEqualTo(404);

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(TAKEN_ADDRESS)).getStatus())
				.as("the team nobody is in could not be deleted by anybody at all, which is"
						+ " what PDL P13b refused")
				.isEqualTo(204);

		assertThat(teamsThatExist())
				.containsExactlyInAnyOrder(HIS_TEAM, THE_OTHER_TEAM, A_TEAM_WITH_TWO);
	}

	/**
	 * A TEAM THAT IS NOT THERE IS ANSWERED THE SAME TO BOTH WAYS IN.
	 *
	 * <p>For the administration this is the only thing standing between „a key nobody has"
	 * and a 204 about something that never happened; for a member the same answer falls out
	 * of the rule about the team, because nobody administers a team that does not exist.
	 */
	@ParameterizedTest
	@ValueSource(strings = {MODERATOR_OVER_TEAMS, "sedi-u-sedistu@primer.rs"})
	void aTeamThatIsNotThereIsAnsweredTheSameToBoth(String who) throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		long teamsBefore = howManyTeams();

		assertThat(deleteTheTeamAs(who, teamId(A_TEAM_WITH_TWO) + 10_000).getStatus())
				.as("%s was told something other than 404 about a team that is not there", who)
				.isEqualTo(404);

		assertThat(howManyTeams())
				.as("a team went on a key nobody has")
				.isEqualTo(teamsBefore);
	}

	/**
	 * AND A STRANGER IS REFUSED BY THE CHAIN, BEFORE THIS CLASS RUNS.
	 *
	 * <p>401 and not 404 (ADL A8). {@code /api/teams} is on
	 * {@link ApiSecurity#READ_BY_ANYBODY}, which grants {@code GET}, {@code HEAD} and
	 * {@code OPTIONS} and nothing else, so a {@code DELETE} at that same address falls
	 * through to {@code anyRequest().authenticated()}.
	 */
	@Test
	void somebodyWhoIsNotSignedInDeletesNoTeam() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(http.perform(delete("/api/teams/" + teamId(A_TEAM_WITH_TWO)).with(csrf()))
				.andReturn().getResponse().getStatus())
				.as("a stranger reached a write under an address opened for reading")
				.isEqualTo(401);

		assertThat(teamsThatExist()).contains(A_TEAM_WITH_TWO);
	}

	/**
	 * THE FROZEN SEASON KEEPS ITS ROW WHOLE, WHICH IS THE OTHER HALF OF THE OWNER'S OWN
	 * SENTENCE.
	 *
	 * <p>Owner, 25.09.2026: „Prethodne sezone su zamrznute i ne diraju se", and 04.09.2026:
	 * „Tim se brise i kad je sezona zamrznuta, ali zamrznuta tabela ostaje." V17 is what
	 * carries it: {@code season_team} holds its own {@code name}, {@code points} and
	 * {@code members}, and its pointer is {@code on delete set null} „so that the row can
	 * still be read".
	 *
	 * <p><b>Two rows and not one.</b> With only the deleted team's row here, „the frozen
	 * table survived" would be satisfied by a table nothing ever pointed into; the second row
	 * still points at a team afterwards, so the two states of the pointer are both in the
	 * answer.
	 *
	 * <p><b>The points and the name are read back, not just the row count.</b> A statement
	 * that emptied the row instead of its pointer would leave the count alone.
	 */
	@Test
	void theFrozenSeasonKeepsItsRowWhenTheTeamGoes() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		frozenStanding(1, A_TEAM_WITH_TWO, THE_NAME_THE_FROZEN_ROW_KEEPS, "4820.10", 2);
		frozenStanding(2, THE_OTHER_TEAM, "Timocki tim", "1000.00", 1);

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(A_TEAM_WITH_TWO)).getStatus())
				.isEqualTo(204);

		assertThat(theFrozenTable())
				.as("the frozen season was touched by a team being deleted")
				.containsExactly(
						"1 no pointer " + THE_NAME_THE_FROZEN_ROW_KEEPS + " 4820.10 2",
						"2 points at a team Timocki tim 1000.00 1");
	}

	/**
	 * AND THE MEMBERS' OWN RESULTS ARE STILL SERVED AFTERWARDS, WHICH IS THE HALF OF THE
	 * DECISION THAT SAYS WHAT DOES NOT HAPPEN.
	 *
	 * <p>Owner, 25.09.2026, choosing between the two outcomes he was offered: what goes is
	 * „ZBIR tima i para za tu sezonu", and „licni rezultati clanova ostaju netaknuti". The
	 * outcome he refused was that they go too, with the cost he was shown: „covek koji nije
	 * uradio nista izgubi svoju sezonu zato sto je neko drugi izasao iz tima."
	 *
	 * <p><b>Read back through the resource that serves them and not out of the table.</b> A
	 * member whose row survived but who had been made invisible - his fee cleared, his member
	 * number emptied - would satisfy a count over {@code result} and fail here, and that is
	 * the difference this case is for.
	 *
	 * <p><b>The other run belongs to somebody with no team at all</b>, so „a run is served"
	 * cannot be satisfied by the wrong row.
	 */
	@Test
	void theMembersOwnResultsAreStillServedAfterHisTeamIsDeleted() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		aRaceThatHappened("prvi-krug", "Prvi krug", "2027-05-01");
		aRunBy(THE_SEAT, "Prvi krug", "2027-05-01", "123.45");
		aRunBy(FIRST_WRITTEN, "Prvi krug", "2027-05-01", "99.99");

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(A_TEAM_WITH_TWO)).getStatus())
				.isEqualTo(204);

		assertThat(theRunsThePortalServes())
				.as("a member lost his own season because his team was deleted")
				.containsExactlyInAnyOrder(THE_SEAT + " 123.45", FIRST_WRITTEN + " 99.99");
	}

	/**
	 * AND A RACING PAIR OF TWO MEMBERS OF THE DELETED TEAM STANDS, BECAUSE A PAIR AND A TEAM
	 * ARE TWO DIFFERENT THRESHOLDS.
	 *
	 * <p>The owner put them in one sentence on 25.09.2026 - „I tim (ako nema vise ni jednog
	 * clana) i par (ako nema bar jednog clana) nestaju sa spiska" - and the two numbers are
	 * not the same: a pair goes on losing ONE half and a team on losing ALL of them. V12
	 * makes the pair's threshold the schema's own, with two {@code not null} halves both
	 * {@code on delete cascade}, so a pair never stands with one and this route has no
	 * business asking about it.
	 *
	 * <p><b>Both halves are in the deleted team</b>, which is what makes this a case: a rule
	 * that swept „everything belonging to the members of this team" would take the pair, and
	 * a pair with one half outside would survive such a rule by accident.
	 */
	@Test
	void aRacingPairOfTwoMembersOfTheDeletedTeamStands() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		pairedFor(THE_SEAT, HIS_PARTNER);

		/* A SECOND PAIR, OF TWO PEOPLE WHO ARE NOT IN THE DELETED TEAM, and it is what makes
		   the assertion below read a row rather than a table. With one pair in the fixture,
		   „this pair stands" and „some pair stands" are the same number, so a route that
		   swept the deleted team's members' pairs and left everybody else's would pass. */
		woman(A_WOMAN_WITH_NO_TEAM);
		account("bez-tima-ona@primer.rs", A_WOMAN_WITH_NO_TEAM);
		pairedFor(IN_A_TEAM_NOW, A_WOMAN_WITH_NO_TEAM);

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(A_TEAM_WITH_TWO)).getStatus())
				.isEqualTo(204);

		assertThat(thePairsThatStand())
				.as("deleting a team broke a racing pair, which is a different threshold")
				.containsExactlyInAnyOrder(THE_SEAT + " and " + HIS_PARTNER,
						IN_A_TEAM_NOW + " and " + A_WOMAN_WITH_NO_TEAM);
	}

	/**
	 * A TEAM IS DELETED ONLY INSIDE THE TRANSFER WINDOW, AND THE SAME WINDOW BINDS THE
	 * ADMINISTRATION.
	 *
	 * <p>Owner, 25.09.2026, choosing between three offered outcomes: the window applies, the
	 * same one {@code DELETE /api/teams/&#123;id&#125;/membership} reads, and it applies to
	 * both callers because PDL P13b calls this one action - „isto dugme i iste posledice".
	 * The outcome he refused was a window for the member alone.
	 *
	 * <p><b>THE FOUR MOMENTS ARE THE ONES
	 * {@link #aTeamIsFoundedOnlyInsideTheTransferWindow} ALREADY USES</b>, and they are the
	 * edges rather than days near them. That is not tidiness: the window is read in Belgrade
	 * (`SeasonClock.ZONE`) while this file's clock reports UTC, and the two zones agree on
	 * every day of the year EXCEPT between {@code 2027-11-20T23:00:00Z} and midnight UTC -
	 * so a case standing twenty days from the edge cannot tell the league's own time from the
	 * server's, and the mutation that swaps one for the other passes it in silence.
	 *
	 * <p><b>TWO CALLERS AND TWO TEAMS IN ONE CASE, WHICH IS WHAT P13b ASKS FOR AND WHAT WOULD
	 * BE LOST FIRST.</b> The team's own administrator presses on {@link #A_TEAM_WITH_TWO} and
	 * the administration on {@link #TAKEN_ADDRESS} - two rows, because the first 204 would
	 * otherwise take the team out from under the second question and turn its answer into a
	 * 404 that looks like agreement.
	 *
	 * <p><b>And the teams left standing are counted, not just the status read.</b> A refusal
	 * that deleted anyway would answer 409 and still be wrong, which is a shape no reading of
	 * the status alone can see.
	 */
	@ParameterizedTest
	@CsvSource({
			"2027-10-14T21:59:00Z, 409, the last minute of 14 October in Belgrade",
			"2027-11-20T23:00:00Z, 204, midnight opening 15 October in Belgrade",
			"2027-12-31T22:59:00Z, 204, the last minute of 31 December in Belgrade",
			"2027-12-31T23:00:00Z, 409, midnight opening 1 January in Belgrade"})
	void aTeamIsDeletedOnlyInsideTheTransferWindow(String moment, int expected, String what)
			throws Exception {

		aTeamWithTwoMembersAndEverythingHangingOffIt();

		clock.moveTo(Instant.parse(moment));

		MockHttpServletResponse byTheAdministrator =
				deleteTheTeamAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO));
		MockHttpServletResponse byTheAdministration = deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(TAKEN_ADDRESS));

		assertThat(byTheAdministrator.getStatus())
				.as("the team's own administrator, %s (%s)", what, moment)
				.isEqualTo(expected);

		assertThat(byTheAdministration.getStatus())
				.as("the administration, %s (%s): PDL P13b says this is the same action, so it"
						+ " is the same window", what, moment)
				.isEqualTo(expected);

		/* THE REASON, TOO, FOR BOTH CALLERS: the screen turns it into a sentence
		   (`refusals.ts` binds `theWindowIsShut` to `membership.transferShut` and
		   `theAddressIsTaken` to `teams.proposeTaken`), so a refusal that carried the other one
		   would tell a man who met the deadline that his address was taken. The leaving route
		   asks the same of its own 409 in `aMemberLeavesHisTeamOnlyInsideTheTransferWindow`. */
		if (expected == 409) {
			assertThat(reasonIn(byTheAdministrator))
					.as("%s: the administrator was refused without being told what stopped him", what)
					.isEqualTo(TeamWriteApi.THE_WINDOW_IS_SHUT);
			assertThat(reasonIn(byTheAdministration))
					.as("%s: the administration was refused without being told what stopped it", what)
					.isEqualTo(TeamWriteApi.THE_WINDOW_IS_SHUT);
		}

		assertThat(teamsThatExist())
				.as("%s: the teams standing afterwards do not match the answer given", what)
				.hasSize(expected == 204 ? 2 : 4);
	}

	/**
	 * AND A CALLER THIS ADDRESS IS NOT FOR IS TOLD THE SAME THING ON EVERY DAY OF THE YEAR,
	 * WHICH IS WHY THE TWO REFUSALS CANNOT SWAP PLACES.
	 *
	 * <p>{@code TeamWriteApi.leaving} wrote this reason first: „told „the window is shut" in
	 * June, an address he has no business at would have answered a question about somebody
	 * else's team." The 409 carries a reason and the 404 carries none, so the order of the
	 * two decides whether a stranger walking the keys can tell a team that exists from one
	 * that does not.
	 *
	 * <p><b>It is measured at a moment OUTSIDE the window</b>, because inside it the two
	 * orders answer identically and the case would hold nothing.
	 */
	@Test
	void aStrangerToTheTeamIsToldTheSameThingOnEveryDayOfTheYear() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		clock.moveTo(Instant.parse("2027-06-15T10:00:00Z"));

		MockHttpServletResponse answer =
				deleteTheTeamAs("najduze-u-timu@primer.rs", teamId(A_TEAM_WITH_TWO));

		assertThat(answer.getStatus())
				.as("a member who does not administer the team was told which teams exist, by"
						+ " being answered about the window instead of about the address")
				.isEqualTo(404);

		assertThat(answer.getContentAsString())
				.as("the refusal explained itself to somebody this address is not for")
				.isEmpty();
	}

	/**
	 * A MEMBER WHOSE FEE HAS LAPSED ADMINISTERS NOTHING, AND BOTH RESOURCES SAY SO OUT OF ONE
	 * SENTENCE.
	 *
	 * <p>PDL P13, 19.09.2026: „Clan kome je istekla clanarina dopire samo do strane za obnovu
	 * ... jer se sve akcije za njega brane." Deleting a team is such an action, and the title
	 * passes on the same way it does when an administrator leaves (PDL P13, „Isto kao kad je
	 * otisao").
	 *
	 * <p><b>It is here rather than as a ninth row of the table above because it needs its own
	 * arrangement</b>, and it is the row that holds {@code AMemberIsActive} inside
	 * {@link TeamApi#whoStandsInATeam}: take that condition out and BOTH answers below
	 * move to true together, which is the one home doing its job and this case noticing.
	 */
	@Test
	void aMemberWhoseFeeHasLapsedAdministersNothingAndBothResourcesAgree() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		/* HE DID NOT RENEW, which since AF-1 is the season taken away. */
		db.sql("delete from membership where competitor_id = (select id from competitor where member_number = ?)")
				.param(THE_SEAT).update();

		assertThat(theListTells(THE_SEAT, A_TEAM_WITH_TWO))
				.as("/api/teams still names a lapsed member as the one who administers his team")
				.isFalse();

		assertThat(deleteTheTeamAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO))
				.getStatus())
				.as("a member whose fee has lapsed deleted a team")
				.isEqualTo(404);

		assertThat(teamsThatExist()).contains(A_TEAM_WITH_TWO);
	}

	/**
	 * AND AN EDIT OF THAT TEAM STILL WAITING IN THE QUEUE GOES WITH IT, ROW AND QUEUE ROW.
	 *
	 * <p>Nothing decides this in the route: V11 makes {@code team_proposal_team_fk}
	 * {@code on delete cascade} with its reason written beside it, „An edit of a team that is
	 * gone is an edit of nothing", and V9 makes {@code verification_team_proposal_fk} cascade
	 * in turn. <b>It is measured rather than trusted</b> because the two cascades are a chain
	 * and a chain is exactly the shape that breaks silently: a moderator left holding a card
	 * about a team that no longer exists is a queue row nothing can decide.
	 *
	 * <p><b>Somebody else's proposal is waiting the whole time</b> - the shared fixture puts
	 * it there - so „the queue is empty afterwards" cannot pass for „this one went".
	 */
	@Test
	void anEditOfThatTeamWaitingInTheQueueGoesWithIt() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		long proposal = db.sql("insert into team_proposal (competitor_id, team_id, name, bio,"
						+ " link, place_id) values"
						+ " ((select id from competitor where member_number = ?),"
						+ " (select id from team where slug = ?), ?, '', '',"
						+ " (select id from place where rank = 1)) returning id")
				.params(THE_SEAT, A_TEAM_WITH_TWO, "Tim sa novim imenom")
				.query(Long.class).single();

		db.sql("insert into verification (queue, competitor_id, subject, body, team_proposal_id)"
						+ " values ('teams', (select id from competitor where member_number = ?),"
						+ " 'Tim sa novim imenom', '', ?)")
				.params(THE_SEAT, proposal).update();

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(A_TEAM_WITH_TWO)).getStatus())
				.isEqualTo(204);

		assertThat(db.sql("select count(*) from verification where team_proposal_id = ?")
				.param(proposal).query(Long.class).single())
				.as("a card about a team that no longer exists was left in the queue")
				.isZero();

		assertThat(howManyProposals())
				.as("the other member's proposal went with a team it has nothing to do with")
				.isEqualTo(1);
	}

	/**
	 * AND THE TEAM'S LOGO GOES WITH IT, ROW AND FILE, THROUGH THE THIRD CALLER OF THE ONE
	 * PLACE THAT HOLDS THAT ACT.
	 *
	 * <p>{@code ATeamGoesWithItsLastMember} is reached by three roads now - a member deleted,
	 * a member who walks out, and a team deleted on purpose - and its class note names the
	 * fault a second home for „the row and the mark go together" would be. The other two
	 * roads have their cases; this is the third, and it is the one where the team still HAS
	 * members when it goes.
	 *
	 * <p>This is that class's own reasoning rather than a decision: nothing in either journal
	 * names a team's logo when the team itself disappears.
	 */
	@Test
	void theTeamsLogoGoesWithItWhenTheTeamIsDeletedOnPurpose() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		long logo = photo();
		db.sql("update team set logo_id = ? where slug = ?").params(logo, A_TEAM_WITH_TWO).update();

		Files.createDirectories(Path.of(folder));
		Path file = Path.of(folder).resolve(String.valueOf(logo));
		Files.write(file, "bajtovi znaka tima".getBytes());

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(A_TEAM_WITH_TWO)).getStatus())
				.isEqualTo(204);

		assertThat(file).as("a file does not come back, so it waits for the going to be kept").exists();
		/* This case is never committed: what waits for that is run by hand. */
		TransactionSynchronizationUtils.triggerAfterCommit();

		assertThat(photoRowExists(logo))
				.as("the deleted team's logo row survived the team it belonged to")
				.isFalse();
		assertThat(Files.exists(file))
				.as("the deleted team's logo file survived the team it belonged to")
				.isFalse();
	}

	/**
	 * AND THE MESSAGE IT HAD PUT IN SOMEBODY'S INBOX STAYS, THROUGH THE THIRD ROAD AND THE ONE
	 * WHERE NOBODY'S MEMBERSHIP MOVES AT ALL.
	 *
	 * <p>The owner's sentence of 06.09.2026 is quoted on
	 * {@link #theInvitationThatTeamHadSentStaysInTheInboxWhenTheTeamGoes}, which measures the
	 * same thing down the road a member empties a team by. This is the road the administration
	 * presses on, and it is the branch where {@code AND_NOBODY_IS_LEFT} is NOT part of either
	 * statement - the team still has three members when it goes - so the two cases exercise the
	 * emptying with the condition and without it.
	 *
	 * <p><b>{@link #ME} is asked and he is in no team</b>, so nothing about him is removed by
	 * this request and his inbox is not a cascade of his own.
	 */
	@Test
	void theInvitationItHadSentStaysInTheInboxWhenTheTeamIsDeletedOnPurpose() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		AnInvitationSent asked = anInvitationInTheInboxOf(A_TEAM_WITH_TWO, ME);
		AnInvitationSent elsewhere = anInvitationInTheInboxOf(THE_OTHER_TEAM, FIRST_WRITTEN);

		assertThat(deleteTheTeamAs(MODERATOR_OVER_TEAMS, teamId(A_TEAM_WITH_TWO)).getStatus())
				.isEqualTo(204);

		assertThat(messageStands(asked.message()))
				.as("the invited member's message was deleted out of his inbox with the team")
				.isTrue();
		assertThat(pointerOf(asked.message()))
				.as("the message still offers a button about a team that is gone")
				.isNull();
		assertThat(invitationStands(asked.invitation()))
				.as("the invitation row outlived the team that sent it")
				.isFalse();

		assertThat(messageStands(elsewhere.message()))
				.as("a message about a team this request never touched went too")
				.isTrue();
		assertThat(pointerOf(elsewhere.message()))
				.as("a live invitation of a standing team lost its buttons")
				.isEqualTo(elsewhere.invitation());
	}

	/**
	 * AND THE TWO RESOURCES AGREE ON WHO ADMINISTERS EACH TEAM, WHICH IS THE FLOOR UNDER THE
	 * ONE HOME.
	 *
	 * <p>{@code GET /api/teams} answers {@code administeredByMe} and this route acts on the
	 * same question. They are built out of {@link TeamApi#whoStandsInATeam} and
	 * {@link TeamApi#WHO_ADMINISTERS_IT} so that there is one rule with two readers; this is
	 * what makes that a measurement rather than a claim.
	 *
	 * <p><b>It is a row per pair and not a loop, and that is a fault this case had before it
	 * worked.</b> Written as one method walking every pair, the first 204 took the team away
	 * and every later row of the walk asked about a team that was no longer there - so the
	 * comparison agreed with itself on „false" and measured nothing. One invocation per pair
	 * gets one transaction per pair, and each is rolled back before the next.
	 *
	 * <p><b>The expected column is what stops the table being uniformly false.</b> Without
	 * it the two resources could agree on „nobody administers anything" and this would pass;
	 * with it, the fixture has to separate the seat from the longest-serving member, a member
	 * of another team, and a team nobody is in. The names are written out rather than taken
	 * from the constants because an annotation takes literals, and what holds the spelling is
	 * that {@code teamId} and {@code cookieOf} both throw on anything the fixture does not
	 * have.
	 */
	@ParameterizedTest
	@CsvSource({
			"000800, tim-sa-dva-clana, true,  the seat, held by the one who joined later",
			"000900, tim-sa-dva-clana, false, in the team the longest and not in the seat",
			"001000, tim-sa-dva-clana, false, in the team, neither seat nor longest",
			"000800, dunavski-trkaci,  false, a team nobody at all is in",
			"000800, timocki-tim,      false, somebody else's team",
			"000500, timocki-tim,      true,  an empty seat falling to the only member",
			"000500, tim-sa-dva-clana, false, a member of another team",
			"000200, sava-runners,     true,  an empty seat and a membership written ahead"})
	void theDeleteRouteAndTheListAgreeOnWhoAdministersEachTeam(String who, String teamSlug,
			boolean expected, String what) throws Exception {

		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(theListTells(who, teamSlug))
				.as("/api/teams answered wrongly about %s (%s)", what, teamSlug)
				.isEqualTo(expected);

		assertThat(deleteTheTeamAs(emailOf(who), teamId(teamSlug)).getStatus() == 204)
				.as("the delete route and /api/teams disagree about %s (%s), which is one fact"
						+ " with two homes", what, teamSlug)
				.isEqualTo(expected);
	}

	/** What {@code GET /api/teams} tells this member about that team. */
	private boolean theListTells(String memberNumber, String teamSlug) throws Exception {
		JsonNode served = mapper.readTree(http.perform(
						org.springframework.test.web.servlet.request.MockMvcRequestBuilders
								.get("/api/teams")
								.cookie(new Cookie(SessionCookie.NAME, cookieOf(memberNumber))))
				.andReturn().getResponse().getContentAsString());

		for (JsonNode one : served) {
			if (teamSlug.equals(one.path("slug").asString())) {
				return one.path("administeredByMe").asBoolean();
			}
		}

		throw new IllegalStateException("no team " + teamSlug + " in what /api/teams served");
	}

	private String emailOf(String memberNumber) {
		return db.sql("select a.email from account a join competitor c on c.id = a.competitor_id"
						+ " where c.member_number = ?")
				.param(memberNumber).query(String.class).single();
	}

	/**
	 * THE FIXTURE EVERY CASE ABOUT {@code DELETE /api/teams/&#123;id&#125;} STANDS ON, built
	 * here rather than in {@link #fourMembersOfWhomOneIsInATeam} for the reason
	 * {@link #alsoInTheTeam} is: the three teams of the shared fixture are counted by name in
	 * assertions that have nothing to do with this route, and a fourth added there would move
	 * them all.
	 *
	 * <p><b>What it arranges, and every piece of it is an axis rather than scenery:</b>
	 *
	 * <ul>
	 * <li><b>A team with TWO members whose seat is held by the one who joined LATER.</b> So
	 * „the seat" and „whoever has been in it longest" are different people and the rule of
	 * 04.09.2026 is measured on both arms.
	 * <li><b>Three ways into the administration and one that looks like one.</b> A moderator
	 * with {@code entity:teams}, the superadmin who holds everything without a tick, a
	 * moderator holding a DIFFERENT box, and an account that names no member and holds none.
	 * <li><b>Two frozen rows, not one</b>, so „the frozen table survived" cannot be satisfied
	 * by a table that was never touched in the first place, and the untouched row's pointer
	 * is read back beside the emptied one.
	 * <li><b>Two results, one of them somebody else's</b>, so „a result is still served"
	 * cannot be satisfied by the wrong row.
	 * <li><b>A racing pair of two members OF THIS TEAM</b>, which is the axis the owner's own
	 * sentence puts beside the team and which has a different threshold.
	 * </ul>
	 */
	private void aTeamWithTwoMembersAndEverythingHangingOffIt() {
		team(A_TEAM_WITH_TWO, THE_NAME_THE_FROZEN_ROW_KEEPS);

		competitor(THE_SEAT);
		competitor(THE_LONGEST);
		woman(HIS_PARTNER);

		account("sedi-u-sedistu@primer.rs", THE_SEAT);
		account("najduze-u-timu@primer.rs", THE_LONGEST);
		account("partnerka@primer.rs", HIS_PARTNER);

		inATeam(THE_LONGEST, A_TEAM_WITH_TWO, A_SEASON_ALREADY_RUNNING);
		inATeam(THE_SEAT, A_TEAM_WITH_TWO, A_SEASON_STILL_TO_COME);
		inATeam(HIS_PARTNER, A_TEAM_WITH_TWO, A_SEASON_STILL_TO_COME);

		db.sql("update team set admin_id = (select id from competitor where member_number = ?)"
						+ " where slug = ?")
				.params(THE_SEAT, A_TEAM_WITH_TWO).update();

		moderatorWithNoCompetitor(MODERATOR_OVER_TEAMS);
		ticked(MODERATOR_OVER_TEAMS, TeamApi.OVER_THE_TEAMS);

		moderatorWithNoCompetitor(MODERATOR_OVER_SOMETHING_ELSE);
		ticked(MODERATOR_OVER_SOMETHING_ELSE, SOME_OTHER_BOX);

		superadminWithNoCompetitor(THE_SUPERADMIN);
	}

	/** A member of the other gender, which is the half {@code racing_pair} refuses without. */
	private void woman(String number) {
		competitor(number);
		db.sql("update competitor set gender = 'F' where member_number = ?").param(number).update();
	}

	private void pairedFor(String man, String woman) {
		db.sql("insert into racing_pair (season, man_id, woman_id) values (?,"
						+ " (select id from competitor where member_number = ?),"
						+ " (select id from competitor where member_number = ?))")
				.params(A_SEASON_ALREADY_RUNNING, man, woman).update();
	}

	/** Every racing pair there is, named by both of its halves. */
	private List<String> thePairsThatStand() {
		return db.sql("select m.member_number, w.member_number from racing_pair p"
						+ " join competitor m on m.id = p.man_id"
						+ " join competitor w on w.id = p.woman_id"
						+ " order by m.member_number")
				.query((row, one) -> row.getString(1) + " and " + row.getString(2))
				.list();
	}

	private void ticked(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(email, right).update();
	}

	private void superadminWithNoCompetitor(String email) {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Vrhovni', 'Bezimeni', ?, (select id from role where code ="
						+ " 'superadmin'))")
				.param(email).update();

		openSession(email);
	}

	/** One frozen standing, written straight into the season's materialised table (V17). */
	private void frozenStanding(int position, String teamSlug, String name, String points,
			int members) {

		db.sql("insert into season_team (season, position, team_id, name, points, members, races, kilometers,"
						+ " ascent, descent, seconds)"
						+ " values (?, ?, (select id from team where slug = ?), ?,"
						+ " cast(? as numeric), ?, 1, 10, 0, 0, 3000)")
				.params(THE_FROZEN_SEASON, position, teamSlug, name, points, members).update();
	}

	/** Every frozen row there is, as „position, pointer or none, name, points, members". */
	private List<String> theFrozenTable() {
		return db.sql("select position, team_id, name, points, members from season_team"
						+ " order by position")
				.query((row, one) -> row.getInt(1) + " "
						+ (row.getObject(2) == null ? "no pointer" : "points at a team") + " "
						+ row.getString(3) + " " + row.getBigDecimal(4) + " " + row.getInt(5))
				.list();
	}

	/** One race a member can have run, with an event over it, since a result needs both. */
	private void aRaceThatHappened(String eventSlug, String raceName, String day) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link)"
						+ " values (?, ?, cast(? as date), (select id from place where rank = 1),"
						+ " null, null, 'race', false, '', '')")
				.params(eventSlug, "Trka " + eventSlug, day).update();

		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m)"
						+ " values ((select id from btl_event where slug = ?), ?, false,"
						+ " cast(? as date), 'length', 0, 10.00, 0, 0)")
				.params(eventSlug, raceName, day).update();
	}

	private void aRunBy(String memberNumber, String raceName, String day, String points) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points)"
						+ " values ((select id from competitor where member_number = ?),"
						+ " (select id from race where name = ?), cast(? as date), 10.00, 0, 0,"
						+ " 3600, cast(? as numeric))")
				.params(memberNumber, raceName, day, points).update();
	}

	/** Whose runs the portal serves right now, by member number, in the order it serves them. */
	private List<String> theRunsThePortalServes() throws Exception {
		JsonNode served = mapper.readTree(
				http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
						.get("/api/results")).andReturn().getResponse().getContentAsString());

		List<String> runs = new ArrayList<>();

		for (JsonNode one : served) {
			runs.add(one.get("memberNumber").asString() + " " + one.get("points").asString());
		}

		return runs;
	}

	// ----- PDL P13, 04.09.2026 and 23.11.2026: THE TEAM'S ADMINISTRATOR ASKS FOR A CHANGE -------------

	private MockHttpServletResponse askForAChangeAs(String email, long team, String body)
			throws Exception {
		MockHttpServletRequestBuilder asking = post("/api/teams/" + team + "/changes").with(csrf())
				.contentType(MediaType.APPLICATION_JSON).content(body);

		return http.perform(email == null ? asking
						: asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse();
	}

	/** The team being changed, as every page reads it. */
	private List<String> theTeamWithTwo() {
		return db.sql("select slug, name, bio, link, coalesce(city, '-') from team where slug = ?")
				.param(A_TEAM_WITH_TWO)
				.query((row, one) -> List.of(row.getString(1), row.getString(2), row.getString(3),
						row.getString(4), row.getString(5)))
				.single();
	}

	@Test
	void theTeamsAdministratorAsksForAChangeAndTheTeamStaysAsItIsWhileItWaits() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		List<String> before = theTeamWithTwo();
		long team = teamId(A_TEAM_WITH_TWO);

		MockHttpServletResponse answer = askForAChangeAs("sedi-u-sedistu@primer.rs", team,
				form("  Tim sa dva člana Zemun  ", "  Novi opis  ", "  https://dva.example  ",
						"  Zemunsko Polje  ", "RS"));

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(db.sql("select tp.competitor_id, tp.name, tp.bio, tp.link, tp.city, v.queue,"
						+ " v.state, v.subject from team_proposal tp"
						+ " join verification v on v.team_proposal_id = tp.id where tp.team_id = ?")
				.param(team)
				.query((row, one) -> List.of(row.getObject(1), row.getString(2), row.getString(3),
						row.getString(4), row.getString(5), row.getString(6), row.getString(7),
						row.getString(8)))
				.single())
				.as("the change is not in the queue as a change to THIS team, from the one who asked")
				.isEqualTo(List.of(competitorId(THE_SEAT), "Tim sa dva člana Zemun", "Novi opis",
						"https://dva.example", "Zemunsko Polje", "teams", "waiting", "Tim sa dva člana Zemun"));
		assertThat(theTeamWithTwo())
				.as("the team moved before anybody approved the change (PDL P13, 04.09.2026: „na strani"
						+ " timova ostaju postojeći podaci dok se novi ne verifikuju”)")
				.isEqualTo(before);
	}

	@Test
	void aChangeKeepingTheTeamsOwnNameIsTakenAndAnotherTeamsNameIsNot() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long team = teamId(A_TEAM_WITH_TWO);

		assertThat(askForAChangeAs("sedi-u-sedistu@primer.rs", team,
				form("  TIM SA DVA CLANA  ", "", "", "Zemunsko Polje", "RS")).getStatus())
				.as("a team was refused the address it already has")
				.isEqualTo(201);

		MockHttpServletResponse taken = askForAChangeAs("sedi-u-sedistu@primer.rs", team,
				form("  " + TAKEN_NAME + "  ", "", "", "Zemunsko Polje", "RS"));

		assertThat(taken.getStatus()).isEqualTo(409);
		assertThat(reasonIn(taken)).isEqualTo(TeamWriteApi.THE_ADDRESS_IS_TAKEN);
	}

	@Test
	void aChangeWithADescriptionTooLongWaitsNowhere() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long proposals = howManyProposals();

		MockHttpServletResponse answer = askForAChangeAs("sedi-u-sedistu@primer.rs",
				teamId(A_TEAM_WITH_TWO), form("Tim sa dva člana", "a".repeat(361), "", "Zemunsko Polje", "RS"));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(TeamWriteApi.THE_TEXT_IS_TOO_LONG);
		assertThat(howManyProposals()).isEqualTo(proposals);
	}

	// ----- PDL P13, [ODLUKA 23.11.2026]: A SECOND CHANGE WHILE THE FIRST WAITS REPLACES IT -------------
	//
	// The shape is MePhotoApi's (the owner's own precedent): the card that waits is repointed and not
	// deleted and opened again. Each of the three things it must not reach has a case that swaps its source.

	/** A change of a team sitting in the queue, filed by whoever is named, in the state given. */
	private long aChangeOf(String teamSlug, String filerNumber, String name, String state) {
		long proposal = db.sql("insert into team_proposal (competitor_id, team_id, name, bio, link, city,"
						+ " country_id) values (?, (select id from team where slug = ?), ?, 'Stari opis', '',"
						+ " 'Novosadsko Polje', (select id from country where code = 'RS')) returning id")
				.params(competitorId(filerNumber), teamSlug, name).query(Long.class).single();

		return aCardOf(proposal, filerNumber, name, state);
	}

	/** And the proposal of a team that does not exist yet, which carries no team at all. */
	private long aNewTeamsProposal(String filerNumber, String name) {
		long proposal = db.sql("insert into team_proposal (competitor_id, team_id, name, bio, link, city,"
						+ " country_id) values (?, null, ?, 'Stari opis', '', 'Novosadsko Polje',"
						+ " (select id from country where code = 'RS')) returning id")
				.params(competitorId(filerNumber), name).query(Long.class).single();

		return aCardOf(proposal, filerNumber, name, "waiting");
	}

	private long aCardOf(long proposal, String filerNumber, String name, String state) {
		long card = db.sql("insert into verification (queue, competitor_id, subject, body, team_proposal_id)"
						+ " values ('teams', ?, ?, '', ?) returning id")
				.params(competitorId(filerNumber), name, proposal).query(Long.class).single();

		if (!state.equals("waiting")) {
			db.sql("update verification set state = 'rejected', decided_at = now(),"
							+ " decided_by_name = 'Moderator', reason = 'Ne.' where id = ?")
					.param(card).update();
		}

		return card;
	}

	/** One card, read back whole: whose, what it says, in which state, and where it stands in the queue. */
	private String theCard(long card) {
		return db.sql("select v.competitor_id || '|' || v.subject || '|' || p.name || '|' || p.bio || '|'"
						+ " || v.state || '|' || v.raised_at from verification v"
						+ " join team_proposal p on p.id = v.team_proposal_id where v.id = ?")
				.param(card).query(String.class).list().stream()
				.findFirst().orElse("the card is not there any more");
	}

	private List<Long> theCardsOf(String teamSlug) {
		return db.sql("select v.id from verification v join team_proposal p on p.id = v.team_proposal_id"
						+ " where p.team_id = (select id from team where slug = ?) order by v.id")
				.param(teamSlug).query(Long.class).list();
	}

	private String whenTheCardWasRaised(long card) {
		return db.sql("select raised_at::text from verification where id = ?").param(card)
				.query(String.class).single();
	}

	@Test
	void aSecondChangeReplacesTheFirstAndKeepsItsCardAndItsPlaceInTheQueue() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long team = teamId(A_TEAM_WITH_TWO);

		MockHttpServletResponse first = askForAChangeAs("sedi-u-sedistu@primer.rs", team,
				form("Tim sa dva člana", "Prvi opis", "", "Zemunsko Polje", "RS"));
		List<Long> cards = theCardsOf(A_TEAM_WITH_TWO);
		String raised = whenTheCardWasRaised(cards.get(0));

		MockHttpServletResponse second = askForAChangeAs("sedi-u-sedistu@primer.rs", team,
				form("Tim sa dva člana Zemun", "Drugi opis", "https://dva.example", "Karlovačko Polje", "RS"));

		assertThat(List.of(first.getStatus(), second.getStatus())).containsExactly(201, 201);
		assertThat(theCardsOf(A_TEAM_WITH_TWO))
				.as("the second change opened a second card instead of replacing the first")
				.isEqualTo(cards);
		assertThat(db.sql("select count(*) from team_proposal where team_id = ?").param(team)
				.query(Long.class).single()).isOne();
		assertThat(db.sql("select p.name || '|' || p.bio || '|' || p.link || '|' || p.city || '|' || v.subject"
						+ " from team_proposal p join verification v on v.team_proposal_id = p.id"
						+ " where p.team_id = ?")
				.param(team).query(String.class).single())
				.as("what waits is not the words that were sent last")
				.isEqualTo("Tim sa dva člana Zemun|Drugi opis|https://dva.example|Karlovačko Polje"
						+ "|Tim sa dva člana Zemun");
		assertThat(whenTheCardWasRaised(cards.get(0)))
				.as("the card went to the back of the queue: it was opened again and not repointed")
				.isEqualTo(raised);
		assertThat(mapper.readTree(second.getContentAsString()).path("id").asLong())
				.as("the second answer names another card than the one that waits")
				.isEqualTo(db.sql("select team_proposal_id from verification where id = ?")
						.param(cards.get(0)).query(Long.class).single());
		assertThat(theTeamWithTwo().get(1)).as("the team moved while a change waited")
				.isEqualTo("Tim sa dva člana");
	}

	@Test
	void theCardBelongsToWhoSentTheLastChange() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long team = teamId(A_TEAM_WITH_TWO);

		askForAChangeAs("sedi-u-sedistu@primer.rs", team, form("Tim sa dva člana", "", "", "Zemunsko Polje", "RS"));
		db.sql("update team set admin_id = ? where id = ?").params(competitorId(THE_LONGEST), team).update();

		assertThat(askForAChangeAs("najduze-u-timu@primer.rs", team,
				form("Tim sa dva člana", "Od novog", "", "Zemunsko Polje", "RS")).getStatus()).isEqualTo(201);
		assertThat(db.sql("select v.competitor_id || '|' || p.competitor_id from verification v"
						+ " join team_proposal p on p.id = v.team_proposal_id where p.team_id = ?")
				.param(team).query(String.class).single())
				.as("the notice of the decision would go to somebody who no longer sent it")
				.isEqualTo(competitorId(THE_LONGEST) + "|" + competitorId(THE_LONGEST));
	}

	@Test
	void aChangeOfAnotherTeamIsLeftAloneEvenWhenTheSameMemberSentIt() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		/* The OLDER card, so a reading that drops the team from the question picks it first. */
		long other = aChangeOf(HIS_TEAM, THE_SEAT, "Sava Runners", "waiting");
		String before = theCard(other);

		askForAChangeAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO),
				form("Tim sa dva člana", "Novi opis", "", "Zemunsko Polje", "RS"));

		assertThat(theCard(other)).as("another team's change was replaced").isEqualTo(before);
		assertThat(theCardsOf(A_TEAM_WITH_TWO)).hasSize(1);
	}

	@Test
	void aChangeThatWasDecidedIsLeftAloneAndAnotherOpensBesideIt() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long decided = aChangeOf(A_TEAM_WITH_TWO, THE_SEAT, "Tim sa dva člana", "rejected");
		String before = theCard(decided);

		askForAChangeAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO),
				form("Tim sa dva člana", "Novi opis", "", "Zemunsko Polje", "RS"));

		assertThat(theCard(decided)).as("a decided card was rewritten").isEqualTo(before);
		assertThat(theCardsOf(A_TEAM_WITH_TWO)).as("no new card opened beside the decided one").hasSize(2);
	}

	@Test
	void theProposalOfANewTeamIsLeftAlone() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long proposal = aNewTeamsProposal(THE_SEAT, "Neki novi tim");
		String before = theCard(proposal);

		askForAChangeAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO),
				form("Tim sa dva člana", "Novi opis", "", "Zemunsko Polje", "RS"));

		assertThat(theCard(proposal)).as("a new team's proposal was taken for a change").isEqualTo(before);
		assertThat(theCardsOf(A_TEAM_WITH_TWO)).hasSize(1);
	}

	/** Two that waited side by side before the rule (none on production, measured 23.11.2026) come down to one. */
	@Test
	void changesThatAlreadyWaitedBesideEachOtherComeDownToOne() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long older = aChangeOf(A_TEAM_WITH_TWO, THE_SEAT, "Tim sa dva člana", "waiting");
		aChangeOf(A_TEAM_WITH_TWO, THE_SEAT, "Tim sa dva člana", "waiting");

		askForAChangeAs("sedi-u-sedistu@primer.rs", teamId(A_TEAM_WITH_TWO),
				form("Tim sa dva člana", "Poslednji", "", "Zemunsko Polje", "RS"));

		assertThat(theCardsOf(A_TEAM_WITH_TWO)).containsExactly(older);
		assertThat(theCard(older)).contains("|Poslednji|");
	}

	/** The three things a change cannot be asked for without, absent, empty and blank, for the team's own administrator. */
	@ParameterizedTest
	@CsvSource(nullValues = "NIC", value = {
			"NIC, Zemun, RS", "'   ', Zemun, RS", "Tim sa dva člana, NIC, RS", "Tim sa dva člana, '', RS",
			"Tim sa dva člana, Zemun, NIC", "Tim sa dva člana, Zemun, '   '"})
	void aChangeWithSomethingMissingIsAFormNotFilledIn(String name, String city, String country)
			throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long proposals = howManyProposals();
		Map<String, String> fields = new java.util.LinkedHashMap<>();
		fields.put("name", name);
		fields.put("city", city);
		fields.put("country", country);

		MockHttpServletResponse answer = askForAChangeAs("sedi-u-sedistu@primer.rs",
				teamId(A_TEAM_WITH_TWO), mapper.writeValueAsString(fields));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(TeamWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(howManyProposals()).isEqualTo(proposals);
	}

	@Test
	void aChangeUnderANameNoPageCouldBeOpenedAtOrWithALinkThatIsNotOneWaitsNowhere() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long proposals = howManyProposals();

		MockHttpServletResponse noAddress = askForAChangeAs("sedi-u-sedistu@primer.rs",
				teamId(A_TEAM_WITH_TWO), form("  !!! ---  ", "", "", "Zemunsko Polje", "RS"));
		MockHttpServletResponse noLink = askForAChangeAs("sedi-u-sedistu@primer.rs",
				teamId(A_TEAM_WITH_TWO), form("Tim sa dva člana", "", "nije link", "Zemunsko Polje", "RS"));

		assertThat(noAddress.getStatus()).isEqualTo(400);
		assertThat(reasonIn(noAddress)).isEqualTo(TeamWriteApi.THE_NAME_MAKES_NO_ADDRESS);
		assertThat(noLink.getStatus()).isEqualTo(400);
		assertThat(reasonIn(noLink)).isEqualTo(TeamWriteApi.THE_LINK_IS_NOT_SHAPED);
		assertThat(howManyProposals()).isEqualTo(proposals);
	}

	/** A body that is read and says nothing: for a member who is not the administrator it is the same 404. */
	@Test
	void aMemberWhoDoesNotAdministerTheTeamIsToldNothingIsThereWhateverTheWordsAre() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(askForAChangeAs("najduze-u-timu@primer.rs", teamId(A_TEAM_WITH_TWO),
				form("  !!! ---  ", "", "nije link", "Zemunsko Polje", "RS")).getStatus())
				.as("somebody who may not touch the team was told what is wrong with a thing he cannot send")
				.isEqualTo(404);
	}

	@ParameterizedTest
	@ValueSource(strings = {"najduze-u-timu@primer.rs", "ja@primer.rs", MODERATOR_OVER_TEAMS,
			THE_SUPERADMIN})
	void nobodyButTheTeamsOwnAdministratorAsksForAChange(String who) throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();
		long proposals = howManyProposals();

		assertThat(askForAChangeAs(who, teamId(A_TEAM_WITH_TWO),
				form("Tim sa dva člana", "", "", "Zemunsko Polje", "RS")).getStatus())
				.as("%s sent a change to a team he does not administer", who)
				.isEqualTo(404);
		assertThat(howManyProposals()).isEqualTo(proposals);
	}

	@Test
	void theAdministratorOfOneTeamAsksNothingOfAnother() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(askForAChangeAs("sedi-u-sedistu@primer.rs", teamId(HIS_TEAM),
				form("Sava Runners", "", "", "Zemunsko Polje", "RS")).getStatus())
				.isEqualTo(404);
	}

	@Test
	void somebodyNotSignedInAsksForNoChange() throws Exception {
		aTeamWithTwoMembersAndEverythingHangingOffIt();

		assertThat(askForAChangeAs(null, teamId(A_TEAM_WITH_TWO),
				form("Tim sa dva člana", "", "", "Zemunsko Polje", "RS")).getStatus())
				.isEqualTo(401);
	}

	private MockHttpServletResponse deleteTheTeamAs(String email, long team) throws Exception {
		return http.perform(delete("/api/teams/" + team).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse();
	}

	/** The queue row about one proposed name, read back whole. */
	private List<Object> theQueueRowFor(String name) {
		return db.sql("select v.queue, v.competitor_id, v.subject, v.body, v.state,"
						+ " v.team_proposal_id, v.photo_id, v.decided_at"
						+ " from verification v join team_proposal tp on tp.id = v.team_proposal_id"
						+ " where tp.name = ?")
				.param(name)
				.query((row, one) -> List.of(row.getString(1), row.getObject(2), row.getString(3),
						row.getString(4), row.getString(5), row.getObject(6),
						String.valueOf(row.getObject(7)), String.valueOf(row.getObject(8))))
				.single();
	}
}
