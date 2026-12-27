package com.btl.portal.web;

import com.btl.portal.domain.mail.WhatItIsAbout;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.mail.MailTally;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * THE POST OF THE PORTAL, DAY BY DAY, for the block „Mejlovi” of the panel the administration opens on (owner, 27.12.2026, PDL
 * „Početni panel administracije se pravi po nacrtu”: „panel, iznose i beleške vidi samo administrator”).
 *
 * <p>Every day from the one the counting began (V148), or thirty days back if that is later, up to today. A day with no row is a
 * day nothing went, and it is answered with noughts; a day before the counting began is not answered at all.
 */
@RestController
class PanelMailApi {

	/** The longer of the two periods the block offers. */
	private static final int DAYS = 30;

	private final JdbcClient db;

	private final Clock clock;

	PanelMailApi(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	/**
	 * @param today the day it is in Belgrade, and always the last of {@code days}
	 * @param since the day the counting began
	 * @param limit the most the relay takes in a day, for the whole of the account and not for this portal alone
	 */
	record Post(LocalDate today, LocalDate since, int limit, List<Day> days) {
	}

	/**
	 * @param sent    how many letters the relay took, by what they were about ({@link WhatItIsAbout#code}), every one of the
	 *                three named every day
	 * @param refused how many it did not take
	 * @param spent   how much of the limit that is: every letter that went, and one more for every blind copy
	 */
	record Day(LocalDate day, Map<String, Integer> sent, int refused, int spent) {
	}

	private record Row(LocalDate day, String kind, int sent, int refused, int copies) {
	}

	@GetMapping("/api/panel/mail")
	@OnlyTheSuperadmin
	Post post() {
		LocalDate today = clock.instant().atZone(SeasonClock.ZONE).toLocalDate();
		LocalDate since = db.sql("select least(min(day), ?) from mail_count").param(today).query(LocalDate.class).single();
		LocalDate thirtyBack = today.minusDays(DAYS - 1);
		LocalDate from = since.isBefore(thirtyBack) ? thirtyBack : since;
		List<Row> rows = db.sql("select day, kind, sent, refused, copies from mail_count where day between ? and ?")
				.params(from, today).query(Row.class).list();

		return new Post(today, since, MailTally.A_DAY,
				from.datesUntil(today.plusDays(1)).map(day -> dayOf(day, rows)).toList());
	}

	private static Day dayOf(LocalDate day, List<Row> rows) {
		Map<String, Integer> sent = new LinkedHashMap<>();
		int refused = 0;
		int spent = 0;

		for (WhatItIsAbout about : WhatItIsAbout.values()) {
			sent.put(about.code(), 0);
		}

		for (Row row : rows) {
			if (row.day().equals(day)) {
				sent.put(row.kind(), row.sent());
				refused += row.refused();
				spent += row.sent() + row.copies();
			}
		}

		return new Day(day, sent, refused, spent);
	}
}
