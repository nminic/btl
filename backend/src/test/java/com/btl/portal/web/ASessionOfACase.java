package com.btl.portal.web;

import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;

/**
 * A SESSION A CASE OPENS FOR ITSELF, dated by the moment the case hands in.
 *
 * <p>Since 05.12.2026 the filter that reads the session cookie judges the session by the server's
 * one clock ({@code WhatTimeItIs}), and no longer by the machine's. A case that replaces that clock
 * and dates its sessions by {@code Instant.now()} is then measuring two clocks against each other:
 * with the case's clock a year ahead, every session it opened had run out before its first request.
 * So the moment comes in as an argument, and a case that replaces the clock passes
 * {@code clock.instant()} of the clock it put in.
 *
 * <p>The shape is the one the cases already wrote by hand, over a hundred times: used a day ago
 * opened, used now, and the thirty days of {@link SessionLife#LASTS} ahead of it.
 */
final class ASessionOfACase {

	private ASessionOfACase() {
	}

	/** Opened before any day a case moves its clock to. */
	private static final Instant LONG_AGO = Instant.parse("2000-01-01T00:00:00Z");

	/** Last used after any day a case moves its clock to, so a request never renews it. */
	private static final Instant LAST_USED_LATER_THAN_ANY_CASE = Instant.parse("9999-12-30T00:00:00Z");

	/** And open until after that. */
	private static final Instant OPEN_LATER_THAN_ANY_CASE = Instant.parse("9999-12-31T00:00:00Z");

	/**
	 * A session for the account at {@code email} that no day a case moves its clock to can end or
	 * renew.
	 *
	 * <p>For the cases that MOVE the clock across seasons after opening their sessions and are not
	 * about sessions at all. Dated by the clock, such a session runs out the first time the case
	 * moves more than thirty days ahead, and every request after that is 401. Until 05.12.2026 these
	 * cases opened their sessions by the machine's clock and the filter judged them by it too, so on
	 * any day the case moved to the session was neither ended nor renewed; this is the same session,
	 * said in moments instead of left to the coincidence of two readings of one machine. What a
	 * session's life IS, against the server's clock, is measured where it is the subject
	 * ({@code WhoIsAskingTest}, {@code TheServerRunsOnThePinnedDayTest}).
	 */
	static SecretToken openForAnyDay(JdbcClient db, String email) {
		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(LONG_AGO),
						Timestamp.from(LAST_USED_LATER_THAN_ANY_CASE), Timestamp.from(OPEN_LATER_THAN_ANY_CASE))
				.update();

		return session;
	}

	/** A session for the account at {@code email}, as of {@code now}. */
	static SecretToken openFor(JdbcClient db, String email, Instant now) {
		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(SessionLife.renewedUntil(now)))
				.update();

		return session;
	}
}
