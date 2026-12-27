package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.List;

/**
 * A TOWN TYPED BY NAME AND COUNTRY THAT THE CODEBOOK HOLDS IS WRITTEN AS THE CODEBOOK'S ROW.
 *
 * <p>The forms send a town as its name and its country and never its mark (ADL, 21.09.2026), and the name they send is
 * the one the page they stand on shows: „Beč” on the Serbian portal, „Vienna” on the English one (owner, 27.12.2026).
 * Written as typed, the row knows one of the two, and the calendar of the other language shows the wrong one. So every
 * route that writes a town asks here just before it writes.
 *
 * <p>The name must be the codebook's {@code name} or {@code english_name} of that country letter for letter, and of
 * EXACTLY ONE town; anything else stays as typed (my reasoning: a looser match would change what a saved row shows).
 */
final class TypedTown {

	/** The three columns as they go into the row: the codebook's key alone, or the typed name and its country. */
	record Columns(Long placeKey, String city, Long countryId) {
	}

	private TypedTown() {
	}

	/** A town already from the codebook, or no town at all, comes back as it was. */
	static Columns written(JdbcClient db, Long placeKey, String city, Long countryId) {
		if (city == null || countryId == null) {
			return new Columns(placeKey, city, countryId);
		}

		List<Long> found = db.sql("select id from place where country_id = ? and (name = ? or english_name = ?) limit 2")
				.params(countryId, city, city)
				.query(Long.class)
				.list();

		return found.size() == 1 ? new Columns(found.getFirst(), null, null)
				: new Columns(placeKey, city, countryId);
	}
}
