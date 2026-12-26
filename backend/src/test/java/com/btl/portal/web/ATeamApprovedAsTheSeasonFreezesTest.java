package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * A TEAM APPROVED WHILE THE SEASON IT WAS SENT FOR IS FREEZING IS NOT WRITTEN INTO THAT SEASON (review of PR
 * 964, N1). {@code SeasonClock.seasonAProposedTeamIsOf} never answers a season whose tables have frozen, and
 * it answers off the clock; so an approval that read 15:59:59 and committed after the job of 1 January took
 * its snapshot would make a team, and put its founder into it, in a season the job has just closed.
 *
 * <p><b>The meeting is forced and not hoped for:</b> this case holds the lock the job holds ({@link
 * ASeasonFreezes}, „lock table season_frozen in share row exclusive mode”) with the job's row written, the
 * approval is sent at 15:59:59, and the lock is let go only when the lock manager says the approval stands
 * behind it ({@link BlockedBehindThisHold}), with the clock moved past 16:00 meanwhile. Two things are
 * measured and each has its own mutation: that the approval waits at all, and that it reads the clock after
 * the wait and not before it.
 *
 * <p>Committed rows, because a held lock is a thing between connections; {@link #nothingIsLeftBehind} takes
 * them out.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ATeamApprovedAsTheSeasonFreezesTest {

	private static final Instant A_SECOND_BEFORE_FOUR = LocalDateTime.of(2028, 1, 1, 15, 59, 59)
			.atZone(SeasonClock.ZONE).toInstant();

	private static final Instant FIVE_PAST_FOUR = LocalDateTime.of(2028, 1, 1, 16, 0, 5)
			.atZone(SeasonClock.ZONE).toInstant();

	private static final String THE_MODERATOR = "tim-u-zamrzavanju@primer.rs";

	private static final String THE_FOUNDER = "000971";

	private static final String THE_TEAM = "Tim u zamrzavanju";

	/** Moved from the case's thread and read from the request's, so it is volatile. */
	static final class AClockTheCaseMoves extends Clock {

		private volatile Instant now = A_SECOND_BEFORE_FOUR;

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
	static class TheClockThisFileUses {

		@Bean
		@Primary
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves();
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private AClockTheCaseMoves clock;

	private String cookie;

	private long founder;

	private long proposal;

	private long card;

	@BeforeEach
	void aProposalOfMarchWaitingAndAFounderWhoHoldsBothSeasons() {
		clock.now = A_SECOND_BEFORE_FOUR;

		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Probni', 'Moderator', ?, (select id from role where code = 'moderator'))")
				.param(THE_MODERATOR).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), 'entity:teams')")
				.param(THE_MODERATOR).update();
		cookie = ASessionOfACase.openForAnyDay(db, THE_MODERATOR).secret();

		founder = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values (?, 'Osnivac',"
						+ " 'Uletic', 'M', date '1990-05-05', (select id from place where rank = 1), 2027,"
						+ " '0011223344000971', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(THE_FOUNDER).query(Long.class).single();

		/* BOTH SEASONS, so neither answer below can be about his fee: with 2028 alone an approval that made a
		   team of 2027 would be refused instead of showing which season it chose. */
		HeldOn.season(db, founder, 2027, "feeExempt");
		HeldOn.season(db, founder, 2028, "feeExempt");

		proposal = db.sql("insert into team_proposal (competitor_id, name, bio, link, city, country_id)"
						+ " values (?, ?, 'Opis', '', 'Zemun', (select id from country where code = 'RS'))"
						+ " returning id")
				.params(founder, THE_TEAM).query(Long.class).single();
		card = db.sql("insert into verification (queue, competitor_id, subject, body, team_proposal_id, raised_at)"
						+ " values ('teams', ?, ?, '', ?, timestamptz '2027-03-30 10:00:00+00') returning id")
				.params(founder, THE_TEAM, proposal).query(Long.class).single();
	}

	/** Real commits, children before parents. */
	@AfterEach
	void nothingIsLeftBehind() {
		db.sql("delete from season_frozen where season = 2027").update();
		db.sql("delete from verification_lock where verification_id = ?").param(card).update();
		db.sql("delete from verification where id = ?").param(card).update();
		db.sql("delete from team_proposal where id = ?").param(proposal).update();
		db.sql("delete from team_membership where competitor_id = ?").param(founder).update();
		db.sql("delete from team where name = ?").param(THE_TEAM).update();
		db.sql("delete from message where to_id = ?").param(founder).update();
		db.sql("delete from membership where competitor_id = ?").param(founder).update();
		db.sql("delete from competitor where id = ?").param(founder).update();
		db.sql("delete from account where email = ?").param(THE_MODERATOR).update();
	}

	@Test
	void anApprovalThatMeetsTheJobWaitsForItAndMakesATeamOfTheSeasonThatIsStillOpen() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try (AHeldTransaction theJob = new AHeldTransaction(pool)) {
			theJob.db().sql("lock table season_frozen in share row exclusive mode").update();
			theJob.db().sql("insert into season_frozen (season, frozen_at) values (2027, ?)")
					.param(Timestamp.from(FIVE_PAST_FOUR.minusSeconds(5))).update();

			assertThat(theJob.behind()).as("the freeze is held and nothing was sent yet").isZero();

			Future<MockHttpServletResponse> approval = pressing.submit(this::approved);

			theJob.untilBehind(1, List.of(approval));
			clock.now = FIVE_PAST_FOUR;
			theJob.commit();

			MockHttpServletResponse answer = approval.get(30, TimeUnit.SECONDS);

			assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);
		} finally {
			pressing.shutdownNow();
		}

		assertTheTeamIsOf(2028);
	}

	/** And with nothing in its way the same press, a second before 16:00, makes a team of 2027. */
	@Test
	void theSamePressWithNoJobInFlightMakesATeamOfTheSeasonItWasSentFor() throws Exception {
		assertThat(approved().getStatus()).isEqualTo(200);

		assertTheTeamIsOf(2027);
	}

	private void assertTheTeamIsOf(int season) {
		assertThat(db.sql("select t.first_season || ' ' || m.season_from from team t join team_membership m"
						+ " on m.team_id = t.id where t.name = ? and m.competitor_id = ?")
				.params(THE_TEAM, founder).query(String.class).list())
				.as("the season the team begins in, and the one its founder runs for it from")
				.containsExactly(season + " " + season);
	}

	private MockHttpServletResponse approved() throws Exception {
		return http.perform(post("/api/verification/" + card + "/decision").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"approved\":true,\"seenTeam\":{\"name\":\"" + THE_TEAM + "\",\"city\":\"Zemun\","
								+ "\"country\":\"RS\",\"bio\":\"Opis\",\"link\":\"\"}}"))
				.andReturn().getResponse();
	}
}
