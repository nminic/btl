package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.card.CompetitorCard;
import com.btl.portal.domain.card.EventCard;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.card.WhatATeamOrALeagueSays;
import com.btl.portal.domain.photo.SmallPicture;
import com.btl.portal.domain.photo.WhatAPictureIs;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE CARDS OF TEAMS AND OF LEAGUES OVER THE DATABASE A VISITOR'S PORTAL READS ({@link TeamAndLeagueCards}).
 *
 * <p>There are two of everything, and the one asked about is never the first: a team of another town with another mark and
 * another number of members, and a league of another season with other events. The clock is the one of October 2028, so a
 * member who paid for 2027 alone or for 2029 alone is no member now, and the leagues of 2031 are public to nobody. What the head of the page says
 * beside the card is {@link PagePreviewApiTest}'s.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, CompetitorCardApiTest.TheClockTheseCasesUse.class})
@Transactional
class TeamAndLeagueCardsTest {

	private static final Path FOLDER = aFolder();

	private static final Color RED = new Color(0xd02020);
	private static final Color GREEN = new Color(0x20a040);
	private static final Color VIOLET = new Color(0x8030c0);

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private TeamAndLeagueCards cards;

	@Autowired
	private CompetitorCards profiles;

	@DynamicPropertySource
	static void photos(DynamicPropertyRegistry registry) {
		registry.add("btl.photos.folder", FOLDER::toString);
	}

	@BeforeEach
	void twoOfEverything() {
		team("prvi-tim", "Prvi tim", "Niš");
		team("dunavski-trkaci", "Dunavski trkači", "Novi Sad");
		mark("team", "prvi-tim", RED, true);
		mark("team", "dunavski-trkaci", GREEN, true);

		inTheTeam("900101", "prvi-tim", 2028, false);
		inTheTeam("900102", "dunavski-trkaci", 2028, false);
		inTheTeam("900103", "dunavski-trkaci", 2028, true);
		inTheTeam("900104", "dunavski-trkaci", 2029, false);
		inTheTeam("900105", "dunavski-trkaci", 2027, false);
		inTheTeam("900106", "dunavski-trkaci", 2028, false);
		inTheTeam("900107", "dunavski-trkaci", 2028, false);
		db.sql("update team_membership set season_to = season_from, left_reason = 'left'"
				+ " where competitor_id = (select id from competitor where member_number = '900106')").update();

		league("prva-liga-2027", "Prva liga", 2027);
		league("runtrace-2028", "RunTrace liga", 2028);
		league("daleka-liga-2031", "Daleka liga", 2031);
		mark("league", "prva-liga-2027", RED, true);
		mark("league", "runtrace-2028", VIOLET, true);
		mark("league", "daleka-liga-2031", GREEN, true);
		counted("runtrace-2028", "Kros A", 1);
		counted("runtrace-2028", "Kros B", 2);
		counted("prva-liga-2027", "Kros C", 1);
		counted("daleka-liga-2031", "Kros D", 4);
	}

	// ------------------------------------------------------------------------------------- what stands on it

	/** The town, the number and the mark are this team's: the other one has another of each. */
	@ParameterizedTest
	@EnumSource(WhatACardSays.class)
	void theCardOfATeamSaysItsNameItsTownAndHowManyMembersAVisitorCounts(WhatACardSays language) throws Exception {
		String address = team("dunavski-trkaci", language).card();

		assertThat(address).matches("/api/cards/team/[0-9]+-" + language.code() + "1-[0-9a-f]{16}\\.jpg");
		assertThat(answered(address).getContentAsByteArray()).isEqualTo(EventCard.jpeg(new WhatATeamOrALeagueSays(language)
				.team("Dunavski trkači", "Novi Sad", 3, ""), cut(GREEN)));
	}

