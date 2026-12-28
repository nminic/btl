package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE MAP OF THE SITE, READ BACK AS A SEARCH ENGINE READS IT: parsed by an XML parser that knows its namespaces.
 *
 * <p>It is asked on the first of October 2028. The setting holds both sides of every question the map answers, and
 * {@link #theMapIsExactlyWhatAVisitorCanFindAndNothingBeside} compares the whole list, so what must not be there fails it as
 * surely as what is missing.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, CompetitorCardApiTest.TheClockTheseCasesUse.class})
@Transactional
class SiteMapApiTest {

	private static final Path DECIDED = Path.of("..", "frontend", "src", "app", "siteMapAddresses.json");

	private static final String THE_MAP = "http://www.sitemaps.org/schemas/sitemap/0.9";

	private static final String XHTML = "http://www.w3.org/1999/xhtml";

	/** Five members of this season, enough for an event, and the last of them hides his profile. */
	private static final List<String> FIVE = List.of("000741", "000742", "000743", "000744", "000745");

	private static final String HIDDEN = "000745";

	/** A member of 2027 and not of 2028, so nothing of him is shown but what he ran before 2028. */
	private static final String LAPSED = "000746";

	/** A name with every letter XML must not carry as it is, and Cyrillic. */
	private static final String TYPED = "000747";

	/** A name the address of a profile cannot spell at all. */
	private static final String GREEK = "000748";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@Autowired
	private CompetitorApi competitors;

	@Autowired
	private TeamApi teams;

	@Autowired
	private LeagueApi leagues;

	@Autowired
	private PageDaysApi pageDays;

	@BeforeEach
	void aPortalWithBothSidesOfEveryQuestion() {
		for (String number : FIVE) {
			member(number, "Član", "Broj " + number.substring(5));
			memberOf(number, 2028);
		}

		member(LAPSED, "Bivši", "Član");
		memberOf(LAPSED, 2027);
		member(TYPED, "Ђорђе & \"Ђоле\"", "<Јовановић> 'Син'");
		memberOf(TYPED, 2028);
		member(GREEK, "Γιώργος", "Παπαδόπουλος");
		memberOf(GREEK, 2028);
		db.sql("update competitor set profile_hidden = true where member_number = ?").param(HIDDEN).update();

		/* Still to come, today among it, with nobody's result on any of them. */
		event("danas-2028", "2028-10-01", "race");
		event("sutra-2028", "2028-10-02", "race");
		event("plivanje-sutra-2028", "2028-10-02", "unscored");
		event("druzenje-sutra-2028", "2028-10-02", "gathering");
		event("btl-sredom-sutra-2028", "2028-10-04", "training");

		/* Held: by five, by five of whom one hides his profile, and by five at an event that is not scored. */
		long byFive = event("pet-clanova-2028", "2028-09-30", "race");
		long unscored = event("plivanje-pet-clanova-2028", "2028-06-06", "unscored");

		for (String number : FIVE) {
			run(number, race(byFive, "10 km", "2028-09-30", 10));
			run(number, race(unscored, "Plivanje " + number, "2028-06-06", 5));
		}

		/* Held by four, two of them in two races, so there are six runs; and by nobody. */
		long byFour = event("cetiri-clana-2028", "2028-09-30", "race");
		long ten = race(byFour, "10 km", "2028-09-30", 10);
		long five = race(byFour, "5 km", "2028-09-30", 5);

		for (String number : FIVE.subList(0, 4)) {
			run(number, ten);
		}

		run(FIVE.get(0), five);
		run(FIVE.get(1), five);
		event("niko-2028", "2028-09-30", "race");

		/* Three days that began before today: one goes on today, one ends tomorrow, and one ended yesterday. */
		long over = event("tri-dana-do-danas-2028", "2028-09-29", "race");
		race(over, "Prvi dan", "2028-09-29", 10);
		race(over, "Poslednji dan", "2028-10-01", 10);
		long on = event("tri-dana-do-sutra-2028", "2028-09-30", "race");
		race(on, "Prvi dan", "2028-09-30", 10);
		race(on, "Poslednji dan", "2028-10-02", 10);
		long ended = event("dva-dana-do-juce-2028", "2028-09-29", "race");
		race(ended, "Prvi dan", "2028-09-29", 10);
		race(ended, "Poslednji dan", "2028-09-30", 10);

		/* The same four with the member whose fee has lapsed: this season his run is shown to nobody, last season's is. */
		long withLapsedNow = race(event("cetiri-i-bivsi-2028", "2028-05-05", "race"), "10 km", "2028-05-05", 10);
		long withLapsedThen = race(event("cetiri-i-bivsi-2027", "2027-05-05", "race"), "10 km", "2027-05-05", 10);

		for (String number : List.of(FIVE.get(0), FIVE.get(1), FIVE.get(2), FIVE.get(3), LAPSED)) {
			run(number, withLapsedNow);
			run(number, withLapsedThen);
		}

		team("tim-sa-clanom");
		team("tim-bez-clana");
		db.sql("insert into team_membership (competitor_id, team_id, season_from, season_to, left_reason)"
				+ " values ((select id from competitor where member_number = ?),"
				+ " (select id from team where slug = 'tim-sa-clanom'), 2027, null, null)").param(FIVE.get(0)).update();

		league("liga-ove-sezone", 2028);
		league("liga-koja-jos-nije-javna", 2030);

		db.sql("insert into page_version (page_id, number, title, published_at, published_by_name, valid_from)"
				+ " values ((select id from static_page where slug = 'pravilnik'), 2, 'Pravilnik',"
				+ " timestamptz '2028-04-20 12:00:00+02', 'Ulogovani Superadmin', date '2028-05-01')").update();
	}

