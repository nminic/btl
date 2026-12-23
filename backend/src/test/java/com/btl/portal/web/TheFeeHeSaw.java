package com.btl.portal.web;

/**
 * THE BODY OF {@code POST /api/me/membership}: what the sentence beside „Aktiviraj članstvo” said comes off his
 * balance.
 *
 * <p>Written as figures the case names and never read off the invoice at the moment of the press: a case that read
 * them there would send whatever stands, which is what the route is written against. A case about something else
 * (a lock, a letter, a category) names the fee of the day its clock stands on.
 */
final class TheFeeHeSaw {

	private TheFeeHeSaw() {
	}

	/** @param amount as JSON writes a number, so a case can say {@code 4200} and {@code 4200.00} */
	static String body(String amount, String currency) {
		return "{\"seen\": {\"amount\": " + amount + ", \"currency\": \"" + currency + "\"}}";
	}
}
