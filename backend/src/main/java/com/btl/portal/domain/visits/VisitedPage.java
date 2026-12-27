package com.btl.portal.domain.visits;

import java.util.Arrays;
import java.util.Optional;

/**
 * THE KINDS OF PAGES A VISIT IS COUNTED BY, a closed list: which kind was opened, and never whose or
 * which one. There is no address, no member number and no name of an event anywhere on this road.
 *
 * <p>The words are the {@code seoKey} of each route in {@code frontend/src/app/routes.ts}, and
 * {@code VisitedPagesAreTheRoutesTest} holds the two against each other both ways, so a page added to
 * the router and not to this list fails there instead of going uncounted.
 */
public enum VisitedPage {

	ADMIN("admin"),
	ADMIN_EVENTS("adminEvents"),
	ADMIN_LEAGUES("adminLeagues"),
	ADMIN_MODERATORS("adminModerators"),
	ADMIN_PAGES("adminPages"),
	ADMIN_PRICING("adminPricing"),
	ADMIN_ROSTER("adminRoster"),
	ADMIN_SPONSORS("adminSponsors"),
	ADMIN_TEAMS("adminTeams"),
	ADMIN_VISITS("adminVisits"),
	CALENDAR("calendar"),
	CALENDAR_DAY("calendarDay"),
	COMPETITOR("competitor"),
	COMPETITOR_AWARDS("competitorAwards"),
	COMPETITOR_DATA("competitorData"),
	COMPETITORS("competitors"),
	CONFIRM_ADDRESS("confirmAddress"),
	CONFIRM_NEW_ADDRESS("confirmNewAddress"),
	EARLIER_VERSION("earlierVersion"),
	EARLIER_VERSIONS("earlierVersions"),
	EDIT_TEAM("editTeam"),
	EVENT("event"),
	FORGOTTEN_PASSWORD("forgottenPassword"),
	HOME("home"),
	LEAGUE("league"),
	LEAGUE_RESULTS("leagueResults"),
	LEAGUES("leagues"),
	MEMBERSHIP("membership"),
	MESSAGE("message"),
	MESSAGES("messages"),
	MY_DATA("myData"),
	MY_PROFILE("myProfile"),
	MY_RESULTS("myResults"),
	NEW_PASSWORD("newPassword"),
	NEW_RESULT("newResult"),
	NOT_FOUND("notFound"),
	PHONE_CALENDAR("phoneCalendar"),
	PRIVACY("privacy"),
	PROPOSE_TEAM("proposeTeam"),
	RATE_EVENT("rateEvent"),
	REGISTER("register"),
	REPORT_RESULT("reportResult"),
	RULEBOOK("rulebook"),
	SETTINGS("settings"),
	SIGN_IN("signIn"),
	TABLE("table"),
	TEAM("team"),
	TEAMS("teams"),
	TERMS("terms"),
	TOP_BOARDS("topBoards"),
	UNNUMBERED_MEMBER_DATA("unnumberedMemberData");

	private final String code;

	VisitedPage(String code) {
		this.code = code;
	}

	/** The word, as the router and the tables have it. */
	public String code() {
		return code;
	}

	/** The kind this word names, or nothing where no page is called that. */
	public static Optional<VisitedPage> of(String said) {
		return Arrays.stream(values()).filter(one -> one.code.equals(said)).findFirst();
	}
}
