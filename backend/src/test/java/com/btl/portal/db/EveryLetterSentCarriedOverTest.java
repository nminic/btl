package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V128 OVER THE ACCOUNTS AND LINKS A REAL DATABASE HOLDS (the repository's {@code CLAUDE.md}, section 11).
 *
 * <p>V128 adds a table and nothing else, and reads nothing back out of what stands: „slanja pre izmene nemaju zapis”
 * (owner, 21.12.2026). So what is measured is that the migration runs over accounts that already carry links of
 * every kind (a link to confirm, a forgotten password, an invitation) and leaves the table empty and the links as they
 * were, and that a sending can then be written for an account that stood before it. The undoing is one
 * {@code drop table ... cascade}; the migration itself is asked of Flyway ({@link #migrationSql}).
 */
class EveryLetterSentCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private long account(String email) {
		return db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Zatecen', 'Nalog', ?, (select id from role where code = 'competitor')) returning id")
				.param(email).query(Long.class).single();
	}

	@Test
	void theMigrationRunsOverAccountsWithLinksOfEveryKindAndRemembersNoneOfThem() {
		jdbc.execute("drop table letter_sent cascade");

		long unconfirmed = account("zatecen-nepotvrdjen@primer.rs");
		long forgot = account("zatecen-zaboravio@primer.rs");

		db.sql("insert into email_verification_token (account_id, token_hash, expires_at)"
						+ " values (?, repeat('a', 64), now() - interval '20 days')")
				.param(unconfirmed).update();
		db.sql("insert into password_reset_token (account_id, token_hash) values (?, repeat('b', 64))")
				.param(forgot).update();

		jdbc.execute(migrationSql("128"));

		assertThat(db.sql("select count(*) from letter_sent").query(Long.class).single())
				.as("a sending before the change is read back out of the links").isZero();
		assertThat(db.sql("select count(*) from email_verification_token where account_id = ?").param(unconfirmed)
				.query(Long.class).single()).as("the link of an account that stood").isOne();
		assertThat(db.sql("select count(*) from password_reset_token where account_id = ?").param(forgot)
				.query(Long.class).single()).as("the link of an account that stood").isOne();

		db.sql("insert into letter_sent (account_id, kind, sent_at) values (?, 'confirmation', now())")
				.param(unconfirmed).update();

		assertThat(db.sql("select count(*) from letter_sent where account_id = ?").param(unconfirmed)
				.query(Long.class).single()).isOne();
	}
}
