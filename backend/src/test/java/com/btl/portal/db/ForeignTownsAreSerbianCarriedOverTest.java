package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V152 DOES TO THE TOWNS AND TO THE ROWS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>The names V3 and V51 left are put back, rows are written in those towns, by the key and by hand, and then THE
 * MIGRATION ITSELF is executed. The list is the one the portal reads ({@code frontend/src/data/foreignTowns.json}),
 * so a town left out of the migration is a town this finds under its old name.
 */
class ForeignTownsAreSerbianCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	record Town(long mark, String country, String serbian, String english) {
	}

	/** The three that had an English name of their own, and what V3 called them. */
	private static final Map<String, String> WAS_CALLED = Map.of("Atina", "Atena", "Stoni Beograd",
			"Stolni Biograd", "Sentandreja", "Senandrija");

	/** The list of the portal without the towns V154, V155, V157 and V158 added to it. */
	private List<Town> list() {
		String later = migrationSql("154") + migrationSql("155") + migrationSql("157")
				+ migrationSql("158");
		JsonNode rows = new ObjectMapper()
				.readTree(repositoryRoot().resolve("frontend/src/data/foreignTowns.json"));
		List<Town> towns = new ArrayList<>();

		for (JsonNode row : rows) {
			if (later.contains("(" + row.get("mark").longValue() + ", ")) {
				continue;
			}

			towns.add(new Town(row.get("mark").longValue(), row.get("country").stringValue(),
					row.get("serbian").stringValue(), row.get("english").stringValue()));
		}

		return towns;
	}

	private static String before(Town town) {
		return WAS_CALLED.getOrDefault(town.serbian(), town.english());
	}

	@BeforeEach
	void theTownsAreCalledAsTheyWere() {
		for (Town town : list()) {
			jdbc.update("update place set name = ?, english_name = ? where geonames_id = ?", before(town),
					WAS_CALLED.containsKey(town.serbian()) ? town.english() : null, town.mark());
		}

		/* And the namesake in Venezuela under its own name, whatever the migration made of it when the database was
		   built. */
		jdbc.update("update place set name = 'Valencia', english_name = null where geonames_id = ?", VALENCIA_VE);
	}

	private List<String> everyTown() {
		return db.sql("select geonames_id || '|' || name || '|' || coalesce(english_name, '-') || '|' || country_id"
				+ " || '|' || rank from place order by id").query(String.class).list();
	}

	private long placeOf(long mark) {
		return db.sql("select id from place where geonames_id = ?").param(mark).query(Long.class).single();
	}

	private long countryOf(String code) {
		return db.sql("select id from country where code = ?").param(code).query(Long.class).single();
	}

	private static final long VALENCIA_VE = 3_625_549L;

	private static final long VIENNA = 2_761_369L;

	private static final long ATHENS = 264_371L;

	/** The towns asked for by their English name are those of V152, V154, V155, V157 and V158, read out of the migrations,
	 * and Belgrade. */
	@Test
	void theTownsAskedByTheirEnglishNameAreTheTownsOfTheMigrationAndBelgrade() throws Exception {
		var rows = java.util.regex.Pattern.compile("\\('([A-Z]{2})', '([^']+)', '([^']+)'\\)[,;]")
				.matcher(migrationSql("152"));
		java.util.List<Long> marks = new java.util.ArrayList<>();

		/* The setup put the towns back under their old names, so the migration names them again. */
		jdbc.execute(migrationSql("152"));

		while (rows.find()) {
			marks.add(jdbc.queryForObject("select p.geonames_id from place p join country c on c.id = p.country_id"
					+ " where c.code = ? and p.name = ?", Long.class, rows.group(1), rows.group(3)));
		}

		assertThat(marks).hasSize(44);
		marks.add(792680L);

		var later = java.util.regex.Pattern.compile("\\((\\d+), '[^']+', '[^']+', '[^']+'\\)[,;]")
				.matcher(migrationSql("154") + migrationSql("155") + migrationSql("157")
				+ migrationSql("158"));
		while (later.find()) {
			marks.add(Long.valueOf(later.group(1)));
		}
		assertThat(marks).hasSize(63);

		var list = Class.forName("com.btl.portal.web.TypedTown").getDeclaredField("ASKED_BY_THEIR_ENGLISH_NAME");

		list.setAccessible(true);

		assertThat((java.util.List<?>) list.get(null)).map(mark -> (Long) mark).containsExactlyInAnyOrderElementsOf(marks);
	}

	@Test
	void everyTownOfTheListIsRenamedWithItsEnglishNameKeptAndNoOtherTownMoves() {
		List<Town> towns = list();
		List<String> was = everyTown();

		assertThat(towns).hasSize(44);
		assertThat(db.sql("select name from place where geonames_id = ?").param(VIENNA).query(String.class).single())
				.as("the fixture is not the state before V152").isEqualTo("Vienna");

		jdbc.execute(migrationSql("152"));

		for (Town town : towns) {
			assertThat(db.sql("select name || '|' || coalesce(english_name, '-') from place where geonames_id = ?")
					.param(town.mark()).query(String.class).single())
					.isEqualTo(town.serbian() + "|" + town.english());
		}

		assertThat(db.sql("select name from place where geonames_id = ?").param(VALENCIA_VE).query(String.class)
				.single()).as("a town of the same name in another country").isEqualTo("Valencia");

		List<String> now = everyTown();
		assertThat(now).hasSameSizeAs(was);
		assertThat(now.stream().filter(one -> !was.contains(one))).hasSize(44);
	}

	@Test
	void aTownTheDatabaseDoesNotHoldIsSkipped() {
		jdbc.update("delete from place where geonames_id = ?", VIENNA);

		jdbc.execute(migrationSql("152"));

		assertThat(db.sql("select name from place where geonames_id = ?").param(ATHENS).query(String.class).single())
				.isEqualTo("Atina");
	}

	private long aMember(String number, String code, Long place, String city, Long country) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " city, country_id, first_season, referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Clan', 'M', date '1982-02-02', ?, ?, ?, 2027, ?, null, '', false,"
						+ " 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, place, city, country, code).query(Long.class).single();
	}

	private void anEvent(String slug, Long place, String city, Long country) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, date '2027-05-01', ?, ?, ?, 'race', false, '', '')")
				.params(slug, slug, place, city, country).update();
	}

	/** Each row of each table as "where key city country". */
	private List<String> whereTheyStand(String table) {
		return db.sql("select coalesce(p.geonames_id::text, '-') || '|' || coalesce(row.city, '-') || '|'"
						+ " || coalesce(c.code, '-') from " + table + " row left join place p on p.id = row.place_id"
						+ " left join country c on c.id = row.country_id order by row.id desc limit 2")
				.query(String.class).list();
	}

	@Test
	void aTownTypedByHandWithTheSameCountryIsTiedToTheCodebookInEveryTableThatTakesOne() {
		long member = aMember("001001", "00112233445566a1", null, "  prague ", countryOf("CZ"));
		aMember("001002", "00112233445566a2", null, "Valencia", countryOf("VE"));
		anEvent("u-pragu", null, "Prague", countryOf("CZ"));
		anEvent("u-valensiji", null, "Valencia", countryOf("ES"));
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, first_season, admin_id)"
						+ " values ('tim', 'Tim', '', '', null, 'Frankfurt am Main', ?, 2027, null)")
				.param(countryOf("DE")).update();
		db.sql("insert into team_proposal (competitor_id, team_id, name, bio, link, place_id, city, country_id,"
						+ " logo_id) values (?, null, 'Predlog', '', '', null, 'Beč', ?, null)")
				.params(member, countryOf("AT")).update();
		db.sql("insert into result_submission (competitor_id, race_date, race_name, race_kind, event_kind, place_id,"
						+ " city, country_id, distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " values (?, date '2027-06-06', 'Trka', 'free', 'race', null, 'Rome', ?, 10.00, 100, 100,"
						+ " 3600, '', '')")
				.params(member, countryOf("IT")).update();

		jdbc.execute(migrationSql("152"));

		assertThat(whereTheyStand("competitor")).containsExactly("-|Valencia|VE", "3067696|-|-");
		assertThat(whereTheyStand("btl_event")).containsExactly("2509954|-|-", "3067696|-|-");
		assertThat(whereTheyStand("team")).first().isEqualTo("2925533|-|-");
		assertThat(whereTheyStand("team_proposal")).first().isEqualTo("2761369|-|-");
		assertThat(whereTheyStand("result_submission")).first().isEqualTo("3169070|-|-");
	}

	private String changedAt(String slug) {
		return db.sql("select changed_at::text from btl_event where slug = ?").param(slug).query(String.class)
				.single();
	}

	@Test
	void anEventInARenamedTownIsToldToTheCalendarsAndNoOtherIs() {
		anEvent("u-becu", placeOf(VIENNA), null, null);
		anEvent("u-beogradu", placeOf(792_680L), null, null);
		String vienna = changedAt("u-becu");
		String belgrade = changedAt("u-beogradu");

		jdbc.execute(migrationSql("152"));

		assertThat(changedAt("u-becu")).isNotEqualTo(vienna);
		assertThat(changedAt("u-beogradu")).isEqualTo(belgrade);
	}
}
