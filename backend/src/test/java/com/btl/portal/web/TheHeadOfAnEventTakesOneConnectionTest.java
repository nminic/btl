package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE HEAD OF AN EVENT AND ITS CARD ARE READ OVER ONE CONNECTION AT A TIME, measured on a server that has one.
 *
 * <p>The races of an event were first read while its own row was still being read, which takes a second connection. By itself
 * that is invisible; with sixty requests at once, which is a link going round a group, all ten connections were held by
 * requests waiting for one more, and the whole portal stood for thirty seconds (measured on the packaged server, 27.12.2026).
 * Nothing here is in a transaction, because a transaction gives every statement of a case the same connection and hides it.
 */
@SpringBootTest(properties = {"spring.datasource.hikari.maximum-pool-size=1", "spring.datasource.hikari.connection-timeout=5000",
		"btl.photos.folder=${java.io.tmpdir}/btl-one-connection-test"})
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheHeadOfAnEventTakesOneConnectionTest {

	private static final String SLUG = "jedna-veza-2027";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@BeforeEach
	void anEventWithARace() {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values (?, 'Jedna veza',"
				+ " date '2027-05-05', (select id from place where rank = 1), 'race', false, '', '')").param(SLUG).update();
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
				+ " select id, 'Trka', false, date + later, 'length', 0, 12, 0, 0 from btl_event, generate_series(0, 1) later"
				+ " where slug = ?").param(SLUG).update();
	}

	/** The mark, the members and the counted races of these two are read with their own row, and have to stay so. */
	@BeforeEach
	void aTeamAndALeague() {
		db.sql("insert into team (slug, name, bio, link, city, country_id, first_season) values (?, 'Jedna veza', '', '', 'Niš',"
				+ " (select id from country where code = 'RS'), 2027)").param(SLUG).update();
		db.sql("insert into league (slug, name, season, rules, prizes) values (?, 'Jedna veza', 2027, '', '')").param(SLUG).update();
	}

	@AfterEach
	void gone() {
		db.sql("delete from team where slug = ?").param(SLUG).update();
		db.sql("delete from league where slug = ?").param(SLUG).update();
		db.sql("delete from race where event_id = (select id from btl_event where slug = ?)").param(SLUG).update();
		db.sql("delete from btl_event where slug = ?").param(SLUG).update();
	}

	@Test
	void theHeadAndTheCardAreAnsweredByAServerWithOneConnection() throws Exception {
		String block = http.perform(get("/api/previews/page/sr").param("address", "/sr/kalendar/" + SLUG)).andReturn().getResponse()
				.getContentAsString();
		Matcher card = Pattern.compile("(/api/cards/event/[^\"]*)\"").matcher(block);

		/* The second of the two days is a day of a race alone, so this says the races were read and not only the event. */
		assertThat(block).contains("5. i 6. maj 2027.");
		assertThat(card.find()).isTrue();
		assertThat(http.perform(get(card.group(1))).andReturn().getResponse().getStatus()).isEqualTo(200);
	}

	@ParameterizedTest
	@ValueSource(strings = {"tim", "liga"})
	void soAreTheOnesOfATeamAndOfALeague(String page) throws Exception {
		String block = http.perform(get("/api/previews/page/sr").param("address", "/sr/" + page + "/" + SLUG)).andReturn()
				.getResponse().getContentAsString();
		Matcher card = Pattern.compile("(/api/cards/(team|league)/[^\"]*)\"").matcher(block);

		assertThat(card.find()).isTrue();
		assertThat(http.perform(get(card.group(1))).andReturn().getResponse().getStatus()).isEqualTo(200);
	}
}
