package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.concurrent.TimeUnit;

/**
 * A REQUEST TO MOVE AN ADDRESS WHOSE LINK HAS RUN OUT IS DELETED.
 *
 * <p>The row holds an address of a person, possibly a stranger's where it was mistyped, and after its one hour it serves
 * nothing: the link opens nothing ({@link EmailChangeApi}). Without this it stood until the same account asked again, its
 * password changed or it was deleted (finding N1 of the security review of PR 1015). Hourly, the shape of the other jobs
 * ({@link com.btl.portal.WhatRunsWithoutBeingAsked}), and judged by the server's one clock as the opening of the link is.
 */
@Component
class EmailChangeRequestsExpire {

	private final JdbcClient db;

	private final Clock clock;

	EmailChangeRequestsExpire(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	@Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.HOURS)
	void expire() {
		db.sql("delete from email_change_token where expires_at <= ?").param(Timestamp.from(clock.instant())).update();
	}
}
