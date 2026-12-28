package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V156 DOES TO THE TOWNS AND TO THE ROWS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>The English names the codebook had before are put back, rows are written in those towns, and then THE MIGRATION
 * ITSELF is executed. The letter Eth (U+00D0) is what they carried and D with stroke (U+0110) is what the names carry.
 */
class CroatianEthTownsCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	/** The mark, the name, which stays, and the English name before. */
	record Town(long mark, String name, String wasEnglish) {
	}

	private static final List<Town> TOWNS = List.of(
			new Town(3202109L, "Đelekovec", "Ðelekovec"),
			new Town(3195069L, "Đulovac", "Ðulovac"),
			new Town(3200963L, "Đurđekovec", "Ðurđekovec"),
			new Town(3200962L, "Đurđenovac", "Ðurđenovac"),
			new Town(3200943L, "Đurmanec", "Ðurmanec"),
			new Town(3191249L, "Satnica Đakovačka", "Satnica Ðakovačka"),
			new Town(3191126L, "Selci Đakovački", "Selci Ðakovački"),
			new Town(3189351L, "Sveti Đurađ", "Sveti Ðurađ"),
			new Town(3189350L, "Sveti Đurđ", "Sveti Ðurđ"));

	@BeforeEach
	void theTownsAreCalledAsTheyWere() {
		for (Town town : TOWNS) {
			assertThat(jdbc.update("update place set english_name = ? where geonames_id = ?", town.wasEnglish(),
					town.mark())).isOne();
		}
	}

	private String called(long mark) {
		return db.sql("select name || '|' || coalesce(english_name, '-') from place where geonames_id = ?")
				.param(mark).query(String.class).single();
	}

	private List<String> everyTown() {
		return db.sql("select geonames_id || '|' || name || '|' || coalesce(english_name, '-') || '|' || country_id"
				+ " || '|' || rank from place order by id").query(String.class).list();
	}

	private void v156() {
		jdbc.execute(migrationSql("156"));
	}

	@Test
	void everyTownOfTheListLosesItsEnglishNameAndNoOtherTownMoves() {
		List<String> was = everyTown();

		v156();

		for (Town town : TOWNS) {
			assertThat(called(town.mark())).as(town.name()).isEqualTo(town.name() + "|-");
		}

		List<String> now = everyTown();
		assertThat(now).hasSameSizeAs(was);
		assertThat(now.stream().filter(one -> !was.contains(one))).hasSize(9);
	}

	@Test
	void aTownTheDatabaseDoesNotHoldIsSkipped() {
		jdbc.update("delete from place where geonames_id = 3202109");

		v156();

		assertThat(called(3195069L)).isEqualTo("\u0110ulovac|-");
		assertThat(db.sql("select count(*) from place where geonames_id = 3202109").query(Integer.class).single())
				.isZero();
	}

	private void anEvent(String slug, Long geonames, String city, String country) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, date '2027-05-01', (select id from place where geonames_id = ?), ?,"
						+ " (select id from country where code = ?), 'race', false, '', '')")
				.params(slug, slug, geonames, city, country).update();
	}

	private List<String> events() {
		return db.sql("select e.slug || ': ' || coalesce(p.geonames_id::text, '-') || '|' || coalesce(e.city, '-')"
				+ " from btl_event e left join place p on p.id = e.place_id where e.slug like 'v156-%' order by e.id")
				.query(String.class).list();
	}

	@Test
	void aTypedTownOfTheListWithTheSameCountryIsTiedUnderTheNameOrTheOldEnglishOne() {
		anEvent("v156-staro", null, " \u00d0urmanec ", "HR");
		anEvent("v156-ime", null, "\u0111urmanec", "HR");
		anEvent("v156-druga-drzava", null, "\u0110urmanec", "RS");

		v156();

		assertThat(events()).containsExactly("v156-staro: 3200943|-", "v156-ime: 3200943|-",
				"v156-druga-drzava: -|\u0110urmanec");
	}

	/* The country and both spellings are asked in each of the four tables. */
	@Test
	void everyTableTiesBothSpellingsOfTheSameCountryAndNoTownOfAnotherCountry() {
		var typed = new TypedTownInEveryTable(db);
		List<Long> byName = typed.inEveryTable("Sveti \u0110ur\u0111", "HR");
		List<Long> byOld = typed.inEveryTable("Sveti \u00d0ur\u0111", "HR");
		List<Long> elsewhere = typed.inEveryTable("Sveti \u0110ur\u0111", "RS");
		List<Long> oldElsewhere = typed.inEveryTable("Sveti \u00d0ur\u0111", "RS");

		v156();

		for (int at = 0; at < TypedTownInEveryTable.TABLES.size(); at++) {
			String table = TypedTownInEveryTable.TABLES.get(at);

			assertThat(typed.standsAs(table, byName.get(at))).as(table + " by the name").isEqualTo("3189350|-");
			assertThat(typed.standsAs(table, byOld.get(at))).as(table + " by the old English name")
					.isEqualTo("3189350|-");
			assertThat(typed.standsAs(table, elsewhere.get(at))).as(table + " in another country")
					.isEqualTo("-|Sveti \u0110ur\u0111");
			assertThat(typed.standsAs(table, oldElsewhere.get(at))).as(table + " under the old name elsewhere")
					.isEqualTo("-|Sveti \u00d0ur\u0111");
		}
	}

	private String changedAt(String slug) {
		return db.sql("select changed_at::text from btl_event where slug = ?").param(slug).query(String.class)
				.single();
	}

	@Test
	void anEventInOneOfTheTownsIsToldToTheCalendarsAndNoOtherIs() {
		anEvent("v156-u-djurdjenovcu", 3_200_962L, null, null);
		anEvent("v156-u-beogradu", 792_680L, null, null);
		String there = changedAt("v156-u-djurdjenovcu");
		String belgrade = changedAt("v156-u-beogradu");

		v156();

		assertThat(changedAt("v156-u-djurdjenovcu")).isNotEqualTo(there);
		assertThat(changedAt("v156-u-beogradu")).isEqualTo(belgrade);
	}
}
