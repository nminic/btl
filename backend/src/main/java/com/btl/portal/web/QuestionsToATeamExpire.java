package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.concurrent.TimeUnit;

/**
 * AN APPLICATION TO A TEAM, OR AN INVITATION INTO ONE, THAT NOBODY DECIDED BY 31 MARCH EXPIRES.
 *
 * <p><b>Owner, 22.12.2026 (PDL P13, the additions to „Od 1. januara do 31. marta član koji nema tim sme
 * da uđe u tim”, chosen with the assistant's recommendation):</b> a question about entering a team that
 * nobody has decided by midnight at the end of 31 March expires and can no longer be accepted. Until
 * that day such a question waited for the next window („Poziv van roka čeka, ne propada”, 06.09.2026).
 *
 * <p><b>Which questions: those of a season earlier than the one a team is entered for now</b>
 * ({@link SeasonClock#seasonATeamIsEnteredFor}). A question carries the season it was asked for, and that
 * is the season it can be accepted for: one asked in the window of November and December or from 1
 * January to 31 March names the season being run by 31 March, and from 1 April the season a team is
 * entered for is the next one. So on 1 April every question still standing is of an earlier season, and
 * on any other day of the year there is none, which makes the pass safe to run at any hour and as often
 * as it likes.
 *
 * <p><b>The message that carried an invitation stays</b>, emptied of its question first, which is
 * {@code TeamJoiningWriteApi.theInvitationIsOver}'s shape for the same reason: V13 cascades the message
 * with the invitation, and the owner decided on 06.09.2026 that a message in somebody's inbox is not
 * deleted. The inbox then says what it says of any invitation that no longer stands. Nobody is written
 * to: no decision names a message for this.
 *
 * <p><b>When:</b> at midnight on 1 April in the league's zone, and every hour besides, so a server that
 * was down at midnight catches up at its next pass; until it has, „Prihvati” is refused anyway, because
 * the window is shut until 21 November.
 */
@Component
class QuestionsToATeamExpire {

	private final JdbcClient db;

	private final TransactionTemplate inOneTransaction;

	private final Clock clock;

	QuestionsToATeamExpire(JdbcClient db, TransactionTemplate inOneTransaction, Clock clock) {
		this.db = db;
		this.inOneTransaction = inOneTransaction;
		this.clock = clock;
	}

	@Scheduled(cron = "0 0 0 1 4 *", zone = "Europe/Belgrade")
	@Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.HOURS)
	void expire() {
		int standing = SeasonClock.seasonATeamIsEnteredFor(ZonedDateTime.now(clock));

		inOneTransaction.executeWithoutResult(writing -> {
			db.sql("update message set team_invitation_id = null where team_invitation_id in"
							+ " (select id from team_invitation where season < ?)")
					.param(standing)
					.update();

			db.sql("delete from team_invitation where season < ?").param(standing).update();
			db.sql("delete from team_application where season < ?").param(standing).update();
		});
	}
}
