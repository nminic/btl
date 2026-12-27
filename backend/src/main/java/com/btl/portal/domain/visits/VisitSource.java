package com.btl.portal.domain.visits;

import java.util.Arrays;
import java.util.Optional;

/**
 * WHERE A VISIT CAME FROM, in five words. The browser reads it off what it was given and says one of
 * these; the address of the other site never leaves the browser.
 */
public enum VisitSource {

	/** A typed address, a message, a letter, or a browser that would not say. */
	DIRECT("direct"),

	FACEBOOK("facebook"),

	SEARCH("search"),

	/** Any other site. */
	SITE("site"),

	/** The portal opened again from the portal: a refresh, a return, a new tab. Never counted as a visit. */
	REOPENED("reopened");

	private final String code;

	VisitSource(String code) {
		this.code = code;
	}

	/** The word, as the tables have it. */
	public String code() {
		return code;
	}

	/** The source this word names, or nothing where there is none. */
	public static Optional<VisitSource> of(String said) {
		return Arrays.stream(values()).filter(one -> one.code.equals(said)).findFirst();
	}
}
