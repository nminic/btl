package com.btl.portal.domain.calendar;

import com.btl.portal.domain.calendar.EntryForGoogle.ARace;
import com.btl.portal.domain.calendar.EntryForGoogle.AnEvent;
import com.btl.portal.domain.mail.MailLanguage;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

/** The marathon of the owner's own sentence: two days, and on the first of them two races that overlap. */
class EntryForGoogleTest {

	private static final CalendarWords SERBIAN = new CalendarWords(MailLanguage.SERBIAN);

	private static final ZoneId BELGRADE = ZoneId.of("Europe/Belgrade");

	private static final LocalDate SATURDAY = LocalDate.of(2027, 4, 17);

	private static final LocalDate SUNDAY = SATURDAY.plusDays(1);

	private static final String PAGE = "https://portal/sr/kalendar/bg";

	private static ARace race(long id, String name, LocalDate day, String start, int cutoffSeconds) {
		return new ARace(id, new WhatARaceSays(name, day, start == null ? null : LocalTime.parse(start),
				new BigDecimal("10.00"), 0, 0, cutoffSeconds));
	}

	private static final ARace TEN = race(31, "Desetka", SATURDAY, "09:00", 2 * 3600);

	private static final ARace RELAY = race(32, "Štafeta", SATURDAY, "10:30", 3600);

	private static final ARace MARATHON = race(33, "Maraton", SUNDAY, "08:00", 6 * 3600);

	private static AnEvent marathon(ZoneId zone, ARace... races) {
		return new AnEvent(5, "Beogradski maraton", SATURDAY, "Beograd, Srbija", zone, null, PAGE, List.of(races));
	}

	@Test
	void eachDayOfAnEventIsAnEntryFromItsFirstStartToItsLastEnd() {
		List<EntryForGoogle> days = EntryForGoogle.aDayEach(marathon(BELGRADE, TEN, RELAY, MARATHON), SERBIAN);

		assertThat(days).extracting(EntryForGoogle::id).containsExactly("btla5n1", "btla5n2");
		assertThat(days).extracting(EntryForGoogle::title)
				.containsExactly("Beogradski maraton - 1. dan", "Beogradski maraton - 2. dan");
		assertThat(days).extracting(EntryForGoogle::day).containsExactly(SATURDAY, SUNDAY);

		/* from the ten at nine to the relay's end at half past eleven, which is not the ten's own end */
		assertThat(days.get(0).body()).containsEntry("start",
				Map.of("dateTime", "2027-04-17T07:00:00Z", "timeZone", "Europe/Belgrade"));
		assertThat(days.get(0).body()).containsEntry("end",
				Map.of("dateTime", "2027-04-17T09:30:00Z", "timeZone", "Europe/Belgrade"));
		assertThat(days.get(1).body()).containsEntry("start",
				Map.of("dateTime", "2027-04-18T06:00:00Z", "timeZone", "Europe/Belgrade"));
		assertThat(days.get(0).description()).isEqualTo("Desetka: start 9:00, 10 km, limit 2 h\n"
				+ "Štafeta: start 10:30, 10 km, limit 1 h\n" + PAGE);
		assertThat(days.get(1).description()).isEqualTo("Maraton: start 8:00, 10 km, limit 6 h\n" + PAGE);
	}

	@Test
	void anEventOfOneDayIsCalledWhatItIsCalled() {
		assertThat(EntryForGoogle.aDayEach(marathon(BELGRADE, TEN, RELAY), SERBIAN)).singleElement()
				.extracting(EntryForGoogle::id, EntryForGoogle::title).containsExactly("btla5n1", "Beogradski maraton");
	}

	@Test
	void aDayWithARaceWhoseStartNobodyWroteStandsOverTheWholeDay() {
		List<EntryForGoogle> days = EntryForGoogle.aDayEach(
				marathon(BELGRADE, TEN, race(34, "Bez sata", SATURDAY, null, 0), MARATHON), SERBIAN);

		assertThat(days.get(0).body()).containsEntry("start", Map.of("date", "2027-04-17"))
				.containsEntry("end", Map.of("date", "2027-04-18"));
		assertThat(days.get(1).body().get("start")).isEqualTo(
				Map.of("dateTime", "2027-04-18T06:00:00Z", "timeZone", "Europe/Belgrade"));
		assertThat(EntryForGoogle.aDayEach(marathon(null, TEN), SERBIAN).get(0).body())
				.as("a country whose clock is not known").containsEntry("start", Map.of("date", "2027-04-17"));
	}

	@Test
	void hisOwnRacesAreAnEntryEach() {
		List<EntryForGoogle> his = EntryForGoogle.aRaceEach(marathon(BELGRADE, RELAY, MARATHON), SERBIAN);

		assertThat(his).extracting(EntryForGoogle::id, EntryForGoogle::title, EntryForGoogle::day).containsExactly(
				tuple("btlr32", "Štafeta", SATURDAY),
				tuple("btlr33", "Maraton", SUNDAY));
		assertThat(his.get(0).body()).containsEntry("start",
				Map.of("dateTime", "2027-04-17T08:30:00Z", "timeZone", "Europe/Belgrade"));
		assertThat(his.get(0).description()).isEqualTo("Štafeta: start 10:30, 10 km, limit 1 h\n" + PAGE);
	}

	@Test
	void aGatheringStandsAtItsOwnHour() {
		AnEvent gathering = new AnEvent(6, "Skupština", SUNDAY, "Beograd, Srbija", BELGRADE, LocalTime.of(18, 0), PAGE,
				List.of());

		assertThat(EntryForGoogle.aDayEach(gathering, SERBIAN)).singleElement().satisfies(one -> {
			assertThat(one.day()).isEqualTo(SUNDAY);
			assertThat(one.body().get("start")).isEqualTo(
					Map.of("dateTime", "2027-04-18T16:00:00Z", "timeZone", "Europe/Belgrade"));
		});
		assertThat(EntryForGoogle.aRaceEach(gathering, SERBIAN)).isEmpty();
	}

	/** The order too, because what was sent is remembered by the hash of it. */
	@Test
	void whatIsSentIsAlwaysInOneOrder() {
		Map<String, Object> body = EntryForGoogle.aDayEach(marathon(BELGRADE, TEN), SERBIAN).get(0).body();

		assertThat(body.keySet()).containsExactly("id", "status", "summary", "location", "description", "transparency",
				"start", "end");
		assertThat(body).containsEntry("status", "confirmed").containsEntry("transparency", "transparent")
				.containsEntry("location", "Beograd, Srbija").containsEntry("summary", "Beogradski maraton");
	}

	@Test
	void theDayIsSaidInTheLanguageOfHisLetters() {
		assertThat(new CalendarWords(MailLanguage.ENGLISH).day("Trka {1}", 2)).isEqualTo("Trka {1} - day 2");
		assertThat(SERBIAN.day("Trka", 2)).isEqualTo("Trka - 2. dan");
	}
}
