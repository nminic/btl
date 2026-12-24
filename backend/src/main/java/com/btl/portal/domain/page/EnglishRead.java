package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;

/**
 * WHAT THE WRITER SAYS OF THE ENGLISH OF A SECTION WITH A SAVE. Never a mark: whether the section is reviewed is worked out
 * ({@link PageDraft#saved}), and this is the half of it that only the screen knows. Two texts do not say which of them was
 * typed first, and an English put right a moment before its Serbian changed is one that nobody read against it (review of
 * PR 985, round 2, V2).
 */
public enum EnglishRead {

	/** He pressed „Pregledano”, or left the English as it is, over the two texts that are sent. */
	SAID,

	/** He typed in the English after the last change of the Serbian, and said nothing of the whole. */
	WRITTEN,

	/** Nobody read the English against this Serbian. */
	NO;

	/** What was sent under that name, if it is one of the three. */
	public static Optional<EnglishRead> named(String sent) {
		return Arrays.stream(values()).filter(one -> one.name().toLowerCase(Locale.ROOT).equals(sent)).findFirst();
	}

	/**
	 * What is taken of it. „Pregledano” that comes with another Serbian over the same English is not: the screen may have
	 * sent it before it heard of that change (review of PR 985, V1), and says it again with the next save.
	 *
	 * @param was the section as it stood one save ago
	 */
	EnglishRead taken(Section was, Section now) {
		return this == SAID && !was.sr().equals(now.sr()) && was.en().equals(now.en()) ? NO : this;
	}
}
