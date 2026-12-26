package com.btl.portal.web;

import com.btl.portal.domain.page.EnglishOfASection;
import com.btl.portal.domain.page.EnglishOfASection.Changed;
import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.List;
import java.util.Optional;

/**
 * THE ENGLISH OF ONE SECTION OF A DRAFT, PROPOSED BY THE MACHINE, when somebody with the right over the pages asks.
 *
 * <p>Owner, 23.12.2026 („Prihvatam sve"; PDL, „planovi Statične strane i Cenovnik"): the proposal is made while the text
 * is still a draft, so a text nobody has published goes to the translator. For the written pages alone; every other text
 * goes only once it is approved ({@link TextsAreTranslated}).
 *
 * <p>The road is the one those go by ({@link Translator}): its key, its address in Europe, its term, and its silence when
 * it fails. What goes out are the lines of the section that changed ({@link EnglishOfASection}), read off the saved draft
 * and not taken from the request, so nothing but a page can be sent from here. A translation that broke what stands in
 * the text, or changed an address, is thrown away, as everywhere ({@link TranslatedText#keepsTheAddresses}).
 *
 * <p><b>Nothing of the text is written.</b> The proposal is put before the person, who takes it, changes it or leaves it,
 * and it is the saving of the draft that says whose English it is. What is written is who asked and how many characters
 * went ({@link PageTranslationAllowance}), and it is written before they go. And <b>nothing is held</b> while the service
 * is waited on: this route opens no transaction, so a service that takes the whole of its term keeps no row and no
 * connection.
 *
 * <p><b>Two limits</b> (security review of PR 982, S3): so many characters for the whole portal in thirty days, answered as
 * the spent quota it is a share of, and so many requests for one account in an hour ({@link AttemptsAtTheDoor#aProposal}),
 * answered 429. Only what would go to the service is counted by either.
 */
@RestController
class PageTranslationApi {

	/** The draft has no such section, or the section says nothing in Serbian. */
	static final String THERE_IS_NOTHING_TO_TRANSLATE = "thereIsNothingToTranslate";

	/** More lines and cells than one request to the translator may carry. */
	static final String THERE_IS_TOO_MUCH_TO_TRANSLATE = "thereIsTooMuchToTranslate";

	/** The translator is switched off on this installation, was not reached, or refused. */
	static final String THE_TRANSLATOR_DID_NOT_ANSWER = "theTranslatorDidNotAnswer";

	/** The free characters of this month are spent, by the texts of the whole portal together, or the share of them the
	 *  proposals may take is; for the person who asks it is one thing, and it is not mended by asking again. */
	static final String THE_TRANSLATION_QUOTA_IS_SPENT = "theTranslationQuotaIsSpent";

	/** What it answered cannot be used: a link, bold or a cell of the original did not come back, or it is empty. */
	static final String THE_TRANSLATION_CANNOT_BE_USED = "theTranslationCannotBeUsed";

	private final JdbcClient db;

	private final PageDrafts drafts;

	private final PageVersions versions;

	private final Translator translator;

	private final PageTranslationAllowance allowance;

	private final AttemptsAtTheDoor door;

	private final OneDraftAtATime drafting;

	private final PagesInBoxes inBoxes;

	PageTranslationApi(JdbcClient db, PageDrafts drafts, PageVersions versions, Translator translator,
			PageTranslationAllowance allowance, AttemptsAtTheDoor door, OneDraftAtATime drafting, PagesInBoxes inBoxes) {
		this.inBoxes = inBoxes;
		this.drafting = drafting;
		this.allowance = allowance;
		this.door = door;
		this.db = db;
		this.versions = versions;
		this.drafts = drafts;
		this.translator = translator;
	}

	/**
	 * @param revision the draft the writer has in front of him, saved: what is translated is what is kept there
	 * @param section  the key of the section, or of the box where the draft is asked for in boxes
	 */
	record ToTranslate(Long revision, String section) {
	}

	/**
	 * Everything in which this differs from the English of the draft is named, whether it was translated now or stood
	 * somewhere before: he who takes a proposal reads what it changes, and nothing else changes.
	 *
	 * @param englishOrigin   whose the section is where the proposal is taken: a machine's where any line of it is one that
	 *                        nobody has read
	 * @param headingProposed whether the heading was translated now
	 * @param proposed        the lines of the English text that were, counted from one
	 * @param headingChanged  how the heading differs from the draft, or null; its line is 1
	 * @param changed         the lines that are not in the draft as they are here, {@code proposed} among them
	 * @param dropped         the English of the draft that is not here because its Serbian is gone
	 */
	record Proposed(String section, Words en, String englishOrigin, boolean headingProposed, List<Integer> proposed,
			Changed headingChanged, List<Changed> changed, List<String> dropped) {

		static Proposed of(String section, Proposal proposal) {
			return new Proposed(section, proposal.en(), proposal.byAMachine() ? PageText.BY_A_MACHINE : PageText.BY_A_PERSON,
					proposal.headingChanged() != null && isTranslated(proposal.headingChanged()),
					proposal.changed().stream().filter(Proposed::isTranslated).map(Changed::line).toList(),
					proposal.headingChanged(), proposal.changed(), proposal.dropped());
		}

		private static boolean isTranslated(Changed line) {
			return EnglishOfASection.TRANSLATED.equals(line.from());
		}
	}

