package com.btl.portal.domain.calendar;

import net.fortuna.ical4j.model.component.VEvent;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE FILE, BYTE BY BYTE WHERE THE FORMAT COUNTS BYTES, AND THROUGH ANOTHER READER WHERE IT IS ABOUT MEANING.
 */
class CalendarFileTest {

	private static final Instant CHANGED = Instant.parse("2026-12-25T18:30:05Z");

	private static CalendarEntry named(String name) {
		return new CalendarEntry(41, name, LocalDate.of(2027, 6, 5), LocalDate.of(2027, 6, 5), null, CHANGED, false,
				"Beograd, Srbija", "Prva: 10 km", "https://primer.rs/sr/kalendar/prva");
	}

	private static List<String> linesOf(byte[] file) {
		return Arrays.asList(new String(file, StandardCharsets.UTF_8).split("\r\n"));
	}

	@Test
	void anEventOfOneDayIsWrittenAsItStands() {
		assertThat(new String(CalendarFile.of("BTL kalendar", List.of(named("Prva trka"))), StandardCharsets.UTF_8))
				.isEqualTo(String.join("\r\n",
						"BEGIN:VCALENDAR",
						"VERSION:2.0",
						"PRODID:-//Balkanska trkacka liga//BTL kalendar//SR",
						"CALSCALE:GREGORIAN",
						"X-WR-CALNAME:BTL kalendar",
						"REFRESH-INTERVAL;VALUE=DURATION:PT12H",
						"X-PUBLISHED-TTL:PT12H",
						"BEGIN:VEVENT",
						"UID:dogadjaj-41@balkanskatrkackaliga.net",
						"DTSTAMP:20261225T183005Z",
						"LAST-MODIFIED:20261225T183005Z",
						"SEQUENCE:30997805",
						"DTSTART;VALUE=DATE:20270605",
						"DTEND;VALUE=DATE:20270606",
						"SUMMARY:Prva trka",
						"LOCATION:Beograd\\, Srbija",
						"DESCRIPTION:Prva: 10 km",
						"URL:https://primer.rs/sr/kalendar/prva",
						"STATUS:CONFIRMED",
						"TRANSP:TRANSPARENT",
						"END:VEVENT",
						"END:VCALENDAR",
						""));
	}

	/** At its hour it is two moments in UTC, and no day is written beside them: the phone would show it twice. */
	@Test
	void anEventWithAnHourIsWrittenAsTwoMoments() {
		CalendarEntry atNine = new CalendarEntry(41, "Prva trka", LocalDate.of(2027, 6, 5), LocalDate.of(2027, 6, 5),
				new HoursOfAnEntry(Instant.parse("2027-06-05T07:00:00Z"), Instant.parse("2027-06-06T01:30:00Z")), CHANGED,
				false, "Beograd, Srbija", "Prva: start 9.00", "https://primer.rs/sr/kalendar/prva");
		byte[] file = CalendarFile.of("BTL", List.of(atNine));

		assertThat(linesOf(file)).contains("DTSTART:20270605T070000Z", "DTEND:20270606T013000Z", "TRANSP:TRANSPARENT",
				"UID:dogadjaj-41@balkanskatrkackaliga.net").noneMatch(line -> line.contains("VALUE=DATE"));
		assertThat(AnotherReader.said(AnotherReader.eventsIn(file).getFirst(), "DTSTART")).isEqualTo("20270605T070000Z");
	}

	@Test
	void aCancelledOneSaysItsNameItsDaysAndThatItIsCancelled() {
		List<String> lines = linesOf(CalendarFile.of("BTL", List.of(CalendarEntry.cancelled(7, "Druga",
				LocalDate.of(2027, 12, 31), LocalDate.of(2028, 1, 1), CHANGED))));

		assertThat(lines).contains("UID:dogadjaj-7@balkanskatrkackaliga.net", "SUMMARY:Druga", "STATUS:CANCELLED",
				"DTSTART;VALUE=DATE:20271231", "DTEND;VALUE=DATE:20280102");
		assertThat(lines).noneMatch(line -> line.startsWith("LOCATION") || line.startsWith("DESCRIPTION")
				|| line.startsWith("URL") || line.equals("STATUS:CONFIRMED"));
	}

