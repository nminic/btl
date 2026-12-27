package com.btl.portal.web;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.classic.spi.StackTraceElementProxy;
import ch.qos.logback.core.UnsynchronizedAppenderBase;
import jakarta.annotation.PreDestroy;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * WHATEVER THE SERVER LOGS AS AN ERROR IS COUNTED, for the panel of the administration ({@link PanelHealthApi}).
 *
 * <p><b>What is kept is a place, a kind and a number, and never what the error said</b> (V149). The place is the deepest
 * method of the portal the exception went through, or the name of the logger where there is none; the kind is the class of
 * the exception underneath. Both are names the compiler wrote, so no list of what to leave out is needed.
 *
 * <p><b>Counting never touches the request that failed.</b> The thread that logs only adds one to a number in memory; the
 * database is written by the scheduler, a few seconds later and in a transaction of its own. A database that does not answer
 * leaves the numbers waiting for the next pass, at most {@link #AT_MOST_WAITING} of them, and what goes wrong while this
 * very writing runs is not counted, or a database that is down would be the one error that feeds itself.
 *
 * <p><b>What it does not see:</b> an error before this bean is made (a migration that fails), one in somebody's browser, a
 * WARN, which is how the portal says that something of its own did not work out, and a server that is not running.
 */
@Component
class ErrorsOfTheServerAreCounted {

	/** How many different errors wait in memory for a database that does not answer. The assistant's number. */
	static final int AT_MOST_WAITING = 500;

	/** How many rows the table holds, the newest of them. The assistant's number, as is the one below. */
	static final int AT_MOST_KEPT = 5000;

	static final int DAYS_KEPT = 30;

	private static final String OURS = "com.btl.portal.";

	private static final org.slf4j.Logger LOG = LoggerFactory.getLogger(ErrorsOfTheServerAreCounted.class);

	private record AnError(Instant minute, String place, String kind) {
	}

	private final JdbcClient db;

	private final Clock clock;

	private final Map<AnError, Integer> waiting = new ConcurrentHashMap<>();

	private final Listening listening = new Listening();

	/** The thread that is writing the numbers down now, and nobody outside a pass. */
	private volatile Thread writing;

	ErrorsOfTheServerAreCounted(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;

		listening.setContext(everything().getLoggerContext());
		listening.start();
		everything().addAppender(listening);
	}

	private static Logger everything() {
		return (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
	}

	private final class Listening extends UnsynchronizedAppenderBase<ILoggingEvent> {

		@Override
		protected void append(ILoggingEvent event) {
			if (event.getLevel() == Level.ERROR && Thread.currentThread() != writing) {
				count(new AnError(clock.instant().truncatedTo(ChronoUnit.MINUTES), placeOf(event), kindOf(event)), 1);
			}
		}
	}

	private void count(AnError one, int times) {
		if (waiting.size() < AT_MOST_WAITING || waiting.containsKey(one)) {
			waiting.merge(one, times, Integer::sum);
		}
	}

	private static String placeOf(ILoggingEvent event) {
		String place = event.getLoggerName();

		for (IThrowableProxy one = event.getThrowableProxy(); one != null; one = one.getCause()) {
			place = firstOfOurs(one, place);
		}

		return asAName(place, "[^A-Za-z0-9_.$/<>\\[\\]-]", 200);
	}

	private static String firstOfOurs(IThrowableProxy thrown, String otherwise) {
		for (StackTraceElementProxy frame : thrown.getStackTraceElementProxyArray()) {
			String where = frame.getStackTraceElement().getClassName();

			if (where.startsWith(OURS)) {
				return withoutThePackage(where) + "." + frame.getStackTraceElement().getMethodName();
			}
		}

		return otherwise;
	}

	private static String kindOf(ILoggingEvent event) {
		String kind = "";

		for (IThrowableProxy one = event.getThrowableProxy(); one != null; one = one.getCause()) {
			kind = withoutThePackage(one.getClassName());
		}

		return asAName(kind, "[^A-Za-z0-9_$]", 100);
	}

	private static String withoutThePackage(String type) {
		return type.substring(type.lastIndexOf('.') + 1);
	}

	/** Whatever the two shapes of V149 would refuse is an underscore, so no error can be one the table does not take. */
	private static String asAName(String name, String refused, int longest) {
		String fits = name.replaceAll(refused, "_");

		return fits.substring(0, Math.min(fits.length(), longest));
	}

	@Scheduled(fixedDelay = 10, initialDelay = 10, timeUnit = TimeUnit.SECONDS)
	synchronized void writeDown() {
		if (waiting.isEmpty()) {
			return;
		}

		writing = Thread.currentThread();

		try {
			for (AnError one : waiting.keySet()) {
				write(one, waiting.remove(one));
			}

			forgetTheOldest();
		} catch (DataAccessException refused) {
			LOG.warn("the errors of the server were not written down, and wait for the next time: {}",
					refused.getClass().getSimpleName());
		} finally {
			writing = null;
		}
	}

	private void write(AnError one, int times) {
		try {
			db.sql("insert into server_error (minute, place, kind, times) values (?, ?, ?, ?)"
							+ " on conflict (minute, place, kind) do update set times = server_error.times + excluded.times")
					.params(Timestamp.from(one.minute()), one.place(), one.kind(), times).update();
		} catch (DataAccessException refused) {
			count(one, times);
			throw refused;
		}
	}

	private void forgetTheOldest() {
		db.sql("delete from server_error where minute < :old or (minute, place, kind) in"
						+ " (select minute, place, kind from server_error order by minute desc, place, kind offset :kept)")
				.param("old", Timestamp.from(clock.instant().minus(Duration.ofDays(DAYS_KEPT))))
				.param("kept", AT_MOST_KEPT)
				.update();
	}

	/** What the last seconds before a new version held goes down with it otherwise. */
	@PreDestroy
	void stop() {
		everything().detachAppender(listening);
		listening.stop();
		writeDown();
	}
}