	/**
	 * THE NUMBER IS THE ONE THE HEAD OF THE TEAM'S PAGE COUNTS, off the two public lists it reads ({@code membersOf}): the
	 * members whose record names the team, and the hidden ones the team names itself.
	 */
	@Test
	void theMembersAreTheOnesTheTwoPublicListsName() throws Exception {
		ObjectMapper json = new ObjectMapper();
		JsonNode teams = json.readTree(answered("/api/teams").getContentAsString(StandardCharsets.UTF_8));
		JsonNode people = json.readTree(answered("/api/competitors").getContentAsString(StandardCharsets.UTF_8));

		for (String slug : List.of("prvi-tim", "dunavski-trkaci")) {
			JsonNode team = teams.valueStream().filter(one -> slug.equals(one.get("slug").asString())).findFirst().orElseThrow();
			Set<String> named = new HashSet<>();

			team.get("alsoInTheTeam").forEach(one -> named.add(one.get("memberNumber").asString()));
			assertThat(named).as("the hidden member is on the team's own door").hasSize(slug.equals("prvi-tim") ? 0 : 1);
			people.valueStream().filter(one -> team.get("id").equals(one.get("teamId")))
					.forEach(one -> named.add(one.get("memberNumber").asString()));

			assertThat(named).hasSize(slug.equals("prvi-tim") ? 1 : 3);
			assertThat(team(slug, WhatACardSays.SERBIAN).card()).endsWith(new WhatATeamOrALeagueSays(WhatACardSays.SERBIAN)
					.team(team.get("name").asString(), team.get("city").asString(), named.size(), theMark("team", slug))
					.digest().substring(0, 16) + ".jpg");
		}
	}

	@ParameterizedTest
	@EnumSource(WhatACardSays.class)
	void theCardOfALeagueSaysItsNameItsSeasonAndWhatItCounts(WhatACardSays language) throws Exception {
		String address = cards.league("runtrace-2028", language).orElseThrow().card();

		assertThat(address).matches("/api/cards/league/[0-9]+-" + language.code() + "1-[0-9a-f]{16}\\.jpg");
		assertThat(answered(address).getContentAsByteArray()).isEqualTo(EventCard.jpeg(new WhatATeamOrALeagueSays(language)
				.league("RunTrace liga", 2028, 2, 3, ""), cut(VIOLET)));
	}

	/** The events are the ones the list of leagues counts ({@code Leagues.tsx}), and the races the ones it names. */
	@Test
	void theEventsAndTheRacesAreTheOnesThePublicListOfLeaguesCounts() throws Exception {
		JsonNode leagues = new ObjectMapper().readTree(answered("/api/leagues").getContentAsString(StandardCharsets.UTF_8));

		for (String slug : List.of("prva-liga-2027", "runtrace-2028")) {
			JsonNode league = leagues.valueStream().filter(one -> slug.equals(one.get("slug").asString())).findFirst().orElseThrow();

			assertThat(league.get("eventIds").size()).isNotEqualTo(slug.equals("runtrace-2028") ? league.get("raceIds").size() : 0);
			assertThat(league(slug).card()).endsWith(new WhatATeamOrALeagueSays(WhatACardSays.SERBIAN)
					.league(league.get("name").asString(), league.get("season").asInt(), league.get("eventIds").size(),
							league.get("raceIds").size(), theMark("league", slug)).digest().substring(0, 16) + ".jpg");
		}
	}

	/** The codebook calls it „Belgrade" too, and the English portal does not: only the foreign towns have an English name. */
	@Test
	void aTownOfHereIsCalledTheSameOnTheEnglishCard() {
		db.sql("update team set place_id = (select id from place where geonames_id = 792680), city = null, country_id = null"
				+ " where slug = 'dunavski-trkaci'").update();

		assertThat(team("dunavski-trkaci", WhatACardSays.ENGLISH).also()).isEqualTo("Beograd");
	}

