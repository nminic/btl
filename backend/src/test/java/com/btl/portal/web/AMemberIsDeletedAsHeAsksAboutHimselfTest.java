package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import jakarta.servlet.http.Cookie;
import org.mockito.stubbing.Answer;
import org.springframework.dao.DataAccessException;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A MEMBER ASKS OR SENDS SOMETHING UNDER {@code /api/me} WHILE HE AND HIS ACCOUNT ARE BEING DELETED. Behind a deletion
 * that is confirmed the answer is the one of an address that is not there (ADL A8), never a 500, a 200 about nobody or a
 * sentence about his picture, and nothing of the request is left; behind one that is given up the request does what it
 * always does.
 *
 * <p>A write is stopped behind a transaction of the case that holds what the deletion holds. A read takes no lock, so its
 * member is deleted right after the question which member his account names, and before anything of him is read.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is taken away
 * after each case.
 *
 * <p>The day is the case's own and not the machine's: the choice of a category for 2027 shuts on 1 January 2027 at 10:00,
 * and from then on {@code PUT /api/me/category} is rightly refused.
 */
@SpringBootTest(properties = "btl.report-testers=" + AMemberIsDeletedAsHeAsksAboutHimselfTest.HIS_NUMBER)
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AMemberIsDeletedAsHeAsksAboutHimselfTest {

	static final String HIS_NUMBER = "009913";

	private static final String HIS = "brisanje-dok-pita@primer.rs";

	/** 2027 is being paid for and the choice of its category is open. */
	private static final Instant WHILE_THE_CHOICE_IS_OPEN = Instant.parse("2026-12-01T12:00:00Z");

	@TestConfiguration(proxyBeanMethods = false)
	static class TheDayTheseCasesAreOn {

		@Bean
		@Primary
		Clock aDayWhileTheChoiceIsOpen() {
			return Clock.fixed(WHILE_THE_CHOICE_IS_OPEN, ZoneOffset.UTC);
		}
	}

	private static final Path PHOTOS = aFolderOfThisRunsOwn();

	private static Path aFolderOfThisRunsOwn() {
		try {
			return Files.createTempDirectory("btl-photos-asks-about-himself-");
		}
		catch (IOException noFolder) {
			throw new IllegalStateException("no temporary folder to keep pictures in", noFolder);
		}
	}

	@DynamicPropertySource
	static void thePortalKeepsItsPicturesHere(DynamicPropertyRegistry registry) {
		registry.add("btl.photos.folder", PHOTOS::toString);
	}

	/** What a member asks about himself, each a read of his own row after the question who he is. */
	enum Read {
		HIS_RECORD("/api/me"), HIS_PICTURES("/api/me/photo"), HIS_CATEGORY("/api/me/category"),
		HIS_BALANCE("/api/me/balance"), HIS_MEMBERSHIP("/api/me/membership");

		private final String at;

		Read(String at) {
			this.at = at;
		}
	}

	/** What a member sends about himself, and whether a picture of his already waits as he does. */
	enum Write {
		A_FIRST_PICTURE(false), A_PICTURE_OVER_ONE_THAT_WAITS(true), THE_CIRCLE_ALONE(true),
		THE_PICTURE_TAKEN_DOWN(false), THE_PICTURE_THAT_WAITS_TAKEN_BACK(true), HIS_CATEGORY(false),
		HIS_FIRST_LOOK_AT_HIS_FEE(false), THE_LANGUAGE_OF_HIS_LETTERS(false);

		private final boolean aPictureWaits;

		Write(boolean aPictureWaits) {
			this.aPictureWaits = aPictureWaits;
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private MemberOfAccount memberOfAccount;

	@MockitoSpyBean
	private ReportTesters testers;

	@MockitoSpyBean
	private TheChoiceAsItStands theChoice;

	@MockitoSpyBean
	private MembershipInvoice invoice;

	private long him;

	private long account;

	private String session;

	private final String waiting = "8".repeat(63) + "b";

	@BeforeEach
	void aMemberWhoseFeeStandsWithAPictureOnHisProfile() {
		long standing = aPhoto("8".repeat(63) + "a");
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, city,"
						+ " country_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, phone, health_statement_at, photo_id) values (?, 'Probni',"
						+ " 'Pitalac', 'M', date '1990-01-01', 'Beograd', (select id from country where code = 'RS'),"
						+ " 2027, '0d1a00000000e1b3', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " '+381 60 0000001', now(), ?) returning id")
				.params(HIS_NUMBER, standing).query(Long.class).single();
		account = db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Pitalac', ?,"
						+ " (select id from role where code = 'competitor'), ?, null, now(), now()) returning id")
				.params(HIS, him).query(Long.class).single();
		int season = SeasonClock.seasonsAMemberIsActiveIn(ZonedDateTime.now(clock)).first();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, 1, 'RSD', 'overpayment', ?, now(), 'Blagajnik Probni')")
				.params(him, season).update();
		long spent = db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season,"
						+ " occurred_at, recorded_by, recorded_by_name)"
						+ " values (?, -1, 'RSD', 'membership', ?, now(), null, 'Blagajnik Probni') returning id")
				.params(him, season).query(Long.class).single();
		db.sql("insert into membership (competitor_id, season, basis, balance_entry_id) values (?, ?, 'balance', ?)")
				.params(him, season, spent).update();
		session = ASessionOfACase.openFor(db, HIS, clock.instant()).secret();
	}

	private long aPhoto(String digest) {
		return db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values ('image/jpeg', 40960, ?, 0.3, 0.7, 0.45) returning id")
				.param(digest).query(Long.class).single();
	}

	private void aPictureOfHisWaits() {
		db.sql("insert into verification (queue, competitor_id, subject, body, photo_id)"
						+ " values ('profiles', ?, 'Probni Pitalac', '', ?)")
				.params(him, aPhoto(waiting)).update();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from account_session where account_id = ?").param(account).update();
		db.sql("delete from account where id = ?").param(account).update();
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private void deleted(JdbcClient by) {
		by.sql("delete from account where competitor_id = ?").param(him).update();
		by.sql("delete from competitor where id = ?").param(him).update();
	}

	/** The answer, or what was thrown out of the route, which over HTTP is a 500. */
	private String sent(AbstractMockHttpServletRequestBuilder<?> request) {
		try {
			MockHttpServletResponse answer = http.perform(request.with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, session))).andReturn().getResponse();

			return "HTTP " + answer.getStatus() + " " + (answer.getStatus() < 300 ? "" : answer.getContentAsString());
		} catch (Exception thrown) {
			return "THROWN " + thrown.getMessage();
		}
	}

	private void deletedRightAfterHeIsNamed() {
		doAnswer(asked -> {
			Object named = asked.callRealMethod();
			deleted(db);

			return named;
		}).when(memberOfAccount).competitorId(account);
	}

	@ParameterizedTest
	@EnumSource(Read.class)
	void aReadBehindHisDeletionIsAnAddressThatIsNotThere(Read read) {
		deletedRightAfterHeIsNamed();

		assertThat(sent(get(read.at))).isEqualTo("HTTP 404 ");
	}

	@ParameterizedTest
	@EnumSource(Read.class)
	void aReadOfAMemberWhoStaysIsAnswered(Read read) {
		assertThat(sent(get(read.at))).isEqualTo("HTTP 200 ");
	}

	/** Whether he is a tester is asked by his key too, and he may be gone by then. */
	@Test
	void hisRecordBehindADeletionBeforeHeIsAskedForAmongTheTestersIsAnAddressThatIsNotThere() {
		doAnswer(asked -> {
			deleted(db);

			return asked.callRealMethod();
		}).when(testers).is(anyLong());

		String answered = sent(get("/api/me"));

		assertThat(answered).isEqualTo("HTTP 404 ");
	}

	/**
	 * A deletion that begins after he has been held waits for the whole of what is written about him, not only for
	 * the statement that asked for his row.
	 */
	@ParameterizedTest
	@EnumSource(names = {"HIS_CATEGORY", "HIS_FIRST_LOOK_AT_HIS_FEE"})
	void aDeletionThatBeginsBehindTheHoldWaitsForTheWholeWrite(Write write) throws Exception {
		AtomicReference<String> deletion = new AtomicReference<>();
		Answer<Object> meanwhile = asked -> {
			if (deletion.get() == null) {
				deletion.set(takingHisRow());
			}

			return asked.callRealMethod();
		};
		doAnswer(meanwhile).when(theChoice).of(anyLong());
		doAnswer(meanwhile).when(invoice).forMember(anyLong());

		String answered = sent(through(write));

		assertThat(deletion.get()).isEqualTo("waits");
		assertThat(answered).isEqualTo("HTTP 200 ");
	}

	/**
	 * Only his key is held. So a write of his row that is under way is not waited for, and two such requests about one
	 * member do not wait for each other; a stronger hold would be refused nothing and only stand in a line.
	 */
	@ParameterizedTest
	@EnumSource(names = {"HIS_CATEGORY", "HIS_FIRST_LOOK_AT_HIS_FEE"})
	void aWriteOfHisRowThatIsUnderWayIsNotWaitedFor(Write write) throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try (AHeldTransaction editing = new AHeldTransaction(pool)) {
			editing.db().sql("select id from competitor where id = ? for no key update").param(him).query(Long.class)
					.single();

			assertThat(CompletableFuture.supplyAsync(() -> sent(through(write)), pressing))
					.succeedsWithin(Duration.ofSeconds(10)).isEqualTo("HTTP 200 ");
		}
		finally {
			pressing.shutdownNow();
		}
	}

	private String takingHisRow() throws Exception {
		try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
			deleting.db().sql("set local lock_timeout = '200ms'").update();
			deleting.db().sql("select id from competitor where id = ? for update").param(him).query(Long.class)
					.single();

			return "takes his row";
		} catch (DataAccessException refused) {
			/* 55P03: the lock was not given within the timeout. */
			return refused.getMessage().contains("55P03") ? "waits" : refused.getMessage();
		}
	}

	private AbstractMockHttpServletRequestBuilder<?> through(Write write) {
		MockMultipartFile picture = new MockMultipartFile("picture", "portret.jpg", MediaType.IMAGE_JPEG_VALUE,
				new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 'n'});

		return switch (write) {
			case A_FIRST_PICTURE, A_PICTURE_OVER_ONE_THAT_WAITS -> multipart("/api/me/photo").file(picture)
					.param("cropX", "0.25").param("cropY", "0.75").param("cropSize", "0.5");
			case THE_CIRCLE_ALONE -> multipart("/api/me/photo").param("over", "/api/me/photo/" + waiting)
					.param("cropX", "0.25").param("cropY", "0.75").param("cropSize", "0.5");
			case THE_PICTURE_TAKEN_DOWN, THE_PICTURE_THAT_WAITS_TAKEN_BACK -> delete("/api/me/photo");
			case HIS_CATEGORY -> put("/api/me/category").contentType(MediaType.APPLICATION_JSON)
					.content("{\"firstSeason\": true}");
			case HIS_FIRST_LOOK_AT_HIS_FEE -> get("/api/me/membership");
			case THE_LANGUAGE_OF_HIS_LETTERS -> put("/api/me/mail-language")
					.contentType(MediaType.APPLICATION_JSON).content("{\"language\": \"en\"}");
		};
	}

	/** What the request is answered when it stops behind his deletion, which is then confirmed or given up. */
	private String behindHisDeletion(Write write, boolean confirmed) throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try {
			Future<String> pressed;

			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				deleting.db().sql("select id from account where id = ? for update").param(account)
						.query(Long.class).single();
				deleting.db().sql("select id from competitor where id = ? for update").param(him)
						.query(Long.class).single();
				pressed = pressing.submit(() -> sent(through(write)));
				deleting.untilBehind(1, List.of(pressed));
				/* And what of his waits, which the deletion takes after him: a request that had taken it before it
				   asked for him would close a circle here. */
				deleting.db().sql("select id from verification where competitor_id = ? for update").param(him)
						.query(Long.class).list();
				deleted(deleting.db());

				if (confirmed) {
					deleting.commit();
				}
			}

			return pressed.get(30, TimeUnit.SECONDS);
		} finally {
			pressing.shutdownNow();
		}
	}

	private long countOf(String table) {
		return db.sql("select count(*) from " + table).query(Long.class).single();
	}

	private long filesKept() throws IOException {
		try (var kept = Files.list(PHOTOS)) {
			return kept.count();
		}
	}

	@ParameterizedTest
	@EnumSource(Write.class)
	void aWriteBehindHisDeletionIsAnAddressThatIsNotThereAndLeavesNothing(Write write) throws Exception {
		if (write.aPictureWaits) {
			aPictureOfHisWaits();
		}

		long messages = countOf("message");
		long files = filesKept();

		assertThat(behindHisDeletion(write, true)).isEqualTo("HTTP 404 ");
		assertThat(db.sql("select count(*) from photo where digest like '88888888%'").query(Long.class).single())
				.isZero();
		assertThat(countOf("message")).isEqualTo(messages);
		assertThat(filesKept()).isEqualTo(files);
	}

	@ParameterizedTest
	@EnumSource(Write.class)
	void aWriteBehindADeletionThatIsGivenUpIsMade(Write write) throws Exception {
		if (write.aPictureWaits) {
			aPictureOfHisWaits();
		}

		assertThat(behindHisDeletion(write, false)).isEqualTo("HTTP 200 ");
	}
}