	@PostMapping("/api/pages/{slug}/draft/translated")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> translate(@AuthenticationPrincipal WhoIsAsking.Member asking, @PathVariable String slug,
			@RequestParam(required = false) String as, WhatWasSent<ToTranslate> sent, HttpServletResponse response)
			throws IOException {
		boolean boxes = PagesInBoxes.isAskedAs(as);
		Optional<Long> page = db.sql("select id from static_page where slug = ?").param(slug).query(Long.class).optional();

		if (page.isEmpty()) {
			return PageWriteApi.away(response);
		}

		ToTranslate asked = sent.read();

		if (asked == null || asked.revision() == null || asked.section() == null) {
			return refused(HttpStatus.BAD_REQUEST, PageWriteApi.THE_FORM_IS_NOT_COMPLETE, null);
		}

		Found found = drafting.inTurn(turn -> drafts.of(page.get(), turn)
				.map(draft -> new Found(draft.revision(), englishOf(slug, asked.section(), inBoxes.as(boxes, slug, draft)))).orElse(new Found(0, null)));

		if (found.revision() == 0 || found.revision() != asked.revision()) {
			return refused(HttpStatus.CONFLICT, PageWriteApi.THE_DRAFT_HAS_MOVED_ON, found.revision());
		}

		if (found.english() == null) {
			return refused(HttpStatus.BAD_REQUEST, THERE_IS_NOTHING_TO_TRANSLATE, null);
		}

		EnglishOfASection english = found.english();
		List<String> texts = english.texts();

		if (texts.size() > EnglishOfASection.TEXTS_AT_MOST) {
			return refused(HttpStatus.BAD_REQUEST, THERE_IS_TOO_MUCH_TO_TRANSLATE, null);
		}

		Optional<ResponseEntity<PageWriteApi.Refused>> tooMany = texts.isEmpty() ? Optional.empty()
				: door.aProposal(asking.account(), new PageWriteApi.Refused(EmailConfirmationApi.TOO_MANY_ATTEMPTS, null, null,
						null, null, null));

		if (tooMany.isPresent()) {
			return tooMany.get();
		}

		Translator.InEnglish answered = inEnglish(asking.account(), texts);

		if (answered.texts().size() != texts.size()) {
			return refused(HttpStatus.SERVICE_UNAVAILABLE,
					answered.quotaIsSpent() ? THE_TRANSLATION_QUOTA_IS_SPENT : THE_TRANSLATOR_DID_NOT_ANSWER, null);
		}

		for (int at = 0; at < texts.size(); at++) {
			if (!TranslatedText.keepsTheAddresses(texts.get(at), answered.texts().get(at))) {
				return refused(HttpStatus.SERVICE_UNAVAILABLE, THE_TRANSLATION_CANNOT_BE_USED, null);
			}
		}

		Optional<Proposal> proposal = english.with(answered.texts());

		if (proposal.isEmpty()) {
			return refused(HttpStatus.SERVICE_UNAVAILABLE, THE_TRANSLATION_CANNOT_BE_USED, null);
		}

		return ResponseEntity.ok(Proposed.of(asked.section(), proposal.get()));
	}

	/** @param english what there is to ask about the section, or null where it says nothing in Serbian */
	private record Found(long revision, EnglishOfASection english) {
	}

	private EnglishOfASection englishOf(String slug, String key, PageDrafts.Saved draft) {
		Section section = draft.text().sectionOf(key);

		return section == null || (section.sr().heading().isBlank() && section.sr().body().isBlank()) ? null
				: draft.draft().englishOf(key, draft.articles() == null ? versions.textOf(draft.basedOn().id()).undated().text()
						: inBoxes.of(slug, draft.basedOn()).boxes().text());
	}

	private Translator.InEnglish inEnglish(long account, List<String> texts) {
		if (texts.isEmpty()) {
			return new Translator.InEnglish(List.of(), false, false);
		}

		Optional<Long> taken = allowance.taken(account, texts.stream().mapToInt(String::length).sum());

		if (taken.isEmpty()) {
			return new Translator.InEnglish(List.of(), true, false);
		}

		Translator.InEnglish answered = translator.intoEnglish(texts).join();

		if (!answered.mayBeCounted()) {
			allowance.givenBack(taken.get());
		}

		return answered;
	}

	private static ResponseEntity<?> refused(HttpStatus status, String reason, Long revision) {
		return ResponseEntity.status(status).body(new PageWriteApi.Refused(reason, revision, null, null, null, null));
	}
}
