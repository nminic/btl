package com.btl.portal.web;

import com.btl.portal.domain.page.PageBoxes;
import com.btl.portal.domain.page.PageDraft;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.PageText.Section;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.Set;
import java.util.stream.Collectors;

/**
 * THE VERSIONS AND THE DRAFTS OF THE WRITTEN PAGES IN THE TWO FORMS THEY ARE EDITED IN: section by section, as the screen
 * has done since V129, and box by box ({@link PageBoxes}), for whoever asks with {@code ?as=boxes}.
 *
 * <p><b>A draft is kept in the form it was last saved in and read in the one it is asked for in.</b> So neither a draft that
 * stood on the day the boxes came nor a window left open since then is a text nobody can open: the words are the same in
 * both, and what one form says and the other cannot (which article has which key) is found again from the version the
 * draft was written from. Reading writes nothing.
 */
@Component
class PagesInBoxes {

	private final PageVersions versions;

	PagesInBoxes(PageVersions versions) {
		this.versions = versions;
	}

	/** Whether this is asked box by box. Nothing says no, and any other word is one this server does not know. */
	static boolean isAskedAs(String form) {
		if (form == null || "boxes".equals(form)) {
			return form != null;
		}

		throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
	}

	/** A version, taken apart. */
	PageBoxes.Published of(String slug, PageVersions.Version version) {
		return PageBoxes.of(slug, versions.textOf(version.id()), versions.outlinesOf(version.id()), null);
	}

	/** The boxes of a draft that is kept in them. */
	static PageBoxes boxesOf(String slug, PageDrafts.Saved draft) {
		return new PageBoxes(slug, draft.text(), draft.articles());
	}

	/** A draft as it is asked for: as it stands, or as it would be had it been written in the other form. */
	PageDrafts.Saved as(boolean boxes, String slug, PageDrafts.Saved draft) {
		if (boxes == (draft.articles() != null)) {
			return draft;
		}

		if (boxes) {
			PageBoxes.Published version = of(slug, draft.basedOn());
			PageBoxes taken = PageBoxes.of(slug, draft.text(), null, version).boxes();

			return in(draft, PageDraft.begun(version.boxes().text()).saved(sentAsItStands(taken.text()), version.boxes().text()),
					taken.articles());
		}

		PageText version = versions.textOf(draft.basedOn().id()).undated().text();

		return in(draft, PageDraft.begun(version).saved(sentAsItStands(boxesOf(slug, draft).composed().text()), version), null);
	}

	private static PageDraft.Sent sentAsItStands(PageText text) {
		return new PageDraft.Sent(text, text.sections().stream().filter(Section::englishReviewed).map(Section::key)
				.collect(Collectors.toSet()));
	}

	private static PageDrafts.Saved in(PageDrafts.Saved draft, PageDraft words, Set<String> articles) {
		return new PageDrafts.Saved(draft.revision(), draft.basedOn(), words, articles, draft.savedAt(), draft.savedBy());
	}
}
