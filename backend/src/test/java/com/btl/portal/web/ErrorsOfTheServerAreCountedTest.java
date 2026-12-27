package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DelegatingDataSource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT IS KEPT OF AN ERROR THE SERVER LOGS, AND WHAT IT COSTS WHOEVER LOGGED IT ({@link ErrorsOfTheServerAreCounted}).
 *
 * <p>Not in a transaction, because the writing is one of its own. The clock stands in 2031, so nothing the running server
 * counts for itself while these cases log is among the rows they read.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ErrorsOfTheServerAreCountedTest {

	private static final Instant NOW = Instant.parse("2031-05-05T10:20:30Z");

	private static final Logger SOMEWHERE = LoggerFactory.getLogger("org.somebody.else.Pool");

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource source;

	@Autowired
	private PlatformTransactionManager transactions;

	private boolean down;

	private Instant now = NOW;

	private ErrorsOfTheServerAreCounted counted;

	/** The database of these cases, which can be made not to answer and says so in the log as the pool does. */
	private final class Sometimes extends DelegatingDataSource {

		private Sometimes(DataSource behind) {
			super(behind);
		}

		@Override
		public Connection getConnection() throws SQLException {
			if (down) {
				SOMEWHERE.error("no connection for ana@primer.rs");
				throw new SQLException("down");
			}

			return super.getConnection();
		}
	}

	private final Clock clock = new Clock() {

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}
	};

	@BeforeEach
	void itListens() {
		nothingOfTheseCasesStands();
		counted = new ErrorsOfTheServerAreCounted(JdbcClient.create(new Sometimes(source)), clock);
	}

	@AfterEach
	void itDoesNot() {
		down = false;
		counted.stop();
		nothingOfTheseCasesStands();
	}

	private void nothingOfTheseCasesStands() {
		db.sql("delete from server_error where minute > timestamptz '2030-01-01 00:00:00+00'").update();
	}

	private List<String> kept() {
		return db.sql("select to_char(minute at time zone 'UTC', 'HH24:MI') || ' ' || place || ' ' || kind || ' ' || times"
				+ " from server_error where minute > timestamptz '2030-01-01 00:00:00+00' order by 1").query(String.class).list();
	}

	private static RuntimeException thrownInThePortal() {
		return new IllegalStateException("ana@primer.rs", new SQLException("Key (email)=(ana@primer.rs) already exists"));
	}

	private static Exception thrownElsewhere() {
		Exception away = new Exception("ana@primer.rs");
		away.setStackTrace(new StackTraceElement[] {new StackTraceElement("java.net.Socket", "connect", "Socket.java", 1)});

		return away;
	}

	@Test
	void whatIsKeptIsWhereAndWhatKindAndNeverWhatItSaid() {
		SOMEWHERE.error("for ana@primer.rs", thrownInThePortal());
		SOMEWHERE.error("for ana@primer.rs", thrownElsewhere());
		SOMEWHERE.error("for ana@primer.rs");
		SOMEWHERE.warn("for ana@primer.rs", thrownInThePortal());
		counted.writeDown();

		assertThat(kept()).containsExactlyInAnyOrder(
				"10:20 ErrorsOfTheServerAreCountedTest.thrownInThePortal SQLException 1",
				"10:20 org.somebody.else.Pool  1", "10:20 org.somebody.else.Pool Exception 1");
	}

	/** The place is where the exception underneath came from, and the frame of whoever wrapped it is not it. */
	@Test
	void theDeepestOfOursIsThePlace() {
		RuntimeException underneath = new RuntimeException("x");
		underneath.setStackTrace(new StackTraceElement[] {new StackTraceElement("java.util.List", "get", "List.java", 1),
				new StackTraceElement("com.btl.portal.domain.Deep", "read", "Deep.java", 1),
				new StackTraceElement("com.btl.portal.web.Shallow", "ask", "Shallow.java", 1)});
		SOMEWHERE.error("x", new IllegalStateException("x", underneath));
		counted.writeDown();

		assertThat(kept()).containsExactly("10:20 Deep.read RuntimeException 1");
	}

	@Test
	void theSameOneInTheSameMinuteIsOneRowAndItsNumberGrows() {
		SOMEWHERE.error("x");
		SOMEWHERE.error("y");
		counted.writeDown();
		SOMEWHERE.error("z");
		counted.writeDown();
		now = NOW.plusSeconds(60);
		SOMEWHERE.error("x");
		counted.writeDown();

		assertThat(kept()).containsExactly("10:20 org.somebody.else.Pool  3", "10:21 org.somebody.else.Pool  1");
	}

	/** Whatever a logger is called, so that no error is one the table refuses and is then tried for ever. */
	@Test
	void aNameTheTableWouldRefuseIsMadeOneItTakes() {
		LoggerFactory.getLogger("ana@primer rs i njena " + "x".repeat(300)).error("x");
		counted.writeDown();

		assertThat(kept()).containsExactly("10:20 ana_primer_rs_i_njena_" + "x".repeat(178) + "  1");
	}

	/** The database that is down is said once by whoever needed it, and not again by the writing that failed on it. */
	@Test
	void aDatabaseThatDoesNotAnswerLosesNothingAndFeedsNothing() {
		SOMEWHERE.error("x");
		SOMEWHERE.error("y");
		down = true;
		counted.writeDown();
		counted.writeDown();
		assertThat(kept()).isEmpty();

		down = false;
		counted.writeDown();
		assertThat(kept()).containsExactly("10:20 org.somebody.else.Pool  2");

		SOMEWHERE.error("after it");
		counted.writeDown();
		assertThat(kept()).as("and the thread that wrote is listened to again")
				.containsExactly("10:20 org.somebody.else.Pool  3");
	}

	@Test
	void whatTheRequestTookBackDoesNotTakeItsErrorWithIt() {
		new TransactionTemplate(transactions).executeWithoutResult(request -> {
			SOMEWHERE.error("x");
			request.setRollbackOnly();
		});
		assertThat(kept()).as("and nothing was written while the request ran").isEmpty();

		counted.writeDown();
		assertThat(kept()).hasSize(1);
	}

	@Test
	void onlySoManyDifferentOnesWaitForTheDatabase() {
		IntStream.range(0, ErrorsOfTheServerAreCounted.AT_MOST_WAITING + 20)
				.forEach(one -> LoggerFactory.getLogger("org.somebody.n" + one).error("x"));
		LoggerFactory.getLogger("org.somebody.n0").error("again");
		counted.writeDown();

		assertThat(kept()).hasSize(ErrorsOfTheServerAreCounted.AT_MOST_WAITING)
				.contains("10:20 org.somebody.n0  2");
	}

	@Test
	void theOldestAreForgottenByTheirAgeAndByTheirNumber() {
		Instant tooOld = NOW.minus(Duration.ofDays(ErrorsOfTheServerAreCounted.DAYS_KEPT)).minusSeconds(60);
		db.sql("insert into server_error (minute, place, kind, times) values (?, 'TooOld', '', 1), (?, 'NotYet', '', 1)")
				.params(Timestamp.from(tooOld), Timestamp.from(tooOld.plusSeconds(120))).update();
		SOMEWHERE.error("x");
		counted.writeDown();
		assertThat(kept()).hasSize(2).noneMatch(row -> row.contains("TooOld"));

		db.sql("insert into server_error (minute, place, kind, times) select ?, 'N' || n, '', 1 from generate_series(1, ?) n")
				.params(Timestamp.from(NOW.minusSeconds(600)), ErrorsOfTheServerAreCounted.AT_MOST_KEPT).update();
		SOMEWHERE.error("x");
		counted.writeDown();
		assertThat(kept()).hasSize(ErrorsOfTheServerAreCounted.AT_MOST_KEPT)
				.as("the newest is what stays").contains("10:20 org.somebody.else.Pool  2")
				.noneMatch(row -> row.contains("NotYet"));
	}

	@Test
	void theLastSecondsBeforeANewVersionAreWrittenAndNobodyListensAfter() {
		SOMEWHERE.error("x");
		counted.stop();
		assertThat(kept()).as("written by the stop itself").containsExactly("10:20 org.somebody.else.Pool  1");

		SOMEWHERE.error("y");
		counted.writeDown();

		assertThat(kept()).containsExactly("10:20 org.somebody.else.Pool  1");
	}
}
