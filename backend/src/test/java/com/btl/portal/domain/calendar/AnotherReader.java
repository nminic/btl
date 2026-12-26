package com.btl.portal.domain.calendar;

import net.fortuna.ical4j.data.CalendarBuilder;
import net.fortuna.ical4j.data.ParserException;
import net.fortuna.ical4j.model.Calendar;
import net.fortuna.ical4j.model.component.VEvent;
import net.fortuna.ical4j.validate.ValidationEntry;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE FILE AS SOMEBODY ELSE READS IT: ical4j, a reader of the format this portal did not write.
 *
 * <p>A case that reads its own escaping back with its own idea of the format agrees with itself whatever it wrote. This
 * one also asks the reader whether the file is VALID, which is where a missing property or an empty calendar without
 * a component is said.
 */
public final class AnotherReader {

	private AnotherReader() {
	}

	/** Read and found valid, or the case fails with what the reader said. */
	public static Calendar reads(byte[] file) {
		Calendar calendar;

		try {
			calendar = new CalendarBuilder().build(new ByteArrayInputStream(file));
		}
		catch (IOException | ParserException unreadable) {
			throw new AssertionError("the other reader cannot read the file", unreadable);
		}

		assertThat(calendar.validate().getEntries())
				.as("what the other reader finds wrong with the file")
				.filteredOn(one -> one.getSeverity() == ValidationEntry.Severity.ERROR)
				.isEmpty();

		return calendar;
	}

	/** The events in it, in the order of the file. */
	public static List<VEvent> eventsIn(byte[] file) {
		return reads(file).getComponents("VEVENT");
	}

	/** One property of an event, as the reader understands it, escapes undone. */
	public static String said(VEvent event, String property) {
		return event.getProperty(property).map(one -> one.getValue()).orElse(null);
	}
}
