package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE ADMINISTRATION CHANGES A MEMBER'S PICTURE OR WORDS WHILE THE ADMINISTRATION DELETES HIM
 * ({@link MemberPictureAndWordsApi}). Behind a deletion that is confirmed the answer is the one of a number nobody has,
 * and never a 500, a 200 about nobody or a sentence about his picture; behind one that is given up the request does
 * what it always does. The deletion is played by a transaction of the case that holds his row.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is taken away
 * after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AMemberIsDeletedAsHisPictureOrWordsAreSetTest {

	private static final String THE_SUPERADMIN = "brisanje-i-slika@primer.rs";

	private static final String HIS_NUMBER = "009911";

	private static final Path PHOTOS = aFolderOfThisRunsOwn();

	private static Path aFolderOfThisRunsOwn() {
		try {
			return Files.createTempDirectory("btl-photos-deleted-meanwhile-");
		}
		catch (IOException noFolder) {
			throw new IllegalStateException("no temporary folder to keep pictures in", noFolder);
		}
	}

	@DynamicPropertySource
	static void thePortalKeepsItsPicturesHere(DynamicPropertyRegistry registry) {
		registry.add("btl.photos.folder", PHOTOS::toString);
	}

	/** Each thing the administration may do on those addresses, and what it answers where the member stays. */
	enum Door {
		A_NEW_PICTURE(200), THE_CIRCLE_ALONE(200), THE_PICTURE_TAKEN_DOWN(200), THE_WORDS(200);

		private final int whereHeStays;

		Door(int whereHeStays) {
			this.whereHeStays = whereHeStays;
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

	private long him;

	private String digest;

	private String session;

	@BeforeEach
	void aMemberWithAPictureAndTheSuperadmin() {
		digest = "9".repeat(63) + "a";
		long photo = db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values ('image/jpeg', 40960, ?, 0.3, 0.7, 0.45) returning id")
				.param(digest).query(Long.class).single();
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, city,"
						+ " country_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, phone, health_statement_at, photo_id) values (?, 'Probni',"
						+ " 'Obrisani', 'M', date '1990-01-01', 'Beograd', (select id from country where code = 'RS'),"
						+ " 2027, '0d1a00000000e1b2', 'Stari tekst.', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " '+381 60 0000001', now(), ?) returning id")
				.params(HIS_NUMBER, photo).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, password_hash, email_confirmed_at,"
						+ " created_at) values ('Super', 'Admin', ?, (select id from role where code = 'superadmin'),"
						+ " null, now(), now())")
				.param(THE_SUPERADMIN).update();
		session = ASessionOfACase.openFor(db, THE_SUPERADMIN, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from account_session where account_id in (select id from account where email = ?)")
				.param(THE_SUPERADMIN).update();
		db.sql("delete from account where email = ?").param(THE_SUPERADMIN).update();
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private AbstractMockHttpServletRequestBuilder<?> through(Door door) {
		String at = "/api/members/" + HIS_NUMBER;

		return switch (door) {
			case A_NEW_PICTURE -> multipart(at + "/photo")
					.file(new MockMultipartFile("picture", "portret.jpg", MediaType.IMAGE_JPEG_VALUE,
							new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 'n'}))
					.param("cropX", "0.25").param("cropY", "0.75").param("cropSize", "0.5");
			case THE_CIRCLE_ALONE -> multipart(at + "/photo").param("over", "/api/photos/" + digest)
					.param("cropX", "0.25").param("cropY", "0.75").param("cropSize", "0.5");
			case THE_PICTURE_TAKEN_DOWN -> delete(at + "/photo");
			case THE_WORDS -> put(at + "/bio").contentType(MediaType.APPLICATION_JSON)
					.content("{\"bio\": \"Nov tekst.\"}");
		};
	}

	/** The answer, or what was thrown out of the route, which over HTTP is a 500. */
	private String sent(Door door) {
		try {
			MockHttpServletResponse answer = http.perform(through(door).with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, session))).andReturn().getResponse();

			return "HTTP " + answer.getStatus() + " " + (answer.getStatus() == 200 ? "" : answer.getContentAsString());
		} catch (Exception thrown) {
			return "THROWN " + thrown.getMessage();
		}
	}

	/**
	 * What the request is answered when it stops at {@code held} and the member is then deleted, confirmed or given up.
	 */
	private String stoppedAt(String held, Door door, boolean confirmed) throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try {
			Future<String> pressed;

			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				deleting.db().sql(held).query().listOfRows();
				pressed = pressing.submit(() -> sent(door));
				deleting.untilBehind(1, List.of(pressed));
				deleting.db().sql("delete from competitor where id = ?").param(him).update();

				if (confirmed) {
					deleting.commit();
				}
			}

			return pressed.get(30, TimeUnit.SECONDS);
		} finally {
			pressing.shutdownNow();
		}
	}

	private String hisRow() {
		return "select id from competitor where id = " + him + " for update";
	}

	@ParameterizedTest
	@EnumSource(Door.class)
	void behindHisDeletionTheAnswerIsAnAddressThatIsNotThere(Door door) throws Exception {
		assertThat(stoppedAt(hisRow(), door, true)).isEqualTo("HTTP 404 ");
	}

	@ParameterizedTest
	@EnumSource(Door.class)
	void behindADeletionThatIsGivenUpHeIsChanged(Door door) throws Exception {
		assertThat(stoppedAt(hisRow(), door, false)).isEqualTo("HTTP " + door.whereHeStays + " ");
	}

	/**
	 * A circle is first asked whether there is a picture to move it on, before anything is held. Deleted between the
	 * number and that question, he is not told that his form is not complete. The request is stopped at the table of
	 * pictures, which the number is not read from.
	 */
	@ParameterizedTest
	@EnumSource(value = Door.class, names = "THE_CIRCLE_ALONE")
	void deletedBeforeHisPictureIsLookedForTheAnswerIsTheSame(Door door) throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try {
			Future<String> pressed;

			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				deleting.db().sql("lock table photo in access exclusive mode").update();
				pressed = pressing.submit(() -> sent(door));
				deleting.untilBehind(1, List.of(pressed));
				deleting.db().sql("delete from competitor where id = ?").param(him).update();
				deleting.commit();
			}

			assertThat(pressed.get(30, TimeUnit.SECONDS)).isEqualTo("HTTP 404 ");
		} finally {
			pressing.shutdownNow();
		}
	}
}
