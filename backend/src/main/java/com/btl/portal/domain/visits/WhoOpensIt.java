package com.btl.portal.domain.visits;

import java.util.regex.Pattern;

/**
 * WHAT A BROWSER SAYS IT IS, read into the only two facts the count of visits has any use for: whether it
 * is a machine, and whether it is a phone. The line itself is kept nowhere.
 *
 * <p><b>A machine that says it is an ordinary browser is counted</b>, and nothing here can tell it from one.
 */
public final class WhoOpensIt {

	/** What machines that read pages call themselves, and the tools they are written in. */
	private static final Pattern A_MACHINE = Pattern.compile(
			"bot|crawl|spider|slurp|scrap|headless|lighthouse|pagespeed|preview|monitor|facebookexternalhit|facebookcatalog"
					+ "|whatsapp|curl|wget|python|java/|okhttp|axios|node|go-http|postman|playwright|puppeteer|selenium",
			Pattern.CASE_INSENSITIVE);

	/** Every phone says „Mobile"; an Android tablet leaves it out, and an iPad that says it says iPad too. */
	private static final Pattern A_PHONE = Pattern.compile("^(?!.*(?:iPad|Tablet)).*Mobi", Pattern.CASE_INSENSITIVE);

	private WhoOpensIt() {
	}

	/** Whether this is a machine; one that says nothing of itself is taken for one, for every browser says. */
	public static boolean isAMachine(String userAgent) {
		return userAgent == null || userAgent.isBlank() || A_MACHINE.matcher(userAgent).find();
	}

	/** Whether this is a phone. A tablet is not, and neither is a phone asked to show pages as a computer does. */
	public static boolean isAPhone(String userAgent) {
		return A_PHONE.matcher(userAgent).find();
	}
}
