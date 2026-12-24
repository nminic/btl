package com.btl.portal.web;

import com.btl.portal.domain.page.EnglishBeside;
import com.btl.portal.domain.page.EnglishRead;
import com.btl.portal.domain.page.PageDraft;
import com.btl.portal.domain.page.PageText;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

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
	record Saved(long revision, PageVersions.Version basedOn, PageDraft draft, Instant savedAt, String savedBy) {

		PageText text() {
			return draft.text();
		}
	}

	/** What is kept of a draft: its words, and beside them what is known of its English, which no answer carries. */
	private record Content(PageText.Pair title, List<PageText.Section> sections, Map<String, EnglishBeside> beside) {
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
						draftOf(row.content(), versions.numbered(page, row.basedOn()).orElseThrow()), row.savedAt(), row.savedBy()));
	}

	/** A draft that was kept before this was known of it is read as one saved once, from the version it was written from. */
	private PageDraft draftOf(String content, PageVersions.Version from) {
		Content kept = json.readValue(content, Content.class);
		PageText text = new PageText(kept.title(), kept.sections());

		if (kept.beside() == null) {
			PageText version = versions.textOf(from.id()).undated().text();

			Map<String, EnglishRead> unread = text.sections().stream().collect(Collectors.toMap(PageText.Section::key, any -> EnglishRead.NO));

			return new PageDraft(text, PageDraft.begun(version).saved(new PageDraft.Sent(text, unread), version).beside());
		}

		return new PageDraft(text, kept.beside());
	}

	/** Writes the draft whole over the one that stands, under a revision no draft ever had. */
	void keep(long page, PageVersions.Version from, PageDraft draft, long by) {
		db.sql("insert into page_draft (page_id, based_on, content, saved_at, saved_by, saved_by_name)"
						+ " values (?, ?, ?::jsonb, ?, ?, ?) on conflict (page_id) do update set revision = excluded.revision,"
						+ " based_on = excluded.based_on, content = excluded.content, saved_at = excluded.saved_at,"
						+ " saved_by = excluded.saved_by, saved_by_name = excluded.saved_by_name")
				.params(page, from.id(),
						json.writeValueAsString(new Content(draft.text().title(), draft.text().sections(), draft.beside())),
						Timestamp.from(clock.instant()), by, memberOfAccount.nameOf(by))
				.update();
	}

	void delete(long page) {
		db.sql("delete from page_draft where page_id = ?").param(page).update();
	}
}