	@Test
	void theMapIsExactlyWhatAVisitorCanFindAndNothingBeside() throws Exception {
		List<String> below = new ArrayList<>(SiteMapApi.WRITTEN);

		below.addAll(List.of("kalendar/cetiri-i-bivsi-2027", "kalendar/plivanje-pet-clanova-2028",
				"kalendar/pet-clanova-2028", "kalendar/danas-2028", "kalendar/sutra-2028", "kalendar/plivanje-sutra-2028",
				"kalendar/druzenje-sutra-2028",
				"kalendar/tri-dana-do-danas-2028", "kalendar/tri-dana-do-sutra-2028", "takmicar/000741-clan-broj-1", "takmicar/000742-clan-broj-2",
				"takmicar/000743-clan-broj-3", "takmicar/000744-clan-broj-4", "takmicar/" + TYPED + "-dorde-dole-jovanovic-sin",
				"takmicar/" + GREEK, "tim/tim-sa-clanom", "tim/tim-bez-clana", "liga/liga-ove-sezone"));

		List<String> expected = new ArrayList<>();

		for (String one : below) {
			expected.add(address("sr", one));
			expected.add(address("en", one));
		}

		assertThat(read(answer(null)).keySet()).containsExactlyInAnyOrderElementsOf(expected);
	}

	/** Each of the two is out for the reason named, and in once that reason alone is gone. */
	@Test
	void aHiddenProfileAndALapsedOneAreInTheMapOnceTheyAreShown() throws Exception {
		db.sql("update competitor set profile_hidden = false where member_number = ?").param(HIDDEN).update();
		memberOf(LAPSED, 2028);

		assertThat(read(answer(null)).keySet()).contains(address("sr", "takmicar/" + HIDDEN + "-clan-broj-5"),
				address("en", "takmicar/" + LAPSED + "-bivsi-clan"), address("sr", "kalendar/cetiri-i-bivsi-2028"));
	}

	@Test
	void everyAddressNamesBothOfItsLanguagesAndSerbianForWhoeverReadsNeither() throws Exception {
		Map<String, Map<String, String>> map = read(answer(null));

		assertThat(map).hasSizeGreaterThan(40);

		map.forEach((address, languages) -> {
			String serbian = address.replaceFirst("/(sr|en)(?=/|$)", "/sr");

			assertThat(languages).as(address).isEqualTo(new TreeMap<>(Map.of("sr", serbian,
					"en", address.replaceFirst("/(sr|en)(?=/|$)", "/en"), "x-default", serbian)));
		});
	}