	/** Owner, 27.12.2026: the Serbian card says „Beč", the English one „Vienna". */
	@Test
	void aForeignTownIsSaidByTheLanguageOfTheCard() throws Exception {
		db.sql("update team set place_id = (select id from place where geonames_id = 2761369), city = null, country_id = null"
				+ " where slug = 'dunavski-trkaci'").update();

		assertThat(team("dunavski-trkaci", WhatACardSays.SERBIAN).also()).isEqualTo("Beč");
		assertThat(team("dunavski-trkaci", WhatACardSays.ENGLISH).also()).isEqualTo("Vienna");
		assertThat(answered(team("dunavski-trkaci", WhatACardSays.ENGLISH).card()).getContentAsByteArray())
				.isEqualTo(EventCard.jpeg(new WhatATeamOrALeagueSays(WhatACardSays.ENGLISH)
						.team("Dunavski trkači", "Vienna", 3, ""), cut(GREEN)));
	}

	/** With no mark, and with one whose file is gone, the logo of the League stands in the ring. */
	@Test
	void withNoMarkOfItsOwnTheLogoOfTheLeagueStandsInTheRing() throws Exception {
		byte[] team = EventCard.jpeg(new WhatATeamOrALeagueSays(WhatACardSays.SERBIAN).team("Dunavski trkači", "Novi Sad", 3, null));
		byte[] league = EventCard.jpeg(new WhatATeamOrALeagueSays(WhatACardSays.SERBIAN).league("RunTrace liga", 2028, 2, 3, null));

		db.sql("update team set logo_id = null").update();
		db.sql("update league set logo_id = null").update();
		assertThat(answered(team("dunavski-trkaci", WhatACardSays.SERBIAN).card()).getContentAsByteArray()).isEqualTo(team);
		assertThat(answered(league("runtrace-2028").card()).getContentAsByteArray()).isEqualTo(league);

		mark("team", "dunavski-trkaci", new Color(0x123456), false);
		assertThat(answered(team("dunavski-trkaci", WhatACardSays.SERBIAN).card()).getContentAsByteArray()).isEqualTo(team);
	}

	/** Every change of what stands on the card is another address, and what does not stand on it is not. */
	@Test
	void whatStandsOnTheCardDecidesItsAddress() {
		Set<String> teams = new HashSet<>(Set.of(team("dunavski-trkaci", WhatACardSays.SERBIAN).card()));
		Set<String> leagues = new HashSet<>(Set.of(league("runtrace-2028").card()));

		db.sql("update team set bio = 'Opis', link = 'https://primer.rs/'").update();
		db.sql("update team set name = 'Treći tim' where slug = 'prvi-tim'").update();
		db.sql("update league set rules = 'Propozicije', prizes = 'Nagrade'").update();
		mark("team", "prvi-tim", VIOLET, true);
		aMarkThatWaits("dunavski-trkaci");
		aProposalThatWaits("Dunavski trkači i prijatelji");
		assertThat(teams.add(team("dunavski-trkaci", WhatACardSays.SERBIAN).card())).as("a team by what is not on its card").isFalse();
		assertThat(leagues.add(league("runtrace-2028").card())).as("a league by what is not on its card").isFalse();

		for (String change : List.of("update team set name = 'Dunavski klub' where slug = 'dunavski-trkaci'",
				"update team set city = 'Apatin' where slug = 'dunavski-trkaci'",
				"update photo set crop_x = 0.4 where id = (select logo_id from team where slug = 'dunavski-trkaci')",
				"update photo set crop_y = 0.4 where id = (select logo_id from team where slug = 'dunavski-trkaci')",
				"update photo set crop_diameter = 0.6 where id = (select logo_id from team where slug = 'dunavski-trkaci')",
				"delete from team_membership where competitor_id = (select id from competitor where member_number = '900103')")) {
			db.sql(change).update();
			assertThat(teams.add(team("dunavski-trkaci", WhatACardSays.SERBIAN).card())).as(change).isTrue();
		}

		mark("team", "dunavski-trkaci", RED, true);
		assertThat(teams.add(team("dunavski-trkaci", WhatACardSays.SERBIAN).card())).as("another mark").isTrue();

		for (String change : List.of("update league set name = 'RunTrace' where slug = 'runtrace-2028'",
				"update league set logo_id = null where slug = 'runtrace-2028'",
				"delete from league_race where race_id = (select max(r.id) from race r join btl_event e on e.id = r.event_id"
						+ " where e.name = 'Kros B')",
				"delete from league_race where race_id in (select r.id from race r join btl_event e on e.id = r.event_id"
						+ " where e.name = 'Kros B')")) {
			db.sql(change).update();
			assertThat(leagues.add(league("runtrace-2028").card())).as(change).isTrue();
		}
	}

