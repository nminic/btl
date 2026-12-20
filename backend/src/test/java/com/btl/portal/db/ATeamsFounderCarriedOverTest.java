package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V124 OVER THE TEAMS PRODUCTION HOLDS, its founder and the mark of a seat the turn filled (the repository's {@code CLAUDE.md}, section 11). Measured read only on the
 * production database of 20.12.2026: four teams, every one seated, and for every one the seat and the first
 * membership row name the same member.
 *
 * <p>V124 adds a column, a key and an index, so the undoing is one {@code drop column ... cascade}; the rows are
 * written as the real database could hold them, and the migration itself runs, asked of Flyway
 * ({@link #migrationSql}).
 *
 * <p><b>The axes</b>, one team each, written in an order that is not the answer: the seat and the first membership
 * row agree (production's every team); the administration chose somebody else into the seat (the first row is the
 * founder and the seat is not); the seat emptied when its member left and his row is still there, ended; the first
 * row is gone and the seat is all that is left of him; and a team with neither, which names nobody.
 */
class ATeamsFounderCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private long competitor(String number) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Clan', 'M', date '1982-02-02', " + A_TOWN + ", null,"
						+ " null, 2027, ?, null, '', false, 'none', 'Otac', 'Ulica 1',"
						+ " 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, "00112233445566" + number.substring(4)).query(Long.class).single();
	}

	private long team(String slug, Long seat) {
		return db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, first_season, admin_id)"
						+ " values (?, ?, '', '', " + A_TOWN + ", null, null, 2027, ?) returning id")
				.params(slug, slug, seat).query(Long.class).single();
	}

	private void in(long member, long team, Integer to) {
		db.sql("insert into team_membership (competitor_id, team_id, season_from, season_to, left_reason)"
						+ " values (?, ?, 2027, ?, ?)")
				.params(member, team, to, to == null ? null : "Otisao").update();
	}

	private List<String> founders() {
		return db.sql("select t.slug || ' ' || coalesce(c.member_number, '-') from team t"
						+ " left join competitor c on c.id = t.founder_id order by t.slug")
				.query(String.class).list();
	}

	@Test
	void theFounderIsTheFirstMembershipRowAndTheSeatWhereThatIsGone() {
		jdbc.execute("alter table team drop column founder_id cascade");
		jdbc.execute("alter table team drop column admin_named_by_the_turn cascade");

		long a = competitor("009201");
		long b = competitor("009202");
		long c = competitor("009203");
		long d = competitor("009204");
		long e = competitor("009205");
		long f = competitor("009206");
		long g = competitor("009207");

		/* THE ADMINISTRATION CHOSE ANOTHER: the founder's row was written first, the seat names the second. */
		long chosen = team("b-izabran", null);
		in(b, chosen, null);
		in(c, chosen, null);
		db.sql("update team set admin_id = ? where id = ?").params(c, chosen).update();

		/* PRODUCTION'S EVERY TEAM: the seat and the first row agree. */
		long agree = team("a-slaze-se", a);
		in(a, agree, null);
		in(d, agree, null);

		/* THE SEAT EMPTIED WHEN HE LEFT, and his ended row is still the first. */
		long emptied = team("c-ispraznjeno", null);
		in(e, emptied, 2027);
		in(f, emptied, null);

		/* HIS ROW IS GONE, and the seat is what is left of him. */
		team("d-samo-sediste", g);

		/* NOBODY AT ALL. */
		team("e-niko", null);

		assertThat(db.sql("select count(*) from information_schema.columns where table_name = 'team'"
				+ " and column_name = 'founder_id'").query(Long.class).single())
				.as("the column V124 adds is still there, so the migration below has nothing to add").isZero();

		jdbc.execute(migrationSql("124"));

		assertThat(founders()).containsExactly("a-slaze-se 009201", "b-izabran 009202", "c-ispraznjeno 009205",
				"d-samo-sediste 009207", "e-niko -");
		assertThat(db.sql("select count(*) from team where admin_named_by_the_turn").query(Long.class).single())
				.as("a seat that stood before the job of 1 January ever ran reads as filled by it").isZero();
	}
}
