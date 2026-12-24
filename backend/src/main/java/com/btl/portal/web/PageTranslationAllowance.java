package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

/**
 * HOW MUCH OF THE FREE MONTH THE PROPOSALS OF ENGLISH FOR THE WRITTEN PAGES MAY TAKE, all of the portal's together.
 *
 * <p>The translator gives two million characters a month, and what the members write is translated out of the same ones
 * ({@link TextsAreTranslated}). Two hundred thousand in thirty days leave that nine tenths; it is all four pages more
 * than four times over. The number was set on 23.12.2026 after the security review of PR 982 (S3) and is not the owner's word.
 *
 * <p><b>The characters are taken before they are sent, and written before they are summed.</b> The row goes in first and is
 * committed, and only then is everything that counts read, that row with it. So of two requests in one instant the one
 * whose row was committed second reads both, and the two cannot pass the limit together. In the last characters both may
 * read both and both be refused, and one of them is let in when he asks again: that is the side to be wrong on.
 *
 * <p><b>Two statements and no transaction around them</b>, on purpose. A transaction opened while a request is answered
 * keeps its connection until the answer is sent ({@code spring.jpa.open-in-view}), so it would be held for the whole of
 * the term of the service; measured in {@code PageTranslationApiTest#nothingIsHeldWhileTheServiceIsWaitedOn}.
 *
 * <p>They are given back where the service is known not to have counted them
 * ({@link Translator.InEnglish#mayBeCounted}). A request the portal went down in the middle of stays counted.
 *
 * <p><b>The row is the trail as well</b>: who asked, when, and for how many characters, and not one word of the text. It
 * is deleted once it is no longer counted, so nobody is remembered longer than the count needs him. Thirty days is also
 * what the privacy policy gives the records kept „Bezbednost i otkrivanje zloupotreba".
 */
@Component
class PageTranslationAllowance {

	static final int AT_MOST = 200_000;

	static final Duration OVER = Duration.ofDays(30);

	private final JdbcClient db;

	private final Clock clock;

	PageTranslationAllowance(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	/** @return the key of what was taken, or nothing where there is not that much left, and then nothing is taken */
	Optional<Long> taken(long account, int characters) {
		long taken = db.sql("insert into page_translation_request (account_id, asked_at, characters) values (?, ?, ?) returning id")
				.params(account, Timestamp.from(clock.instant()), characters).query(Long.class).single();
		long all = db.sql("select sum(characters) from page_translation_request where asked_at > ?").param(since())
				.query(Long.class).single();

		if (all <= AT_MOST) {
			return Optional.of(taken);
		}

		givenBack(taken);

		return Optional.empty();
	}

	void givenBack(long taken) {
		db.sql("delete from page_translation_request where id = ?").param(taken).update();
	}

	/** Every hour, the shape {@link QuestionsToATeamExpire} has; the count does not wait for it. */
	@Scheduled(fixedDelay = 1, initialDelay = 1, timeUnit = TimeUnit.HOURS)
	void forgetWhatIsNoLongerCounted() {
		db.sql("delete from page_translation_request where asked_at <= ?").param(since()).update();
	}

	private Timestamp since() {
		return Timestamp.from(clock.instant().minus(OVER));
	}
}
