package com.btl.portal.web;

import com.btl.portal.domain.page.EnglishBeside;
import com.btl.portal.domain.page.PageDraft;
import com.btl.portal.domain.page.PageText;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * THE ONE DRAFT A WRITTEN PAGE MAY HAVE (V129), read and written by {@link PageWriteApi}; {@link PagesOnOrder} keeps beside
 * it whose draft it wrote over.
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

	/**
	 * @param basedOn  the version it was written from, which may not be the last one any more
	 * @param articles which of its keys are articles, where it is kept in boxes ({@link PagesInBoxes}); null where it is
	 *                 kept section by section with its numbers typed
	 */
	record Saved(long revision, PageVersions.Version basedOn, PageDraft draft, Set<String> articles, Instant savedAt, String savedBy) {

		PageText text() {
			return draft.text();
		}
	}

	/** Whose draft was found and written over from the server, and when he had saved it. */
	record Found(String savedBy, Instant savedAt) {
	}

	/** What is kept of a draft: its words, and beside them what is known of its English, which no answer carries. */
	private record Content(PageText.Pair title, List<PageText.Section> sections, Map<String, EnglishBeside> beside,
			Set<String> articles, @JsonInclude(JsonInclude.Include.NON_NULL) Found found) {
	}

	private record Row(long revision, int basedOn, String content, Instant savedAt, String savedBy) {
	}

	/** The whole of it, for whoever has a turn: read by many at once, the largest there may be would take all the memory. */
	Optional<Saved> of(long page, OneDraftAtATime.Turn turn) {
		return db.sql("select d.revision, v.number, d.content::text, d.saved_at, d.saved_by_name from page_draft d"
						+ " join page_version v on v.id = d.based_on where d.page_id = ?")
				.param(page)
				.query((row, at) -> new Row(row.getLong(1), row.getInt(2), row.getString(3),
						row.getTimestamp(4).toInstant(), row.getString(5)))
				.optional()
				.map(row -> {
					PageVersions.Version from = versions.numbered(page, row.basedOn()).orElseThrow();
					Content content = json.readValue(row.content(), Content.class);

					return new Saved(row.revision(), from, draftOf(content, from), content.articles(), row.savedAt(), row.savedBy());
				});
	}

	/** Where the draft stands, 0 where there is none: all that a write asks while it holds the row of the page. */
	long revisionOf(long page) {
		return db.sql("select revision from page_draft where page_id = ?").param(page).query(Long.class).optional().orElse(0L);
	}

	/** A draft that was kept before this was known of it is read as one saved once, from the version it was written from:
	 *  its words are as they are, and what it says of a review is what is asked now. */
	private PageDraft draftOf(Content kept, PageVersions.Version from) {
		PageText text = new PageText(kept.title(), kept.sections());

		if (kept.beside() == null) {
			PageText version = versions.textOf(from.id()).undated().text();

			return PageDraft.begun(version).saved(new PageDraft.Sent(text, Set.of()), version);
		}

		return new PageDraft(text, kept.beside());
	}

	/** Writes the draft whole over the one that stands, under a revision no draft ever had, and says how it is kept. */
	Saved keep(long page, PageVersions.Version from, PageDraft draft, Set<String> articles, long by) {
		String name = memberOfAccount.nameOf(by);

		return db.sql("insert into page_draft (page_id, based_on, content, saved_at, saved_by, saved_by_name)"
						+ " values (?, ?, ?::jsonb, ?, ?, ?) on conflict (page_id) do update set revision = excluded.revision,"
						+ " based_on = excluded.based_on, content = excluded.content, saved_at = excluded.saved_at,"
						+ " saved_by = excluded.saved_by, saved_by_name = excluded.saved_by_name returning revision, saved_at")
				.params(page, from.id(),
						json.writeValueAsString(new Content(draft.text().title(), draft.text().sections(), draft.beside(), articles, null)),
						Timestamp.from(clock.instant()), by, name)
				.query((row, at) -> new Saved(row.getLong(1), from, draft, articles, row.getTimestamp(2).toInstant(), name))
				.single();
	}

	/** What is kept beside the draft of that revision of whose draft was written over to make it, if anything is. */
	Optional<Found> foundBeside(long revision) {
		return db.sql("select content::text from page_draft where revision = ?").param(revision).query(String.class).optional()
				.map(content -> json.readValue(content, Content.class).found());
	}

	/**
	 * Whose draft a writer whose names end with {@code through} is about to write over: the one who saved it last, or, where
	 * that was such a writer too, the one he had found himself. Empty where there is no draft.
	 */
	Optional<Found> aboutToBeWrittenOver(long page, String through) {
		return db.sql("select revision, saved_by_name, saved_at from page_draft where page_id = ?").param(page)
				.query((row, at) -> row.getString(2).endsWith(through) ? foundBeside(row.getLong(1))
						: Optional.of(new Found(row.getString(2), row.getTimestamp(3).toInstant())))
				.optional().flatMap(found -> found);
	}

	/** Whose the draft of this page is, without reading its words. */
	record Whose(long revision, String savedBy, Instant savedAt) {
	}

	Optional<Whose> whose(long page) {
		return db.sql("select revision, saved_by_name, saved_at from page_draft where page_id = ?").param(page)
				.query((row, at) -> new Whose(row.getLong(1), row.getString(2), row.getTimestamp(3).toInstant())).optional();
	}

	/** Beside the draft of that revision, and of no other: one saved since is somebody else's and carries nothing. */
	void keepFound(long revision, Found found) {
		db.sql("update page_draft set content = jsonb_set(content, '{found}', ?::jsonb) where revision = ?")
				.params(json.writeValueAsString(found), revision).update();
	}

	void delete(long page) {
		db.sql("delete from page_draft where page_id = ?").param(page).update();
	}
}