	// ------------------------------------------------------------------------------------- who has none

	/** The digest is no key: a card that stands is answered for any, and one of nobody for none. */
	@Test
	void anyAddressOfACardIsTheCardOfTodayKeptForADay() throws Exception {
		for (String address : List.of(team("dunavski-trkaci", WhatACardSays.SERBIAN).card(), league("runtrace-2028").card())) {
			MockHttpServletResponse now = answered(address);
			BufferedImage card = ImageIO.read(new ByteArrayInputStream(now.getContentAsByteArray()));

			assertThat(now.getStatus()).isEqualTo(200);
			assertThat(now.getContentType()).startsWith("image/jpeg");
			assertThat(now.getHeader("Cache-Control")).isEqualTo("max-age=86400, private");
			assertThat(List.of(card.getWidth(), card.getHeight())).containsExactly(1200, 630);
			assertThat(answered(address.replaceAll("-[0-9a-f]{16}\\.jpg$", "-0123456789abcdef.jpg")).getContentAsByteArray())
					.isEqualTo(now.getContentAsByteArray());
		}
	}

	/** Asked for by its number, which anybody can guess, and not only by its address. */
	@Test
	void aLeagueThatIsNotPublicYetHasNoCard() throws Exception {
		long far = db.sql("select id from league where slug = 'daleka-liga-2031'").query(Long.class).single();
		MockHttpServletResponse hidden = answered("/api/cards/league/" + far + "-sr1-0123456789abcdef.jpg");
		MockHttpServletResponse nobodys = answered("/api/cards/league/999999999-sr1-0123456789abcdef.jpg");

		assertThat(cards.league("daleka-liga-2031", WhatACardSays.SERBIAN)).isEmpty();
		assertThat(hidden.getStatus()).isEqualTo(404);
		assertThat(hidden.getContentAsString()).isEqualTo(nobodys.getContentAsString());
		assertThat(at("2030-11-20T22:59:59Z").league("daleka-liga-2031", WhatACardSays.SERBIAN)).isEmpty();
		assertThat(at("2030-11-20T23:00:00Z").league("daleka-liga-2031", WhatACardSays.SERBIAN)).isPresent();
	}

	/** A team that waits for a moderator is no team yet, and a mark that waits is not the team's ({@link TeamLogoApi}). */
	@Test
	void whatWaitsForAModeratorIsOnNoCard() throws Exception {
		db.sql("update team set logo_id = null where slug = 'dunavski-trkaci'").update();
		String before = team("dunavski-trkaci", WhatACardSays.SERBIAN).card();

		aProposalThatWaits("Tim koji čeka");
		aMarkThatWaits("dunavski-trkaci");
		assertThat(team("dunavski-trkaci", WhatACardSays.SERBIAN).card()).isEqualTo(before);
		assertThat(cards.team("tim-koji-ceka", WhatACardSays.SERBIAN)).isEmpty();
	}

	@Test
	void aTeamThatIsGoneHasNoCard() throws Exception {
		String address = team("dunavski-trkaci", WhatACardSays.SERBIAN).card();

		assertThat(answered(address).getStatus()).isEqualTo(200);
		db.sql("delete from team_membership where team_id = (select id from team where slug = 'dunavski-trkaci')").update();
		db.sql("delete from team where slug = 'dunavski-trkaci'").update();
		assertThat(answered(address).getStatus()).isEqualTo(404);
		assertThat(cards.team("dunavski-trkaci", WhatACardSays.SERBIAN)).isEmpty();
	}

