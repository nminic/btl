package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/** V135 RUN OVER A ROW THAT ALREADY STANDS: what V134 wrote of an event that was deleted and then put back. */
class AnEventPutBackIsDeletedAgainTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	@Test
	void theRowOfTheFirstDeletionGivesWayToTheSecond() {
		Matcher asItWas = Pattern.compile("(?s)create function an_event_deleted_is_told_to_the_calendars\\(\\).*?"
				+ "\\$body\\$;").matcher(migrationSql("134"));

		assertThat(asItWas.find()).isTrue();
		jdbc.execute(asItWas.group().replaceFirst("create function", "create or replace function"));

		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
				+ " ('vracen', 'Vraćen', date '2027-05-02', (select id from place where rank = 1), 'race', false, '', '')")
				.update();
		db.sql("create temp table saved on commit drop as select * from btl_event where slug = 'vracen'").update();
		db.sql("delete from btl_event where slug = 'vracen'").update();
		db.sql("insert into btl_event select * from saved").update();

		jdbc.execute(migrationSql("135"));
		db.sql("update btl_event set name = 'Drugi put' where slug = 'vracen'").update();

		assertThat(db.sql("delete from btl_event where slug = 'vracen'").update()).isOne();
		assertThat(db.sql("select name from calendar_cancelled where event_id = (select id from saved)")
				.query(String.class).list()).containsExactly("Drugi put");
	}
}
