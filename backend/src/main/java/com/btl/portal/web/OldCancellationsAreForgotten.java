package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.concurrent.TimeUnit;

/**
 * WHAT A CALENDAR IS TOLD OF A DELETED EVENT IS KEPT AS LONG AS IT IS TOLD, AND NO LONGER.
 *
 * <p>A row says which member was going to what, so it is not kept past its use. Its use ends {@link #DAYS_TOLD} days
 * after the later of two days: the last day of the event, and the day it was deleted. The number is the assistant's
 * proposal of 25.12.2026 and not a decision; the two days are, because counted from the event alone an event deleted
 * two months after it was run would never be told of, and the owner's sentence is „ne briše se nemo" (PDL).
 *
 * <p>With them go the rows that name a member who has no calendar: a deletion of a member and a deletion of an event
 * that passed each other can leave one (V134), and it is a number nobody answers to.
 */
@Component
class OldCancellationsAreForgotten {

	static final int DAYS_TOLD = 60;

	/** Asked of {@code calendar_cancelled g} with {@code :today} and {@code :zone}, by the calendar and by this. */
	static final String STILL_TOLD = "greatest(g.last_day, (g.cancelled_at at time zone :zone)::date) + " + DAYS_TOLD
			+ " >= :today";

	private final JdbcClient db;

	private final Clock clock;

	OldCancellationsAreForgotten(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	@Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.HOURS)
	void forget() {
		db.sql("delete from calendar_cancelled g where not (" + STILL_TOLD + ") or (g.competitor_id is not null"
						+ " and not exists (select 1 from calendar_address m where m.competitor_id = g.competitor_id))")
				.param("zone", SeasonClock.ZONE.getId())
				.param("today", AttendanceApi.today(clock))
				.update();
	}
}
