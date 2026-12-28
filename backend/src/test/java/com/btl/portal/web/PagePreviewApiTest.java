package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.card.EventCard;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.domain.card.WhatAnEventSays;
import com.btl.portal.domain.photo.SmallPicture;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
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

import javax.imageio.ImageIO;
import java.net.URI;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHAT THE FIRST ANSWER OF THE SERVER SAYS OF A PUBLIC PAGE, AND THE CARD OF AN EVENT ({@link PagePreviewApi},
 * {@link EventCards}), over the database a visitor's portal reads.
 *
 * <p>The words themselves are {@code WhatAnEventSaysTest}'s, against the browser's; here they are measured to be the words of
 * THIS event, this team and this league, with another of each beside it, for a visitor and for a member alike. The three
 * answers are told apart: a page, an address with nothing at it, and an address that is no page of ours. The fourth, a
 * server that is down, is nginx's and is measured in {@code TheProxyInFrontOfThePortalTest}.
 */
@SpringBootTest(properties = "btl.photos.folder=${java.io.tmpdir}/btl-page-preview-test")
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, CompetitorCardApiTest.TheClockTheseCasesUse.class})
@Transactional
class PagePreviewApiTest {

	private static final String TYPED = "Kros <script>alert(1)</script> \"Čika\" & 'Đoka'";

	private final ObjectMapper json = new ObjectMapper();

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private EventCards cards;

	@Autowired
	private TeamAndLeagueCards teamsAndLeagues;

	@Autowired
	private CalendarApi calendar;

	@Autowired
	private CompetitorCards profiles;

	@Autowired
	private Clock clock;

	@Value("${btl.portal.address}")
	private String portal;

	@BeforeEach
	void aCalendarWithTwoOfEverything() {
		event("prvi-kros-2027", "Prvi kros", "2027-03-07", "race");
		race("prvi-kros-2027", "2027-03-07", "7.00", "11:00", 0);
		event("beogradski-maraton-2027", "Beogradski maraton", "2027-04-17", "race");
		race("beogradski-maraton-2027", "2027-04-17", "21.10", "09:00", 0);
		race("beogradski-maraton-2027", "2027-04-18", "42.20", "08:00", 19800);
		event("btl-sredom-2029", "BTL sredom", "2029-01-10", "training");
		db.sql("update btl_event set start_time = time '18:00' where slug = 'btl-sredom-2029'").update();
		event("opasno-ime-2027", TYPED, "2027-05-01", "gathering");

		team("prvi-tim", "Prvi tim", "Niš");
		team("dunavski-trkaci", "Dunavski \"trkači\"", "Novi Sad");
		league("prva-liga-2027", "Prva liga", 2027);
		league("runtrace-2028", "RunTrace liga", 2028);
		league("daleka-liga-2031", "Daleka liga", 2031);
	}

	// ------------------------------------------------------------------------------------- an event

	@Test
	void anEventIsSentWithItsTitleItsDescriptionAndItsCard() throws Exception {
		MockHttpServletResponse answered = page("/sr/kalendar/beogradski-maraton-2027", null);
		String card = portal + shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).card();
		String title = "Beogradski maraton 2027, 17. i 18. april, " + town();
		String description = town() + ", 17. i 18. april 2027.";

