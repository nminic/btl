package com.btl.portal.web;

import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * THE ENGLISH OF ONE SECTION OF A DRAFT, PROPOSED BY THE MACHINE, when somebody with the right over the pages asks.
 *
 * <p>The road is the one every other text goes by ({@link Translator}): its key, its address in Europe, its term, and
 * its silence when it fails. What goes out is the Serbian heading and text of the section named, read off the saved
 * draft and not taken from the request, so nothing but a section of a page can be sent from here. A translation that
 * changed an address is thrown away, as everywhere ({@link TranslatedText#keepsTheAddresses}).
 *
 * <p><b>Nothing is written.</b> The proposal is put before the person, who takes it, changes it or leaves it, and it is
 * the saving of the draft that says whose English it is. And <b>nothing is held</b> while the service is waited on: this
 * route opens no transaction, so a service that takes the whole of its term keeps no row and no connection.
 */
@RestController
class PageTranslationApi {

	/** The draft has no such section, or the section says nothing in Serbian. */
	static final String THERE_IS_NOTHING_TO_TRANSLATE = "thereIsNothingToTranslate";

	/** The translator is switched off on this installation, was not reached, or refused. */
	static final String THE_TRANSLATOR_DID_NOT_ANSWER = "theTranslatorDidNotAnswer";

	/** What it answered cannot be used: an address in it is not the address of the original, or it is empty. */
	static final String THE_TRANSLATION_CANNOT_BE_USED = "theTranslationCannotBeUsed";

	private final JdbcClient db;

	private final PageDrafts drafts;

	private final Translator translator;

	PageTranslationApi(JdbcClient db, PageDrafts drafts, Translator translator) {
		this.db = db;
		this.drafts = drafts;
		this.translator = translator;
	}

	/** @param revision the draft the writer has in front of him, saved: what is translated is what is kept there */
	record ToTranslate(Long revision, String section) {
	}

	record Proposed(String section, Words en, String englishOrigin) {
	}

	@PostMapping("/api/pages/{slug}/draft/translated")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> translate(@PathVariable String slug, WhatWasSent<ToTranslate> sent, HttpServletResponse response)
			throws IOException {
		Optional<Long> page = db.sql("select id from static_page where slug = ?").param(slug).query(Long.class).optional();

		if (page.isEmpty()) {
			return PageWriteApi.away(response);
		}

		ToTranslate asked = sent.read();

		if (asked == null || asked.revision() == null || asked.section() == null) {
			return refused(HttpStatus.BAD_REQUEST, PageWriteApi.THE_FORM_IS_NOT_COMPLETE, null);
		}

		Optional<PageDrafts.Saved> draft = drafts.of(page.get());
		long revision = draft.map(PageDrafts.Saved::revision).orElse(0L);

		if (draft.isEmpty() || revision != asked.revision()) {
			return refused(HttpStatus.CONFLICT, PageWriteApi.THE_DRAFT_HAS_MOVED_ON, revision);
		}

		Words serbian = draft.get().text().sections().stream().filter(one -> one.key().equals(asked.section())).map(Section::sr)
				.findFirst().orElse(new Words("", ""));
		List<String> texts = Stream.of(serbian.heading(), serbian.body()).filter(text -> !text.isBlank()).toList();

		if (texts.isEmpty()) {
			return refused(HttpStatus.BAD_REQUEST, THERE_IS_NOTHING_TO_TRANSLATE, null);
		}

		Optional<List<Translator.Translated>> answered = translator.translate(texts).join();

		if (answered.isEmpty() || answered.get().contains(null)) {
			return refused(HttpStatus.SERVICE_UNAVAILABLE, THE_TRANSLATOR_DID_NOT_ANSWER, null);
		}

		List<String> english = answered.get().stream().map(Translator.Translated::into).map(PageTranslationApi::english).toList();

		for (int at = 0; at < texts.size(); at++) {
			if (!TranslatedText.keepsTheAddresses(texts.get(at), english.get(at))) {
				return refused(HttpStatus.SERVICE_UNAVAILABLE, THE_TRANSLATION_CANNOT_BE_USED, null);
			}
		}

		return ResponseEntity.ok(new Proposed(asked.section(), new Words(serbian.heading().isBlank() ? "" : english.getFirst(),
				serbian.body().isBlank() ? "" : english.getLast()), PageText.BY_A_MACHINE));
	}

	private static String english(Map<String, String> into) {
		return into.get("en");
	}

	private static ResponseEntity<?> refused(HttpStatus status, String reason, Long revision) {
		return ResponseEntity.status(status).body(new PageWriteApi.Refused(reason, revision, null, null, null, null));
	}
}
