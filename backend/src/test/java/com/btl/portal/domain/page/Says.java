package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;

import java.util.function.Function;
import java.util.stream.Collectors;

/** What a writer sends with a save, for the cases that ask about the words and not about what he says of them. */
public final class Says {

	private Says() {
	}

	/** He pressed „Pregledano” over a section that carries the mark, and typed in the English of every other. */
	public static PageDraft.Sent said(PageText text) {
		return with(text, section -> section.englishReviewed() ? EnglishRead.SAID : EnglishRead.WRITTEN);
	}

	/** The same of every section. */
	public static PageDraft.Sent of(EnglishRead read, PageText text) {
		return with(text, section -> read);
	}

	private static PageDraft.Sent with(PageText text, Function<Section, EnglishRead> read) {
		return new PageDraft.Sent(text, text.sections().stream().collect(Collectors.toMap(Section::key, read)));
	}
}
