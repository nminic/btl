package com.btl.portal.mail;

import com.btl.portal.domain.mail.WhatItIsAbout;
import com.btl.portal.domain.season.SeasonClock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;

/**
 * HOW MANY LETTERS WENT AND HOW MANY WERE REFUSED, by day and by what they were about (V148).
 *
 * <p>ADL, 11.08.2026, „Brojač i granica koja se vidi. Portal broji poslato po danu i to se vidi u administraciji. Bez brojača se
 * granica prelazi tako što neko primeti da mu potvrda nije stigla.” It is a count and not a log: no address, no name and no
 * word of the letter is kept.
 *
 * <p><b>COUNTING NEVER STANDS IN THE WAY OF A LETTER.</b> It is asked after the relay has answered; it is written in a
 * transaction of its own, so a failure here cannot take back what the caller is in the middle of and a caller who takes his
 * own back does not take back a letter that has gone; it waits {@value #SECONDS} seconds at the most for a row somebody else
 * holds; and whatever goes wrong stays in the log.
 *
 * <p><b>What „went” means is that the relay took it</b>, and nothing about whether it arrived.
 */
@Component
public class MailTally {

	/**
	 * THE MOST THE RELAY TAKES IN A DAY, and the one place it is written (ADL, 11.08.2026, „Ostaje besplatni Brevo”: „Granica je
	 * 300 poruka na dan i ona je tvrda”, and „zapisane kao broj koji se menja na jednom mestu”). Production and QA spend the
	 * same three hundred (ADL, 21.10.2026), and each counts its own.
	 */
	public static final int A_DAY = 300;

	/** How long a count may wait before the letter's caller goes on without it. */
	private static final int SECONDS = 2;

	private static final Logger LOG = LoggerFactory.getLogger(MailTally.class);

	private final JdbcClient db;

	private final Clock clock;

	private final TransactionTemplate onItsOwn;

	MailTally(JdbcClient db, Clock clock, TransactionTemplate transactions) {
		this.db = db;
		this.clock = clock;
		this.onItsOwn = new TransactionTemplate(transactions.getTransactionManager());
		this.onItsOwn.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
		this.onItsOwn.setTimeout(SECONDS);
	}

	/**
	 * The relay took it.
	 *
	 * @param copied whether a blind copy went with it, which the relay counts as one more letter of the day
	 */
	void went(WhatItIsAbout about, boolean copied) {
		add(about, 1, 0, copied ? 1 : 0);
	}

	/** The relay did not take it, or there was no letter to give it. */
	void refused(WhatItIsAbout about) {
		add(about, 0, 1, 0);
	}

	/* ONE STATEMENT, so two letters going at the same instant are two and not one: the second waits for the row and adds to
	   what the first left, and the first letter of a day and the hundredth are written the same way. */
	private void add(WhatItIsAbout about, int sent, int refused, int copies) {
		try {
			onItsOwn.executeWithoutResult(counting -> db.sql("insert into mail_count (day, kind, sent, refused, copies)"
							+ " values (?, ?, ?, ?, ?) on conflict (day, kind) do update set sent = mail_count.sent + excluded.sent,"
							+ " refused = mail_count.refused + excluded.refused, copies = mail_count.copies + excluded.copies")
					.params(clock.instant().atZone(SeasonClock.ZONE).toLocalDate(), about.code(), sent, refused, copies)
					.update());
		} catch (RuntimeException notCounted) {
			LOG.warn("a letter was not counted, and what became of the letter does not depend on it", notCounted);
		}
	}
}