		assertThat(answered.getStatus()).isEqualTo(200);
		assertThat(answered.getContentType()).isEqualTo("text/html;charset=UTF-8");
		assertThat(answered.getHeader("Cache-Control")).isEqualTo("no-store");
		assertThat(card).matches(".*/api/cards/event/[0-9]+-sr1-[0-9a-f]{16}\\.jpg");
		assertThat(answered.getContentAsString()).isEqualTo(String.join("\n    ",
				"<title>" + title + "</title>",
				"<meta name=\"description\" content=\"" + description + "\" />",
				"<link rel=\"canonical\" href=\"" + portal + "/sr/kalendar/beogradski-maraton-2027\" />",
				"<link rel=\"alternate\" hreflang=\"sr\" href=\"" + portal + "/sr/kalendar/beogradski-maraton-2027\" />",
				"<link rel=\"alternate\" hreflang=\"en\" href=\"" + portal + "/en/kalendar/beogradski-maraton-2027\" />",
				"<link rel=\"alternate\" hreflang=\"x-default\" href=\"" + portal + "/sr/kalendar/beogradski-maraton-2027\" />",
				"<meta property=\"og:type\" content=\"website\" />",
				"<meta property=\"og:site_name\" content=\"Balkanska trkačka liga\" />",
				"<meta property=\"og:title\" content=\"" + title + "\" />",
				"<meta property=\"og:description\" content=\"" + description + "\" />",
				"<meta property=\"og:url\" content=\"" + portal + "/sr/kalendar/beogradski-maraton-2027\" />",
				"<meta property=\"og:locale\" content=\"sr_RS\" />",
				"<meta property=\"og:locale:alternate\" content=\"en_GB\" />",
				"<meta property=\"og:image\" content=\"" + card + "\" />",
				"<meta property=\"og:image:type\" content=\"image/jpeg\" />",
				"<meta property=\"og:image:width\" content=\"1200\" />",
				"<meta property=\"og:image:height\" content=\"630\" />",
				"<meta property=\"og:image:alt\" content=\"Kartica događaja: Beogradski maraton\" />",
				"<meta name=\"twitter:card\" content=\"summary_large_image\" />",
				"<meta name=\"twitter:title\" content=\"" + title + "\" />",
				"<meta name=\"twitter:description\" content=\"" + description + "\" />",
				"<meta name=\"twitter:image\" content=\"" + card + "\" />",
				"<meta name=\"twitter:image:alt\" content=\"Kartica događaja: Beogradski maraton\" />") + "\n");
	}

	@Test
	void theEnglishPageOfAnEventIsInEnglishWithAnEnglishCard() throws Exception {
		String block = page("/en/kalendar/beogradski-maraton-2027", null).getContentAsString();

		assertThat(block).startsWith("<title>Beogradski maraton 2027, 17 and 18 April, " + englishTown() + "</title>");
		assertThat(content(block, "og:description")).isEqualTo(englishTown() + ", 17 and 18 April 2027.");
		assertThat(content(block, "og:image")).isEqualTo(portal + shown("beogradski-maraton-2027", WhatACardSays.ENGLISH).card())
				.contains("-en1-");
		assertThat(content(block, "og:image:alt")).isEqualTo("Event card: Beogradski maraton");
		assertThat(content(block, "og:locale")).isEqualTo("en_GB");
		assertThat(content(block, "og:locale:alternate")).isEqualTo("sr_RS");
		assertThat(block).contains("<link rel=\"canonical\" href=\"" + portal + "/en/kalendar/beogradski-maraton-2027\" />")
				.contains("hreflang=\"x-default\" href=\"" + portal + "/sr/kalendar/beogradski-maraton-2027\"");
	}

	/** The country in the language of the card: the codebook writes it in Serbian alone. */
	@Test
	void theCountryIsWrittenInTheLanguageOfTheCard() {
		assertThat(shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).facts().country()).isEqualTo("Kina");
		assertThat(shown("beogradski-maraton-2027", WhatACardSays.ENGLISH).facts().country()).isEqualTo("China");
	}

	/** „Samo mesto i datum” (owner, 27.12.2026): neither the hour nor what it is, though the first of the two has an hour. */
	@Test
	void aTrainingAndAGatheringAreSaidByTheirTownAndTheirDayAlone() throws Exception {
		assertThat(content(page("/sr/kalendar/btl-sredom-2029", null).getContentAsString(), "description"))
				.isEqualTo(town() + ", 10. januar 2029.");
		assertThat(content(page("/sr/kalendar/opasno-ime-2027", null).getContentAsString(), "description"))
				.isEqualTo(town() + ", 1. maj 2027.");
	}

	@Test
	void aNameSomebodyTypedIsTextInEveryAttributeAndNeverATag() throws Exception {
		String block = page("/sr/kalendar/opasno-ime-2027", null).getContentAsString();

		assertThat(block).doesNotContain("<script").contains("<title>Kros &lt;script&gt;alert(1)&lt;/script&gt; &quot;Čika&quot; &amp; &#39;Đoka&#39; 2027,");
		assertThat(content(block, "og:image:alt")).isEqualTo("Kartica događaja: Kros &lt;script&gt;alert(1)&lt;/script&gt; &quot;Čika&quot; &amp; &#39;Đoka&#39;");
		assertThat(content(page("/sr/tim/dunavski-trkaci", null).getContentAsString(), "og:title"))
				.isEqualTo("Dunavski &quot;trkači&quot;, Novi Sad · Balkanska trkačka liga");
	}

	/** The administration reads a league before anybody else does, and is answered here as a visitor is. */
	@Test
	void whoeverAsksIsAnsweredWhatAVisitorIs() throws Exception {
		String session = aSuperadmin();

		assertThat(response(get("/api/me"), session).getStatus()).as("a session the server knows").isEqualTo(200);
		assertThat(response(get("/api/leagues"), session).getContentAsString()).contains("daleka-liga-2031");

		for (String address : List.of("/sr/kalendar/beogradski-maraton-2027", "/sr/tim/dunavski-trkaci", "/sr/liga/runtrace-2028",
				"/sr/liga/daleka-liga-2031", "/sr/lige")) {
			assertThat(page(address, session).getContentAsString()).as(address).isEqualTo(page(address, null).getContentAsString());
		}
	}

	// ------------------------------------------------------------------------------------- the card

	@Test
	void theCardOfAnEventIsAPictureKeptForADayAndAnyAddressOfItIsTheCardOfToday() throws Exception {
		String address = shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).card();
		MockHttpServletResponse answered = response(get(address), null);
		BufferedImage card = ImageIO.read(new ByteArrayInputStream(answered.getContentAsByteArray()));

		assertThat(answered.getStatus()).isEqualTo(200);
		assertThat(answered.getContentType()).startsWith("image/jpeg");
		assertThat(answered.getHeader("Cache-Control")).isEqualTo("max-age=86400, private");
		assertThat(card.getWidth()).isEqualTo(1200);
		assertThat(card.getHeight()).isEqualTo(630);
		assertThat(answered.getContentAsByteArray()).isEqualTo(EventCard.jpeg(
				new WhatAnEventSays(WhatACardSays.SERBIAN).face(shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).facts())));
		assertThat(response(get(address.replaceAll("-[0-9a-f]{16}\\.jpg$", "-0123456789abcdef.jpg")), null).getContentAsByteArray())
				.isEqualTo(answered.getContentAsByteArray());
		assertThat(response(get(shown("prvi-kros-2027", WhatACardSays.SERBIAN).card()), null).getContentAsByteArray())
				.isNotEqualTo(answered.getContentAsByteArray());
	}

	/** The language is the one of the address: the English card is not the Serbian one under another name. */
	@Test
	void theCardIsDrawnInTheLanguageItsAddressNames() throws Exception {
		for (WhatACardSays language : List.of(WhatACardSays.SERBIAN, WhatACardSays.ENGLISH)) {
			EventCards.Shown event = shown("beogradski-maraton-2027", language);

			assertThat(response(get(event.card()), null).getContentAsByteArray()).as(language.code())
					.isEqualTo(EventCard.jpeg(new WhatAnEventSays(language).face(event.facts())));
		}
	}

	/** Every change of what stands on the card is another address, and what does not stand on it is not. */
	@Test
	void whatAnEventIsDecidesTheAddressOfItsCard() {
		Set<String> addresses = new HashSet<>(Set.of(theCard()));

		db.sql("update btl_event set link = 'https://primer.rs/', description = 'Opis' where slug = 'beogradski-maraton-2027'").update();
		db.sql("update btl_event set name = 'Drugi' where slug = 'prvi-kros-2027'").update();
		assertThat(addresses.add(theCard())).as("something the card does not say moved it").isFalse();

		for (String change : List.of(
				"update btl_event set name = 'Beogradski maraton 35' where slug = 'beogradski-maraton-2027'",
				"update btl_event set place_id = (select id from place where rank = 2) where slug = 'beogradski-maraton-2027'",
				"update race set distance_km = 21.0 where distance_km = 21.1",
				"update race set date = date '2027-04-19' where distance_km = 42.2",
				"delete from race where distance_km = 21.0")) {
			db.sql(change).update();
			assertThat(addresses.add(theCard())).as(change).isTrue();
		}
	}

	/** The hour of a race leaves with its day, at midnight in Belgrade (owner, 26.12.2026), and the card moves. */
	@Test
	void theCardOfARaceThatHasBeenRunHasNoHourAndAnotherAddress() {
		assertThat(readAt("2027-03-07T22:59:59Z", "prvi-kros-2027").card()).isEqualTo(readAt("2027-01-01T00:00:00Z", "prvi-kros-2027").card())
				.isNotEqualTo(readAt("2027-03-07T23:00:00Z", "prvi-kros-2027").card());
	}

	private EventCards.Shown readAt(String moment, String slug) {
		return new EventCards(db, calendar, profiles, Clock.fixed(Instant.parse(moment), ZoneOffset.UTC))
				.at(slug, WhatACardSays.SERBIAN).orElseThrow();
	}

	@Test
	void anEventThatIsGoneHasNoCardAndItsPageIsNotIndexed() throws Exception {
		String address = theCard();
		String nothing = response(get("/api/cards/event/999999999-sr1-0123456789abcdef.jpg"), null).getContentAsString();

		assertThat(response(get(address), null).getStatus()).isEqualTo(200);
		db.sql("delete from race where event_id = (select id from btl_event where slug = 'beogradski-maraton-2027')").update();
		db.sql("delete from btl_event where slug = 'beogradski-maraton-2027'").update();

		assertThat(response(get(address), null).getStatus()).isEqualTo(404);
		assertThat(response(get(address), null).getContentAsString()).isEqualTo(nothing);
		assertThat(page("/sr/kalendar/beogradski-maraton-2027", null).getContentAsString())
				.contains("<meta name=\"robots\" content=\"noindex\" />");
	}

	@ParameterizedTest
	@ValueSource(strings = {"1", "1-sr1", "1-de1-0123456789abcdef", "1-sr0-0123456789abcdef", "1-sr1-0123456789ABCDEF",
			"1-sr1-0123456789abcdef0", "x-sr1-0123456789abcdef", "1234567890123456789-sr1-0123456789abcdef"})
	void aNameOfAnotherShapeIsNoCard(String name) throws Exception {
		assertThat(cards.card(name)).isInstanceOf(CompetitorCards.NothingIsHere.class);
		assertThat(response(get("/api/cards/event/" + name + ".jpg"), null).getStatus()).isEqualTo(404);
	}

	/**
	 * ONE CARD AT A TIME OVER BOTH KINDS: while the card of a profile is being drawn, the card of an event waits its turn, and
	 * the route says „not now". The queue is the one {@link CompetitorCards} holds.
	 */
	@Test
	void theCardOfAnEventStandsInTheQueueOfTheCardsOfTheProfiles() throws Exception {
		SmallPictures drawn = new SmallPictures(1 << 20, 0);
		EventCards held = new EventCards(db, calendar, drawn, clock);
		String name = theCard().replaceAll("^.*/|\\.jpg$", "");
		CountDownLatch drawing = new CountDownLatch(1);
		CountDownLatch letGo = new CountDownLatch(1);
		CompletableFuture<SmallPictures.Answer> other = CompletableFuture.supplyAsync(() -> drawn.of(
				new SmallPictures.Key("a".repeat(64), "card"), () -> {
					drawing.countDown();
					try {
						letGo.await(10, TimeUnit.SECONDS);
					} catch (InterruptedException stopped) {
						Thread.currentThread().interrupt();
					}
					return Optional.of(new SmallPicture.Cut(new byte[] {1}, "image/jpeg"));
				}));

		try {
			assertThat(drawing.await(10, TimeUnit.SECONDS)).as("the other drawing began").isTrue();

			MockHttpServletResponse answered = new MockHttpServletResponse();
			assertThat(new EventCardApi(held).card(name, answered)).isNull();
			assertThat(answered.getStatus()).isEqualTo(503);
		} finally {
			letGo.countDown();
			other.get(10, TimeUnit.SECONDS);
		}

		SmallPictures one = profiles.drawings();
		EventCard.Face face = new WhatAnEventSays(WhatACardSays.SERBIAN)
				.face(shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).facts());

		assertThat(cards.card(name)).isInstanceOf(CompetitorCards.Drawn.class);
		assertThat(one.of(new SmallPictures.Key(face.digest(), "event"), () -> {
			throw new IllegalStateException("drawn again");
		}).cut()).as("the card just drawn, found in the memory of the cards of the profiles").isPresent();
	}

	// ------------------------------------------------------------------------------------- a team, a league, a day

	@Test
	void aTeamAndALeagueAreNamedByTheirOwnNameWithTheirOwnCard() throws Exception {
		String team = page("/sr/tim/dunavski-trkaci", null).getContentAsString();
		String league = page("/en/liga/runtrace-2028", null).getContentAsString();

		assertThat(content(team, "description")).isEqualTo("Dunavski &quot;trkači&quot;: sastav tima i bodovi koje su njegovi"
				+ " članovi osvojili u Balkanskoj trkačkoj ligi.");
		assertThat(team).contains("<link rel=\"canonical\" href=\"" + portal + "/sr/tim/dunavski-trkaci\" />").doesNotContain("noindex");
		assertThat(league).startsWith("<title>RunTrace liga · Balkanska trkačka liga</title>").doesNotContain("noindex");
		assertThat(content(league, "og:url")).isEqualTo(portal + "/en/liga/runtrace-2028");
		assertThat(content(league, "description")).contains("2028").contains("RunTrace liga");

		for (String block : List.of(team, league)) {
			assertThat(content(block, "og:image:type")).isEqualTo("image/jpeg");
			assertThat(content(block, "og:image:width")).isEqualTo("1200");
			assertThat(content(block, "og:image:height")).isEqualTo("630");
			assertThat(content(block, "twitter:card")).isEqualTo("summary_large_image");
			assertThat(content(block, "twitter:image")).isEqualTo(content(block, "og:image"));
			assertThat(response(get(content(block, "og:image").substring(portal.length())), null).getStatus()).isEqualTo(200);
		}

		assertThat(content(team, "og:image")).isEqualTo(portal
				+ teamsAndLeagues.team("dunavski-trkaci", WhatACardSays.SERBIAN).orElseThrow().card());
		assertThat(content(league, "og:image")).isEqualTo(portal
				+ teamsAndLeagues.league("runtrace-2028", WhatACardSays.ENGLISH).orElseThrow().card());
		assertThat(content(team, "og:image:alt")).isEqualTo("Kartica tima: Dunavski &quot;trkači&quot;");
		assertThat(content(league, "og:image:alt")).isEqualTo("Competition card: RunTrace liga");
		assertThat(content(page("/en/tim/dunavski-trkaci", null).getContentAsString(), "og:image:alt"))
				.isEqualTo("Team card: Dunavski &quot;trkači&quot;");
		assertThat(content(page("/sr/liga/runtrace-2028", null).getContentAsString(), "og:image:alt"))
				.isEqualTo("Kartica lige: RunTrace liga");
	}

	/** The pages that are nobody's own keep the logo. */
	@Test
	void aPageWithNoCardOfItsOwnIsSentWithTheLogo() throws Exception {
		for (String path : List.of("timovi", "lige", "kalendar/dan/2028-02-29", "tim/nema-ga")) {
			String serbian = page("/sr/" + path, null).getContentAsString();

			assertThat(content(serbian, "og:image")).as(path).isEqualTo(portal + "/icon-512.png");
			assertThat(content(serbian, "og:image:type")).isEqualTo("image/png");
			assertThat(content(serbian, "og:image:width")).isEqualTo("512");
			assertThat(content(serbian, "og:image:height")).isEqualTo("512");
			assertThat(content(serbian, "twitter:card")).isEqualTo("summary");
			assertThat(content(serbian, "og:image:alt")).isEqualTo("Logo Balkanske trkačke lige");
			assertThat(content(page("/en/" + path, null).getContentAsString(), "og:image:alt"))
					.isEqualTo("Logo of the Balkan Running League");
		}
	}

	/** A team whose town is one of the codebook is said by it, as the list of teams says it. */
	@Test
	void theTownOfATeamIsTheOneOfTheCodebookWhereItHasOne() throws Exception {
		db.sql("update team set place_id = (select id from place where rank = 1), city = null, country_id = null"
				+ " where slug = 'prvi-tim'").update();

		assertThat(content(page("/sr/tim/prvi-tim", null).getContentAsString(), "og:title"))
				.isEqualTo("Prvi tim, " + town() + " · Balkanska trkačka liga");
	}

	@Test
	void aDayOfTheCalendarIsSaidByItsDate() throws Exception {
		assertThat(content(page("/sr/kalendar/dan/2028-02-29", null).getContentAsString(), "og:title"))
				.isEqualTo("Trke, 29. februar 2028. · Balkanska trkačka liga");
		assertThat(page("/sr/kalendar/dan/2027-02-29", null).getStatus()).isEqualTo(404);
		assertThat(page("/sr/kalendar/dan/sutra", null).getStatus()).isEqualTo(404);
	}

	// ------------------------------------------------------------------------------------- nothing at the address

	/** The words are the browser's for an address of that kind, and no search engine keeps the page. */
	@ParameterizedTest
	@CsvSource({"kalendar/nema-ga,event", "tim/nema-ga,team", "liga/nema-ga,league", "liga/daleka-liga-2031,league"})
	void aRecordThatDoesNotExistIsSentAsNotToBeIndexed(String path, String kind) throws Exception {
		for (String language : List.of("sr", "en")) {
			MockHttpServletResponse answered = page("/" + language + "/" + path, null);
			String block = answered.getContentAsString();
			JsonNode seo = dictionary(language).get("seo").get(kind);

			assertThat(answered.getStatus()).isEqualTo(200);
			assertThat(block).contains("<meta name=\"robots\" content=\"noindex\" />").doesNotContain("Daleka")
					.startsWith("<title>" + seo.get("title").asString() + " · Balkanska trkačka liga</title>");
			assertThat(content(block, "description")).isEqualTo(seo.get("description").asString().replace("'", "&#39;"));
			assertThat(content(block, "og:image")).isEqualTo(portal + "/icon-512.png");
		}
	}

	/** An address that is no page of ours says nothing, so the front page's block stands: never „not to be indexed". */
	@ParameterizedTest
	@ValueSource(strings = {"/sr/prijava", "/sr/kalendar/a/b", "/sr/kalendar/a/b/c", "/sr/tim/a/izmena", "/sr/lige/a", "/srx", "/", "",
			"/de/kalendar", "/en/kalendar", "/sr/takmicar/000001"})
	void anAddressThatIsNoPageOfTheAskedLanguageIsNotAnswered(String address) throws Exception {
		MockHttpServletResponse answered = response(get("/api/previews/page/sr").param("address", address), null);

		assertThat(answered.getStatus()).as(address).isEqualTo(404);
		assertThat(answered.getContentAsString()).doesNotContain("noindex");
	}

	/**
	 * A ZERO CHARACTER IN THE ADDRESS IS NO PAGE ({@code NoTextHoldsAZeroTest}): the database takes no text that holds one,
	 * so a slug carrying it would be a 500 in the middle of a statement.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"/sr/kalendar/a", "/sr/tim/a", "/sr/liga/a", "/sr/kalendar/dan/2027-04-17", "/sr/kalendar"})
	void anAddressHoldingAZeroCharacterIsNotAnswered(String address) throws Exception {
		MockHttpServletResponse answered = response(
				get("/api/previews/page/sr").param("address", address + (char) 0), null);

		assertThat(answered.getStatus()).as(address).isEqualTo(404);
		assertThat(answered.getContentAsString()).doesNotContain("noindex");
	}

	@ParameterizedTest
	@ValueSource(strings = {"/api/cards/event/1%00.jpg", "/api/cards/team/1%00.jpg", "/api/cards/league/1%00.jpg", "/api/previews/page/s%00r"})
	void aZeroCharacterInThePathOfEitherRouteIsRefusedBeforeItIsReached(String path) throws Exception {
		assertThat(response(get(URI.create(path)), null).getStatus()).as(path).isEqualTo(400);
	}

	@Test
	void aLanguageThePortalDoesNotHaveAndNoAddressAtAllAreNotAnswered() throws Exception {
		assertThat(response(get("/api/previews/page/de").param("address", "/de/kalendar"), null).getStatus()).isEqualTo(404);
		assertThat(response(get("/api/previews/page/sr"), null).getStatus()).isEqualTo(404);
	}

	// ------------------------------------------------------------------------------------- the pages that stand

	/** The title and the description of every page that stands, in both languages, as the browser's own words make them. */
	@Test
	void everyPublicPageIsSentWithTheWordsOfTheBrowserAndItsOwnAddress() throws Exception {
		Set<String> titles = new HashSet<>();

		for (String language : List.of("sr", "en")) {
			for (Map.Entry<String, String> one : PagePreviewApi.PAGES.entrySet()) {
				String path = "/" + language + (one.getKey().isEmpty() ? "" : "/" + one.getKey());
				String block = page(path, null).getContentAsString();
				JsonNode seo = dictionary(language).get("seo").get(one.getValue());
				String title = seo.get("title").asString().replace("{year}", "2028");
				boolean whole = one.getValue().equals("calendar") || title.startsWith("Balkanska trkačka liga");

				assertThat(block).as(path)
						.startsWith("<title>" + title + (whole ? "" : " · Balkanska trkačka liga") + "</title>")
						.contains("<link rel=\"canonical\" href=\"" + portal + path + "\" />").doesNotContain("noindex")
						.doesNotContain("{");
				assertThat(content(block, "description")).isEqualTo(seo.get("description").asString().replace("'", "&#39;"));
				titles.add(content(block, "og:title"));
			}
		}

		assertThat(titles).as("two pages of one title").hasSizeGreaterThanOrEqualTo(2 * PagePreviewApi.PAGES.size() - 1);
	}

	/** „BTL kalendar trka 2027 - to je pun naslov” (owner, 27.12.2026), and before the League begins it says its first season. */
	@Test
	void theCalendarCarriesTheYearAndTheYearChangesByItself() throws Exception {
		assertThat(content(page("/sr/kalendar", null).getContentAsString(), "og:title")).isEqualTo("BTL kalendar trka 2028");

		for (Map.Entry<String, String> at : Map.of("2026-12-27T20:00:00Z", "2027", "2027-12-31T22:59:59Z", "2027",
				"2027-12-31T23:00:00Z", "2028").entrySet()) {
			PagePreviewApi then = new PagePreviewApi(cards, teamsAndLeagues, Clock.fixed(Instant.parse(at.getKey()), ZoneOffset.UTC), portal);

			assertThat(new String(then.preview("sr", "/sr/kalendar", new MockHttpServletResponse()).getBody(), StandardCharsets.UTF_8))
					.as(at.getKey()).startsWith("<title>BTL kalendar trka " + at.getValue() + "</title>");
		}
	}

	/** One page has one address, whatever way it was typed, and the link that recommends the League is the page of registration. */
	@Test
	void anAddressTypedAnotherWayNamesTheOneOfThePage() throws Exception {
		String calendar = page("/sr/kalendar", null).getContentAsString();

		assertThat(page("/sr/KALENDAR/", null).getContentAsString()).isEqualTo(calendar);
		assertThat(page("/sr/", null).getContentAsString()).isEqualTo(page("/sr", null).getContentAsString());
		assertThat(page("/sr/registracija/ABC123", null).getContentAsString())
				.isEqualTo(page("/sr/registracija", null).getContentAsString()).contains(portal + "/sr/registracija\"");
		assertThat(page("/sr/Kalendar/Beogradski-Maraton-2027", null).getContentAsString())
				.isEqualTo(page("/sr/kalendar/beogradski-maraton-2027", null).getContentAsString());
	}

	/** Every word of the server is the word of the browser, in both languages and in both directions. */
	@Test
	void theWordsAreTheOnesOfTheBrowser() throws IOException {
		for (String language : List.of("sr", "en")) {
			Properties held = new Properties();
			held.load(Files.newBufferedReader(Path.of("src", "main", "resources", "previews", language + ".properties"),
					StandardCharsets.UTF_8));
			Set<String> pages = new HashSet<>(PagePreviewApi.PAGES.values());
			pages.addAll(List.of("event", "team", "league", "calendarDay"));
			Map<String, String> said = new java.util.TreeMap<>();

			for (String one : pages) {
				words("seo." + one, dictionary(language).get("seo").get(one), said);
			}

			Map<String, String> here = new java.util.TreeMap<>();
			held.forEach((key, value) -> here.put((String) key, (String) value));
			assertThat(here).as(language).isEqualTo(said).hasSizeGreaterThan(30);
		}
	}

	private static void words(String key, JsonNode node, Map<String, String> into) {
		if (node.isObject()) {
			node.properties().forEach(one -> words(key + "." + one.getKey(), one.getValue(), into));
		} else {
			into.put(key, node.asString());
		}
	}

	// ------------------------------------------------------------------------------------- what the cases ask with

	private JsonNode dictionary(String language) throws IOException {
		return json.readTree(Files.readString(Path.of("..", "frontend", "src", "i18n", language + ".json")));
	}

	/** Owner, 27.12.2026: the Serbian pages say „Beč", the English ones „Vienna", of an event and of a team alike. */
	@Test
	void aForeignTownIsSaidByTheLanguageOfThePageAndOfItsCard() throws Exception {
		String vienna = "(select id from place where geonames_id = 2761369)";
		db.sql("update btl_event set place_id = " + vienna + " where slug = 'beogradski-maraton-2027'").update();
		db.sql("update team set place_id = " + vienna + ", city = null, country_id = null where slug = 'prvi-tim'").update();

		for (Map.Entry<String, String> said : Map.of("sr", "Beč", "en", "Vienna").entrySet()) {
			assertThat(content(page("/" + said.getKey() + "/kalendar/beogradski-maraton-2027", null).getContentAsString(),
					"og:title")).as(said.getKey()).endsWith(", " + said.getValue());
			assertThat(content(page("/" + said.getKey() + "/tim/prvi-tim", null).getContentAsString(), "og:title"))
					.as(said.getKey()).startsWith("Prvi tim, " + said.getValue() + " ");
		}

		assertThat(shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).facts().city()).isEqualTo("Beč");
		assertThat(shown("beogradski-maraton-2027", WhatACardSays.ENGLISH).facts().city()).isEqualTo("Vienna");
	}

	/** Owner, 27.12.2026: the English portal keeps the English names of FOREIGN towns; Beograd is „Beograd" on it, as the
	 * page the link leads to writes it, although the codebook holds „Belgrade". */
	@Test
	void beogradIsSaidSoOnAnEnglishPageAndOnItsCardToo() throws Exception {
		String beograd = "(select id from place where geonames_id = 792680)";
		db.sql("update btl_event set place_id = " + beograd + " where slug = 'beogradski-maraton-2027'").update();
		db.sql("update team set place_id = " + beograd + ", city = null, country_id = null where slug = 'prvi-tim'").update();

		assertThat(db.sql("select english_name from place where geonames_id = 792680").query(String.class).single())
				.isEqualTo("Belgrade");
		assertThat(content(page("/en/kalendar/beogradski-maraton-2027", null).getContentAsString(), "og:title"))
				.endsWith(", Beograd");
		assertThat(content(page("/en/tim/prvi-tim", null).getContentAsString(), "og:title")).startsWith("Prvi tim, Beograd ");
		assertThat(shown("beogradski-maraton-2027", WhatACardSays.ENGLISH).facts().city()).isEqualTo("Beograd");
	}

	private String theCard() {
		return shown("beogradski-maraton-2027", WhatACardSays.SERBIAN).card();
	}

	private EventCards.Shown shown(String slug, WhatACardSays language) {
		return cards.at(slug, language).orElseThrow();
	}

	private String town() {
		return db.sql("select name from place where rank = 1").query(String.class).single();
	}

	/** The same town as the English pages say it: Shanghai, whose Serbian name is another since V158. */
	private String englishTown() {
		return db.sql("select coalesce(english_name, name) from place where rank = 1").query(String.class).single();
	}

	private static String content(String block, String key) {
		Matcher found = Pattern.compile("<meta (?:property|name)=\"" + Pattern.quote(key) + "\" content=\"([^\"]*)\" />").matcher(block);

		assertThat(found.find()).as("%s in %s", key, block).isTrue();
		return found.group(1);
	}

	/** Asked as nginx asks it: by the language the address begins with. */
	private MockHttpServletResponse page(String address, String session) throws Exception {
		return response(get("/api/previews/page/" + address.substring(1, 3)).param("address", address), session);
	}

	private MockHttpServletResponse response(MockHttpServletRequestBuilder request, String session) throws Exception {
		if (session != null) {
			request.cookie(new Cookie(SessionCookie.NAME, session));
		}

		MockHttpServletResponse response = http.perform(request).andReturn().getResponse();
		response.setCharacterEncoding("UTF-8");
		return response;
	}

	private void event(String slug, String name, String day, String kind) {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, ?, ?::date, (select id from place where rank = 1), ?, false, '', '')")
				.params(slug, name, day, kind).update();
	}

	private void race(String slug, String day, String kilometres, String start, int cutoff) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m,"
						+ " start_time, cutoff_seconds) values ((select id from btl_event where slug = ?), ?, false, ?::date, 'length', 0,"
						+ " ?::numeric, 0, 0, ?::time, ?)")
				.params(new ArrayList<>(List.of(slug, "Trka " + kilometres, day, kilometres, start, cutoff))).update();
	}

	private void team(String slug, String name, String city) {
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id, first_season, admin_id)"
						+ " values (?, ?, '', '', null, ?, (select id from country where code = 'RS'), null, 2027, null)")
				.params(slug, name, city).update();
	}

	private void league(String slug, String name, int season) {
		db.sql("insert into league (slug, name, season, rules, prizes) values (?, ?, ?, '', '')").params(slug, name, season).update();
	}

	private String aSuperadmin() {
		SecretToken session = SecretToken.fresh();
		Instant now = clock.instant();

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', 'kartica-trke@primer.rs',"
				+ " (select id from role where code = 'superadmin'))").update();
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = 'kartica-trke@primer.rs'), ?, ?, ?, ?)")
				.params(session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return session.secret();
	}
}
