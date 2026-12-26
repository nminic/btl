package com.btl.portal.domain.calendar;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * THE FILE A PHONE READS: iCalendar, RFC 5545, as bytes.
 *
 * <p><b>ONE ENTRY AN EVENT.</b> Where the hour of its start is known it stands at that hour ({@link HoursOfAnEntry}),
 * written as a moment in UTC: the phone turns it into the clock its owner lives by, a race abroad included, and the
 * file needs no definition of any zone. Where it is not known the entry stands over the whole day ({@code VALUE=DATE})
 * and an hour is not invented; {@code DTEND} is then the day AFTER the last one, which is what the format means by it.
 * Neither makes the member busy ({@code TRANSP:TRANSPARENT}) or rings.
 *
 * <p><b>THE UID NEVER CHANGES</b> (PDL: „Svaki događaj zadržava isti `UID` kroz sve izmene"). It is made of the key of
 * the event and not of its address, because the address moves with the name and the day.
 *
 * <p><b>THE NUMBER OF A CHANGE IS A MOMENT</b>: the seconds from the beginning of 2026 to the last change, so it
 * grows with every one of them (ADL: „`SEQUENCE` se uvećava pri svakoj izmeni") without a counter anybody has to
 * remember to move, and stays inside the 32 bits a reader may keep it in until 2094. {@code DTSTAMP} is the same moment and not the
 * moment of the answer: in a file without a {@code METHOD} that is what it means, and with „now" in it two answers
 * about nothing new would never be equal and no reader could be told „nothing has changed".
 *
 * <p><b>AN EMPTY CALENDAR CARRIES THE TIME ZONE OF THE LEAGUE</b>, because the format asks for at least one component
 * and a file without any is refused by strict readers. Nothing of it is shown to anybody.
 */
public final class CalendarFile {

	/** What every UID ends with. Not read from the setting of the address: QA and production must not differ here,
	 *  and a UID that moved with a setting would double every race in every phone. */
	private static final String OF_THE_LEAGUE = "@balkanskatrkackaliga.net";

	private static final Instant COUNTED_FROM = Instant.parse("2026-01-01T00:00:00Z");

	private static final DateTimeFormatter A_DAY = DateTimeFormatter.BASIC_ISO_DATE;

	private static final DateTimeFormatter A_MOMENT =
			DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);

	/** RFC 5545, 3.1: a line is at most 75 OCTETS, without its end, and what follows a fold begins with a space. */
	static final int OCTETS_IN_A_LINE = 75;

	private static final List<String> THE_ZONE = List.of(
			"BEGIN:VTIMEZONE", "TZID:Europe/Belgrade",
			"BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST",
			"DTSTART:19970330T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
			"BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET",
			"DTSTART:19971026T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
			"END:VTIMEZONE");

	private final ByteArrayOutputStream file = new ByteArrayOutputStream();

	private CalendarFile() {
	}

	/**
	 * @param name    what the calendar is called
	 * @param entries in the order they are to stand, none for a member whose fee has lapsed
	 */
	public static byte[] of(String name, List<CalendarEntry> entries) {
		CalendarFile written = new CalendarFile();

		written.line("BEGIN:VCALENDAR");
		written.line("VERSION:2.0");
		written.line("PRODID:-//Balkanska trkacka liga//BTL kalendar//SR");
		written.line("CALSCALE:GREGORIAN");
		written.line("X-WR-CALNAME:" + text(name));
		/* HOW OFTEN TO COME BACK, said in both ways that are read. A wish and no more: each application decides. */
		written.line("REFRESH-INTERVAL;VALUE=DURATION:PT12H");
		written.line("X-PUBLISHED-TTL:PT12H");

		if (entries.isEmpty()) {
			THE_ZONE.forEach(written::line);
		}

		entries.forEach(written::entry);
		written.line("END:VCALENDAR");

		return written.file.toByteArray();
	}

	private void entry(CalendarEntry one) {
		line("BEGIN:VEVENT");
		line("UID:" + uidOf(one.event()));
		line("DTSTAMP:" + A_MOMENT.format(one.changed()));
		line("LAST-MODIFIED:" + A_MOMENT.format(one.changed()));
		line("SEQUENCE:" + sequenceOf(one.changed()));

		if (one.hours() == null) {
			line("DTSTART;VALUE=DATE:" + day(one.first()));
			line("DTEND;VALUE=DATE:" + day(one.last().plusDays(1)));
		}
		else {
			line("DTSTART:" + A_MOMENT.format(one.hours().from()));
			line("DTEND:" + A_MOMENT.format(one.hours().to()));
		}

		line("SUMMARY:" + text(one.name()));

		if (!one.cancelled()) {
			line("LOCATION:" + text(one.place()));
			line("DESCRIPTION:" + text(one.description()));
			line("URL:" + one.page());
		}

		line("STATUS:" + (one.cancelled() ? "CANCELLED" : "CONFIRMED"));
		line("TRANSP:TRANSPARENT");
		line("END:VEVENT");
	}

	static String uidOf(long event) {
		return "dogadjaj-" + event + OF_THE_LEAGUE;
	}

	static long sequenceOf(Instant changed) {
		return Math.max(0, changed.getEpochSecond() - COUNTED_FROM.getEpochSecond());
	}

	private static String day(LocalDate day) {
		return A_DAY.format(day);
	}

	/**
	 * A text as the format carries it (RFC 5545, 3.3.11): the four characters that mean something are escaped, and
	 * every other control character is left out, because the format has no way to write one and a name typed with one
	 * would break the file of everybody who has the event in his calendar.
	 */
	static String text(String said) {
		StringBuilder written = new StringBuilder();

		said.replace("\r\n", "\n").replace('\r', '\n').chars().forEach(one -> {
			if (one == '\n') {
				written.append("\\n");
			}
			else if (one == '\\' || one == ';' || one == ',') {
				written.append('\\').append((char) one);
			}
			else if (!Character.isISOControl(one)) {
				written.append((char) one);
			}
		});

		return written.toString();
	}

	/**
	 * One line, folded where it is longer than the format allows: counted in OCTETS and never cut inside a character,
	 * because half of an „š" on each side of a fold is two broken characters to a reader that undoes the fold late.
	 */
	private void line(String whole) {
		int inThisLine = 0;

		for (int point : whole.codePoints().toArray()) {
			byte[] octets = Character.toString(point).getBytes(StandardCharsets.UTF_8);

			if (inThisLine + octets.length > OCTETS_IN_A_LINE) {
				file.writeBytes(new byte[] {'\r', '\n', ' '});
				inThisLine = 1;
			}

			file.writeBytes(octets);
			inThisLine += octets.length;
		}

		file.writeBytes(new byte[] {'\r', '\n'});
	}
}
