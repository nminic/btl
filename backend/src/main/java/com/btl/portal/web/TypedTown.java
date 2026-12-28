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
 * <p>The name must be the codebook's {@code name} of that country letter for letter, or, for the towns of
 * {@link #ASKED_BY_THEIR_ENGLISH_NAME} only, its {@code english_name}; and it must be EXACTLY ONE town's. Anything else
 * stays as typed. The English column is not another spelling of the same town everywhere: it holds the right domestic
 * name of „Sremski Karlovci” (whose {@code name} is „Srijemski Karlovci”), so reading it for every town would rewrite
 * what was typed correctly (my reasoning, after the review of PR 1106).
 */
final class TypedTown {

	/** The three columns as they go into the row: the codebook's key alone, or the typed name and its country. */
	record Columns(Long placeKey, String city, Long countryId) {
	}

	/**
	 * The marks ({@code geonames_id}) of the towns that are asked for by their English name too: the 44 foreign towns
	 * of V152, which a case reads out of that migration in both directions, and Belgrade (792680), which the English
	 * portal calls so.
	 */
	static final List<Long> ASKED_BY_THEIR_ENGLISH_NAME = List.of(
			264371L, 3044774L, 3044681L, 7522499L, 726287L, 2761369L, 2766824L, 2774326L,
			2766429L, 2800866L, 146400L, 146384L, 146268L, 146214L, 3067696L, 2867714L,
			2910831L, 2925533L, 2618425L, 3128760L, 2509954L, 2514256L, 2988507L, 2990440L,
			281184L, 3169070L, 3173435L, 3176959L, 3165185L, 1850147L, 2562305L, 2756253L,
			2747891L, 3094802L, 2267057L, 524901L, 498817L, 2673730L, 2666199L, 1668341L,
			5128581L, 5368361L, 4887398L, 5391959L,
			792680L);

	private TypedTown() {
	}

	/** A town already from the codebook, or no town at all, comes back as it was. */
	static Columns written(JdbcClient db, Long placeKey, String city, Long countryId) {
		if (city == null || countryId == null) {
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
