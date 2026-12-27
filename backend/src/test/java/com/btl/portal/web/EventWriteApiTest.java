package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeout;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * PUTTING AN EVENT INTO THE CALENDAR, CHANGING IT AND TAKING IT OUT, END TO END.
 *
 * <p><b>Authorisation itself is not measured here.</b> {@code RightsAtTheDoorTest} asks it
 * of EVERY route carrying {@link RightIsNeeded} - a stranger, a plain member, a moderator
 * holding somebody else's tick - and since 18.09.2026 it asks each route by its own
 * METHOD, which is what makes it reach a {@code POST} sharing a path with the open
 * calendar. One case here holds the same thing for defence in depth, and the rest of this
 * file measures what is this resource's own.
 *
 * <p><b>Nor is the cascade.</b> V7 carries it four times over and
 * {@code CompetitorEventRaceAndResultTest.deletingAnEventTakesItsRacesResultsIntentionsAndComments}
 * already measures the whole chain against the schema. What is measured here is that the
 * ROUTE deletes the event it was asked about and not another, which is a different
 * sentence and one the schema cannot make.
 *
 * <p><b>NOTHING IN THE FIXTURE IS THE ONLY ONE OF ITS KIND.</b> Three events and never one;
 * the one being acted on is never the first written, so "the right row" and "the first row"
 * give different answers; two races on the event acted on and one on another, so "its
 * races" and "the races" differ; a result on each, so a move that carried the wrong ones
 * shows; and two moderators, each holding the tick the other is refused.
 *
 * <p><b>AND SINCE 19.09.2026 A TOWN IS TWO NUMBERS HERE AND NEVER ONE.</b> What travels is
 * {@code place.geonames_id}, which is what {@link PlaceApi} serves; what the column holds is
 * {@code place.id}. Until that day this file sent the KEY, so the route and this file agreed
 * with each other and neither agreed with the portal - which is why the three cases about it
 * name both numbers and assert that they differ before they measure anything.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class EventWriteApiTest {

	private static final String MODERATOR = "kalendar@primer.rs";

	private static final String ANOTHER_MODERATOR = "timovi@primer.rs";

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private static final String ANOTHER_TOWN = "(select id from place where rank = 2)";

	/** The day the event being acted on is run on, which is never the day of the edit. */
	private static final LocalDate ITS_DAY = LocalDate.parse("2027-06-02");

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private String session;

	/** A moderator who holds a tick, just not this one. */
	private String anotherSession;

	private long acted;

	private long another;

	/**
	 * THREE EVENTS, FOUR RACES OVER TWO OF THEM, AND TWO MODERATORS.
	 *
	 * <p>The event every case acts on is written SECOND, so a route reading the first row
	 * it finds, or the lowest key, answers differently from one reading the key it was
	 * given. Its two races sit on two different mornings, which is the shape the owner
	 * describes - two races on the Saturday and one on the Sunday are one event - so a
	 * move that flattened them to one day would show.
	 */
	@BeforeEach
	void aCalendarWithMoreThanOneOfEverything() {
		event("prvi-2027", "2027-03-01", A_TOWN);
		acted = event("drugi-2027", ITS_DAY.toString(), A_TOWN);
		another = event("treci-2027", "2027-09-03", ANOTHER_TOWN);

		race(acted, "Duga", ITS_DAY.toString());
		race(acted, "Kratka", ITS_DAY.plusDays(1).toString());
		race(another, "Tudja", "2027-09-03");

		long runner = competitor("000901", "0011223344556601");
		result(runner, raceCalled("Duga"));
		result(runner, raceCalled("Tudja"));

		session = account(MODERATOR, "moderator");
		anotherSession = account(ANOTHER_MODERATOR, "moderator");

		ticked(MODERATOR, "entity:events");
		ticked(ANOTHER_MODERATOR, "entity:teams");
	}

	private long event(String slug, String day, String town) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link) values (?, ?, date '" + day + "', " + town
						+ ", null, null, 'race', false, '', '') returning id")
				.params(slug, "Trka " + slug).query(Long.class).single();
	}

	private void race(long event, String name, String day) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, ?, false, date '" + day
						+ "', 'length', 0, 10.00, 0, 0)")
				.params(event, name).update();
	}

	/**
	 * A league of that season counting that race, in one statement.
	 *
	 * <p>The season is written onto {@code league_race} from the LEAGUE, which is what V19
	 * requires and what {@code LeagueWriteApi} does; taken from the race instead, a fixture
	 * could build a row the composite key would never have allowed and the case would be
	 * measuring an impossible state.
	 */
	private void leagueCounting(String slug, int season, long race) {
		long league = db.sql("insert into league (slug, name, season, rules, prizes)"
						+ " values (?, ?, ?, '', '') returning id")
				.params(slug, "Liga " + slug, season).query(Long.class).single();

		db.sql("insert into league_race (league_id, season, race_id)"
						+ " select ?, season, ? from league where id = ?")
				.params(league, race, league).update();
	}

	private long raceCalled(String name) {
		return db.sql("select id from race where name = ?").param(name).query(Long.class).single();
	}

	private long competitor(String number, String referral) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Trkac', 'M', date '1990-01-01', " + A_TOWN
						+ ", 2027, ?, '', false, 'none', 'Otac', 'Ulica 1',"
						+ " 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, referral).query(Long.class).single();
	}

	/** The day comes off the race, which is what the composite key demands. */
	private void result(long competitor, long race) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points)"
						+ " select ?, id, date, 10.00, 100, 100, 3600, 12.34 from race where id = ?")
				.params(competitor, race).update();
	}

	private String account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni',"
						+ " 'Probic', ?, (select id from role where code = ?))")
				.params(email, role).update();

		SecretToken token = SecretToken.fresh();
		Instant now = Instant.now();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, token.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return token.secret();
	}

	private void ticked(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(email, right).update();
	}

	/** The same write with no cookie at all, which is not the same as a cookie with nothing
	 *  in it: the second is a state no browser and no container can produce. */
	private MockHttpServletResponse addWithNobodyAsking(Form typed) throws Exception {
		return http.perform(post("/api/events").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(json(typed)))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse add(Form typed, String cookie) throws Exception {
		return http.perform(post("/api/events").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(json(typed))
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse change(long id, Form typed) throws Exception {
		return http.perform(put("/api/events/" + id).with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(json(typed))
						.cookie(new Cookie(SessionCookie.NAME, session)))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse remove(long id, String cookie) throws Exception {
		return http.perform(delete("/api/events/" + id).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse remove(long id) throws Exception {
		return http.perform(delete("/api/events/" + id).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, session)))
				.andReturn().getResponse();
	}

	private String json(Form typed) {
		return new ObjectMapper().writeValueAsString(typed);
	}

	/** A complete form, out of the codebook, which every case then spoils in one way. */
	/**
	 * A FORM UNDER CONSTRUCTION, and it lives here rather than on
	 * {@link EventWriteApi.Upsert} on purpose. The six withers below exist so a case can
	 * say what it changes and stay silent about the eight fields it does not; nothing in
	 * production ever calls one. Put on the request record itself they would be six methods
	 * the portal never uses, sitting in the class a reader opens to learn what an event
	 * carries.
	 *
	 * <p>{@link #withPlace} and {@link #withTypedTown} each clear the other's fields,
	 * because a town comes from the codebook or is typed and never both - that is the rule
	 * the schema itself holds. A case that wants the forbidden combination therefore cannot
	 * reach it by chaining, and says so by building the record whole, which is what
	 * {@code bothTowns} does below.
	 */
	private record Form(String name, LocalDate date, Long placeId, String city, String country,
			String kind, Boolean featured, String description, String link) {

		EventWriteApi.Upsert typed() {
			return new EventWriteApi.Upsert(name, date, placeId, city, country, kind, featured,
					description, link, null, null);
		}

		Form withPlace(long fromTheCodebook) {
			return new Form(name, date, fromTheCodebook, null, null, kind, featured, description,
					link);
		}

		Form withTypedTown(String typedCity, String itsCountry) {
			return new Form(name, date, null, typedCity, itsCountry, kind, featured, description,
					link);
		}

		Form withName(String called) {
			return new Form(called, date, placeId, city, country, kind, featured, description, link);
		}

		Form withDay(LocalDate held) {
			return new Form(name, held, placeId, city, country, kind, featured, description, link);
		}

		Form withKind(String asked) {
			return new Form(name, date, placeId, city, country, asked, featured, description, link);
		}

		Form withLink(String at) {
			return new Form(name, date, placeId, city, country, kind, featured, description, at);
		}
	}

	private static Form aForm() {
		return new Form("Novi maraton", LocalDate.parse("2028-04-18"), 1L, null,
				null, "race", false, "", "");
	}

	/**
	 * THE NUMBER THE FORM REALLY SENDS FOR A TOWN, which is the codebook's own mark.
	 *
	 * <p>{@code /api/places} serves {@code place.geonames_id} ({@link PlaceApi}), so what
	 * comes back over the wire is GeoNames' number and never {@code place.id} - the same
	 * sentence {@link RegistrationApi} writes beside its own {@code placeId}, and the same
	 * number {@code RegistrationApiTest} sends. Read out of a row rather than written down
	 * here, because 1 is not a mark any town has: the smallest in the codebook is 362.
	 */
	private long aKnownTown() {
		return db.sql("select geonames_id from place where rank = 1").query(Long.class).single();
	}

	/**
	 * A TOWN AS THE PORTAL SEES IT FROM BOTH SIDES: the number that travels and the row it
	 * means.
	 *
	 * <p>The two are kept as a pair rather than as two longs because every case below has
	 * to say which of them it is talking about, and a bare number called "the town" is
	 * exactly how the two came to be mistaken for each other.
	 */
	private record Town(long mark, long key, String name) {
	}

	private Town aTown(String which, Object... params) {
		return db.sql("select geonames_id, id, name from place where " + which)
				.params(params)
				.query((row, one) -> new Town(row.getLong(1), row.getLong(2), row.getString(3)))
				.single();
	}

	/**
	 * A TOWN WHOSE MARK IS THE KEY OF NO ROW AT ALL, which is all but twenty seven of them.
	 *
	 * <p>Measured over {@code V3__place.sql} on 19.09.2026: the codebook ships 47,016 towns,
	 * so a key runs from 1 to 47,016 while a mark runs from 362 to 13,697,165. For 46,989
	 * towns the mark falls outside the keys altogether, and a route reading the mark as a
	 * key finds nothing and says so.
	 *
	 * <p>Never the first town by rank, because the fixture's own events sit on the first
	 * two: "the town that was chosen" and "the town that was already there" have to be
	 * different rows or an edit that wrote neither would still look right.
	 */
	private Town aTownWhoseMarkIsNobodysKey() {
		return aTown("geonames_id > (select max(id) from place) and rank > 2 order by rank"
				+ " limit 1");
	}

	/**
	 * AND ONE WHOSE MARK IS ANOTHER TOWN'S KEY, which is the twenty seven.
	 *
	 * <p>This is the half that says nothing out loud: the route finds a row, writes it, and
	 * answers 201. Measured the same day, three of them by name: choosing Shahrak-e Qods
	 * (mark 362) wrote Kharkiv, Lavāsān (490) wrote Bijie, Alvand (10570) wrote Ferencváros.
	 */
	private Town aTownWhoseMarkIsSomebodyElsesKey() {
		return aTown("geonames_id <= (select max(id) from place) and geonames_id <> id"
				+ " order by rank limit 1");
	}

	/** The row a number names when it is read as a key, which is the wrong reading. */
	private Town theTownKeyedBy(long key) {
		return aTown("id = ?", key);
	}

	private long placeKeyOf(long event) {
		return db.sql("select place_id from btl_event where id = ?").param(event)
				.query(Long.class).single();
	}

	private String slugOf(long id) {
		return db.sql("select slug from btl_event where id = ?").param(id)
				.query(String.class).single();
	}

	private List<String> daysOfRacesOn(long event) {
		return db.sql("select to_char(date, 'YYYY-MM-DD') from race where event_id = ?"
				+ " order by date").param(event).query(String.class).list();
	}

	private String reasonIn(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString()).path("reason").asString();
	}

	private long writtenId(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString()).path("id").asLong();
	}

	private String writtenSlug(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString()).path("slug").asString();
	}

	/**
	 * AN EVENT IS WRITTEN AND ANSWERS AT THE ADDRESS THE SERVER WORKED OUT.
	 *
	 * <p>The address is the one thing the caller cannot know, because he never sends it:
	 * {@code slug} is not a field of the form and the rule that builds it is the owner's
	 * of 10.08.2026. So it is asserted off the answer AND off the row, which are two
	 * different places a wrong answer could come from.
	 */
	@Test
	void anEventIsWrittenAndAnswersAtTheAddressTheServerWorkedOut() throws Exception {
		MockHttpServletResponse answer = add(aForm().withPlace(aKnownTown()), session);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(writtenSlug(answer))
				.as("the address is not the name and the year the owner decided on")
				.isEqualTo("novi-maraton-2028");

		assertThat(slugOf(writtenId(answer)))
				.as("the row answers at an address different from the one the caller was told")
				.isEqualTo("novi-maraton-2028");
	}

	/**
	 * AND A NAME WHOSE LETTERS AN ADDRESS CANNOT CARRY IS STILL GIVEN ONE.
	 *
	 * <p>Separate from the case above because it is the half a server that simply lowercased
	 * the name would get wrong, and because 430 of the events the portal ships carry one of
	 * these five letters.
	 */
	@Test
	void aNameWithOurOwnLettersIsGivenAnAddressThatCanCarryThem() throws Exception {
		MockHttpServletResponse answer =
				add(aForm().withPlace(aKnownTown()).withName("Đerdapska čarolija"), session);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(writtenSlug(answer)).isEqualTo("derdapska-carolija-2028");
	}

	/**
	 * A TOWN OUT OF THE CODEBOOK CARRIES ITS OWN COUNTRY, AND THE ROW SAYS SO.
	 *
	 * <p>Owner, 11.08.2026: the town chosen from the world codebook brings its country and
	 * that country does not change. V7 says the same in two checks, and what is asserted
	 * here is the row those checks are about: {@code place_id} set, and both halves of the
	 * typed pair empty.
	 */
	@Test
	void aTownOutOfTheCodebookLeavesTheTypedPairEmpty() throws Exception {
		long written = writtenId(add(aForm().withPlace(aKnownTown()), session));

		assertThat(db.sql("select place_id is not null and city is null and country_id is null"
						+ " from btl_event where id = ?").param(written)
				.query(Boolean.class).single())
				.as("an event out of the codebook also carries a typed town or a typed country")
				.isTrue();
	}

	/** AND A TOWN TYPED BY HAND NAMES ITS OWN COUNTRY, which is the other half. */
	@Test
	void aTownTypedByHandKeepsTheCountryItNamed() throws Exception {
		long written = writtenId(add(aForm().withTypedTown("Kruševac", "HR"), session));

		assertThat(db.sql("select c.code from btl_event e join country c on c.id = e.country_id"
						+ " where e.id = ?").param(written).query(String.class).single())
				.as("the country beside a typed town is not the one that was typed")
				.isEqualTo("HR");
	}

	/**
	 * A TOWN IS FOUND BY THE MARK THE PORTAL SERVES, AND NOT BY THE KEY IT NEVER SHOWS.
	 *
	 * <p><b>The contract, written down one class along:</b> {@code placeId} is the number
	 * {@code /api/places} serves, which is GeoNames' own and NOT {@code place.id} - the
	 * portal has never seen the latter and must not start to
	 * ({@link RegistrationApi}, beside its own {@code placeId}). {@link PlaceApi} is the
	 * other half of it: what that route selects is {@code place.geonames_id}, so the key is
	 * a number no caller can have.
	 *
	 * <p><b>This is the loud half of what a route reading it as a key does</b>, and it is
	 * almost all of the codebook: for 46,989 of 47,016 towns the mark is the key of no row,
	 * so an administrator choosing a town out of the list was told the town is not known.
	 *
	 * <p>The row is read out of the database rather than off the answer, because the answer
	 * carries the address and never the town: a route that resolved nothing would say 201
	 * and the same address either way.
	 */
	@Test
	void aTownIsFoundByTheMarkThePortalServesAndNotByTheKeyItNeverShows() throws Exception {
		Town chosen = aTownWhoseMarkIsNobodysKey();

		assertThat(chosen.mark())
				.as("the town this case picked carries one number for both, so reading the mark"
						+ " and reading the key give the same row and nothing is measured")
				.isNotEqualTo(chosen.key());

		MockHttpServletResponse answer = add(aForm().withPlace(chosen.mark()), session);

		assertThat(answer.getStatus())
				.as("%s is in the codebook and was refused, because the number the form sends"
						+ " was looked up as a key", chosen.name())
				.isEqualTo(201);

		assertThat(placeKeyOf(writtenId(answer)))
				.as("the event was written against a row other than the one %s is",
						chosen.name())
				.isEqualTo(chosen.key());
	}

	/**
	 * AND WHERE THE MARK HAPPENS TO BE ANOTHER TOWN'S KEY, THE TOWN THAT WAS CHOSEN IS THE
	 * ONE WRITTEN DOWN.
	 *
	 * <p><b>This is the half nothing says out loud, and it is the reason this pair is two
	 * cases rather than one.</b> Twenty seven of the codebook's marks fall inside the range
	 * the keys occupy, and for those a route reading the mark as a key finds a row, writes
	 * it, and answers 201. Measured on 19.09.2026: choosing Shahrak-e Qods wrote Kharkiv,
	 * Lavāsān wrote Bijie, Alvand wrote Ferencváros.
	 *
	 * <p>Both towns are named in the fixture and asserted to be different rows, because
	 * "the town that was chosen" and "the town a key of that number names" are the two
	 * sources this case exists to tell apart.
	 */
	@Test
	void aMarkThatIsAlsoAnotherTownsKeyStillWritesTheTownThatWasChosen() throws Exception {
		Town chosen = aTownWhoseMarkIsSomebodyElsesKey();
		Town mistaken = theTownKeyedBy(chosen.mark());

		assertThat(mistaken.key())
				.as("the fixture picked a town whose mark is nobody's key, so the silent half of"
						+ " the fault cannot happen in this setting at all")
				.isEqualTo(chosen.mark());
		assertThat(mistaken.key())
				.as("the town chosen and the town its mark names are one row, so being right and"
						+ " being wrong write the same number")
				.isNotEqualTo(chosen.key());

		MockHttpServletResponse answer = add(aForm().withPlace(chosen.mark()), session);

		assertThat(answer.getStatus()).isEqualTo(201);

		assertThat(placeKeyOf(writtenId(answer)))
				.as("%s was chosen and %s was written down, and the administrator was told the"
						+ " event went in", chosen.name(), mistaken.name())
				.isEqualTo(chosen.key());
	}

	/**
	 * AND AN EDIT RESOLVES IT THE SAME WAY, which is the second door of the same action.
	 *
	 * <p>Asked of the town whose mark is somebody else's key, because that is the reading an
	 * edit can do in silence: the event already carries a town, so a route that wrote the
	 * wrong one leaves a row that looks filled in. The event being edited starts on the
	 * codebook's first town and neither of the two this case names, so a route that wrote
	 * nothing at all fails here too.
	 */
	@Test
	void anEditFindsTheTownByItsMarkAsAWriteDoes() throws Exception {
		Town chosen = aTownWhoseMarkIsSomebodyElsesKey();
		Town mistaken = theTownKeyedBy(chosen.mark());

		assertThat(mistaken.key())
				.as("the town chosen and the town its mark names are one row, so the edit has"
						+ " nothing to get wrong")
				.isNotEqualTo(chosen.key());
		assertThat(placeKeyOf(acted))
				.as("the event being edited already stands on %s, so an edit that left the town"
						+ " alone would pass this case", chosen.name())
				.isNotEqualTo(chosen.key());

		assertThat(change(acted, aForm().withPlace(chosen.mark()).withName("Trka drugi-2027")
				.withDay(ITS_DAY)).getStatus())
				.as("an edit naming %s was refused", chosen.name())
				.isEqualTo(200);

		assertThat(placeKeyOf(acted))
				.as("the edit was told %s and left %s in the row", chosen.name(), mistaken.name())
				.isEqualTo(chosen.key());
	}

	/**
	 * AN EVENT THAT SAYS NO KIND IS A RACE, and one that says a kind nobody knows is
	 * refused.
	 *
	 * <p>Owner, 10.08.2026: „Dogadjaj ima vrstu: Trka, Trening ili Skup", and the default
	 * is a race; since 14.11.2026 the unscored race is the fourth (PDL, „Nebodovana trka"). A gathering is written exactly like a race, which is the owner's decision
	 * that the calendar covers an association's events that are not races.
	 */
	@ParameterizedTest
	@CsvSource(nullValues = "-", value = {"-, 201, race", ", 201, race", "gathering, 201, gathering",
			"training, 201, training", "race, 201, race", "unscored, 201, unscored", "marathon, 400, -",
			"Race, 400, -"})
	void theKindIsOneOfFourAndLeftOutItIsARace(String asked, int answered, String written)
			throws Exception {

		MockHttpServletResponse answer = add(aForm().withPlace(aKnownTown()).withKind(asked), session);

		assertThat(answer.getStatus()).isEqualTo(answered);

		if (written == null) {
			assertThat(reasonIn(answer)).isEqualTo(EventWriteApi.THE_KIND_IS_NOT_KNOWN);
			return;
		}

		assertThat(db.sql("select kind from btl_event where id = ?").param(writtenId(answer))
				.query(String.class).single())
				.as("the kind written down is not the one asked for")
				.isEqualTo(written);
	}

	/**
	 * A SECOND EVENT OF THE SAME NAME IN THE SAME YEAR IS REFUSED, AND THE SAME NAME IN
	 * ANOTHER YEAR IS NOT.
	 *
	 * <p>Owner, 10.08.2026, in as many words: „Isti naziv dvaput u istoj godini je sudar
	 * adresa i portal ga odbija uz poruku koja to kaze." Both halves in one case, because
	 * a server that refused every repeated NAME would pass the first on its own - and the
	 * same race is run every year, which is the whole reason the year is in the address.
	 *
	 * <p>The refusal is asked of a SECOND event and not of the fixture's own, so it cannot
	 * be an event colliding with itself.
	 */
	@Test
	void aSecondEventAtOneAddressIsRefusedAndTheSameNameNextYearIsNot() throws Exception {
		assertThat(add(aForm().withPlace(aKnownTown()), session).getStatus()).isEqualTo(201);

		MockHttpServletResponse again = add(aForm().withPlace(aKnownTown()), session);

		assertThat(again.getStatus())
				.as("two events answer at one address, and everything joined to it means both")
				.isEqualTo(409);
		assertThat(reasonIn(again)).isEqualTo(EventWriteApi.THE_ADDRESS_IS_TAKEN);

		assertThat(add(aForm().withPlace(aKnownTown())
				.withDay(LocalDate.parse("2029-04-18")), session).getStatus())
				.as("the same race run the following year was refused as a duplicate")
				.isEqualTo(201);
	}

	/**
	 * A FORM THAT LEAVES OUT THE DESCRIPTION AND THE LINK IS WRITTEN, AND THEY LAND AS
	 * EMPTY RATHER THAN AS NOTHING.
	 *
	 * <p>V7 holds both columns NOT NULL and lets them be empty, so the two are not the same
	 * answer: left as null the insert would be refused by the database and reach an
	 * administrator as a 500 after he filled the form in, which is the fault the case below
	 * exists against one column along. Neither field is required of him - an event without
	 * a page of its own is ordinary - so the form arriving without them is the common road
	 * and not the odd one.
	 *
	 * <p>Both at once and not one at a time, because the code turns them over with one
	 * sentence each: a case that sent only one would leave the other's turn unmeasured.
	 */
	@Test
	void aFormWithoutADescriptionOrALinkIsWrittenWithBothEmpty() throws Exception {
		Form withoutEither = new Form("Trka bez strane", LocalDate.parse("2028-05-20"),
				aKnownTown(), null, null, "race", false, null, null);

		MockHttpServletResponse answer = add(withoutEither, session);

		assertThat(answer.getStatus())
				.as("an event with no description and no link of its own was refused")
				.isEqualTo(201);
		assertThat(db.sql("select description, link from btl_event where id = ?")
						.param(writtenId(answer))
						.query((row, one) -> List.of(row.getString(1), row.getString(2))).single())
				.as("a description and a link left out did not land as empty")
				.containsExactly("", "");
	}

	/**
	 * A DELETE FROM SOMEBODY WITHOUT THE RIGHT IS REFUSED, AND THE EVENT IS STILL THERE
	 * AFTERWARDS.
	 *
	 * <p>The second half is the whole case. This route answers 404 to a row that is not
	 * there AND to a caller who may not touch it - on purpose, ADL A8 applied to a row -
	 * so the number alone says nothing. The only guard that stood over this route before
	 * asked `DELETE /api/events/1` of a database holding no row with that id, so "refused"
	 * and "not there" were the same answer and the case could not tell them apart.
	 *
	 * <p>Measured rather than argued: knocking the door out FOR DELETE ALONE left the
	 * whole gate green, 1977 cases. The same mutation for PUT fell, so the measurement
	 * does separate the two and the hole was only here. What it costs in the field is an
	 * event gone with all of its races, results, intentions and comments, by the cascades
	 * V7 writes, at the hand of any signed-in member.
	 */
	@Test
	void aDeleteFromAModeratorWithoutTheRightLeavesTheEventStanding() throws Exception {
		long before = howManyEvents();

		MockHttpServletResponse answer = remove(acted, anotherSession);

		assertThat(answer.getStatus())
				.as("a moderator holding another tick deleted an event")
				.isEqualTo(404);
		assertThat(howManyEvents())
				.as("the delete was refused and an event disappeared anyway")
				.isEqualTo(before);
		assertThat(db.sql("select count(*) from btl_event where id = ?").param(acted)
						.query(Integer.class).single())
				.as("the very event the refused delete named is gone")
				.isOne();
	}

	/**
	 * NOBODY AT ALL IS ANSWERED 401, AND THAT IS WHAT HOLDS THE NARROWING IN
	 * {@code ApiSecurity}.
	 *
	 * <p>`/api/events` is the first path in this portal that ANYBODY may read and only
	 * somebody may write, and until this increment the open list carried no method at all -
	 * so a path on it was open to every verb there is. Nothing measured that, because no
	 * open path had ever mapped anything but a GET.
	 *
	 * <p>What the narrowing prevents is not a write. It is a 500: opened to POST, the
	 * request reaches {@code WhatHeMayDo}, which casts the principal to a member and says
	 * in its own javadoc why it does not check first - a route needing a right is a route
	 * this file has not opened. An anonymous caller is the string `anonymousUser`, the cast
	 * throws, and the answer becomes a THIRD reply on `/api` that tells a stranger this
	 * address exists and takes a POST, while an address mapping nothing goes on saying 404.
	 *
	 * <p>Measured before this case was written: reverting the narrowing left BOTH
	 * `EventWriteApiTest` and `OpenRoutesStayReadOnlyTest` green. The second cannot see it
	 * by construction - 500 is not 2xx and the database does not change, which is all it
	 * asks. So the narrowing had no guard anywhere, and this is it.
	 */
	@Test
	void aWriteFromNobodyIsAnsweredUnauthorisedAndNotAsAServerFault() throws Exception {
		long before = howManyEvents();

		MockHttpServletResponse answer = addWithNobodyAsking(aForm().withPlace(aKnownTown()));

		assertThat(answer.getStatus())
				.as("an anonymous write to an open path was not answered 401, and a 500 here tells"
						+ " a stranger the address exists and takes a POST")
				.isEqualTo(401);
		assertThat(howManyEvents())
				.as("nobody was refused and an event was written anyway")
				.isEqualTo(before);
	}

	/**
	 * EVERY WAY A FORM CAN BE WRONG IS ANSWERED AS A SENTENCE, NEVER AS A SERVER FAULT.
	 *
	 * <p>Each row here is a rule V7 also holds. Left to the database every one of them
	 * would reach an administrator as a 500 after he had filled the form in, which is the
	 * fault {@code LinkShapeMatchesTheSchemaTest} exists against one column along.
	 */
	@ParameterizedTest
	@CsvSource(nullValues = "-", value = {
			"noName, theFormIsNotComplete",
			"noDay, theFormIsNotComplete",
			"noTown, theTownIsNotSaidOnce",
			"bothTowns, theTownIsNotSaidOnce",
			"countryBesideACodebookTown, theCountryBelongsToATypedTown",
			"typedTownWithNoCountry, aTypedTownNamesItsCountry",
			"aTownNobodyHas, theTownIsNotKnown",
			"aCountryNobodyHas, theCountryIsNotKnown",
			"aLinkThatIsNotOne, theLinkIsNotShaped",
	})
	void aFormThatCannotBeWrittenIsAnsweredWithWhatIsWrongWithIt(String spoiled, String reason)
			throws Exception {

		long before = howManyEvents();
		MockHttpServletResponse answer = add(spoiledIn(spoiled), session);

		assertThat(answer.getStatus())
				.as("%s was not answered as something wrong with the form", spoiled)
				.isEqualTo(400);
		assertThat(reasonIn(answer))
				.as("%s was refused for the wrong reason", spoiled)
				.isEqualTo(reason);
		assertThat(howManyEvents())
				.as("%s was refused and an event was written anyway", spoiled)
				.isEqualTo(before);
	}

	/**
	 * AND AN EDIT IS JUDGED BY THE SAME RULES AS A WRITE, row for row.
	 *
	 * <p>The same nine spoiled forms, sent to the other route. This is one case and not
	 * nine because the rule it holds is that there is ONE judgement and not two: a portal
	 * that grew a second, looser answer on the edit would let an administrator walk every
	 * rule above by writing a good event and then changing it into a bad one. Measured
	 * rather than assumed - before this case, both refusals on the edit route were lines no
	 * test ever reached, and a line nothing reaches is a line nothing holds.
	 *
	 * <p>The row is asked for afterwards, because a refusal that had already written half of
	 * itself would answer 400 and still leave the event changed.
	 */
	@ParameterizedTest
	@CsvSource(nullValues = "-", value = {
			"noName, theFormIsNotComplete",
			"noDay, theFormIsNotComplete",
			"noTown, theTownIsNotSaidOnce",
			"bothTowns, theTownIsNotSaidOnce",
			"countryBesideACodebookTown, theCountryBelongsToATypedTown",
			"typedTownWithNoCountry, aTypedTownNamesItsCountry",
			"aTownNobodyHas, theTownIsNotKnown",
			"aCountryNobodyHas, theCountryIsNotKnown",
			"aLinkThatIsNotOne, theLinkIsNotShaped",
	})
	void anEditIsAnsweredWithWhatIsWrongWithItTheSameWay(String spoiled, String reason)
			throws Exception {

		String addressBefore = slugOf(acted);
		List<String> daysBefore = daysOfRacesOn(acted);
		long before = howManyEvents();

		MockHttpServletResponse answer = change(acted, spoiledIn(spoiled));

		assertThat(answer.getStatus())
				.as("%s was accepted on the edit route although the write route refuses it", spoiled)
				.isEqualTo(400);
		assertThat(reasonIn(answer))
				.as("%s was refused on the edit route for a different reason than on the write"
						+ " route", spoiled)
				.isEqualTo(reason);
		assertThat(slugOf(acted))
				.as("%s was refused and the event was changed anyway", spoiled)
				.isEqualTo(addressBefore);
		assertThat(howManyEvents())
				.as("%s was refused on the edit route and an event appeared", spoiled)
				.isEqualTo(before);
		/* AND THE RACES ARE ASKED TOO, because the event row is not the whole of what an
		   edit touches: moving the day moves every race under it by the same number of
		   days. A refusal that had already done that half would answer 400, leave the
		   address alone, and change the calendar - measured before this line, a mutation
		   that shifted the race days inside the refusing branch took the whole gate
		   green, 1977 cases. */
		assertThat(daysOfRacesOn(acted))
				.as("%s was refused and the races under that event moved anyway", spoiled)
				.isEqualTo(daysBefore);
	}

	private Form spoiledIn(String how) {
		Form good = aForm().withPlace(aKnownTown());

		return switch (how) {
			case "noName" -> good.withName("   ");
			case "noDay" -> good.withDay(null);
			case "noTown" -> new Form(good.name(), good.date(), null, null, null,
					"race", false, "", "");
			case "bothTowns" -> new Form(good.name(), good.date(), aKnownTown(),
					"Kruševac", "RS", "race", false, "", "");
			case "countryBesideACodebookTown" -> new Form(good.name(), good.date(),
					aKnownTown(), null, "RS", "race", false, "", "");
			case "typedTownWithNoCountry" -> good.withTypedTown("Kruševac", null);
			case "aTownNobodyHas" -> good.withPlace(-1L);
			case "aCountryNobodyHas" -> good.withTypedTown("Kruševac", "ZZ");
			default -> good.withLink("btl.rs/trka");
		};
	}

	private long howManyEvents() {
		return db.sql("select count(*) from btl_event").query(Long.class).single();
	}

	/**
	 * THE CALENDAR MAY BE WRITTEN AND CHANGED BACKWARDS.
	 *
	 * <p>Owner, 31.07.2026, of the calendar: it may be changed backwards. Both routes are
	 * asked, since a rule refusing the past would be written in one of them and copied to
	 * the other, and the day is years before the day the case runs rather than yesterday -
	 * so a server comparing against today and one comparing against nothing cannot agree
	 * by accident.
	 *
	 * <p><b>The edit lands on the event just written, never on {@code acted}.</b> PDL P10b
	 * (22.09.2026) refuses a move that would carry a result already written across a
	 * calendar year, and {@code acted}'s race „Duga" carries the fixture's only one on this
	 * event - a decade-long jump would trip that refusal and this case would then be
	 * measuring P10b instead of the freedom to edit the past. The event just written has no
	 * race at all, so the two rules cannot collide here.
	 */
	@Test
	void anEventLongPastIsWrittenAndChangedLikeAnyOther() throws Exception {
		MockHttpServletResponse written = add(aForm().withPlace(aKnownTown())
				.withDay(LocalDate.parse("2019-04-06")), session);

		assertThat(written.getStatus())
				.as("an event that was run years ago could not be entered")
				.isEqualTo(201);

		assertThat(change(writtenId(written), aForm().withPlace(aKnownTown())
				.withDay(LocalDate.parse("2018-05-05"))).getStatus())
				.as("an event could not be moved into the past")
				.isEqualTo(200);
	}

	/**
	 * AN EDIT THAT MOVES NEITHER THE NAME NOR THE YEAR LEAVES THE ADDRESS ALONE.
	 *
	 * <p>Owner, 10.08.2026: an event moved inside its season keeps its address and with it
	 * everything joined to it. The edit here moves the day by three months and changes the
	 * town, which are the two things an address is NOT made of.
	 */
	@Test
	void anEventMovedInsideItsYearKeepsItsAddress() throws Exception {
		MockHttpServletResponse answer = change(acted, new Form("Trka drugi-2027",
				LocalDate.parse("2027-09-15"), null, "Kruševac", "RS", "race", false, "", ""));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(writtenSlug(answer))
				.as("an event put off three months was given a new address, and everything joined"
						+ " to the old one is now joined to nothing")
				.isEqualTo("drugi-2027");

		/* AND THE SAME ASKED OF THE ROW, not only of the answer. The two can disagree, and
		   the answer is the half nobody would notice: a server that tells the administrator
		   the address was kept while writing a different one leaves every joined thing
		   pointing at nothing, and says it went well. Measured before this line existed -
		   passing the rebuilt address to the update while leaving the kept one in the answer
		   took the WHOLE gate green, 1977 cases. */
		assertThat(slugOf(acted))
				.as("the answer said the address was kept and the row says otherwise")
				.isEqualTo("drugi-2027");
	}

	/** AND ONE WHOSE NAME MOVED ANSWERS SOMEWHERE ELSE, which is the other direction. */
	@Test
	void anEventGivenAnotherNameAnswersSomewhereElse() throws Exception {
		MockHttpServletResponse answer =
				change(acted, aForm().withPlace(aKnownTown()).withName("Sasvim druga trka")
						.withDay(ITS_DAY));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(writtenSlug(answer)).isEqualTo("sasvim-druga-trka-2027");
		assertThat(slugOf(acted)).isEqualTo("sasvim-druga-trka-2027");
	}

	/**
	 * MOVING THE DAY MOVES THAT EVENT'S RACES BY THE SAME NUMBER OF DAYS, AND NOBODY
	 * ELSE'S.
	 *
	 * <p>Owner, 10.08.2026: „Kad se datum dogadjaja pomeri, trke se pomeraju sa njim, za
	 * isti broj dana ... Isto vazi i za obicnu ispravku datuma, ne samo za kopiju." The two
	 * races sit on two different mornings, so a server that set them all to the event's new
	 * day passes nothing here; and the third race belongs to another event, so a server
	 * that moved every race passes nothing either.
	 */
	@Test
	void movingTheDayMovesThatEventsRacesByTheSameNumberOfDays() throws Exception {
		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Trka drugi-2027")
				.withDay(ITS_DAY.plusDays(7))).getStatus()).isEqualTo(200);

		assertThat(daysOfRacesOn(acted))
				.as("the races did not travel with their event, or they were flattened onto one"
						+ " morning")
				.containsExactly("2027-06-09", "2027-06-10");

		assertThat(daysOfRacesOn(another))
				.as("another event's race moved too, so what moved was every race rather than"
						+ " this event's")
				.containsExactly("2027-09-03");
	}

	/**
	 * AND THE RESULTS TRAVEL WITH THE RACES, which nothing in the route says.
	 *
	 * <p>{@code result_race_fk} is {@code on update cascade} over {@code (race_id,
	 * race_date)}, so the database rewrites the day on every result the moment a race
	 * moves. Measured because the alternative is not a wrong day but a refused update: the
	 * reference would be violated and an administrator would meet a 500.
	 *
	 * <p>The result on the OTHER event's race is read too, and it is the half that makes
	 * this about the right rows: a cascade that moved every result would satisfy the first
	 * assertion on its own.
	 */
	@Test
	void theResultsTravelWithTheRacesTheyWereRunAt() throws Exception {
		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Trka drugi-2027")
				.withDay(ITS_DAY.plusDays(7))).getStatus()).isEqualTo(200);

		assertThat(dayOfResultOn("Duga"))
				.as("a result stayed on the morning its race no longer runs on")
				.isEqualTo("2027-06-09");

		assertThat(dayOfResultOn("Tudja"))
				.as("a result on another event's race moved as well")
				.isEqualTo("2027-09-03");
	}

	private String dayOfResultOn(String raceName) {
		return db.sql("select to_char(r.race_date, 'YYYY-MM-DD') from result r"
						+ " join race ra on ra.id = r.race_id where ra.name = ?")
				.param(raceName).query(String.class).single();
	}

	/**
	 * AN EDIT ONTO AN ADDRESS ANOTHER EVENT HOLDS IS REFUSED, AND AN EDIT THAT CHANGES
	 * NOTHING IS NOT.
	 *
	 * <p>Both halves, because they are one line apart in the code: the question asked is
	 * "does another row hold this address", and dropping the "another" makes every event
	 * impossible to save a second time. The fixture has three events, so the address being
	 * collided with belongs to a real third party rather than to the row being edited.
	 */
	@Test
	void anEditOntoATakenAddressIsRefusedAndOneThatChangesNothingIsNot() throws Exception {
		MockHttpServletResponse onto = change(acted, aForm().withPlace(aKnownTown())
				.withName("Treci").withDay(LocalDate.parse("2027-09-03")));

		assertThat(onto.getStatus())
				.as("an event was moved onto an address another event already answers at")
				.isEqualTo(409);
		assertThat(reasonIn(onto)).isEqualTo(EventWriteApi.THE_ADDRESS_IS_TAKEN);
		assertThat(slugOf(acted))
				.as("the edit was refused and the row changed anyway")
				.isEqualTo("drugi-2027");

		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Trka drugi-2027")
				.withDay(ITS_DAY)).getStatus())
				.as("an event could not be saved again at the address it already has")
				.isEqualTo(200);
	}

	// ----- PDL P10b: an event with a result already written may not cross the year ------

	/**
	 * A RESULT ALREADY WRITTEN REFUSES A MOVE THAT WOULD CARRY IT INTO ANOTHER YEAR.
	 *
	 * <p>Owner, 22.09.2026: „Ako događaj ima upisane rezultate a pomeraj datuma bi ih
	 * preveo u drugu godinu, portal odbija izmenu i kaže zašto." {@code acted}'s race
	 * „Duga" carries the fixture's only result on this event, and moving the whole event
	 * back into 2026 carries both its races - and that result - across 1 January with it.
	 */
	@Test
	void anEventWithAResultAlreadyWrittenIsRefusedAcrossTheYear() throws Exception {
		List<String> daysBefore = daysOfRacesOn(acted);

		MockHttpServletResponse answer = change(acted, aForm().withPlace(aKnownTown())
				.withName("Trka drugi-2027").withDay(LocalDate.parse("2026-12-25")));

		assertThat(answer.getStatus())
				.as("an event with a result already written carried that result into another year")
				.isEqualTo(409);
		assertThat(reasonIn(answer))
				.isEqualTo(EventWriteApi.THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR);
		assertThat(slugOf(acted))
				.as("the move was refused and the address changed anyway")
				.isEqualTo("drugi-2027");
		assertThat(daysOfRacesOn(acted))
				.as("the move was refused and the calendar changed anyway")
				.isEqualTo(daysBefore);
		assertThat(dayOfResultOn("Duga"))
				.as("the move was refused and the result's own day changed anyway")
				.isEqualTo(ITS_DAY.toString());
	}

	/**
	 * AND ONE WITH NO RESULT AT ALL MAY CROSS THE YEAR FREELY.
	 *
	 * <p>The other side of the same boundary: „Ne odbija se kad dogadjaj nema nijedan
	 * rezultat, ma koliko se pomerao." A fresh event with a single race and no result run
	 * at it yet is moved a full year back, which is exactly the move the case above
	 * refuses on {@code acted} - the only difference between the two is the result.
	 */
	@Test
	void anEventWithNoResultAtAllMayCrossTheYear() throws Exception {
		long freshEvent = event("bez-rezultata-2027", "2027-11-20", A_TOWN);
		race(freshEvent, "Prva", "2027-11-20");

		MockHttpServletResponse answer = change(freshEvent, aForm().withPlace(aKnownTown())
				.withName("Trka bez-rezultata-2027").withDay(LocalDate.parse("2026-11-20")));

		assertThat(answer.getStatus())
				.as("an event with no result at all was refused for crossing the year")
				.isEqualTo(200);
		assertThat(daysOfRacesOn(freshEvent)).containsExactly("2026-11-20");
	}

	/**
	 * AN EVENT WHOSE RACE IS COUNTED BY A LEAGUE MAY NOT BE CARRIED OUT OF THAT LEAGUE'S
	 * YEAR (V19), AND UNTIL 24.09.2026 THIS ROUTE ANSWERED THAT WITH A 500.
	 *
	 * <p><b>Found by review rather than by this file, and the sentence that should have
	 * stopped it stood in the class under test.</b> {@code EventWriteApi} said „Which
	 * leagues an event counts for is {@code league_event} (V14), which nothing writes
	 * today" - a table V20 had dropped, and a claim B86 had just made false by becoming the
	 * first writer of {@code league_race}. {@code RaceWriteApi} has refused this for one
	 * race since B40; this route and the schedule queue move races by the armful and asked
	 * nothing, so {@code league_race_race_fk} refused the update and the administrator met
	 * {@code Key (id, season)=(…) is still referenced} as a server fault.
	 *
	 * <p><b>THE EVENT CARRIES NO RESULT, AND THAT IS THE AXIS RATHER THAN CONVENIENCE.</b>
	 * PDL P10b refuses the same move for an event with a result written, so a case built on
	 * {@code acted} would be refused either way and could not say which guard answered. This
	 * one can only be refused by the league.
	 */
	@Test
	void anEventWhoseRaceCountsInALeagueMayNotBeCarriedIntoAnotherYear() throws Exception {
		long counted = event("ligaski-2027", "2027-11-20", A_TOWN);
		race(counted, "Ligaska", "2027-11-20");
		leagueCounting("liga-2027", 2027, raceCalled("Ligaska"));

		MockHttpServletResponse answer = change(counted, aForm().withPlace(aKnownTown())
				.withName("Trka ligaski-2027").withDay(LocalDate.parse("2028-11-20")));

		assertThat(answer.getStatus())
				.as("a race counted by a league of 2027 was carried into 2028 and nothing refused"
						+ " it, which the database answers with a fault rather than a sentence")
				.isEqualTo(409);
		assertThat(reasonIn(answer))
				.isEqualTo(EventWriteApi.THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON);
		assertThat(daysOfRacesOn(counted))
				.as("the move was refused and the calendar changed anyway")
				.containsExactly("2027-11-20");
		assertThat(db.sql("select count(*) from league_race").query(Long.class).single())
				.as("the refusal took the race out of its league instead of leaving it alone")
				.isEqualTo(1);
	}

	/**
	 * THE GUARD ASKS THE DAY OF EACH RACE, NOT THE DAY OF THE EVENT.
	 *
	 * <p>The two cases around this one build an event with ONE race on the same day as the event, so
	 * the event's column and the race's own day are one value and a guard that read the column would
	 * pass them (measured 06.11.2026: {@code ra.date} replaced by the event's {@code date}, every case
	 * of the file green). Here the event stands on 30 December 2027 and the race a league counts on the
	 * 31st, so a shift of one day leaves the event inside 2027 and carries the counted race into 2028.
	 * It is refused, and the race that counts nowhere (30 December) does not decide it.
	 */
	@Test
	void theRaceAnEventCarriesOutOfItsLeaguesYearDecidesNotTheDayOfTheEventItself() throws Exception {
		long counted = event("ligaski-dvodnevni-2027", "2027-12-30", A_TOWN);
		race(counted, "Prva", "2027-12-30");
		race(counted, "Ligaska druga", "2027-12-31");
		leagueCounting("liga-2027", 2027, raceCalled("Ligaska druga"));

		MockHttpServletResponse answer = change(counted, aForm().withPlace(aKnownTown())
				.withName("Trka ligaski-dvodnevni-2027").withDay(LocalDate.parse("2027-12-31")));

		assertThat(answer.getStatus())
				.as("the event stayed inside 2027 and the race its league counts crossed into 2028,"
						+ " and nothing refused it")
				.isEqualTo(409);
		assertThat(reasonIn(answer))
				.isEqualTo(EventWriteApi.THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON);
		assertThat(daysOfRacesOn(counted)).containsExactly("2027-12-30", "2027-12-31");
	}

	/**
	 * THE LAST RACE OF THE EVENT DOES NOT DECIDE EITHER: THE RACE A LEAGUE COUNTS DOES.
	 *
	 * <p>The case above has the counted race as the LAST race of the event, so a guard that read the last
	 * day of the event (the largest {@code race.date}) instead of the day of each counted race agrees with
	 * the right one on it (measured on review: {@code max(r2.date)} in place of {@code ra.date}, 54 cases
	 * passing). Here it is the other way round: the league counts the first race of 30 December and the
	 * race counted nowhere stands on the 31st. A move of one day carries the last race into 2028 and the
	 * counted one to the 31st of 2027, so it must go through.
	 */
	@Test
	void theLastRaceOfAnEventThatCountsNowhereDoesNotRefuseAMoveTheCountedRaceSurvives() throws Exception {
		long counted = event("ligaska-prva-2027", "2027-12-30", A_TOWN);
		race(counted, "Ligaska prva", "2027-12-30");
		race(counted, "Neligaska druga", "2027-12-31");
		leagueCounting("liga-2027", 2027, raceCalled("Ligaska prva"));

		MockHttpServletResponse answer = change(counted, aForm().withPlace(aKnownTown())
				.withName("Trka ligaska-prva-2027").withDay(LocalDate.parse("2027-12-31")));

		assertThat(answer.getStatus())
				.as("the race nobody counts crossed into 2028 and the guard refused for it, though the race a"
						+ " league counts stayed inside 2027")
				.isEqualTo(200);
		assertThat(daysOfRacesOn(counted)).containsExactly("2027-12-31", "2028-01-01");
	}

	/**
	 * AND THE SAME EVENT MOVES FREELY INSIDE THE LEAGUE'S OWN YEAR.
	 *
	 * <p>The other side of the boundary, and the half that says the guard asks about the
	 * YEAR rather than about the league at all: the identical event, the identical league
	 * row, a move of nine months, and it goes through. Without this, a guard that refused
	 * every event counted by any league would pass the case above.
	 */
	@Test
	void anEventCountedByALeagueMovesFreelyInsideThatLeaguesYear() throws Exception {
		long counted = event("ligaski-2027", "2027-11-20", A_TOWN);
		race(counted, "Ligaska", "2027-11-20");
		leagueCounting("liga-2027", 2027, raceCalled("Ligaska"));

		MockHttpServletResponse answer = change(counted, aForm().withPlace(aKnownTown())
				.withName("Trka ligaski-2027").withDay(LocalDate.parse("2027-02-20")));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(daysOfRacesOn(counted)).containsExactly("2027-02-20");
	}

	/**
	 * AND ONE THAT STAYS INSIDE ITS YEAR IS NEVER REFUSED, NO MATTER HOW FAR IT MOVES.
	 *
	 * <p>„Ne odbija se kad pomeraj ostaje unutar iste godine, ma koliko bio velik." Moves
	 * {@code acted} - the same event the first case above refuses - by five months, all
	 * of it inside 2027, and it is not refused despite „Duga" carrying a result.
	 */
	@Test
	void anEventWithAResultMovedFarButInsideItsYearIsNotRefused() throws Exception {
		MockHttpServletResponse answer = change(acted, aForm().withPlace(aKnownTown())
				.withName("Trka drugi-2027").withDay(LocalDate.parse("2027-01-02")));

		assertThat(answer.getStatus())
				.as("a move that stayed inside 2027 was refused for crossing a year")
				.isEqualTo(200);
		assertThat(dayOfResultOn("Duga")).isEqualTo("2027-01-02");
	}

	/**
	 * THE MULTI-DAY CASE: A SHIFT THAT CARRIES ONLY THE LATER RACE ACROSS THE YEAR IS
	 * REFUSED WHEN THE RESULT SITS ON THAT RACE.
	 *
	 * <p>„Trke mogu biti na dva dana, i pomeraj koji jednu trku prevodi preko godine a
	 * drugu ne mora da se odbije." Two races ten days apart, so a plain five-day shift
	 * carries the later one across 1 January and leaves the earlier one on the near side
	 * of it - a server that asked only about the event's own day, „Rana", would not see
	 * this at all.
	 */
	@Test
	void aWeekendEventIsRefusedWhenTheCrossingRaceCarriesTheResult() throws Exception {
		long weekend = event("vikend-2026", "2026-12-20", A_TOWN);
		race(weekend, "Rana", "2026-12-20");
		race(weekend, "Kasna", "2026-12-30");

		long runner = db.sql("select id from competitor where member_number = ?")
				.param("000901").query(Long.class).single();
		result(runner, raceCalled("Kasna"));

		MockHttpServletResponse answer = change(weekend, aForm().withPlace(aKnownTown())
				.withName("Trka vikend-2026").withDay(LocalDate.parse("2026-12-25")));

		assertThat(answer.getStatus())
				.as("the later race, carrying the result, crossed into 2027 and was not refused")
				.isEqualTo(409);
		assertThat(reasonIn(answer))
				.isEqualTo(EventWriteApi.THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR);
		assertThat(daysOfRacesOn(weekend))
				.as("the move was refused and the calendar changed anyway")
				.containsExactly("2026-12-20", "2026-12-30");
	}

	/**
	 * AND THE SAME SHAPE MOVES FREELY WHEN THE CROSSING RACE CARRIES NO RESULT, EVEN
	 * THOUGH THE EVENT CARRIES ONE ELSEWHERE.
	 *
	 * <p><b>This is the case that tells the two possible readings of P10b apart.</b> The
	 * event overall DOES carry a result - on „Rana", the race that stays inside 2026 - so
	 * a check asking only "does this event have a result anywhere" would refuse this move.
	 * The race that actually crosses, „Kasna", carries none, and a result moves exactly
	 * when the race under it does (P10b's own „ih" points at the results, not the event),
	 * so this must be allowed.
	 */
	@Test
	void aWeekendEventMovesFreelyWhenTheCrossingRaceCarriesNoResult() throws Exception {
		long weekend = event("vikend-2026b", "2026-12-20", A_TOWN);
		race(weekend, "Rana", "2026-12-20");
		race(weekend, "Kasna", "2026-12-30");

		long runner = db.sql("select id from competitor where member_number = ?")
				.param("000901").query(Long.class).single();
		result(runner, raceCalled("Rana"));

		MockHttpServletResponse answer = change(weekend, aForm().withPlace(aKnownTown())
				.withName("Trka vikend-2026b").withDay(LocalDate.parse("2026-12-25")));

		assertThat(answer.getStatus())
				.as("a result elsewhere on the event refused a race that carries none of its own")
				.isEqualTo(200);
		assertThat(daysOfRacesOn(weekend))
				.containsExactly("2026-12-25", "2027-01-04");
	}

	/**
	 * DELETING AN EVENT TAKES ITS RACES AND LEAVES EVERY OTHER EVENT'S ALONE.
	 *
	 * <p><b>The cascade itself is measured against the schema</b>, in
	 * {@code CompetitorEventRaceAndResultTest}, and is not repeated here. What this asks is
	 * the route's own sentence: that it deleted the event it was given. The fixture has
	 * three, and the one deleted is not the first written, so a statement deleting the
	 * lowest key or every row answers differently.
	 */
	@Test
	void deletingAnEventTakesItsOwnRacesAndNobodyElses() throws Exception {
		assertThat(remove(acted).getStatus()).isEqualTo(204);

		assertThat(daysOfRacesOn(acted))
				.as("the races of a deleted event outlived it")
				.isEmpty();

		assertThat(daysOfRacesOn(another))
				.as("deleting one event took another event's races with it")
				.containsExactly("2027-09-03");

		assertThat(howManyEvents())
				.as("deleting one event took more than one event")
				.isEqualTo(2);
	}

	/**
	 * AND NOBODY IS TOLD THAT A RESULT DISAPPEARED WITH IT.
	 *
	 * <p>Owner, 11.08.2026, asked outright whether a member hears about it, answering in
	 * one word: „Ne." The inbox is read before and after so the assertion is about this
	 * delete rather than about an inbox that happens to be empty.
	 */
	@Test
	void nobodyIsToldWhenAResultDisappearsWithTheEvent() throws Exception {
		long before = db.sql("select count(*) from message").query(Long.class).single();

		assertThat(remove(acted).getStatus()).isEqualTo(204);

		assertThat(db.sql("select count(*) from message").query(Long.class).single())
				.as("deleting an event wrote somebody a message, which the owner refused")
				.isEqualTo(before);
	}

	/**
	 * AN EVENT THAT IS NOT THERE READS EXACTLY LIKE ONE SOMEBODY MAY NOT TOUCH.
	 *
	 * <p>Both routes that take a key, because the lookup is written once in each. 404 and
	 * no body is the same answer {@code RightsAtTheDoor} gives a refused moderator, which
	 * is ADL A8 applied to a row: a body of any kind is something an address that does not
	 * exist would not have.
	 */
	@Test
	void changingOrDeletingSomethingThatIsNotThereSaysNothingAboutIt() throws Exception {
		MockHttpServletResponse changed = change(-1, aForm().withPlace(aKnownTown()));

		assertThat(changed.getStatus()).isEqualTo(404);
		assertThat(changed.getContentAsString())
				.as("a key that is not there was answered with a reason, which is a sentence about"
						+ " something that does not exist")
				.isEmpty();

		MockHttpServletResponse removed = remove(-1);

		assertThat(removed.getStatus()).isEqualTo(404);
		assertThat(removed.getContentAsString()).isEmpty();
	}

	/**
	 * AND A MODERATOR WITHOUT THE TICK IS REFUSED HERE AS EVERYWHERE ELSE.
	 *
	 * <p>Defence in depth: {@code RightsAtTheDoorTest} asks this of every guarded route and
	 * by each route's own method. The moderator used here holds a tick, just not this one,
	 * so "holds any right" and "holds THIS right" give different answers.
	 */
	@Test
	void aModeratorHoldingAnotherTickIsRefused() throws Exception {
		long before = howManyEvents();

		MockHttpServletResponse answer = add(aForm().withPlace(aKnownTown()), anotherSession);

		assertThat(answer.getStatus())
				.as("a moderator without entity:events wrote an event")
				.isEqualTo(404);
		assertThat(howManyEvents()).isEqualTo(before);
	}

	// ----- the unscored race (PDL, 14.11.2026) -------------------------------------------------

	/**
	 * AN EVENT CARRYING A RESULT DOES NOT CHANGE BETWEEN A SCORED AND AN UNSCORED RACE, IN EITHER DIRECTION,
	 * and nothing about it is written. PDL, 14.11.2026, second round of questions about the plan, (6): „Vrsta
	 * događaja koji ima ijedan rezultat ne može da se promeni između Bodovane i Nebodovane trke dok rezultati
	 * stoje", and the record measured beside it that the server must hold it. {@code acted} carries one
	 * result, at „Duga", and its other race carries none.
	 */
	@ParameterizedTest
	@CsvSource({"race, unscored", "unscored, race"})
	void anEventCarryingAResultDoesNotChangeBetweenAScoredAndAnUnscoredRace(String from, String to)
			throws Exception {
		db.sql("update btl_event set kind = ? where id = ?").params(from, acted).update();

		MockHttpServletResponse answer = change(acted, theSameEventAs(to));

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(reasonIn(answer)).isEqualTo(EventWriteApi.A_KIND_WITH_RESULTS_DOES_NOT_CHANGE);
		assertThat(kindOfTheEvent(acted)).as("the change was refused and the kind changed anyway").isEqualTo(from);
	}

	/**
	 * AND WITHOUT A RESULT IT CHANGES FREELY, in either direction: the only difference is the result. The
	 * other event of the fixture still carries its result, and its race counts in a league, so a question
	 * asked of any event but this one is answered here as a refusal.
	 */
	@ParameterizedTest
	@CsvSource({"race, unscored", "unscored, race"})
	void anEventWithNoResultChangesBetweenAScoredAndAnUnscoredRace(String from, String to) throws Exception {
		db.sql("delete from result where race_id in (select id from race where event_id = ?)").param(acted)
				.update();
		leagueCounting("liga-2027", 2027, raceCalled("Tudja"));
		db.sql("update btl_event set kind = ? where id = ?").params(from, acted).update();

		assertThat(change(acted, theSameEventAs(to)).getStatus()).isEqualTo(200);
		assertThat(kindOfTheEvent(acted)).isEqualTo(to);
	}

	/**
	 * AND A MOVE INTO A TRAINING OR A GATHERING IS NOT THIS CHANGE, whatever the results: PDL, 14.11.2026,
	 * „Prelazak u Trening ili Skup se ovim ne menja", and the races go with the question the screen asks (PDL
	 * 07.11.2026, PR 724), which is not this route's.
	 */
	@ParameterizedTest
	@CsvSource({"race, training", "race, gathering", "unscored, training", "unscored, gathering"})
	void aMoveIntoATrainingOrAGatheringIsNotRefusedForTheResults(String from, String to) throws Exception {
		db.sql("update btl_event set kind = ? where id = ?").params(from, acted).update();

		assertThat(change(acted, theSameEventAs(to)).getStatus()).isEqualTo(200);
		assertThat(kindOfTheEvent(acted)).isEqualTo(to);
	}

	/**
	 * AN EVENT BECOMING AN UNSCORED RACE TAKES EVERY ONE OF ITS RACES OUT OF EVERY LEAGUE THAT COUNTS THEM, AND
	 * NOTHING ELSE OUT OF ANYTHING. PDL, 09.12.2026, the owner choosing between the outcomes offered: „Događaj
	 * koji postaje nebodovana trka: izmena prolazi bez prepreke, a njegove trke same izlaze iz lige”. Until then
	 * this route refused the change with {@code anUnscoredRaceIsNotInALeague}.
	 *
	 * <p><b>The axes, each with a second source the route could read by mistake.</b> Both races of the event
	 * count, so a deletion of only one of them shows; „Kratka” counts in two leagues, so a deletion out of only
	 * one shows; „Tudja” of the third event counts in the SAME league as both of ours and in a third league of its
	 * own, so a deletion by league instead of by race, or by the wrong event, shows. The event acted on is the
	 * second one written, so the lowest key is not its own.
	 */
	@Test
	void anEventBecomingAnUnscoredRaceTakesItsRacesOutOfEveryLeagueAndNothingElse() throws Exception {
		db.sql("delete from result where race_id in (select id from race where event_id = ?)").param(acted)
				.update();
		long first = league("liga-a-2027");
		long second = league("liga-b-2027");
		long third = league("liga-c-2027");
		counting(first, raceCalled("Duga"));
		counting(first, raceCalled("Kratka"));
		counting(first, raceCalled("Tudja"));
		counting(second, raceCalled("Kratka"));
		counting(third, raceCalled("Tudja"));

		MockHttpServletResponse answer = change(acted, theSameEventAs("unscored"));

		assertThat(answer.getStatus())
				.as("an event whose races count in a league could not become an unscored race")
				.isEqualTo(200);
		assertThat(kindOfTheEvent(acted)).isEqualTo("unscored");
		assertThat(whatTheLeaguesCount())
				.as("the races of the event stayed in a league, or a race of another event left one")
				.containsExactly("liga-a-2027 Tudja", "liga-c-2027 Tudja");
	}

	/**
	 * AND NOT IN TWO STEPS THROUGH A TRAINING OR A GATHERING EITHER (review of PR 729, measured with these
	 * three sequences): the move into the training is free, and the way back into either race is refused while
	 * the result stands, so a scored result never becomes an unscored one and an unscored one never becomes
	 * scored. The rule the owner set has to hold whichever way the server is walked: „zabranu
	 * bodovana/nebodovana mora da drži server, ne samo ekran" (PDL, 14.11.2026).
	 */
	@ParameterizedTest
	@CsvSource({"race, training, unscored", "race, gathering, unscored", "unscored, training, race",
			"unscored, gathering, race"})
	void aResultDoesNotCrossBetweenAScoredAndAnUnscoredRaceThroughATrainingOrAGathering(String from, String via,
			String to) throws Exception {
		db.sql("update btl_event set kind = ? where id = ?").params(from, acted).update();

		assertThat(change(acted, theSameEventAs(via)).getStatus()).isEqualTo(200);

		MockHttpServletResponse answer = change(acted, theSameEventAs(to));

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(reasonIn(answer)).isEqualTo(EventWriteApi.A_KIND_WITH_RESULTS_DOES_NOT_CHANGE);
		assertThat(kindOfTheEvent(acted)).isEqualTo(via);
	}

	/**
	 * AND THE SAME WHEN THE WAY IN IS THROUGH A TRAINING OR A GATHERING: the move into either leaves the races
	 * where they are (a training holds no race, and the screen deletes them afterwards, PR 724), and the move
	 * from either into an unscored race takes them out. Asked on the way in from any kind, as the result's
	 * refusal is ({@code WhatAnEventCarries.entersAKindThatHoldsRaces}).
	 */
	@ParameterizedTest
	@CsvSource({"training", "gathering"})
	void throughATrainingOrAGatheringTheRacesLeaveOnTheWayIntoAnUnscoredRace(String via) throws Exception {
		db.sql("delete from result where race_id in (select id from race where event_id = ?)").param(acted)
				.update();
		long counts = league("liga-a-2027");
		counting(counts, raceCalled("Kratka"));
		counting(counts, raceCalled("Tudja"));

		assertThat(change(acted, theSameEventAs(via)).getStatus()).isEqualTo(200);
		assertThat(whatTheLeaguesCount())
				.as("a move into a " + via + " took a race out of its league")
				.containsExactly("liga-a-2027 Kratka", "liga-a-2027 Tudja");

		assertThat(change(acted, theSameEventAs("unscored")).getStatus()).isEqualTo(200);
		assertThat(kindOfTheEvent(acted)).isEqualTo("unscored");
		assertThat(whatTheLeaguesCount())
				.as("the event became an unscored race through a " + via + " and its race stayed in the league")
				.containsExactly("liga-a-2027 Tudja");
	}

	/**
	 * EVERY OTHER CHANGE LEAVES THE LEAGUES AS THEY ARE. PDL, 09.12.2026: „Sve ostale izmene trke u ligi (ime,
	 * vreme, dužina, datum unutar godine), i posle održavanja trke, već prolaze”, and nothing in them takes a race
	 * out. A new name, a day moved inside the year, a move into a training, and the way back into a scored race,
	 * which enters a kind holding races as an unscored race does, so it is the one a deletion asked of the wrong
	 * kind would meet.
	 */
	@Test
	void everyOtherChangeLeavesTheLeaguesAsTheyAre() throws Exception {
		db.sql("delete from result where race_id in (select id from race where event_id = ?)").param(acted)
				.update();
		long counts = league("liga-a-2027");
		counting(counts, raceCalled("Duga"));
		counting(counts, raceCalled("Kratka"));
		List<String> before = whatTheLeaguesCount();

		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Nova drugi").withDay(ITS_DAY))
				.getStatus()).isEqualTo(200);
		assertThat(whatTheLeaguesCount()).as("a new name took a race out of its league").isEqualTo(before);

		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Nova drugi")
				.withDay(ITS_DAY.plusDays(30))).getStatus()).isEqualTo(200);
		assertThat(whatTheLeaguesCount()).as("a day moved inside the year took a race out of its league")
				.isEqualTo(before);

		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Nova drugi")
				.withDay(ITS_DAY.plusDays(30)).withKind("training")).getStatus()).isEqualTo(200);
		assertThat(change(acted, aForm().withPlace(aKnownTown()).withName("Nova drugi")
				.withDay(ITS_DAY.plusDays(30)).withKind("race")).getStatus()).isEqualTo(200);
		assertThat(kindOfTheEvent(acted)).isEqualTo("race");
		assertThat(whatTheLeaguesCount())
				.as("the way back into a scored race took a race out of its league")
				.isEqualTo(before);
	}

	/**
	 * A FROZEN SEASON'S TABLE IS NOT WORKED OUT AGAIN. PDL, 03.10.2026: „Trka sme da se izbaci i iz zamrznute
	 * lige, ali se zamrznuta tabela ne preračunava”, and 09.12.2026 says it of this change in as many words
	 * („zamrznuta tabela se ne preračunava”). The frozen table is what the freeze wrote into its own tables; the
	 * rows below stand for one, with a column drawn for THIS event, which is the row a recount would drop first.
	 * Whether the season has frozen by the clock is not asked by this route, so the snapshot is the whole axis.
	 */
	@Test
	void aFrozenTableStaysAsItWasWhenItsRaceLeavesTheLeague() throws Exception {
		db.sql("delete from result where race_id in (select id from race where event_id = ?)").param(acted)
				.update();
		long counts = league("liga-a-2027");
		counting(counts, raceCalled("Kratka"));
		long runner = db.sql("select id from competitor where member_number = '000901'").query(Long.class)
				.single();
		long standing = db.sql("insert into season_league_standing (season, league_id, league_name, position,"
						+ " competitor_id, who, gender, points) values (2027, ?, 'Liga liga-a-2027', 1, ?,"
						+ " 'Probni Trkac', 'M', 12.34) returning id")
				.params(counts, runner).query(Long.class).single();
		long column = db.sql("insert into season_league_column (season, league_id, position, event_id, date, name)"
						+ " values (2027, ?, 1, ?, date '" + ITS_DAY + "', 'Trka drugi-2027') returning id")
				.params(counts, acted).query(Long.class).single();
		db.sql("insert into season_league_cell (season_league_standing_id, season_league_column_id, points)"
						+ " values (?, ?, 12.34)")
				.params(standing, column).update();
		List<String> frozen = theFrozenTable();

		assertThat(change(acted, theSameEventAs("unscored")).getStatus()).isEqualTo(200);

		assertThat(whatTheLeaguesCount()).as("the race stayed in a league whose season has frozen").isEmpty();
		assertThat(frozen).hasSize(3);
		assertThat(theFrozenTable()).as("the frozen table was worked out again").isEqualTo(frozen);
	}

	/**
	 * A REFUSED CHANGE TAKES NOTHING OUT. A refusal is answered and not thrown, so the transaction around it
	 * commits whatever was written before it; the deletion has to come after every refusal. Two of them are
	 * asked after the change of kind: the address another event holds, and the day carried into another year
	 * while a race counts in a league, which stays refused also when the event becomes an unscored race in the
	 * same save (PDL, 10.12.2026, derived from (1) of 09.12.2026, „ostaje odbijanje”). One case each, so that a
	 * deletion moved above only one of the two refusals is met by its own case.
	 */
	@ParameterizedTest
	@CsvSource({"Treci, 2027-09-03, theAddressIsTaken",
			"Trka drugi-2027, 2028-06-02, theRaceCountsInALeagueOfItsSeason"})
	void aRefusedChangeIntoAnUnscoredRaceTakesNothingOut(String name, LocalDate day, String reason)
			throws Exception {
		db.sql("delete from result where race_id in (select id from race where event_id = ?)").param(acted)
				.update();
		long counts = league("liga-a-2027");
		counting(counts, raceCalled("Duga"));
		counting(counts, raceCalled("Kratka"));
		List<String> before = whatTheLeaguesCount();

		MockHttpServletResponse answer = change(acted, aForm().withPlace(aKnownTown()).withName(name).withDay(day)
				.withKind("unscored"));

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(reasonIn(answer)).isEqualTo(reason);
		assertThat(whatTheLeaguesCount()).as("a change refused with " + reason + " took the races out")
				.isEqualTo(before);
		assertThat(kindOfTheEvent(acted)).isEqualTo("race");
	}

	/**
	 * AND AN EVENT CARRYING A RESULT STILL DOES NOT CHANGE ITS KIND, so its races stay where they are. PDL,
	 * 14.11.2026 (6), „Vrsta događaja koji ima ijedan rezultat ne može da se promeni između Bodovane i
	 * Nebodovane trke dok rezultati stoje”, which the owner kept on 10.12.2026.
	 */
	@Test
	void anEventCarryingAResultKeepsItsKindAndItsLeagues() throws Exception {
		long counts = league("liga-a-2027");
		counting(counts, raceCalled("Duga"));

		MockHttpServletResponse answer = change(acted, theSameEventAs("unscored"));

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(reasonIn(answer)).isEqualTo(EventWriteApi.A_KIND_WITH_RESULTS_DOES_NOT_CHANGE);
		assertThat(whatTheLeaguesCount()).containsExactly("liga-a-2027 Duga");
	}

	/** A league of 2027, the season of every race of the fixture, counting nothing yet. */
	private long league(String slug) {
		return db.sql("insert into league (slug, name, season, rules, prizes) values (?, ?, 2027, '', '')"
						+ " returning id")
				.params(slug, "Liga " + slug).query(Long.class).single();
	}

	/** That league counting that race, with the season written from the league as V19 requires. */
	private void counting(long league, long race) {
		db.sql("insert into league_race (league_id, season, race_id) select id, season, ? from league where id = ?")
				.params(race, league).update();
	}

	/** Every pair of {@code league_race} as „league race”, in order. */
	private List<String> whatTheLeaguesCount() {
		return db.sql("select l.slug || ' ' || r.name from league_race lr join league l on l.id = lr.league_id"
						+ " join race r on r.id = lr.race_id order by 1")
				.query(String.class).list();
	}

	/** Every row of the three frozen tables of a league, as text, in order. */
	private List<String> theFrozenTable() {
		return db.sql("select 'standing ' || s::text from season_league_standing s"
						+ " union all select 'column ' || c::text from season_league_column c"
						+ " union all select 'cell ' || x::text from season_league_cell x order by 1")
				.query(String.class).list();
	}

	/**
	 * AND THE SCREEN'S OWN ROAD OF 07.11.2026 STILL WORKS (PR 724): the event is saved as a training or a
	 * gathering while its races carry a result, and the race with the result is deleted afterwards; once the
	 * result is gone the event goes back to a race like any other.
	 */
	@ParameterizedTest
	@CsvSource({"training", "gathering"})
	void theScreensRoadSavesTheEventFirstAndDeletesItsRacesAfterwards(String via) throws Exception {
		assertThat(change(acted, theSameEventAs(via)).getStatus()).isEqualTo(200);
		assertThat(http.perform(delete("/api/races/" + raceCalled("Duga")).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, session)))
				.andReturn().getResponse().getStatus()).isEqualTo(204);

		assertThat(change(acted, theSameEventAs("race")).getStatus()).isEqualTo(200);
		assertThat(kindOfTheEvent(acted)).isEqualTo("race");
	}

	/** {@code acted} as it stands, of the kind asked: its own name and day, so nothing else moves. */
	private Form theSameEventAs(String kind) {
		return aForm().withPlace(aKnownTown()).withName("Trka drugi-2027").withDay(ITS_DAY).withKind(kind);
	}

	private String kindOfTheEvent(long event) {
		return db.sql("select kind from btl_event where id = ?").param(event).query(String.class).single();
	}

	/**
	 * A COPY REMEMBERS WHICH EVENT IT CAME OUT OF, and the event it names is neither the first nor the last written.
	 *
	 * <p>Owner, PDL 11.08.2026, „Kopiranje povezuje izdanja": „Kad kopiram događaj za narednu godinu, među njima
	 * treba da se napravi takva relacija da se povuku na novi događaj i svi komentari iz prethodnih izdanja." Read
	 * back off the row and off the answer the comments are walked by ({@code /api/events}), and then off the
	 * editions, which is the other reader of the same link.
	 */
	@Test
	void aCopyIsTiedToTheEventItWasCopiedFrom() throws Exception {
		MockHttpServletResponse answer = addCopyOf(acted);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(copiedFromOf(writtenId(answer))).isEqualTo(acted);

		JsonNode calendar = new ObjectMapper().readTree(
				http.perform(get("/api/events")).andReturn().getResponse().getContentAsString());
		assertThat(StreamSupport.stream(calendar.spliterator(), false)
				.filter(one -> one.path("slug").asString().equals("novi-maraton-2028"))
				.map(one -> one.path("copiedFrom").asLong()))
				.containsExactly(acted);

		JsonNode editions = new ObjectMapper().readTree(
				http.perform(get("/api/events/novi-maraton-2028/editions")).andReturn().getResponse()
						.getContentAsString());
		assertThat(StreamSupport.stream(editions.spliterator(), false).map(one -> one.path("slug").asString()))
				.containsExactly("drugi-2027", "novi-maraton-2028");
	}

	@Test
	void anEventNobodyCopiedIsTiedToNone() throws Exception {
		assertThat(copiedFromOf(writtenId(add(aForm().withPlace(aKnownTown()), session)))).isNull();
	}

	/** The form of a copy stands open while somebody deletes the event it was copied from. */
	@Test
	void aCopyOfAnEventDeletedMeanwhileIsWrittenAndTiedToNone() throws Exception {
		assertThat(remove(acted).getStatus()).isEqualTo(204);

		MockHttpServletResponse answer = addCopyOf(acted);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(copiedFromOf(writtenId(answer))).isNull();
	}

	/**
	 * CHANGING A COPY IS NOT COPYING IT AGAIN: the tie stands when the form does not mention it, which is what the
	 * portal's own form sends, and when a request names another event.
	 */
	@Test
	void anEditLeavesTheTieToTheEarlierEditionAsItStands() throws Exception {
		db.sql("update btl_event set copied_from = ? where id = ?").params(another, acted).update();

		assertThat(change(acted, aForm().withPlace(aKnownTown()).withDay(ITS_DAY)).getStatus()).isEqualTo(200);
		assertThat(copiedFromOf(acted)).isEqualTo(another);

		long third = event("cetvrti-2027", "2027-10-10", A_TOWN);
		MockHttpServletResponse answer = http.perform(put("/api/events/" + acted).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, session)).contentType(MediaType.APPLICATION_JSON)
				.content(aCopyOf(third, ITS_DAY))).andReturn().getResponse();

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(copiedFromOf(acted)).isEqualTo(another);
	}

	/* ---- AN EVENT NOBODY COPIED AND THE OTHER EDITIONS OF ITS RACE (PDL, 26.12.2026, „Da, sam"). ------------ */

	private static final String A_SERIES = "Jarkovačka staza";

	/** An event of the series with no races, in the town of that rank. */
	private long edition(String name, String day, int rank, String kind, Long after) {
		return db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link,"
						+ " copied_from) values ('izdanje-' || nextval('btl_event_id_seq'), ?, cast(? as date),"
						+ " (select id from place where rank = ?), ?, false, '', '', ?) returning id")
				.params(name, day, rank, kind, after).query(Long.class).single();
	}

	private long edition(String day, Long after) {
		return edition(A_SERIES, day, 1, "race", after);
	}

	/** The event of 2028 as the form of the administration sends it: the town typed, with its country, and no source. */
	private Form theSeriesOf2028() {
		return aForm().withName(A_SERIES).withTypedTown(
				db.sql("select name from place where rank = 1").query(String.class).single(),
				db.sql("select country.code from place join country on country.id = place.country_id"
						+ " where place.rank = 1").query(String.class).single());
	}

	/** Every event and what it was copied from. */
	private List<String> everyLink() {
		return db.sql("select id || '<' || coalesce(copied_from::text, '') from btl_event order by id")
				.query(String.class).list();
	}

	/**
	 * The event is entered before any race of it is, and so are the two it joins: it is tied all the same, and its page
	 * serves the whole line.
	 */
	@Test
	void anEventEnteredByHandFollowsTheLatestEditionOfItsNameAndTown() throws Exception {
		long first = edition("2025-04-01", null);
		long second = edition("JARKOVACKA  STAZA", "2026-04-01", 1, "unscored", first);

		edition(A_SERIES, "2027-04-01", 2, "race", null);
		edition("Druga staza", "2027-04-02", 1, "race", null);
		edition(A_SERIES, "2027-04-03", 1, "training", null);
		List<String> before = everyLink();

		MockHttpServletResponse answer = add(theSeriesOf2028(), session);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(everyLink()).containsExactlyElementsOf(
				Stream.concat(before.stream(), Stream.of(writtenId(answer) + "<" + second)).toList());

		JsonNode editions = new ObjectMapper().readTree(
				http.perform(get("/api/events/" + writtenSlug(answer) + "/editions")).andReturn().getResponse()
						.getContentAsString());
		assertThat(StreamSupport.stream(editions.spliterator(), false).map(one -> one.path("id").asLong()))
				.containsExactly(first, second, writtenId(answer));
	}

	@Test
	void anEventEnteredByHandGoesBetweenTheEditionBeforeItAndTheOneAfter() throws Exception {
		long first = edition("2026-04-01", null);
		long later = edition("2030-04-01", first);

		long made = writtenId(add(theSeriesOf2028(), session));

		assertThat(copiedFromOf(made)).isEqualTo(first);
		assertThat(copiedFromOf(later)).isEqualTo(made);
		assertThat(copiedFromOf(first)).isNull();
	}

	/** An unscored race is a race here; a training and a gathering are editions of none, whatever they are called. */
	@ParameterizedTest
	@CsvSource({"race,true", "unscored,true", "training,false", "gathering,false"})
	void onlyAnEventThatHoldsRacesIsTied(String kind, boolean tied) throws Exception {
		long earlier = edition("2027-04-01", null);

		long made = writtenId(add(theSeriesOf2028().withKind(kind), session));

		assertThat(copiedFromOf(made)).isEqualTo(tied ? earlier : null);
	}

	/** Where more than one answer fits, or none does, no link of the calendar moves. */
	@ParameterizedTest
	@ValueSource(strings = {"two lines", "an edition of the same year", "a renamed neighbour that moved"})
	void anEventEnteredByHandIsLeftAloneWhereTheRuleDoesNotKnow(String calendar) throws Exception {
		switch (calendar) {
			case "two lines" -> {
				edition("2026-04-01", null);
				edition("2027-04-01", null);
			}
			case "an edition of the same year" -> edition("2028-02-01", edition("2027-04-01", null));
			case "a renamed neighbour that moved" ->
					edition("Nova staza", "2027-04-01", 2, "race", edition("2026-04-01", null));
			default -> throw new IllegalArgumentException(calendar);
		}

		List<String> before = everyLink();
		long made = writtenId(add(theSeriesOf2028(), session));

		assertThat(everyLink()).containsExactlyElementsOf(
				Stream.concat(before.stream(), Stream.of(made + "<")).toList());
	}

	/**
	 * A COPY KEEPS THE EDITION IT NAMES, although another line stands under its name and in its town, and that line is not
	 * touched. A copy whose source was deleted while the form stood open names nothing any more, and goes into that line.
	 */
	@Test
	void aCopyIsTiedToItsSourceAndNeverToTheLineOfItsName() throws Exception {
		edition("Novi maraton", "2027-04-01", 1, "race", null);
		edition("Novi maraton", "2030-04-01", 1, "race", null);
		db.sql("update btl_event set copied_from = (select id from btl_event where name = 'Novi maraton' and date ="
				+ " date '2027-04-01') where name = 'Novi maraton' and date = date '2030-04-01'").update();
		List<String> before = everyLink();

		long made = writtenId(addCopyOf(another));

		assertThat(everyLink()).containsExactlyElementsOf(
				Stream.concat(before.stream(), Stream.of(made + "<" + another)).toList());

		assertThat(remove(made).getStatus()).isEqualTo(204);
		assertThat(remove(another).getStatus()).isEqualTo(204);

		assertThat(copiedFromOf(writtenId(addCopyOf(another)))).isEqualTo(
				db.sql("select id from btl_event where name = 'Novi maraton' and date = date '2027-04-01'")
						.query(Long.class).single());
	}

	/* ---- AN EVENT ENTERED WRONG AND PUT RIGHT BY AN EDIT (review of PR 1058, S1 and N1). ------------------ */

	/**
	 * A MISTYPED TOWN, NAME OR KIND PUT RIGHT TIES THE EVENT as one entered right would be, between the two editions its day
	 * is between, and the next year is then tied to the line, which it is not while the event and the line are two.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"the town", "the name", "the kind"})
	void anEventPutRightIsTiedToTheEditionsItWasEnteredBeside(String wrong) throws Exception {
		long first = edition("2026-04-01", null);
		long later = edition("2030-04-01", first);
		long mistaken = switch (wrong) {
			case "the town" -> edition(A_SERIES, "2028-04-18", 2, "race", null);
			case "the name" -> edition("Jarkovačka stara", "2028-04-18", 1, "race", null);
			case "the kind" -> edition(A_SERIES, "2028-04-18", 1, "training", null);
			default -> throw new IllegalArgumentException(wrong);
		};

		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(200);

		assertThat(copiedFromOf(mistaken)).isEqualTo(first);
		assertThat(copiedFromOf(later)).isEqualTo(mistaken);
		assertThat(copiedFromOf(first)).isNull();
		assertThat(copiedFromOf(writtenId(add(theSeriesOf2028().withDay(LocalDate.parse("2031-04-18")), session))))
				.isEqualTo(later);
	}

	/**
	 * TWO EDITIONS SOMEBODY LEFT APART STAY APART, whatever else of the event is changed: its day, or the town written as
	 * typed instead of as the codebook has it, which is what the form of the portal sends of every town.
	 */
	@Test
	void anEditionLeftApartIsNotTiedByAnEditOfItsDay() throws Exception {
		edition("2026-04-01", null);
		long apart = edition("2028-04-18", null);
		List<String> before = everyLink();

		assertThat(change(apart, theSeriesOf2028()).getStatus()).isEqualTo(200);
		assertThat(change(apart, theSeriesOf2028().withDay(LocalDate.parse("2029-04-18"))).getStatus()).isEqualTo(200);

		assertThat(everyLink()).isEqualTo(before);
	}

	/** An event that has a line keeps it when it is given the name and the town of another: two lines are not made one. */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void anEventOfOneLineIsNotTiedToAnother(boolean itFollows) throws Exception {
		edition("2026-04-01", null);
		long other = edition("Druga staza", itFollows ? "2027-04-01" : "2030-04-01", 2, "race", null);
		long moved = edition("Druga staza", "2028-04-18", 2, "race", itFollows ? other : null);
		if (!itFollows) {
			db.sql("update btl_event set copied_from = ? where id = ?").params(moved, other).update();
		}
		List<String> before = everyLink();

		assertThat(change(moved, theSeriesOf2028()).getStatus()).isEqualTo(200);

		assertThat(everyLink()).isEqualTo(before);
	}

	/**
	 * A MISTYPED YEAR PUT RIGHT TAKES THE EVENT TO ITS PLACE IN THE LINE. 2028 stands between 2026 and 2030, and is dated
	 * after the newest, before the oldest, past one neighbour either way, and inside its own place, where nothing moves.
	 * The line is written by its years, oldest first, and one of them has another name and stands in another town.
	 */
	@ParameterizedTest
	@CsvSource({
			"2035-04-18,2024 2026 2030 2032 2035",
			"2031-04-18,2024 2026 2030 2031 2032",
			"2025-04-18,2024 2025 2026 2030 2032",
			"2020-04-18,2020 2024 2026 2030 2032",
			"2029-04-18,2024 2026 2029 2030 2032"})
	void anEventDatedPastItsNeighbourGoesWhereItsDayBelongs(LocalDate right, String line) throws Exception {
		long first = edition("Stara staza", "2024-04-01", 2, "race", null);
		long second = edition("2026-04-01", first);
		long mistaken = edition("2028-04-18", second);
		long third = edition("2030-04-01", mistaken);
		edition("2032-04-01", third);
		edition("Druga staza", "2027-04-01", 1, "race", null);

		assertThat(change(mistaken, theSeriesOf2028().withDay(right)).getStatus()).isEqualTo(200);

		assertThat(theLineOf(first)).isEqualTo(line);

		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(200);
		assertThat(theLineOf(first)).as("and dated back, it comes back").isEqualTo("2024 2026 2028 2030 2032");
	}

	/** The story of the review: 2024 typed for 2028, put right, and the year after it is then tied to the line. */
	@Test
	void anEventEnteredUnderAWrongYearAndPutRightLeavesALineTheNextYearFollows() throws Exception {
		long first = edition("2023-04-01", null);
		edition("2026-04-01", first);
		long mistaken = writtenId(add(theSeriesOf2028().withDay(LocalDate.parse("2024-04-18")), session));
		assertThat(theLineOf(first)).isEqualTo("2023 2024 2026");

		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(200);
		assertThat(theLineOf(first)).isEqualTo("2023 2026 2028");

		assertThat(copiedFromOf(writtenId(add(theSeriesOf2028().withDay(LocalDate.parse("2029-04-18")), session))))
				.isEqualTo(mistaken);
	}

	/** Of two editions of one day it goes after the further one, and what followed that one follows it. */
	@Test
	void anEventDatedOntoTheDayOfTwoOthersGoesAfterThem() throws Exception {
		long first = edition("2026-04-01", null);
		long mistaken = edition("2027-04-18", first);
		long morning = edition("Jutarnja", "2028-04-18", 1, "race", mistaken);
		long evening = edition("Vecernja", "2028-04-18", 1, "race", morning);
		long last = edition("2030-04-01", evening);

		assertThat(change(mistaken, theSeriesOf2028().withDay(LocalDate.parse("2029-04-18"))).getStatus()).isEqualTo(200);
		assertThat(copiedFromOf(morning)).isEqualTo(first);
		assertThat(copiedFromOf(mistaken)).isEqualTo(evening);

		assertThat(change(mistaken, theSeriesOf2028().withDay(LocalDate.parse("2025-04-18"))).getStatus()).isEqualTo(200);
		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(200);
		assertThat(copiedFromOf(morning)).isEqualTo(first);
		assertThat(copiedFromOf(evening)).isEqualTo(morning);
		assertThat(copiedFromOf(mistaken)).isEqualTo(evening);
		assertThat(copiedFromOf(last)).isEqualTo(mistaken);
	}

	/**
	 * A LINE TWO COPIES HAVE FORKED STAYS FORKED AND IN ORDER: the event moved out of it leaves what followed it where it
	 * stood, and goes after the latest edition of the line.
	 */
	@Test
	void anEventMovedInAForkedLineKeepsItInOrder() throws Exception {
		long first = edition("2024-04-01", null);
		long mistaken = edition("2025-04-18", first);
		long one = edition("Prva grana", "2026-04-01", 1, "race", mistaken);
		long other = edition("Druga grana", "2027-04-01", 1, "race", mistaken);

		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(200);

		assertThat(copiedFromOf(one)).isEqualTo(first);
		assertThat(copiedFromOf(other)).isEqualTo(first);
		assertThat(copiedFromOf(mistaken)).isEqualTo(other);
		assertThat(copiedFromOf(first)).isNull();
	}

	/**
	 * THE LATEST EDITION NOT LATER THAN THE EVENT IS FOUND ACROSS BOTH BRANCHES. The line is walked from the oldest a
	 * step at a time, so the far end of the one branch is met before the later steps of the other, whose days are
	 * earlier: the event goes after that far one, and not after the last one met.
	 */
	@Test
	void anEventMovedInAForkedLineGoesAfterTheLatestOfEitherBranch() throws Exception {
		long first = edition("2023-04-01", null);
		long far = edition("Daleka grana", "2030-04-01", 1, "race", first);
		long near = edition("Bliza grana", "2024-04-01", 1, "race", first);
		long deeper = edition("2025-04-01", near);
		long mistaken = edition("2026-04-01", deeper);
		long tail = edition("2027-04-01", mistaken);

		assertThat(change(mistaken, theSeriesOf2028().withDay(LocalDate.parse("2033-04-18"))).getStatus()).isEqualTo(200);

		assertThat(copiedFromOf(mistaken)).isEqualTo(far);
		assertThat(copiedFromOf(tail)).isEqualTo(deeper);
		assertThat(copiedFromOf(far)).isEqualTo(first);
		assertThat(copiedFromOf(near)).isEqualTo(first);
	}

	/** And where the line forks at the event moved, and it is the oldest, the two do not become two lines. */
	@Test
	void theOldestOfALineForkedAtItLeavesOneLineBehindIt() throws Exception {
		long mistaken = edition("2024-04-18", null);
		long later = edition("Druga grana", "2027-04-01", 1, "race", mistaken);
		long earlier = edition("Prva grana", "2026-04-01", 1, "race", mistaken);

		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(200);

		assertThat(copiedFromOf(earlier)).isNull();
		assertThat(copiedFromOf(later)).isEqualTo(earlier);
		assertThat(copiedFromOf(mistaken)).isEqualTo(later);
	}

	/** Where the rest of the line is out of order or closed into a circle no place is the right one, and no link moves. */
	@ParameterizedTest
	@ValueSource(strings = {"out of order", "a circle"})
	void anEventOfALineThatIsNoLineMovesNoLink(String line) throws Exception {
		long first = edition("Prva", "2026-04-01", 1, "race", null);
		long second = edition("Druga", "out of order".equals(line) ? "2025-04-01" : "2027-04-01", 1, "race", first);
		long mistaken = edition("2028-04-18", second);
		edition("Treca", "2029-04-01", 1, "race", mistaken);
		if ("a circle".equals(line)) {
			db.sql("update btl_event set copied_from = ? where id = ?").params(second, first).update();
		}
		List<String> before = everyLink();

		assertThat(change(mistaken, theSeriesOf2028().withDay(LocalDate.parse("2035-04-18"))).getStatus()).isEqualTo(200);

		assertThat(everyLink()).isEqualTo(before);
	}

	/** An edit that does not touch the day leaves a line that already runs backwards as it stands. */
	@Test
	void anEditOfTheNameDoesNotReorderALine() throws Exception {
		long later = edition("2030-04-01", null);
		long earlier = edition("2028-04-18", later);
		List<String> before = everyLink();

		assertThat(change(earlier, theSeriesOf2028().withName("Nova staza")).getStatus()).isEqualTo(200);

		assertThat(everyLink()).isEqualTo(before);
	}

	/** An edit that is refused moves no link: the day and the name typed answer at another event. */
	@Test
	void aRefusedEditMovesNoLinkOfTheCalendar() throws Exception {
		long mistaken = edition("2024-04-18", edition("2023-04-01", null));
		edition("2026-04-01", mistaken);
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
				+ " ('jarkovacka-staza-2028', 'Druga', date '2028-01-01', " + ANOTHER_TOWN
				+ ", 'race', false, '', '')").update();
		List<String> before = everyLink();

		assertThat(change(mistaken, theSeriesOf2028()).getStatus()).isEqualTo(409);

		assertThat(everyLink()).isEqualTo(before);
	}

	/** A copy whose source was deleted while the form stood open is an event nobody copied, and joins the line of its name. */
	@Test
	void aCopyOfADeletedEditionIsTiedByItsNameAndTown() throws Exception {
		long first = edition("Novi maraton", "2026-04-01", 1, "race", null);
		long source = edition("Novi maraton", "2027-04-01", 1, "race", first);
		assertThat(remove(source).getStatus()).isEqualTo(204);

		assertThat(copiedFromOf(writtenId(addCopyOf(source)))).isEqualTo(first);
	}

	/**
	 * AN EDIT OF ONE OF A LONG SERIES IS ANSWERED AT ONCE, AND EVERY OTHER WRITE OF AN EVENT WAITS FOR IT. A line walked
	 * anew for every edition of its name over the whole calendar answered an edit of one of these six hundred in half
	 * a minute, so the five seconds tell the two apart with a wide margin on either side (review of 27.12.2026, S1).
	 */
	@Test
	void anEditOfOneOfALongSeriesIsAnsweredAtOnce() {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " select 'sreda-' || week, ?, date '2018-01-03' + week * 7, (select id from place where rank = 1),"
						+ " 'race', false, '', '' from generate_series(1, 600) week")
				.param(A_SERIES).update();
		db.sql("update btl_event later set copied_from = earlier.id from btl_event earlier where later.name = ?"
				+ " and earlier.name = later.name and earlier.date = later.date - 7").param(A_SERIES).update();
		long one = db.sql("select id from btl_event where slug = 'sreda-300'").query(Long.class).single();
		Form form = theSeriesOf2028().withDay(db.sql("select date from btl_event where id = ?").param(one)
				.query((row, at) -> row.getDate(1).toLocalDate()).single());
		List<String> before = everyLink();

		assertTimeout(Duration.ofSeconds(5),
				() -> assertThat(change(one, form).getStatus()).isEqualTo(200));

		assertThat(everyLink()).isEqualTo(before);
	}

	/**
	 * A RACE THAT MOVES ITS EVENT'S DAY PUTS THE EVENT WHERE THAT DAY BELONGS IN ITS LINE, as an edit of the event's day
	 * does, whether the race is added, put on another day or deleted.
	 */
	@ParameterizedTest
	@CsvSource({"added, 2021 2022 2023, 2020 2021 2023", "changed, 2021 2022 2023, 2021 2023 2024",
			"deleted, 2020 2021 2023, 2021 2023 2024"})
	void aDayMovedThroughARacePutsItsEventWhereThatDayBelongs(String how, String before, String after)
			throws Exception {
		long moved;
		long early;

		if (how.equals("deleted")) {
			moved = edition("2020-05-02", null);
			early = edition("2021-05-02", moved);
			edition("2023-05-02", early);
			race(moved, "Prva", "2020-05-02");
			race(moved, "Druga", "2024-05-02");
		} else {
			early = edition("2021-05-02", null);
			moved = edition("2022-05-02", early);
			edition("2023-05-02", moved);
			race(moved, "Prva", "2022-05-02");
		}

		assertThat(theLineOf(early)).isEqualTo(before);
		long first = db.sql("select id from race where event_id = ? order by date limit 1").param(moved)
				.query(Long.class).single();

		MockHttpServletRequestBuilder request = switch (how) {
			case "added" -> post("/api/races").content(aRaceOf(moved, "Treća", "2020-05-02"));
			case "changed" -> put("/api/races/" + first).content(aRaceOf(moved, "Prva", "2024-05-02"));
			default -> delete("/api/races/" + first);
		};
		MockHttpServletResponse answer = http.perform(request.with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.cookie(new Cookie(SessionCookie.NAME, session))).andReturn().getResponse();

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isBetween(200, 204);
		assertThat(theLineOf(early)).isEqualTo(after);
	}

	private static String aRaceOf(long event, String name, String day) {
		return "{\"eventId\": " + event + ", \"name\": \"" + name + "\", \"renamed\": true, \"date\": \"" + day
				+ "\", \"kind\": \"length\", \"limitSeconds\": null, \"distanceKm\": 10, \"ascentM\": 0,"
				+ " \"descentM\": 0, \"startTime\": \"\", \"cutoffSeconds\": 0}";
	}

	/**
	 * AN EVENT ENTERED UNDER A YEAR A LINE OF EDITIONS HAS IS TIED TO NOTHING, and stays so when the year is put right: a
	 * day or a year changed never adds an event that stands alone to a line.
	 */
	@Test
	void anEventEnteredUnderATakenYearStaysApartWhenTheYearIsPutRight() throws Exception {
		edition("2027-04-01", edition("2026-04-01", null));
		long made = writtenId(add(theSeriesOf2028().withDay(LocalDate.parse("2027-04-10")), session));

		assertThat(change(made, theSeriesOf2028()).getStatus()).isEqualTo(200);
		assertThat(copiedFromOf(made)).isNull();
		assertThat(db.sql("select count(*) from btl_event where copied_from = ?").param(made).query(Long.class).single())
				.isZero();
	}

	/**
	 * TWO EVENTS LEFT APART ARE NOT TIED BY A DAY (PDL, 27.12.2026: by their name and town made alike). The four series of
	 * exactly two lone events, each event of each, moved to the next or the previous year by a race added there and then
	 * changed back or deleted: it is tied to nothing on the way or after, also where the other one has been copied since
	 * and the two of them are a line.
	 */
	@ParameterizedTest
	@CsvSource({"2019-09-15, 2019-12-08", "2018-09-16, 2018-12-16", "2017-05-06, 2017-11-09", "2017-06-11, 2018-08-05"})
	void twoEventsLeftApartAreNotTiedByADayPutWrongAndRight(String one, String other) throws Exception {
		String[] days = {one, other};

		/* Fresh for each, since the address an event is given by its new year stays with it. */
		for (int which = 0; which < 2; which++) {
			for (boolean deleted : new boolean[] {false, true}) {
				for (boolean copied : new boolean[] {false, true}) {
					long[] events = {edition(one, null), edition(other, null)};

					race(events[0], "Prva", one);
					race(events[1], "Prva", other);

					if (copied) {
						edition(LocalDate.parse(days[1 - which]).withYear(2027).toString(), events[1 - which]);
					}

					int by = which == 1 && one.startsWith("2017-06") ? -1 : 1;
					String wrong = LocalDate.parse(days[which]).minusYears(by).toString();
					MockHttpServletResponse added = written(
							post("/api/races").content(aRaceOf(events[which], "Druga", wrong)));

					assertThat(added.getStatus()).as(added.getContentAsString()).isEqualTo(201);
					assertThat(tiesOf(events[which])).isZero();

					long second = writtenId(added);
					MockHttpServletResponse back = written(deleted ? delete("/api/races/" + second)
							: put("/api/races/" + second).content(aRaceOf(events[which], "Druga", days[which])));

					assertThat(back.getStatus()).as(back.getContentAsString()).isBetween(200, 204);
					assertThat(tiesOf(events[which])).isZero();

					db.sql("delete from race where event_id in (?, ?)").params(events[0], events[1]).update();
					db.sql("delete from btl_event where name = ?").param(A_SERIES).update();
				}
			}
		}
	}

	/** How many links name this event, its own among them. */
	private long tiesOf(long event) {
		return db.sql("select count(*) from btl_event where copied_from = ? or id = ? and copied_from is not null")
				.params(event, event).query(Long.class).single();
	}

	private MockHttpServletResponse written(MockHttpServletRequestBuilder request) throws Exception {
		return http.perform(request.with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.cookie(new Cookie(SessionCookie.NAME, session))).andReturn().getResponse();
	}

	/**
	 * OF TWO EDITIONS OF ONE DAY THAT A FORK OFFERS, the one of the higher key is the further down the line, and an event
	 * moved past both follows that one.
	 */
	@Test
	void anEventMovedPastAForkOfOneDayFollowsTheOneEnteredLater() throws Exception {
		long moved = edition("2019-04-01", null);
		long stem = edition("2021-04-01", moved);

		edition("2022-04-01", stem);
		long later = edition("2022-04-01", stem);

		assertThat(change(moved, theSeriesOf2028().withDay(LocalDate.parse("2023-04-01"))).getStatus()).isEqualTo(200);

		assertThat(copiedFromOf(moved)).isEqualTo(later);
		assertThat(copiedFromOf(stem)).isNull();
	}

	/** The years of a line from its oldest on, each found by what it follows. */
	private String theLineOf(long start) {
		return db.sql("with recursive up as (select id, copied_from from btl_event where id = ? union all"
						+ " select e.id, e.copied_from from btl_event e join up on e.id = up.copied_from),"
						+ " down as (select e.id, e.date, 1 as at from btl_event e join up on up.id = e.id"
						+ " where e.copied_from is null union all"
						+ " select e.id, e.date, at + 1 from btl_event e join down on e.copied_from = down.id)"
						+ " select string_agg(to_char(date, 'YYYY'), ' ' order by at) from down")
				.param(start).query(String.class).single();
	}

	/** And changing a tied one out of the name and the town of its line does not untie it. */
	@Test
	void anEventTiedByItsNameKeepsTheLinkWhenItIsRenamedAndMoved() throws Exception {
		long earlier = edition("2027-04-01", null);
		long made = writtenId(add(theSeriesOf2028(), session));

		assertThat(change(made, aForm().withName("Nova staza").withPlace(
				db.sql("select geonames_id from place where rank = 2").query(Long.class).single())).getStatus())
				.isEqualTo(200);

		assertThat(copiedFromOf(made)).isEqualTo(earlier);
	}

	/**
	 * A WRITE THAT IS REFUSED TIES NOTHING, whoever sends it: nobody signed in, a moderator without the right, and one
	 * who holds it and meets a taken address.
	 */
	@Test
	void aRefusedEventMovesNoLinkOfTheCalendar() throws Exception {
		edition("2030-04-01", edition("2026-04-01", null));
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
				+ " ('jarkovacka-staza-2028', 'Druga', date '2028-01-01', " + ANOTHER_TOWN
				+ ", 'race', false, '', '')").update();
		List<String> before = everyLink();

		assertThat(addWithNobodyAsking(theSeriesOf2028()).getStatus()).isEqualTo(401);
		assertThat(add(theSeriesOf2028(), anotherSession).getStatus()).isEqualTo(404);
		assertThat(add(theSeriesOf2028(), session).getStatus()).isEqualTo(409);

		assertThat(everyLink()).isEqualTo(before);
	}

	/* ---- AN EVENT TAKEN OUT OF A LINE OF EDITIONS (review of PR 1058, V1). ---------------------------------- */

	/**
	 * THE MISTAKE AND ITS UNDOING: an event of 2028 entered by hand goes between the two editions, is deleted, and the
	 * two are tied as they were before it. The right one is then entered in its place and the line goes on.
	 */
	@Test
	void aMistakenEditionTakenOutAgainLeavesTheLineAsItWas() throws Exception {
		long first = edition("2026-04-01", null);
		long later = edition("2030-04-01", first);
		List<String> before = everyLink();

		long mistaken = writtenId(add(theSeriesOf2028(), session));
		assertThat(copiedFromOf(later)).isEqualTo(mistaken);

		assertThat(remove(mistaken).getStatus()).isEqualTo(204);
		assertThat(everyLink()).isEqualTo(before);

		long right = writtenId(add(theSeriesOf2028().withDay(LocalDate.parse("2027-04-18")), session));
		assertThat(copiedFromOf(right)).isEqualTo(first);
		assertThat(copiedFromOf(later)).isEqualTo(right);

		long newest = writtenId(add(theSeriesOf2028().withDay(LocalDate.parse("2031-04-18")), session));
		assertThat(copiedFromOf(newest)).isEqualTo(later);
	}

	/**
	 * WHEREVER THE EVENT STANDS IN THE LINE, and the one acted on carries races and results: in the middle its
	 * follower takes its predecessor, the oldest leaves its follower with none, and the newest moves nothing.
	 */
	@ParameterizedTest
	@CsvSource({"oldest", "middle", "newest"})
	void deletingAnEditionClosesTheLineOverIt(String which) throws Exception {
		long first = db.sql("select id from btl_event where slug = 'prvi-2027'").query(Long.class).single();
		db.sql("update btl_event set copied_from = ? where id = ?").params(first, acted).update();
		db.sql("update btl_event set copied_from = ? where id = ?").params(acted, another).update();

		long deleted = switch (which) {
			case "oldest" -> first;
			case "middle" -> acted;
			case "newest" -> another;
			default -> throw new IllegalArgumentException(which);
		};

		assertThat(remove(deleted).getStatus()).isEqualTo(204);

		assertThat(everyLink()).containsExactlyElementsOf(switch (which) {
			case "oldest" -> List.of(acted + "<", another + "<" + acted);
			case "middle" -> List.of(first + "<", another + "<" + first);
			case "newest" -> List.of(first + "<", acted + "<" + first);
			default -> throw new IllegalArgumentException(which);
		});
	}

	/** Two copies of one event both take its predecessor, and a line beside them is not touched. */
	@Test
	void everyCopyOfADeletedEventFollowsWhatItFollowed() throws Exception {
		long first = edition("2025-04-01", null);
		long copied = edition("2026-04-01", first);
		long one = writtenId(addCopyOf(copied));
		long other = writtenId(add(aForm().withName("Drugi maraton").withPlace(aKnownTown()), session));
		db.sql("update btl_event set copied_from = ? where id = ?").params(copied, other).update();
		db.sql("update btl_event set copied_from = ? where id = ?").params(acted, another).update();
		assertThat(copiedFromOf(one)).isEqualTo(copied);

		assertThat(remove(copied).getStatus()).isEqualTo(204);

		assertThat(copiedFromOf(one)).isEqualTo(first);
		assertThat(copiedFromOf(other)).isEqualTo(first);
		assertThat(copiedFromOf(another)).isEqualTo(acted);
		assertThat(copiedFromOf(first)).isNull();
		assertThat(copiedFromOf(acted)).isNull();
	}

	/** A circle of two is a thing the table can hold, and either of the two can still be deleted. */
	@Test
	void anEventOfALineClosedIntoACircleIsStillDeleted() throws Exception {
		db.sql("update btl_event set copied_from = ? where id = ?").params(another, acted).update();
		db.sql("update btl_event set copied_from = ? where id = ?").params(acted, another).update();

		assertThat(remove(acted).getStatus()).isEqualTo(204);

		assertThat(copiedFromOf(another)).isNull();
	}

	/** A deletion that is refused moves no link: nobody signed in, and a moderator without the right. */
	@Test
	void aRefusedDeletionMovesNoLinkOfTheCalendar() throws Exception {
		long first = edition("2025-04-01", null);
		long middle = edition("2026-04-01", first);
		edition("2027-04-01", middle);
		List<String> before = everyLink();

		assertThat(http.perform(delete("/api/events/" + middle).with(csrf())).andReturn().getResponse().getStatus())
				.isEqualTo(401);
		assertThat(remove(middle, anotherSession).getStatus()).isEqualTo(404);

		assertThat(everyLink()).isEqualTo(before);
	}

	private MockHttpServletResponse addCopyOf(long source) throws Exception {
		return http.perform(post("/api/events").with(csrf()).cookie(new Cookie(SessionCookie.NAME, session))
				.contentType(MediaType.APPLICATION_JSON).content(aCopyOf(source, LocalDate.parse("2028-06-04")))).andReturn().getResponse();
	}

	private String aCopyOf(long source, LocalDate day) {
		Form form = aForm().withPlace(aKnownTown()).withDay(day);

		return new ObjectMapper().writeValueAsString(new EventWriteApi.Upsert(form.name(), form.date(),
				form.placeId(), form.city(), form.country(), form.kind(), form.featured(), form.description(),
				form.link(), source, null));
	}

	private Long copiedFromOf(long event) {
		return db.sql("select copied_from from btl_event where id = ?").param(event)
				.query((row, one) -> row.getObject(1, Long.class)).list().getFirst();
	}
}
