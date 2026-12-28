package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V155 DOES TO THE TOWNS AND TO THE ROWS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>The names the codebook had before are put back, rows are written in those towns, and then THE MIGRATION ITSELF is
 * executed.
 */
class MoreTownsCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	/** The owner's list: the mark, the name and English name before, the name and English name after. */
	record Town(long mark, String was, String wasEnglish, String becomes, String english) {
	}

	private static final List<Town> TOWNS = List.of(
			new Town(790898L, "Ðurđevo", null, "Đurđevo", null),
			new Town(3300709L, "Ðurići", null, "Đurići", null),
			new Town(3202096L, "Ðenovići", null, "Đenovići", null),
			new Town(791580L, "Deçan", null, "Dečani", null),
			new Town(4883817L, "Aurora (Chicago)", null, "Aurora (Čikago)", "Aurora (Chicago)"),
			new Town(4885565L, "Bridgeport (Chicago)", null, "Bridgeport (Čikago)", "Bridgeport (Chicago)"),
			new Town(4509177L, "Columbus (Chicago)", null, "Columbus (Čikago)", "Columbus (Chicago)"),
			new Town(4921100L, "Hammond (Chicago)", null, "Hammond (Čikago)", "Hammond (Chicago)"),
			new Town(5336477L, "Chinatown (San Francisco)", null, "Chinatown (San Francisko)", "Chinatown (San Francisco)"),
			new Town(8715035L, "Nakano (Tokyo)", null, "Nakano (Tokio)", "Nakano (Tokyo)"),
			new Town(2766447L, "Sankt Peter (Klagenfurt am Wörthersee)", null, "Sankt Peter (Klagenfurt)", "Sankt Peter (Klagenfurt am Wörthersee)"),
			new Town(1584071L, "Ðà Lạt", null, "Đà Lạt", null),
			new Town(1582926L, "Ðông Hà", null, "Đông Hà", null));

	@BeforeEach
	void theTownsAreCalledAsTheyWere() {
		for (Town town : TOWNS) {
			assertThat(jdbc.update("update place set name = ?, english_name = ? where geonames_id = ?", town.was(),
					town.wasEnglish(), town.mark())).isOne();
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

	private void v155() {
		jdbc.execute(migrationSql("155"));
	}

	@Test
	void everyTownOfTheListIsCalledRightAndNoOtherTownMoves() {
		List<String> was = everyTown();

		v155();

		for (Town town : TOWNS) {
			assertThat(called(town.mark())).as(town.was())
					.isEqualTo(town.becomes() + "|" + (town.english() == null ? "-" : town.english()));
		}

		List<String> now = everyTown();
		assertThat(now).hasSameSizeAs(was);
		assertThat(now.stream().filter(one -> !was.contains(one))).hasSize(13);
	}

	@Test
	void aTownTheDatabaseDoesNotHoldIsSkipped() {
		jdbc.update("delete from place where geonames_id = 790898");

		v155();

		assertThat(called(3300709L)).isEqualTo("Đurići|-");
		assertThat(db.sql("select count(*) from place where geonames_id = 790898").query(Integer.class).single())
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
				+ " from btl_event e left join place p on p.id = e.place_id where e.slug like 'v155-%' order by e.id")
				.query(String.class).list();
	}

	@Test
	void aTypedTownOfTheListWithTheSameCountryIsTiedUnderTheOldNameOrANewOne() {
		anEvent("v155-staro", null, " \u00d0urđevo ", "RS");
		anEvent("v155-novo", null, "Đurđevo", "RS");
		anEvent("v155-englesko", null, "Aurora (Chicago)", "US");
		anEvent("v155-srpsko", null, "Aurora (Čikago)", "US");
		anEvent("v155-druga-drzava", null, "Đurđevo", "HR");

		v155();

		assertThat(events()).containsExactly("v155-staro: 790898|-", "v155-novo: 790898|-",
				"v155-englesko: 4883817|-", "v155-srpsko: 4883817|-", "v155-druga-drzava: -|Đurđevo");
	}

	/* The country is asked in each of the four tables, and so is the new name (review of PR 1117). */
	@Test
	void everyTableTiesTheNewNameOfTheSameCountryAndNoTownOfAnotherCountry() {
		var typed = new TypedTownInEveryTable(db);
		List<Long> same = typed.inEveryTable("Đenovići", "ME");
		List<Long> elsewhere = typed.inEveryTable("Đenovići", "RS");
		List<Long> oldElsewhere = typed.inEveryTable("Ðenovići", "RS");

		v155();

		for (int at = 0; at < TypedTownInEveryTable.TABLES.size(); at++) {
			String table = TypedTownInEveryTable.TABLES.get(at);

			assertThat(typed.standsAs(table, same.get(at))).as(table + " under the new name").isEqualTo("3202096|-");
			assertThat(typed.standsAs(table, elsewhere.get(at))).as(table + " in another country")
					.isEqualTo("-|Đenovići");
			assertThat(typed.standsAs(table, oldElsewhere.get(at))).as(table + " under the old name elsewhere")
					.isEqualTo("-|Ðenovići");
		}
	}

	private String changedAt(String slug) {
		return db.sql("select changed_at::text from btl_event where slug = ?").param(slug).query(String.class)
				.single();
	}

	@Test
	void anEventInARenamedTownIsToldToTheCalendarsAndNoOtherIs() {
		anEvent("v155-u-nakanu", 8_715_035L, null, null);
		anEvent("v155-u-beogradu", 792_680L, null, null);
		String nakano = changedAt("v155-u-nakanu");
		String belgrade = changedAt("v155-u-beogradu");

		v155();

		assertThat(changedAt("v155-u-nakanu")).isNotEqualTo(nakano);
		assertThat(changedAt("v155-u-beogradu")).isEqualTo(belgrade);
	}
}
