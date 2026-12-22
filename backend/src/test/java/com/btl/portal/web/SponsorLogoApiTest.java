package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.TheEndOfTheTransaction;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.photo.PicturesOfASize;
import com.btl.portal.domain.photo.PicturesThatCarryMetadata;
import com.btl.portal.domain.photo.WhatAPictureIs;
import com.btl.portal.domain.photo.WithoutMetadata;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

/**
 * A SPONSOR'S LOGO SENT AND TAKEN DOWN ({@link SponsorLogoApi}).
 *
 * <p>Owner, PDL 24.11.2026: „Logo se otprema kao PNG, WebP ili JPEG, ne SVG.” and „Logo stoji providno na tamnoj
 * pozadini, bez svetle pločice.” So the three types are taken, an SVG is refused, the picture is kept whole and its
 * transparency stays. Two sponsors, each with a logo of its own, so a logo sent to one and written on the other is
 * a different answer.
 *
 * <p>And since 19.12.2026, „Jedno otpremanje, portal seče. […] portal sam pravi obe verzije (opseca prazan prostor i
 * smanjuje za svako mesto) i čuva ih uz sponzora.” So each logo sent is cut for the box and for the strip (V123), and
 * the OTHER sponsor stands with cuts of its own throughout, so a door that wrote or deleted the cuts of every sponsor,
 * or of the wrong one, gives a different answer.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class SponsorLogoApiTest {

	private static final Instant NOW = Instant.now();

	private static final String OVER_THE_SPONSORS = "moderator-logo-sponzori@primer.rs";

	private static final String OVER_THE_LEAGUES = "moderator-lige-logo@primer.rs";

	private static final String A_MEMBER = "clan-logo-sponzori@primer.rs";

	private static final Path PHOTOS = aFolderOfThisRunsOwn();

	private static Path aFolderOfThisRunsOwn() {
		try {
			return Files.createTempDirectory("btl-photos-sponsors-");
		}
		catch (IOException noFolder) {
			throw new IllegalStateException("no temporary folder to keep pictures in", noFolder);
		}
	}

	@DynamicPropertySource
	static void thePortalKeepsItsPicturesHere(DynamicPropertyRegistry registry) {
		registry.add("btl.photos.folder", PHOTOS::toString);
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	private final Map<String, String> cookies = new HashMap<>();

	private long this1;

	private long theOther;

	private long thisOnesLogo;

	private long theOthersLogo;

	private int issued;

	private long theOthersBoxCut;

	private long theOthersStripCut;

	@BeforeEach
	void twoSponsorsEachWithALogo() {
		/* A sponsor with no logo and no cuts is written FIRST, so neither of the two the cases are about is the
		   sponsor with the smallest identity: a cut written to „the first sponsor" instead of to this one is then a
		   different answer (measured: with Volt first, that mutation survived every case). */
		db.sql("insert into sponsor (name, url, description_sr, position) values ('Prvi', 'https://primer.rs/', 'Opis', 2)")
				.update();
		thisOnesLogo = aPhotoRow();
		theOthersLogo = aPhotoRow();
		this1 = sponsor("Volt", 0, thisOnesLogo);
		theOther = sponsor("Sofra", 1, theOthersLogo);
		theOthersBoxCut = aPhotoRow();
		theOthersStripCut = aPhotoRow();
		cut(theOther, "box", theOthersBoxCut);
		cut(theOther, "strip", theOthersStripCut);

		account(OVER_THE_SPONSORS, "moderator");
		ticked(OVER_THE_SPONSORS, "entity:sponsors");
		account(OVER_THE_LEAGUES, "moderator");
		ticked(OVER_THE_LEAGUES, "entity:leagues");
		account(A_MEMBER, "competitor");
	}

	private long sponsor(String name, int position, long logo) {
		return db.sql("insert into sponsor (name, url, logo_id, description_sr, in_strip, position)"
						+ " values (?, 'https://primer.rs/', ?, 'Opis', true, ?) returning id")
				.params(name, logo, position).query(Long.class).single();
	}

	private void cut(long sponsor, String place, long photo) {
		db.sql("insert into sponsor_logo_cut (sponsor_id, place, photo_id) values (?, ?, ?)")
				.params(sponsor, place, photo).update();
	}

	/** The cuts of this sponsor, as place and photo, in the order of the place. */
	private Map<String, Long> cutsOf(long sponsor) {
		Map<String, Long> cuts = new TreeMap<>();

		db.sql("select place, photo_id from sponsor_logo_cut where sponsor_id = ?").param(sponsor)
				.query((row, at) -> cuts.put(row.getString(1), row.getLong(2))).list();

		return cuts;
	}

	/**
	 * THIS SPONSOR GIVEN CUTS OF ITS OWN, returned as they stand. A sponsor of the set-up has none, so a refusal that
	 * took cuts away would take away nothing and no case would see it; a refusal is an answer and not an error, so what
	 * it did before it answered is kept (PENDING, PR 933 security review, low 3).
	 */
	private Map<String, Long> thisOnesCutsStand() {
		cut(this1, "box", aPhotoRow());
		cut(this1, "strip", aPhotoRow());

		/* THE SET-UP SAYS WHAT IT SET UP (PR 947, low N2): "the cuts that stood" equal "the cuts that stand" also when there
		   were none and none remain, and a refusal that deleted them would then be green. */
		assertThat(cutsOf(this1)).as("the set-up left this sponsor two cuts").hasSize(2);

		return cutsOf(this1);
	}

	private Map<String, Long> theOthersCuts() {
		return Map.of("box", theOthersBoxCut, "strip", theOthersStripCut);
	}

	private long aPhotoRow() {
		return db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values ('image/png', 4096, ?, 0.5, 0.5, 1) returning id")
				.param(String.format("%064x", 0x5d0000 + ++issued)).query(Long.class).single();
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at, password_hash)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = ?),"
						+ " timestamptz '2026-09-02 10:00:00+00', null)")
				.params(email, role).update();

		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(NOW.minus(Duration.ofDays(1))),
						Timestamp.from(NOW), Timestamp.from(NOW.plus(SessionLife.LASTS)))
				.update();

		cookies.put(email, session.secret());
	}

	private void ticked(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(email, right).update();
	}

	private MockHttpServletResponse sent(AbstractMockHttpServletRequestBuilder<?> asks, String email) throws Exception {
		return http.perform(email == null ? asks : asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(email))))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse logo(long sponsor, byte[] content, String email) throws Exception {
		MockMultipartHttpServletRequestBuilder asking = multipart("/api/sponsors/" + sponsor + "/logo");

		if (content != null) {
			asking.file(new MockMultipartFile("picture", "logo.png", MediaType.IMAGE_PNG_VALUE, content));
		}

		return sent(asking.with(csrf()), email);
	}

	private MockHttpServletResponse takenDown(long sponsor, String email) throws Exception {
		return sent(delete("/api/sponsors/" + sponsor + "/logo").with(csrf()), email);
	}

	private String reason(MockHttpServletResponse answer) throws Exception {
		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(400);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).path("reason").asString();
	}

	private Long logoOf(long sponsor) {
		return db.sql("select logo_id from sponsor where id = ?").param(sponsor).query(Long.class).optional()
				.orElse(null);
	}

	private boolean stands(long photo) {
		return db.sql("select exists (select 1 from photo where id = ?)").param(photo).query(Boolean.class).single();
	}

	private List<String> everyLogo() {
		return db.sql("select name || ' ' || coalesce(logo_id::text, '-') from sponsor order by id").query(String.class)
				.list();
	}

	private List<String> asItWas() {
		return List.of("Prvi -", "Volt " + thisOnesLogo, "Sofra " + theOthersLogo);
	}

	/** A logo the way a sponsor sends one for a dark page: a mark on a background that is not there. */
	private static byte[] aLogoOnNothing() throws IOException {
		BufferedImage drawn = new BufferedImage(40, 16, BufferedImage.TYPE_INT_ARGB);

		for (int x = 10; x < 30; x++) {
			for (int y = 4; y < 12; y++) {
				drawn.setRGB(x, y, 0xFFFFC300);
			}
		}

		ByteArrayOutputStream out = new ByteArrayOutputStream();

		ImageIO.write(drawn, "png", out);

		return out.toByteArray();
	}

	/** A logo of 1500 by 700, a mark of 1200 by 400 on nothing, away from the middle. */
	private static byte[] aLargeLogoOnNothing() throws IOException {
		BufferedImage drawn = new BufferedImage(1500, 700, BufferedImage.TYPE_INT_ARGB);

		for (int x = 211; x < 1411; x++) {
			for (int y = 97; y < 497; y++) {
				drawn.setRGB(x, y, 0xFF00A0E0);
			}
		}

		ByteArrayOutputStream out = new ByteArrayOutputStream();

		ImageIO.write(drawn, "png", out);

		return out.toByteArray();
	}

	private BufferedImage theFileOf(long photo) throws IOException {
		return ImageIO.read(new ByteArrayInputStream(Files.readAllBytes(PHOTOS.resolve(String.valueOf(photo)))));
	}

	// THE DOOR -----------------------------------------------------------------------------------------

	@Test
	void nobodySignedInIsAskedToSignInOnBoth() throws Exception {
		assertThat(logo(this1, aLogoOnNothing(), null).getStatus()).isEqualTo(401);
		assertThat(takenDown(this1, null).getStatus()).isEqualTo(401);
		assertThat(everyLogo()).containsExactlyElementsOf(asItWas());
	}

	@Test
	void whoeverLacksTheRightOverTheSponsorsIsAnsweredAsIfNothingWereThere() throws Exception {
		for (String email : List.of(OVER_THE_LEAGUES, A_MEMBER)) {
			assertThat(logo(this1, aLogoOnNothing(), email).getStatus()).as(email).isEqualTo(404);
			assertThat(takenDown(this1, email).getStatus()).as(email).isEqualTo(404);
		}

		assertThat(everyLogo()).containsExactlyElementsOf(asItWas());
	}

	@Test
	void aSponsorNobodyHasIsNotFoundOnBoth() throws Exception {
		long nobodys = db.sql("select max(id) + 1000 from sponsor").query(Long.class).single();

		assertThat(logo(nobodys, aLogoOnNothing(), OVER_THE_SPONSORS).getStatus()).isEqualTo(404);
		assertThat(takenDown(nobodys, OVER_THE_SPONSORS).getStatus()).isEqualTo(404);
		assertThat(everyLogo()).containsExactlyElementsOf(asItWas());
	}

	// SENDING ------------------------------------------------------------------------------------------

	@Test
	void aLogoStandsAtOnceWholeAndSeeThroughOnThisSponsorAloneAndTheOneItReplacedGoes() throws Exception {
		byte[] sent = aLogoOnNothing();
		MockHttpServletResponse answer = logo(this1, sent, OVER_THE_SPONSORS);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

		Long now = logoOf(this1);

		assertThat(now).isNotNull().isNotEqualTo(thisOnesLogo);

		byte[] stored = Files.readAllBytes(PHOTOS.resolve(String.valueOf(now)));
		BufferedImage read = ImageIO.read(new ByteArrayInputStream(stored));

		/* „Logo se ne seče u krug; čuva se ceo, providnost ostaje.” The whole picture, its size, and a corner
		   that was nothing is still nothing. */
		assertThat(read.getWidth() + "x" + read.getHeight()).isEqualTo("40x16");
		assertThat(read.getColorModel().hasAlpha()).isTrue();
		assertThat(read.getRGB(0, 0) >>> 24).as("the background of the logo is no longer see-through").isZero();
		assertThat(read.getRGB(20, 8)).isEqualTo(0xFFFFC300);

		String digest = WhatAPictureIs.digestOf(stored);

		assertThat(db.sql("select digest || ' ' || media_type || ' ' || byte_size from photo where id = ?").param(now)
				.query(String.class).single()).isEqualTo(digest + " image/png " + stored.length);
		for (String[] column : new String[][] {{"crop_x", "0.5"}, {"crop_y", "0.5"}, {"crop_diameter", "1"}}) {
			assertThat(db.sql("select " + column[0] + " from photo where id = ?").param(now)
					.query(BigDecimal.class).single()).as(column[0]).isEqualByComparingTo(column[1]);
		}
		assertThat(mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).path("logo").asString())
				.isEqualTo("/api/photos/" + digest);
		assertThat(everyLogo()).containsExactly("Prvi -", "Volt " + now, "Sofra " + theOthersLogo);

		TheEndOfTheTransaction.broughtForward(db);

		assertThat(stands(thisOnesLogo)).as("the replaced logo's row is still there").isFalse();
		assertThat(stands(now)).isTrue();
		assertThat(stands(theOthersLogo)).as("the logo of the sponsor beside it went").isTrue();

		/* And it is the picture the public address answers, as the front page reads it. */
		assertThat(http.perform(get("/api/photos/" + digest)).andReturn().getResponse().getContentAsByteArray())
				.isEqualTo(stored);
	}

	@ParameterizedTest
	@ValueSource(strings = {"image/jpeg", "image/png", "image/webp"})
	void eachOfTheThreeTypesIsTakenByItsBytesAndWhatTheCameraWroteIsTakenOff(String type) throws Exception {
		byte[] sent = switch (type) {
			case "image/jpeg" -> PicturesThatCarryMetadata.aTelephoneJpeg(6);
			case "image/png" -> PicturesThatCarryMetadata.aPngThatSaysEverything(6);
			default -> PicturesThatCarryMetadata.aTelephoneWebp(6);
		};

		MockHttpServletResponse answer = logo(this1, sent, OVER_THE_SPONSORS);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

		long photo = logoOf(this1);
		byte[] stored = Files.readAllBytes(PHOTOS.resolve(String.valueOf(photo)));

		assertThat(db.sql("select media_type from photo where id = ?").param(photo).query(String.class).single())
				.isEqualTo(type);
		assertThat(PicturesThatCarryMetadata.says(stored, PicturesThatCarryMetadata.WHERE_AND_WITH_WHAT)).isFalse();
		assertThat(stored).isEqualTo(WithoutMetadata.of(sent, type));
	}

	@Test
	void aSponsorDeletedLeavesItsLogoAnAddressThatAnswersNothingAnyMore() throws Exception {
		/* End to end, as the front page meets it (independent security review of PR 826, 24.11.2026, low N3): the
		   address the logo was handed out under answers the picture while the sponsor stands, and a 404 once the
		   sponsor is deleted, and not only a row that is gone from the table. */
		MockHttpServletResponse answer = logo(this1, aLogoOnNothing(), OVER_THE_SPONSORS);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

		String address = mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).path("logo").asString();

		assertThat(address).startsWith("/api/photos/");
		assertThat(http.perform(get(address)).andReturn().getResponse().getStatus()).isEqualTo(200);
		assertThat(sent(delete("/api/sponsors/" + this1).with(csrf()), OVER_THE_SPONSORS).getStatus()).isEqualTo(204);

		TheEndOfTheTransaction.broughtForward(db);

		assertThat(http.perform(get(address)).andReturn().getResponse().getStatus()).isEqualTo(404);
	}

	@Test
	void anSvgIsRefusedAsSomethingThatIsNotAPicture() throws Exception {
		Map<String, Long> theCutsThatStood = thisOnesCutsStand();

		/* „ne SVG” (SVG može da nosi skriptu). Sent under a picture's name and type, which decide nothing. */
		byte[] svg = ("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\">"
				+ "<script>alert(1)</script><rect width=\"10\" height=\"10\"/></svg>").getBytes(StandardCharsets.UTF_8);

		assertThat(reason(logo(this1, svg, OVER_THE_SPONSORS))).isEqualTo(MePhotoApi.THIS_IS_NOT_A_PICTURE);
		assertThat(everyLogo()).containsExactlyElementsOf(asItWas());
		assertThat(cutsOf(this1)).as("a refusal leaves the cuts that stood").isEqualTo(theCutsThatStood);
	}

	@Test
	void aLogoIsRefusedForWhatAMembersPictureIsRefusedFor() throws Exception {
		Map<String, Long> theCutsThatStood = thisOnesCutsStand();

		assertThat(reason(logo(this1, null, OVER_THE_SPONSORS))).isEqualTo(MePhotoApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(reason(logo(this1, new byte[0], OVER_THE_SPONSORS))).isEqualTo(MePhotoApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(reason(logo(this1, "nije slika".getBytes(StandardCharsets.UTF_8), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THIS_IS_NOT_A_PICTURE);
		assertThat(reason(logo(this1, "GIF89a\u0001\u0000".getBytes(StandardCharsets.ISO_8859_1), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THIS_IS_NOT_A_PICTURE);
		assertThat(everyLogo()).containsExactlyElementsOf(asItWas());
		assertThat(cutsOf(this1)).as("a refusal leaves the cuts that stood").isEqualTo(theCutsThatStood);
	}

	@Test
	void theLargestFileIsTakenAndOneByteMoreIsNot() throws Exception {
		byte[] largest = new byte[WhatAPictureIs.AT_MOST_BYTES];
		byte[] jpeg = PicturesThatCarryMetadata.jpeg(false);

		System.arraycopy(jpeg, 0, largest, 0, jpeg.length);

		byte[] oneMore = new byte[WhatAPictureIs.AT_MOST_BYTES + 1];

		System.arraycopy(jpeg, 0, oneMore, 0, jpeg.length);

		assertThat(reason(logo(theOther, oneMore, OVER_THE_SPONSORS))).isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(logoOf(theOther)).isEqualTo(theOthersLogo);
		assertThat(cutsOf(theOther)).as("a refusal for the size of the file leaves the cuts that stood").isEqualTo(theOthersCuts());
		assertThat(logo(this1, largest, OVER_THE_SPONSORS).getStatus()).isEqualTo(200);
	}

	@Test
	void aLogoOfMorePixelsThanTheCutTakesIsRefusedOnEachCeiling() throws Exception {
		Map<String, Long> theCutsThatStood = thisOnesCutsStand();

		assertThat(reason(logo(this1, PicturesOfASize.png(5_000, 5_001), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(reason(logo(this1, PicturesOfASize.webpOverItsCeiling(), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(logoOf(this1)).isEqualTo(thisOnesLogo);
		assertThat(cutsOf(this1)).as("a refusal leaves the cuts that stood").isEqualTo(theCutsThatStood);
		assertThat(logo(this1, PicturesOfASize.png(5_000, 5_000), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);
	}

	@Test
	void aLogoOfALongEdgeMoreThanTheCutTakesIsRefusedAtTheDoorWhateverItsPixelsAre() throws Exception {
		Map<String, Long> theCutsThatStood = thisOnesCutsStand();

		/* ADL: „Uz granicu piksela važi i granica od najviše 8000 piksela po strani, na svakim vratima kroz koja slika
		 * ulazi.” 25 000 000 by 1 is under the ceiling of pixels and is a PNG of some 97 KB, so only the edge refuses it,
		 * and it must do so before anything is decoded or kept: the logo that stood still stands. */
		assertThat(reason(logo(this1, PicturesOfASize.png(25_000_000, 1), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(reason(logo(this1, PicturesOfASize.png(8_001, 1), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(reason(logo(this1, PicturesOfASize.png(1, 8_001), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(logoOf(this1)).isEqualTo(thisOnesLogo);
		assertThat(cutsOf(this1)).as("a refusal leaves the cuts that stood").isEqualTo(theCutsThatStood);
		assertThat(logo(this1, PicturesOfASize.png(8_000, 1), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);
	}

	@Test
	void aLogoWhoseHeaderIsOnlyMendedByTakingTheMetadataOffIsMeasuredAsMended() throws Exception {
		Map<String, Long> theCutsThatStood = thisOnesCutsStand();

		/* The header the doors read first is the one the reader cannot read, because a text block stands before
		 * IHDR; what is stored and decoded is the file with the block taken off. The edge is the edge of THAT
		 * file (ADL: „…na svakim vratima kroz koja slika ulazi.”). */
		assertThat(reason(logo(this1, PicturesOfASize.pngBehindANote(8_001), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(reason(logo(this1, PicturesOfASize.pngBehindANote(25_000_000), OVER_THE_SPONSORS)))
				.isEqualTo(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		assertThat(logoOf(this1)).isEqualTo(thisOnesLogo);
		assertThat(cutsOf(this1)).as("a refusal leaves the cuts that stood").isEqualTo(theCutsThatStood);
		assertThat(logo(this1, PicturesOfASize.pngBehindANote(8_000), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);
	}

	// THE CUTS ---------------------------------------------------------------------------------------

	@Test
	void aLogoSentIsCutForTheBoxAndForTheStripAndBothAreKeptBesideIt() throws Exception {
		MockHttpServletResponse answer = logo(this1, aLargeLogoOnNothing(), OVER_THE_SPONSORS);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

		Map<String, Long> cuts = cutsOf(this1);

		assertThat(cuts.keySet()).containsExactly("box", "strip");
		assertThat(cuts.values()).doesNotContainNull().doesNotHaveDuplicates().doesNotContain(logoOf(this1));

		/* The rim of nothing is gone and each is made small to its place: 492 by 164 for the box, 236 by 79 for a
		   tile of the strip (SponsorLogoCut.Place). */
		BufferedImage box = theFileOf(cuts.get("box"));
		BufferedImage strip = theFileOf(cuts.get("strip"));

		assertThat(box.getWidth() + "x" + box.getHeight()).isEqualTo("492x164");
		assertThat(strip.getWidth() + "x" + strip.getHeight()).isEqualTo("236x79");
		assertThat(box.getRGB(0, 0)).as("the corner of the cut is the mark, not the rim").isEqualTo(0xFF00A0E0);

		/* Each address the answer names is the picture of that place, and the public route answers it. */
		JsonNode said = mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));

		for (String[] place : new String[][] {{"boxLogo", "box"}, {"stripLogo", "strip"}}) {
			byte[] stored = Files.readAllBytes(PHOTOS.resolve(String.valueOf(cuts.get(place[1]))));
			String digest = WhatAPictureIs.digestOf(stored);

			assertThat(said.path(place[0]).asString()).as(place[0]).isEqualTo("/api/photos/" + digest);
			assertThat(db.sql("select digest || ' ' || media_type || ' ' || byte_size from photo where id = ?")
					.param(cuts.get(place[1])).query(String.class).single())
					.isEqualTo(digest + " image/png " + stored.length);
			assertThat(http.perform(get("/api/photos/" + digest)).andReturn().getResponse().getContentAsByteArray())
					.as(place[0]).isEqualTo(stored);
		}

		assertThat(cutsOf(theOther)).as("the cuts of the sponsor beside it").isEqualTo(theOthersCuts());
		assertThat(db.sql("select count(*) from sponsor_logo_cut").query(Integer.class).single())
				.as("a cut was written to a sponsor that is neither").isEqualTo(4);
	}

	@Test
	void aLogoSentAgainReplacesBothCutsAndThePicturesOfTheOldOnesGo() throws Exception {
		assertThat(logo(this1, aLargeLogoOnNothing(), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);

		Map<String, Long> first = cutsOf(this1);

		assertThat(logo(this1, aLogoOnNothing(), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);

		Map<String, Long> second = cutsOf(this1);

		assertThat(second.keySet()).containsExactly("box", "strip");
		assertThat(second.values()).doesNotContainAnyElementsOf(first.values());
		/* The second logo is 40 by 16 with a mark of 20 by 8: cut, and too small to be made smaller. */
		assertThat(theFileOf(second.get("box")).getWidth() + "x" + theFileOf(second.get("box")).getHeight())
				.isEqualTo("20x8");

		TheEndOfTheTransaction.broughtForward(db);

		assertThat(first.values().stream().map(this::stands).toList()).containsExactly(false, false);
		assertThat(second.values().stream().map(this::stands).toList()).containsExactly(true, true);
		assertThat(cutsOf(theOther)).isEqualTo(theOthersCuts());
		assertThat(theOthersCuts().values().stream().map(this::stands).toList()).containsExactly(true, true);
	}

	@Test
	void aLogoTheCutCannotReadStandsWithNoCutsAndTheFrontPageDrawsItWhole() throws Exception {
		/* A header that claims 5000 by 5000 and nothing after it: within every ceiling, so the logo is kept, and
		   nothing to decode, so there is no cut. The cuts of the logo it replaced go all the same. */
		assertThat(logo(this1, aLargeLogoOnNothing(), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);

		MockHttpServletResponse answer = logo(this1, PicturesOfASize.png(5_000, 5_000), OVER_THE_SPONSORS);

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);
		assertThat(cutsOf(this1)).isEmpty();

		JsonNode said = mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));

		assertThat(said.path("logo").asString()).startsWith("/api/photos/");
		assertThat(said.path("boxLogo").isNull()).isTrue();
		assertThat(said.path("stripLogo").isNull()).isTrue();
		assertThat(cutsOf(theOther)).isEqualTo(theOthersCuts());
	}

	// TAKING DOWN --------------------------------------------------------------------------------------

	@Test
	void theLogoTakenDownTakesItsCutsWithItAndTheirPicturesGo() throws Exception {
		assertThat(logo(this1, aLargeLogoOnNothing(), OVER_THE_SPONSORS).getStatus()).isEqualTo(200);

		Map<String, Long> cuts = cutsOf(this1);

		assertThat(takenDown(this1, OVER_THE_SPONSORS).getStatus()).isEqualTo(204);
		assertThat(cutsOf(this1)).isEmpty();
		assertThat(cutsOf(theOther)).isEqualTo(theOthersCuts());

		TheEndOfTheTransaction.broughtForward(db);

		assertThat(cuts.values().stream().map(this::stands).toList()).containsExactly(false, false);
		assertThat(theOthersCuts().values().stream().map(this::stands).toList()).containsExactly(true, true);
	}

	@Test
	void theLogoTakenDownLeavesTheSponsorWithoutOneAndItsRowGoes() throws Exception {
		assertThat(takenDown(this1, OVER_THE_SPONSORS).getStatus()).isEqualTo(204);
		assertThat(everyLogo()).containsExactly("Prvi -", "Volt -", "Sofra " + theOthersLogo);

		TheEndOfTheTransaction.broughtForward(db);

		assertThat(stands(thisOnesLogo)).isFalse();
		assertThat(stands(theOthersLogo)).isTrue();
	}

	@Test
	void takingDownWhatIsNotThereIsNotAnError() throws Exception {
		takenDown(this1, OVER_THE_SPONSORS);

		assertThat(takenDown(this1, OVER_THE_SPONSORS).getStatus()).isEqualTo(204);
		assertThat(logoOf(this1)).isNull();
	}
}
