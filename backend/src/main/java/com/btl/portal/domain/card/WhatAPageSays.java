package com.btl.portal.domain.card;

import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.ResourceBundle;

/**
 * THE WORDS OF THE TITLE AND THE DESCRIPTION OF A PAGE, which the server writes into the head of its first answer.
 *
 * <p>A copy of {@code seo} in the dictionaries of the frontend, under the same keys, and no words of its own: what a
 * network and a search engine read in the first answer is what the browser writes there a moment later
 * ({@code app/head.ts}). {@code PagePreviewApiTest} reads the dictionaries and holds the two equal, key for key.
 */
public final class WhatAPageSays {

	private static final Map<WhatACardSays, ResourceBundle> WORDS = new EnumMap<>(Map.of(
			WhatACardSays.SERBIAN, ResourceBundle.getBundle("previews.sr", Locale.ROOT),
			WhatACardSays.ENGLISH, ResourceBundle.getBundle("previews.en", Locale.ROOT)));

	private WhatAPageSays() {
	}

	/** The sentence under a key, with every {@code {name}} of it replaced by the value of that name. */
	public static String say(WhatACardSays language, String key, Map<String, String> values) {
		String sentence = WORDS.get(language).getString(key);

		/* Each value is put in once and is never read again, so a name of an event which itself says `{city}` stays
		   as it was written. */
		StringBuilder said = new StringBuilder();
		int at = 0;

		for (int open = sentence.indexOf('{'); open >= 0; open = sentence.indexOf('{', at)) {
			int close = sentence.indexOf('}', open);

			said.append(sentence, at, open).append(Objects.requireNonNull(values.get(sentence.substring(open + 1, close)), key));
			at = close + 1;
		}

		return said.append(sentence.substring(at)).toString();
	}
}
