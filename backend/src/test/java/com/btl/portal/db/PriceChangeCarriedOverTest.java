package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V130 OVER A PRICE LIST AN ADMINISTRATOR HAS ALREADY CHANGED (the repository's {@code CLAUDE.md}, section 11).
 *
 * <p>The migration reads nothing back: when a price that stands was changed, and by whom, was never kept. So it runs over
 * rows whose amounts and names no migration wrote and which payments point at, leaves them as they are and the history
 * empty, and a change can then be remembered over one of them. The undoing is one {@code drop table}.
 */
class PriceChangeCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private List<Map<String, Object>> theList() {
		return jdbc.queryForList("select * from price_row order by sort_order");
	}

	@Test
	void theMigrationRunsOverChangedPricesAndInventsNoHistoryForThem() {
		jdbc.execute("drop table price_change cascade");
		db.sql("update price_row set label = 'Naziv iz portala', eur = 43, rsd = 5111 where key = 'late'").update();
		db.sql("update price_row set eur = 0 where kind = 'fee'").update();
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, first_season,"
				+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size, health_statement_at)"
				+ " values ('009998', 'Zatecen', 'Probni', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
				+ " '00000000000009f8', '', false, 'none', 'Otac', 'Ulica 1', 'M', now())").update();
		db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method, state)"
				+ " values ((select id from competitor where member_number = '009998'), 2027,"
				+ " (select id from price_row where key = 'late'), 5000, 'RSD', 0, 'ips', 'awaited')").update();
		List<Map<String, Object>> before = theList();

		jdbc.execute(migrationSql("130"));

		assertThat(theList()).isEqualTo(before);
		assertThat(db.sql("select count(*) from price_change").query(Long.class).single()).isZero();
		assertThat(db.sql("insert into price_change (price_row_id, changed_at, changed_by_name, label_before, label_after,"
				+ " eur_before, eur_after, rsd_before, rsd_after) select id, now(), 'Probni Probic', label, label, eur, 44, rsd,"
				+ " rsd from price_row where key = 'late'").update()).isOne();
	}
}