	/** The day of the last change, where the portal knows a true one: of the written pages that have changed, and of nothing else. */
	@Test
	void theDayOfAChangeIsWrittenOnlyWhereItIsKnown() throws Exception {
		Map<String, String> days = new TreeMap<>();
		NodeList urls = parsed(answer(null)).getElementsByTagNameNS(THE_MAP, "lastmod");

		for (int one = 0; one < urls.getLength(); one++) {
			days.put(text((Element) urls.item(one).getParentNode(), "loc"), urls.item(one).getTextContent());
		}

		assertThat(days).containsExactlyInAnyOrderEntriesOf(Map.of(address("sr", "pravilnik"), "2028-05-01",
				address("en", "pravilnik"), "2028-05-01"));
	}

	@Test
	void itIsSentAsXmlThatMayBeKeptForAnHour() throws Exception {
		MockHttpServletResponse answered = answer(null);

		assertThat(answered.getStatus()).isEqualTo(200);
		assertThat(answered.getContentType()).isEqualTo("text/xml;charset=UTF-8");
		assertThat(answered.getHeaders("Cache-Control")).containsExactly("max-age=3600, public");
		assertThat(answered.getHeader("Set-Cookie")).isNull();
		assertThat(new String(answered.getContentAsByteArray(), StandardCharsets.UTF_8))
				.startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?><urlset xmlns=\"" + THE_MAP + "\"");
	}

	/** An active member reads hidden profiles on the portal, and the administration reads more; the map tells neither. */
	@Test
	void whoeverAsksIsAnsweredTheSameToTheByte() throws Exception {
		byte[] visitor = answer(null).getContentAsByteArray();

		for (String session : List.of(account("citalac@example.org", "competitor", FIVE.get(0)),
				account("uprava@example.org", "superadmin", null))) {
			/* What makes it a case: this session does read the hidden profile where the portal lets it. */
			assertThat(http.perform(get("/api/competitors").cookie(new Cookie(SessionCookie.NAME, session))).andReturn()
					.getResponse().getContentAsString()).contains(HIDDEN);
			assertThat(answer(session).getContentAsByteArray()).isEqualTo(visitor);
		}
	}

	/** Half past midnight in Belgrade is still yesterday in UTC, and the day of an event is the league's. */
	@Test
	void whatIsStillToComeIsAskedOfTheDayInBelgrade() throws Exception {
		Instant halfPastMidnight = LocalDateTime.of(2028, 10, 2, 0, 30).atZone(SeasonClock.ZONE).toInstant();
		SiteMapApi then = new SiteMapApi(db, competitors, teams, leagues, pageDays, Clock.fixed(halfPastMidnight, ZoneOffset.UTC));
		String map = new String(then.map().getBody(), StandardCharsets.UTF_8);

		assertThat(map).contains("/sr/kalendar/sutra-2028<").doesNotContain("/sr/kalendar/danas-2028<");
	}

	/**
	 * WHAT THIS CLASS WRITES IS WHAT WAS DECIDED, in the file the frontend's own floor holds against the router: the same
	 * origin, the same standing screens, and a screen of one record exactly where the decision has one.
	 */
	@Test
	void theMapWritesTheAddressesThatWereDecidedOfAndNoOther() throws Exception {
		JsonNode decided = new ObjectMapper().readTree(Files.readString(DECIDED, StandardCharsets.UTF_8));

		assertThat(decided.path("origin").asString()).isEqualTo(SiteMapApi.ORIGIN);
		assertThat(strings(decided.path("written"))).containsExactlyElementsOf(SiteMapApi.WRITTEN);
		assertThat(read(answer(null)).keySet().stream()
				.map(address -> address.replaceFirst("^" + SiteMapApi.ORIGIN + "/(sr|en)/?", ""))
				.filter(below -> !SiteMapApi.WRITTEN.contains(below))
				.map(below -> below.substring(0, below.indexOf('/'))).distinct())
				.containsExactlyInAnyOrderElementsOf(strings(decided.path("ofARecord")).stream()
						.map(pattern -> pattern.substring(0, pattern.indexOf("/:"))).toList());
	}

	// ------------------------------------------------------------------------------------- reading it

	private static String address(String language, String below) {
		return SiteMapApi.ORIGIN + "/" + language + (below.isEmpty() ? "" : "/" + below);
	}

	private static List<String> strings(JsonNode list) {
		List<String> strings = new ArrayList<>();

		list.forEach(one -> strings.add(one.asString()));

		return strings;
	}

	private MockHttpServletResponse answer(String session) throws Exception {
		MockHttpServletRequestBuilder request = get(SiteMapApi.ASKED_AT);

		if (session != null) {
			request.cookie(new Cookie(SessionCookie.NAME, session));
		}

		return http.perform(request).andReturn().getResponse();
	}

	private static Document parsed(MockHttpServletResponse answered) throws Exception {
		DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();

		factory.setNamespaceAware(true);

		return factory.newDocumentBuilder().parse(new ByteArrayInputStream(answered.getContentAsByteArray()));
	}

	/** Every address of the map with the languages it names, and no address twice. */
	private static Map<String, Map<String, String>> read(MockHttpServletResponse answered) throws Exception {
		Map<String, Map<String, String>> map = new LinkedHashMap<>();
		NodeList urls = parsed(answered).getElementsByTagNameNS(THE_MAP, "url");

		for (int one = 0; one < urls.getLength(); one++) {
			Element url = (Element) urls.item(one);
			NodeList links = url.getElementsByTagNameNS(XHTML, "link");
			Map<String, String> languages = new TreeMap<>();

			for (int each = 0; each < links.getLength(); each++) {
				Element link = (Element) links.item(each);

				assertThat(link.getAttribute("rel")).isEqualTo("alternate");
				languages.put(link.getAttribute("hreflang"), link.getAttribute("href"));
			}

			assertThat(map.put(text(url, "loc"), languages)).as("%s stands twice", text(url, "loc")).isNull();
		}

		return map;
	}

	private static String text(Element url, String name) {
		return url.getElementsByTagNameNS(THE_MAP, name).item(0).getTextContent();
	}

	// ------------------------------------------------------------------------------------- writing the setting

	private void member(String number, String first, String last) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, ?, ?, 'M', date '1980-05-05',"
						+ " (select id from place where rank = 1), null, null, 2027,"
						+ " ?, null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, first, last, "0011223388" + number).update();
	}

	private void memberOf(String number, int season) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values ((select id from competitor where member_number = ?), ?, 'feeExempt',"
						+ " 'Probni Probic', timestamptz '2026-09-01 10:00:00+00')")
				.params(number, season).update();
	}

	private long event(String slug, String day, String kind) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link)"
						+ " values (?, ?, cast(? as date), null, 'Grad', (select id from country where code = 'RS'),"
						+ " ?, false, '', '') returning id")
				.params(slug, slug, day, kind).query(Long.class).single();
	}

	private long race(long event, String name, String day, double kilometres) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m)"
						+ " values (?, ?, false, cast(? as date), 'length', 0, ?, 0, 0) returning id")
				.params(event, name, day, kilometres).query(Long.class).single();
	}

	private void run(String member, long race) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds,"
						+ " points) select (select id from competitor where member_number = ?), id, date,"
						+ " distance_km, 0, 0, 3600, 0 from race where id = ?")
				.params(member, race).update();
	}

	private void team(String slug) {
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id, first_season, admin_id)"
				+ " values (?, ?, '', '', (select id from place where rank = 1), null, null, null, 2027, null)")
				.params(slug, slug + " & društvo").update();
	}

	private void league(String slug, int season) {
		db.sql("insert into league (slug, name, season, rules, prizes) values (?, ?, ?, '', '')")
				.params(slug, slug + " & ko.", season).update();
	}

	private String account(String email, String role, String member) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni',"
						+ " 'Probic', ?, (select id from role where code = ?),"
						+ " (select id from competitor where member_number = ?))")
				.params(email, role, member).update();

		SecretToken session = SecretToken.fresh();
		Instant now = clock.instant();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return session.secret();
	}
}
