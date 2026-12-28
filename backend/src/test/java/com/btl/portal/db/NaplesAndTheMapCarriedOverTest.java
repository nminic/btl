package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V157 DOES TO THE TOWNS AND TO THE ROWS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>The name Naples had before is put back and Jahorina's position is taken away, events are written with towns typed
 * by hand as production holds them, and then THE MIGRATION ITSELF is executed.
 */
class NaplesAndTheMapCarriedOverTest extends DatabaseTest {

	private static final long NAPLES = 3_172_394L;

	private static final long NAPLES_OF_AMERICA = 4_165_565L;

	private static final long VALLETTA = 2_562_305L;

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void theTownsAreAsTheyWere() {
		assertThat(jdbc.update("update place set name = 'Naples', english_name = null where geonames_id = ?", NAPLES))
				.isOne();
		jdbc.update("delete from typed_town_position where name = 'Jahorina'");
	}

	private void v157() {
		jdbc.execute(migrationSql("157"));
	}

	private String called(long mark) {
		return db.sql("select name || '|' || coalesce(english_name, '-') from place where geonames_id = ?")
				.param(mark).query(String.class).single();
	}

	private void anEvent(String slug, Long geonames, String city, String country) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, date '2027-05-01', (select id from place where geonames_id = ?), ?,"
						+ " (select id from country where code = ?), 'race', false, '', '')")
				.params(slug, slug, geonames, city, country).update();
	}

	private List<String> events() {
		return db.sql("select e.slug || ': ' || coalesce(p.geonames_id::text, '-') || '|' || coalesce(e.city, '-')"
				+ " from btl_event e left join place p on p.id = e.place_id where e.slug like 'v157-%' order by e.id")
				.query(String.class).list();
	}

	@Test
	void naplesOfItalyIsRenamedAndNoOtherTownMoves() {
		List<String> was = everyTown();

		v157();

		assertThat(called(NAPLES)).isEqualTo("Napulj|Naples");
		assertThat(called(NAPLES_OF_AMERICA)).isEqualTo("Naples|-");
		assertThat(everyTown().stream().filter(one -> !was.contains(one))).hasSize(1);
	}

	private List<String> everyTown() {
		return db.sql("select geonames_id || '|' || name || '|' || coalesce(english_name, '-') || '|' || country_id"
				+ " || '|' || rank from place order by id").query(String.class).list();
	}

	@Test
	void everyTypedSpellingIsTiedInItsOwnCountryAlone() {
		anEvent("v157-napoli", null, " Napoli ", "IT");
		anEvent("v157-naples", null, "Naples", "IT");
		anEvent("v157-napulj", null, "Napulj", "IT");
		anEvent("v157-valeta", null, "Valeta", "MT");
		anEvent("v157-valletta", null, "VALLETTA", "MT");
		anEvent("v157-napoli-drugde", null, "Napoli", "US");
		anEvent("v157-naples-drugde", null, "Naples", "US");
		anEvent("v157-valeta-drugde", null, "Valeta", "IT");

		v157();

		assertThat(events()).containsExactly("v157-napoli: " + NAPLES + "|-", "v157-naples: " + NAPLES + "|-",
				"v157-napulj: " + NAPLES + "|-", "v157-valeta: " + VALLETTA + "|-",
				"v157-valletta: " + VALLETTA + "|-", "v157-napoli-drugde: -|Napoli",
				"v157-naples-drugde: -|Naples", "v157-valeta-drugde: -|Valeta");
	}

	/* The country is asked in each of the four tables beside the calendar (review of PR 1117). */
	@Test
	void everyOtherTableTiesTheTypedNameOfTheSameCountryAlone() {
		var typed = new TypedTownInEveryTable(db);
		List<Long> same = typed.inEveryTable("Napoli", "IT");
		List<Long> elsewhere = typed.inEveryTable("Napoli", "US");

		v157();

		for (int at = 0; at < TypedTownInEveryTable.TABLES.size(); at++) {
			String table = TypedTownInEveryTable.TABLES.get(at);

			assertThat(typed.standsAs(table, same.get(at))).as(table).isEqualTo(NAPLES + "|-");
			assertThat(typed.standsAs(table, elsewhere.get(at))).as(table + " in another country")
					.isEqualTo("-|Napoli");
		}
	}

	private String changedAt(String slug) {
		return db.sql("select changed_at::text from btl_event where slug = ?").param(slug).query(String.class)
				.single();
	}

	@Test
	void anEventInTheRenamedTownIsToldToTheCalendarsAndNoOtherIs() {
		anEvent("v157-u-napulju", NAPLES, null, null);
		anEvent("v157-u-americi", NAPLES_OF_AMERICA, null, null);
		String italy = changedAt("v157-u-napulju");
		String america = changedAt("v157-u-americi");

		v157();

		assertThat(changedAt("v157-u-napulju")).isNotEqualTo(italy);
		assertThat(changedAt("v157-u-americi")).isEqualTo(america);
	}

	private List<String> jahorina() {
		return db.sql("select c.code || '|' || coalesce(t.geonames_id::text, '-') || '|' || t.latitude || '|'"
				+ " || t.longitude from typed_town_position t join country c on c.id = t.country_id"
				+ " where t.name = 'Jahorina'").query(String.class).list();
	}

	@Test
	void jahorinaStandsAtTheSettlementOfTheSkiCentre() {
		v157();

		assertThat(jahorina()).containsExactly("BA|3205994|43.7383|18.5656");
	}

	@Test
	void aPositionJahorinaAlreadyHasIsKept() {
		db.sql("insert into typed_town_position (country_id, name, latitude, longitude)"
				+ " select id, 'Jahorina', 44, 18 from country where code = 'BA'").update();

		v157();

		assertThat(jahorina()).containsExactly("BA|-|44.0000|18.0000");
	}

	@Test
	void aTownTheDatabaseDoesNotHoldIsSkipped() {
		jdbc.update("delete from place where geonames_id = ?", NAPLES);
		anEvent("v157-bez-reda", null, "Napoli", "IT");

		v157();

		assertThat(events()).containsExactly("v157-bez-reda: -|Napoli");
		assertThat(jahorina()).hasSize(1);
	}
}
