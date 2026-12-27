package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.mail.WhatAResultChangeSays;
import com.btl.portal.domain.scoring.BtlScoreCalculator;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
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
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A CORRECTED RACE IS A CORRECTION OF EVERY RUN ALREADY COUNTED AT IT, END TO END.
 *
 * <p>PDL P4, the owner's decision of 20.09.2026, in his own words: „Upisao bih nule, a onda
 * kad jednog dana promenim, portal treba da preracuna i bodove osim ako je sezona zamrznuta."
 * {@code RaceWriteApi.change} carries the decision, the two derivations put to the owner on
 * 09.10.2026 (every figure the race fixes, not only the climb and the fall; and a save that
 * moves nothing the race fixes recounts nothing), and his three answers of 10.10.2026 (PDL P4,
 * „Preračun bodova pri izmeni mera trke: tri odgovora (PR 504)"): a race that carries an
 * approved run keeps its kind, refused with a reason; and a member whose run moved is told in
 * his inbox, with the run as it was and as it is, and again when it closes or opens his
 * beginners' category for the next season - never by post. The third answer, that a frozen
 * season and a year before the first one count nothing again, was overturned by the owner on
 * 15.11.2026 (PDL P4, „[ODLUKA 15.11.2026, vlasnik, menja tačku (2)]"): „Takva trka vise ne
 * postoji, ovo ne sme da se desava nikad i nigde na sajtu". A race of any year now counts its
 * runs again, and „Zamrznuta tabela i rang lista ostaju konstante kakve su zamrznute".
 *
 * <p><b>THE FIXTURE IS BUILT SO THAT EVERY VALUE A CASE READS CAN ARRIVE FROM ONE PLACE
 * ONLY.</b>
 *
 * <ul>
 * <li><b>The race corrected and the races not corrected are three.</b> {@link #theMarathon}
 * is corrected; {@link #itsHalf} runs under the same event and {@link #anotherEventsTen}
 * under another, and both carry runs whose points the formula would never give
 * ({@link #NOT_WHAT_THE_FORMULA_GIVES}), so a recount that reached them shows.
 * <li><b>The runs at the marathon are four and none is the only one of its kind:</b> two
 * runners at two different times, a third whose fee has lapsed, and a fourth whose run already
 * stands at the course the correction writes. A recount that took the first run's time for all,
 * or only active members, answers differently from one that took every row; and a line about a
 * run the correction did not move is a line about nothing. Until V65 the first two were ONE
 * runner twice, which PDL P6 (09.09.2026, „Član ima najviše jedan rezultat na jednoj trci") says
 * cannot be and the schema now refuses, so „one run per member" and „every row" are one answer.
 * <li><b>A figure the race fixes and a figure the runner brings are never the same
 * number.</b> The marathon's climb is unlike its fall, before and after, so a recount that
 * swapped them shows; six hours carry a climb and a fall of their own that are unlike both
 * runners', so a recount that read the race's climb into a run to a limit shows.
 * <li><b>The race as it was and the race as it is are told apart in the line a member
 * reads:</b> the correction of the marathon also renames it and moves it a day, so the run as
 * it was and the run as it is name two different races on two different days.
 * <li><b>Who is told is told apart from who is not:</b> the members whose runs moved; the
 * member whose run did not; the member with only a WAITING run at the marathon; and the whole
 * league, which a line with no addressee would reach (V13).
 * <li><b>The season a race is in and the season the clock is in are told apart at one
 * instant:</b> half an hour after the freeze, a race of 2027 (frozen) and a race of
 * 1 January 2028 (running) are corrected side by side. Both count their runs again, so what
 * tells them apart is the beginners' category, which only the running season asks about.
 * <li><b>A frozen season is measured in both of its states:</b> frozen by the clock with no
 * snapshot written yet, and frozen with its snapshot written by the freeze itself
 * ({@link ASeasonFreezes}), whose every table is then compared row for row, read off the
 * catalogue and not off a list.
 * <li><b>The history before the first season is measured in both of its states too:</b> 2026 in
 * October 2026, which {@link SeasonClock#isFrozen} does not hold frozen, and 2015, which it does.
 * A recount that still refused one of the two old conditions fails at one of them.
 * <li><b>A run still waiting and a submission already decided stand at the marathon</b>, so
 * a recount that reached {@code result_submission} shows.
 * <li><b>Whether an approved run stands at a race is told apart from the queue and from the
 * active members.</b> The cross-country course ({@link #aCrossCountry}) carries a waiting run
 * and an approval whose run its member has since taken back, and no row of {@code result}, so
 * it may still change its kind; the free race ({@link #theFreeOne}) carries one counted run,
 * the lapsed member's, with nothing in the queue behind it, so it may not. A question asked of
 * the queue, or of the active members only, answers both the other way round.
 * <li><b>A member just under the beginners' threshold and nowhere near it run the same
 * race</b> ({@link #anotherEventsTen}), so a correction of it moves one category and not the
 * other.
 * <li><b>The season the category is asked for can be read from three places, and at the instant
 * the fixture starts at they are one number.</b> The race's year plus one, the clock's year plus
 * one and the season on sale ({@link SeasonClock#seasonBeingPaidFor}) all read 2028 at noon on
 * 15 October 2027, so a case standing there tells the season AFTER the race's from the race's own
 * season and from nothing else. The same correction is therefore made at two more instants, one
 * for each reading that can be parted from the race's: the last second before the window opens
 * ({@link #A_SECOND_BEFORE_THE_WINDOW_OPENS}, where the season on sale is still 2027) and the last
 * second before the freeze ({@link #A_SECOND_BEFORE_THE_FREEZE}, where the clock is in 2028 and
 * the race is of 2027).
 * <li><b>The category is asked twice, and each question is parted from the clock's year on its
 * own.</b> The same season is asked before the rows move and after them, and a swap at one of the
 * two changes nothing unless the member has a total in the season after the race's: closed for
 * 2029 by a run of 2028, open for 2028. The rookie therefore runs a half marathon on 1 January
 * 2028 in two more cases, one in each direction, so that 2029 is told from 2028 at the first
 * question (his category closes) and at the second (it opens again).
 * <li><b>The climb and the fall are each corrected ALONE.</b> Every other case that moves one of
 * them moves both, and the length with them, so a question that skipped the climb, or the fall,
 * was never put to a run that differed in that figure and nothing else. The marathon's runs at
 * its old course agree with the corrected one on every figure but the one that moved.
 * </ul>
 *
 * <p><b>Where the formula is asked, it is asked and not typed</b>, the shape
 * {@code VerificationWriteApiTest} keeps: {@link BtlScoreCalculator} is the one home for it
 * and its golden set is untouchable.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class ARaceCorrectedRecountsItsRunsTest {

	private static final String MODERATOR = "kalendar@primer.rs";

	/** Noon in Belgrade, with 2027 running and nowhere near a freeze. */
	private static final Instant WHILE_2027_RUNS = Instant.parse("2027-11-21T10:00:00Z");

	/** 23:59:59 in Belgrade on 14 October 2027, the last second before the transfer window opens:
	 *  2027 is running and the season on sale is still 2027, where at noon on the day after it is
	 *  already 2028. */
	private static final Instant A_SECOND_BEFORE_THE_WINDOW_OPENS =
			Instant.parse("2027-11-20T22:59:59Z");

	/** 15:59:59 in Belgrade on 1 January 2028: 2027 has stopped taking reports at ten and
	 *  has not frozen yet. */
	private static final Instant A_SECOND_BEFORE_THE_FREEZE = Instant.parse("2028-01-01T14:59:59Z");

	/** 16:30 in Belgrade on the same day, and 15:30 on a clock that reads UTC, which is still
	 *  before four: a server reading the machine's zone thinks 2027 has not frozen. */
	private static final Instant HALF_AN_HOUR_AFTER_THE_FREEZE =
			Instant.parse("2028-01-01T15:30:00Z");

	/** Noon in Belgrade in October 2026, when 2026 is no season and has not "frozen" either. */
	private static final Instant WHILE_2026_IS_HISTORY = Instant.parse("2026-10-15T10:00:00Z");

	/** Points no run at these races would ever be counted at, so a recount that reached a
	 *  run carrying them leaves a different number behind. */
	private static final BigDecimal NOT_WHAT_THE_FORMULA_GIVES = new BigDecimal("12.34");

	private static final LocalDate THE_MARATHONS_DAY = LocalDate.parse("2027-05-09");

	private static final LocalDate SIX_HOURS_DAY = LocalDate.parse("2027-06-12");

	private static final LocalDate THE_FREE_ONES_DAY = LocalDate.parse("2027-07-03");

	private static final LocalDate THE_TENS_DAY = LocalDate.parse("2027-09-05");

	private static final LocalDate NEW_YEARS_DAY = LocalDate.parse("2028-01-01");

	private static final LocalDate A_DAY_OF_HISTORY = LocalDate.parse("2026-04-12");

	/** A marathon long before the league, of a year the clock holds frozen and the league never ran. */
	private static final LocalDate A_MARATHON_OF_2015 = LocalDate.parse("2015-04-19");

	/** What a line in the inbox about a run counted again is called. */
	private static final String RECOUNTED = "Tvoj rezultat je preračunat";

	/** What a line about a run of a season that has frozen ends with (PDL P4, owner, 15.11.2026, decision
	 *  (c) of the answers on PR 739), in the words of {@code resultEnteredInAFrozenSeason}. The sentence
	 *  is the dictionary's and the case spells it out, so a word changed there fails here. */
	private static final String THE_TABLE_STAYS_THE_SAME_IN_2027 =
			"\n\nTabela zamrznute sezone 2027 ostaje ista.";

	/** The words that make a line about a frozen season, whatever the season. */
	private static final String THE_TABLE_STAYS_THE_SAME = "ostaje ista";

	/** A member who runs the marathon, and the half and six hours as well. */
	private static final String RUNNER = "000901";

	/** The second member at the marathon, at a time of his own (see the class note). */
	private static final String SECOND_RUNNER = "000906";

	/** The member whose fee has lapsed, which takes nothing away from his record. */
	private static final String LAPSED = "000902";

	/** A member with a waiting run at the marathon and counted runs elsewhere. */
	private static final String A_THIRD = "000903";

	/** A member whose run at the marathon already stands at the course the correction writes. */
	private static final String ALREADY_THERE = "000904";

	/** A member whose one run of 2027 is the ten, just under the beginners' threshold. */
	private static final String ROOKIE = "000905";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	@Autowired
	private BestOfficialSeason best;

	@Autowired
	private TheTablesOfASeason tables;

	@Autowired
	private TransactionTemplate transactions;

	private String session;

	private long theMarathon;

	private long itsHalf;

	private long aCrossCountry;

	private long anotherEventsTen;

	private long sixHours;

	private long theFreeOne;

	private long newYearsRace;

	private long aRaceOfHistory;

	private long runner;

	private long secondRunner;

	private long lapsed;

	private long third;

	private long alreadyThere;

	private long rookie;

	private long runnersFirst;

	private long runnersSecond;

	private long lapsedRun;

	private long alreadyThereRun;

	private long runAtTheHalf;

	private long runAtTheTen;

	private long rookiesRun;

	private long runnersSixHours;

	private long thirdsSixHours;

	private long runAtTheFreeOne;

	private long runOnNewYearsDay;

	private long runOfHistory;

	private long waitingSubmission;

	private long decidedSubmission;

	/** The last line any inbox held when the fixture was written, so a case reads only the
	 *  lines its own request wrote. */
	private long linesBefore;

	/**
	 * A CLOCK THE CASE MOVES, so that four moments around two New Years are one fixture.
	 *
	 * <p>The shape {@code LeagueWriteApiTest} uses, and for its reason: it reports UTC as its zone
	 * on purpose, so a server that reads this zone instead of re-reading the instant in the
	 * league's own time answers with the wrong side of 16:00 on the one afternoon that matters.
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
			return new AClockTheCaseMoves(WHILE_2027_RUNS);
		}
	}

	/**
	 * EIGHT RACES OVER SIX EVENTS, TWELVE RUNS, FOUR SUBMISSIONS AND ONE MODERATOR.
	 *
	 * <p>Every run a case expects to be counted again is written at the points the formula gives
	 * for its figures today, so „counted again at the old figures" and „not counted again" are
	 * the same answer and both fail. Every run a case expects to stay is written at
	 * {@link #NOT_WHAT_THE_FORMULA_GIVES}, or carries figures the correction moves, so a recount
	 * that reached it cannot leave it as it was.
	 */
	@BeforeEach
	void eightRacesTwelveRunsAndFourSubmissions() {
		clock.moveTo(WHILE_2027_RUNS);

		event("maraton-2027", "Prolecni maraton", THE_MARATHONS_DAY);
		event("sest-sati-2027", "Sest sati", SIX_HOURS_DAY);
		event("slobodna-2027", "Slobodna trka", THE_FREE_ONES_DAY);
		event("desetka-2027", "Jesenja desetka", THE_TENS_DAY);
		event("novogodisnja-2028", "Novogodisnja trka", NEW_YEARS_DAY);
		event("istorija-2026", "Stara trka", A_DAY_OF_HISTORY);

		theMarathon = race("maraton-2027", "Maraton", THE_MARATHONS_DAY, "length", 0, "42.2", 300, 280);
		itsHalf = race("maraton-2027", "Polumaraton", THE_MARATHONS_DAY, "length", 0, "21.1", 150, 140);
		aCrossCountry = race("maraton-2027", "Kros", THE_MARATHONS_DAY, "length", 0, "5", 50, 50);
		sixHours = race("sest-sati-2027", "Sest sati", SIX_HOURS_DAY, "time", 21600, "0", 350, 410);
		theFreeOne = race("slobodna-2027", "Slobodna", THE_FREE_ONES_DAY, "free", 0, "0", 200, 210);
		anotherEventsTen = race("desetka-2027", "Desetka", THE_TENS_DAY, "length", 0, "10", 120, 110);
		newYearsRace = race("novogodisnja-2028", "Novogodisnja", NEW_YEARS_DAY, "length", 0, "5", 40, 30);
		aRaceOfHistory = race("istorija-2026", "Stara", A_DAY_OF_HISTORY, "length", 0, "21.1", 100, 90);

		runner = competitor(RUNNER, "0011223344556601");
		lapsed = competitor(LAPSED, "0011223344556602");
		third = competitor(A_THIRD, "0011223344556603");
		alreadyThere = competitor(ALREADY_THERE, "0011223344556604");
		rookie = competitor(ROOKIE, "0011223344556605");
		secondRunner = competitor(SECOND_RUNNER, "0011223344556606");

		/* THE MEMBER WHOSE FEE HAS LAPSED, the precedent's own statement
		   (`PairWriteApiTest`, `CommentApiTest`): his record stays his and a correction of the
		   race reaches it like anybody's. */
		db.sql("delete from membership where competitor_id = (select id from competitor where member_number = ?)")
				.param(LAPSED).update();

		runnersFirst = result(runner, theMarathon, "42.2", 300, 280, 12600, counted("42.2", 300, 280, 12600));
		runnersSecond = result(secondRunner, theMarathon, "42.2", 300, 280, 13800, counted("42.2", 300, 280, 13800));
		lapsedRun = result(lapsed, theMarathon, "42.2", 300, 280, 15000, counted("42.2", 300, 280, 15000));
		alreadyThereRun = result(alreadyThere, theMarathon, "42.195", 520, 310, 16000,
				counted("42.195", 520, 310, 16000));
		runAtTheHalf = result(runner, itsHalf, "21.1", 150, 140, 6000, NOT_WHAT_THE_FORMULA_GIVES);
		runAtTheTen = result(third, anotherEventsTen, "10", 120, 110, 3000, NOT_WHAT_THE_FORMULA_GIVES);
		rookiesRun = result(rookie, anotherEventsTen, "10", 120, 110, 3000, counted("10", 120, 110, 3000));
		runnersSixHours = result(runner, sixHours, "61.3", 120, 130, 21600, counted("61.3", 120, 130, 21600));
		thirdsSixHours = result(third, sixHours, "55", 90, 80, 21600, counted("55", 90, 80, 21600));
		runAtTheFreeOne = result(lapsed, theFreeOne, "8.5", 60, 70, 3100, NOT_WHAT_THE_FORMULA_GIVES);
		runOnNewYearsDay = result(third, newYearsRace, "5", 40, 30, 1500, counted("5", 40, 30, 1500));
		runOfHistory = result(runner, aRaceOfHistory, "21.1", 100, 90, 6300, counted("21.1", 100, 90, 6300));

		waitingSubmission = submission(third, theMarathon, "42.2", 300, 280, 14400);
		queued(third, waitingSubmission, false);
		decidedSubmission = submission(runner, theMarathon, "42.2", 300, 280, 12600);
		queued(runner, decidedSubmission, true);
		queued(runner, submission(runner, aCrossCountry, "5", 50, 50, 1300), false);

		/* AN APPROVAL WHOSE RUN ITS MEMBER HAS SINCE TAKEN BACK, which he may do (PDL P9,
		   27.08.2026). Taking it back deletes the row of `result` and leaves the queue's row
		   approved: an approval writes its run with no reference to the submission, and the one
		   key into `result` (`result_submission_amends_fk`) is a correction's. So the
		   cross-country course carries an approval in the queue and no counted run. */
		queued(third, submission(third, aCrossCountry, "5", 50, 50, 1500), true);

		session = account(MODERATOR);
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), 'entity:events')")
				.param(MODERATOR).update();

		linesBefore = db.sql("select coalesce(max(id), 0) from message").query(Long.class).single();

		/* EVERY MEMBER OF THIS FIXTURE IS A MEMBER OF THE SEASONS IT RUNS IN, 2027 AND 2028, which is
		   what a run needs to count towards the beginners' category since 18.10.2026
		   ({@code BestOfficialSeason}; {@code BestOfficialSeasonTest} holds the other state). */
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " select c.id, s.season, 'feeExempt', 'Probni Probic', timestamptz '2026-09-01 10:00:00+00'"
						+ " from competitor c cross join (values (2027), (2028)) as s (season)"
						+ " where c.member_number is not null on conflict do nothing")
				.update();
	}

	/**
	 * THE MOMENTS THESE CASES STAND AT ANSWER THE WAY THE CASES NEED, asked of
	 * {@link SeasonClock} itself rather than assumed.
	 *
	 * <p>Without this the cases below could go on passing on a fixture that no longer
	 * separates what they claim to separate: a freeze moved to ten in the morning would make
	 * the case a second before four measure nothing, an October of 2026 that counted as
	 * frozen would make the case about history measure the freeze instead, and a window that
	 * opened a day earlier would make the case a second before it read 2028 off the season on
	 * sale, which is what the race's year plus one reads as well.
	 */
	@Test
	void theMomentsTheseCasesStandAtAnswerTheWayTheCasesNeed() {
		assertThat(SeasonClock.isFrozen(2027, at(WHILE_2027_RUNS))).isFalse();
		assertThat(SeasonClock.isFrozen(2027, at(A_SECOND_BEFORE_THE_FREEZE)))
				.as("a second before four, 2027 has frozen already, so that case measures nothing")
				.isFalse();
		assertThat(at(A_SECOND_BEFORE_THE_FREEZE).isAfter(SeasonClock.reportingEnds(2027)))
				.as("that second must stand after the end of reporting, or it cannot tell the two"
						+ " moments apart")
				.isTrue();
		assertThat(SeasonClock.isFrozen(2027, at(HALF_AN_HOUR_AFTER_THE_FREEZE))).isTrue();
		assertThat(SeasonClock.isFrozen(2028, at(HALF_AN_HOUR_AFTER_THE_FREEZE))).isFalse();
		assertThat(LocalTime.ofInstant(HALF_AN_HOUR_AFTER_THE_FREEZE, ZoneOffset.UTC))
				.as("half past four in Belgrade must read before four on a clock in UTC, or the"
						+ " case cannot tell the two zones apart")
				.isBefore(LocalTime.of(16, 0));
		assertThat(SeasonClock.isFrozen(2026, at(WHILE_2026_IS_HISTORY)))
				.as("2026 must not be frozen yet in October 2026, or the case about history"
						+ " measures the freeze and not the first season")
				.isFalse();
		assertThat(SeasonClock.isFrozen(A_MARATHON_OF_2015.getYear(), at(WHILE_2027_RUNS)))
				.as("2015 must be frozen by the clock while 2027 runs, or the case about it measures the"
						+ " first season alone and not the freeze")
				.isTrue();
		assertThat(A_MARATHON_OF_2015.getYear()).isLessThan(SeasonClock.FIRST_SEASON);

		/* THE SEASON AFTER A RACE OF 2027 IS 2028, and a route could read 2028 from three places:
		   the race's year, the clock's year, and the season on sale. */
		int afterTheTen = THE_TENS_DAY.getYear() + 1;

		assertThat(afterTheTen).isEqualTo(2028);
		assertThat(List.of(afterTheTen, at(WHILE_2027_RUNS).getYear() + 1,
				SeasonClock.seasonBeingPaidFor(at(WHILE_2027_RUNS))))
				.as("noon on 15 October 2027 must read 2028 from all three places, which is why the"
						+ " case that stands there cannot tell them apart and the two made at other"
						+ " instants exist")
				.containsOnly(afterTheTen);
		assertThat(SeasonClock.transferWindowOpen(at(A_SECOND_BEFORE_THE_WINDOW_OPENS)))
				.as("the window must not be open yet a second before it opens")
				.isFalse();
		assertThat(SeasonClock.seasonBeingPaidFor(at(A_SECOND_BEFORE_THE_WINDOW_OPENS)))
				.as("a second before the window opens the season on sale must still be the one"
						+ " running, or the case there cannot part it from the season after the race's")
				.isNotEqualTo(afterTheTen);
		assertThat(at(A_SECOND_BEFORE_THE_WINDOW_OPENS).getYear() + 1)
				.as("and the clock's year plus one must still be the race's, so that the case there"
						+ " parts the season on sale from the race's and nothing else")
				.isEqualTo(afterTheTen);
		assertThat(at(A_SECOND_BEFORE_THE_FREEZE).getYear() + 1)
				.as("a second before the freeze the clock must already be in the year after the race's,"
						+ " or the case there cannot part the clock's year from the race's")
				.isNotEqualTo(afterTheTen);
		assertThat(SeasonClock.seasonBeingPaidFor(at(A_SECOND_BEFORE_THE_FREEZE)))
				.as("and the season on sale must still be the race's year plus one there, so that the"
						+ " case parts the clock's year from the race's and nothing else")
				.isEqualTo(afterTheTen);
	}

	/**
	 * A CORRECTED COURSE REACHES EVERY RUN AT THE RACE, AND NOT ONE ROW ANYWHERE ELSE, AND EACH
	 * MEMBER WHOSE RUN MOVED IS TOLD IN HIS INBOX AND NOBODY ELSE IS.
	 *
	 * <p>The marathon is corrected to 42,195 km with a climb of 520 m and a fall of 310 m, and
	 * renamed and moved a day in the same request. Each of its three runs at the old course -
	 * the two runners' and the lapsed member's - comes back at the race's new course,
	 * its own time, the points the formula gives for those four, and the category 42,195 is
	 * (PDL P5: not a marathon but a longer race). The run already at the new course stays as it
	 * was. The half under the same event, the ten under another, and the two submissions at the
	 * marathon itself stay exactly as they were.
	 *
	 * <p>PDL P4, the owner's answer of 10.10.2026, in the journal's wording: „red u sandučetu sa
	 * starom i novom vrednošću", „mejl ne ide". One line per run that moved, to its member: each
	 * runner reads one, the lapsed member one, the member whose run did not move none, the member
	 * with only a waiting run at the marathon none, and no line is addressed to everybody.
	 *
	 * <p>And each line ENDS with the new value (PDL P18, 18.10.2026): the sentence that used to
	 * follow it, about the portal keeping no history of changes, is gone from every message the
	 * portal writes, so these are {@code endsWith} and not {@code contains}, which an appended
	 * sentence would not break.
	 */
	@Test
	void aCorrectedCourseReachesEveryRunAtTheRaceAndOnlyItsMembersAreTold() throws Exception {
		Map<Long, Run> untouched = rowsOf(runAtTheHalf, runAtTheTen, alreadyThereRun);
		List<Object> submissionsBefore = List.of(submitted(waitingSubmission),
				submitted(decidedSubmission));

		for (int seconds : new int[] {12600, 13800, 15000}) {
			theFormulaTellsTheseApart(seconds);
		}

		assertThat(change(theMarathon, ofALength("Maraton Avala", THE_MARATHONS_DAY.plusDays(1),
				"42.195", 520, 310)).getStatus()).isEqualTo(200);

		assertThat(rowOf(runnersFirst)).as("the runner's first run").isEqualTo(
				countedAt("42.195", 520, 310, 12600, "long"));
		assertThat(rowOf(runnersSecond)).as("the second runner's run, at a time of its own")
				.isEqualTo(countedAt("42.195", 520, 310, 13800, "long"));
		assertThat(rowOf(lapsedRun)).as("the run of the member whose fee has lapsed")
				.isEqualTo(countedAt("42.195", 520, 310, 15000, "long"));

		assertThat(rowsOf(runAtTheHalf, runAtTheTen, alreadyThereRun))
				.as("a run at another race, or one the correction did not move, was written over")
				.isEqualTo(untouched);
		assertThat(List.of(submitted(waitingSubmission), submitted(decidedSubmission)))
				.as("a submission at the race was written over").isEqualTo(submissionsBefore);

		assertThat(linesTo(runner)).as("the runner reads one line for his run")
				.extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(runner).get(0).body()).endsWith(asItWasAndAsItIs(12600));
		assertThat(newLines()).as("a season still running is told nothing of a frozen table")
				.allSatisfy(line -> assertThat(line.body()).doesNotContain(THE_TABLE_STAYS_THE_SAME));
		assertThat(linesTo(secondRunner)).as("the second runner reads one line for his run")
				.extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(secondRunner).get(0).body()).endsWith(asItWasAndAsItIs(13800));
		assertThat(linesTo(lapsed)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(lapsed).get(0).body()).endsWith(asItWasAndAsItIs(15000));
		assertThat(linesTo(alreadyThere)).as("a line about a run the correction did not move")
				.isEmpty();
		assertThat(linesTo(third)).as("a line about a run that is still waiting").isEmpty();
		assertThat(newLines()).as("a line nobody but its own three members should have read")
				.hasSize(3).allSatisfy(line -> assertThat(line.to()).isNotNull());
	}

	/**
	 * A CORRECTED LIMIT REACHES EVERY RUN AT A RACE TO A LIMIT, AND EACH RUNNER KEEPS WHAT HE
	 * COVERED.
	 *
	 * <p>PDL P4, 29.08.2026, in the journal's wording: on a race to a limit {@code Tsec} is the
	 * race's own limit, the same for everyone who finished it, while the length, the climb and
	 * the fall are the runner's. Six hours become twenty four: both runs take the new limit and
	 * keep their own course, which is unlike the race's own climb and fall.
	 */
	@Test
	void aCorrectedLimitReachesEveryRunAndEachRunnerKeepsWhatHeCovered() throws Exception {
		assertThat(BtlScoreCalculator.calculateAtALimit(61.3, 350, 130, 86400))
				.as("the race's climb read into the run would have to come out different")
				.isNotEqualByComparingTo(BtlScoreCalculator.calculateAtALimit(61.3, 120, 130, 86400));
		assertThat(BtlScoreCalculator.calculateAtALimit(61.3, 120, 130, 21600))
				.as("the run's old time would have to come out different")
				.isNotEqualByComparingTo(BtlScoreCalculator.calculateAtALimit(61.3, 120, 130, 86400));

		assertThat(change(sixHours, toALimit("Sest sati", SIX_HOURS_DAY, 86400, 350, 410))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(runnersSixHours)).isEqualTo(countedAtALimit("61.3", 120, 130, 86400, "ultra"));
		assertThat(rowOf(thirdsSixHours)).isEqualTo(countedAtALimit("55", 90, 80, 86400, "ultra"));
		/* AND BY THE FORMULA OF A RACE TO A LIMIT, written out and worked in Python (the owner's reference
		   calculation) and not asked of the calculator: the same figures counted as a race of a length are
		   0.51 and 0.34, so a recount that did not read the kind of the race fails here. */
		assertThat(rowOf(runnersSixHours).points()).isEqualByComparingTo("1.53");
		assertThat(rowOf(thirdsSixHours).points()).isEqualByComparingTo("1.07");
		assertThat(linesTo(runner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(third)).extracting(Line::subject).containsExactly(RECOUNTED);
	}

	/**
	 * A CORRECTED CLIMB ALONE REACHES EVERY RUN AT THE RACE, AND EACH MEMBER WHOSE RUN MOVED IS
	 * TOLD.
	 *
	 * <p>The second round of review of this PR measured that the question „is this run as it was"
	 * could skip the climb altogether and every case stayed green: each of the others that moves
	 * the climb moves the fall and the length with it, so a run that differs from the new course
	 * in the climb and nothing else was never in front of it. Here the marathon's climb goes from
	 * 300 m to 520 m and its length ({@code 42.2}), its fall, its name and its day are sent as they
	 * were. The two runners' runs and the lapsed member's one agree with the new course on every
	 * figure but that one, and each of them has to come back at the new climb, at its own time and
	 * with the points the formula gives, with its line in the inbox.
	 */
	@Test
	void aCorrectedClimbAloneReachesEveryRunAtTheRaceAndEachMemberWhoseRunMovedIsTold()
			throws Exception {
		for (int seconds : new int[] {12600, 13800, 15000}) {
			assertThat(counted("42.2", 520, 280, seconds))
					.as("the new climb gives the same points as the old one at %s s", seconds)
					.isNotEqualByComparingTo(counted("42.2", 300, 280, seconds));
		}

		assertThat(change(theMarathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.2", 520, 280))
				.getStatus()).isEqualTo(200);

		theMarathonsRunsStandAt(520, 280);
	}

	/**
	 * AND A CORRECTED FALL ALONE DOES THE SAME - the other figure the question could skip, for the
	 * same reason: the marathon's fall goes from 280 m to 150 m and nothing else it fixes moves.
	 */
	@Test
	void aCorrectedFallAloneReachesEveryRunAtTheRaceAndEachMemberWhoseRunMovedIsTold()
			throws Exception {
		for (int seconds : new int[] {12600, 13800, 15000}) {
			assertThat(counted("42.2", 300, 150, seconds))
					.as("the new fall gives the same points as the old one at %s s", seconds)
					.isNotEqualByComparingTo(counted("42.2", 300, 280, seconds));
		}

		assertThat(change(theMarathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.2", 300, 150))
				.getStatus()).isEqualTo(200);

		theMarathonsRunsStandAt(300, 150);
	}

	/**
	 * THE SAME COURSE SENT AGAIN, AT ANOTHER SCALE AND UNDER ANOTHER NAME AND DAY, COUNTS
	 * NOTHING AGAIN AND TELLS NOBODY.
	 *
	 * <p>The screen sends every race of an event each time the event is saved, so this is the
	 * ordinary request and not a curiosity. The length goes out as {@code 42.20} against the
	 * {@code 42.2000} the column reads back, the name changes and the day moves inside 2027.
	 * The marathon's runs are put at points the formula would not give them first, so a
	 * recount over the same course would still leave a trace.
	 */
	@Test
	void theSameCourseSentAgainCountsNothingAgainAndTellsNobody() throws Exception {
		db.sql("update result set points = ? where race_id = ?")
				.params(NOT_WHAT_THE_FORMULA_GIVES, theMarathon).update();
		Map<Long, Run> before = rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun,
				runAtTheHalf, runAtTheTen);

		assertThat(change(theMarathon, ofALength("Maraton pod drugim imenom",
				THE_MARATHONS_DAY.plusDays(1), "42.20", 300, 280)).getStatus()).isEqualTo(200);

		assertThat(rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun, runAtTheHalf,
				runAtTheTen))
				.as("a save that moved nothing the race fixes counted a run again")
				.isEqualTo(before);
		assertThat(newLines()).as("a save that moved nothing told somebody something").isEmpty();
	}

	/**
	 * A FIGURE THE KIND DOES NOT FIX MOVES NO RUN: the climb and the fall of a race to a limit,
	 * and of a free race.
	 */
	@Test
	void aFigureTheKindDoesNotFixMovesNoRun() throws Exception {
		db.sql("update result set points = ? where race_id = ?")
				.params(NOT_WHAT_THE_FORMULA_GIVES, sixHours).update();
		Map<Long, Run> before = rowsOf(runnersSixHours, thirdsSixHours, runAtTheFreeOne);

		assertThat(change(sixHours, toALimit("Sest sati", SIX_HOURS_DAY, 21600, 500, 600))
				.getStatus()).isEqualTo(200);
		assertThat(change(theFreeOne, free("Slobodna", THE_FREE_ONES_DAY, 333, 222)).getStatus())
				.isEqualTo(200);

		assertThat(rowsOf(runnersSixHours, thirdsSixHours, runAtTheFreeOne))
				.as("a climb or a fall that is in no run's score counted a run again")
				.isEqualTo(before);
		assertThat(newLines()).isEmpty();
	}

	/**
	 * PDL P4, THE OWNER'S ANSWER OF 10.10.2026: A RACE THAT CARRIES AN APPROVED RUN KEEPS ITS
	 * KIND, AND NOTHING IS LOST.
	 *
	 * <p>In the journal's wording: „Promena VRSTE trke koja već ima odobrene rezultate se odbija
	 * uz razlog (409), kao pomeranje trke preko 1. januara; ništa se ne gubi." The review of this
	 * route measured what it closes: the marathon turned into six hours left its runs as they
	 * were, and the NEXT save, correcting only the limit, took every runner's real time away for
	 * good. So both saves are sent here, and both are refused.
	 *
	 * <p>An approved run is a row of {@code result}, whoever's it is, and the free race asks it
	 * where nothing else gives the same answer: its one run is the lapsed member's, and nothing
	 * in the queue stands behind it. A question asked of the active members only, or of the
	 * queue's approvals, finds nothing there to lose, and the free race is refused all the same.
	 *
	 * <p>The other side of the line: the cross-country course carries a waiting run and an
	 * approval whose run its member has since taken back, and no row of {@code result}, so it
	 * changes its kind. A waiting run is counted at its approval against the race as it stands
	 * then, and a run taken back is nothing to lose.
	 */
	@Test
	void aRaceWithACountedRunKeepsItsKindAndNothingIsLost() throws Exception {
		Map<Long, Run> before = rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun,
				runAtTheFreeOne);

		MockHttpServletResponse toSixHours = change(theMarathon,
				toALimit("Maraton", THE_MARATHONS_DAY, 21600, 300, 280));
		MockHttpServletResponse thenItsLimit = change(theMarathon,
				toALimit("Maraton", THE_MARATHONS_DAY, 25200, 300, 280));
		MockHttpServletResponse theFreeOneToALength = change(theFreeOne,
				ofALength("Slobodna", THE_FREE_ONES_DAY, "8", 200, 210));

		/* THE HARM FIRST, so that a route which let the change of kind through fails here on the
		   runner's lost figures - the finding itself - and not only on a status code. */
		assertThat(rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun, runAtTheFreeOne))
				.as("a runner's own figures were written over").isEqualTo(before);
		assertThat(List.of(toSixHours.getStatus(), thenItsLimit.getStatus(),
				theFreeOneToALength.getStatus())).containsExactly(409, 409, 409);
		assertThat(List.of(reasonIn(toSixHours), reasonIn(thenItsLimit),
				reasonIn(theFreeOneToALength))).containsOnly(
				RaceWriteApi.THE_KIND_CANNOT_CHANGE_ONCE_RUNS_ARE_COUNTED);
		assertThat(List.of(kindOf(theMarathon), kindOf(theFreeOne)))
				.as("a race took the kind it was refused").containsExactly("length", "free");
		assertThat(newLines()).isEmpty();

		assertThat(change(aCrossCountry, toALimit("Kros", THE_MARATHONS_DAY, 3600, 50, 50))
				.getStatus()).as("a race with only a waiting run and a run taken back kept its kind")
				.isEqualTo(200);
		assertThat(kindOf(aCrossCountry)).isEqualTo("time");
	}

	/**
	 * A REFUSED EDIT COUNTS NOTHING AGAIN, and it is a real hazard and not a formality: a
	 * refusal the route RETURNS commits whatever was written before it.
	 *
	 * <p>PDL P10b refuses the marathon carried across 1 January with its runs; the same request
	 * corrects its climb, so a recount that ran before the refusal would stand under the 409.
	 */
	@Test
	void aRefusedEditCountsNothingAgain() throws Exception {
		Map<Long, Run> before = rowsOf(runnersFirst, runnersSecond, lapsedRun);

		MockHttpServletResponse answer = change(theMarathon,
				ofALength("Maraton", LocalDate.parse("2026-12-30"), "42.2", 520, 280));

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(reasonIn(answer)).isEqualTo(RaceWriteApi.THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR);
		assertThat(rowsOf(runnersFirst, runnersSecond, lapsedRun))
				.as("a refused edit counted the runs again").isEqualTo(before);
		assertThat(newLines()).isEmpty();
	}

	/**
	 * A CORRECTION THAT CARRIES A MEMBER OVER THE BEGINNERS' THRESHOLD CLOSES HIS CATEGORY FOR
	 * THE NEXT SEASON, AND HE IS TOLD.
	 *
	 * <p>PDL P4, the owner's answer of 10.10.2026, in the journal's wording: „poruku o
	 * početničkoj kategoriji kad joj preračun zatvori ili ponovo otvori pravo, u oba smera". The
	 * ten is corrected from 10 to 12 km: the rookie's one run of 2027 goes from under twelve
	 * points to over it, so the beginners' category closes for 2028. The other member at the ten
	 * was over the threshold before and is over it after: he reads the line about his run and
	 * nothing about his category.
	 *
	 * <p><b>WHAT THIS CASE TELLS APART, AND WHAT IT DOES NOT.</b> It stands at noon on 15 October
	 * 2027, where 2028 is the race's year plus one, the clock's year plus one and the season on
	 * sale all at once. So it tells the season AFTER the race's from the race's OWN season, which
	 * is 2027 and which a season never closes on itself, and from nothing else: a route that asked
	 * the clock's year, or the season on sale, passes it. The two cases that follow the one
	 * opening the category again make the same correction at the instants where those two
	 * readings part from the race's.
	 */
	@Test
	void aCorrectionThatCarriesAMemberOverTheThresholdClosesHisCategoryAndHeIsTold()
			throws Exception {
		theRookieIsCarriedOverTheThresholdAndToldHisCategoryClosesFor2028();
	}

	/** What the line says of a man (the fixture's rookie is one) and of a woman: the participle by the sex of who reads. */
	private String crossed = "prešao prag od 12 bodova";

	private String fell = "pao ispod praga od 12 bodova";

	/**
	 * THE SAME TWO LINES FOR A WOMAN (owner, 21.11.2026: „po polu primaoca"): the rookie of the fixture is a
	 * man, and here he is a woman, so a line that says „prešao" to everybody, or reads the sex of anybody but
	 * the one it is addressed to, fails on one of the two.
	 */
	@Test
	void aWomanCarriedOverTheThresholdIsToldInTheFeminine() throws Exception {
		db.sql("update competitor set gender = 'F' where id = ?").param(rookie).update();
		crossed = "prešla prag od 12 bodova";

		theRookieIsCarriedOverTheThresholdAndToldHisCategoryClosesFor2028();
	}

	@Test
	void aWomanCarriedBackUnderTheThresholdIsToldInTheFeminineToo() throws Exception {
		db.sql("update competitor set gender = 'F' where id = ?").param(rookie).update();
		fell = "pala ispod praga od 12 bodova";

		theRookieIsCarriedBackUnderTheThresholdAndToldHisCategoryOpensAgainFor2028();
	}

	/**
	 * The ten corrected from 10 to 12 km at whatever instant the clock stands at: the rookie's one
	 * run of 2027 crosses the threshold, his category closes for 2028 and he is told so, and the
	 * other member at the ten reads the line about his run and nothing else. One body for the
	 * three instants it is made at, so that the instant is the only thing that differs between
	 * the cases.
	 */
	private void theRookieIsCarriedOverTheThresholdAndToldHisCategoryClosesFor2028()
			throws Exception {
		assertThat(counted("10", 120, 110, 3000)).isLessThan(new BigDecimal("12"));
		assertThat(counted("12", 120, 110, 3000)).isGreaterThanOrEqualTo(new BigDecimal("12"));

		assertThat(change(anotherEventsTen, ofALength("Desetka", THE_TENS_DAY, "12", 120, 110))
				.getStatus()).isEqualTo(200);

		assertThat(linesTo(rookie)).extracting(Line::subject).containsExactly(RECOUNTED,
				"Početnička kategorija ti je zatvorena");
		assertThat(linesTo(rookie).get(1).body())
				.contains("Ispravljene su mere trke Desetka od 05.09.2027")
				.contains(crossed)
				.contains("zatvorena za sezonu 2028.");
		assertThat(linesTo(third)).extracting(Line::subject).containsExactly(RECOUNTED);
	}

	/**
	 * AND A CORRECTION THAT TAKES HIM BACK UNDER IT OPENS THE CATEGORY AGAIN, AND HE IS TOLD
	 * THAT TOO - the other direction of the same answer.
	 */
	@Test
	void aCorrectionThatTakesAMemberBackUnderTheThresholdOpensHisCategoryAgainAndHeIsTold()
			throws Exception {
		theRookieIsCarriedBackUnderTheThresholdAndToldHisCategoryOpensAgainFor2028();
	}

	/**
	 * A SEASON HE LEFT STILL SHUTS THE CATEGORY, AND A CORRECTION THAT TAKES HIM UNDER THE THRESHOLD OPENS IT AGAIN
	 * AND HE IS TOLD, which is the other road down kept by the owner's decision of 19.12.2026, against the
	 * recommendation: „Pad bodova i dalje vraća početničku ... sa porukom iz odluke od 10.10.2026”. The rookie leaves
	 * 2027 before the correction, written as {@code MemberMembershipApi} writes a deactivation (the row goes, the trail
	 * says why), and over the threshold: for „Odustajanje” 2028 stays shut until the correction, which opens it and
	 * tells him („Za „Stornirana uplata”, „Odustajanje” i „Drugi razlog” zatvorena početnička ostaje zatvorena”); for
	 * „Greška u evidenciji” 2027 was never his, the category was open before the correction and nothing about it is
	 * said („vraća, bez poruke”).
	 */
	@ParameterizedTest
	@CsvSource({"withdrawal, true", "recordingError, false"})
	void aSeasonLeftShutsTheCategoryUnlessItWasAnErrorAndACorrectionUnderTheThresholdOpensItAndSaysSo(String reason,
			boolean told) throws Exception {
		db.sql("update result set seconds = 2880, points = ? where id = ?")
				.params(counted("10", 120, 110, 2880), rookiesRun).update();
		db.sql("delete from membership where competitor_id = ? and season = 2027").param(rookie).update();
		db.sql("insert into membership_change (competitor_id, season, action, basis_before, basis_after, reason,"
						+ " decided_by, decided_by_name, decided_at) values (?, 2027, 'cancelled', 'feeExempt', null, ?,"
						+ " null, 'Probni Probic', timestamptz '2027-10-01 09:00:00+00')")
				.params(rookie, reason).update();

		assertThat(change(anotherEventsTen, ofALength("Desetka", THE_TENS_DAY, "9.5", 120, 110))
				.getStatus()).isEqualTo(200);

		assertThat(linesTo(rookie)).extracting(Line::subject)
				.as("the line about the category after the season was left for %s", reason)
				.isEqualTo(told ? List.of(RECOUNTED, "Početnička kategorija ti je ponovo otvorena") : List.of(RECOUNTED));
		assertThat(linesTo(third)).extracting(Line::subject).containsExactly(RECOUNTED);
	}

	/**
	 * The rookie's run is put at a time that carries him over the threshold, and the ten is
	 * corrected from 10 to 9.5 km at whatever instant the clock stands at: his one run of 2027 goes
	 * back under it, his category opens again for 2028 and he is told so, and the other member at
	 * the ten reads the line about his run and nothing else. One body for the instants it is made
	 * at, as the one that closes the category is.
	 */
	private void theRookieIsCarriedBackUnderTheThresholdAndToldHisCategoryOpensAgainFor2028()
			throws Exception {
		db.sql("update result set seconds = 2880, points = ? where id = ?")
				.params(counted("10", 120, 110, 2880), rookiesRun).update();
		assertThat(counted("10", 120, 110, 2880)).isGreaterThanOrEqualTo(new BigDecimal("12"));
		assertThat(counted("9.5", 120, 110, 2880)).isLessThan(new BigDecimal("12"));

		assertThat(change(anotherEventsTen, ofALength("Desetka", THE_TENS_DAY, "9.5", 120, 110))
				.getStatus()).isEqualTo(200);

		assertThat(linesTo(rookie)).extracting(Line::subject).containsExactly(RECOUNTED,
				"Početnička kategorija ti je ponovo otvorena");
		assertThat(linesTo(rookie).get(1).body())
				.contains(fell)
				.contains("ponovo otvorena za sezonu 2028.");
		assertThat(linesTo(third)).extracting(Line::subject).containsExactly(RECOUNTED);
	}

	/**
	 * THE SEASON THE CATEGORY CLOSES FOR IS THE RACE'S YEAR PLUS ONE AND NOT THE SEASON ON SALE,
	 * asked a second before the transfer window opens.
	 *
	 * <p>The correction of the case that closes the category, made at 23:59:59 on 14 October 2027.
	 * The season on sale is still 2027 then, and the race's year plus one is 2028: a route that
	 * took the season from {@link SeasonClock#seasonBeingPaidFor} would ask for the category of
	 * the season the run is part of, which a season never closes on itself, so the rookie's
	 * category would stay open and he would be told nothing about it. At noon on the next day the
	 * two readings are one number, which is why the second review of this PR found that swap
	 * standing green under every case here.
	 */
	@Test
	void theSeasonTheCategoryClosesForIsTheRacesYearPlusOneAndNotTheSeasonOnSale()
			throws Exception {
		clock.moveTo(A_SECOND_BEFORE_THE_WINDOW_OPENS);

		theRookieIsCarriedOverTheThresholdAndToldHisCategoryClosesFor2028();
	}

	/**
	 * THE SEASON THE CATEGORY CLOSES FOR IS THE RACE'S YEAR PLUS ONE AND NOT THE CLOCK'S YEAR
	 * PLUS ONE, asked a second before the freeze on New Year's Day.
	 *
	 * <p>The correction of the case that closes the category, of a race of 2027, made at 15:59:59
	 * on 1 January 2028: 2027 has not frozen, the clock is in 2028, and the category closes for
	 * 2028 and not for 2029. A route that took the clock's year plus one would close it for a
	 * season two years after the race's and say so in the line. At noon on 15 October 2027 the two
	 * readings are one number, which is why the second review of this PR found that swap standing
	 * green under every case here.
	 */
	@Test
	void theSeasonTheCategoryClosesForIsTheRacesYearPlusOneAndNotTheClocks() throws Exception {
		clock.moveTo(A_SECOND_BEFORE_THE_FREEZE);

		theRookieIsCarriedOverTheThresholdAndToldHisCategoryClosesFor2028();
	}

	/**
	 * A CATEGORY ALREADY CLOSED FOR THE SEASON AFTER NEXT STILL CLOSES FOR THE NEXT ONE, AND HE IS
	 * TOLD: the question asked BEFORE the rows move is asked for the race's year plus one.
	 *
	 * <p>The rookie also ran a half marathon on 1 January 2028, over the threshold on its own
	 * ({@link #theRookieAlsoRanOverTheThresholdInTheYearAfter}), so his category for 2029 is closed
	 * already whatever is done to the ten, and his category for 2028 is not: that one is decided off
	 * 2027 alone. The clock stands a second before the freeze, in 2028, so the clock's year plus one
	 * IS 2029. The correction of the ten closes the category for 2028 and the line says so. A route
	 * that asked whether it WAS open of the clock's year plus one sees it closed before the rows
	 * move and closed after them, and tells him nothing. In the cases above no total of 2028
	 * matters to anybody's category (the rookie has none, and the other member is closed by 2027
	 * alone), so nothing parts 2029 from 2028, which is why that swap at one of the two questions
	 * survived them (S2a of round 4 of this PR).
	 */
	@Test
	void aCategoryAlreadyClosedForTheSeasonAfterNextStillClosesForTheNextOneAndHeIsTold()
			throws Exception {
		clock.moveTo(A_SECOND_BEFORE_THE_FREEZE);
		theRookieAlsoRanOverTheThresholdInTheYearAfter();

		theRookieIsCarriedOverTheThresholdAndToldHisCategoryClosesFor2028();
	}

	/**
	 * A CATEGORY CLOSED FOR THE SEASON AFTER NEXT STILL OPENS AGAIN FOR THE NEXT ONE, AND HE IS
	 * TOLD: the question asked AFTER the rows move is asked for the race's year plus one.
	 *
	 * <p>The other direction of the case above, with the same half marathon of 2028. The rookie's
	 * run of 2027 is first over the threshold, so his category for 2028 is closed, and the
	 * correction of the ten to 9.5 km takes it back under, so the category opens again for 2028
	 * while the run of 2028 keeps it closed for 2029. A route that asked whether it IS open of the
	 * clock's year plus one after the rows move sees it closed on both sides and tells him nothing
	 * (S2b of round 4 of this PR).
	 */
	@Test
	void aCategoryClosedForTheSeasonAfterNextStillOpensAgainForTheNextOneAndHeIsTold()
			throws Exception {
		clock.moveTo(A_SECOND_BEFORE_THE_FREEZE);
		theRookieAlsoRanOverTheThresholdInTheYearAfter();

		theRookieIsCarriedBackUnderTheThresholdAndToldHisCategoryOpensAgainFor2028();
	}

	/**
	 * The rookie's second season: a half marathon on 1 January 2028 run at a time that is over the
	 * threshold on its own. His best single season before 2029 is then this one whatever the ten
	 * says, and his best before 2028 is still the ten alone, which is what lets a question about
	 * 2029 be told from a question about 2028.
	 */
	private void theRookieAlsoRanOverTheThresholdInTheYearAfter() {
		long theHalf = race("novogodisnja-2028", "Novogodisnji polumaraton", NEW_YEARS_DAY, "length",
				0, "21.1", 100, 90);

		assertThat(counted("21.1", 100, 90, 6000))
				.as("a half marathon of 2028 under the threshold would not part 2029 from 2028")
				.isGreaterThanOrEqualTo(new BigDecimal("12"));

		result(rookie, theHalf, "21.1", 100, 90, 6000, counted("21.1", 100, 90, 6000));
	}

	/**
	 * IN THE SIX HOURS BEFORE THE FREEZE, A RACE OF THE SEASON JUST ENDED IS STILL COUNTED
	 * AGAIN.
	 *
	 * <p>PDL P9: the season ends at midnight, reporting at ten, and the tables freeze at four -
	 * „Šest sati između dva roka je prostor da administrator stigne da verifikuje poslednje
	 * prijave." A correction a second before four is a correction of a season still being
	 * counted.
	 */
	@Test
	void inTheSixHoursBeforeTheFreezeARaceOfTheSeasonJustEndedIsStillCountedAgain() throws Exception {
		clock.moveTo(A_SECOND_BEFORE_THE_FREEZE);

		assertThat(change(theMarathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.195", 520, 310))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(runnersFirst)).isEqualTo(countedAt("42.195", 520, 310, 12600, "long"));
		assertThat(rowOf(lapsedRun)).isEqualTo(countedAt("42.195", 520, 310, 15000, "long"));
	}

	/**
	 * PDL P4, THE OWNER'S DECISION OF 15.11.2026: AFTER THE FREEZE A RACE OF THE FROZEN SEASON COUNTS
	 * ITS RUNS AGAIN, LIKE A RACE OF THE SEASON NOW RUNNING, AND ASKS NOTHING ABOUT THE CATEGORY.
	 *
	 * <p>The owner, in his own words: „Takva trka vise ne postoji, ovo ne sme da se desava nikad i
	 * nigde na sajtu"; in the journal's: „Rezultat na trci zadate dužine uvek nosi dužinu, uspon i
	 * spust svoje trke i bodove izračunate iz njih, i u istoriji pre 2027 i u zamrznutoj sezoni".
	 * Half an hour after the freeze, with no snapshot written yet, the marathon of 2027, the ten of
	 * 2027 and the race of 1 January 2028 are corrected: every run at the three moves, and each
	 * member whose run moved is told, and nobody else.
	 *
	 * <p><b>The category is told apart by the season and by nothing else.</b> The ten corrected from
	 * 10 to 12 km carries the rookie's one run of 2027 over the threshold, which in a season still
	 * counted closes his category for 2028 and tells him so
	 * ({@link #aCorrectionThatCarriesAMemberOverTheThresholdClosesHisCategoryAndHeIsTold}). In a
	 * season that has frozen nothing is asked (the line {@code ResultsByTheLeagueApi} keeps, and
	 * PDL, 30.10.2026: the threshold counts the points „u trenutku njenog zamrzavanja"), so he reads
	 * the line about his run and nothing about his category. No snapshot stands here on purpose: the
	 * threshold of a season with one is read off it and could not move whatever was asked, so this
	 * is the one state in which a route that asked would answer differently.
	 */
	@Test
	void afterTheFreezeARaceOfTheFrozenSeasonCountsItsRunsAgainAndAsksNothingAboutTheCategory()
			throws Exception {
		clock.moveTo(HALF_AN_HOUR_AFTER_THE_FREEZE);
		assertThat(db.sql("select count(*) from season_frozen where season = 2027").query(Long.class).single())
				.as("a snapshot of 2027 stands, so the category could not move whatever the route asked")
				.isZero();
		Map<Long, Run> untouched = rowsOf(runAtTheHalf, alreadyThereRun);

		assertThat(change(theMarathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.195", 520, 310))
				.getStatus()).isEqualTo(200);
		assertThat(change(newYearsRace, ofALength("Novogodisnja", NEW_YEARS_DAY, "5.2", 60, 45))
				.getStatus()).isEqualTo(200);
		assertThat(change(anotherEventsTen, ofALength("Desetka", THE_TENS_DAY, "12", 120, 110))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(runnersFirst)).as("the runner's run at the marathon of a frozen season")
				.isEqualTo(countedAt("42.195", 520, 310, 12600, "long"));
		assertThat(rowOf(runnersSecond)).isEqualTo(countedAt("42.195", 520, 310, 13800, "long"));
		assertThat(rowOf(lapsedRun)).isEqualTo(countedAt("42.195", 520, 310, 15000, "long"));
		assertThat(rowOf(rookiesRun)).as("the rookie's run at the ten of a frozen season")
				.isEqualTo(countedAt("12", 120, 110, 3000, "short"));
		assertThat(rowOf(runOnNewYearsDay)).as("a race of the season now running")
				.isEqualTo(countedAt("5.2", 60, 45, 1500, "short"));
		assertThat(rowsOf(runAtTheHalf, alreadyThereRun))
				.as("a run at another race, or one the correction did not move, was written over")
				.isEqualTo(untouched);

		assertThat(linesTo(runner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(secondRunner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(lapsed)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(runner).get(0).body()).as("a run of a frozen season is told its table stays")
				.endsWith(THE_TABLE_STAYS_THE_SAME_IN_2027);
		assertThat(linesTo(secondRunner).get(0).body()).endsWith(THE_TABLE_STAYS_THE_SAME_IN_2027);
		assertThat(linesTo(lapsed).get(0).body()).endsWith(THE_TABLE_STAYS_THE_SAME_IN_2027);
		assertThat(linesTo(rookie).get(0).body()).as("the ten of the frozen season")
				.endsWith(THE_TABLE_STAYS_THE_SAME_IN_2027);
		assertThat(linesTo(third)).as("his run at the ten of 2027 is told, his run of New Year's Day of 2028 is not")
				.filteredOn(line -> line.body().contains(THE_TABLE_STAYS_THE_SAME))
				.singleElement().satisfies(line -> assertThat(line.body())
						.contains("trke Desetka ").endsWith(THE_TABLE_STAYS_THE_SAME_IN_2027));
		assertThat(linesTo(third)).filteredOn(line -> line.body().contains("Novogodisnja"))
				.singleElement().satisfies(line -> assertThat(line.body())
						.doesNotContain(THE_TABLE_STAYS_THE_SAME));
		assertThat(linesTo(alreadyThere)).as("a line about a run the correction did not move").isEmpty();
		assertThat(linesTo(rookie)).as("a frozen season asked about the category")
				.extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(third)).as("his run at the ten and his run of New Year's Day")
				.extracting(Line::subject).containsExactly(RECOUNTED, RECOUNTED);
		assertThat(newLines()).as("a line nobody but the members whose runs moved should have read")
				.hasSize(6).allSatisfy(line -> assertThat(line.to()).isNotNull());
	}

	/**
	 * AND A FROZEN SEASON WHOSE SNAPSHOT IS WRITTEN KEEPS EVERY TABLE OF IT AS IT FROZE, WHILE THE RUNS
	 * UNDER IT ARE COUNTED AGAIN.
	 *
	 * <p>The owner's decision of 15.11.2026 (PDL P4), in the journal's wording: „Zamrznuta tabela i rang
	 * lista ostaju konstante kakve su zamrznute", and the memory of the owner's word that frozen tables
	 * and top lists are never counted again. The freeze is the job itself ({@link ASeasonFreezes}), run at
	 * 16:00 on 1 January 2028; then the marathon of 2027 is corrected half an hour later. Every row of
	 * every table whose name begins with {@code season_} is read off the catalogue before and after, and
	 * the snapshot as the public reads it ({@code /api/frozen-tables/2027}) too: both stay byte for byte.
	 *
	 * <p><b>And the comparison compares something:</b> the snapshot holds the runner's points of 2027, and
	 * the recount moves the total of his 2027 that a freeze taken now would write. So a recount that
	 * wrote its new totals into the snapshot fails here, and a recount that did not happen fails on the
	 * row of his run.
	 */
	@Test
	void aCorrectionOfARaceOfAFrozenSeasonLeavesEveryTableOfItsSnapshotAsItFroze() throws Exception {
		BigDecimal hisSeasonAtTheFreeze = best.live(runner).get(runner).get(2027);

		freezeAt(LocalDateTime.of(2028, 1, 1, 16, 0));
		clock.moveTo(HALF_AN_HOUR_AFTER_THE_FREEZE);
		linesBefore = db.sql("select coalesce(max(id), 0) from message").query(Long.class).single();

		List<String> frozen = frozenTables();
		String served = served("/api/frozen-tables/2027");

		assertThat(db.sql("select points from season_competitor where season = 2027 and competitor_id = ?")
				.param(runner).query(BigDecimal.class).single())
				.as("the snapshot does not hold the runner's season, so it compares nothing about him")
				.isEqualByComparingTo(hisSeasonAtTheFreeze);

		assertThat(change(theMarathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.195", 520, 310))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(runnersFirst)).isEqualTo(countedAt("42.195", 520, 310, 12600, "long"));
		assertThat(best.live(runner).get(runner).get(2027))
				.as("the recount moved nothing a freeze would write, so the comparison below says nothing")
				.isNotEqualByComparingTo(hisSeasonAtTheFreeze);

		assertThat(frozenTables()).as("a table of the frozen season moved").isEqualTo(frozen);
		assertThat(served("/api/frozen-tables/2027")).as("the frozen season as the public reads it moved")
				.isEqualTo(served);

		assertThat(linesTo(runner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(secondRunner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(lapsed)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(newLines()).hasSize(3).allSatisfy(line -> assertThat(line.to()).isNotNull())
				.allSatisfy(line -> assertThat(line.body()).endsWith(THE_TABLE_STAYS_THE_SAME_IN_2027));
	}

	/**
	 * THE SEASON OF A RACE IS THE SEASON OF ITS OWN DAY, AND NOT THE SEASON OF THE EVENT IT IS RUN AT.
	 *
	 * <p>Every event of the fixture has one day, so a season worked out from the event's {@code date}
	 * gives what the race's own day gives (measured 06.11.2026: the event's year in place of the
	 * race's, 98 of 98 green). Here one event begins on 31 December 2027 and holds two races, one on
	 * that day and one on 1 January 2028, with a run at each, and both are corrected from 10 to 12 km
	 * half an hour after the freeze. Since 15.11.2026 both count their runs again whatever the season
	 * (PDL P4), so what the season still decides is whether the category is asked: the rookie's one
	 * run of 2028 crosses the threshold, and since 2028 is running his category closes for 2029 and he
	 * is told so. A season taken from the event's day would hold the second race frozen, ask nothing,
	 * and tell him nothing; and its year plus one would be 2028, which 2027 alone decides.
	 */
	@Test
	void aTwoDayEventHoldsOneRaceOfTheFrozenSeasonAndOneOfTheRunningSeasonAndEachIsJudgedByItsOwnDay()
			throws Exception {
		assertThat(counted("10", 120, 110, 3000)).isLessThan(new BigDecimal("12"));
		assertThat(counted("12", 120, 110, 3000)).isGreaterThanOrEqualTo(new BigDecimal("12"));
		event("dvodnevna-2027", "Dvodnevna trka", LocalDate.parse("2027-12-31"));

		long theFirstDay = race("dvodnevna-2027", "Dvodnevna prva", LocalDate.parse("2027-12-31"), "length", 0,
				"10", 120, 110);
		long theSecondDay = race("dvodnevna-2027", "Dvodnevna druga", NEW_YEARS_DAY, "length", 0, "10", 120, 110);
		long runOnTheFirstDay = result(secondRunner, theFirstDay, "10", 120, 110, 3000,
				counted("10", 120, 110, 3000));
		long runOnTheSecondDay = result(rookie, theSecondDay, "10", 120, 110, 3000, counted("10", 120, 110, 3000));

		clock.moveTo(HALF_AN_HOUR_AFTER_THE_FREEZE);

		assertThat(change(theFirstDay, ofALength("Dvodnevna prva", LocalDate.parse("2027-12-31"), "12", 120, 110))
				.getStatus()).isEqualTo(200);
		assertThat(change(theSecondDay, ofALength("Dvodnevna druga", NEW_YEARS_DAY, "12", 120, 110))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(runOnTheFirstDay)).as("a race of the frozen season did not count its run again")
				.isEqualTo(countedAt("12", 120, 110, 3000, "short"));
		assertThat(rowOf(runOnTheSecondDay)).as("a race of the season now running did not count its run again")
				.isEqualTo(countedAt("12", 120, 110, 3000, "short"));
		assertThat(linesTo(secondRunner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(rookie)).as("the season of the second race is not its own day's")
				.extracting(Line::subject).containsExactly(RECOUNTED, "Početnička kategorija ti je zatvorena");
		assertThat(linesTo(rookie).get(1).body()).contains("zatvorena za sezonu 2029.");
	}

	/**
	 * THE REFUSAL OF A CHANGE OF KIND IS UNCONDITIONAL: A RACE OF A FROZEN SEASON AND A RACE OF HISTORY
	 * KEEP THEIR KIND TOO, whatever the clock says.
	 *
	 * <p>Owner, 10.10.2026, decision (1): a race that carries an approved result keeps its kind, and the
	 * decision names no season. The case above stands in the running season, so a refusal that was
	 * asked only of a season still counted (from the first season on, and not frozen) refuses it
	 * identically and passes (measured 06.11.2026: 100 of 100 green). Here the same change is asked of
	 * a marathon of 2027 half an hour after the freeze and of a race of April 2026, which is before the
	 * first season: both are refused with the reason, and the runs stay as they were, since the path
	 * of a correction counts a race as it stands now and checks no freeze.
	 */
	@Test
	void aRaceOfAFrozenSeasonAndARaceOfHistoryKeepTheirKindToo() throws Exception {
		clock.moveTo(HALF_AN_HOUR_AFTER_THE_FREEZE);
		Map<Long, Run> frozen = rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun);

		MockHttpServletResponse ofTheFrozenSeason = change(theMarathon,
				toALimit("Maraton", THE_MARATHONS_DAY, 21600, 300, 280));

		assertThat(ofTheFrozenSeason.getStatus()).as("a race of a frozen season changed its kind").isEqualTo(409);
		assertThat(reasonIn(ofTheFrozenSeason)).isEqualTo(RaceWriteApi.THE_KIND_CANNOT_CHANGE_ONCE_RUNS_ARE_COUNTED);
		assertThat(rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun)).isEqualTo(frozen);

		clock.moveTo(WHILE_2026_IS_HISTORY);
		Map<Long, Run> history = rowsOf(runOfHistory);

		MockHttpServletResponse ofHistory = change(aRaceOfHistory,
				toALimit("Stara", A_DAY_OF_HISTORY, 21600, 100, 90));

		assertThat(ofHistory.getStatus()).as("a race from before the first season changed its kind").isEqualTo(409);
		assertThat(reasonIn(ofHistory)).isEqualTo(RaceWriteApi.THE_KIND_CANNOT_CHANGE_ONCE_RUNS_ARE_COUNTED);
		assertThat(rowsOf(runOfHistory)).isEqualTo(history);
	}

	/**
	 * PDL P4, THE OWNER'S DECISION OF 15.11.2026: A RACE FROM BEFORE THE FIRST SEASON COUNTS ITS RUNS
	 * AGAIN, AND ITS MEMBER IS TOLD.
	 *
	 * <p>The owner's own case: „Promenio sam vertikalne nagibe na trci od 5km. Zasto su Kalini ostali
	 * stari parametri u rezultatu!" - a race of 2026, whose climb and fall were corrected and whose run
	 * kept the old ones. The clock stands in October 2026, when {@link SeasonClock#isFrozen} does not
	 * yet hold 2026 frozen, so what this case parts from the case of 2015 below is the first season and
	 * nothing else: a recount that still refused a year before it fails here.
	 */
	@Test
	void aRaceFromBeforeTheFirstSeasonCountsItsRunsAgainAndItsMemberIsTold() throws Exception {
		clock.moveTo(WHILE_2026_IS_HISTORY);

		assertThat(change(aRaceOfHistory, ofALength("Stara", A_DAY_OF_HISTORY, "21.1", 150, 120))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(runOfHistory)).as("a run of history kept the figures of a race that no longer exists")
				.isEqualTo(countedAt("21.1", 150, 120, 6300, "half"));
		assertThat(linesTo(runner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(newLines()).hasSize(1).allSatisfy(line -> assertThat(line.body())
				.doesNotContain(THE_TABLE_STAYS_THE_SAME));
	}

	/**
	 * A MARATHON OF 2015 CORRECTED TO 42,202 KM BECOMES AN ULTRA, AND ITS RUN WITH IT, in a year the clock
	 * holds frozen and the league never ran.
	 *
	 * <p>The shape of the Fruškogorski maraton of 2015 in the owner's decision of 15.11.2026: „vlasnik je
	 * potvrdio da je tačna dužina trke 42,202 km, dakle ultramaraton po pravilu „preko 42,2”, pa i
	 * rezultat 000001 postaje 42,202 km i ultramaraton". 2015 is frozen by the clock while 2027 runs and
	 * is before the first season, so a recount that refused either of the two old conditions fails here,
	 * and the case of 2026 above parts the two. The category of the run is generated from its own length
	 * (V47), so the run follows its race out of the marathons only if its length is written.
	 */
	@Test
	void aMarathonOf2015CorrectedTo42202BecomesAnUltraAndItsRunWithIt() throws Exception {
		event("fruskogorski-2015", "Fruskogorski maraton", A_MARATHON_OF_2015);

		long theMarathonOf2015 = race("fruskogorski-2015", "Maraton", A_MARATHON_OF_2015, "length", 0, "42.2",
				500, 500);
		long hisRun = result(runner, theMarathonOf2015, "42.2", 500, 500, 14400, counted("42.2", 500, 500, 14400));

		assertThat(rowOf(hisRun).category()).isEqualTo("marathon");
		assertThat(change(theMarathonOf2015, ofALength("Maraton", A_MARATHON_OF_2015, "42.202", 500, 500))
				.getStatus()).isEqualTo(200);

		assertThat(rowOf(hisRun)).as("the run stayed a marathon at a race of 42,202 km")
				.isEqualTo(countedAt("42.202", 500, 500, 14400, "ultra"));
		assertThat(linesTo(runner)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(newLines()).as("the clock holds 2015 frozen and the league never ran it: no frozen table to keep")
				.hasSize(1).allSatisfy(line -> assertThat(line.body())
						.doesNotContain(THE_TABLE_STAYS_THE_SAME));
	}

	/** What the formula gives for a marathon's three runs, before and after, and with the climb
	 *  and the fall the wrong way round: three different numbers, or the case measures less than
	 *  it says. */
	private static void theFormulaTellsTheseApart(int seconds) {
		BigDecimal after = BtlScoreCalculator.calculate(42.195, 520, 310, seconds);

		assertThat(after).as("the old course gives the same points at %s s", seconds)
				.isNotEqualByComparingTo(BtlScoreCalculator.calculate(42.2, 300, 280, seconds));
		assertThat(after).as("the climb and the fall swapped give the same points at %s s", seconds)
				.isNotEqualByComparingTo(BtlScoreCalculator.calculate(42.195, 310, 520, seconds));
	}

	/**
	 * The two runners' runs and the lapsed member's one, after the marathon was corrected to 42.2 km
	 * with this climb and this fall, its name and its day as they were: each is at the new course
	 * and at the time it was run in, each of its members reads the line with the run as it was and
	 * as it is, the member with only a waiting run at the marathon reads nothing, and no line is addressed
	 * to nobody (V13). The member whose run already stood at the course of the main case is moved
	 * here too, and by figures other than the one under test, so he is left out of the asserts.
	 */
	private void theMarathonsRunsStandAt(int ascent, int descent) {
		assertThat(rowOf(runnersFirst)).as("the runner's first run")
				.isEqualTo(countedAt("42.2", ascent, descent, 12600, "marathon"));
		assertThat(rowOf(runnersSecond)).as("the second runner's run, at a time of its own")
				.isEqualTo(countedAt("42.2", ascent, descent, 13800, "marathon"));
		assertThat(rowOf(lapsedRun)).as("the run of the member whose fee has lapsed")
				.isEqualTo(countedAt("42.2", ascent, descent, 15000, "marathon"));

		assertThat(linesTo(runner)).as("the runner reads one line for his run")
				.extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(runner).get(0).body())
				.endsWith(theMarathonsRunAsItWasAndAsItIs(ascent, descent, 12600));
		assertThat(linesTo(secondRunner)).as("the second runner reads one line for his run")
				.extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(secondRunner).get(0).body())
				.endsWith(theMarathonsRunAsItWasAndAsItIs(ascent, descent, 13800));
		assertThat(linesTo(lapsed)).extracting(Line::subject).containsExactly(RECOUNTED);
		assertThat(linesTo(lapsed).get(0).body())
				.endsWith(theMarathonsRunAsItWasAndAsItIs(ascent, descent, 15000));
		assertThat(linesTo(third)).as("a line about a run that is still waiting").isEmpty();
		assertThat(newLines()).as("a line addressed to nobody would reach the whole league")
				.allSatisfy(line -> assertThat(line.to()).isNotNull());
	}

	/**
	 * THE MARATHON'S RUN AS IT WAS AND AS IT IS when only its climb or its fall was corrected: the
	 * same race on the same day at the same length and the same time, at the course of the fixture
	 * and at the one given. Written by {@link WhatAResultChangeSays#inWords}, like the line itself.
	 */
	private static String theMarathonsRunAsItWasAndAsItIs(int ascent, int descent, int seconds) {
		WhatAResultChangeSays.Run was = new WhatAResultChangeSays.Run("Maraton", THE_MARATHONS_DAY,
				new BigDecimal("42.2"), 300, 280, seconds, counted("42.2", 300, 280, seconds));
		WhatAResultChangeSays.Run is = new WhatAResultChangeSays.Run("Maraton", THE_MARATHONS_DAY,
				new BigDecimal("42.2"), ascent, descent, seconds,
				counted("42.2", ascent, descent, seconds));

		return "Stara vrednost:\n" + WhatAResultChangeSays.inWords(was) + "\n\nNova vrednost:\n"
				+ WhatAResultChangeSays.inWords(is);
	}

	/**
	 * THE RUN AS IT WAS AND AS IT IS, in the order the line must carry them: the marathon on its
	 * old day under its old name at the old course, and the race as renamed and moved at the
	 * new one. Written by {@link WhatAResultChangeSays#inWords}, which is how the route writes a
	 * run, so what this measures is WHICH run stands where and not how a run is spelt.
	 */
	private static String asItWasAndAsItIs(int seconds) {
		WhatAResultChangeSays.Run was = new WhatAResultChangeSays.Run("Maraton", THE_MARATHONS_DAY,
				new BigDecimal("42.2"), 300, 280, seconds, counted("42.2", 300, 280, seconds));
		WhatAResultChangeSays.Run is = new WhatAResultChangeSays.Run("Maraton Avala",
				THE_MARATHONS_DAY.plusDays(1), new BigDecimal("42.195"), 520, 310, seconds,
				counted("42.195", 520, 310, seconds));

		return "Stara vrednost:\n" + WhatAResultChangeSays.inWords(was) + "\n\nNova vrednost:\n"
				+ WhatAResultChangeSays.inWords(is);
	}

	/** A run as the table holds it, in the four figures, the points and the category. */
	private record Run(BigDecimal distanceKm, int ascentM, int descentM, int seconds,
			BigDecimal points, String category) {
	}

	/** One line in an inbox, as the table holds it: whose, and what it says. */
	private record Line(Long to, String subject, String body) {
	}

	/**
	 * A run counted at these four figures, as the database would hold it: the length at the
	 * column's scale and the points the one home for the formula gives, at its two decimals.
	 */
	private static Run countedAt(String km, int ascent, int descent, int seconds, String category) {
		return new Run(new BigDecimal(km).setScale(4), ascent, descent, seconds,
				counted(km, ascent, descent, seconds), category);
	}

	/** The same, at a race to a limit, whose time is the limit and which is counted by its own formula. */
	private static Run countedAtALimit(String km, int ascent, int descent, int seconds, String category) {
		return new Run(new BigDecimal(km).setScale(4), ascent, descent, seconds,
				BtlScoreCalculator.calculateAtALimit(new BigDecimal(km).doubleValue(), ascent, descent, seconds),
				category);
	}

	private static BigDecimal counted(String km, int ascent, int descent, int seconds) {
		return BtlScoreCalculator.calculate(new BigDecimal(km).doubleValue(), ascent, descent, seconds);
	}

	private Run rowOf(long result) {
		return db.sql("select distance_km, ascent_m, descent_m, seconds, points, category from result"
						+ " where id = ?")
				.param(result)
				.query((row, one) -> new Run(row.getBigDecimal(1), row.getInt(2), row.getInt(3),
						row.getInt(4), row.getBigDecimal(5), row.getString(6)))
				.single();
	}

	private Map<Long, Run> rowsOf(long... results) {
		Map<Long, Run> rows = new LinkedHashMap<>();

		for (long result : results) {
			rows.put(result, rowOf(result));
		}

		return rows;
	}

	/** Every line written into any inbox since the fixture, addressed or not, in order. */
	private List<Line> newLines() {
		return db.sql("select to_id, subject, body from message where id > ? order by id")
				.param(linesBefore)
				.query((row, one) -> new Line(row.getObject(1, Long.class), row.getString(2),
						row.getString(3)))
				.list();
	}

	/** The lines written since the fixture into one member's inbox, in order. */
	private List<Line> linesTo(long member) {
		return newLines().stream().filter(line -> Long.valueOf(member).equals(line.to())).toList();
	}

	/** The four figures a submission carries, which no recount of a race may write over. */
	private List<Object> submitted(long submission) {
		return db.sql("select distance_km, ascent_m, descent_m, seconds from result_submission"
						+ " where id = ?")
				.param(submission)
				.query((row, one) -> List.<Object>of(row.getBigDecimal(1), row.getInt(2),
						row.getInt(3), row.getInt(4)))
				.single();
	}

	private String kindOf(long race) {
		return db.sql("select kind from race where id = ?").param(race).query(String.class).single();
	}

	private static String reasonIn(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString()).path("reason").asString();
	}

	/**
	 * THE FREEZE ITSELF, at this moment in Belgrade: the job of 1 January, given a clock of its own and
	 * nobody to follow it, the shape {@code AnUnscoredRunMovesNothingTheLeagueCountsTest} set. It joins
	 * this case's transaction, so what it writes goes when the case does.
	 */
	private void freezeAt(LocalDateTime inBelgrade) {
		Instant at = inBelgrade.atZone(SeasonClock.ZONE).toInstant();

		new ASeasonFreezes(db, Clock.fixed(at, ZoneOffset.UTC), transactions, best, tables,
				new ObjectProvider<WhatFollowsTheFreeze>() {
					@Override
					public Stream<WhatFollowsTheFreeze> orderedStream() {
						return Stream.empty();
					}
				}).freeze();
	}

	/**
	 * EVERY ROW OF EVERY TABLE A FREEZE WRITES, as text: each table whose name begins with
	 * {@code season_}, read off the catalogue rather than listed here, keys included, since nothing
	 * between two readings in one case rolls anything back.
	 */
	private List<String> frozenTables() {
		List<String> rows = new ArrayList<>();

		for (String table : db.sql("select tablename from pg_tables where schemaname = current_schema()"
				+ " and tablename like 'season\\_%' order by tablename").query(String.class).list()) {
			db.sql("select to_jsonb(t)::text from " + table + " t order by 1")
					.query(String.class)
					.list()
					.forEach(row -> rows.add(table + " " + row));
		}

		assertThat(rows).as("the freeze wrote nothing, so the tables compare nothing").isNotEmpty();

		return rows;
	}

	private String served(String path) throws Exception {
		return http.perform(get(path)).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
	}

	/** An instant read in the league's own time, which is how every season question is asked. */
	private static ZonedDateTime at(Instant instant) {
		return instant.atZone(SeasonClock.ZONE);
	}

	private void event(String slug, String name, LocalDate day) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link) values (?, ?, ?,"
						+ " (select id from place where rank = 1), null, null, 'race', false, '', '')")
				.params(slug, name, day).update();
	}

	private long race(String eventSlug, String name, LocalDate day, String kind, int limit, String km,
			int ascent, int descent) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m)"
						+ " values ((select id from btl_event where slug = ?), ?, false, ?, ?, ?,"
						+ " cast(? as numeric), ?, ?) returning id")
				.params(eventSlug, name, day, kind, limit, km, ascent, descent)
				.query(Long.class).single();
	}

	/** The statement {@code RaceWriteApiTest} writes a member with, column for column. */
	private long competitor(String number, String referral) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Trkac', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.params(number, referral).query(Long.class).single();
	}

	/** The day comes off the race, which is what the composite key demands. */
	private long result(long competitor, long race, String km, int ascent, int descent, int seconds,
			BigDecimal points) {
		return db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points)"
						+ " select ?, id, date, cast(? as numeric), ?, ?, ?, ? from race where id = ?"
						+ " returning id")
				.params(competitor, km, ascent, descent, seconds, points, race)
				.query(Long.class).single();
	}

	private long submission(long competitor, long race, String km, int ascent, int descent,
			int seconds) {
		return db.sql("insert into result_submission (competitor_id, race_id, race_date,"
						+ " distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " select ?, id, date, cast(? as numeric), ?, ?, ?,"
						+ " 'https://primer.rs/rezultati', '' from race where id = ? returning id")
				.params(competitor, km, ascent, descent, seconds, race)
				.query(Long.class).single();
	}

	/** Its row in the results tab, waiting or already approved under somebody's name. */
	private void queued(long competitor, long submission, boolean approved) {
		if (approved) {
			db.sql("insert into verification (queue, competitor_id, subject, body, state,"
							+ " decided_at, decided_by_name, result_submission_id)"
							+ " values ('results', ?, 'Rezultat', '', 'approved', now(), 'Neko Drugi', ?)")
					.params(competitor, submission).update();
		} else {
			db.sql("insert into verification (queue, competitor_id, subject, body,"
							+ " result_submission_id) values ('results', ?, 'Rezultat', '', ?)")
					.params(competitor, submission).update();
		}
	}

	private String account(String email) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni',"
						+ " 'Probic', ?, (select id from role where code = 'moderator'))")
				.param(email).update();

		SecretToken token = ASessionOfACase.openForAnyDay(db, email);

		return token.secret();
	}

	private MockHttpServletResponse change(long race, Form typed) throws Exception {
		return http.perform(put("/api/races/" + race).with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(new ObjectMapper().writeValueAsString(typed))
						.cookie(new Cookie(SessionCookie.NAME, session)))
				.andReturn().getResponse();
	}

	/** What the event screen sends for one race, every field of it (ADL A54). */
	private record Form(Long eventId, String name, Boolean renamed, LocalDate date, String kind,
			Integer limitSeconds, BigDecimal distanceKm, Integer ascentM, Integer descentM, String startTime,
			Integer cutoffSeconds) {

		/** A race whose hour and limit nobody wrote, which none of these cases is about. */
		Form(Long eventId, String name, Boolean renamed, LocalDate date, String kind, Integer limitSeconds,
				BigDecimal distanceKm, Integer ascentM, Integer descentM) {
			this(eventId, name, renamed, date, kind, limitSeconds, distanceKm, ascentM, descentM, "", 0);
		}
	}

	private static Form ofALength(String name, LocalDate day, String km, int ascent, int descent) {
		return new Form(null, name, true, day, "length", null, new BigDecimal(km), ascent, descent);
	}

	private static Form toALimit(String name, LocalDate day, int limit, int ascent, int descent) {
		return new Form(null, name, true, day, "time", limit, null, ascent, descent);
	}

	/**
	 * A CORRECTED COURSE THAT WOULD MAKE A RUN AT THE RACE WORTH MORE THAN ANY RUN CAN BE IS REFUSED, AND NOTHING
	 * MOVES (PDL P4, owner, 10.10.2026, „Nikad broj bodova nece biti veci nego trocifren uz jos dve decimale";
	 * the recount met {@code numeric(8,2)} and answered 500 until then). Asked from both sides: 109,9003 km
	 * with the climb and the fall below make the runner's 12600 seconds worth 1000,00, and 109,9002 km worth
	 * 999,99, the most a run can be, which is taken. His run is the fastest at the race, so it decides.
	 */
	@Test
	void aCorrectedCourseThatWouldMakeARunWorthMoreThanAnyRunIsRefusedAndTheMostIsTaken() throws Exception {
		assertThat(counted("109.9003", 520, 310, 12600)).isEqualByComparingTo("1000.00");
		assertThat(counted("109.9002", 520, 310, 12600)).isEqualByComparingTo("999.99");

		Map<Long, Run> before = rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun);

		MockHttpServletResponse refused = change(theMarathon,
				ofALength("Maraton", THE_MARATHONS_DAY, "109.9003", 520, 310));

		assertThat(refused.getStatus()).as(refused.getContentAsString()).isEqualTo(409);
		assertThat(reasonIn(refused)).isEqualTo(RaceWriteApi.THE_RACE_WOULD_MAKE_A_RUN_IMPOSSIBLE);
		assertThat(rowsOf(runnersFirst, runnersSecond, lapsedRun, alreadyThereRun))
				.as("a refused edit counted the runs again").isEqualTo(before);
		assertThat(db.sql("select distance_km from race where id = ?").param(theMarathon)
				.query(BigDecimal.class).single()).as("a refused edit wrote the race").isEqualByComparingTo("42.2");
		assertThat(newLines()).isEmpty();

		assertThat(change(theMarathon, ofALength("Maraton", THE_MARATHONS_DAY, "109.9002", 520, 310)).getStatus())
				.isEqualTo(200);
		assertThat(rowOf(runnersFirst).points()).isEqualByComparingTo("999.99");
	}

	/**
	 * THE SAME BOUND AT A RACE TO A LIMIT, where the limit is what a correction moves and the run's own length, climb
	 * and fall stay (PENDING, review of PR 841, 28.11.2026: the bound was asked of a race of a length only, so a
	 * recount that asked the wrong formula of a timed race passed every case). A limit of 80 minutes would make the
	 * first run worth more than 999,99 by the formula of a race to a limit and 90 minutes would leave it under; by
	 * the formula of a race of a length both are over it, so a check that read this race as a length would refuse the
	 * limit that is taken.
	 */
	@Test
	void aCorrectedLimitThatWouldMakeARunWorthMoreThanAnyRunIsRefusedAndOneThatDoesNotIsTaken() throws Exception {
		assertThat(BtlScoreCalculator.calculateAtALimit(61.3, 120, 130, 4800))
				.as("the limit chosen must put the first run over the most a run can be")
				.isGreaterThan(new BigDecimal("999.99"));
		assertThat(BtlScoreCalculator.calculateAtALimit(61.3, 120, 130, 5400))
				.as("the limit taken must leave the first run under it")
				.isLessThan(new BigDecimal("999.99"));
		assertThat(counted("61.3", 120, 130, 5400))
				.as("counted as a race of a length the same figures are over it, which is what tells the two"
						+ " formulas apart: a check that read this race as a length would refuse the limit taken")
				.isGreaterThan(new BigDecimal("999.99"));

		Map<Long, Run> before = rowsOf(runnersSixHours, thirdsSixHours);

		MockHttpServletResponse refused = change(sixHours, toALimit("Sest sati", SIX_HOURS_DAY, 4800, 350, 410));

		assertThat(refused.getStatus()).as(refused.getContentAsString()).isEqualTo(409);
		assertThat(reasonIn(refused)).isEqualTo(RaceWriteApi.THE_RACE_WOULD_MAKE_A_RUN_IMPOSSIBLE);
		assertThat(rowsOf(runnersSixHours, thirdsSixHours))
				.as("a refused edit counted the runs again").isEqualTo(before);
		assertThat(db.sql("select limit_seconds from race where id = ?").param(sixHours)
				.query(Integer.class).single()).as("a refused edit wrote the race").isEqualTo(21600);
		assertThat(newLines()).isEmpty();

		assertThat(change(sixHours, toALimit("Sest sati", SIX_HOURS_DAY, 5400, 350, 410)).getStatus())
				.isEqualTo(200);
		assertThat(rowOf(runnersSixHours)).isEqualTo(countedAtALimit("61.3", 120, 130, 5400, "ultra"));
	}

	/** AND AT AN UNSCORED RACE A RUN KEEPS NOUGHT, so a course that would make it worth any number is taken. */
	@Test
	void anUnscoredRaceTakesACourseThatWouldMakeARunWorthAnyNumber() throws Exception {
		event("plivanje-2027", "Plivanje", THE_TENS_DAY);
		db.sql("update btl_event set kind = 'unscored' where slug = 'plivanje-2027'").update();

		long swim = race("plivanje-2027", "Plivanje", THE_TENS_DAY, "length", 0, "10", 120, 110);
		long swum = result(secondRunner, swim, "10", 120, 110, 3000, new BigDecimal("0.00"));

		assertThat(counted("9999", 120, 110, 3000)).isGreaterThan(new BigDecimal("999.99"));
		assertThat(change(swim, ofALength("Plivanje", THE_TENS_DAY, "9999", 120, 110)).getStatus()).isEqualTo(200);
		assertThat(rowOf(swum).points()).isEqualByComparingTo("0.00");
	}

	private static Form free(String name, LocalDate day, int ascent, int descent) {
		return new Form(null, name, true, day, "free", null, null, ascent, descent);
	}

	/**
	 * AN UNSCORED RACE CORRECTED COUNTS ITS RUNS AGAIN AND THEY STILL KEEP NO POINTS: the figures the race
	 * fixes move onto the run, and the points stay the zero an unscored race keeps (PDL, 14.11.2026,
	 * „rezultat nebodovane trke čuva 0 bodova"). The same correction of a scored race of the fixture gives
	 * its run what the formula makes of the new figures, so the zero is the race's and not the figures'.
	 */
	@Test
	void anUnscoredRaceCorrectedCountsItsRunsAgainAndTheyKeepNoPoints() throws Exception {
		event("plivanje-2027", "Plivanje", THE_TENS_DAY);
		db.sql("update btl_event set kind = 'unscored' where slug = 'plivanje-2027'").update();

		long swim = race("plivanje-2027", "Plivanje", THE_TENS_DAY, "length", 0, "10", 120, 110);
		long swum = result(secondRunner, swim, "10", 120, 110, 3000, new BigDecimal("0.00"));

		assertThat(change(swim, ofALength("Plivanje", THE_TENS_DAY, "10", 400, 380)).getStatus()).isEqualTo(200);
		assertThat(change(anotherEventsTen, ofALength("Desetka", THE_TENS_DAY, "10", 400, 380)).getStatus())
				.isEqualTo(200);

		assertThat(rowOf(swum).ascentM()).as("the run was not counted again at all").isEqualTo(400);
		assertThat(rowOf(swum).points()).as("the run counted again was given points").isEqualByComparingTo("0.00");
		assertThat(rowOf(runAtTheTen).points()).isEqualByComparingTo(counted("10", 400, 380, 3000));

		/* AND THE LINE IN HIS INBOX NAMES NO POINTS, as it was nor as it is (PointsOfARun#toTell), where the line
		   about the scored ten, corrected the same way in the same case, names them on both. The row above is the
		   column; this is the letter, which a road that counted the row right could still write wrong. */
		assertThat(linesTo(secondRunner)).filteredOn(line -> line.body().contains("Plivanje"))
				.singleElement().satisfies(line -> {
					assertThat(line.subject()).isEqualTo(RECOUNTED);
					assertThat(line.body()).contains("Stara vrednost:\nPlivanje,").contains("Nova vrednost:\nPlivanje,")
							.doesNotContainPattern("[0-9] bod");
				});
		assertThat(linesTo(third)).filteredOn(line -> line.body().contains("Desetka"))
				.singleElement().satisfies(line -> assertThat(line.body())
						/* Each line with the noun its own two decimals ask for (owner, 27.12.2026). */
						.containsPattern("Stara vrednost:\\nDesetka,[^\\n]* 12,34 boda\\n")
						.containsPattern("Nova vrednost:\\nDesetka,[^\\n]* 19,76 bodova"));
	}
}
