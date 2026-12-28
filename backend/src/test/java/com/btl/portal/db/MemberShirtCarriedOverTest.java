package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V159 OVER SHIRTS THAT WERE ALREADY WRITTEN DOWN (the repository's {@code CLAUDE.md}, section 11): the table V140 made is
 * put back with a shirt of each of two members, one of them written down by an account that has gone since. Each is carried
 * over as ordered and given by one press, in the size, on the day and under the name it had, and nobody else has one.
 */
class MemberShirtCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private void member(String number, String size) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Zatecen', 'Probni', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, substr(md5(?), 1, 16), '', false, 'none', 'Otac',"
						+ " 'Ulica 1', ?, now())")
				.params(number, number, size).update();
	}

	@Test
	void aShirtAlreadyGivenIsOrderedAndGivenByOnePress() {
		jdbc.execute("drop table member_shirt");
		jdbc.execute(migrationSql("140"));

		for (String number : List.of("009961", "009962", "009963")) {
			member(number, "XXXL");
		}

		db.sql("insert into account (first_name, last_name, email, role_id)"
				+ " values ('Zatecen', 'Beleznik', 'zatecene-majice@primer.rs', (select id from role where code = 'moderator'))")
				.update();
		db.sql("insert into shirt_given (competitor_id, season, size, given_at, given_by, given_by_name) values"
				+ " ((select id from competitor where member_number = '009961'), 2027, 'S', '2027-01-05 11:00:00+00',"
				+ " (select id from account where email = 'zatecene-majice@primer.rs'), 'Zatecen Beleznik'),"
				+ " ((select id from competitor where member_number = '009962'), 2028, 'L', '2028-02-06 11:00:00+00',"
				+ " null, 'Bivsi Beleznik')").update();

		jdbc.execute(migrationSql("159"));

		assertThat(db.sql("select c.member_number || ' ' || m.season || ' ' || m.size || ' ' || m.given_by_name || ' '"
						+ " || (m.given_at at time zone 'UTC')::date || ' ' || coalesce(a.email, 'niko')"
						+ " from member_shirt m join competitor c on c.id = m.competitor_id"
						+ " left join account a on a.id = m.given_by order by c.member_number")
				.query(String.class).list())
				.containsExactly("009961 2027 S Zatecen Beleznik 2027-01-05 zatecene-majice@primer.rs",
						"009962 2028 L Bivsi Beleznik 2028-02-06 niko");
		assertThat(db.sql("select count(*) from member_shirt where ordered_at = given_at and ordered_by_name = given_by_name"
				+ " and ordered_by is not distinct from given_by").query(Long.class).single()).isEqualTo(2);
		assertThat(db.sql("select to_regclass('shirt_given') is null").query(Boolean.class).single()).isTrue();
	}
}
