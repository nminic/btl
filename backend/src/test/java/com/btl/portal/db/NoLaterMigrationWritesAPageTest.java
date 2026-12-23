package com.btl.portal.db;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE RULE IN THE HEADER OF V129, HELD: NO LATER MIGRATION WRITES, CHANGES OR DELETES A WORD OF A WRITTEN PAGE.
 *
 * <p>Since V129 the text of a page is the owner's, edited on the portal (23.12.2026), and what a migration would write is
 * either refused by the database on a page that has been published since, or lands in tables nobody reads. A page is
 * changed on the portal, or by a request to {@code PageWriteApi}.
 *
 * <p>Not read from the text of the migrations. How an {@code update} may be written has no end (a function, a {@code do}
 * block, a table named by a variable, Java), so the database is asked instead: one of its own is brought to V129, a
 * trigger that refuses every writing STATEMENT is put on the ten tables, one that would touch no row included, and every
 * later migration is run over it.
 *
 * <p>What this does not see, written down: a migration that drops the trigger of this test or disables it, which it
 * would have to know by its name, except that the last case asks that they all still stand.
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class NoLaterMigrationWritesAPageTest extends DatabaseTest {

	private static final String THE_LAST_THAT_MAY = "129";

	private static final String A_DATABASE = "after_v129";

	private static final List<String> THE_WORDS = List.of("static_page", "static_page_translation", "static_page_section",
			"static_page_section_translation", "static_page_include", "page_version", "page_version_translation",
			"page_version_section", "page_version_section_translation", "page_draft");

	@Autowired
	PostgreSQLContainer postgres;

	private JdbcClient there;

	private DriverManagerDataSource source;

	@BeforeEach
	void aDatabaseOfItsOwnAtV129() {
		db.sql("drop database if exists " + A_DATABASE + " with (force)").update();
		db.sql("create database " + A_DATABASE).update();
		source = new DriverManagerDataSource(postgres.getJdbcUrl().replaceFirst("/" + postgres.getDatabaseName() + "(?=\\?|$)",
				"/" + A_DATABASE), postgres.getUsername(), postgres.getPassword());
		there = JdbcClient.create(source);

		migrateTo(MigrationVersion.fromVersion(THE_LAST_THAT_MAY));

		there.sql("create function nobody_writes_a_page() returns trigger language plpgsql as $body$ begin"
				+ " raise exception 'a migration after V129 writes % (%)', tg_table_name, tg_op; end; $body$").update();

		for (String table : THE_WORDS) {
			there.sql("create trigger nobody_writes_a_page before insert or update or delete or truncate on " + table
					+ " for each statement execute function nobody_writes_a_page()").update();
		}
	}

	@AfterEach
	void itIsTakenAway() {
		db.sql("drop database " + A_DATABASE + " with (force)").update();
	}

	private void migrateTo(MigrationVersion last, String... alsoFrom) {
		var configured = Flyway.configure().configuration(flyway.getConfiguration()).dataSource(source).target(last);
		var locations = new ArrayList<String>();

		for (var location : flyway.getConfiguration().getLocations()) {
			locations.add(location.getDescriptor());
		}

		locations.addAll(List.of(alsoFrom));
		configured.locations(locations.toArray(String[]::new)).load().migrate();
	}

	@Test
	void everyMigrationAfterV129RunsWithoutWritingAPage() {
		migrateTo(MigrationVersion.LATEST);

		assertThat(there.sql("select max(version::int) from flyway_schema_history where success").query(Integer.class).single())
				.isEqualTo(db.sql("select max(version::int) from " + flywayTable() + " where success").query(Integer.class).single());
		assertThat(there.sql("select count(*) from pg_trigger where tgname = 'nobody_writes_a_page' and tgenabled = 'O'")
				.query(Integer.class).single()).as("a migration took one of the triggers away").isEqualTo(THE_WORDS.size());
	}

	@Test
	void aMigrationThatWritesOneIsStoppedAndNamedEvenWhereItTouchesNoRow(@TempDir Path folder) throws Exception {
		Files.writeString(folder.resolve("V99999__a_word_of_the_rulebook.sql"),
				"do $any$ begin execute 'update ' || 'static_' || 'page_section set body = body where false'; end $any$;");

		assertThatThrownBy(() -> migrateTo(MigrationVersion.LATEST, "filesystem:" + folder))
				.hasMessageContaining("V99999__a_word_of_the_rulebook.sql")
				.hasMessageContaining("a migration after V129 writes static_page_section (UPDATE)");
	}

	@Test
	void everyWayOfWritingIntoEveryOneOfTheTablesIsStopped() {
		assertThat(there.sql("select tablename from pg_tables where schemaname = 'public'"
				+ " and (tablename like 'static\\_page%' or tablename like 'page\\_%')").query(String.class).list())
				.as("a table of the written pages this test does not hold").containsExactlyInAnyOrderElementsOf(THE_WORDS);

		for (String table : THE_WORDS) {
			for (String write : List.of("insert into " + table + " select * from " + table + " where false",
					"delete from " + table + " where false", "truncate " + table + " cascade")) {
				assertThatThrownBy(() -> there.sql(write).update()).as(write).hasMessageContaining("a migration after V129 writes");
			}
		}
	}
}
