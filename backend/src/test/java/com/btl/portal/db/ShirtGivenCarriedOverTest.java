package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V140 OVER MEMBERS WHO ALREADY STAND (the repository's {@code CLAUDE.md}, section 11): a member with a season, one with
 * none and one who has only raced. The migration leaves every row as it is, says of nobody that he was given a shirt, and
 * a shirt can then be given to a member who was there before it. The undoing is one {@code drop table}.
 */
class ShirtGivenCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private List<Map<String, Object>> everybody() {
		return jdbc.queryForList("select * from competitor order by id");
	}

	@Test
	void theMigrationRunsOverMembersAndSaysOfNobodyThatHeHasAShirt() {
		jdbc.execute("drop table shirt_given cascade");

		for (String number : new String[] {"009951", "009952", null}) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
							+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
							+ " shirt_size, health_statement_at) values (?, 'Zatecen', 'Probni', 'M', date '1990-01-01',"
							+ " (select id from place where rank = 1), 2027, substr(md5(coalesce(?, 'bez')), 1, 16), '',"
							+ " false, 'none', 'Otac', 'Ulica 1', 'XXXL', now())")
					.param(number).param(number).update();
		}

		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at) values"
				+ " ((select id from competitor where member_number = '009951'), 2027, 'feeExempt', 'Probni', now())").update();
		List<Map<String, Object>> before = everybody();

		jdbc.execute(migrationSql("140"));

		assertThat(everybody()).hasSizeGreaterThanOrEqualTo(3).isEqualTo(before);
		assertThat(db.sql("select count(*) from shirt_given").query(Long.class).single()).isZero();
		assertThat(db.sql("insert into shirt_given (competitor_id, season, size, given_at, given_by_name)"
				+ " select id, 2027, shirt_size, now(), 'Probni' from competitor where member_number = '009951'").update()).isOne();
	}
}
