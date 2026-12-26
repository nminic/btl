package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V133 OVER THE VERSIONS THAT STAND (section 11 of the repository's {@code CLAUDE.md}): the column comes, and not one row of
 * a version is written, so every page is read as it was and says of its articles that nothing is remembered.
 */
class OutlinesOfThePagesCarriedOverTest extends DatabaseTest {

	/** Every field of a section but the new one, and which copy of the row it is: an update makes another. */
	private static final String AS_THEY_STAND = "select string_agg((to_jsonb(s) - 'outline')::text || s.ctid || s.xmin, '|' order by s.id)"
			+ " from page_version_section s";

	@Autowired
	private JdbcTemplate jdbc;

	@Test
	void itAddsAColumnAndWritesNoVersion() {
		jdbc.execute("alter table page_version_section drop column outline cascade");

		String before = db.sql(AS_THEY_STAND).query(String.class).single();
		assertThat(before).contains("### Član 58. ").doesNotContain("outline");

		jdbc.execute(migrationSql("133"));

		assertThat(db.sql(AS_THEY_STAND).query(String.class).single()).isEqualTo(before);
		assertThat(db.sql("select count(*) from page_version_section where outline is null").query(Integer.class).single())
				.isEqualTo(db.sql("select count(*) from page_version_section").query(Integer.class).single()).isEqualTo(38);
		assertThat(db.sql("select data_type || is_nullable || coalesce(column_default, '') from information_schema.columns"
				+ " where table_name = 'page_version_section' and column_name = 'outline'").query(String.class).list()).isEqualTo(List.of("jsonbYES"));
	}
}
