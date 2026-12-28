package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.visits.FacebookPost;
import com.btl.portal.domain.visits.VisitSource;
import com.btl.portal.domain.visits.VisitedPage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;

/**
 * ADDS ONE TO THE TOTALS OF THE DAY (V145), and does nothing else with a visit: nothing it is given names
 * anybody, and nothing it writes is a row about one visit.
 *
 * <p><b>Each total is one statement of its own and no transaction is put around them.</b> Two people going
 * from A to B and from B to A add to the same two rows in the opposite order, and inside one transaction that
 * is a deadlock. What it costs is that a server stopped between two of them leaves one total ahead of another by one.
 *
 * <p><b>Off until the server is told to count</b> ({@code btl.visits.counting}), because the privacy policy has to
 * say so on the same day.
 */
@Component
class VisitCounter {

	private static final Logger LOG = LoggerFactory.getLogger(VisitCounter.class);

	/** How many different posts one day may be given, so that invented marks cannot fill the table. */
	static final int MOST_POSTS_A_DAY = 40;

	/** The source of a registration whose browser said nothing of a visit. */
	static final String UNKNOWN = "unknown";

	private final JdbcClient db;

	private final Clock clock;

	private final boolean counting;

	VisitCounter(JdbcClient db, Clock clock, @Value("${btl.visits.counting}") String counting) {
		this.db = db;
		this.clock = clock;
		this.counting = told(counting);
	}

	/** A visit as the totals know it: the five words its row stands under. */
	record Visit(LocalDate day, VisitSource source, VisitedPage first, boolean signedIn, boolean onPhone) {
	}

	/**
	 * THE SWITCH SAYS {@code true} OR {@code false}, TO THE LETTER. Read as a boolean it took „on", „yes" and „1" for
	 * a yes, and a word it did not know stopped the start with a sentence about types (review of PR 1092); both stacks
	 * promise that only {@code true} counts.
	 */
	static boolean told(String counting) {
		if (!"true".equals(counting) && !"false".equals(counting)) {
			throw new IllegalStateException("btl.visits.counting is \"" + counting + "\": it is \"true\", which counts "
					+ "visits, or \"false\", which does not. A stack sets it by PROD_VISITS_COUNTING or QA_VISITS_COUNTING.");
		}

		return "true".equals(counting);
	}

	boolean isCounting() {
		return counting;
	}

	LocalDate today() {
		return now().toLocalDate();
	}

	/** A visit begun now. {@code again} is the page it was already on, read once more, which opens nothing. */
	Visit begin(VisitSource source, VisitedPage first, String post, boolean again, boolean signedIn, boolean onPhone) {
		ZonedDateTime now = now();
		Visit visit = new Visit(now.toLocalDate(), source, first, signedIn, onPhone);

		db.sql("insert into visit_day (day, source, first_page, signed_in, on_phone, visits, opened_registration)"
						+ " values (?, ?, ?, ?, ?, 1, ?) on conflict on constraint visit_day_pk do update"
						+ " set visits = visit_day.visits + 1,"
						+ " opened_registration = visit_day.opened_registration + excluded.opened_registration")
				.params(visit.day(), source.code(), first.code(), signedIn, onPhone,
						first == VisitedPage.REGISTER ? 1 : 0)
				.update();

		if (!again) {
			opened(visit, first);
		}

		if (source != VisitSource.REOPENED) {
			db.sql("insert into visit_hour (day, hour, visits) values (?, ?, 1)"
							+ " on conflict on constraint visit_hour_pk do update set visits = visit_hour.visits + 1")
					.params(visit.day(), now.getHour()).update();
			FacebookPost.of(post, visit.day()).ifPresent(one -> aVisitFrom(one, visit.day()));
		}

		return visit;
	}

	/**
	 * Another page of a visit. The total of the visit may say „went on" and „opened the registration" once each, and
	 * whoever asks knows which time this is; a row is never let past its own number of visits, whatever is asked.
	 */
	void goOn(Visit visit, VisitedPage from, VisitedPage to, boolean second, boolean firstForm) {
		opened(visit, to);

		db.sql("insert into visit_page_day (day, page, signed_in, went_on) values (?, ?, ?, 1)"
						+ " on conflict on constraint visit_page_day_pk do update set went_on = visit_page_day.went_on + 1")
				.params(visit.day(), from.code(), visit.signedIn()).update();

		if (second) {
			once(visit, "went_on");
		}

		if (firstForm && to == VisitedPage.REGISTER) {
			once(visit, "opened_registration");
		}
	}

	/**
	 * A registration that was written, under the source its browser said, or under none. It never answers anybody:
	 * a total that could not be written is no reason to tell a new member that his registration failed.
	 */
	void aRegistration(String source, String post) {
		if (!counting) {
			return;
		}

		LocalDate day = today();

		try {
			db.sql("insert into visit_registration_day (day, source, registrations) values (?, ?, 1)"
							+ " on conflict on constraint visit_registration_day_pk do update"
							+ " set registrations = visit_registration_day.registrations + 1")
					.params(day, VisitSource.of(source).map(VisitSource::code).orElse(UNKNOWN)).update();

			/* Only for a post somebody already came through, so that a registration can invent none. */
			FacebookPost.of(post, day).ifPresent(one -> db
					.sql("insert into visit_post_day (day, post, registrations) select ?, ?, 1"
							+ " where exists (select 1 from visit_post_day where post = ?)"
							+ " on conflict on constraint visit_post_day_pk do update"
							+ " set registrations = visit_post_day.registrations + 1")
					.params(day, one.mark(), one.mark()).update());
		}
		catch (DataAccessException theTotalIsNotWritten) {
			LOG.warn("a registration was written and not added to the totals of the day ({})",
					theTotalIsNotWritten.getClass().getSimpleName());
		}
	}

	private void opened(Visit visit, VisitedPage page) {
		db.sql("insert into visit_page_day (day, page, signed_in, opened) values (?, ?, ?, 1)"
						+ " on conflict on constraint visit_page_day_pk do update set opened = visit_page_day.opened + 1")
				.params(visit.day(), page.code(), visit.signedIn()).update();
	}

	private void once(Visit visit, String total) {
		db.sql("update visit_day set " + total + " = " + total + " + 1 where day = ? and source = ? and first_page = ?"
						+ " and signed_in = ? and on_phone = ? and " + total + " < visits")
				.params(visit.day(), visit.source().code(), visit.first().code(), visit.signedIn(), visit.onPhone())
				.update();
	}

	private void aVisitFrom(FacebookPost post, LocalDate day) {
		db.sql("insert into visit_post_day (day, post, visits) select ?, ?, 1"
						+ " where exists (select 1 from visit_post_day where day = ? and post = ?)"
						+ " or (select count(*) from visit_post_day where day = ?) < ?"
						+ " on conflict on constraint visit_post_day_pk do update set visits = visit_post_day.visits + 1")
				.params(day, post.mark(), day, post.mark(), day, MOST_POSTS_A_DAY).update();
	}

	private ZonedDateTime now() {
		return clock.instant().atZone(SeasonClock.ZONE);
	}
}
