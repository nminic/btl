package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.photo.PicturesThatCarryMetadata;
import com.btl.portal.domain.photo.WhatAPictureIs;
import com.btl.portal.domain.passport.PassportPage;
import com.btl.portal.domain.passport.PassportPage.Figure;
import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Row;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.WhatAPassportSays;
import com.btl.portal.domain.photo.SmallPicture;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE RUNNING PASSPORT, ASKED FOR AS THE SCREEN ASKS FOR IT.
 *
 * <p><b>Nothing in the setting is the only one of its kind.</b> The member who asks is never first; the one who is has
 * a race of his own that is longer than all of the asker's, a portrait of the same colour and a passport of his own at
 * the very same address, so a route that read the wrong member would answer something else. The asker has an approved
 * portrait and a newer one waiting, scored and unscored races, and a race against the clock in which he covered less
 * than its limit would say.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, MePassportApiTest.TheClockTheseCasesUse.class})
@Transactional
class MePassportApiTest {

	private static final Instant OCTOBER_2028 = LocalDateTime.of(2028, 10, 1, 12, 0)
			.atZone(SeasonClock.ZONE).toInstant();

	/** First on every list, with a race longer than any of the asker's. */
	private static final String FIRST = "000810";

	private static final String ASKED = "000811";

	/** A hidden profile, whose fee stands. */
	private static final String HIDDEN = "000812";

	/** A member with no race. */
	private static final String NONE = "000813";

	/** A member of 2027 and not of 2028. */
	private static final String LAPSED = "000814";

	/** A member with no approved portrait and one waiting for a moderator. */
	private static final String WAITING = "000815";

	/** A member whose approved portrait's file is not in the folder. */
	private static final String GONE = "000816";

	private static final String FEED = "/api/me/passport/feed/sr.jpg";

	private static final Color APPROVED = new Color(0xd0, 0x20, 0x20);

	private static final Color WAITING_COLOUR = new Color(0x20, 0x90, 0x40);

	private static final Path FOLDER = aFolderOfItsOwn();

	@DynamicPropertySource
	static void whereThePicturesAre(DynamicPropertyRegistry settings) {
		settings.add("btl.photos.folder", FOLDER::toString);
	}

