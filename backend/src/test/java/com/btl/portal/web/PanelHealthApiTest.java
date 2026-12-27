package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.domain.calendar.GrantKey;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.boot.info.BuildProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * HOW THE SYSTEM IS, AS THE ADMINISTRATOR READS IT ({@link PanelHealthApi}): who may, and what each of the five says in every
 * state it can be in, the one in which it is not known among them.
 *
 * <p>The clock of the direct cases stands in 2031, so an error the running server counts for itself is not in what they read.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class PanelHealthApiTest {

	private static final Instant NOW = Instant.parse("2031-05-05T10:20:30Z");

	private static final Instant BUILT = Instant.parse("2031-05-04T08:00:00Z");

	private static final long GB = 1_000_000_000L;

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private BuildProperties build;

	@TempDir
	private Path records;

	@BeforeEach
	void noAccountOfGoogleIsLeftFromElsewhere() {
		db.sql("delete from google_calendar").update();
	}

	private PanelHealthApi api(GoogleSettings google, Path disk, String folder) {
		Properties built = new Properties();
		built.put("time", String.valueOf(BUILT.toEpochMilli()));
		StaticListableBeanFactory beans = new StaticListableBeanFactory();
		beans.addBean("build", new BuildProperties(built));

		return new PanelHealthApi(db, Clock.fixed(NOW, ZoneOffset.UTC), google, beans.getBeanProvider(BuildProperties.class),
				disk, folder);
	}

	private PanelHealthApi.Health health() {
		return api(new GoogleSettings("", "", ""), records, records.toString()).health();
	}

	// ----------------------------------------------------------------- who may

	private MockHttpServletResponse asked(String role) throws Exception {
		MockHttpServletRequestBuilder asks = get("/api/panel/health");

		if (role != null) {
			db.sql("insert into account (first_name, last_name, email, role_id)"
							+ " values ('Ime', 'Prezime', ?, (select id from role where code = ?))")
					.params(role + "-zdravlje@primer.rs", role).update();
			long account = db.sql("select id from account where email = ?").param(role + "-zdravlje@primer.rs")
					.query(Long.class).single();
			SecretToken session = SecretToken.fresh();
			Instant now = Instant.now();
			db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
							+ " values (?, ?, ?, ?, ?)")
					.params(account, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
							Timestamp.from(now.plus(SessionLife.LASTS)))
					.update();
			asks.cookie(new Cookie(SessionCookie.NAME, session.secret()));

			if (role.equals("moderator")) {
				db.sql("insert into account_admin_right (account_id, right_code) select ?, code from admin_right")
						.param(account).update();
			}
		}

		return http.perform(asks).andReturn().getResponse();
	}

	@Test
	void itIsTheAdministratorsAlone() throws Exception {
		assertThat(asked(null).getStatus()).isEqualTo(401);
		assertThat(asked("competitor").getStatus()).isEqualTo(404);
		assertThat(asked("moderator").getStatus()).as("with every right there is").isEqualTo(404);
		assertThat(asked("superadmin").getStatus()).isEqualTo(200);
	}

	@Test
	void theAnswerIsTheShapeThePanelReads() throws Exception {
		db.sql("insert into server_error (minute, place, kind, times) values (now(), 'Shape.of', 'It', 1)").update();
		JsonNode answer = new ObjectMapper().readTree(asked("superadmin").getContentAsString());
		JsonNode served = new ObjectMapper().readTree(Files.readString(
				Path.of("..", "frontend", "src", "test", "mock", "panel", "health.json")));

		assertThat(Answers.fieldsOf(answer)).isEqualTo(Answers.fieldsOf(served));
		for (String part : List.of("errors", "copy", "proof", "disk", "calendars")) {
			assertThat(Answers.fieldsOf(answer.path(part))).as(part).isEqualTo(Answers.fieldsOf(served.path(part)));
		}
		assertThat(Answers.fieldsOf(answer.path("errors").path("kinds").get(0)))
				.isEqualTo(Answers.fieldsOf(served.path("errors").path("kinds").get(0)));
		assertThat(Instant.parse(answer.path("builtAt").asString())).isEqualTo(build.getTime());
	}

	// ----------------------------------------------------------------- the errors

	private void error(Instant minute, String place, String kind, int times) {
		db.sql("insert into server_error (minute, place, kind, times) values (?, ?, ?, ?)")
				.params(Timestamp.from(minute), place, kind, times).update();
	}

	@Test
	void theErrorsOfTheLastDayAreCountedAndTheOnesOfOneKindAreTogether() {
		Instant aMinuteAgo = NOW.minusSeconds(90);
		Instant anHourAgo = NOW.minus(Duration.ofHours(1));
		error(aMinuteAgo, "A.a", "X", 1);
		error(anHourAgo, "A.a", "X", 4);
		error(anHourAgo.plusSeconds(60), "A.a", "Y", 2);
		error(NOW.minus(Duration.ofHours(24)).plusSeconds(1), "B.b", "X", 8);
		error(NOW.minus(Duration.ofHours(24)), "C.c", "X", 100);

		PanelHealthApi.Errors errors = health().errors();

		assertThat(errors.lastDay()).isEqualTo(15);
		assertThat(errors.last()).isEqualTo(aMinuteAgo);
		assertThat(errors.kinds()).containsExactly(
				new PanelHealthApi.OneKind(aMinuteAgo, "A.a", "X", 5),
				new PanelHealthApi.OneKind(anHourAgo.plusSeconds(60), "A.a", "Y", 2),
				new PanelHealthApi.OneKind(NOW.minus(Duration.ofHours(24)).plusSeconds(1), "B.b", "X", 8));
	}

	@Test
	void aDayWithoutOneStillSaysWhenTheLastOneWas() {
		Instant twoDaysAgo = NOW.minus(Duration.ofDays(2));
		error(twoDaysAgo, "A.a", "X", 3);
		error(twoDaysAgo.minusSeconds(60), "A.a", "X", 3);

		assertThat(health().errors()).isEqualTo(new PanelHealthApi.Errors(0, twoDaysAgo, List.of()));

		db.sql("delete from server_error").update();
		assertThat(health().errors()).isEqualTo(new PanelHealthApi.Errors(0, null, List.of()));
	}

	// ----------------------------------------------------------------- the version

	@Test
	void theVersionIsAsOldAsItsBuild() {
		assertThat(health().builtAt()).isEqualTo(BUILT);
		assertThat(new PanelHealthApi(db, Clock.fixed(NOW, ZoneOffset.UTC), new GoogleSettings("", "", ""),
				new StaticListableBeanFactory().getBeanProvider(BuildProperties.class), records, "").health().builtAt()).isNull();
	}

	// ----------------------------------------------------------------- the copy and its proof

	private void left(String which, String... lines) {
		try {
			Files.writeString(records.resolve(which), String.join("\n", lines) + "\n");
		} catch (IOException cannot) {
			throw new IllegalStateException(cannot);
		}
	}

	private static long ago(Duration how) {
		return NOW.minus(how).getEpochSecond();
	}

	private static Instant at(long second) {
		return Instant.ofEpochSecond(second);
	}

	@Test
	void theCopyAndTheProofEachSayTheirOwn() {
		long copied = ago(Duration.ofHours(5));
		long proven = ago(Duration.ofDays(3));
		left("copy", "run " + copied, "result ok", "good " + copied, "bytes 33817217");
		left("prove", "run " + proven, "result ok", "good " + proven, "bytes 111");

		assertThat(health().copy()).isEqualTo(new WhatTheBackupLeft("good", at(copied), at(copied), 33817217L));
		assertThat(health().proof()).isEqualTo(new WhatTheBackupLeft("good", at(proven), at(proven), 111L));
	}

	@ParameterizedTest
	@CsvSource({"copy, 26", "prove, 768"})
	void aGoodOnePastItsAgeIsOldAndNotGood(String which, long hours) {
		long inTime = NOW.minus(Duration.ofHours(hours)).getEpochSecond();
		left(which, "run " + inTime, "result ok", "good " + inTime, "bytes 5");
		assertThat(ofThe(which).state()).isEqualTo("good");

		left(which, "run " + (inTime - 1), "result ok", "good " + (inTime - 1), "bytes 5");
		assertThat(ofThe(which)).isEqualTo(new WhatTheBackupLeft("old", at(inTime - 1), at(inTime - 1), 5L));

		/* The age is of the last good one, whenever the run that wrote it down began. */
		left(which, "run " + ago(Duration.ofHours(1)), "result ok", "good " + (inTime - 1), "bytes 5");
		assertThat(ofThe(which).state()).isEqualTo("old");
	}

	private WhatTheBackupLeft ofThe(String which) {
		return which.equals("copy") ? health().copy() : health().proof();
	}

	@Test
	void oneThatFailedSaysSoAndWhenTheLastGoodOneWas() {
		long tonight = ago(Duration.ofHours(5));
		long lastNight = ago(Duration.ofHours(29));
		left("copy", "run " + tonight, "result failed", "good " + lastNight, "bytes 7");
		assertThat(health().copy()).isEqualTo(new WhatTheBackupLeft("failed", at(tonight), at(lastNight), 7L));

		left("copy", "run " + tonight, "result failed");
		assertThat(health().copy()).isEqualTo(new WhatTheBackupLeft("failed", at(tonight), null, null));
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "nonsense", "run x\nresult ok", "run 1", "run 1\nresult ok", "run 1\nresult ok\ngood 1",
			"run 4000000000\nresult ok\ngood 4000000000\nbytes 5", "run 1\nrun 2\nresult ok"})
	void whatCannotBeReadIsNotKnown(String text) {
		left("copy", text);

		assertThat(health().copy()).isEqualTo(new WhatTheBackupLeft("unknown", null, null, null));
	}

	@Test
	void neitherIsWhatWasNeverLeftNorAFolderNobodyNamed() {
		assertThat(health().copy().state()).isEqualTo("unknown");
		assertThat(api(new GoogleSettings("", "", ""), records, "").health().copy().state()).isEqualTo("unknown");
	}

	// ----------------------------------------------------------------- the disk

	@Test
	void theDiskIsTheOneThePicturesAreOn() throws IOException {
		PanelHealthApi.Disk disk = health().disk();

		assertThat(disk.total()).isEqualTo(Files.getFileStore(records).getTotalSpace());
		assertThat(disk.free()).isPositive().isLessThan(disk.total());
		assertThat(PanelHealthApi.Disk.with(5 * GB - 1, 40 * GB)).isEqualTo(new PanelHealthApi.Disk("low", 5 * GB - 1, 40 * GB));
		assertThat(PanelHealthApi.Disk.with(5 * GB, 40 * GB).state()).isEqualTo("good");
		assertThat(disk).isEqualTo(PanelHealthApi.Disk.with(disk.free(), disk.total()));
	}

	@Test
	void aFolderThatIsNotThereTakesTheDiskAndNothingElse() {
		error(NOW.minusSeconds(60), "A.a", "X", 1);
		PanelHealthApi.Health health = api(new GoogleSettings("", "", ""), records.resolve("none"), "").health();

		assertThat(health.disk()).isEqualTo(new PanelHealthApi.Disk("unknown", null, null));
		assertThat(health.errors().lastDay()).isOne();
	}

	// ----------------------------------------------------------------- the calendars

	private void calendar(int which, String state, int failures, Instant written) {
		String number = "00139" + which;
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at) values (?, 'Probni', 'Zeljko', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, "0011223344" + number).update();
		db.sql("insert into google_calendar (competitor_id, contents, state, sealed_grant, calendar_id, failures,"
						+ " last_written_at) values ((select id from competitor where member_number = ?), 'all', ?, 'v1.Az09_-',"
						+ " 'a-calendar', ?, ?)")
				.params(number, state, failures, written == null ? null : Timestamp.from(written)).update();
	}

	@Test
	void theCalendarsAreCountedByWhatHappensToThem() {
		Instant written = NOW.minusSeconds(3600);
		calendar(1, "on", 0, written.minusSeconds(60));
		calendar(2, "on", 0, written);
		calendar(3, "on", 2, null);
		calendar(4, "connecting", 1, null);
		calendar(5, "connecting", 0, null);
		calendar(6, "broken", 3, null);

		assertThat(health().calendars()).isEqualTo(new PanelHealthApi.Calendars(false, 5, 2, 1, written));
	}

	@Test
	void nobodyLinkedIsNotTheSameAsNotOffered() {
		GoogleSettings set = new GoogleSettings("an-id", "a-secret", Base64.getEncoder().encodeToString(new byte[GrantKey.BYTES]));

		assertThat(api(set, records, "").health().calendars()).isEqualTo(new PanelHealthApi.Calendars(true, 0, 0, 0, null));
		assertThat(health().calendars()).isEqualTo(new PanelHealthApi.Calendars(false, 0, 0, 0, null));
	}
}
