package com.btl.portal.domain.course;

import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/** What stands at a point beside a course. */
public enum PointKind {

	AID("aid"), CONTROL("control"), OTHER("other");

	/** Hungarian, Serbian and English, which are the languages the organisers of the league's races write in. */
	private static final Pattern SAYS_AID = Pattern.compile("friss[ií]t|okrep|osvež|refresh|\\baid\\b|\\bwater\\b|\\bvoda\\b"
			+ "|\\bv[ií]z\\b|\\bfood\\b|\\btea\\b");

	private static final Pattern SAYS_CONTROL = Pattern.compile("ellen[oőö]rz|kontrol|control|check ?point|\\bcp ?\\d*\\b|\\bkt ?\\d");

	private final String code;

	PointKind(String code) {
		this.code = code;
	}

	public String code() {
		return code;
	}

	public static Optional<PointKind> of(String code) {
		for (PointKind one : values()) {
			if (one.code.equals(code)) {
				return Optional.of(one);
			}
		}

		return Optional.empty();
	}

	/** A guess the administration confirms or changes; whoever feeds at a control is still an aid station. */
	static PointKind guessedFrom(String words) {
		String said = words.toLowerCase(Locale.ROOT);

		if (SAYS_AID.matcher(said).find()) {
			return AID;
		}

		return SAYS_CONTROL.matcher(said).find() ? CONTROL : OTHER;
	}
}
