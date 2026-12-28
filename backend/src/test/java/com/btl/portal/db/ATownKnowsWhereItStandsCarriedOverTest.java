package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.postgresql.PGConnection;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.IOException;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHERE THE TOWNS STAND AFTER V153, AND WHAT IT DOES TO THE EVENTS THAT ALREADY STAND (CLAUDE.md, section 11).
 *
 * <p>What V153 made is taken away, events are written with towns typed by hand as production holds them, and then
 * THE MIGRATION ITSELF is executed.
 */
class ATownKnowsWhereItStandsCarriedOverTest extends DatabaseTest {

	private static final String START_OF_THE_ROWS = " from stdin;\n";

	private static final String END_OF_THE_ROWS = "\n\\.\n";

	@Autowired
	JdbcTemplate jdbc;

	private void whatV153MadeIsTakenAway() {
		jdbc.execute("alter table place drop column latitude cascade, drop column longitude cascade");
		jdbc.execute("drop table typed_town_position");
	}

	/** The rows of a COPY go to the server by a road of their own, which Flyway takes and a statement does not. */
	private void v153() {
		String sql = migrationSql("153").replace("\r\n", "\n");
		int from = sql.indexOf(START_OF_THE_ROWS) + START_OF_THE_ROWS.length();
		int to = sql.indexOf(END_OF_THE_ROWS, from);
		String copy = sql.substring(sql.lastIndexOf("\ncopy ", from) + 1, from).replace(";\n", "");

		jdbc.execute(sql.substring(0, sql.lastIndexOf("\ncopy ", from)));
		jdbc.execute((ConnectionCallback<Long>) connection -> {
			try {
				return connection.unwrap(PGConnection.class).getCopyAPI()
						.copyIn(copy, new StringReader(sql.substring(from, to + 1)));
			} catch (IOException broken) {
				throw new UncheckedIOException(broken);
			}
		});
		jdbc.execute(sql.substring(to + END_OF_THE_ROWS.length()));
	}

	private void anEvent(String slug, Long geonames, String city, String country) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, date '2027-05-01', (select id from place where geonames_id = ?), ?,"
						+ " (select id from country where code = ?), 'race', false, '', '')")
				.params(slug, slug, geonames, city, country).update();
	}

	/** Each event as "slug: the mark of its town|its typed town|the country beside it". */
	private List<String> events() {
		return db.sql("select e.slug || ': ' || coalesce(p.geonames_id::text, '-') || '|' || coalesce(e.city, '-') || '|'"
						+ " || coalesce(c.code, '-') from btl_event e left join place p on p.id = e.place_id"
						+ " left join country c on c.id = e.country_id where e.slug like 'v153-%' order by e.id")
				.query(String.class).list();
	}

	@Test
	void anEventIsTiedToTheTownOfItsOwnCountryAndEveryOtherRowStaysAsItWasWritten() {
		whatV153MadeIsTakenAway();
		anEvent("v153-u-nisu", null, "Niš", "RS");
		anEvent("v153-nis-u-madjarskoj", null, "Niš", "HU");
		anEvent("v153-planina", null, "Kopaonik", "RS");
		anEvent("v153-iz-sifarnika", 792_680L, null, null);

		v153();

		assertThat(events()).containsExactly("v153-u-nisu: 787657|-|-", "v153-nis-u-madjarskoj: -|Niš|HU",
				"v153-planina: -|Kopaonik|RS", "v153-iz-sifarnika: 792680|-|-");
		assertThat(theTownsAtTheEdges()).as("the same towns stand where Flyway put them").hasSize(5);
	}

	@Test
	void everyTownStandsWhereItDoesAndNotOneMoreIsWithoutAPosition() {
		assertThat(theTownsAtTheEdges()).containsExactly(
				/* north and west, south and east, south and west */
				"2643743 51.5085 -0.1257", "2147714 -33.8679 151.2073", "3435910 -34.6132 -58.3772",
				"792680 44.8040 20.4651", "787657 43.3247 21.9033");
		assertThat(db.sql("select count(*) from place where latitude is null").query(Integer.class).single())
				.as("the towns GeoNames no longer publishes. A delta that adds towns to the codebook has to bring their "
						+ "positions: tools/generate_place_positions.py says where they are read from")
				.isEqualTo(21);
	}

	/** Every town typed for want of one in the codebook lies in its own country: near a town of that country. */
	@Test
	void everyTypedTownStandsInItsOwnCountryAndIsNoTownOfTheCodebook() {
		assertThat(db.sql("select count(*) from typed_town_position").query(Integer.class).single()).as("the 75 of V153, Glavica of V154 and Jahorina of V157")
				.isEqualTo(77);
		assertThat(db.sql("select t.name from typed_town_position t where not exists (select 1 from place p"
						+ " where p.country_id = t.country_id and abs(p.latitude - t.latitude) < 0.4"
						+ " and abs(p.longitude - t.longitude) < 0.5)").query(String.class).list()).isEmpty();
		assertThat(db.sql("select t.name from typed_town_position t join place p"
						+ " on p.geonames_id = t.geonames_id or (p.country_id = t.country_id and p.name = t.name)")
				.query(String.class).list())
				.as("a town the codebook has is not typed: the event is tied to it").isEmpty();
	}

	/** The names several places of one country share, each at the one the event itself proves. */
	@Test
	void aNameSharedByNamesakesStandsAtTheOneItsRacesProve() {
		assertThat(db.sql("select name || ' ' || latitude || ' ' || longitude from typed_town_position"
						+ " where name in ('Kula', 'Topola', 'Takovo', 'Jelašnica', 'Lipovac', 'Hofstade', 'Bilka')"
						+ " order by geonames_id").query(String.class).list())
				.containsExactly("Topola 44.2542 20.6825", "Takovo 44.0428 20.3875", "Lipovac 43.5516 21.8121",
						"Jelašnica 43.2897 22.0514", "Hofstade 50.9913 4.4923", "Kula 45.6089 19.5264",
						"Bilka 41.4266 25.4444");
	}

	private List<String> theTownsAtTheEdges() {
		return db.sql("select geonames_id || ' ' || latitude || ' ' || longitude from place"
						+ " where geonames_id in (3435910, 2643743, 2147714, 792680, 787657) order by rank")
				.query(String.class).list();
	}
}
