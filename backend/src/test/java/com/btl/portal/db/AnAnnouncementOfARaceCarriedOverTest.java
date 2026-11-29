package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V119 DOES TO THE ANNOUNCEMENTS THAT ARE THERE, run against a real database.
 *
 * <p><b>Why this exists.</b> V119 moves {@code attending} from the event to the race and makes
 * {@code race_id} {@code not null}, and a {@code not null} written over rows that cannot all be given a
 * race refuses the migration on a database that holds them. Every other test starts from an empty
 * {@code attending}, so none of them can see that ({@code btl/CLAUDE.md}, section 11). The shape is
 * {@link ResultOnePerRaceCarriedOverTest}'s: take away what the migration adds, write the rows a portal
 * really holds, and run THE MIGRATION ITSELF over them ({@link DatabaseTest#migrationSql}). Everything
 * happens inside the test's transaction and is rolled back.
 *
 * <p><b>WHAT THE REAL TABLE HELD, measured on production on 28.11.2026:</b> twenty rows, of which two on
 * events of a single race still ahead (Valencia, Barcelona) and the rest on events of several races, on
 * events already run, and on an event with no race at all („BTL sredom"). The owner settled every one
 * of them the same day (PDL P6, „Izgled i zatečene najave"): the two are carried to their race, every
 * other one is deleted. The rows below are those shapes, each with its own member so a row carried to
 * the wrong place is a wrong pair and not only a wrong count, and no case names a key: the migration
 * cannot assume one either.
 *
 * <p><b>The undo is proved by behaviour.</b> {@link #whatV119Changes} puts back the event column V7 gave
 * the table and takes away the race column; that it was the whole undo is shown by the old rows going in
 * at all.
 */
class AnAnnouncementOfARaceCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender,"
			+ " birth_date, place_id, city, country_id, first_season,"
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	/** Today in the league's own day, asked of the database the migration runs in. */
	private static final String TODAY = "(now() at time zone 'Europe/Belgrade')::date";

	/** Everything V119 changes, put back the way V7 left it, so it has something to change. */
	private void whatV119Changes() {
		jdbc.execute("alter table attending drop column race_id cascade");
		jdbc.execute("alter table attending add column event_id bigint not null"
				+ " constraint attending_event_fk references btl_event (id) on delete cascade");
		jdbc.execute("alter table attending add constraint attending_said_once unique (event_id, competitor_id)");
	}

	private void competitor(String number, String code) {
		db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, 'Probni', 'Zateceni',"
						+ " 'M', date '1982-02-02', " + A_TOWN + ", null, null, 2027,"
						+ " ?, null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, code).update();
	}

	private void event(String slug, String day) {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, ?, " + day + ", " + A_TOWN + ", 'race', false, '', '')")
				.params(slug, "Zatecen " + slug).update();
	}

	private void race(String eventSlug, String name, String day) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m) values ((select id from btl_event where slug = ?), ?, false, "
						+ day + ", 'length', 0, 42.20, 0, 0)")
				.params(eventSlug, name).update();
	}

	/** An announcement the way V7 kept it, for an event. */
	private void attending(String eventSlug, String number) {
		db.sql("insert into attending (event_id, competitor_id) values ((select id from btl_event where"
						+ " slug = ?), (select id from competitor where member_number = ?))")
				.params(eventSlug, number).update();
	}

	/**
	 * EVERY SHAPE THE TABLE HELD ON 28.11.2026, and one member for each where the outcome differs.
	 *
	 * <ul>
	 * <li>{@code 001401} and {@code 001402} on an event of ONE race far ahead: both carried, so one race
	 * holds two members;
	 * <li>{@code 001403} on an event of one race run TODAY: carried, because a race run today is still
	 * ahead (PDL, 07.11.2026, „Događaj zakazan za danas takođe „još predstoji”");
	 * <li>{@code 001404} on an event of one race long past: deleted;
	 * <li>{@code 001405} on an event of TWO races ahead: deleted, the owner's „Brisati, najaviću se
	 * ponovo", and not carried to either race;
	 * <li>{@code 001406} on an event with no race at all: deleted.
	 * </ul>
	 */
	@BeforeEach
	void theAnnouncementsAsTheyStoodBeforeV119() {
		whatV119Changes();

		for (String number : List.of("001401", "001402", "001403", "001404", "001405", "001406")) {
			competitor(number, "0011223344559" + number.substring(3));
		}

		event("zatecena-jedna-trka", "date '2099-12-06'");
		race("zatecena-jedna-trka", "Zatecen maraton", "date '2099-12-06'");
		event("zatecena-danas", TODAY);
		race("zatecena-danas", "Zatecena danasnja trka", TODAY);
		event("zatecena-prosla", "date '2000-01-01'");
		race("zatecena-prosla", "Zatecena prosla trka", "date '2000-01-01'");
		event("zatecene-dve-trke", "date '2099-03-15'");
		race("zatecene-dve-trke", "Zatecen polumaraton", "date '2099-03-15'");
		race("zatecene-dve-trke", "Zatecen drugi maraton", "date '2099-03-15'");
		event("zatecen-bez-trke", "date '2099-04-04'");

		attending("zatecena-jedna-trka", "001401");
		attending("zatecena-jedna-trka", "001402");
		attending("zatecena-danas", "001403");
		attending("zatecena-prosla", "001404");
		attending("zatecene-dve-trke", "001405");
		attending("zatecen-bez-trke", "001406");
	}

	private List<String> rows() {
		return db.sql("select c.member_number || ' ' || r.name from attending a"
						+ " join race r on r.id = a.race_id join competitor c on c.id = a.competitor_id"
						+ " order by c.member_number")
				.query(String.class).list();
	}

	/**
	 * THE TWO SHAPES THE OWNER KEPT ARE CARRIED TO THEIR ONE RACE, AND EVERY OTHER ROW GOES.
	 *
	 * <p>The six rows are counted before the migration, so „it kept three" cannot be „only three were
	 * ever written".
	 */
	@Test
	void theRowsOfAnEventOfOneRaceStillAheadAreCarriedAndTheRestGo() {
		assertThat(db.sql("select count(*) from attending").query(Long.class).single())
				.as("the six rows the case is about were not all written")
				.isEqualTo(6L);

		jdbc.execute(migrationSql("119"));

		assertThat(rows()).containsExactly(
				"001401 Zatecen maraton",
				"001402 Zatecen maraton",
				"001403 Zatecena danasnja trka");
	}

	/** AND THE TABLE IS THE RACE'S AFTERWARDS: no event column, a race on every row, and each rule V119 names. */
	@Test
	void theTableNamesTheRaceAndNoLongerTheEvent() {
		jdbc.execute(migrationSql("119"));

		assertThat(db.sql("select string_agg(column_name || ':' || is_nullable, ',' order by column_name)"
						+ " from information_schema.columns where table_schema = current_schema()"
						+ " and table_name = 'attending'").query(String.class).single())
				.isEqualTo("competitor_id:NO,id:NO,race_id:NO");
		assertThat(db.sql("select string_agg(conname, ',' order by conname) from pg_constraint"
						+ " where conrelid = 'attending'::regclass and contype in ('f', 'u')")
				.query(String.class).single())
				.isEqualTo("attending_competitor_fk,attending_race_fk,attending_said_once");
	}
}
