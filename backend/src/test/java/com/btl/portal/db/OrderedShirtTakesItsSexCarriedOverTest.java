package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V160 OVER SHIRTS THAT WERE ALREADY ORDERED (the repository's {@code CLAUDE.md}, section 11): what the migration made is
 * undone, a man and a woman each have a shirt, the woman one of two seasons, and each takes the sex of its own member.
 */
class OrderedShirtTakesItsSexCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	@Test
	void aShirtAlreadyOrderedTakesTheSexOfItsMember() {
		jdbc.execute("drop table shirt_file");
		jdbc.execute("alter table member_shirt drop column gender cascade");

		for (String sex : new String[] {"M", "F"}) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
							+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
							+ " shirt_size, health_statement_at) values ('00997' || ascii(?) % 10, 'Zatecen', 'Probni', ?,"
							+ " date '1990-01-01', (select id from place where rank = 1), 2027, substr(md5(?), 1, 16), '',"
							+ " false, 'none', 'Otac', 'Ulica 1', 'M', now())")
					.params(sex, sex, sex).update();
		}

		db.sql("insert into member_shirt (competitor_id, season, size, ordered_at, ordered_by_name)"
				+ " select id, 2027, 'S', now(), 'Ana' from competitor where last_name = 'Probni' union all"
				+ " select id, 2028, 'L', now(), 'Ana' from competitor where last_name = 'Probni' and gender = 'F'").update();

		jdbc.execute(migrationSql("160"));

		assertThat(db.sql("select c.gender || ' ' || m.season || ' ' || m.size || ' ' || m.gender from member_shirt m"
						+ " join competitor c on c.id = m.competitor_id order by c.gender, m.season").query(String.class).list())
				.containsExactly("F 2027 S F", "F 2028 L F", "M 2027 S M");
		assertThat(db.sql("select count(*) from shirt_file").query(Long.class).single()).isZero();
	}
}
