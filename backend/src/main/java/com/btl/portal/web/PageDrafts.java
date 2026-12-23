package com.btl.portal.web;

import com.btl.portal.domain.page.PageText;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;

/**
 * THE ONE DRAFT A WRITTEN PAGE MAY HAVE (V129), read and written by {@link PageWriteApi} alone.
 *
 * <p>It belongs to the page and not to whoever saved it last: the name of that person stands beside it, and it can be
 * finished by anybody with the right over the pages, also after that person lost the right or the account.
 */
@Component
class PageDrafts {

	private final JdbcClient db;

	private final PageVersions versions;

	private final MemberOfAccount memberOfAccount;

	private final ObjectMapper json;

	private final Clock clock;

	PageDrafts(JdbcClient db, PageVersions versions, MemberOfAccount memberOfAccount, ObjectMapper json, Clock clock) {
		this.db = db;
		this.versions = versions;
		this.memberOfAccount = memberOfAccount;
		this.json = json;
		this.clock = clock;
	}

	/** @param basedOn the version it was written from, which may not be the last one any more */
	record Saved(long revision, PageVersions.Version basedOn, PageText text, Instant savedAt, String savedBy) {
	}

	private record Row(long revision, int basedOn, String content, Instant savedAt, String savedBy) {
	}

	Optional<Saved> of(long page) {
		return db.sql("select d.revision, v.number, d.content::text, d.saved_at, d.saved_by_name from page_draft d"
						+ " join page_version v on v.id = d.based_on where d.page_id = ?")
				.param(page)
				.query((row, at) -> new Row(row.getLong(1), row.getInt(2), row.getString(3),
						row.getTimestamp(4).toInstant(), row.getString(5)))
				.optional()
				.map(row -> new Saved(row.revision(), versions.numbered(page, row.basedOn()).orElseThrow(),
						json.readValue(row.content(), PageText.class), row.savedAt(), row.savedBy()));
	}

	/** Writes the draft whole over the one that stands, under a revision no draft ever had. */
	void keep(long page, PageVersions.Version from, PageText text, long by) {
		db.sql("insert into page_draft (page_id, based_on, content, saved_at, saved_by, saved_by_name)"
						+ " values (?, ?, ?::jsonb, ?, ?, ?) on conflict (page_id) do update set revision = excluded.revision,"
						+ " based_on = excluded.based_on, content = excluded.content, saved_at = excluded.saved_at,"
						+ " saved_by = excluded.saved_by, saved_by_name = excluded.saved_by_name")
				.params(page, from.id(), json.writeValueAsString(text), Timestamp.from(clock.instant()), by,
						memberOfAccount.nameOf(by))
				.update();
	}

	void delete(long page) {
		db.sql("delete from page_draft where page_id = ?").param(page).update();
	}
}
