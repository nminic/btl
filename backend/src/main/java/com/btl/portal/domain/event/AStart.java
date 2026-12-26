package com.btl.portal.domain.event;

import java.time.LocalTime;
import java.util.regex.Pattern;

/**
 * THE HOUR OF A START AS IT IS SENT AND ANSWERED: „09:00", the clock of the place, to the minute.
 *
 * <p>Nothing written is sent as an EMPTY text and never as a field left out, because a form that does not know the field
 * leaves it out too, and a page opened before the field existed must not wipe an hour somebody wrote (ADL A54).
 */
public final class AStart {

	public static final String NOT_WRITTEN = "";

	private static final Pattern AN_HOUR = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");

	private AStart() {
	}

	/** Whether it is an hour, or the empty text of none. */
	public static boolean isShaped(String sent) {
		return NOT_WRITTEN.equals(sent) || AN_HOUR.matcher(sent).matches();
	}

	/** The hour, and null of the empty text and of a field left out. */
	public static LocalTime of(String sent) {
		return sent == null || NOT_WRITTEN.equals(sent) ? null : LocalTime.parse(sent);
	}
}
