package com.btl.portal.web;

import com.btl.portal.domain.town.ForeignTowns;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.List;
import java.util.stream.Stream;

/**
 * A TOWN TYPED BY NAME AND COUNTRY THAT THE CODEBOOK HOLDS IS WRITTEN AS THE CODEBOOK'S ROW.
 *
 * <p>The forms send a town as its name and its country and never its mark (ADL, 21.09.2026), and the name they send is
 * the one the page they stand on shows: „Beč” on the Serbian portal, „Vienna” on the English one (owner, 27.12.2026).
 * Written as typed, the row knows one of the two, and the calendar of the other language shows the wrong one. So every
 * route that writes a town asks here just before it writes.
 *
 * <p>The name must be the codebook's {@code name} of that country letter for letter, or, for the towns of
 * {@link #ASKED_BY_THEIR_ENGLISH_NAME} only, its {@code english_name}; and it must be EXACTLY ONE town's. Anything else
 * stays as typed. The English column is not another spelling of the same town everywhere: it held the right domestic
 * name of „Sremski Karlovci” while that town's {@code name} was „Srijemski Karlovci” (until V154), so reading it for
 * every town would rewrite what was typed correctly (my reasoning, after the review of PR 1106).
 */
final class TypedTown {

	/** The three columns as they go into the row: the codebook's key alone, or the typed name and its country. */
	record Columns(Long placeKey, String city, Long countryId) {
	}

	/**
	 * The marks ({@code geonames_id}) of the towns that are asked for by their English name too: the foreign towns
	 * of V152, V154, V155, V157 and V158 ({@link ForeignTowns}), which a case reads out of those migrations in both
	 * directions, and
	 * Belgrade (792680), which the portal called so until the foreign towns got their two names.
	 */
	static final List<Long> ASKED_BY_THEIR_ENGLISH_NAME =
			Stream.concat(ForeignTowns.MARKS.stream(), Stream.of(792680L)).toList();

	private TypedTown() {
	}

	/** A town already from the codebook, or no town at all, comes back as it was. */
	static Columns written(JdbcClient db, Long placeKey, String city, Long countryId) {
		if (city == null) {
			return new Columns(placeKey, city, countryId);
		}

		List<Long> found = db.sql("select id from place where country_id = :country and (name = :city"
						+ " or (english_name = :city and geonames_id in (:marks))) limit 2")
				.param("country", countryId)
				.param("city", city)
				.param("marks", ASKED_BY_THEIR_ENGLISH_NAME)
				.query(Long.class)
				.list();

		return found.size() == 1 ? new Columns(found.getFirst(), null, null)
				: new Columns(placeKey, city, countryId);
	}
}
