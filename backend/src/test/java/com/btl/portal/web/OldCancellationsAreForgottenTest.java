package com.btl.portal.web;

import com.btl.portal.domain.token.SecretToken;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

/** What is told no more is kept no more, and it is the same line the calendar draws ({@link MyCalendarApiTest}). */
class OldCancellationsAreForgottenTest extends ACalendarOfACase {

	@Autowired
	private OldCancellationsAreForgotten run;

	private void cancelled(long event, Long member, String lastDay, String cancelledAtByUtc) {
		db.sql("insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)"
						+ " values (?, ?, 'Obrisana', ?::date, ?::date, (? || '+00')::timestamptz)")
				.params(event, member, lastDay, lastDay, cancelledAtByUtc).update();
	}

	/** Sixty days after the later of its last day and the day in Belgrade it was deleted on; today is 15.09.2026. */
	@Test
	void whatIsPastItsSixtyDaysGoesAndTheRestStays() {
		long member = idOf(ASKER);
		db.sql("insert into calendar_address (competitor_id, contents, salt, token_hash) values (?, 'mine', ?, ?)")
				.params(member, SecretToken.fresh().secret(), SecretToken.fresh().hash()).update();

		cancelled(134101, member, "2026-07-17", "2026-01-01 12:00");
		cancelled(134102, member, "2026-07-16", "2026-01-01 12:00");
		cancelled(134103, null, "2026-02-02", "2026-07-16 22:30");
		cancelled(134104, null, "2026-02-02", "2026-07-16 21:30");
		cancelled(134105, idOf(SOMEBODY_ELSE), "2027-07-17", "2026-09-01 12:00");

		run.forget();

		/* Of this case only: other classes delete events of theirs and commit, and those are told of still. */
		assertThat(db.sql("select event_id from calendar_cancelled where event_id between 134101 and 134105"
						+ " order by event_id").query(Long.class).list())
				.as("the fifth is of a member without a calendar").containsExactly(134101L, 134103L);
	}
}
