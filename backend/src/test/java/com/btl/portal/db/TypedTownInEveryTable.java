package com.btl.portal.db;

import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.ArrayList;
import java.util.List;

/**
 * A TYPED TOWN IN EACH OF THE FOUR TABLES BESIDE THE CALENDAR THAT TAKE ONE, for the cases that ask what a migration
 * of names ties. A row is one table, one name and one country, under its own member so that no key of a table stands in
 * the way of the next.
 */
final class TypedTownInEveryTable {

	static final List<String> TABLES = List.of("competitor", "team", "team_proposal", "result_submission");

	private final JdbcClient db;

	private int made;

	TypedTownInEveryTable(JdbcClient db) {
		this.db = db;
	}

	private long countryOf(String code) {
		return db.sql("select id from country where code = ?").param(code).query(Long.class).single();
	}

	private long aMember(String city, String country) {
		int no = ++made;

		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, city, country_id, first_season, referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Clan', 'M', date '1982-02-02', null, ?, ?, 2027, ?, null, '', false,"
						+ " 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(String.format("009%03d", no), city, countryOf(country), String.format("99112233445566%02x", no))
				.query(Long.class).single();
	}

	/** Writes the town into the table and returns the key of the row. */
	long written(String table, String city, String country) {
		return switch (table) {
			case "competitor" -> aMember(city, country);
			case "team" -> db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, first_season,"
							+ " admin_id) values (?, ?, '', '', null, ?, ?, 2027, null) returning id")
					.params("t-" + (++made), "Tim " + made, city, countryOf(country)).query(Long.class).single();
			case "team_proposal" -> db.sql("insert into team_proposal (competitor_id, team_id, name, bio, link,"
							+ " place_id, city, country_id, logo_id) values (?, null, 'Predlog', '', '', null, ?, ?,"
							+ " null) returning id")
					.params(aMember("Negde", "RS"), city, countryOf(country)).query(Long.class).single();
			case "result_submission" -> db.sql("insert into result_submission (competitor_id, race_date, race_name,"
							+ " race_kind, event_kind, place_id, city, country_id, distance_km, ascent_m, descent_m,"
							+ " seconds, link, comment) values (?, date '2027-06-06', 'Trka', 'free', 'race', null, ?, ?,"
							+ " 10.00, 100, 100, 3600, '', '') returning id")
					.params(aMember("Negde", "RS"), city, countryOf(country)).query(Long.class).single();
			default -> throw new IllegalArgumentException(table);
		};
	}

	/** The mark of the town the row is tied to, or "-", and the typed city, or "-". */
	String standsAs(String table, long row) {
		return db.sql("select coalesce(p.geonames_id::text, '-') || '|' || coalesce(r.city, '-') from " + table
				+ " r left join place p on p.id = r.place_id where r.id = ?").param(row).query(String.class).single();
	}

	/** One typed town in every table, the keys in the order of {@link #TABLES}. */
	List<Long> inEveryTable(String city, String country) {
		List<Long> rows = new ArrayList<>();

		for (String table : TABLES) {
			rows.add(written(table, city, country));
		}

		return rows;
	}
}
