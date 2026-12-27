package com.btl.portal.web;

import com.btl.portal.domain.visits.VisitSource;
import com.btl.portal.domain.visits.VisitedPage;
import com.btl.portal.domain.visits.WhoOpensIt;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Optional;
import java.util.Set;

/**
 * THE PORTAL SAYING THAT A PAGE WAS OPENED, by anybody, signed in or not.
 *
 * <p><b>Only words of closed lists are taken</b> ({@link VisitedPage}, {@link VisitSource}) and the mark of a post
 * in its one shape; everything else is 400 and nothing is written. An address, a name or a number of a member has no
 * field here to arrive in.
 *
 * <p><b>Whether the visit is signed in is read off the session when it begins</b> and answered back, and the browser
 * repeats it with every page after that, because a visit belongs to one side for as long as it lasts: somebody who
 * signs in half way stays where he began. What it repeats is not who he is, only which of two totals to add to, and
 * a caller who lies about it could as well have begun another visit.
 *
 * <p><b>204 means that nothing was counted</b>: the server is not counting, a machine asked, or whoever is signed in
 * runs the portal; and a browser told so when its visit was to begin says no more until it is opened again. 200 is a
 * page counted, with the visit in the body where it began one, which a page opened after midnight does as well.
 *
 * <p>Nothing about the caller is kept or logged: no address, no account, no line his browser introduces itself with.
 * How often one caller may ask is {@code frontend/nginx.conf}'s, which writes this address in no log.
 */
@RestController
class VisitCountApi {

	/** Those who run the portal, whose own visits are not visits. */
	private static final Set<String> RUNS_THE_PORTAL = Set.of("moderator", "superadmin");

	private final VisitCounter counter;

	VisitCountApi(VisitCounter counter) {
		this.counter = counter;
	}

	/** What the browser was told when the visit began, and what it began as. */
	record Begun(LocalDate day, String source, String page, Boolean signedIn) {
	}

	/**
	 * @param page   the kind of page opened
	 * @param source where the visit came from; only for one that begins
	 * @param post   the mark of the Facebook post it came through, if there was one; only for one that begins
	 * @param again  the same page read once more by a refresh; only for one that begins
	 * @param begun  the visit this page belongs to, and nothing where it begins one
	 * @param from   the kind of page it was opened from
	 * @param second whether it is the second page of the visit
	 * @param form   whether the visit had not opened the registration before
	 */
	record Opened(String page, String source, String post, Boolean again, Begun begun, String from, Boolean second,
			Boolean form) {
	}

	/** A visit begun: its day in Belgrade, whether it is a signed in one, and where it is counted as coming from. */
	record Answer(LocalDate day, boolean signedIn, String source) {
	}

	@PostMapping("/api/visits")
	ResponseEntity<Answer> count(@RequestBody Opened said,
			@RequestHeader(name = HttpHeaders.USER_AGENT, required = false) String browser,
			@AuthenticationPrincipal WhoIsAsking.Member who) {

		Optional<VisitedPage> page = VisitedPage.of(said.page());
		boolean begins = said.begun() == null;
		Optional<VisitSource> source = VisitSource.of(begins ? said.source() : said.begun().source());
		Optional<VisitedPage> first = begins ? page : VisitedPage.of(said.begun().page());
		Optional<VisitedPage> from = begins ? page : VisitedPage.of(said.from());

		if (page.isEmpty() || source.isEmpty() || first.isEmpty() || from.isEmpty()
				|| (!begins && (said.begun().day() == null || said.begun().signedIn() == null))) {
			return ResponseEntity.badRequest().build();
		}

		if (!counter.isCounting() || WhoOpensIt.isAMachine(browser)
				|| (who != null && RUNS_THE_PORTAL.contains(who.role()))) {
			return ResponseEntity.noContent().build();
		}

		boolean onPhone = WhoOpensIt.isAPhone(browser);

		if (begins) {
			return begun(counter.begin(source.get(), page.get(), said.post(), Boolean.TRUE.equals(said.again()),
					who != null, onPhone));
		}

		/* LEFT OPEN OVER MIDNIGHT: the owner's „ista osoba koja dođe sutra broji se ponovo". Where it came from today
		   nobody said, and yesterday's answer is not today's. */
		if (!said.begun().day().equals(counter.today())) {
			return begun(counter.begin(VisitSource.DIRECT, page.get(), null, false, who != null, onPhone));
		}

		counter.goOn(new VisitCounter.Visit(said.begun().day(), source.get(), first.get(), said.begun().signedIn(), onPhone),
				from.get(), page.get(), Boolean.TRUE.equals(said.second()), Boolean.TRUE.equals(said.form()));

		return ResponseEntity.ok().build();
	}

	private static ResponseEntity<Answer> begun(VisitCounter.Visit visit) {
		return ResponseEntity.ok(new Answer(visit.day(), visit.signedIn(), visit.source().code()));
	}
}
