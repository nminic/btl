package com.btl.portal.domain.event;

import java.time.ZoneId;
import java.util.Locale;
import java.util.ResourceBundle;

/**
 * WHICH CLOCK A RACE IS RUN BY, asked of its country, because a country is what the portal knows of a place.
 *
 * <p>A country whose towns are divided among more clocks has none here ({@code calendar/zones.properties} says which and
 * why): an hour that is wrong is worse than none.
 */
public final class ZoneOfACountry {

	private static final ResourceBundle ZONES = ResourceBundle.getBundle("calendar/zones", Locale.ROOT);

	private ZoneOfACountry() {
	}

	/**
	 * @param country the code of the country, {@code RS}
	 * @return the zone, or null where the country has more than one
	 */
	public static ZoneId of(String country) {
		String zone = ZONES.getString(country);

		return zone.isEmpty() ? null : ZoneId.of(zone);
	}
}