	/** After the number of a team and of a league that have a card, so that the shape alone is what refuses it. */
	@ParameterizedTest
	@ValueSource(strings = {"", "-de1-0123456789abcdef", "-sr1-0123456789ABCDEF", "-sr1-0123456789abcde", "-sr0-0123456789abcdef",
			"x-sr1-0123456789abcdef"})
	void aNameOfAnotherShapeIsNoCard(String after) throws Exception {
		for (String address : List.of(team("dunavski-trkaci", WhatACardSays.SERBIAN).card(), league("runtrace-2028").card())) {
			String number = address.replaceAll("-.*$", "");

			assertThat(answered(number + "-sr1-0123456789abcdef.jpg").getStatus()).isEqualTo(200);
			assertThat(answered(number + after + ".jpg").getStatus()).isEqualTo(404);
		}
	}

	// ------------------------------------------------------------------------------------- the queue

	/** One card at a time over every kind of them: while another is being drawn, both of these say „not now". */
	@Test
	void theyStandInTheQueueOfTheCardsOfTheProfiles() throws Exception {
		SmallPictures drawn = new SmallPictures(1 << 20, 0);
		CompetitorCards queue = new CompetitorCards(null, db, Clock.systemUTC(), FOLDER, drawn);
		TeamAndLeagueCards held = new TeamAndLeagueCards(db, queue, theMoment("2028-10-15T10:00:00Z"));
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

			MockHttpServletResponse team = new MockHttpServletResponse();
			MockHttpServletResponse league = new MockHttpServletResponse();
			assertThat(new TeamAndLeagueCardApi(held).team(nameOf(team("dunavski-trkaci", WhatACardSays.SERBIAN)), team)).isNull();
			assertThat(new TeamAndLeagueCardApi(held).league(nameOf(league("runtrace-2028")), league)).isNull();
			assertThat(List.of(team.getStatus(), league.getStatus())).containsExactly(503, 503);
		} finally {
			letGo.countDown();
			other.get(10, TimeUnit.SECONDS);
		}

