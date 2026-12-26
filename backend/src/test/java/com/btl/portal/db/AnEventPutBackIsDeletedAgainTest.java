package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/** V135 RUN OVER ROWS THAT ALREADY STAND: what V134 wrote of an event that was deleted and then put back. */
class AnEventPutBackIsDeletedAgainTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	@Test
	void theRowOfTheFirstDeletionGivesWayToTheSecond() {
		Matcher asItWas = Pattern.compile("(?s)create function an_event_deleted_is_told_to_the_calendars\\(\\).*?"
				+ "\\$body\\$;").matcher(migrationSql("134"));

		assertThat(asItWas.find()).isTrue();
		jdbc.execute("drop function an_event_put_back_is_no_longer_told_as_gone() cascade");
		jdbc.execute(asItWas.group().replaceFirst("create function", "create or replace function"));

		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
				+ " ('vracen', 'Vraćen', date '2027-05-02', (select id from place where rank = 1), 'race', false, '', '')")
				.update();
		db.sql("create temp table saved on commit drop as select * from btl_event where slug = 'vracen'").update();
		db.sql("delete from btl_event where slug = 'vracen'").update();
		db.sql("insert into btl_event select * from saved").update();

		jdbc.execute(migrationSql("135"));
		assertThat(db.sql("select name from calendar_cancelled where event_id = (select id from saved)")
				.query(String.class).list()).as("a row that stood is not the migration's to take").containsExactly("Vraćen");
		db.sql("update btl_event set name = 'Drugi put' where slug = 'vracen'").update();

		assertThat(db.sql("delete from btl_event where slug = 'vracen'").update()).isOne();
		assertThat(db.sql("select name from calendar_cancelled where event_id = (select id from saved)")
				.query(String.class).list()).containsExactly("Drugi put");
	}

	/** Every row of the event that is put back goes, the whole calendar's and each member's, and no other event's. */
	@Test
	void anEventPutBackIsNoLongerToldAsGone() {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
				+ " ('vracen', 'Vraćen', date '2027-05-02', (select id from place where rank = 1), 'race', false, '', '')")
				.update();
		long back = db.sql("select id from btl_event where slug = 'vracen'").query(Long.class).single();
		long other = back + 1000;
		db.sql("create temp table saved on commit drop as select * from btl_event where slug = 'vracen'").update();
		db.sql("delete from btl_event where id = ?").param(back).update();
		db.sql("insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)"
				+ " select e, who, 'Trag', date '2027-05-02', date '2027-05-02', now() from (values (cast(? as bigint))"
				+ ", (cast(? as bigint))) events (e), (values (999999)) members (who)").params(back, other).update();
		db.sql("insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)"
				+ " values (?, null, 'Trag', date '2027-05-02', date '2027-05-02', now())").param(other).update();

		db.sql("insert into btl_event select * from saved").update();

		assertThat(db.sql("select event_id from calendar_cancelled where event_id in (?, ?) order by competitor_id")
				.params(back, other).query(Long.class).list()).containsExactly(other, other);
	}
}