	@ParameterizedTest
	@ValueSource(strings = {
			"Zarez, tačka-zarez; kosa \\ crta i \\n koje nije nov red",
			"Šumadijski čučanj, žurka i đačka trka",
			"Prvi red\nDrugi red, sa zarezom",
			"Dvotačka: i \"navodnici\"",
			"Štafeta čačanskih šetača preko Žeželja i đerdapskih ćuvika, šesto izdanje, ščžćđ ŠČŽĆĐ",
			"Trka 🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃🏃 kraj"})
	void anotherReaderReadsBackEveryTextAsItWasWritten(String said) {
		VEvent read = AnotherReader.eventsIn(CalendarFile.of("BTL", List.of(new CalendarEntry(1, said,
				LocalDate.of(2027, 6, 5), LocalDate.of(2027, 6, 6), null, CHANGED, false, said, said,
				"https://primer.rs/sr/kalendar/prva")))).getFirst();

		assertThat(AnotherReader.said(read, "SUMMARY")).isEqualTo(said);
		assertThat(AnotherReader.said(read, "LOCATION")).isEqualTo(said);
		assertThat(AnotherReader.said(read, "DESCRIPTION")).isEqualTo(said);
		assertThat(AnotherReader.said(read, "DTSTART")).isEqualTo("20270605");
		assertThat(AnotherReader.said(read, "DTEND")).isEqualTo("20270607");
	}

	/**
	 * NO LINE IS LONGER THAN 75 OCTETS, NONE IS CUT INSIDE A CHARACTER, AND NOTHING IS LOST: names of every length around
	 * the fold, of letters of one octet, two and four, so the fold falls before, after and in the middle of each.
	 */
	@Test
	void aLongLineIsFoldedByOctetsAndNeverInsideACharacter() {
		for (String letter : List.of("a", "š", "€", "🏃")) {
			for (int many = 1; many <= 160; many++) {
				String name = "x".repeat(many % 4) + letter.repeat(many);
				byte[] file = CalendarFile.of("BTL", List.of(named(name)));
				String text = new String(file, StandardCharsets.UTF_8);

				assertThat(text).as("%d of %s", many, letter).doesNotContain("\uFFFD");

				for (String line : text.split("\r\n")) {
					assertThat(line.getBytes(StandardCharsets.UTF_8).length).as("%d of %s: %s", many, letter, line)
							.isLessThanOrEqualTo(75);
				}

				assertThat(text.replace("\r\n ", "")).contains("\r\nSUMMARY:" + name + "\r\n");
			}
		}
	}

	/** Seventy five octets stand on one line and the seventy sixth does not: the limit is used and not undershot. */
	@Test
	void theLineIsFilledToTheLastOctet() {
		String fits = "x".repeat(CalendarFile.OCTETS_IN_A_LINE - "SUMMARY:".length());

		assertThat(linesOf(CalendarFile.of("BTL", List.of(named(fits))))).contains("SUMMARY:" + fits);
		assertThat(linesOf(CalendarFile.of("BTL", List.of(named(fits + "yz"))))).contains("SUMMARY:" + fits, " yz");
	}

	@Test
	void aControlCharacterIsLeftOutAndEveryNewLineIsOne() {
		assertThat(CalendarFile.text("a\u0000b\u0007c\u0085d\te")).isEqualTo("abcde");
		assertThat(CalendarFile.text("a\r\nb\rc\nd")).isEqualTo("a\\nb\\nc\\nd");
	}

	/** A name cannot write a line of its own into the file of everybody who has the event. */
	@Test
	void aNameCannotEndItsEventAndBeginAnother() {
		byte[] file = CalendarFile.of("BTL", List.of(named("Trka\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:tudji")));

		assertThat(AnotherReader.eventsIn(file)).hasSize(1);
		assertThat(linesOf(file)).filteredOn(line -> line.startsWith("UID:")).hasSize(1);
	}

	/** Without an event the file still has a component, which is what the other reader asks for. */
	@Test
	void anEmptyCalendarIsAValidOne() {
		byte[] file = CalendarFile.of("BTL kalendar", List.of());

		assertThat(AnotherReader.eventsIn(file)).isEmpty();
		assertThat(AnotherReader.reads(file).getComponents("VTIMEZONE")).hasSize(1);
		assertThat(linesOf(CalendarFile.of("BTL", List.of(named("Prva"))))).doesNotContain("BEGIN:VTIMEZONE");
	}

	@Test
	void theNumberOfAChangeGrowsWithTheMomentAndIsNeverBelowNought() {
		assertThat(CalendarFile.sequenceOf(Instant.parse("2026-01-01T00:00:00Z"))).isZero();
		assertThat(CalendarFile.sequenceOf(Instant.parse("2026-01-01T00:01:01Z"))).isEqualTo(61);
		assertThat(CalendarFile.sequenceOf(Instant.parse("2025-06-01T00:00:00Z"))).isZero();
		assertThat(CalendarFile.sequenceOf(Instant.parse("2094-01-01T00:00:00Z"))).isLessThan(Integer.MAX_VALUE);
	}
}
