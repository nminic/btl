package com.btl.portal.web;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * THE VERSIONS OF THE RULEBOOK AND THE TWO LEGAL TEXTS, READ BY ANYBODY.
 *
 * <p>Owner, 23.12.2026 („Prihvatam sve"; PDL, „planovi Statične strane i Cenovnik", „Strane, 3, ranije verzije"): everybody
 * sees them, by a link at the foot of those three pages, and the president's word has none. The rulebook promises it
 * itself (article 67): „Verzija koja je važila u jednoj sezoni ostaje objavljena."
 *
 * <p><b>A version that waits for its day is read here too</b>, because the plan he accepted asks for it: „Dok zakazana
 * verzija ne stupi, posetilac vidi važeću, a iznad nje rečenicu „Od 1. 2. 2027. važi nova verzija" sa vezom."
 *
 * <p><b>What is not in the answer:</b> the note beside a version, who published it and at what moment, whether it was
 * called material, and that there is a draft. A version nobody ever could have read as the one in force is not listed
 * either ({@link PageVersions#readable}), so nothing says what stood in it, for what day it was meant or who wrote it. That
 * there was one can be told once a later one is published: a number is never used twice, and a number is missing. Which of
 * the two it was, withdrawn or replaced before its day, is not said.
 *
 * <p>It stands beside {@code /api/pages} and not under it, because what is under it asks for a right ({@link PageWriteApi})
 * and because that answer is held to the bytes it always had.
 */
@RestController
class PageHistoryApi {

	/** Named here and not asked of anything, so a page that comes later says nothing of itself until somebody decides. */
	static final Set<String> PAGES_WITH_A_HISTORY = Set.of("pravilnik", "uslovi-koriscenja", "politika-privatnosti");

	static final String VERSIONS_ARE_LISTED_AT = "/api/page-history/{slug}";

	/** Another word than the list's, so that what is open under a name opens nothing beneath it ({@code ApiSecurityTest}). */
	static final String A_VERSION_IS_READ_AT = "/api/page-versions/{slug}/{number}";

	private final JdbcClient db;

	private final PageVersions versions;

	private final PageApi pages;

	PageHistoryApi(JdbcClient db, PageVersions versions, PageApi pages) {
		this.db = db;
		this.versions = versions;
		this.pages = pages;
	}

	/**
	 * @param standing    {@code announced}, {@code inForce} or {@code past}
	 * @param inForceFrom null on the version V129 carried, whose day stands in its text
	 * @param replacedOn  the day the next one took or takes its place, or null; on the version in force, the day of the
	 *                    one that is announced
	 */
	record Listed(int number, String standing, LocalDate inForceFrom, LocalDate replacedOn) {
	}

	/** The same four, and the words as {@code GET /api/pages} would serve them. */
	record Whole(int number, String standing, LocalDate inForceFrom, LocalDate replacedOn, String title, String language,
			List<PageApi.Section> sections) {
	}

	@GetMapping(VERSIONS_ARE_LISTED_AT)
	ResponseEntity<?> versionsOf(@PathVariable String slug, HttpServletResponse response) throws IOException {
		List<PageVersions.Readable> readable = readableOf(slug);

		return readable.isEmpty() ? PageWriteApi.away(response)
				: ResponseEntity.ok(readable.stream()
						.map(one -> new Listed(one.number(), one.standing(), one.inForceFrom(), one.replacedOn())).toList());
	}

	/**
	 * @param number read as it is written, so a word in its place is an address that is not there, as a number nobody used is
	 * @param lang   as in {@link PageApi#pages}, and refused as there where it is not shaped like a language
	 */
	@GetMapping(A_VERSION_IS_READ_AT)
	ResponseEntity<?> version(@PathVariable String slug, @PathVariable String number,
			@RequestParam(name = PageApi.THE_LANGUAGE_ASKED_FOR, required = false) String lang, HttpServletResponse response)
			throws IOException {
		if (TranslatedText.isMalformed(lang)) {
			return ResponseEntity.badRequest().build();
		}

		Optional<PageVersions.Readable> found = readableOf(slug).stream().filter(one -> String.valueOf(one.number()).equals(number)).findFirst();

		if (found.isEmpty()) {
			return PageWriteApi.away(response);
		}

		PageVersions.Readable one = found.get();
		PageApi.Page words = pages.wordsOf(one.id(), lang == null ? PageApi.THE_ORIGINAL : lang);

		return ResponseEntity.ok(new Whole(one.number(), one.standing(), one.inForceFrom(), one.replacedOn(), words.title(),
				words.language(), words.sections()));
	}

	/** Nothing for an address that is no page, and the same nothing for a page that has no history to show. */
	private List<PageVersions.Readable> readableOf(String slug) {
		return !PAGES_WITH_A_HISTORY.contains(slug) ? List.of()
				: versions.readable(db.sql("select id from static_page where slug = ?").param(slug).query(Long.class).single());
	}
}
