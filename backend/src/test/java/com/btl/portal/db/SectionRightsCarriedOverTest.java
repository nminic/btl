package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT V138 DOES TO THE ACCOUNTS AND THE QUEUE THAT ARE THERE, run against a real database: the shape before it is put
 * back, the rows a real database holds are written, and then the migration itself is executed
 * ({@link DatabaseTest#migrationSql}).
 *
 * <p>Owner, 26.12.2026: „Moderatori treba da imaju pune pristupe gornjim sekcijama, tako da je potrebno da imaju
 * ukupno 7 kolona sa pravima.”
 */
class SectionRightsCarriedOverTest extends DatabaseTest {

	private static final String EARLIER = "2026-10-01";

	private static final String LATER = "2026-11-01";

	private static final List<String> THE_FIVE = List.of("comments", "payments", "profiles", "results", "teams");

	@Autowired
	private JdbcTemplate jdbc;

	/** Twelve rights, and a row of the queue that names the right its own tab was. */
	@BeforeEach
	void theMatrixAsItWasBeforeV138() {
		jdbc.execute("alter table admin_right drop constraint admin_right_scope_known");
		jdbc.execute("alter table admin_right add constraint admin_right_scope_known check (scope in ('entity', 'queue'))");
		THE_FIVE.forEach(queue -> db.sql("insert into admin_right (scope, target) values ('queue', ?)").param(queue)
				.update());
		jdbc.execute("alter table verification drop constraint verification_queue_fk");
		jdbc.execute("alter table verification alter column right_code set expression as ('queue:' || queue)");
		jdbc.execute("alter table verification add constraint verification_queue_fk foreign key (right_code)"
				+ " references admin_right (code) on delete restrict");
	}

	private void moderator(String name) {
		db.sql("insert into account (first_name, last_name, email, role_id) values (?, 'Probic', ?,"
				+ " (select id from role where code = 'moderator'))").params(name, name + "@primer.rs").update();
	}

	private void held(String name, String right, String day) {
		db.sql("insert into account_admin_right (account_id, right_code, granted_at)"
				+ " values ((select id from account where email = ?), ?, timestamptz '" + day + " 10:00:00+00')")
				.params(name + "@primer.rs", right).update();
	}

	/** What he holds, each with the day it was given. */
	private List<String> holds(String name) {
		return db.sql("select g.right_code || ' ' || (g.granted_at at time zone 'UTC')::date from account_admin_right g"
						+ " join account a on a.id = g.account_id where a.email = ? order by g.right_code")
				.param(name + "@primer.rs").query(String.class).list();
	}

	@Test
	void whoeverHeldAQueueHoldsItsSectionOnceAndNobodyHoldsAnythingElse() {
		for (String queue : THE_FIVE) {
			moderator("samo-" + queue);
			held("samo-" + queue, "queue:" + queue, EARLIER);
		}

		moderator("dva-reda-jedne-sekcije");
		held("dva-reda-jedne-sekcije", "queue:profiles", LATER);
		held("dva-reda-jedne-sekcije", "queue:payments", EARLIER);

		moderator("red-i-njegova-sekcija");
		held("red-i-njegova-sekcija", "queue:results", EARLIER);
		held("red-i-njegova-sekcija", "queue:comments", EARLIER);
		held("red-i-njegova-sekcija", "entity:events", LATER);

		moderator("red-i-tudja-sekcija");
		held("red-i-tudja-sekcija", "queue:teams", EARLIER);
		held("red-i-tudja-sekcija", "entity:pages", LATER);

		moderator("sve");
		db.sql("select code from admin_right").query(String.class).list().forEach(right -> held("sve", right, EARLIER));

		moderator("samo-cenovnik");
		held("samo-cenovnik", "entity:pricing", LATER);

		moderator("bez-prava");

		jdbc.execute(migrationSql("138"));

		assertThat(holds("samo-payments")).containsExactly("entity:members " + EARLIER);
		assertThat(holds("samo-profiles")).containsExactly("entity:members " + EARLIER);
		assertThat(holds("samo-results")).containsExactly("entity:events " + EARLIER);
		assertThat(holds("samo-comments")).containsExactly("entity:events " + EARLIER);
		assertThat(holds("samo-teams")).containsExactly("entity:teams " + EARLIER);
		assertThat(holds("dva-reda-jedne-sekcije")).as("one right, given on the earlier of the two days")
				.containsExactly("entity:members " + EARLIER);
		assertThat(holds("red-i-njegova-sekcija")).as("the section he already held keeps its own day")
				.containsExactly("entity:events " + LATER);
		assertThat(holds("red-i-tudja-sekcija")).containsExactly("entity:pages " + LATER, "entity:teams " + EARLIER);
		assertThat(holds("sve")).containsExactly("entity:events " + EARLIER, "entity:leagues " + EARLIER,
				"entity:members " + EARLIER, "entity:pages " + EARLIER, "entity:pricing " + EARLIER,
				"entity:sponsors " + EARLIER, "entity:teams " + EARLIER);
		assertThat(holds("samo-cenovnik")).containsExactly("entity:pricing " + LATER);
		assertThat(holds("bez-prava")).isEmpty();
		assertThat(db.sql("select code from admin_right where scope <> 'entity'").query(String.class).list()).isEmpty();
	}

	@Test
	void everyRowOfTheQueueIsStillThereAndNamesTheSectionItIsWorkedIn() {
		for (String queue : THE_FIVE) {
			db.sql("insert into verification (queue, subject, body) values (?, 'ceka', 'Tekst')").param(queue).update();
			db.sql("insert into verification (queue, subject, body, state, decided_at, decided_by_name)"
					+ " values (?, 'odobreno', 'Tekst', 'approved', now(), 'Mira Moderic')").param(queue).update();
			db.sql("insert into verification (queue, subject, body, state, decided_at, decided_by_name, reason)"
							+ " values (?, 'odbijeno', 'Tekst', 'rejected', now(), 'Mira Moderic', 'Nije to')")
					.param(queue).update();
		}

		jdbc.execute(migrationSql("138"));

		for (String state : List.of("ceka", "odobreno", "odbijeno")) {
			assertThat(db.sql("select queue || ' ' || right_code from verification where subject = ? order by queue")
					.param(state).query(String.class).list()).as(state).containsExactly(
							"comments entity:events", "payments entity:members", "profiles entity:members",
							"results entity:events", "teams entity:teams");
		}
	}
}
