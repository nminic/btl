package com.btl.portal.domain.event;

import java.time.ZoneId;
import java.util.Locale;
import java.util.ResourceBundle;

/**
 * WHICH CLOCK A RACE IS RUN BY, asked of its town where its country has more than one ({@link ZoneOfACountry}).
 *
 * <p>Owner, 27.12.2026, of the countdown on the page of an event: a race is counted to by the clock of its place, Boston
 * among them. The towns are the few the calendar holds ({@code calendar/zones-of-towns.properties}); any other town of
 * such a country has no clock here, and neither has one typed by hand, whose name says nothing certain.
 */
public final class ZoneOfAPlace {

	private static final ResourceBundle ZONES = ResourceBundle.getBundle("calendar/zones-of-towns", Locale.ROOT);

	private ZoneOfAPlace() {
	}

	/**
	 * @param country the code of the country, {@code US}
	 * @param town    the number of the town in the codebook ({@code place.geonames_id}), or null for one typed by hand
	 * @return the zone, or null where nobody wrote which it is
	 */
	public static ZoneId of(String country, Long town) {
		ZoneId ofTheCountry = ZoneOfACountry.of(country);

		if (ofTheCountry != null || town == null) {
			return ofTheCountry;
		}

		String key = town.toString();

		return ZONES.containsKey(key) ? ZoneId.of(ZONES.getString(key)) : null;
	}
}