		assertThat(profiles.drawings()).as("the queue of the server is another than the one of this case").isNotSameAs(drawn);
		assertThat(held.teamCard(nameOf(team("dunavski-trkaci", WhatACardSays.SERBIAN)))).isInstanceOf(CompetitorCards.Drawn.class);
	}

	// ------------------------------------------------------------------------------------- what the cases ask with

	private TeamAndLeagueCards.Shown team(String slug, WhatACardSays language) {
		return cards.team(slug, language).orElseThrow();
	}

	private TeamAndLeagueCards.Shown league(String slug) {
		return cards.league(slug, WhatACardSays.SERBIAN).orElseThrow();
	}

	private static String nameOf(TeamAndLeagueCards.Shown shown) {
		return shown.card().replaceAll("^.*/|\\.jpg$", "");
	}

	private static Clock theMoment(String moment) {
		return Clock.fixed(Instant.parse(moment), ZoneOffset.UTC);
	}

	private TeamAndLeagueCards at(String moment) {
		return new TeamAndLeagueCards(db, profiles, theMoment(moment));
	}

	private MockHttpServletResponse answered(String address) throws Exception {
		return http.perform(get(address)).andReturn().getResponse();
	}

	private void team(String slug, String name, String city) {
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id, first_season, admin_id)"
						+ " values (?, ?, '', '', null, ?, (select id from country where code = 'RS'), null, 2027, null)")
				.params(slug, name, city).update();
	}

	private void league(String slug, String name, int season) {
		db.sql("insert into league (slug, name, season, rules, prizes) values (?, ?, ?, '', '')").params(slug, name, season).update();
	}

	private void counted(String league, String event, int races) {
		String slug = event.toLowerCase().replace(' ', '-');

		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) select ?, ?,"
				+ " make_date(season, 5, 5), (select id from place where rank = 1), 'race', false, '', '' from league where slug = ?")
				.params(slug, event, league).update();
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
				+ " select id, 'Trka ' || one, false, date, 'length', 0, 10 + one, 0, 0 from btl_event, generate_series(1, ?) one"
				+ " where slug = ?").params(races, slug).update();
		db.sql("insert into league_race (league_id, race_id, season) select l.id, r.id, l.season from league l, race r"
				+ " join btl_event e on e.id = r.event_id where l.slug = ? and e.slug = ?").params(league, slug).update();
	}

	private void inTheTeam(String number, String team, int paid, boolean hidden) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, city, country_id,"
						+ " first_season, referral_code, referred_by, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Probni', ?, 'M', date '1980-05-05',"
						+ " (select id from place where rank = 1), null, null, 2027, ?, null, '', ?, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, "Član" + number, "0011223377" + number, hidden).update();
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at) values"
						+ " ((select id from competitor where member_number = ?), ?, 'feeExempt', 'Probni Probic',"
						+ " timestamptz '2026-09-01 10:00:00+00')").params(number, paid).update();
		db.sql("insert into team_membership (competitor_id, team_id, season_from) values"
						+ " ((select id from competitor where member_number = ?), (select id from team where slug = ?), 2027)")
				.params(number, team).update();
	}

	private long photo(Color colour, boolean withItsFile) {
		try {
			byte[] bytes = halfOf(colour);
			long id = db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
							+ " values ('image/png', ?, ?, 0.25, 0.5, 0.5) returning id")
					.params(bytes.length, WhatAPictureIs.digestOf(bytes)).query(Long.class).single();

			if (withItsFile) {
				Files.write(FOLDER.resolve(String.valueOf(id)), bytes);
			}

			return id;
		} catch (IOException cannot) {
			throw new UncheckedIOException(cannot);
		}
	}

	private void mark(String of, String slug, Color colour, boolean withItsFile) {
		db.sql("update " + of + " set logo_id = ? where slug = ?").params(photo(colour, withItsFile), slug).update();
	}

	/** A mark sent by the team and not decided yet, in the shape {@link TeamLogoApi} writes it. */
	private void aMarkThatWaits(String slug) {
		db.sql("insert into verification (queue, competitor_id, subject, body, photo_id, team_id) values ('teams',"
						+ " (select id from competitor where member_number = '900102'), 'Znak', '', ?, (select id from team where slug = ?))")
				.params(photo(new Color(0xffee00), true), slug).update();
	}

	private void aProposalThatWaits(String name) {
		db.sql("insert into team_proposal (competitor_id, name, bio, link, city, country_id) values"
						+ " ((select id from competitor where member_number = '900105'), ?, '', '', 'Niš',"
						+ " (select id from country where code = 'RS'))")
				.param(name).update();
	}

	/** The mark by its digest and its circle, as the address of the card is worked out of it. */
	private String theMark(String of, String slug) {
		return db.sql("select p.digest || ' ' || p.crop_x || ' ' || p.crop_y || ' ' || p.crop_diameter from " + of
				+ " x join photo p on p.id = x.logo_id where x.slug = ?").param(slug).query(String.class).single();
	}

	/** Its colour on the left and black on the right, so a mark drawn whole is not the one cut by its circle. */
	private static byte[] halfOf(Color colour) throws IOException {
		BufferedImage picture = new BufferedImage(400, 400, BufferedImage.TYPE_INT_RGB);
		Graphics2D pen = picture.createGraphics();
		pen.setColor(colour);
		pen.fillRect(0, 0, 200, 400);
		pen.dispose();

		ByteArrayOutputStream bytes = new ByteArrayOutputStream();
		ImageIO.write(picture, "png", bytes);
		return bytes.toByteArray();
	}

	private static BufferedImage cut(Color colour) throws IOException {
		return SmallPicture.square(halfOf(colour), "image/png", new BigDecimal("0.25"), new BigDecimal("0.5"),
				new BigDecimal("0.5"), CompetitorCard.PORTRAIT);
	}

	private static Path aFolder() {
		try {
			return Files.createTempDirectory("btl-team-and-league-cards-test");
		} catch (IOException cannot) {
			throw new UncheckedIOException(cannot);
		}
	}
}
