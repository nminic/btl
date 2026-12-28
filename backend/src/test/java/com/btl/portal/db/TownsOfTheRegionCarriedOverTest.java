package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V154 DOES TO THE TOWNS AND TO THE ROWS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>The names the codebook had before are put back, as production held them on 28.12.2026, rows are written in those
 * towns, and then THE MIGRATION ITSELF is executed.
 */
class TownsOfTheRegionCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	/** The owner's list: the mark, the name and English name before, the name and English name after. */
	record Town(long mark, String was, String wasEnglish, String becomes, String english) {
	}

	private static final List<Town> TOWNS = List.of(
			new Town(3190101L, "Srijemski Karlovci", "Sremski Karlovci", "Sremski Karlovci", null),
			new Town(3190104L, "Srijemska Kamenica", "Sremska Kamenica", "Sremska Kamenica", null),
			new Town(3190102L, "Srijemska Rača", "Sremska Rača", "Sremska Rača", null),
			new Town(791483L, "Ðinovce", "Gjinoc", "Đinovce", null),
			new Town(791043L, "Drenovac (Deçan)", "Dranoc", "Drenovac (Dečani)", null),
			new Town(3199394L, "Herceg-Novi", "Herceg Novi", "Herceg Novi", null),
			new Town(787624L, "Općina Novaci", "Novaci", "Novaci", null),
			new Town(3197983L, "Općina Kobarid", "Kobarid", "Kobarid", null),
			new Town(3197943L, "Općina Kočevje", "Kočevje", "Kočevje", null),
			new Town(8358613L, "Općina Kostel", "Kostel", "Kostel", null),
			new Town(3196425L, "Općina Litija", "Litija", "Litija", null),
			new Town(3190712L, "Općina Škofljica", "Škofljica", "Škofljica", null),
			new Town(3188128L, "Općina Velike Lašče", "Velike Lašče", "Velike Lašče", null),
			new Town(261414L, "Kallithéa (Atena)", null, "Kalitea (Atina)", "Kallithéa (Athens)"),
			new Town(5125771L, "Manhattan (New York City)", null, "Menhetn (Njujork)", "Manhattan (New York City)"),
			new Town(5112540L, "Chinatown (New York City)", null, "Chinatown (Njujork)", "Chinatown (New York City)"),
			new Town(5101798L, "Newark (New York City)", null, "Newark (Njujork)", "Newark (New York City)"),
			new Town(5352423L, "Glendale (Los Angeles)", null, "Glendale (Los Anđeles)", "Glendale (Los Angeles)"),
			new Town(5367929L, "Long Beach (Los Angeles)", null, "Long Beach (Los Anđeles)", "Long Beach (Los Angeles)"));

	@BeforeEach
	void theTownsAreCalledAsTheyWere() {
		for (Town town : TOWNS) {
			assertThat(jdbc.update("update place set name = ?, english_name = ? where geonames_id = ?", town.was(),
					town.wasEnglish(), town.mark())).isOne();
		}

		jdbc.update("delete from typed_town_position where name = 'Glavica'");
	}

	private String called(long mark) {
		return db.sql("select name || '|' || coalesce(english_name, '-') from place where geonames_id = ?")
				.param(mark).query(String.class).single();
	}

	private List<String> everyTown() {
		return db.sql("select geonames_id || '|' || name || '|' || coalesce(english_name, '-') || '|' || country_id"
				+ " || '|' || rank from place order by id").query(String.class).list();
	}

	private long countryOf(String code) {
		return db.sql("select id from country where code = ?").param(code).query(Long.class).single();
	}

	private void v154() {
		jdbc.execute(migrationSql("154"));
	}

	@Test
	void everyTownOfTheListIsCalledRightAndNoOtherTownMoves() {
		List<String> was = everyTown();

		v154();

		for (Town town : TOWNS) {
			assertThat(called(town.mark())).as(town.was())
					.isEqualTo(town.becomes() + "|" + (town.english() == null ? "-" : town.english()));
		}

		List<String> now = everyTown();
		assertThat(now).hasSameSizeAs(was);
		assertThat(now.stream().filter(one -> !was.contains(one))).hasSize(19);
	}

	@Test
	void aTownTheDatabaseDoesNotHoldIsSkipped() {
		jdbc.update("delete from place where geonames_id = 3190101");

		v154();

		assertThat(called(3190104L)).isEqualTo("Sremska Kamenica|-");
		assertThat(db.sql("select count(*) from place where geonames_id = 3190101").query(Integer.class).single())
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
				+ " from btl_event e left join place p on p.id = e.place_id where e.slug like 'v154-%' order by e.id")
				.query(String.class).list();
	}

	@Test
	void aTypedTownOfTheListWithTheSameCountryIsTiedUnderTheOldNameOrANewOne() {
		anEvent("v154-staro", null, " srijemski karlovci ", "RS");
		anEvent("v154-novo", null, "Novaci", "MK");
		anEvent("v154-englesko", null, "Manhattan (New York City)", "US");
		anEvent("v154-srpsko", null, "Menhetn (Njujork)", "US");
		anEvent("v154-druga-drzava", null, "Novaci", "RO");
		/* The one English name that is not the old name of its town. */
		anEvent("v154-atina", null, "Kallithéa (Athens)", "GR");

		v154();

		assertThat(events()).containsExactly("v154-staro: 3190101|-", "v154-novo: 787624|-",
				"v154-englesko: 5125771|-", "v154-srpsko: 5125771|-", "v154-druga-drzava: -|Novaci", "v154-atina: 261414|-");
	}

	@Test
	void everyTableThatTakesATypedTownIsTied() {
		long member = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, city, country_id, first_season, referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values ('001001', 'Probni', 'Clan', 'M', date '1982-02-02', null, 'Općina Kostel', ?, 2027,"
						+ " '00112233445566a1', null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(countryOf("SI")).query(Long.class).single();
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, first_season, admin_id)"
						+ " values ('tim', 'Tim', '', '', null, 'Herceg-Novi', ?, 2027, null)")
				.param(countryOf("ME")).update();
		db.sql("insert into team_proposal (competitor_id, team_id, name, bio, link, place_id, city, country_id,"
						+ " logo_id) values (?, null, 'Predlog', '', '', null, 'Općina Litija', ?, null)")
				.params(member, countryOf("SI")).update();
		db.sql("insert into result_submission (competitor_id, race_date, race_name, race_kind, event_kind, place_id,"
						+ " city, country_id, distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " values (?, date '2027-06-06', 'Trka', 'free', 'race', null, 'Kallithéa (Atena)', ?, 10.00,"
						+ " 100, 100, 3600, '', '')")
				.params(member, countryOf("GR")).update();

		v154();

		for (var expected : List.of("competitor 8358613", "team 3199394", "team_proposal 3196425",
				"result_submission 261414")) {
			String[] one = expected.split(" ");
			assertThat(db.sql("select coalesce(p.geonames_id::text, '-') || '|' || coalesce(row.city, '-') from "
							+ one[0] + " row left join place p on p.id = row.place_id order by row.id desc limit 1")
					.query(String.class).single()).as(one[0]).isEqualTo(one[1] + "|-");
		}
	}

	/* The country is asked in each of the four tables, and so is the new name (review of PR 1117). */
	@Test
	void everyTableTiesTheNewNameOfTheSameCountryAndNoTownOfAnotherCountry() {
		var typed = new TypedTownInEveryTable(db);
		List<Long> same = typed.inEveryTable("Novaci", "MK");
		List<Long> elsewhere = typed.inEveryTable("Novaci", "RO");
		List<Long> oldElsewhere = typed.inEveryTable("Općina Novaci", "RO");

		v154();

		for (int at = 0; at < TypedTownInEveryTable.TABLES.size(); at++) {
			String table = TypedTownInEveryTable.TABLES.get(at);

			assertThat(typed.standsAs(table, same.get(at))).as(table + " under the new name").isEqualTo("787624|-");
			assertThat(typed.standsAs(table, elsewhere.get(at))).as(table + " in another country")
					.isEqualTo("-|Novaci");
			assertThat(typed.standsAs(table, oldElsewhere.get(at))).as(table + " under the old name elsewhere")
					.isEqualTo("-|Općina Novaci");
		}
	}

	private String changedAt(String slug) {
		return db.sql("select changed_at::text from btl_event where slug = ?").param(slug).query(String.class)
				.single();
	}

	@Test
	void anEventInARenamedTownIsToldToTheCalendarsAndNoOtherIs() {
		anEvent("v154-u-kobaridu", 3197983L, null, null);
		anEvent("v154-u-beogradu", 792_680L, null, null);
		String kobarid = changedAt("v154-u-kobaridu");
		String belgrade = changedAt("v154-u-beogradu");

		v154();

		assertThat(changedAt("v154-u-kobaridu")).isNotEqualTo(kobarid);
		assertThat(changedAt("v154-u-beogradu")).isEqualTo(belgrade);
	}

	private List<String> glavica() {
		return db.sql("select c.code || '|' || coalesce(t.geonames_id::text, '-') || '|' || t.latitude || '|'"
				+ " || t.longitude from typed_town_position t join country c on c.id = t.country_id"
				+ " where t.name = 'Glavica'").query(String.class).list();
	}

	@Test
	void glavicaStandsOnFruskaGoraAsTheOwnerApproved() {
		v154();

		assertThat(glavica()).containsExactly("RS|-|45.1565|19.7094");
	}

	@Test
	void aPositionGlavicaAlreadyHasIsKept() {
		db.sql("insert into typed_town_position (country_id, name, latitude, longitude) values (?, 'Glavica', 44, 20)")
				.param(countryOf("RS")).update();

		v154();

		assertThat(glavica()).containsExactly("RS|-|44.0000|20.0000");
	}
}