	private static Path aFolderOfItsOwn() {
		try {
			return Files.createTempDirectory("btl-passports-case");
		} catch (IOException cannot) {
			throw new UncheckedIOException(cannot);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private MyPassport passport;

	@Autowired
	private CompetitorCards cards;

	@Autowired
	private MemberOfAccount members;

	@Autowired
	private CompetitorApi competitors;

	@Autowired
	private Clock clock;

	private final Map<String, String> sessions = new HashMap<>();

	private long inBucharest;

	@BeforeEach
	void membersWithRacesAndPortraits() throws IOException {
		for (String number : List.of(FIRST, ASKED, HIDDEN, NONE, LAPSED, WAITING, GONE)) {
			member(number, number.equals(ASKED) ? "Nikola" : "Ime", number.equals(ASKED) ? "Minić" : "Prezime", "M");
			memberOf(number, number.equals(LAPSED) ? 2027 : 2028);
			sessions.put(number, account(number + "@primer.rs", "competitor", number));
			/* An account with no session, so that no account has the number of its session. */
			db.sql("insert into account (first_name, last_name, email, role_id) values ('Bez', 'Sesije', ?,"
					+ " (select id from role where code = 'competitor'))").param("bez-sesije-" + number + "@primer.rs").update();
		}

		db.sql("update competitor set profile_hidden = true where member_number = ?").param(HIDDEN).update();
		db.sql("update competitor set place_id = null, city = 'Selo', country_id = (select id from country"
				+ " where code = 'RS') where member_number = ?").param(ASKED).update();
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id, first_season,"
				+ " admin_id) values ('dunavski', 'Dunavski trkači', '', '', (select id from place where rank = 1),"
				+ " null, null, null, 2027, null)").update();
		db.sql("insert into team_membership (competitor_id, team_id, season_from, season_to, left_reason)"
				+ " values ((select id from competitor where member_number = ?),"
				+ " (select id from team where slug = 'dunavski'), 2027, null, null)").param(ASKED).update();

		inBucharest = event("bukurest-2027", "2027-10-10", "race", "(select id from place where english_name = 'Bucharest')",
				null, null);
		long atHome = event("dom-2028", "2028-04-04", "race", null, "Mali Grad", "RS");
		long unscored = event("triatlon-2028", "2028-05-05", "unscored", null, "Kluž", "RO");
		long marathon = race(inBucharest, "Bukureštanski maraton", "2027-10-10", "length", 0, "42.2");
		long ten = race(atHome, "Deset", "2028-04-04", "length", 0, "10");
		long hours = race(atHome, "Šest sati", "2028-04-04", "time", 21600, "0");
		long triathlon = race(unscored, "Triatlon", "2028-05-05", "length", 0, "5.5");

		run(ASKED, ten, "10");
		run(ASKED, marathon, "42.2");
		run(ASKED, hours, "31.4");
		run(ASKED, triathlon, "5.5");
		run(FIRST, race(atHome, "Ultra", "2028-04-04", "length", 0, "100"), "100");

		for (String number : List.of(FIRST, HIDDEN, LAPSED, WAITING, GONE)) {
			run(number, ten, "10");
		}

		portrait(FIRST, APPROVED, true);
		portrait(ASKED, APPROVED, true);
		waiting(ASKED, WAITING_COLOUR);
		waiting(WAITING, WAITING_COLOUR);
		portrait(GONE, APPROVED, false);
	}

	@ParameterizedTest
	@CsvSource({"feed, sr, 1350", "feed, en, 1350", "story, sr, 1920", "story, en, 1920"})
	void thePassportIsAJpegOfTheMeasureAndTheLanguageAskedFor(String format, String language, int height)
			throws Exception {
		MockHttpServletResponse answered = response("/api/me/passport/" + format + "/" + language + ".jpg", ASKED);
		BufferedImage picture = picture(answered);

		assertThat(answered.getContentType()).startsWith("image/jpeg");
		assertThat(answered.getHeader("Cache-Control")).isEqualTo("no-cache, private");
		assertThat(answered.getHeader("ETag")).matches("\"[0-9a-f]+\"");
		assertThat(picture.getWidth()).isEqualTo(1080);
		assertThat(picture.getHeight()).isEqualTo(height);
		assertThat(read(picture)).isEqualTo("https://balkanskatrkackaliga.net/" + language + "/takmicar/" + ASKED);
	}

	/** Everything on it, from the tables: every race of his and nobody else's, scored and not. */
	@Test
	void whatStandsOnItIsHisAndInSerbian() {
		PassportPage page = page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN);

		assertThat(page.format()).isEqualTo(Format.FEED);
		assertThat(page.number()).isEqualTo(ASKED);
		assertThat(page.firstName() + " " + page.lastName()).isEqualTo("Nikola Minić");
		assertThat(page.rows()).containsExactly(new Row("Kategorija", "M 40-54"), new Row("Prva trka", "10. 10. 2027."),
				new Row("Tim", "Dunavski trkači"));
		assertThat(page.visited()).as("Bukurešt and Kluž in one country, Mali Grad in the other")
				.isEqualTo("2 države · 3 mesta");
		/* What he covered in six hours is counted, 31.4, and not the nought its race carries as a length. */
		assertThat(page.figures()).containsExactly(new Figure("4", "", "trke"), new Figure("89,1", "km", "ukupno"),
				new Figure("42,2", "km", "najduža trka"));
		assertThat(page.stamps()).containsExactly(new Stamp("RUMUNIJA", "Bukureštanski maraton", "10. 10. 2027.", "marathon"),
				new Stamp("MALI GRAD", "Šest sati", "4. 4. 2028.", "long"),
				new Stamp("KLUŽ", "Triatlon", "5. 5. 2028.", "unscored"));
	}

