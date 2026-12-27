package com.btl.portal.domain.calendar;

import com.btl.portal.domain.mail.MailLanguage;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class WhatARaceSaysTest {

	private static final String PAGE = "https://primer.rs/stranica";

	private static final LocalDate SATURDAY = LocalDate.of(2027, 7, 3);

	private static final CalendarWords SERBIAN = new CalendarWords(MailLanguage.SERBIAN);

	private static final CalendarWords ENGLISH = new CalendarWords(MailLanguage.ENGLISH);

	private static WhatARaceSays race(String name, LocalDate day, String km, int ascent, int limit) {
		return race(name, day, null, km, ascent, limit, 0);
	}

	private static WhatARaceSays race(String name, LocalDate day, String start, String km, int ascent, int limit,
			int cutoff) {
		return new WhatARaceSays(name, day, start == null ? null : LocalTime.parse(start), new BigDecimal(km), ascent,
				limit, cutoff);
	}

	private static String said(CalendarWords words, WhatARaceSays... races) {
		return WhatARaceSays.all(List.of(races), PAGE, words);
	}

	@Test
	void aRaceSaysItsLengthAndItsAscentInTheLanguageOfItsReader() {
		WhatARaceSays half = race("Polumaraton", SATURDAY, "21.10", 250, 0);

		assertThat(said(SERBIAN, half)).isEqualTo("Polumaraton: 21,1 km, uspon 250 m\n" + PAGE);
		assertThat(said(ENGLISH, half)).isEqualTo("Polumaraton: 21.1 km, ascent 250 m\n" + PAGE);
	}

	@Test
	void whatARaceDoesNotFixIsNotSaid() {
		assertThat(said(SERBIAN, race("Ravna", SATURDAY, "100.00", 0, 0))).startsWith("Ravna: 100 km\n");
		assertThat(said(SERBIAN, race("Slobodna", SATURDAY, "0.00", 0, 0))).startsWith("Slobodna\n");
		assertThat(said(SERBIAN, race("Vremenska", SATURDAY, "0.00", 0, 6 * 3600))).startsWith("Vremenska: 6 h\n");
		assertThat(said(SERBIAN, race("Sat i po", SATURDAY, "0.00", 0, 5405))).startsWith("Sat i po: 1 h 30 min 5 s\n");
	}

	@Test
	void aRaceSaysItsStartFirstAndItsLimitLast() {
		WhatARaceSays marathon = race("Maraton", SATURDAY, "09:05", "42.20", 250, 0, 6 * 3600);

		assertThat(said(SERBIAN, marathon)).startsWith("Maraton: start 9:05, 42,2 km, uspon 250 m, limit 6 h\n");
		assertThat(said(ENGLISH, marathon)).startsWith("Maraton: start 9:05, 42.2 km, ascent 250 m, time limit 6 h\n");
		assertThat(said(SERBIAN, race("Slobodna", SATURDAY, "17:30", "0.00", 0, 0, 0))).startsWith("Slobodna: start 17:30\n");
		assertThat(said(SERBIAN, race("Bez starta", SATURDAY, null, "5.00", 0, 0, 5400)))
				.startsWith("Bez starta: 5 km, limit 1 h 30 min\n");
	}

	/** What a timed race lasts is said as its length and once, whatever stands beside it. */
	@Test
	void aTimedRaceSaysNoLimitBesideItsTime() {
		assertThat(said(SERBIAN, race("Vremenska", SATURDAY, "10:00", "0.00", 0, 24 * 3600, 6 * 3600)))
				.startsWith("Vremenska: start 10:00, 24 h\n");
	}

	@Test
	void theDayStandsBesideARaceOnlyWhereThereAreMoreDaysThanOne() {
		WhatARaceSays first = race("Prva", SATURDAY, "10.00", 0, 0);
		WhatARaceSays alsoFirst = race("Kratka", SATURDAY, "5.00", 0, 0);
		WhatARaceSays second = race("Druga", SATURDAY.plusDays(1), "42.20", 0, 0);

		assertThat(said(SERBIAN, first, alsoFirst)).isEqualTo("Prva: 10 km\nKratka: 5 km\n" + PAGE);
		assertThat(said(SERBIAN, first, second)).isEqualTo("Prva (3.7.): 10 km\nDruga (4.7.): 42,2 km\n" + PAGE);
		assertThat(said(ENGLISH, first, second)).isEqualTo("Prva (3 July): 10 km\nDruga (4 July): 42.2 km\n" + PAGE);
	}

	/** Ten kilometres take the owner's hour and a half; with a thousand metres up they count as twenty. */
	@Test
	void whatARaceTakesInAPhoneFollowsItsClimbAndWhatItFixes() {
		assertThat(race("Ravna", SATURDAY, null, "10", 0, 0, 0).forAPhone()).isEqualTo(Duration.ofMinutes(90));
		assertThat(race("Uzbrdo", SATURDAY, null, "10", 1000, 0, 0).forAPhone()).isEqualTo(Duration.ofHours(3));
		/* And a timed one lasts its time, whatever stands beside it. */
		assertThat(race("Vremenska", SATURDAY, null, "0", 0, 21600, 3600).forAPhone()).isEqualTo(Duration.ofHours(6));
	}

	@Test
	void anEventWithoutARaceSaysItsPage() {
		assertThat(said(SERBIAN)).isEqualTo(PAGE);
	}
}
