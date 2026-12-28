package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V158 DOES TO THE TOWNS AND TO THE ROWS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>The names Warsaw, Alicante, Rio de Janeiro and Shanghai had before are put back, events are written as production
 * holds them, and then THE MIGRATION ITSELF is executed.
 */
class FourForeignTownsCarriedOverTest extends DatabaseTest {

	private record Town(String country, String was, String becomes) {
	}

	private static final Map<Long, Town> TOWNS = new LinkedHashMap<>();

	static {
		TOWNS.put(756_135L, new Town("PL", "Warsaw", "Varšava"));
		TOWNS.put(2_521_978L, new Town("ES", "Alicante", "Alikante"));
		TOWNS.put(3_451_190L, new Town("BR", "Rio de Janeiro", "Rio de Žaneiro"));
		TOWNS.put(1_796_236L, new Town("CN", "Shanghai", "Šangaj"));
	}

	/** A town of China whose name holds Shanghai in a bracket. */
	private static final long SUZHOU = 1_886_760L;

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void theTownsAreAsTheyWere() {
		TOWNS.forEach((mark, town) -> assertThat(jdbc.update(
				"update place set name = ?, english_name = null where geonames_id = ?", town.was(), mark)).isOne());
	}

	private void v158() {
		jdbc.execute(migrationSql("158"));
	}

	private List<String> everyTown() {
		return db.sql("select geonames_id || '|' || name || '|' || coalesce(english_name, '-') || '|' || country_id"
				+ " || '|' || rank from place order by id").query(String.class).list();
	}

	private void anEvent(String slug, Long geonames, String city, String country) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, date '2027-05-01', (select id from place where geonames_id = ?), ?,"
						+ " (select id from country where code = ?), 'race', false, '', '')")
				.params(slug, slug, geonames, city, country).update();
	}

	private String standsAs(String slug) {
		return db.sql("select coalesce(p.geonames_id::text, '-') || '|' || coalesce(e.city, '-') from btl_event e"
				+ " left join place p on p.id = e.place_id where e.slug = ?").param(slug).query(String.class).single();
	}

	@Test
	void theFourAreRenamedAndNoOtherTownMoves() {
		List<String> was = everyTown();

		v158();

		TOWNS.forEach((mark, town) -> assertThat(db.sql("select name || '|' || english_name from place"
				+ " where geonames_id = ?").param(mark).query(String.class).single())
				.isEqualTo(town.becomes() + "|" + town.was()));
		assertThat(everyTown().stream().filter(one -> !was.contains(one))).hasSize(TOWNS.size());
	}

	@Test
	void eachOfThemStandsOnTheMapOfRaces() {
		assertThat(db.sql("select count(*) from place where geonames_id = any(?) and latitude is not null"
				+ " and longitude is not null").param(TOWNS.keySet().toArray(new Long[0])).query(Integer.class).single())
				.isEqualTo(TOWNS.size());
	}

	/** Every spelling somebody may have typed, with the town it is of. */
	private static Map<String, Long> spellings() {
		Map<String, Long> all = new LinkedHashMap<>();

		TOWNS.forEach((mark, town) -> List.of(" " + town.was() + " ", town.becomes(), town.was().toUpperCase())
				.forEach(typed -> all.put(typed, mark)));
		all.put("Warszawa", 756_135L);

		return all;
	}

	@Test
	void everyTypedSpellingIsTiedInItsOwnCountryAlone() {
		List<String> typed = List.copyOf(spellings().keySet());

		for (int at = 0; at < typed.size(); at++) {
			anEvent("v158-" + at, null, typed.get(at), TOWNS.get(spellings().get(typed.get(at))).country());
			anEvent("v158-drugde-" + at, null, typed.get(at), "US");
		}

		v158();

		for (int at = 0; at < typed.size(); at++) {
			assertThat(standsAs("v158-" + at)).as(typed.get(at)).isEqualTo(spellings().get(typed.get(at)) + "|-");
			assertThat(standsAs("v158-drugde-" + at)).as(typed.get(at)).isEqualTo("-|" + typed.get(at));
		}
	}

	/* The country is asked in each of the four tables beside the calendar, as for V157. */
	@Test
	void everyOtherTableTiesTheTypedNameOfTheSameCountryAlone() {
		var typed = new TypedTownInEveryTable(db);
		List<Long> same = typed.inEveryTable("Warsaw", "PL");
		List<Long> elsewhere = typed.inEveryTable("Warsaw", "US");

		v158();

		for (int at = 0; at < TypedTownInEveryTable.TABLES.size(); at++) {
			String table = TypedTownInEveryTable.TABLES.get(at);

			assertThat(typed.standsAs(table, same.get(at))).as(table).isEqualTo("756135|-");
			assertThat(typed.standsAs(table, elsewhere.get(at))).as(table + " in another country")
					.isEqualTo("-|Warsaw");
		}
	}

	private String changedAt(String slug) {
		return db.sql("select changed_at::text from btl_event where slug = ?").param(slug).query(String.class)
				.single();
	}

	@Test
	void anEventInARenamedTownIsToldToTheCalendarsAndNoOtherIs() {
		TOWNS.keySet().forEach(mark -> anEvent("v158-u-" + mark, mark, null, null));
		anEvent("v158-u-drugom", SUZHOU, null, null);
		Map<Long, String> was = new LinkedHashMap<>();
		TOWNS.keySet().forEach(mark -> was.put(mark, changedAt("v158-u-" + mark)));
		String other = changedAt("v158-u-drugom");

		v158();

		was.forEach((mark, before) -> assertThat(changedAt("v158-u-" + mark)).isNotEqualTo(before));
		assertThat(changedAt("v158-u-drugom")).isEqualTo(other);
	}

	@Test
	void aTownTheDatabaseDoesNotHoldIsSkipped() {
		jdbc.update("delete from place where geonames_id = ?", 756_135L);
		anEvent("v158-bez-reda", null, "Warsaw", "PL");

		v158();

		assertThat(standsAs("v158-bez-reda")).isEqualTo("-|Warsaw");
		assertThat(db.sql("select name from place where geonames_id = 2521978").query(String.class).single())
				.isEqualTo("Alikante");
	}
}
