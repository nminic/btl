package com.btl.portal.web;

import com.btl.portal.domain.page.PageOutline;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import com.btl.portal.domain.season.SeasonClock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * THE VERSIONS OF THE WRITTEN PAGES: WHICH ONE IS IN FORCE, WHICH IS THE LAST, AND WHAT EACH OF THEM SAYS (V129).
 *
 * <p>Two questions that are easily asked for each other, each with its one answer here. {@link #IN_FORCE} is what a
 * reader is given: the last version whose day has come, by the day in Belgrade. {@link #THE_LATEST} is what a writer
 * writes after: the last version there is, which may not have come into force yet. A version that was withdrawn is
 * neither. The days of the versions that stand never go backwards with their numbers, because publishing one for a day
 * before the day of a scheduled one is refused ({@link PageWriteApi}), so the greatest number is the right one of both.
 *
 * <p>The draft is not here and cannot be: it stands in a table of its own that this class never names, and
 * {@link PageApi} reads through this class alone.
 */
@Component
class PageVersions {

	/** The version in force of the page {@code p}, on the day {@code :today}. */
	static final String IN_FORCE = "(select o.id from page_version o where o.page_id = p.id and o.withdrawn_at is null"
			+ " and (o.valid_from is null or o.valid_from <= :today) order by o.number desc limit 1)";

	/** The last version of the page {@code p}, in force or not yet. */
	static final String THE_LATEST = "(select o.id from page_version o where o.page_id = p.id and o.withdrawn_at is null"
			+ " order by o.number desc limit 1)";

	private final JdbcClient db;

	private final Clock clock;

	private final ObjectMapper json;

	PageVersions(JdbcClient db, Clock clock, ObjectMapper json) {
		this.json = json;
		this.db = db;
		this.clock = clock;
	}

	/**
	 * @param validFrom null on the version V129 carried, whose day was never written down; so is {@code publishedBy}
	 */
	record Version(long id, int number, Instant publishedAt, String publishedBy, LocalDate validFrom, String note,
			boolean material, Instant withdrawnAt, String withdrawnBy) {

		boolean isInForceOrWas(LocalDate today) {
			return validFrom == null || !validFrom.isAfter(today);
		}
	}

	/** The day it is for the league, which is the day in Belgrade wherever the server or the reader is. */
	LocalDate today() {
		return dayOf(clock.instant());
	}

	/** The day of a moment that was already read, for whoever writes that moment down as well. */
	static LocalDate dayOf(Instant now) {
		return now.atZone(SeasonClock.ZONE).toLocalDate();
	}

	/** Every page has one: V129 carried the first, and only a version not in force yet can be withdrawn. */
	Version inForce(long page) {
		return one("p.id = :page and v.id = " + IN_FORCE, page, 0).orElseThrow();
	}

	/** And so it has a last one, which is that one or one that waits for its day. */
	Version latest(long page) {
		return one("p.id = :page and v.id = " + THE_LATEST, page, 0).orElseThrow();
	}

	Optional<Version> numbered(long page, int number) {
		return one("p.id = :page and v.number = :number", page, number);
	}

	/** Every version of a page, the last one first, the withdrawn ones among them. */
	List<Version> all(long page) {
		return read("p.id = :page order by v.number desc", page, 0);
	}

	/**
	 * What anybody may be told of a version.
	 *
	 * @param standing    {@code announced} while its day has not come, {@code inForce} or {@code past}
	 * @param inForceFrom its day, or null on the one V129 carried
	 * @param replacedOn  the day of the one that came or comes after it, or null
	 */
	record Readable(long id, int number, String standing, LocalDate inForceFrom, LocalDate replacedOn) {
	}

	/**
	 * The versions somebody has read as the one in force, or will, the last one first.
	 *
	 * <p>Not a withdrawn one, whose day never came, and not one that was replaced before its day: where two are scheduled
	 * for one day, the later one comes into force on it and the earlier never does. One that was replaced on its own day
	 * was in force until then, and stays.
	 */
	List<Readable> readable(long page) {
		LocalDate today = today();
		List<Readable> readable = new ArrayList<>();
		Version next = null;

		for (Version one : all(page)) {
			if (one.withdrawnAt() != null) {
				continue;
			}

			boolean neverCame = next != null && next.validFrom().equals(one.validFrom())
					&& dayOf(next.publishedAt()).isBefore(next.validFrom());

			if (!neverCame) {
				boolean over = next != null && next.isInForceOrWas(today);

				readable.add(new Readable(one.id(), one.number(),
						!one.isInForceOrWas(today) ? "announced" : over ? "past" : "inForce", one.validFrom(),
						next == null ? null : next.validFrom()));
			}

			next = one;
		}

		return readable;
	}

	private Optional<Version> one(String which, long page, int number) {
		return read(which, page, number).stream().findFirst();
	}

	private List<Version> read(String which, long page, int number) {
		return db.sql("select v.id, v.number, v.published_at, v.published_by_name, v.valid_from, v.note, v.material,"
						+ " v.withdrawn_at, v.withdrawn_by_name from page_version v join static_page p on p.id = v.page_id"
						+ " where " + which)
				.param("page", page).param("number", number).param("today", today())
				.query((row, at) -> new Version(row.getLong(1), row.getInt(2), row.getTimestamp(3).toInstant(),
						row.getString(4), row.getObject(5, LocalDate.class), row.getString(6), row.getBoolean(7),
						instant(row.getTimestamp(8)), row.getString(9)))
				.list();
	}

	private static Instant instant(Timestamp at) {
		return at == null ? null : at.toInstant();
	}

	/** What a version says, in the two languages a page is edited in; what was never translated is an empty text. */
	PageText textOf(long version) {
		Pair title = db.sql("select v.title, coalesce(t.title, '') from page_version v"
						+ " left join page_version_translation t on t.version_id = v.id and t.language = :english"
						+ " where v.id = :version")
				.param("english", PageText.ENGLISH).param("version", version)
				.query((row, at) -> new Pair(row.getString(1), row.getString(2))).single();

		List<Section> sections = db.sql("select s.key, s.gallery, s.heading, s.body, coalesce(t.heading, ''),"
						+ " coalesce(t.body, ''), coalesce(t.follows_original, true), coalesce(t.origin, 'person')"
						+ " from page_version_section s left join page_version_section_translation t"
						+ " on t.section_id = s.id and t.language = :english"
						+ " where s.version_id = :version order by s.position")
				.param("english", PageText.ENGLISH).param("version", version)
				.query((row, at) -> new Section(row.getString(1), row.getString(2),
						new Words(row.getString(3), row.getString(4)), new Words(row.getString(5), row.getString(6)),
						row.getBoolean(7), row.getString(8)))
				.list();

		return new PageText(title, sections);
	}

	/**
	 * What is remembered of the sections of a version beside their words (V133), in the order they are read, or null for one
	 * that was written before any was.
	 */
	List<PageOutline> outlinesOf(long version) {
		List<PageOutline> outlines = db.sql("select outline::text from page_version_section where version_id = ? order by position")
				.param(version).query((row, at) -> row.getString(1)).list().stream()
				.filter(Objects::nonNull).map(outline -> json.readValue(outline, PageOutline.class)).toList();

		return outlines.isEmpty() ? null : outlines;
	}

	/** Who publishes, and what is said about the version beside its words. */
	record Published(Instant at, long by, String byName, LocalDate validFrom, String note, boolean material) {
	}

	/**
	 * Writes a version and all of its words, in one transaction, which is the only one V129 lets them be written in.
	 *
	 * @param outlines one for each section, in the same order
	 * @return its number: one more than any number this page has used, a withdrawn one among them
	 */
	int write(long page, PageText text, List<PageOutline> outlines, Published published) {
		int number = db.sql("select max(number) + 1 from page_version where page_id = ?").param(page)
				.query(Integer.class).single();

		long version = db.sql("insert into page_version (page_id, number, title, published_at, published_by,"
						+ " published_by_name, valid_from, note, material) values (?, ?, ?, ?, ?, ?, ?, ?, ?) returning id")
				.params(page, number, text.title().sr(), Timestamp.from(published.at()), published.by(),
						published.byName(), published.validFrom(), published.note(), published.material())
				.query(Long.class).single();

		db.sql("insert into page_version_translation (version_id, language, title) values (?, ?, ?)")
				.params(version, PageText.ENGLISH, text.title().en()).update();

		int position = 0;

		for (Section section : text.sections()) {
			long written = db.sql("insert into page_version_section (version_id, position, key, heading, body, gallery, outline)"
							+ " values (?, ?, ?, ?, ?, ?, ?::jsonb) returning id")
					.params(version, ++position, section.key(), section.sr().heading(), section.sr().body(),
							section.gallery(), json.writeValueAsString(outlines.get(position - 1)))
					.query(Long.class).single();

			db.sql("insert into page_version_section_translation (section_id, language, heading, body, origin,"
							+ " follows_original) values (?, ?, ?, ?, ?, ?)")
					.params(written, PageText.ENGLISH, section.en().heading(), section.en().body(),
							section.englishOrigin(), section.englishReviewed())
					.update();
		}

		return number;
	}

	void withdraw(long version, Instant now, long by, String byName) {
		db.sql("update page_version set withdrawn_at = ?, withdrawn_by = ?, withdrawn_by_name = ? where id = ?")
				.params(Timestamp.from(now), by, byName, version).update();
	}
}
