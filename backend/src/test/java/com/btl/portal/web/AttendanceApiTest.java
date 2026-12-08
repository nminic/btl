package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHO SAID THEY ARE COMING, read by active members and by the administration, and by nobody
 * else.
 *
 * <p>A visitor is refused by the chain, the way {@link CommentApiTest} measures it for
 * {@code /api/comments}; somebody signed in who is neither an active member nor the
 * administration is refused by the route itself (owner, 03.10.2026). Beside who reads, the two
 * questions that are this resource's own: only a race STILL AHEAD answers, by the race's own day and
 * not its event's, and only a member in good standing does. A row names a race and not an event since
 * V119 (owner, 28.11.2026: „Želim da se takmicari prijavljuju ubuduće na nivou trke, a ne događaja").
 *
 * <p><b>The superadmin named by an address is in the settings of this file on purpose.</b> His
 * row says {@code competitor}, so the one case about him tells the role {@link WhoIsAsking}
 * decided from the role the row carries.
 */
@SpringBootTest(properties = "btl.superadmin.email=" + AttendanceApiTest.NAMED_BY_AN_ADDRESS)
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class AttendanceApiTest {

	/** An active member who has announced nothing, so that who reads is never one of the rows. */
	private static final String A_MEMBER = "takmicar@primer.rs";

	private static final String READING_MEMBER = "000060";

	/** The lapsed member of the fixture, signed in as himself. */
	private static final String LAPSED_READER = "istekla-clanarina@primer.rs";

	/** Somebody who registered and has never paid: a competitor with no number, never active. */
	private static final String NEVER_PAID = "nikad-placeno@primer.rs";

	/** A competitor's account that races for nobody, which V23 allows. */
	private static final String NAMES_NO_MEMBER = "bez-clana@primer.rs";

	/** A moderator with no box ticked and no member behind him. */
	private static final String MODERATOR = "moderator@primer.rs";

	/** A moderator whose own membership has lapsed. */
	private static final String MODERATOR_LAPSED = "moderator-istekla@primer.rs";

	private static final String MODERATORS_LAPSED_NUMBER = "000070";

	private static final String SUPERADMIN = "superadmin@primer.rs";

	/** A moderator who holds the right to the queue of results, and no member behind him. */
	private static final String MODERATOR_OF_RESULTS = "moderator-rezultata@primer.rs";

	/** A moderator who holds a right over events and none over the queue of results. */
	private static final String MODERATOR_OF_EVENTS = "moderator-dogadjaja@primer.rs";

	/** {@link #ACTIVE_TWO} signed in as herself: a reader who IS rows of the answer. */
	private static final String ACTIVE_TWO_HERSELF = "sofija@primer.rs";

	/** Named superadmin by the settings above, and a competitor by his row. */
	static final String NAMED_BY_AN_ADDRESS = "b212-imenovani@primer.rs";

	private static final String ACTIVE_ONE = "000010";

	private static final String ACTIVE_TWO = "000020";

	private static final String ACTIVE_THREE = "000030";

	/** The one member of the fixture whose fee has lapsed. */
	private static final String LAPSED = "000040";

	/**
	 * HALF PAST TEN AT NIGHT IN UTC ON 14 SEPTEMBER, chosen to fall where Belgrade and
	 * London disagree and not only where Belgrade and UTC do.
	 *
	 * <p><b>Half past ELEVEN, the first draft's moment, could not tell Belgrade from
	 * London and a review measured it rather than assuming it.</b> Both are ahead of
	 * UTC in September (Belgrade CEST, UTC+2; London BST, UTC+1), and 23:30 UTC plus
	 * either offset already crosses into the 15th - so a query reading
	 * {@code Europe/London} passed every case here exactly as {@code Europe/Belgrade}
	 * does, and so did the server's own default zone on a host that happens to sit at
	 * UTC+2 in September, which is most of this codebase's own machines. Moved back one
	 * hour, 22:30 UTC plus Belgrade's two hours crosses to 00:30 on the 15th while 22:30
	 * plus London's one hour only reaches 23:30 on the 14th - so only the league's own
	 * zone now answers with a different day than London or plain UTC do.
	 *
	 * <p><b>What this still cannot tell apart, and that is a floor rather than an
	 * oversight.</b> Every zone this moment shares Belgrade's exact offset with in
	 * September - {@code Europe/Paris}, {@code Europe/Berlin}, {@code Europe/Budapest},
	 * and any other member of the EU's own daylight saving calendar - answers the same
	 * day Belgrade does, because they ARE the same offset on the same dates. No fixed
	 * instant can separate two zones that never disagree; that would take reading the
	 * zone's own identifier, which is exactly the literal {@code SeasonClock.ZONE} this
	 * class already reads and every other query in this package trusts by name rather
	 * than by measuring it anew. The clock this fixture hands the server reports
	 * {@link ZoneOffset#UTC} as ITS zone, the same as {@code ResultApiTest}'s does and
	 * for the same reason: the mutation this guards against is answering from the
	 * machine's own zone instead of asking {@code SeasonClock} for the league's.
	 */
	private static final Instant NOW = Instant.parse("2026-09-14T22:30:00Z");

	/** Still today by the server's own zone, and already yesterday in Belgrade. */
	private static final String BELGRADE_YESTERDAY = "2026-09-14";

	/** Today in Belgrade, and the one date this file asks the `>=` boundary about. */
	private static final String BELGRADE_TODAY = "2026-09-15";

	private static final String CLEARLY_PAST = "2020-01-01";

	private static final String CLEARLY_FUTURE_ONE = "2027-03-03";

	private static final String CLEARLY_FUTURE_TWO = "2027-06-06";

	/** An event of two mornings that BEGAN yesterday in Belgrade: its first race is run, its second is today. */
	private static final String TWO_MORNINGS = "dva-jutra";

	private static final String TWO_MORNINGS_FIRST = "dva-jutra-prva";

	private static final String TWO_MORNINGS_SECOND = "dva-jutra-druga";

	/** An event still ahead with two races on one morning, and one member on both. */
	private static final String TWO_RACES = "dve-trke";

	private static final String TWO_RACES_HALF = "dve-trke-polumaraton";

	private static final String TWO_RACES_FULL = "dve-trke-maraton";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	/** Every reader of the fixture, by address. */
	private final Map<String, SecretToken> sessions = new LinkedHashMap<>();

	/** Feeds the sixteen lowercase hexadecimal characters {@code referral_code} needs
	 *  (V7's shape check), the same generator {@code CommentApiTest} uses on
	 *  {@code b53-komentari} (PR 278). */
	private int issued;

	/**
	 * FIVE EVENTS, FOUR MEMBERS WHO ANNOUNCE, SEVEN ANNOUNCEMENTS, AND ONLY FOUR OF THEM ANSWER;
	 * AND EIGHT READERS.
	 *
	 * <p>Each list below says which wrong answer it refuses:
	 *
	 * <ul>
	 * <li><b>The day.</b> One event is plainly in the past (2020), one is plainly in
	 * the future (twice, so a resource answering for one event is the wrong length),
	 * one falls exactly on the `>=` boundary Belgrade is standing at, and one falls on
	 * the one day that is still "today" in UTC and already tomorrow-crossed-into
	 * yesterday in Belgrade - the fixture {@code ResultApiTest} already proved this
	 * class of boundary needs, read here for a portal reading a DATE column rather than
	 * an instant.
	 * <li><b>The membership.</b> Three members are in good standing and one has let
	 * his fee lapse; the lapsed one announces for the CLEARLY future event, on purpose,
	 * so that his absence from the answer cannot be explained by the date filter -
	 * only by the membership one.
	 * <li><b>Never the only one of its kind.</b> Two members go to the boundary event,
	 * two different members go to the two clearly-future events between them, so a
	 * case that reached for {@code answer().get(0)} instead of the record it names
	 * would be about somebody else and would fail (06.09.2026's rule).
	 * <li><b>The order the rows were written is not the order the answer comes back
	 * in.</b> Written scrambled on purpose, so a query with no {@code order by} would
	 * answer in a different order than the one the cases below check for.
	 * <li><b>Who reads is two facts and not one, so the readers are a grid.</b> Whether
	 * somebody is the administration and whether he is a member in good standing are asked
	 * apart (owner, 03.10.2026), so there is a member who is not the administration, a
	 * moderator who races for nobody, and a moderator whose own fee has lapsed - the one
	 * reader who is the administration and not an active member, which no single question
	 * could tell apart from either of the other two.
	 * <li><b>A row of {@code membership} is not the fact being asked.</b> The lapsed reader
	 * holds one for 2027 and the reading member holds none at all, so reading „has he a
	 * membership row", for any season, answers both of them the wrong way round.
	 * </ul>
	 */
	@BeforeEach
	void fiveEventsFourMembersSevenAnnouncements() {
		event("prosli-dogadjaj", CLEARLY_PAST);
		event("juce-u-beogradu", BELGRADE_YESTERDAY);
		event("danasnji-dogadjaj", BELGRADE_TODAY);
		event("buduci-dogadjaj-jedan", CLEARLY_FUTURE_ONE);
		event("buduci-dogadjaj-dva", CLEARLY_FUTURE_TWO);
		eventOfItsOwn(TWO_MORNINGS, BELGRADE_YESTERDAY);
		race(TWO_MORNINGS, TWO_MORNINGS_FIRST, BELGRADE_YESTERDAY);
		race(TWO_MORNINGS, TWO_MORNINGS_SECOND, BELGRADE_TODAY);
		eventOfItsOwn(TWO_RACES, CLEARLY_FUTURE_ONE);
		race(TWO_RACES, TWO_RACES_HALF, CLEARLY_FUTURE_ONE);
		race(TWO_RACES, TWO_RACES_FULL, CLEARLY_FUTURE_ONE);

		member(ACTIVE_ONE, "Nikola", "Jovic", "M", true);
		member(ACTIVE_TWO, "Sofija", "Lukic", "F", true);
		member(ACTIVE_THREE, "Vuk", "Maric", "M", true);
		member(LAPSED, "Ana", "Peric", "F", false);

		/* SCRAMBLED ON PURPOSE, so a missing `order by` answers in a different order
		   than theAnswerIsSortedByEventThenByMemberNumber checks for. */
		attending("danasnji-dogadjaj", ACTIVE_TWO);
		attending("buduci-dogadjaj-jedan", ACTIVE_TWO);
		attending("prosli-dogadjaj", ACTIVE_ONE);
		attending("buduci-dogadjaj-dva", ACTIVE_THREE);
		attending("danasnji-dogadjaj", ACTIVE_ONE);
		attending("juce-u-beogradu", ACTIVE_ONE);
		/* THE LAPSED MEMBER, FOR A CLEARLY FUTURE EVENT. Not the boundary and not
		   yesterday: if this one is missing from the answer, the date filter cannot be
		   why. */
		attending("buduci-dogadjaj-jedan", LAPSED);
		/* THE RACE AND NOT THE EVENT. The event of two mornings began yesterday in Belgrade, so its
		   day says it has been run; its second race is today and still answers, and its first race is
		   yesterday and does not. Different members on the two, so a row answered for the wrong race
		   is a wrong pair and not only a wrong count. */
		attending(TWO_MORNINGS_FIRST, ACTIVE_ONE);
		attending(TWO_MORNINGS_SECOND, ACTIVE_THREE);
		/* ONE MEMBER ON TWO RACES OF ONE EVENT, which the owner allows (28.11.2026, „član sme da
		   najavi više trka istog događaja"): two rows, not one. */
		attending(TWO_RACES_FULL, ACTIVE_TWO);
		attending(TWO_RACES_HALF, ACTIVE_TWO);

		/* THE READERS, and none of them is a row of the answer except the lapsed one, whose
		   row is filtered out for everybody. */
		member(READING_MEMBER, "Petar", "Citalac", "M", true);
		account(A_MEMBER, "competitor");
		belongsTo(A_MEMBER, READING_MEMBER);

		account(LAPSED_READER, "competitor");
		belongsTo(LAPSED_READER, LAPSED);
		exemptFor(LAPSED, 2028);

		long unpaid = neverPaid("Nikad", "Placeno");
		account(NEVER_PAID, "competitor");
		db.sql("update account set competitor_id = ? where email = ?").params(unpaid, NEVER_PAID)
				.update();

		account(NAMES_NO_MEMBER, "competitor");
		account(MODERATOR, "moderator");

		member(MODERATORS_LAPSED_NUMBER, "Mira", "Moderatorka", "F", false);
		account(MODERATOR_LAPSED, "moderator");
		belongsTo(MODERATOR_LAPSED, MODERATORS_LAPSED_NUMBER);

		account(SUPERADMIN, "superadmin");

		account(MODERATOR_OF_RESULTS, "moderator");
		tick(MODERATOR_OF_RESULTS, "queue:results");
		account(MODERATOR_OF_EVENTS, "moderator");
		tick(MODERATOR_OF_EVENTS, "entity:events");

		account(NAMED_BY_AN_ADDRESS, "competitor");
		db.sql("update account set email_confirmed_at = ? where email = ?")
				.params(Timestamp.from(Instant.now()), NAMED_BY_AN_ADDRESS).update();

		account(ACTIVE_TWO_HERSELF, "competitor");
		belongsTo(ACTIVE_TWO_HERSELF, ACTIVE_TWO);

		/* THE RESULTS THE PLANNED RACES ARE MEASURED AGAINST (owner, 07.12.2026, PDL P6, „Planirana
		   trka nestaje sa liste planiranih"). Every axis has both of its states among the rows that
		   survive, and no record is the only one of its kind:
		   - counted on TODAY's race by Sofija, while Nikola on the same race has none;
		   - counted on a race still ahead by Nikola, who is NOT going to it, while Sofija is;
		   - waiting on the full marathon of the event of two races, while the half of the same
		     event, which Sofija is going to as well, has none;
		   - waiting on today's second morning by Vuk, so a member reading her own sees one waiting
		     run that is not hers;
		   - sent back on Vuk's race still ahead, which is not a result;
		   - waiting on the half marathon by Vuk, who is NOT going to it, while Sofija is;
		   - counted on yesterday's first morning by Vuk, who is going to the second morning of the
		     same event, so a result on another race of one event is a counted one as well;
		   - APPROVED on today's race by Nikola, whose result was deleted afterwards (`ResultWriteApi`
		     and `ResultsByTheLeagueApi` delete the result and leave the submission and its
		     verification `approved`): a run that is neither waiting nor a result, so the planned race
		     stays. A query that reads „anything but sent back" as „waiting" says true for him to
		     every reader who sees the waiting ones (PENDING, PR 893). */
		counted(DANASNJI, ACTIVE_TWO);
		counted(BUDUCI_JEDAN, ACTIVE_ONE);
		sent(TWO_RACES_FULL, ACTIVE_TWO, "waiting");
		sent(TWO_MORNINGS_SECOND, ACTIVE_THREE, "waiting");
		sent(BUDUCI_DVA, ACTIVE_THREE, "rejected");
		sent(TWO_RACES_HALF, ACTIVE_THREE, "waiting");
		counted(TWO_MORNINGS_FIRST, ACTIVE_THREE);
		sent(DANASNJI, ACTIVE_ONE, "approved");
	}

	private static final String DANASNJI = "danasnji-dogadjaj";

	private static final String BUDUCI_JEDAN = "buduci-dogadjaj-jedan";

	private static final String BUDUCI_DVA = "buduci-dogadjaj-dva";

	/** A counted result of this member on this race, written the way an approval writes it. */
	private void counted(String race, String memberNumber) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points) select c.id, ra.id, ra.date, 10, 0, 0, 3600, 100"
						+ " from competitor c, race ra where c.member_number = ? and ra.name = ?")
				.params(memberNumber, race).update();
	}

	/** A run this member sent in for this race, and its row in the results tab in this state. */
	private void sent(String race, String memberNumber, String state) {
		long run = db.sql("insert into result_submission (competitor_id, race_id, race_date,"
						+ " distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " select c.id, ra.id, ra.date, 10, 0, 0, 3600, 'https://primer.rs/rezultati', ''"
						+ " from competitor c, race ra where c.member_number = ? and ra.name = ?"
						+ " returning id")
				.params(memberNumber, race).query(Long.class).single();
		boolean waiting = state.equals("waiting");

		db.sql("insert into verification (queue, competitor_id, subject, body, state, decided_at,"
						+ " decided_by_name, reason, result_submission_id)"
						+ " select 'results', competitor_id, 'Rezultat', '', ?, ?, ?, ?, id"
						+ " from result_submission where id = ?")
				.params(state, waiting ? null : Timestamp.from(NOW), waiting ? null : "Probni Probic",
						state.equals("rejected") ? "Nije ta trka" : null, run)
				.update();
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?,"
				+ " (select id from role where code = ?))").params(email, role).update();

		SecretToken session = ASessionOfACase.openFor(db, email, clock.instant());

		sessions.put(email, session);
	}

	/** Ticks one box of the rights matrix for an account. */
	private void tick(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " values ((select id from account where email = ?), ?)").params(email, right).update();
	}

	/** Ties an account to the member it races as (V23). */
	private void belongsTo(String email, String memberNumber) {
		db.sql("update account set competitor_id = (select id from competitor where member_number = ?)"
				+ " where email = ?").params(memberNumber, email).update();
	}

	/** A membership row for one season, given free of the fee, which needs no payment to name. */
	private void exemptFor(String memberNumber, int season) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values ((select id from competitor where member_number = ?), ?, 'feeExempt',"
						+ " 'Probni Probic', timestamptz '2026-09-01 10:00:00+00')")
				.params(memberNumber, season).update();
	}

	/** Somebody who registered and has not paid: no number, and never active (V16). */
	private long neverPaid(String first, String last) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at)"
						+ " values (null, ?, ?, 'F', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, "
						+ " ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(first, last, String.format("%016x", ++issued))
				.query(Long.class)
				.single();
	}

	/** What the list answers this reader, by status alone. */
	private int statusFor(String email) throws Exception {
		return http.perform(get("/api/attendance")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse().getStatus();
	}

	/** The rows this reader is served, in the order they came. */
	private List<Row> rowsFor(String email) throws Exception {
		String whole = http.perform(get("/api/attendance")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse().getContentAsString();
		List<Row> out = new ArrayList<>();
		for (JsonNode one : new ObjectMapper().readTree(whole)) {
			out.add(new Row(one.path("raceId").asLong(), one.path("memberNumber").asString()));
		}
		return out;
	}

	/** An event of one race, both named by the slug and run on the one day. */
	private void event(String slug, String day) {
		eventOfItsOwn(slug, day);
		race(slug, slug, day);
	}

	private void eventOfItsOwn(String slug, String day) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link)"
						+ " values (?, ?, date '" + day + "', (select id from place where rank = 1),"
						+ " null, null, 'race', false, '', '')")
				.params(slug, "Dogadjaj " + slug).update();
	}

	/** A race of the event the slug names, called by its own name and run on its own day. */
	private void race(String eventSlug, String name, String day) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m) values ((select id from btl_event where slug = ?), ?, false,"
						+ " date '" + day + "', 'length', 0, 10.00, 0, 0)")
				.params(eventSlug, name).update();
	}

	private long raceId(String name) {
		return db.sql("select id from race where name = ?").param(name)
				.query(Long.class).single();
	}

	/**
	 * @param feeStanding whether the membership is currently renewed, which is what
	 *                    {@code AttendanceApi} reads instead of the event's own date
	 */
	private void member(String number, String first, String last, String gender,
			boolean feeStanding) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, "
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, ?, ?, ?, date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, "
						+ " ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, first, last, gender, String.format("%016x", ++issued))
				.update();

		/* ACTIVE BY THE SEASON HE HOLDS (`AMemberIsActive`): the member whose fee does not stand holds none
		   that counts. */
		if (feeStanding) {
			HeldOn.activeAt(db, number, NOW.atZone(SeasonClock.ZONE));
		}
	}

	private void attending(String race, String memberNumber) {
		db.sql("insert into attending (race_id, competitor_id)"
						+ " values ((select id from race where name = ?),"
						+ " (select id from competitor where member_number = ?))")
				.params(race, memberNumber).update();
	}

	/**
	 * WHETHER A ROW REALLY SITS IN {@code attending} FOR THIS PAIR, read from the
	 * database rather than through the endpoint under test.
	 *
	 * <p>The floor every {@code doesNotContain} below needs and did not have: such an
	 * assertion is satisfied equally by "the guard removed the row" and by "the row was
	 * never written", and this file's own fixture is the only thing that tells the two
	 * apart. Found by review on the PR: turning off any one of the three
	 * {@code attending(...)} calls those cases are about left the whole file green,
	 * because nothing had asked the database whether the row it expects to be filtering
	 * OUT was ever really there to filter.
	 */
	private boolean announced(String race, String memberNumber) {
		return db.sql("select count(*) from attending a"
						+ " join race r on r.id = a.race_id"
						+ " join competitor c on c.id = a.competitor_id"
						+ " where r.name = ? and c.member_number = ?")
				.params(race, memberNumber)
				.query(Integer.class).single() == 1;
	}

	private MockHttpServletRequestBuilder asking() {
		return get("/api/attendance")
				.cookie(new Cookie(SessionCookie.NAME, sessions.get(A_MEMBER).secret()));
	}

	private JsonNode answer() throws Exception {
		return new ObjectMapper().readTree(whole());
	}

	private String whole() throws Exception {
		return http.perform(asking()).andReturn().getResponse().getContentAsString();
	}

	private record Row(long raceId, String memberNumber) {

		@Override
		public String toString() {
			return new StringJoiner(", ", "(", ")").add("race " + raceId)
					.add(memberNumber).toString();
		}
	}

	private List<Row> rows() throws Exception {
		List<Row> out = new ArrayList<>();
		for (JsonNode one : answer()) {
			out.add(new Row(one.path("raceId").asLong(), one.path("memberNumber").asString()));
		}
		return out;
	}

	@Test
	void everyFieldThePortalReadsIsOneTheServerAnswersWith() throws Exception {
		Answers.everyFieldThePortalReadsIsAnswered("/api/attendance", answer(), "attendance.json");
	}

	@Test
	void noFieldOfTheAnswerIsTheSameInEveryRecord() throws Exception {
		Answers.noFieldIsTheSameInEveryRecord("/api/attendance", answer());
	}

	/**
	 * A VISITOR WHO IS NOT SIGNED IN IS NOT SERVED THE LIST.
	 *
	 * <p>The owner, 11.08.2026: „Tu listu ko je prijavljen takođe vide samo ulogovani
	 * članovi." A visitor sees the calendar and its results; who is going to one of
	 * them he does not.
	 *
	 * <p><b>This case is why the route's absence from {@code READ_BY_ANYBODY} is
	 * measured at all</b> - nothing else would catch it moving there, the same
	 * reasoning {@code CommentApiTest} carries for {@code /api/comments} on
	 * {@code b53-komentari} (PR 278).
	 *
	 * <p><b>Both halves.</b> Without the 200, a resource refusing everybody would pass
	 * the refusal above it and say the rule held.
	 */
	@Test
	void aVisitorWhoIsNotSignedInIsNotServedTheList() throws Exception {
		assertThat(http.perform(get("/api/attendance")).andReturn().getResponse().getStatus())
				.as("a visitor was served who is going, and the owner decided on 11.08.2026 that"
						+ " the list is for signed in members only")
				.isEqualTo(401);

		assertThat(http.perform(asking()).andReturn().getResponse().getStatus())
				.as("a signed in member was refused the list, so the refusal above is not about who"
						+ " is asking")
				.isEqualTo(200);
	}

	/**
	 * A MEMBER WHOSE FEE HAS LAPSED IS TOLD THE LIST IS NOT THERE, AND A ROW OF A SEASON THAT DOES NOT
	 * COUNT TODAY DOES NOT MAKE HIM ACTIVE.
	 *
	 * <p>PDL, 03.10.2026, recording the owner's choice between offered outcomes: „spisak
	 * najavljenih vide aktivni članovi (važeća članarina)". Refused as an address that maps
	 * nothing is refused (ADL A8). Since AF-1 (PDL 13.09.2026, „aktivan je onaj ko ima zapis za tekuću
	 * sezonu, a u prelaznom roku i onaj ko ga ima za narednu") the lapsed reader holds a row of 2028,
	 * a season that does not count on this file's day; the anchor holds the season that counts. So
	 * what tells the two apart is the season of the row, and not whether some row exists.
	 */
	@Test
	void aMemberWhoseFeeHasLapsedIsToldTheListIsNotThere() throws Exception {
		assertThat(db.sql("select string_agg(m.season::text, ',') from membership m"
								+ " join competitor c on c.id = m.competitor_id where c.member_number = ?")
						.param(LAPSED)
						.query(String.class).single())
				.as("the lapsed reader does not hold a row of 2028 alone, so this case cannot tell a row of"
						+ " another season from the season that counts")
				.isEqualTo("2028");
		assertThat(db.sql("select string_agg(m.season::text, ',') from membership m"
								+ " join competitor c on c.id = m.competitor_id where c.member_number = ?")
						.param(READING_MEMBER)
						.query(String.class).single())
				.as("the reading member does not hold a row of 2027 alone, so the anchor below cannot tell"
						+ " the season that counts from a row of another")
				.isEqualTo("2027");

		assertThat(statusFor(LAPSED_READER))
				.as("a member whose fee has lapsed was served who is going, and the owner decided on"
						+ " 03.10.2026 that the list is for active members and the administration")
				.isEqualTo(404);
		assertThat(statusFor(A_MEMBER))
				.as("a member in good standing was refused, so the refusal"
						+ " above is about the season and not about the list")
				.isEqualTo(200);
	}

	/**
	 * SOMEBODY WHO REGISTERED AND NEVER PAID IS TOLD THE LIST IS NOT THERE, AND SO IS AN ACCOUNT
	 * THAT RACES FOR NOBODY UNLESS IT IS THE ADMINISTRATION.
	 *
	 * <p>Both are signed in, both are competitors by role, and neither is a member in good
	 * standing: one has a record and no number, the other has no record at all (V23).
	 */
	@Test
	void somebodyWhoIsSignedInButNoActiveMemberIsToldTheListIsNotThere() throws Exception {
		assertThat(statusFor(NEVER_PAID))
				.as("somebody who registered and never paid was served who is going")
				.isEqualTo(404);
		assertThat(statusFor(NAMES_NO_MEMBER))
				.as("a competitor's account that names no member was served who is going")
				.isEqualTo(404);
	}

	/**
	 * THE ADMINISTRATION IS SERVED THE LIST WHETHER OR NOT IT RACES, AND WHETHER OR NOT ITS OWN
	 * FEE STANDS.
	 *
	 * <p>PDL, 03.10.2026, recording the owner's choice: „a spisak vidi i administracija", and
	 * section 18, supplemented the same day, names who that is: „administracija (moderatori i
	 * superadmin)". A moderator with no box ticked is a moderator. The one whose own fee has
	 * lapsed is the reader who tells the two questions apart: refused as a member, served as the
	 * administration.
	 */
	@Test
	void theAdministrationIsServedTheListWhetherOrNotItRaces() throws Exception {
		assertThat(db.sql("select count(*) from account_admin_right r join account a"
						+ " on a.id = r.account_id where a.email in (?, ?)")
				.params(MODERATOR, MODERATOR_LAPSED).query(Integer.class).single())
				.as("a moderator of the fixture holds a box, so this would not be about the role")
				.isZero();

		assertThat(statusFor(MODERATOR))
				.as("a moderator who races for nobody was refused the list")
				.isEqualTo(200);
		assertThat(statusFor(MODERATOR_LAPSED))
				.as("a moderator whose own fee has lapsed was refused the list, so it was read as a"
						+ " member's right and not the administration's")
				.isEqualTo(200);
		assertThat(statusFor(SUPERADMIN))
				.as("the superadmin was refused the list")
				.isEqualTo(200);
	}

	/**
	 * A SUPERADMIN NAMED BY AN ADDRESS IN THE SETTINGS IS SERVED THE LIST, THOUGH HIS ROW SAYS
	 * COMPETITOR AND NAMES NO MEMBER.
	 *
	 * <p>The role is the one {@link WhoIsAsking} decided for the request, never the one the
	 * account's row carries: the owner is named by an address and not by anything the portal
	 * writes (PDL P21, 14.09.2026). Read off the row, he would be a competitor with no member
	 * and would be told the list is not there.
	 */
	@Test
	void aSuperadminNamedByAnAddressIsServedTheListThoughHisRowSaysCompetitor() throws Exception {
		assertThat(db.sql("select r.code = 'competitor' and a.competitor_id is null"
								+ " and a.email_confirmed_at is not null"
								+ " from account a join role r on r.id = a.role_id where a.email = ?")
						.param(NAMED_BY_AN_ADDRESS).query(Boolean.class).single())
				.as("the named superadmin's row is not a confirmed competitor with no member, so this"
						+ " case cannot tell the decided role from the row's")
				.isTrue();

		assertThat(statusFor(NAMED_BY_AN_ADDRESS))
				.as("the superadmin named by the settings was refused, so the role was read off his"
						+ " row and not off the request")
				.isEqualTo(200);
	}

	/**
	 * AND WHAT THE ADMINISTRATION IS SERVED IS THE LIST A MEMBER IS SERVED, ROW FOR ROW.
	 *
	 * <p>Who may read differs by reader; what is read does not, so the lapsed member's
	 * announcement is withheld from a moderator exactly as from a member. Compared as a whole,
	 * and over a fixture where that list is not empty.
	 */
	@Test
	void theAdministrationIsServedTheSameListAMemberIs() throws Exception {
		List<Row> member = rowsFor(A_MEMBER);

		assertThat(member).as("the member is served nothing, so the comparison below compares"
				+ " two empty lists").isNotEmpty();
		assertThat(rowsFor(MODERATOR))
				.as("a moderator is served another list than a member is")
				.isEqualTo(member);
		assertThat(rowsFor(SUPERADMIN))
				.as("the superadmin is served another list than a member is")
				.isEqualTo(member);
	}

	/**
	 * ONLY A FUTURE EVENT'S ANNOUNCEMENTS COME BACK.
	 *
	 * <p>„Prijavljen član najavljuje odlazak na BUDUĆI događaj" (PDL P6, 11.08.2026, „Prijavljen
	 * član najavljuje odlazak na budući"), and PDL P5, „DNF i nedolazak se ne evidentiraju" keeps
	 * the portal from ever turning that intention into a record of what really happened: „DNF i
	 * nedolazak se ne evidentiraju".
	 *
	 * <p><b>Read in the league's own time, not the server's nor any other zone ahead of
	 * UTC, which is the whole reason the fixture's moment is the one it is.</b> The
	 * clock this test hands the server reports UTC as ITS OWN zone, where „today" is
	 * still the 14th; in {@code Europe/London}, one hour ahead, it is also still the
	 * 14th; only in Belgrade, two hours ahead, is it already the 15th. An event dated
	 * the 14th is therefore future by the server's zone AND by London's, and past only
	 * by the league's - so this floor rules out both the earlier draft's blind spot
	 * (reading UTC) and the one a review found next (reading any zone that is merely
	 * "ahead of UTC" without being Belgrade's own).
	 */
	@Test
	void onlyAFutureEventsAnnouncementsComeBack() throws Exception {
		assertThat(db.sql("select (timestamptz '" + NOW + "' at time zone 'UTC')::date = date '"
						+ BELGRADE_YESTERDAY + "'"
						+ " and (timestamptz '" + NOW + "' at time zone 'Europe/London')::date"
						+ " = date '" + BELGRADE_YESTERDAY + "'"
						+ " and (timestamptz '" + NOW + "' at time zone 'Europe/Belgrade')::date"
						+ " = date '" + BELGRADE_TODAY + "'")
				.query(Boolean.class).single())
				.as("the clock's moment does not really separate Belgrade from both UTC and London,"
						+ " so the case below measures nothing about reading the wrong one")
				.isTrue();

		assertThat(announced("prosli-dogadjaj", ACTIVE_ONE))
				.as("the clearly past event's announcement was never written, so its absence below"
						+ " proves nothing about the filter")
				.isTrue();

		assertThat(announced("juce-u-beogradu", ACTIVE_ONE))
				.as("the Belgrade-yesterday event's announcement was never written, so its absence"
						+ " below proves nothing about the filter or the zone")
				.isTrue();

		List<Row> rows = rows();

		assertThat(rows)
				.as("the clearly past event answered, and"
						+ " PDL P5, „DNF i nedolazak se ne evidentiraju\" keeps a past intention from"
						+ " becoming a record of what happened")
				.doesNotContain(new Row(raceId("prosli-dogadjaj"), ACTIVE_ONE));

		assertThat(rows)
				.as("an event that is still \"today\" by the server's own UTC zone, and by London's,"
						+ " and already YESTERDAY in Belgrade, answered - so this read a zone other"
						+ " than the league's own")
				.doesNotContain(new Row(raceId("juce-u-beogradu"), ACTIVE_ONE));

		assertThat(rows)
				.as("the event exactly on the boundary did not answer, so the comparison is `>` and"
						+ " not `>=`; a member may still say they are coming to something run today")
				.contains(new Row(raceId("danasnji-dogadjaj"), ACTIVE_ONE));
	}

	/**
	 * A MEMBER WHOSE FEE HAS LAPSED IS NOT AMONG THOSE GOING, even to a clearly future
	 * event - so the date filter above is not why he is missing.
	 *
	 * <p><b>The fourth time this exact leak has been named, after pairs, results and
	 * comments, all on 13.09.2026.</b> {@code attending} carries no name to keep beside
	 * the number the way {@code event_comment.who} does ({@code ADL.md}: „samo par
	 * (eventId, memberNumber)"), so there is no half-answer here: leaving the bare
	 * number in would say, by the DIFFERENCE between this answer and
	 * {@code /api/competitors}, exactly the thing section 3 of the privacy policy puts beside the date of
	 * birth.
	 *
	 * <p><b>The anchor is what makes this a measurement.</b> A member in good standing,
	 * announced for the SAME event, still answers - so this is not a resource that
	 * lost every number, and not a resource that emptied out that one event.
	 */
	@Test
	void aMemberWhoseFeeHasLapsedIsNotAmongThoseGoing() throws Exception {
		assertThat(db.sql("select exists(select 1 from membership m join competitor c on c.id = m.competitor_id"
						+ " where c.member_number = ? and m.season = 2027)").param(LAPSED)
				.query(Boolean.class).single())
				.as("the fixture's lapsed member holds the season that counts, so his absence below would"
						+ " not be about his membership")
				.isFalse();

		assertThat(announced("buduci-dogadjaj-jedan", LAPSED))
				.as("the lapsed member's announcement was never written, so its absence below proves"
						+ " nothing about the membership filter")
				.isTrue();

		List<Row> rows = rows();
		long future = raceId("buduci-dogadjaj-jedan");

		assertThat(rows)
				.as("a member whose fee has lapsed was announced as going, and leaving him in would"
						+ " name, by subtraction against /api/competitors, that his fee is the reason"
						+ " he is not on it")
				.doesNotContain(new Row(future, LAPSED));

		assertThat(rows)
				.as("a member in good standing, announced for the very same event, is also missing -"
						+ " so what is withheld above is the lapsed membership and not the event")
				.contains(new Row(future, ACTIVE_TWO));
	}

	/**
	 * THE WHOLE SET OF SURVIVING ANNOUNCEMENTS IS ANSWERED, EXACTLY.
	 *
	 * <p>Four rows, across three events and three members, read as a complete set
	 * rather than by position - so a query that answered with the FIRST configured
	 * announcement regardless of which was really asked for (a source swapped for
	 * {@code fromFile.getFirst()} rather than joined) would be caught here even though
	 * such a bug could still print a plausible-looking single row.
	 */
	@Test
	void theWholeSetOfSurvivingAnnouncementsIsAnsweredExactly() throws Exception {
		assertThat(rows()).containsExactlyInAnyOrder(
				new Row(raceId("danasnji-dogadjaj"), ACTIVE_ONE),
				new Row(raceId("danasnji-dogadjaj"), ACTIVE_TWO),
				new Row(raceId("buduci-dogadjaj-jedan"), ACTIVE_TWO),
				new Row(raceId("buduci-dogadjaj-dva"), ACTIVE_THREE),
				new Row(raceId(TWO_MORNINGS_SECOND), ACTIVE_THREE),
				new Row(raceId(TWO_RACES_FULL), ACTIVE_TWO),
				new Row(raceId(TWO_RACES_HALF), ACTIVE_TWO));
	}

	/**
	 * AND THE ANSWER IS ORDERED BY EVENT AND THEN BY MEMBER NUMBER.
	 *
	 * <p>The last tie-break so the order is total, the same shape {@code PairApi}
	 * settles a season's pairs by the man's number. The fixture writes its seven
	 * announcements in an order that matches neither this one nor the order the events
	 * or members were created in, so a query with no {@code order by} answers in
	 * whatever order the rows happen to sit in rather than in this one.
	 */
	@Test
	void theAnswerIsOrderedByRaceThenByMemberNumber() throws Exception {
		List<Row> rows = rows();

		assertThat(rows).as("fewer than two rows compares nothing about order")
				.hasSizeGreaterThan(1);

		List<Row> sorted = rows.stream()
				.sorted(Comparator.comparingLong(Row::raceId).thenComparing(Row::memberNumber))
				.toList();

		assertThat(rows)
				.as("the answer is not in order by race and then by member number")
				.containsExactlyElementsOf(sorted);
	}

	/**
	 * THE DAY IS THE RACE'S AND NOT ITS EVENT'S, and the row is the race's and not another race's
	 * of the same event.
	 *
	 * <p>Owner, 28.11.2026 (PDL P6): the planned race „nestaje kad datum trke prođe", and each race of an
	 * event is a switch of its own. The event of two mornings began yesterday in Belgrade, so read off
	 * the EVENT its second race (today) would be gone; read off the race it stands. Its first race is
	 * yesterday and is gone either way. The two members are different, so an answer that put the row of
	 * one race on the other is a pair that is not in the table.
	 */
	@Test
	void theDayIsTheRacesAndTheRowIsTheRacesOwn() throws Exception {
		assertThat(db.sql("select e.date < r.date from race r join btl_event e on e.id = r.event_id"
						+ " where r.name = ?").param(TWO_MORNINGS_SECOND).query(Boolean.class).single())
				.as("the second race is not later than its event, so the case cannot tell the race's day from"
						+ " the event's")
				.isTrue();
		assertThat(announced(TWO_MORNINGS_FIRST, ACTIVE_ONE))
				.as("the first morning's row was never written, so its absence below proves nothing")
				.isTrue();

		List<Row> rows = rows();

		assertThat(rows)
				.as("the race run today in Belgrade did not answer, so the day was read off its event, which"
						+ " began yesterday")
				.contains(new Row(raceId(TWO_MORNINGS_SECOND), ACTIVE_THREE));
		assertThat(rows)
				.as("the race run yesterday in Belgrade answered")
				.doesNotContain(new Row(raceId(TWO_MORNINGS_FIRST), ACTIVE_ONE));
		assertThat(rows)
				.as("a row was answered for the other race of the event of two mornings")
				.doesNotContain(new Row(raceId(TWO_MORNINGS_FIRST), ACTIVE_THREE),
						new Row(raceId(TWO_MORNINGS_SECOND), ACTIVE_ONE));
	}

	/**
	 * ONE MEMBER ON TWO RACES OF ONE EVENT IS TWO ROWS (owner, 28.11.2026, „član sme da najavi više trka
	 * istog događaja"), each naming its own race.
	 */
	@Test
	void oneMemberOnTwoRacesOfOneEventIsTwoRows() throws Exception {
		long half = raceId(TWO_RACES_HALF);
		long full = raceId(TWO_RACES_FULL);

		assertThat(rows().stream().filter((row) -> row.raceId() == half || row.raceId() == full))
				.containsExactlyInAnyOrder(new Row(half, ACTIVE_TWO), new Row(full, ACTIVE_TWO));
	}

	/** Each row this reader is served, with whether a result of that member on that race is in. */
	private Map<String, Boolean> enteredFor(String email) throws Exception {
		String whole = http.perform(get("/api/attendance")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse().getContentAsString();
		Map<Long, String> names = new LinkedHashMap<>();
		db.sql("select id, name from race").query((row, one) -> names.put(row.getLong(1), row.getString(2)))
				.list();
		Map<String, Boolean> out = new LinkedHashMap<>();
		for (JsonNode one : new ObjectMapper().readTree(whole)) {
			assertThat(one.path("resultEntered").isBoolean())
					.as("a row is served without a yes or a no about its result: " + one)
					.isTrue();
			out.put(names.get(one.path("raceId").asLong()) + " " + one.path("memberNumber").asString(),
					one.path("resultEntered").asBoolean());
		}
		return out;
	}

	/**
	 * A RESULT ENTERED ON A PLANNED RACE, AS ANOTHER MEMBER MAY KNOW IT (owner, 07.12.2026, PDL P6,
	 * „Planirana trka nestaje sa liste planiranih": „Kad prodje datum planirane trke ILI kad se clanu
	 * unese rezultat sa planirane trke, ona treba da nestane iz liste planiranih trka na njegovom
	 * profilu", and the one entered counts while it still waits).
	 *
	 * <p>To ANOTHER active member only the counted one is said, because a run still waiting is not
	 * public (PDL, „Javno se ne prikazuje pre verifikacije"); the rows themselves are the same, so the
	 * page of an event and the calendar draw what they did. By the race and by the member: Nikola's
	 * counted run on a race Sofija is going to says nothing about her, and her waiting run on the full
	 * marathon says nothing about the half of the same event.
	 */
	@Test
	void anotherMemberIsToldOnlyOfACountedResult() throws Exception {
		assertThat(enteredFor(A_MEMBER)).containsExactlyInAnyOrderEntriesOf(Map.of(
				DANASNJI + " " + ACTIVE_ONE, false,
				DANASNJI + " " + ACTIVE_TWO, true,
				BUDUCI_JEDAN + " " + ACTIVE_TWO, false,
				BUDUCI_DVA + " " + ACTIVE_THREE, false,
				TWO_MORNINGS_SECOND + " " + ACTIVE_THREE, false,
				TWO_RACES_FULL + " " + ACTIVE_TWO, false,
				TWO_RACES_HALF + " " + ACTIVE_TWO, false));
	}

	/**
	 * THE MEMBER HERSELF IS TOLD OF HER OWN RUN THAT WAITS, and of nobody else's: she sees hers in
	 * „Moji rezultati" (PDL, „član svoj rezultat na čekanju vidi u „Moji rezultati”"), and Vuk's waiting
	 * run on a race of today is no more hers to know than it is any other member's.
	 */
	@Test
	void theMemberHerselfIsToldOfHerOwnWaitingRunAndOfNobodyElses() throws Exception {
		assertThat(enteredFor(ACTIVE_TWO_HERSELF)).containsExactlyInAnyOrderEntriesOf(Map.of(
				DANASNJI + " " + ACTIVE_ONE, false,
				DANASNJI + " " + ACTIVE_TWO, true,
				BUDUCI_JEDAN + " " + ACTIVE_TWO, false,
				BUDUCI_DVA + " " + ACTIVE_THREE, false,
				TWO_MORNINGS_SECOND + " " + ACTIVE_THREE, false,
				TWO_RACES_FULL + " " + ACTIVE_TWO, true,
				TWO_RACES_HALF + " " + ACTIVE_TWO, false));
	}

	/**
	 * THE ONES WHO SEE THE QUEUE OF RESULTS ARE TOLD OF EVERY RUN THAT WAITS: the superadmin and a
	 * moderator who holds {@code queue:results}, who read the waiting run „u redu za proveru" (PDL).
	 * The decision of 07.12.2026 reads „samo kad gleda sam član ili administracija", and its derivation
	 * of the same day narrows the administration to them. A run sent back is not a result, for them
	 * either.
	 */
	@Test
	void theOnesWhoSeeTheQueueOfResultsAreToldOfEveryWaitingRunAndOfNoRefusedOne() throws Exception {
		Map<String, Boolean> expected = Map.of(
				DANASNJI + " " + ACTIVE_ONE, false,
				DANASNJI + " " + ACTIVE_TWO, true,
				BUDUCI_JEDAN + " " + ACTIVE_TWO, false,
				BUDUCI_DVA + " " + ACTIVE_THREE, false,
				TWO_MORNINGS_SECOND + " " + ACTIVE_THREE, true,
				TWO_RACES_FULL + " " + ACTIVE_TWO, true,
				TWO_RACES_HALF + " " + ACTIVE_TWO, false);

		assertThat(enteredFor(MODERATOR_OF_RESULTS)).containsExactlyInAnyOrderEntriesOf(expected);
		assertThat(enteredFor(SUPERADMIN)).containsExactlyInAnyOrderEntriesOf(expected);
	}

	/**
	 * A MODERATOR WITHOUT THE RIGHT TO THE QUEUE OF RESULTS IS TOLD WHAT ANOTHER MEMBER IS TOLD, and
	 * so is one who holds only a right over events: PDL, 30.07.2026, „Moderator vidi samo redove i
	 * entitete za koje ima pravo", and the derivation of 07.12.2026, „moderatoru bez tog prava rezultat
	 * na čekanju se ne računa". He still reads the list (the door is the administration's), only the
	 * waiting half is withheld.
	 */
	@Test
	void aModeratorWithoutTheQueueOfResultsIsToldOnlyOfACountedResult() throws Exception {
		Map<String, Boolean> counted = Map.of(
				DANASNJI + " " + ACTIVE_ONE, false,
				DANASNJI + " " + ACTIVE_TWO, true,
				BUDUCI_JEDAN + " " + ACTIVE_TWO, false,
				BUDUCI_DVA + " " + ACTIVE_THREE, false,
				TWO_MORNINGS_SECOND + " " + ACTIVE_THREE, false,
				TWO_RACES_FULL + " " + ACTIVE_TWO, false,
				TWO_RACES_HALF + " " + ACTIVE_TWO, false);

		assertThat(enteredFor(MODERATOR)).containsExactlyInAnyOrderEntriesOf(counted);
		assertThat(enteredFor(MODERATOR_OF_EVENTS)).containsExactlyInAnyOrderEntriesOf(counted);
	}

	/**
	 * A CLOCK FIXED THE NIGHT BELGRADE CROSSES INTO TOMORROW, standing in for the
	 * server's own clock ({@code WhatTimeItIs}) the same way {@code ResultApiTest}'s
	 * does. It reports {@link ZoneOffset#UTC} on purpose: whoever asks what day it is
	 * has to re-read the instant in the league's own time, and a server that reads
	 * this zone instead calls the 14th what is already the 15th in Belgrade.
	 *
	 * <p>{@link Clock#fixed} already answers {@code withZone} correctly on its own -
	 * the same instant, reported in whichever zone is asked for - so nothing here
	 * needs the mutable wrapper {@code ResultApiTest} uses to move its clock between
	 * cases; every case in this file reads the one moment above.
	 */
	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock aClockFixedTheNightBelgradeCrossesIntoTomorrow() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}
}
