package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.config.ScheduledTaskHolder;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE TASK THE SCHEDULER HOLDS DRAWS THE MAPS, on a thread of its own and one at a time; the shape and the closed context
 * are those of {@link TheScheduledPassTranslatesTest}, which says why.
 */
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class TheScheduledPassDrawsMapsTest {

	private static final AGroundOfItsOwn SERVICE = new AGroundOfItsOwn();

	@TempDir
	private static Path folder;

	@DynamicPropertySource
	static void aGroundOnThisMachine(DynamicPropertyRegistry settings) {
		settings.add("btl.maps.overpass", SERVICE::overpass);
		settings.add("btl.maps.tiles", SERVICE::terrain);
		settings.add("btl.maps.folder", () -> folder.resolve("answers").toString());
		settings.add("btl.photos.folder", () -> folder.resolve("photos").toString());
		settings.add("btl.maps.first-run-in-minutes", () -> "100000");
	}

	@AfterAll
	static void theServiceGoes() {
		SERVICE.close();
	}

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectProvider<ScheduledTaskHolder> schedulers;

	@AfterEach
	void nothingIsLeftBehind() {
		db.sql("delete from btl_event where slug = 'karta-po-satu'").update();
	}

	@Test
	void theTaskDrawsWhatWaitsAndIsNotWaitedFor() throws Exception {
		long event = db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
				+ " link) values ('karta-po-satu', 'Karta', date '2027-05-01', (select id from place where rank = 1), null, null,"
				+ " 'race', false, '', '') returning id").query(Long.class).single();
		db.sql("with a_race as (insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m) values (?, 'Trka', false, date '2027-05-01', 'length', 0, 2, 0, 0) returning id)"
				+ " insert into course (race_id, file_name, original, for_a_watch, added_at, length_m, ascent_m, descent_m,"
				+ " apart_m, line_lat, line_lon, line_ele, line_along) select id, 'a.gpx', '\\x01', '\\x01',"
				+ " now() - interval '1 hour', 2000, 0, 0, 0, '{4630000,4631000}', '{1860000,1862000}', '{100,100}', '{0,2000}'"
				+ " from a_race").param(event).update();
		CountDownLatch asked = new CountDownLatch(1);
		CountDownLatch mayAnswer = new CountDownLatch(1);
		SERVICE.groundIs(exchange -> {
			asked.countDown();
			letGo(mayAnswer);
			AGroundOfItsOwn.answer(exchange, 200, com.btl.portal.domain.course.Grounds.real());
		});
		Runnable task = schedulers.stream().flatMap(each -> each.getScheduledTasks().stream())
				.map(each -> each.getTask().getRunnable())
				.filter(each -> each.toString().equals(CourseMapsAreDrawn.class.getName() + ".pass"))
				.findFirst().orElseThrow();

		task.run();
		assertThat(asked.await(10, TimeUnit.SECONDS)).as("the ground is asked for").isTrue();
		/* back here while the service has not answered; and a second one lets the first go on alone */
		task.run();
		assertThat(pictures(event)).isZero();
		mayAnswer.countDown();

		for (int tries = 0; tries < 200 && pictures(event) < 2; tries++) {
			Thread.sleep(50);
		}

		assertThat(pictures(event)).isEqualTo(2);
		assertThat(SERVICE.questions).hasSize(1);
	}

	private static void letGo(CountDownLatch latch) {
		try {
			latch.await(10, TimeUnit.SECONDS);
		}
		catch (InterruptedException stopped) {
			Thread.currentThread().interrupt();
		}
	}

	private int pictures(long event) {
		return db.sql("select count(*) from event_map_picture where event_id = ?").param(event).query(Integer.class).single();
	}
}
