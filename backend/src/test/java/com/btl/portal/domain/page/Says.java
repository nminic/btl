package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;

import java.util.Set;
import java.util.stream.Collectors;

/** What a writer sends with a save, for the cases that ask about the words and not about what he says of them. */
public final class Says {

	private Says() {
	}

	/** He pressed „Pregledano” over a section that carries the mark, and over no other. */
	public static PageDraft.Sent said(PageText text) {
		return new PageDraft.Sent(text, text.sections().stream().filter(Section::englishReviewed).map(Section::key).collect(Collectors.toSet()));
	}

	/** He pressed nothing. */
	public static PageDraft.Sent nothing(PageText text) {
		return new PageDraft.Sent(text, Set.of());
	}
}