	@Test
	void whatStandsOnItInEnglish() {
		run(ASKED, race(event("bukurest-opet", "2028-06-06", "race", "(select id from place where english_name = 'Bucharest')",
				null, null), "Bukureštanski kros", "2028-06-06", "length", 0, "8"), "8");
		run(ASKED, race(event("jos-jednom", "2028-06-07", "race", null, "Kluž", "RO"), "Kluž noću", "2028-06-07",
				"length", 0, "7"), "7");

		PassportPage page = page(ASKED, Format.STORY, WhatAPassportSays.ENGLISH);

		assertThat(page.format()).isEqualTo(Format.STORY);
		assertThat(page.visited()).as("a town is one town however often he ran in it").isEqualTo("2 countries · 3 places");
		assertThat(page.stamps()).extracting(Stamp::heading).containsExactly("ROMANIA", "MALI GRAD", "KLUŽ");
		assertThat(page.rows().getFirst()).isEqualTo(new Row("Category", "M 40-54"));
	}

	/** A town of the codebook at the head of a stamp is in the language of the passport. */
	@Test
	void aTownIsWrittenInTheLanguageOfThePassport() {
		db.sql("update competitor set city = null, country_id = null, place_id = (select id from place"
				+ " where english_name = 'Bucharest') where member_number = ?").param(ASKED).update();
		String native_ = db.sql("select name from place where english_name = 'Bucharest'").query(String.class).single();

		assertThat(native_).as("the codebook has two names for it").isNotEqualTo("Bucharest");
		assertThat(page(ASKED, Format.FEED, WhatAPassportSays.ENGLISH).stamps()).extracting(Stamp::heading)
				.contains("BUCHAREST", "SERBIA");
		assertThat(page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN).stamps()).extracting(Stamp::heading)
				.contains(native_.toUpperCase(java.util.Locale.ROOT), "SRBIJA");
	}

	/** Activated after 31 March he has no category in the running season (PDL, 28.10.2026), so no line says one. */
	@Test
	void aMemberWithNoCategoryNowHasNoLineForIt() {
		db.sql("update membership set decided_at = timestamptz '2028-06-01 10:00:00+00'"
				+ " where competitor_id = (select id from competitor where member_number = ?)").param(ASKED).update();

		assertThat(page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN).rows()).extracting(Row::label)
				.containsExactly("Prva trka", "Tim");
	}

	/** Whoever asks is answered his own, at one address, and naming somebody else in the address changes nothing. */
	@Test
	void everyMemberIsAnsweredHisOwnAndTheRequestCannotNameAnother() throws Exception {
		assertThat(read(picture(response(FEED, FIRST)))).endsWith("/" + FIRST);
		assertThat(read(picture(response(FEED + "?memberNumber=" + FIRST + "&competitor=" + FIRST, ASKED))))
				.endsWith("/" + ASKED);
	}

	@Test
	void nobodySignedInIsAnswered401() throws Exception {
		assertThat(response(FEED, null).getStatus()).isEqualTo(401);
		assertThat(response("/api/me/passport/none/xx.jpg", null).getStatus()).isEqualTo(401);
	}

	/**
	 * EVERY MEMBER WITH NO PASSPORT IS ONE ANSWER, and the answer of an address the portal does not have. Their profile
	 * no visitor can open, so the code on it would open nothing (the coordinator, 26.12.2026).
	 */
	@Test
	void whoHasNoPassportIsAnswered404AndNothingElse() throws Exception {
		sessions.put("no member", account("bez-clana@primer.rs", "superadmin", null));
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, city,"
				+ " country_id, first_season, referral_code, referred_by, bio, profile_hidden, birthday_shown, father_name,"
				+ " address, shirt_size, health_statement_at) values (null, 'Bez', 'Broja', 'M', date '1980-05-05',"
				+ " (select id from place where rank = 1), null, null, 2028, '0011223377999999', null, '', false, 'none',"
				+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')").update();
		sessions.put("no number", account("bez-broja@primer.rs", "competitor", null));
		db.sql("update account set competitor_id = (select id from competitor where last_name = 'Broja')"
				+ " where email = 'bez-broja@primer.rs'").update();

		MockHttpServletResponse nowhere = response("/api/me/passports", ASKED);
		assertThat(nowhere.getStatus()).isEqualTo(404);

		for (String who : List.of(HIDDEN, NONE, LAPSED, "no member", "no number")) {
			assertThat(response("/api/me", who).getStatus()).as("a session the server knows").isEqualTo(200);
			same(response(FEED, who), nowhere, who);
		}

		for (String path : List.of("/api/me/passport/square/sr.jpg", "/api/me/passport/FEED/sr.jpg",
				"/api/me/passport/feed/de.jpg", "/api/me/passport/feed/sr.png")) {
			same(response(path, ASKED), nowhere, path);
		}
	}

	private static void same(MockHttpServletResponse answered, MockHttpServletResponse nowhere, String what)
			throws IOException {
		assertThat(answered.getStatus()).as(what).isEqualTo(404);
		assertThat(answered.getHeaderNames()).as(what).isEqualTo(nowhere.getHeaderNames());
		assertThat(answered.getContentAsByteArray()).as(what).isEqualTo(nowhere.getContentAsByteArray());
	}

	/** A hidden profile that is shown again has its passport again, so it is the hiding that took it. */
	@Test
	void aProfileShownAgainHasItsPassport() throws Exception {
		db.sql("update competitor set profile_hidden = false where member_number = ?").param(HIDDEN).update();

		assertThat(response(FEED, HIDDEN).getStatus()).isEqualTo(200);
	}

	@Test
	void theApprovedPortraitIsOnItAndAWaitingOneNeverIs() throws Exception {
		assertThat(near(picture(response(FEED, ASKED)), APPROVED)).as("approved, with a newer one waiting").isTrue();
		assertThat(near(picture(response(FEED, WAITING)), WAITING_COLOUR)).as("only one waiting").isFalse();
		assertThat(near(picture(response(FEED, WAITING)), APPROVED)).isFalse();
		assertThat(near(picture(response(FEED, GONE)), APPROVED)).as("a portrait with no file").isFalse();
		assertThat(near(picture(response("/api/me/passport/story/sr.jpg", ASKED)), APPROVED, 370, 640)).isTrue();
	}

	private static boolean near(BufferedImage picture, Color expected) {
		return near(picture, expected, 350, 1070);
	}

	/** By default in the lower right corner of the picture of a post, where the initials do not reach. */
	private static boolean near(BufferedImage picture, Color expected, int x, int y) {
		Color found = new Color(picture.getRGB(x, y));

		return Math.abs(found.getRed() - expected.getRed()) + Math.abs(found.getGreen() - expected.getGreen())
				+ Math.abs(found.getBlue() - expected.getBlue()) < 80;
	}

	/** Asked with the tag it was answered with, nothing is sent; with a race more it is another passport. */
	@Test
	void aPassportThatHasNotChangedIsNotSentAgain() throws Exception {
		String tag = response(FEED, ASKED).getHeader("ETag");
		MockHttpServletResponse again = response(FEED, ASKED, tag);

		assertThat(again.getStatus()).isEqualTo(304);
		assertThat(again.getContentAsByteArray()).isEmpty();
		assertThat(again.getHeader("ETag")).isEqualTo(tag);
		assertThat(again.getHeader("Cache-Control")).isEqualTo("no-cache, private");
		assertThat(response(FEED, FIRST, tag).getStatus()).as("the tag of another member's").isEqualTo(200);

		run(FIRST, race(inBucharest, "Tuđa", "2027-10-10", "length", 0, "7"), "7");
		assertThat(response(FEED, ASKED, tag).getStatus()).as("somebody else's race").isEqualTo(304);

		run(ASKED, race(inBucharest, "Još jedna", "2027-10-10", "length", 0, "7"), "7");
		MockHttpServletResponse changed = response(FEED, ASKED, tag);
		assertThat(changed.getStatus()).isEqualTo(200);
		assertThat(changed.getHeader("ETag")).isNotEqualTo(tag);
	}

	@Test
	void anotherSquareOfHisPortraitIsAnotherPassport() {
		String before = page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN).digest();

		db.sql("update photo set crop_x = 0.4 where id = (select photo_id from competitor where member_number = ?)")
				.param(ASKED).update();

		assertThat(page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN).digest()).isNotEqualTo(before);
	}

	/** While another request draws, one whose turn does not come in its term is told „not now", which is 503. */
	@Test
	void whenItsTurnDoesNotComeInTimeTheRouteSays503() throws Exception {
		SmallPictures drawn = new SmallPictures(1 << 20, 0);
		MyPassport held = new MyPassport(cards, db, clock, "https://balkanskatrkackaliga.net", drawn);
		CountDownLatch drawing = new CountDownLatch(1);
		CountDownLatch letGo = new CountDownLatch(1);

		CompletableFuture<SmallPictures.Answer> other = CompletableFuture.supplyAsync(() -> drawn.of(
				new SmallPictures.Key("somebody else's", "passport"), () -> {
					drawing.countDown();
					try {
						letGo.await(20, TimeUnit.SECONDS);
					} catch (InterruptedException stopped) {
						Thread.currentThread().interrupt();
					}
					return Optional.of(new SmallPicture.Cut(new byte[] {1}, "image/jpeg"));
				}));

		try {
			assertThat(drawing.await(20, TimeUnit.SECONDS)).as("the other drawing began").isTrue();

			MockHttpServletResponse answered = new MockHttpServletResponse();
			long account = db.sql("select id from account where email = ?").param(ASKED + "@primer.rs")
					.query(Long.class).single();
			assertThat(new MePassportApi(members, held).passport(new WhoIsAsking.Member(account, "competitor", 0), "feed", "sr",
					new MockHttpServletRequest("GET", FEED), answered)).isNull();
			assertThat(answered.getStatus()).isEqualTo(503);
			assertThat(answered.getHeader("ETag")).as("no tag on a refusal").isNull();

			/* And one who has the picture already is told so at once: nothing waits, because nothing is drawn. */
			MockHttpServletRequest again = new MockHttpServletRequest("GET", FEED);
			MockHttpServletResponse told = new MockHttpServletResponse();
			again.addHeader("If-None-Match", "\"" + page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN).digest() + "\"");
			assertThat(new MePassportApi(members, held).passport(new WhoIsAsking.Member(account, "competitor", 0),
					"feed", "sr", again, told)).isNull();
			assertThat(told.getStatus()).isEqualTo(304);
		} finally {
			letGo.countDown();
			other.get(20, TimeUnit.SECONDS);
		}
	}

	/**
	 * A PORTRAIT THE DECODER FAILS ON WITH SOMETHING OTHER THAN AN IOException is drawn as the
	 * initials, on the passport and on the card of the same member. The file is a WebP that carries
	 * a colour profile which is not one.
	 */
	@Test
	void aPortraitTheDecoderFailsOnIsDrawnAsTheInitials() throws Exception {
		byte[] broken = aWebpWithAProfileThatIsNone();
		assertThatThrownBy(() -> SmallPicture.square(broken, "image/webp", BigDecimal.ZERO, BigDecimal.ZERO,
				BigDecimal.ONE, 100)).isInstanceOf(RuntimeException.class);

		long id = db.sql("select photo_id from competitor where member_number = ?").param(ASKED)
				.query(Long.class).single();
		db.sql("update photo set media_type = 'image/webp', byte_size = ?, digest = ? where id = ?")
				.params(broken.length, WhatAPictureIs.digestOf(broken), id).update();
		Files.write(FOLDER.resolve(String.valueOf(id)), broken);

		assertThat(near(picture(response(FEED, ASKED)), APPROVED)).isFalse();
		assertThat(cards.card(cards.fingerprintOf(ASKED, WhatACardSays.SERBIAN).orElseThrow()))
				.isInstanceOf(CompetitorCards.Drawn.class);
	}

	/** Where there is no picture to send the route says 503, and no tag, whatever tag it was asked with. */
	@Test
	void whereThereIsNoPictureTheRouteSays503WithoutATag() throws Exception {
		SmallPictures drawn = new SmallPictures(1 << 20, 0);
		MyPassport failing = new MyPassport(cards, db, clock, "https://balkanskatrkackaliga.net", drawn);
		drawn.of(new SmallPictures.Key(page(ASKED, Format.FEED, WhatAPassportSays.SERBIAN).digest(), "passport"),
				() -> {
					throw new IOException("cannot be drawn");
				});

		for (String tag : new String[] {null, "\"another\""}) {
			MockHttpServletRequest request = new MockHttpServletRequest("GET", FEED);
			MockHttpServletResponse answered = new MockHttpServletResponse();

			if (tag != null) {
				request.addHeader("If-None-Match", tag);
			}

			assertThat(new MePassportApi(members, failing).passport(asker(), "feed", "sr", request, answered)).isNull();
			assertThat(answered.getStatus()).isEqualTo(503);
			assertThat(answered.getHeader("ETag")).isNull();
		}
	}

	/** While a picture is decoded for somebody else, neither the card nor the passport decodes one of its own. */
	@Test
	void theCardAndThePassportWaitForTheOneTurnToDecode() throws Exception {
		CompetitorCards held = new CompetitorCards(competitors, db, clock, FOLDER, new SmallPictures(1 << 20, 0));
		MyPassport his = new MyPassport(held, db, clock, "https://balkanskatrkackaliga.net",
				new SmallPictures(1 << 20, 0));
		MyPassport.Shown shown = his.of(db.sql("select id from competitor where member_number = ?").param(ASKED)
				.query(Long.class).single(), Format.FEED, WhatAPassportSays.SERBIAN).orElseThrow();
		String card = held.fingerprintOf(ASKED, WhatACardSays.SERBIAN).orElseThrow();
		SmallPictures elsewhere = new SmallPictures(1 << 20, 0);
		CountDownLatch decoding = new CountDownLatch(1);
		CountDownLatch letGo = new CountDownLatch(1);

		CompletableFuture<Boolean> other = CompletableFuture.supplyAsync(() -> {
			try {
				return elsewhere.decoding(() -> {
					decoding.countDown();
					try {
						return letGo.await(20, TimeUnit.SECONDS);
					} catch (InterruptedException stopped) {
						Thread.currentThread().interrupt();
						return false;
					}
				});
			} catch (IOException cannot) {
				throw new UncheckedIOException(cannot);
			}
		});

		try {
			assertThat(decoding.await(20, TimeUnit.SECONDS)).isTrue();
			assertThat(held.card(card)).isInstanceOf(CompetitorCards.NotNow.class);
			assertThat(his.drawn(shown)).isEqualTo(SmallPictures.Answer.BUSY);
		} finally {
			letGo.countDown();
			other.get(20, TimeUnit.SECONDS);
		}

		assertThat(held.card(card)).isInstanceOf(CompetitorCards.Drawn.class);
		assertThat(his.drawn(shown).cut()).isPresent();
	}

	private WhoIsAsking.Member asker() {
		return new WhoIsAsking.Member(db.sql("select id from account where email = ?").param(ASKED + "@primer.rs")
				.query(Long.class).single(), "competitor", 0);
	}

	/** A WebP of 400 by 300 whose ICC profile chunk is sixty four bytes of nothing. */
	private static byte[] aWebpWithAProfileThatIsNone() {
		byte[] simple = Base64.getDecoder().decode(PicturesThatCarryMetadata.SIMPLE_WEBP);
		ByteBuffer file = ByteBuffer.allocate(12 + 18 + 72 + simple.length - 12).order(ByteOrder.LITTLE_ENDIAN);
		file.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(file.capacity() - 8)
				.put("WEBP".getBytes(StandardCharsets.US_ASCII));
		/* VP8X: the flag of a profile, then the width and the height, each less one, in three bytes. */
		file.put("VP8X".getBytes(StandardCharsets.US_ASCII)).putInt(10).putInt(0x20)
				.put(new byte[] {(byte) 0x8f, 1, 0, (byte) 0x2b, 1, 0});
		file.put("ICCP".getBytes(StandardCharsets.US_ASCII)).putInt(64).put(new byte[64]);
		file.put(simple, 12, simple.length - 12);
		return file.array();
	}

	private PassportPage page(String number, Format format, WhatAPassportSays says) {
		return passport.of(db.sql("select id from competitor where member_number = ?").param(number)
				.query(Long.class).single(), format, says).orElseThrow().page();
	}

	private static BufferedImage picture(MockHttpServletResponse answered) throws IOException {
		assertThat(answered.getStatus()).isEqualTo(200);
		return ImageIO.read(new ByteArrayInputStream(answered.getContentAsByteArray()));
	}

	private static String read(BufferedImage picture) throws Exception {
		int wide = picture.getWidth();
		int high = picture.getHeight();

		return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(wide, high,
				picture.getRGB(0, 0, wide, high, null, 0, wide))))).getText();
	}

	private MockHttpServletResponse response(String path, String who) throws Exception {
		return response(path, who, null);
	}

	private MockHttpServletResponse response(String path, String who, String tag) throws Exception {
		MockHttpServletRequestBuilder request = get(path);

		if (who != null) {
			request.cookie(new Cookie(SessionCookie.NAME, sessions.get(who)));
		}

		if (tag != null) {
			request.header("If-None-Match", tag);
		}

		return http.perform(request).andReturn().getResponse();
	}

	private void member(String number, String first, String last, String gender) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, ?, ?, ?, date '1980-05-05',"
						+ " (select id from place where rank = 1), null, null, 2027,"
						+ " ?, null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, first, last, gender, "0011223377" + number).update();
	}

	private void memberOf(String number, int season) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values ((select id from competitor where member_number = ?), ?, 'feeExempt',"
						+ " 'Probni Probic', timestamptz '2026-09-01 10:00:00+00')")
				.params(number, season).update();
	}

	/** @param place an SQL expression for the town of the codebook, or null for one that was typed */
	private long event(String slug, String day, String kind, String place, String city, String country) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, cast(? as date), " + place + ", ?, (select id from country where code = ?),"
						+ " ?, false, '', '') returning id")
				.params(slug, slug, day, city, country, kind).query(Long.class).single();
	}

	private long race(long event, String name, String day, String kind, int limit, String kilometres) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, ?, false, cast(? as date), ?, ?, cast(? as numeric), 0, 0) returning id")
				.params(event, name, day, kind, limit, kilometres).query(Long.class).single();
	}

	private void run(String member, long race, String kilometres) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds,"
						+ " points) select (select id from competitor where member_number = ?), id, date,"
						+ " cast(? as numeric), 0, 0, 3600, 0 from race where id = ?")
				.params(member, kilometres, race).update();
	}

	private static byte[] aJpegOf(Color colour) throws IOException {
		BufferedImage picture = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
		Graphics2D pen = picture.createGraphics();
		pen.setColor(colour);
		pen.fillRect(0, 0, 400, 300);
		pen.dispose();

		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		ImageIO.write(picture, "jpeg", bytes);
		return bytes.toByteArray();
	}

	private long photo(Color colour, boolean withItsFile) throws IOException {
		byte[] bytes = aJpegOf(colour);
		long id = db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values ('image/jpeg', ?, ?, 0.25, 0.5, 0.8) returning id")
				.params(bytes.length, com.btl.portal.domain.photo.WhatAPictureIs.digestOf(bytes))
				.query(Long.class).single();

		if (withItsFile) {
			Files.write(FOLDER.resolve(String.valueOf(id)), bytes);
		}

		return id;
	}

	private void portrait(String number, Color colour, boolean withItsFile) throws IOException {
		db.sql("update competitor set photo_id = ? where member_number = ?")
				.params(photo(colour, withItsFile), number).update();
	}

	private void waiting(String number, Color colour) throws IOException {
		db.sql("insert into verification (queue, competitor_id, subject, body, photo_id, state)"
						+ " values ('profiles', (select id from competitor where member_number = ?), 'Nova slika', '',"
						+ " ?, 'waiting')")
				.params(number, photo(colour, true)).update();
	}

	private String account(String email, String role, String member) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni',"
						+ " 'Probic', ?, (select id from role where code = ?),"
						+ " (select id from competitor where member_number = ?))")
				.params(email, role, member).update();

		SecretToken session = SecretToken.fresh();
		Instant now = OCTOBER_2028;

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return session.secret();
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		Clock theClockOfOctober2028() {
			return new FixedAt(OCTOBER_2028);
		}
	}

	private static final class FixedAt extends Clock {

		private final Instant now;

		private FixedAt(Instant now) {
			this.now = now;
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}
	}
}
