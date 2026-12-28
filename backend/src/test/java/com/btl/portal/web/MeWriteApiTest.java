package com.btl.portal.web;

import com.btl.portal.domain.registration.FormStamp;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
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

import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A MEMBER CHANGING WHAT THE PORTAL SAYS ABOUT HIM, END TO END: which half waits, which
 * half takes effect at once, and what is left standing when neither does.
 *
 * <p><b>NOBODY AND NOTHING HERE IS THE ONLY ONE OF ITS KIND</b>, on every axis an assertion
 * below reads a value along. Each of these is a way this whole file could be green and
 * measure nothing:
 *
 * <ul>
 * <li><b>Eight competitors, and the one who asks in most cases is written THIRD.</b> „The
 * member asking" and „the first member by key" are different rows, so a statement that
 * lost its condition and took the first row instead answers differently.
 * <li><b>EVERY MEMBER'S STANDING TEXT IS DIFFERENT AND NONE OF THEM IS EMPTY.</b> „The old
 * text still stands" measured over an empty one would be the same string as „the column
 * was emptied", and measured over a shared one would be the same string as „somebody
 * else's".
 * <li><b>{@code profile_hidden} starts both ways.</b> Measured over a fixture where
 * everybody is visible, „the switch was not touched" and „the switch was set to false" are
 * one answer; {@link #ALREADY_HIDDEN} is the row that tells them apart, and the case that
 * sends a text and no switch asks him.
 * <li><b>THE NAME ON THE ACCOUNT IS NEVER THE NAME ON THE MEMBER.</b> Every account here
 * is „Roditelj Roditeljevic" and every member has a name of his own, which is the ordinary
 * shape rather than a contrivance: PDL P21 gives a member under sixteen an account his
 * parent holds. The card a moderator reads carries the member's name, and a route reading
 * the account's would be green in any fixture where the two agree.
 * <li><b>Somebody else's text is already waiting, and it is written FIRST.</b> So „this
 * member's waiting text" is never „the only one" and never „the first one".
 * <li><b>The profiles tab holds four different states at once</b> - a waiting text, a
 * waiting PICTURE, a text that was refused, and nothing - and a fifth row waits in another
 * tab entirely. Four different members carry them, so the question „does a text of his wait"
 * has four separate answers to get right.
 * <li><b>The text sent is never the text stored.</b> Every text a case sends that is meant
 * to be accepted carries spaces around it, so an answer echoed off the request and a row
 * read out of the table are two different strings.
 * </ul>
 *
 * <p><b>Authorisation as a rule is not measured here.</b> This route carries no
 * {@link RightIsNeeded} and needs none - every member edits his own profile - so
 * {@code RightsAtTheDoorTest} has nothing to sweep and {@code /api/me} is already named in
 * its snapshot as a path. What IS measured here is what that sweep cannot see either way:
 * that a stranger is refused before the handler runs, and that an account naming no member
 * is answered as though the address were not there.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class MeWriteApiTest {

	/** Written first, never asks for anything, and must never move. */
	private static final String FIRST_WRITTEN = "000100";

	/**
	 * Somebody else, whose text is already waiting and was written FIRST into the queue.
	 *
	 * <p>Hidden, and every case that changes a switch leaves him hidden: „the row this
	 * request changed" and „the first row" are then two different answers.
	 */
	private static final String SOMEONE_ELSE = "000200";

	/** The member most cases ask with, written third. */
	private static final String ME = "000300";

	/** His own text is standing in the queue undecided, so a text sent now overwrites it. */
	private static final String WHOSE_TEXT_WAITS = "000400";

	/** His text was REFUSED, which is the one state that must NOT stop him sending another. */
	private static final String WHOSE_TEXT_WAS_REFUSED = "000500";

	/** What is waiting on him is in another tab altogether, and it stops nothing. */
	private static final String WAITING_IN_ANOTHER_TAB = "000600";

	/** What is waiting on him is a PICTURE, which is not a text and stops nothing. */
	private static final String WHOSE_PICTURE_WAITS = "000700";

	/** Hidden from the start, which is the only row that can say „the switch was not touched". */
	private static final String ALREADY_HIDDEN = "000800";

	private static final String MODERATOR_WHO_DOES_NOT_RACE = "moderator@primer.rs";

	/** Holds the tick that opens the tab this route writes into, and holds a second one. */
	private static final String MODERATOR_OF_PROFILES = "profili@primer.rs";

	/**
	 * The name on EVERY account, and it is on no member.
	 *
	 * <p>PDL P21: a member under sixteen has his account held by a parent, so the two names
	 * differing is the ordinary case. A queue card about a child's profile carries the
	 * child's name.
	 */
	private static final String THE_NAME_ON_THE_ACCOUNT = "Roditelj";

	private static final String THE_SURNAME_ON_THE_ACCOUNT = "Roditeljevic";

	/** The member's own name, which is what a card about his profile must carry. */
	private static final String MY_NAME = "Milica";

	private static final String MY_SURNAME = "Mitrovic";

	/** What stands on {@link #ME}'s profile before any case runs, and it is not empty. */
	private static final String THE_TEXT_ON_MY_PROFILE = "Trcim od 2014. i volim duge staze.";

	/** {@link #WHOSE_TEXT_WAITS}'s words, already in front of a moderator. */
	private static final String THE_TEXT_ALREADY_WAITING = "Prvi tekst koji vec ceka odluku.";

	/** And {@link #SOMEONE_ELSE}'s, written into the queue before anybody else's. */
	private static final String SOMEBODY_ELSES_WAITING_TEXT = "Tudji tekst koji ceka prvi.";

	/**
	 * The member's own form, read off the working tree rather than described.
	 *
	 * <p>The same file {@code WhatRegistrationAsksForTest} reads and the same shape
	 * {@code TeamWriteApiTest} uses for its own form: what a box holds is a fact about a
	 * file, and a number in a comment claiming to know it is worth nothing.
	 */
	private static final Path THE_FORM_HIS_ACCOUNT_IS_ON =
			Path.of("..", "frontend", "src", "forms", "definitions", "registracija.form.json");

	/**
	 * AND THE ONE THE BIOGRAPHY'S BOX STANDS ON, which is a SECOND file since 28.09.2026.
	 *
	 * <p>There was one until that day and there are two now, and the split is the decision
	 * rather than an accident of files: the owner took the biography out of the registration
	 * („Profilna sekcija se sa slikom i svojim recima izbacuje iz registracione forme - to ce
	 * clan popunjavati naknadno kad bude odobren"), so the box a member types his biography
	 * into is no longer on the form he joins with. What did NOT change is the rule under PDL
	 * P11: the limit lives on the FIELD, in a definition, and both layers read that one home.
	 *
	 * <p>So the floor below reads BOTH files and merges them, which is the honest shape of
	 * „every box the server bounds is bounded by the number on the form it stands on".
	 * Pointed at one of the two, it would either stop measuring the biography or stop
	 * measuring the other five.
	 */
	private static final Path THE_FORM_THE_BIOGRAPHY_IS_ON =
			Path.of("..", "frontend", "src", "forms", "definitions", "profil.form.json");

	private static final String THE_PROFILES_TAB = "profiles";

	/**
	 * An address of the same shape that maps nothing, which every refusal here is compared
	 * against rather than compared with a number written down.
	 */
	private static final String NOTHING_IS_THERE = "/api/nema-ovoga";

	/* A form opened long ago, so that what each case measures is what it says and not the shortest time
	   of filling one in (RegistrationFromAMachineTest measures that). */
	@Autowired
	private FormStamp opened;

	@Autowired
	private Clock clock;

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private int issued;

	@BeforeEach
	void eightMembersInFiveDifferentStates() {
		competitor(FIRST_WRITTEN, "Prvi", "Prvic", "Prvi upisan i nikada ne pita nista.", false);
		competitor(SOMEONE_ELSE, "Sasa", "Sasic", "Tudja biografija koja stoji na tudjem profilu.",
				true);
		competitor(ME, MY_NAME, MY_SURNAME, THE_TEXT_ON_MY_PROFILE, false);
		competitor(WHOSE_TEXT_WAITS, "Vera", "Veric", "Biografija onoga ciji tekst ceka.", false);
		competitor(WHOSE_TEXT_WAS_REFUSED, "Ognjen", "Ognjenic", "Biografija onoga ko je odbijen.",
				true);
		competitor(WAITING_IN_ANOTHER_TAB, "Tamara", "Tamic", "Biografija onoga ko ceka u timovima.",
				false);
		competitor(WHOSE_PICTURE_WAITS, "Pavle", "Pavlic", "Biografija onoga cija slika ceka.",
				false);
		competitor(ALREADY_HIDDEN, "Helena", "Helenic", "Biografija onoga ko je vec skriven.", true);

		account("prvi@primer.rs", FIRST_WRITTEN);
		account("neko-drugi@primer.rs", SOMEONE_ELSE);
		account("ja@primer.rs", ME);
		account("tekst-ceka@primer.rs", WHOSE_TEXT_WAITS);
		account("odbijen@primer.rs", WHOSE_TEXT_WAS_REFUSED);
		account("drugi-red@primer.rs", WAITING_IN_ANOTHER_TAB);
		account("slika-ceka@primer.rs", WHOSE_PICTURE_WAITS);
		account("vec-skriven@primer.rs", ALREADY_HIDDEN);

		moderatorWithNoCompetitor(MODERATOR_WHO_DOES_NOT_RACE);
		moderatorWithNoCompetitor(MODERATOR_OF_PROFILES);

		/* TWO TICKS AND NOT ONE, which is `RightsAtTheDoorTest`'s own reason: with a single
		   tick apiece, „holds any right at all" and „holds THIS right" give the same answer
		   on every request. */
		ticked(MODERATOR_OF_PROFILES, "entity:members", "entity:teams");

		/* WRITTEN FIRST INTO THE QUEUE, so „the text this member is waiting on" is never
		   „the first row" and never „the only one". */
		waitingText(SOMEONE_ELSE, SOMEBODY_ELSES_WAITING_TEXT);
		waitingText(WHOSE_TEXT_WAITS, THE_TEXT_ALREADY_WAITING);

		/* THE THREE STATES THAT MUST NOT BE MISTAKEN FOR A WAITING TEXT. */
		refusedText(WHOSE_TEXT_WAS_REFUSED, "Tekst koji je moderator odbio.");
		waitingInTeams(WAITING_IN_ANOTHER_TAB, "Timocka trkacka druzina");
		waitingPicture(WHOSE_PICTURE_WAITS);
	}

	private void competitor(String number, String first, String last, String bio, boolean hidden) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, "
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, ?, ?, 'F', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, "
						+ " ?, ?, ?, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-01-01 10:00:00+00')")
				.params(number, first, last, String.format("%016x", ++issued), bio, hidden)
				.update();

		/* ACTIVE BY THE SEASON HE HOLDS AND NOT BY THE FLAG, which is written false on purpose: since AF-1
		   nothing reads it, and a reader that did would turn him away. */
		HeldOn.activeAt(db, number, ZonedDateTime.now());
	}

	/** An account whose NAME is nobody's member name, for the reason at the head of this file. */
	private void account(String email, String memberNumber) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values"
						+ " (?, ?, ?, (select id from role where code = 'competitor'),"
						+ " (select id from competitor where member_number = ?))")
				.params(THE_NAME_ON_THE_ACCOUNT, THE_SURNAME_ON_THE_ACCOUNT, email, memberNumber)
				.update();

		openSession(email);
	}

	/** An account naming no member at all, which V23 calls the ordinary case for a moderator. */
	private void moderatorWithNoCompetitor(String email) {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Moderator', 'Bezimeni', ?, (select id from role where code = 'moderator'))")
				.param(email).update();

		openSession(email);
	}

	private void ticked(String email, String... rights) {
		for (String right : rights) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(email, right).update();
		}
	}

	private void openSession(String email) {
		SecretToken session = SecretToken.fresh();
		Instant issuedAt = Instant.now();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(issuedAt.minus(Duration.ofDays(1))),
						Timestamp.from(issuedAt), Timestamp.from(issuedAt.plus(SessionLife.LASTS)))
				.update();

		sessions.put(email, session);
	}

	/** Somebody's text standing in the profiles tab, queued the way V9 queues one. */
	private void waitingText(String memberNumber, String text) {
		db.sql("insert into verification (queue, competitor_id, subject, body)"
						+ " values (?, (select id from competitor where member_number = ?),"
						+ " 'Neko Nekic', ?)")
				.params(THE_PROFILES_TAB, memberNumber, text).update();
	}

	/**
	 * A text that has been REFUSED, which V9 says stands in the table for ever.
	 *
	 * <p>{@code decided_at}, {@code decided_by_name} and {@code reason} are all three
	 * required together: {@code verification_decided_says_when},
	 * {@code verification_decided_says_who} and {@code verification_refusal_says_why} are
	 * biconditionals, so a row refused with half of them is a row the database will not
	 * hold.
	 */
	private void refusedText(String memberNumber, String text) {
		db.sql("insert into verification (queue, competitor_id, subject, body, state, decided_at,"
						+ " decided_by_name, reason)"
						+ " values (?, (select id from competitor where member_number = ?),"
						+ " 'Neko Nekic', ?, 'rejected', timestamptz '2026-09-01 10:00:00+00',"
						+ " 'Moderator Bezimeni', 'Napisi nesto o trcanju, a ne o poslu.')")
				.params(THE_PROFILES_TAB, memberNumber, text).update();
	}

	/** A row waiting in a tab that is not this route's at all. */
	private void waitingInTeams(String memberNumber, String subject) {
		db.sql("insert into verification (queue, competitor_id, subject, body)"
						+ " values ('teams', (select id from competitor where member_number = ?), ?, '')")
				.params(memberNumber, subject).update();
	}

	/**
	 * A PICTURE waiting in the profiles tab, which is the other half of that tab.
	 *
	 * <p>PDL P28a, 06.08.2026 puts biographies and pictures in one row, „isti clan, isti
	 * profil, dve stavke koje moderator gleda zajedno", and {@code photo_id} is what the
	 * schema offers to tell the two apart.
	 */
	private void waitingPicture(String memberNumber) {
		String digest = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

		db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
				+ " values ('image/jpeg', 40960, ?, 0.3, 0.7, 0.45)").param(digest).update();

		db.sql("insert into verification (queue, competitor_id, subject, body, photo_id)"
						+ " values (?, (select id from competitor where member_number = ?),"
						+ " 'Neko Nekic', '', (select id from photo where digest = ?))")
				.params(THE_PROFILES_TAB, memberNumber, digest).update();
	}

	private String cookieOf(String memberNumber) {
		return sessions.get(db.sql("select a.email from account a join competitor c"
						+ " on c.id = a.competitor_id where c.member_number = ?")
				.param(memberNumber).query(String.class).single()).secret();
	}

	/**
	 * The ordinary request, built out of the record so its own shape is what is sent.
	 *
	 * <p>Since 24.09.2026 the record carries the personal fields too, and this helper leaves
	 * every one of them null - which is exactly what the cases that use it are about: a
	 * request that names only the biography and the switch must go on behaving as it did
	 * before a single personal field existed. {@link #changing} is the one that names them.
	 */
	private String change(String bio, Boolean profileHidden) {
		return mapper.writeValueAsString(new MeWriteApi.Change(bio, profileHidden, null, null,
				null, null, null, null, null, null, null, null));
	}

	/**
	 * A request naming ONLY the fields given, spelt as the form spells them.
	 *
	 * <p>Written as a map rather than through the record, because half of what these cases
	 * send is deliberately NOT on the record - a date of birth is what the refusal is about -
	 * and because „the field was left out" and „the field was sent as null" have to be two
	 * different requests here, which a record cannot express through Jackson.
	 */
	private String changing(Object... namesAndValues) {
		Map<String, Object> body = new LinkedHashMap<>();

		for (int i = 0; i < namesAndValues.length; i += 2) {
			body.put(String.valueOf(namesAndValues[i]), namesAndValues[i + 1]);
		}

		return mapper.writeValueAsString(body);
	}

	private MockHttpServletResponse changeAs(String memberNumber, String body) throws Exception {
		return sent(body, new Cookie(SessionCookie.NAME, cookieOf(memberNumber)));
	}

	private MockHttpServletResponse changeAs(String memberNumber, String bio, Boolean hidden)
			throws Exception {

		return changeAs(memberNumber, change(bio, hidden));
	}

	/**
	 * @param carrying the session, or null for somebody who has none - which is not the same
	 *                 request with an empty list of cookies but a request with no cookie
	 *                 header at all, the way a browser that has never signed in sends one
	 */
	private MockHttpServletResponse sent(String body, Cookie carrying) throws Exception {
		MockHttpServletRequestBuilder asking = put("/api/me").with(csrf())
				.contentType(MediaType.APPLICATION_JSON).content(body);

		return http.perform(carrying == null ? asking : asking.cookie(carrying))
				.andReturn().getResponse();
	}

	private JsonNode answerIn(MockHttpServletResponse answer) throws Exception {
		return mapper.readTree(answer.getContentAsString());
	}

	private String reasonIn(MockHttpServletResponse answer) throws Exception {
		return answerIn(answer).path("reason").asString();
	}

	private long competitorId(String memberNumber) {
		return db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).single();
	}

	/** One member's two columns, read back out of the row as a pair. */
	private List<Object> profileOf(String memberNumber) {
		return db.sql("select bio, profile_hidden from competitor where member_number = ?")
				.param(memberNumber)
				.query((row, one) -> List.<Object>of(row.getString(1), row.getBoolean(2)))
				.single();
	}

	/** One queue row read back whole, in a fixed order. */
	private List<Object> queueRowNumbered(long id) {
		return db.sql("select queue, competitor_id, subject, body, state,"
						+ " photo_id, decided_at, reason from verification where id = ?")
				.param(id)
				.query((row, one) -> List.of(row.getString(1), row.getObject(2), row.getString(3),
						row.getString(4), row.getString(5), String.valueOf(row.getObject(6)),
						String.valueOf(row.getObject(7)), String.valueOf(row.getObject(8))))
				.single();
	}

	private List<String> textsWaitingFor(String memberNumber) {
		return db.sql("select body from verification where queue = ? and state = 'waiting'"
						+ " and photo_id is null and competitor_id ="
						+ " (select id from competitor where member_number = ?)"
						+ " order by raised_at, id")
				.params(THE_PROFILES_TAB, memberNumber)
				.query(String.class).list();
	}

	private long howManyRowsInTheQueue() {
		return db.sql("select count(*) from verification").query(Long.class).single();
	}

	// ------------------------------------------------------------------------------------

	/**
	 * THE FIXTURE SAYS WHAT IT CLAIMS TO SAY, asked of the database rather than trusted from
	 * the constants above.
	 *
	 * <p>Every assertion in this file rests on one of these, and each of them is a way the
	 * whole file could measure nothing: a member who is first by key makes „his own row"
	 * unmeasurable, an empty standing text makes „the old words still stand" the same string
	 * as „the column was emptied", an account whose name matches the member's makes the
	 * subject unmeasurable, and a fixture where everybody is visible cannot tell „not
	 * touched" from „set to false".
	 */
	@Test
	void theFixtureSeparatesTheAxesItSaysItSeparates() {
		assertThat(competitorId(ME))
				.as("the member every case asks with is the first row in the table, so a statement"
						+ " that lost its condition and took the first member answers the same way")
				.isGreaterThan(competitorId(FIRST_WRITTEN))
				.isGreaterThan(competitorId(SOMEONE_ELSE));

		assertThat(db.sql("select count(distinct bio) from competitor").query(Long.class).single())
				.as("two members share a standing text, so the words that came back could be"
						+ " somebody else's and nothing would say so")
				.isEqualTo(8);

		assertThat(db.sql("select count(*) from competitor where btrim(bio) = ''")
				.query(Long.class).single())
				.as("somebody's standing text is empty, and empty is the same string as a column"
						+ " that was emptied")
				.isZero();

		assertThat(db.sql("select count(distinct profile_hidden) from competitor")
				.query(Long.class).single())
				.as("every member starts on the same side of the switch, so a switch that was not"
						+ " touched and one that was set to that value cannot be told apart")
				.isEqualTo(2);

		assertThat(db.sql("select count(*) from account a join competitor c on c.id ="
						+ " a.competitor_id where a.first_name = c.first_name")
				.query(Long.class).single())
				.as("an account carries the same name as the member it names, so a card built out"
						+ " of the account would be right by accident")
				.isZero();

		assertThat(db.sql("select min(id) from verification").query(Long.class).single())
				.as("the first row in the queue is not somebody else's, so this member's waiting"
						+ " text and the first waiting text of all are the same row")
				.isEqualTo(db.sql("select min(id) from verification where competitor_id = ?")
						.param(competitorId(SOMEONE_ELSE)).query(Long.class).single());

		assertThat(textsWaitingFor(ME))
				.as("the member every case asks with already has a text waiting, so the ordinary"
						+ " case below is measuring an overwrite")
				.isEmpty();

		assertThat(textsWaitingFor(WHOSE_TEXT_WAITS))
				.as("the member whose waiting text is overwritten has none waiting")
				.containsExactly(THE_TEXT_ALREADY_WAITING);

		assertThat(db.sql("select state from verification where competitor_id = ?")
				.param(competitorId(WHOSE_TEXT_WAS_REFUSED)).query(String.class).list())
				.as("the refused member's row is not refused at all, so the case saying a decision"
						+ " is no bar measures nothing")
				.containsExactly("rejected");

		assertThat(db.sql("select queue from verification where competitor_id = ?")
				.param(competitorId(WAITING_IN_ANOTHER_TAB)).query(String.class).list())
				.as("the row meant to be in another tab is in this one")
				.containsExactly("teams");

		assertThat(db.sql("select count(*) from verification where queue = ? and photo_id is not"
						+ " null and competitor_id = ?")
				.params(THE_PROFILES_TAB, competitorId(WHOSE_PICTURE_WAITS))
				.query(Long.class).single())
				.as("the row meant to carry a picture carries none, so a guard that reads"
						+ " photo_id is being asked nothing")
				.isOne();

		assertThat(profileOf(ALREADY_HIDDEN).get(1))
				.as("the one member who is meant to start hidden is not hidden")
				.isEqualTo(true);
	}

	/**
	 * THE ORDINARY ERRAND: THE TEXT GOES TO A MODERATOR AND THE PROFILE KEEPS THE APPROVED
	 * WORDS.
	 *
	 * <p>PDL P11, 12.08.2026, of the picture and therefore of the other half of the same
	 * queue row: „Dok nova slika ceka, na profilu stoji ona koja je odobrena."
	 */
	@Test
	void aTextGoesToTheQueueAndTheProfileKeepsTheWordsThatWereApproved() throws Exception {
		MockHttpServletResponse answer =
				changeAs(ME, "  Trcim od 2014. i sada trcim ultramaratone.  ", null);

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(answerIn(answer).path("bio").asString())
				.as("the answer handed back the words that are WAITING as though they were the"
						+ " profile's, which is the portal publishing an unapproved text through"
						+ " its own server")
				.isEqualTo(THE_TEXT_ON_MY_PROFILE);

		assertThat(profileOf(ME))
				.as("the profile took the new words at once, so nobody approves anything")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, false));

		assertThat(textsWaitingFor(ME))
				.as("the text was stored as it arrived rather than as it is kept, or it did not"
						+ " reach the queue at all")
				.containsExactly("Trcim od 2014. i sada trcim ultramaratone.");

		assertThat(answerIn(answer).path("waiting").asLong())
				.as("the answer does not name the row now standing, so the member is told nothing"
						+ " about what became of his words")
				.isEqualTo(db.sql("select id from verification where competitor_id = ?"
								+ " and queue = ? and state = 'waiting'")
						.params(competitorId(ME), THE_PROFILES_TAB).query(Long.class).single());

		assertThat(profileOf(SOMEONE_ELSE))
				.as("somebody else's profile moved")
				.isEqualTo(List.of("Tudja biografija koja stoji na tudjem profilu.", true));

		assertThat(textsWaitingFor(SOMEONE_ELSE))
				.as("somebody else's waiting text moved, and his was already there before this"
						+ " request - so his waiting text was no bar to this one either")
				.containsExactly(SOMEBODY_ELSES_WAITING_TEXT);
	}

	/**
	 * AND THE CARD CARRIES THE MEMBER'S OWN NAME, WHICH IS NOT THE NAME ON HIS ACCOUNT.
	 *
	 * <p>V9 makes {@code subject} NOT NULL because it „carries the name in every case", and
	 * PDL P21 is why the two names differ in the ordinary case: a member under sixteen has
	 * his account held by a parent. A moderator judging a child's profile is shown the
	 * child.
	 */
	@Test
	void theCardCarriesTheMembersOwnNameAndNotTheNameOnHisAccount() throws Exception {
		MockHttpServletResponse answer = changeAs(ME, "  Nove reci o meni.  ", null);

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(queueRowNumbered(answerIn(answer).path("waiting").asLong()))
				.as("the row a moderator will read is not the one this route says it wrote, or it"
						+ " carries somebody's account name, or a state and a decision this route"
						+ " has no business writing")
				.isEqualTo(List.of(THE_PROFILES_TAB, competitorId(ME),
						MY_NAME + " " + MY_SURNAME, "Nove reci o meni.", "waiting",
						"null", "null", "null"));
	}

	/**
	 * AND THE ROW REALLY REACHES THE MODERATOR WHO HOLDS THAT TAB.
	 *
	 * <p>Asked of {@code GET /api/verification} rather than of the column this route wrote,
	 * which is a second source for one fact: the tab name is checked by whether the row
	 * comes out for somebody holding {@code entity:members}, and V9 generates
	 * {@code right_code} out of it, so a tab nobody may moderate is a row the key refuses.
	 */
	@Test
	void theWaitingTextReachesWhoeverHoldsTheProfilesTab() throws Exception {
		assertThat(changeAs(ME, "  Tekst za moderatora.  ", null).getStatus()).isEqualTo(200);

		JsonNode queues = mapper.readTree(http.perform(get("/api/verification")
						.cookie(new Cookie(SessionCookie.NAME,
								sessions.get(MODERATOR_OF_PROFILES).secret())))
				.andReturn().getResponse().getContentAsString());

		/* The answer is a flat list of items since 22.09.2026 and the tab is on the item;
		   it used to be a row per tab with a `waiting` array under it. Read the old way
		   this loop found no tab to walk into and quietly compared an EMPTY list, which is
		   a shape change reaching a case that is not about shapes at all. */
		List<String> onTheProfilesTab = new ArrayList<>();

		for (JsonNode item : queues) {
			if (THE_PROFILES_TAB.equals(item.path("queue").asString())) {
				onTheProfilesTab.add(item.path("body").asString());
			}
		}

		assertThat(onTheProfilesTab)
				.as("the profiles tab came back empty, so the assertion below would be measuring"
						+ " the shape of this walk rather than where the text went")
				.isNotEmpty();

		assertThat(onTheProfilesTab)
				.as("what the member sent never reached the tab a moderator works in, so it waits"
						+ " where nobody looks")
				.contains("Tekst za moderatora.");
	}

	/**
	 * THE SWITCH TAKES EFFECT AT ONCE AND NOBODY IS ASKED ABOUT IT.
	 *
	 * <p>PDL P23, 06.09.2026: „Skrivanje profila se pravi. Jedno polje na clanu i jedan
	 * prekidac u Podesavanjima." Nothing decided that it waits, and there is nothing about
	 * it to judge.
	 *
	 * <p><b>And it asserts that the TEXT was not touched</b>, which is the half a case
	 * changing both things at once cannot claim.
	 */
	@Test
	void theSwitchTakesEffectAtOnceAndAsksNobody() throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = changeAs(ME, null, true);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answerIn(answer).path("profileHidden").asBoolean())
				.as("the answer does not say the switch was applied, so the one half of this"
						+ " request that did take effect is the half nobody is told about")
				.isTrue();

		assertThat(profileOf(ME))
				.as("the switch did not move, or the text moved with it")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, true));

		assertThat(howManyRowsInTheQueue())
				.as("hiding a profile put something in front of a moderator, and no decision"
						+ " anywhere says it waits for one")
				.isEqualTo(before);

		assertThat(answerIn(answer).path("waiting").isNull())
				.as("the answer names a waiting text although this member has none")
				.isTrue();
	}

	/** And the same road back: unhiding is the member's own choice too. */
	@Test
	void unhidingTakesEffectAtOnceToo() throws Exception {
		MockHttpServletResponse answer = changeAs(ALREADY_HIDDEN, null, false);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(answerIn(answer).path("profileHidden").asBoolean()).isFalse();
		assertThat(profileOf(ALREADY_HIDDEN).get(1))
				.as("a member who asked to be visible again is still hidden")
				.isEqualTo(false);
	}

	/**
	 * A TEXT SENT WITH NO SWITCH LEAVES A HIDDEN PROFILE HIDDEN.
	 *
	 * <p>This is the case a primitive {@code boolean} cannot pass. Jackson leaves one at
	 * {@code false} for a field nobody sent, so a member mending a sentence would publish
	 * the page he chose to keep from visitors - PDL P23's whole subject and a promise the
	 * privacy policy makes. Asked of the one member who starts hidden, because on anybody
	 * else „not touched" and „set to false" are the same answer.
	 */
	@Test
	void aTextSentWithNoSwitchLeavesAHiddenProfileHidden() throws Exception {
		MockHttpServletResponse answer = changeAs(ALREADY_HIDDEN, "  Samo menjam reci.  ", null);

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(profileOf(ALREADY_HIDDEN).get(1))
				.as("a member who changed only his words was published to every visitor")
				.isEqualTo(true);

		assertThat(answerIn(answer).path("profileHidden").asBoolean())
				.as("the answer told him his profile is open, which the row does not say")
				.isTrue();
	}

	/** Both at once, and each half goes its own way inside one request. */
	@Test
	void bothAtOnceAndEachHalfGoesItsOwnWay() throws Exception {
		MockHttpServletResponse answer = changeAs(ME, "  I reci i prekidac.  ", true);

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(profileOf(ME))
				.as("the switch did not take effect, or the text did")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, true));

		assertThat(textsWaitingFor(ME))
				.as("the text did not reach the queue although the switch was applied")
				.containsExactly("I reci i prekidac.");
	}

	/**
	 * A TEXT SENT WHILE ONE WAITS OVERWRITES IT, ON THE SAME ROW.
	 *
	 * <p>Owner, PDL P11, 18.10.2026 (the entry of 19.09.2026 that answered 409 is struck there as
	 * OBORENO): „Dok tekst o sebi čeka odobrenje, član ga vidi u Podešavanjima sa oznakom da čeka i
	 * može da ga ispravi pre odluke", and, shown the cost, that the new text overwrites the one that
	 * waits „isti red, isto mesto u redu", as a picture does.
	 *
	 * <p><b>Four things are held, each by its own mutation.</b> The answer is 200 and not 409. The
	 * queue holds ONE text of his and it is the new one, stripped. It is the SAME ROW: the key and
	 * {@code raised_at} - his place in the queue - are what they were, and a row deleted and written
	 * again would pass the first two. And the hold a moderator has on the row is still there, which is
	 * what the owner's cost ("moderatoru se tekst menja ispod ruke") presupposes: a row that vanished
	 * from under the moderator would take the hold with it.
	 *
	 * <p>The text that STANDS on the profile is not touched (PDL P11, 12.08.2026), and nobody else's
	 * waiting text is: {@link #SOMEONE_ELSE} has one written first.
	 */
	@Test
	void aTextSentWhileOneWaitsOverwritesItOnTheSameRow() throws Exception {
		long row = db.sql("select id from verification where competitor_id = ? and state = 'waiting'"
						+ " and photo_id is null").param(competitorId(WHOSE_TEXT_WAITS))
				.query(Long.class).single();
		String raisedAt = db.sql("select raised_at::text from verification where id = ?").param(row)
				.query(String.class).single();

		db.sql("insert into verification_lock (verification_id, held_by, held_until) values (?,"
						+ " (select id from account where email = ?), now() + interval '10 minutes')")
				.params(row, MODERATOR_OF_PROFILES).update();

		MockHttpServletResponse answer = changeAs(WHOSE_TEXT_WAITS, "  Ispravljen tekst.  ", null);

		assertThat(answer.getStatus())
				.as("a text sent over one that waits is refused, which the owner struck on 18.10.2026")
				.isEqualTo(200);

		assertThat(textsWaitingFor(WHOSE_TEXT_WAITS))
				.as("the queue does not hold exactly the new text of his")
				.containsExactly("Ispravljen tekst.");
		assertThat(db.sql("select count(*) from verification where competitor_id = ?")
				.param(competitorId(WHOSE_TEXT_WAITS)).query(Long.class).single())
				.as("a second row was made beside the one that waited")
				.isOne();
		assertThat(db.sql("select id from verification where competitor_id = ?")
				.param(competitorId(WHOSE_TEXT_WAITS)).query(Long.class).single())
				.as("the row was deleted and opened again, so it is not the row the moderator holds")
				.isEqualTo(row);
		assertThat(db.sql("select raised_at::text from verification where id = ?").param(row)
				.query(String.class).single())
				.as("the member went to the back of the queue for mending a word")
				.isEqualTo(raisedAt);
		assertThat(db.sql("select count(*) from verification_lock where verification_id = ?")
				.param(row).query(Long.class).single())
				.as("the hold a moderator had on the row went with the old words")
				.isOne();
		assertThat(answerIn(answer).path("waiting").asLong())
				.as("the answer names another row than the one his words are in")
				.isEqualTo(row);
		assertThat(answerIn(answer).path("bio").asString())
				.as("the unapproved words are what the answer says stands on his profile")
				.isEqualTo("Biografija onoga ciji tekst ceka.");
		assertThat(textsWaitingFor(SOMEONE_ELSE))
				.as("somebody else's waiting text was overwritten by his")
				.containsExactly(SOMEBODY_ELSES_WAITING_TEXT);
	}

	/**
	 * A CORRECTION THAT CARRIES THE SWITCH MOVES BOTH, AND THEY ARE ONE REQUEST.
	 *
	 * <p>Both halves are written by one request in one transaction: the switch takes effect at once
	 * and the words overwrite what waits. The old order of the questions (the conflict asked before
	 * either half was written, so that a refusal committed nothing) has no counterpart now, because
	 * nothing is refused.
	 */
	@Test
	void aCorrectionThatCarriesTheSwitchMovesBoth() throws Exception {
		MockHttpServletResponse answer =
				changeAs(WHOSE_TEXT_WAITS, "  Ispravljen tekst sa prekidacem.  ", true);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(profileOf(WHOSE_TEXT_WAITS).get(1))
				.as("the switch did not take effect with the correction")
				.isEqualTo(true);
		assertThat(textsWaitingFor(WHOSE_TEXT_WAITS)).containsExactly("Ispravljen tekst sa prekidacem.");
	}

	/**
	 * WHAT WAITS IS WHAT HIS NEXT VISIT IS HANDED, AND THE PROFILE KEEPS WHAT STANDS.
	 *
	 * <p>Owner, 18.10.2026: the member sees his waiting text in the Settings with a mark that it
	 * waits; „na profilu se do odobrenja vidi stari, odobren tekst". The two are two fields of
	 * {@code GET /api/me}: {@code bioWaiting} is the words that wait and {@code bio} is the approved
	 * ones, and they are read off the table after each write. Compared along three moments - a text
	 * nobody has decided, a correction of it, and a deletion of the standing words - so a route that
	 * answered one for the other is told by the value.
	 */
	@Test
	void whatWaitsIsHandedBackAndTheProfileKeepsWhatStands() throws Exception {
		assertThat(hisOwnRecord(ME).has("bioWaiting"))
				.as("a member with nothing waiting is handed words that wait")
				.isFalse();

		assertThat(changeAs(ME, "  Prva verzija.  ", null).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("bioWaiting").asString())
				.as("the next visit is not handed the words that wait")
				.isEqualTo("Prva verzija.").isEqualTo(textsWaitingFor(ME).getFirst());
		assertThat(hisOwnRecord(ME).path("bio").asString())
				.as("the words that wait are what stands on his profile")
				.isEqualTo(THE_TEXT_ON_MY_PROFILE);
		assertThat(rowOnTheList(ME).path("bio").asString())
				.as("the profile list shows the words that wait")
				.isEqualTo(THE_TEXT_ON_MY_PROFILE);

		assertThat(changeAs(ME, "  Druga verzija.  ", null).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("bioWaiting").asString()).isEqualTo("Druga verzija.");
		assertThat(textsWaitingFor(ME)).containsExactly("Druga verzija.");

		/* Taken down while the correction waits: the deletion is his right and stands at once, and
		   it does not withdraw the words that wait. */
		assertThat(changeAs(ME, "", null).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("bio").asString()).isEmpty();
		assertThat(hisOwnRecord(ME).path("bioWaiting").asString())
				.as("a deletion of what stands withdrew the words that wait")
				.isEqualTo("Druga verzija.");
	}

	/**
	 * THE WORDS THAT WAIT ARE HIS OWN AND NOBODY ELSE'S.
	 *
	 * <p>{@link #SOMEONE_ELSE} and {@link #WHOSE_TEXT_WAITS} both have a text waiting and each is
	 * handed his own; {@link #ME} has none and is handed none, so neither "the first row" nor "any
	 * waiting text" can pass for his.
	 */
	@Test
	void theWordsThatWaitAreNeverAnotherMembers() throws Exception {
		assertThat(hisOwnRecord(WHOSE_TEXT_WAITS).path("bioWaiting").asString())
				.isEqualTo(THE_TEXT_ALREADY_WAITING);
		assertThat(hisOwnRecord(SOMEONE_ELSE).path("bioWaiting").asString())
				.isEqualTo(SOMEBODY_ELSES_WAITING_TEXT);
		assertThat(hisOwnRecord(ME).has("bioWaiting")).isFalse();
		assertThat(hisOwnRecord(WHOSE_TEXT_WAS_REFUSED).has("bioWaiting"))
				.as("a text that was decided is handed back as one that waits")
				.isFalse();
		assertThat(hisOwnRecord(WAITING_IN_ANOTHER_TAB).has("bioWaiting"))
				.as("a row of another tab is handed back as his words")
				.isFalse();
		assertThat(hisOwnRecord(WHOSE_PICTURE_WAITS).has("bioWaiting"))
				.as("a picture that waits is handed back as his words")
				.isFalse();
	}

	/**
	 * A TEXT THAT WAS REFUSED IS NO BAR TO SENDING ANOTHER, WHICH IS THE WHOLE ERRAND.
	 *
	 * <p>Owner, PDL P22, 15.08.2026: the panel exists because „odbijena biografija stizala
	 * clanu uz razlog, a clan nije imao gde da napise novu... odbijanje se vraca, clan
	 * ispravi i posalje ponovo". A guard written over the tab rather than over
	 * {@code state = 'waiting'} shuts the one door this route was built to open.
	 */
	@Test
	void aTextThatWasRefusedIsNoBarToSendingAnother() throws Exception {
		MockHttpServletResponse answer =
				changeAs(WHOSE_TEXT_WAS_REFUSED, "  Ispravljen tekst o trcanju.  ", null);

		assertThat(answer.getStatus())
				.as("a member whose text was refused cannot send a new one, which is the errand"
						+ " this whole route was asked for")
				.isEqualTo(200);

		assertThat(textsWaitingFor(WHOSE_TEXT_WAS_REFUSED))
				.containsExactly("Ispravljen tekst o trcanju.");

		assertThat(db.sql("select count(*) from verification where state = 'rejected'"
						+ " and competitor_id = ?")
				.param(competitorId(WHOSE_TEXT_WAS_REFUSED)).query(Long.class).single())
				.as("the refused row was taken away, and V9 says a decided row stands for ever")
				.isOne();
	}

	/**
	 * AND NEITHER IS A TEXT THAT WAS APPROVED, which is the other half of „decided".
	 *
	 * <p>The case above holds a REFUSED text, and a decided text has two states. Since V53 the rule
	 * has a second home, {@code verification_one_text_waits_per_member}, and a condition that read
	 * „not refused" instead of „waiting" would let every member whose text was ever approved send
	 * nothing again: the refused case alone cannot tell those two conditions apart. A member who
	 * mends the words a moderator already let through is the ordinary case, not a curiosity.
	 */
	@Test
	void aTextThatWasApprovedIsNoBarToSendingAnother() throws Exception {
		db.sql("insert into verification (queue, competitor_id, subject, body, state, decided_at,"
						+ " decided_by_name)"
						+ " values (?, ?, 'Neko Nekic', 'Tekst koji je moderator pustio.', 'approved',"
						+ " timestamptz '2026-09-01 10:00:00+00', 'Moderator Bezimeni')")
				.params(THE_PROFILES_TAB, competitorId(ME)).update();

		MockHttpServletResponse answer = changeAs(ME, "  Nov tekst posle odobrenog.  ", null);

		assertThat(answer.getStatus())
				.as("a member whose text was approved cannot send another, so an approval shuts"
						+ " the panel for good")
				.isEqualTo(200);

		assertThat(textsWaitingFor(ME)).containsExactly("Nov tekst posle odobrenog.");

		assertThat(db.sql("select count(*) from verification where state = 'approved'"
						+ " and competitor_id = ?")
				.param(competitorId(ME)).query(Long.class).single())
				.as("the approved row was taken away, and V9 says a decided row stands for ever")
				.isOne();
	}

	/** Something waiting in ANOTHER tab is not this member's text waiting. */
	@Test
	void aRowWaitingInAnotherTabIsNoBar() throws Exception {
		MockHttpServletResponse answer =
				changeAs(WAITING_IN_ANOTHER_TAB, "  Tekst dok tim ceka.  ", null);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(textsWaitingFor(WAITING_IN_ANOTHER_TAB))
				.containsExactly("Tekst dok tim ceka.");
	}

	/**
	 * AND A PICTURE WAITING IS NOT A TEXT WAITING, ALTHOUGH THEY SHARE A TAB.
	 *
	 * <p>PDL P28a, 06.08.2026 puts both in one row of the verification screen - „isti clan,
	 * isti profil, dve stavke koje moderator gleda zajedno" - and says the two are answered
	 * differently: „razlikuje se samo sta moderator pise, jer se slika menja po instrukciji
	 * a tekst se pise ponovo". So a member whose picture is being judged may still mend a
	 * sentence, and the answer must name the TEXT rather than whichever row came first.
	 */
	@Test
	void aPictureWaitingIsNotATextWaiting() throws Exception {
		MockHttpServletResponse answer =
				changeAs(WHOSE_PICTURE_WAITS, "  Tekst dok slika ceka.  ", null);

		assertThat(answer.getStatus())
				.as("a member whose picture is with a moderator cannot change a word of his text")
				.isEqualTo(200);

		assertThat(textsWaitingFor(WHOSE_PICTURE_WAITS)).containsExactly("Tekst dok slika ceka.");

		assertThat(queueRowNumbered(answerIn(answer).path("waiting").asLong()).get(3))
				.as("the answer named the waiting PICTURE rather than the text, so the member is"
						+ " pointed at a row that is not his words")
				.isEqualTo("Tekst dok slika ceka.");

		assertThat(db.sql("select count(*) from verification where queue = ? and photo_id is not"
						+ " null and competitor_id = ?")
				.params(THE_PROFILES_TAB, competitorId(WHOSE_PICTURE_WAITS))
				.query(Long.class).single())
				.as("the picture waiting on him was taken away by a request about his words")
				.isOne();
	}

	/**
	 * WHOSE PROFILE MOVES IS READ OFF THE SESSION, AND A BODY NAMING SOMEBODY ELSE CHANGES
	 * NOTHING ABOUT HIM.
	 *
	 * <p>There is no member in the path and none in the record, so a field naming one is a
	 * field Jackson drops. This sends exactly that request and then reads three other
	 * members' rows back.
	 */
	@Test
	void aBodyNamingSomebodyElseStillChangesOnlyTheCallersOwnProfile() throws Exception {
		MockHttpServletResponse answer = changeAs(ME, "{\"memberNumber\": \"" + SOMEONE_ELSE
				+ "\", \"competitorId\": " + competitorId(SOMEONE_ELSE)
				+ ", \"bio\": \"  Tekst upucen na tudji broj.  \", \"profileHidden\": true}");

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(profileOf(ME))
				.as("the caller's own row did not move, so this request reached somebody else")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, true));

		assertThat(textsWaitingFor(ME)).containsExactly("Tekst upucen na tudji broj.");

		assertThat(profileOf(SOMEONE_ELSE))
				.as("a member changed another member's profile by naming him in the body")
				.isEqualTo(List.of("Tudja biografija koja stoji na tudjem profilu.", true));

		assertThat(textsWaitingFor(SOMEONE_ELSE))
				.as("a text was filed under somebody who did not write it")
				.containsExactly(SOMEBODY_ELSES_WAITING_TEXT);

		assertThat(profileOf(FIRST_WRITTEN))
				.as("the first member in the table moved, which is what a statement that lost its"
						+ " condition does")
				.isEqualTo(List.of("Prvi upisan i nikada ne pita nista.", false));

		assertThat(textsWaitingFor(FIRST_WRITTEN)).isEmpty();
	}

	/**
	 * AN ACCOUNT THAT NAMES NO MEMBER IS ANSWERED AS THOUGH THE ADDRESS WERE NOT THERE, AND
	 * THAT IS ASKED WITH THREE DIFFERENT BODIES BECAUSE ONE OF THEM USED TO ANSWER
	 * DIFFERENTLY.
	 *
	 * <p>V23: {@code account.competitor_id} is null for „a moderator who does not race,
	 * which is the ordinary case and not a fault". ADL A8, 13.09.2026: „Server odbija bez
	 * privilegije sa 404, ne sa 403."
	 *
	 * <p><b>Why three bodies and not one, and this is the whole of a finding of
	 * 19.09.2026.</b> With the body read while arguments are resolved, a request this portal
	 * cannot parse never reached the refusal at all and was answered 400 by the container,
	 * while the same request to an address that maps nothing answered 404. One request, and
	 * the difference said „a write lives at this address" to somebody the portal offers that
	 * write on no screen. A case sending only valid JSON is green either way, which is why
	 * this route had the leak with twenty three cases standing.
	 *
	 * <p><b>Compared against an address that really is not there</b>, with the identical
	 * body, so the claim is „these answer alike" rather than „this answers 404" - the shape
	 * {@code VerificationApiTest} and {@code RightsAtTheDoorTest} both use. What this cannot
	 * see is whether the two are alike ON THE WIRE, because MockMvc runs no ERROR dispatch;
	 * that half is {@code RightsOverRealHttpTest}'s and is named in {@link MeWriteApi} rather
	 * than imitated here.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"{\"bio\": \"Moderator pise o sebi.\", \"profileHidden\": true}",
			"{oops", ""})
	void anAccountThatNamesNoMemberIsSentAwayWhateverHeSent(String body) throws Exception {
		long before = howManyRowsInTheQueue();
		Cookie his = new Cookie(SessionCookie.NAME,
				sessions.get(MODERATOR_WHO_DOES_NOT_RACE).secret());

		MockHttpServletResponse answer = sent(body, his);

		assertThat(answer.getStatus())
				.as("an account with no member behind it was told something about this address"
						+ " that an address which is not there would not have told him")
				.isEqualTo(http.perform(put(NOTHING_IS_THERE).with(csrf())
								.contentType(MediaType.APPLICATION_JSON).content(body).cookie(his))
						.andReturn().getResponse().getStatus());

		assertThat(answer.getContentAsString())
				.as("the refusal carries a body, which is a sentence about an address that is"
						+ " meant to answer as though it were not there")
				.isEmpty();

		assertThat(howManyRowsInTheQueue())
				.as("an account naming no member put something in the queue, and V9 gives that row"
						+ " nobody to file it under")
				.isEqualTo(before);

		assertThat(db.sql("select count(*) from competitor where profile_hidden").query(Long.class)
				.single())
				.as("somebody's profile was hidden by a request from an account that names no"
						+ " member")
				.isEqualTo(3);
	}

	/**
	 * AND WHAT OPTIONS SAYS ABOUT THIS ADDRESS IS MEASURED RATHER THAN ASSUMED AWAY.
	 *
	 * <p>The refusal above is built to keep a member-less account from learning that a write
	 * lives here. A claim like that is worth nothing if another verb says it out loud, which
	 * is what {@code NothingIsHereRatherThanAlmost} keeps {@code OPTIONS} able to do: it
	 * calls the dispatcher's own lookup precisely so an address can still answer what it
	 * takes.
	 *
	 * <p><b>MEASURED, AND THE ANSWER IS THAT IT SAYS NOTHING.</b> {@code ApiSecurity} shuts
	 * {@code OPTIONS} on every path under {@code /api} that is not on the open list, in as
	 * many words and for this very reason - „an address that exists and one that does not
	 * are refused by the same line and answer the same thing, so there is nothing to count".
	 * {@code /api/me} is not on that list, so the verbs it maps are not spoken anywhere. The
	 * sentence in {@link MeWriteApi} therefore stands as written.
	 *
	 * <p><b>Both halves, because a case asserting only the refusal would pass on an address
	 * that answered nothing at all.</b> The same request to an open path is answered, and
	 * its {@code Allow} really does name verbs - so what is measured here is a difference
	 * between two paths and not a server that refuses {@code OPTIONS} outright.
	 *
	 * <p>The day CORS is configured this line moves, which {@code ApiSecurity} says of
	 * itself; this case is what would notice.
	 */
	@Test
	void optionsSaysNothingAboutTheVerbsThisAddressTakes() throws Exception {
		Cookie his = new Cookie(SessionCookie.NAME,
				sessions.get(MODERATOR_WHO_DOES_NOT_RACE).secret());

		MockHttpServletResponse shut = http.perform(options("/api/me").cookie(his))
				.andReturn().getResponse();

		assertThat(shut.getHeader("Allow"))
				.as("OPTIONS named the verbs this address takes to an account that is refused the"
						+ " write, which is the thing the refusal above is built to keep from him")
				.isNull();

		MockHttpServletResponse open = http.perform(options("/api/teams").cookie(his))
				.andReturn().getResponse();

		assertThat(open.getHeader("Allow"))
				.as("no path on this portal answers OPTIONS at all, so the silence above is the"
						+ " server's habit rather than a rule about this address")
				.contains("GET");

		assertThat(shut.getStatus())
				.as("this address answers OPTIONS exactly as the open one does, so nothing"
						+ " separates them")
				.isNotEqualTo(open.getStatus());
	}

	/**
	 * A BODY THAT NAMES NEITHER FIELD IS A FORM NOBODY FILLED IN, AND IT SAYS WHAT IS
	 * MISSING.
	 *
	 * <p>ADL A54's second half, which has no exception on any route: „kad se forma odbije,
	 * kaze se sta fali." A 400 that names nothing leaves a caller with a full form and no
	 * idea which box the server could not see.
	 *
	 * <p><b>And a body this portal cannot read is the same answer</b>, because neither
	 * carries a single value this route could act on. That case is here rather than in a
	 * file of its own because it is the same sentence about the same request.
	 *
	 * <p><b>Two of the rows are about reading the body in TWO STEPS, which is what this route
	 * has done since 24.09.2026</b> - a tree first, so that „did he send a date of birth" can
	 * be asked of a name that is deliberately not on {@link MeWriteApi.Change}, and the
	 * record after it. Each step has its own way of failing and neither may become a 500:
	 * {@code []} is valid JSON that is not an object at all, and a field of the right NAME
	 * carrying the wrong SORT is one a tree holds happily and a record cannot.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"bio\": null, \"profileHidden\": null}",
			"{\"memberNumber\": \"000100\"}", "{oops", "", "[]",
			"{\"placeId\": \"Beograd\"}", "{\"profileHidden\": \"mozda\"}"})
	void aBodyThatNamesNeitherFieldIsRefusedAndSaysWhatIsMissing(String body) throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = changeAs(ME, body);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer))
				.as("the reason moved when the list was added beside it, so every caller reading"
						+ " a refusal by its reason stopped working")
				.isEqualTo(MeWriteApi.THE_FORM_IS_NOT_COMPLETE);

		List<String> missing = new ArrayList<>();

		for (JsonNode one : answerIn(answer).path("missing")) {
			missing.add(one.asString());
		}

		assertThat(missing)
				.as("the refusal does not say which fields the server could not see, which ADL"
						+ " A54 asks for on every route without exception")
				.isEqualTo(MeWriteApi.WHAT_THIS_ROUTE_TAKES);

		assertThat(profileOf(ME)).isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, false));
		assertThat(howManyRowsInTheQueue()).isEqualTo(before);
	}

	/**
	 * AND WHAT IT CALLS MISSING IS EVERY FIELD THIS ROUTE REALLY TAKES, asked of the record
	 * rather than of the list beside it.
	 *
	 * <p>The floor under {@link MeWriteApi#WHAT_THIS_ROUTE_TAKES}, in the same commit as the
	 * list, which is {@code RaceWriteApiTest.everyFieldAnEditMustSend}'s own
	 * arrangement. A third field added to {@link MeWriteApi.Change} tomorrow fails the build
	 * until somebody decides whether leaving it out is a refusal, instead of quietly not
	 * being named in one.
	 */
	@Test
	void whatThisRouteSaysIsMissingIsEveryFieldItTakes() {
		List<String> onTheRecord = new ArrayList<>();

		for (RecordComponent one : MeWriteApi.Change.class.getRecordComponents()) {
			onTheRecord.add(one.getName());
		}

		assertThat(onTheRecord)
				.as("the request record carries no components at all, so this compares nothing")
				.isNotEmpty();

		assertThat(MeWriteApi.WHAT_THIS_ROUTE_TAKES)
				.as("a field this route takes is one its refusal never names, or it names one it"
						+ " does not take")
				.containsExactlyInAnyOrderElementsOf(onTheRecord);
	}

	/**
	 * A BLANK TEXT REMOVES WHAT STANDS, AND IT DOES IT AT ONCE.
	 *
	 * <p>Owner, PDL P11, 19.09.2026: „Prazan tekst znaci BRISANJE biografije, i stupa odmah,
	 * bez moderacije. „Skloni moju biografiju" je pravo clana nad sopstvenim podatkom, ne
	 * predlog, isto kao sto je 12.08.2026 odluceno za sliku." His reason for not sending it
	 * through moderation is in the same entry: „prazno ne moze da bude neprikladno", and V9
	 * already uses a blank {@code body} to mean something else.
	 *
	 * <p><b>The first draft of this route REFUSED a blank text</b>, and that was an agent's
	 * boundary rather than anybody's decision; it was reported as one and the owner settled
	 * it the other way. This is the case that keeps it settled.
	 *
	 * <p>Asked with three shapes of nothing, because a guard written against one of them
	 * lets the other two through - the list {@link RegistrationApi} keeps for the same
	 * reason.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"", " ", "   \t\n  "})
	void aBlankTextRemovesWhatStandsAndDoesItAtOnce(String nothing) throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = changeAs(ME, nothing, null);

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(profileOf(ME))
				.as("a member asked for his own words to come down and they are still standing,"
						+ " or his switch moved with them")
				.isEqualTo(List.of("", false));

		assertThat(answerIn(answer).path("bio").asString())
				.as("the answer still hands back the words the profile no longer carries")
				.isEmpty();

		assertThat(howManyRowsInTheQueue())
				.as("removing his own text put a card in front of a moderator, and the owner's"
						+ " reason for not doing that is that nothing empty can be unsuitable")
				.isEqualTo(before);

		assertThat(answerIn(answer).path("waiting").isNull())
				.as("the answer names a waiting text although this member has none")
				.isTrue();
	}

	/**
	 * AND REMOVING WHAT STANDS IS NOT REFUSED BECAUSE A PROPOSAL OF HIS IS UNDECIDED.
	 *
	 * <p>Nothing refuses a removal on account of a proposal that waits. There is no 409 for a
	 * text any more (struck 18.10.2026, PDL P11), and the removal never asked about the queue:
	 * a member wanting his own words taken down would otherwise be held until a moderator gets
	 * round to a different question.
	 *
	 * <p><b>And the boundary that follows is measured here rather than argued:</b> the
	 * waiting text stays waiting. Nothing decided that removing what stands withdraws what
	 * was proposed: the decision of 19.09.2026 is about what STANDS and the one of 18.10.2026
	 * about what WAITS.
	 */
	@Test
	void removingWhatStandsIsNotRefusedWhileAProposalOfHisWaits() throws Exception {
		MockHttpServletResponse answer = changeAs(WHOSE_TEXT_WAITS, "", null);

		assertThat(answer.getStatus())
				.as("a member was refused the removal of his own biography because a proposal of"
						+ " his is standing in a queue")
				.isEqualTo(200);

		assertThat(profileOf(WHOSE_TEXT_WAITS).get(0))
				.as("his words are still on the profile")
				.isEqualTo("");

		assertThat(textsWaitingFor(WHOSE_TEXT_WAITS))
				.as("removing what stands took the waiting text with it, which is a withdrawal"
						+ " nobody decided")
				.containsExactly(THE_TEXT_ALREADY_WAITING);

		assertThat(answerIn(answer).path("waiting").asLong())
				.as("the answer stopped naming the text that is still with a moderator")
				.isEqualTo(db.sql("select id from verification where competitor_id = ?"
								+ " and queue = ? and state = 'waiting'")
						.params(competitorId(WHOSE_TEXT_WAITS), THE_PROFILES_TAB)
						.query(Long.class).single());
	}

	/**
	 * THE SWITCH AND THE REMOVAL TRAVEL TOGETHER, WHICH IS ONE STATEMENT AND NOT TWO.
	 *
	 * <p>Both are immediate and both are columns of {@code competitor}, so {@link MeWriteApi}
	 * writes them with a single {@code update} and there is no moment at which one could
	 * have happened and the other not.
	 *
	 * <p><b>WHAT THIS CASE CANNOT DO, said plainly rather than left looking like an
	 * oversight.</b> It cannot make half of that statement fail, because nothing about a
	 * boolean or an empty string can be refused by {@code competitor}'s constraints - V7
	 * bounds the member number, the names, the gender, the basis, the birthday choice, the
	 * referral code and the town, and says nothing about these two columns. So „together or
	 * not at all" rests on there being one statement, and what this case holds is the other
	 * half of that claim: that one request really does move both. The pair that CAN come
	 * apart is the immediate write and the queue row, and
	 * {@code TheSwitchAndTheTextAreOneThingTest} is where that is measured.
	 */
	@Test
	void theSwitchAndTheRemovalTravelTogether() throws Exception {
		assertThat(profileOf(ALREADY_HIDDEN))
				.as("the member this asks about is already where the request would put him, so"
						+ " nothing below could move")
				.isEqualTo(List.of("Biografija onoga ko je vec skriven.", true));

		MockHttpServletResponse answer = changeAs(ALREADY_HIDDEN, "  ", false);

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(profileOf(ALREADY_HIDDEN))
				.as("one half of the request landed and the other did not")
				.isEqualTo(List.of("", false));
	}

	/**
	 * A MEMBER WHOSE TEXT IS WAITING IS TOLD SO EVEN WHEN HE ONLY FLICKS THE SWITCH.
	 *
	 * <p>{@code waiting} is read off the queue and not off what THIS request wrote, and
	 * until this case nothing held that. Filled only when the request queued something, the
	 * Settings screen would be handed {@code waiting: null} while a text of his really is
	 * with a moderator, and would draw the box as if nothing of his were with anybody.
	 */
	@Test
	void aMemberWhoseTextWaitsIsToldSoWhenHeOnlyFlicksTheSwitch() throws Exception {
		MockHttpServletResponse answer = changeAs(WHOSE_TEXT_WAITS, null, true);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(profileOf(WHOSE_TEXT_WAITS).get(1)).isEqualTo(true);

		assertThat(answerIn(answer).path("waiting").asLong())
				.as("a request that queued nothing answered that nothing of his is waiting, while"
						+ " his words are in front of a moderator")
				.isEqualTo(db.sql("select id from verification where competitor_id = ?"
								+ " and queue = ? and state = 'waiting'")
						.params(competitorId(WHOSE_TEXT_WAITS), THE_PROFILES_TAB)
						.query(Long.class).single());

		assertThat(textsWaitingFor(WHOSE_TEXT_WAITS))
				.as("flicking the switch disturbed the text that was waiting")
				.containsExactly(THE_TEXT_ALREADY_WAITING);
	}

	/**
	 * A TEXT LONGER THAN THE BOX IS REFUSED AND ONE EXACTLY AS LONG IS NOT, WHICH IS THE
	 * BOUNDARY IN BOTH DIRECTIONS.
	 *
	 * <p>PDL P11, 31.07.2026: „Biografija je ogranicena na 360 znakova, bez skrola u
	 * kartici." A route refusing everything would satisfy the first half of this case, and
	 * a route refusing nothing would satisfy the second.
	 */
	@Test
	void aTextLongerThanTheBoxIsRefusedAndOneExactlyAsLongIsNot() throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse tooLong =
				changeAs(ME, "a".repeat(MeWriteApi.AS_LONG_AS_THE_FORM_ALLOWS + 1), null);

		assertThat(tooLong.getStatus()).isEqualTo(400);
		assertThat(reasonIn(tooLong)).isEqualTo(MeWriteApi.THE_TEXT_IS_TOO_LONG);
		assertThat(howManyRowsInTheQueue()).isEqualTo(before);

		/* AND THE LENGTH IS THE ONE THAT WOULD BE STORED: the spaces are stripped before the
		   count, so a full box that ends in a newline is not refused for a character nothing
		   keeps. */
		MockHttpServletResponse exactly = changeAs(ME,
				"  " + "b".repeat(MeWriteApi.AS_LONG_AS_THE_FORM_ALLOWS) + "  ", null);

		assertThat(exactly.getStatus())
				.as("a text that fits the member's own box exactly was refused, so the boundary is"
						+ " in the wrong place or the count is made over what arrived")
				.isEqualTo(200);

		assertThat(textsWaitingFor(ME))
				.containsExactly("b".repeat(MeWriteApi.AS_LONG_AS_THE_FORM_ALLOWS));
	}

	/**
	 * AND THE NUMBER IS THE FORM'S OWN, READ OFF THE FILE RATHER THAN REMEMBERED.
	 *
	 * <p>PDL P11, 31.07.2026 says where the limit lives: „Ogranicenje stoji na polju u formi
	 * profila ({@code profil.form.json})", and {@code ProfileBio.tsx} draws its box with
	 * {@code limitOf(profil, 'bio')}. This is the floor under the constant: the day the
	 * owner moves the box, the build stops until the server moves with it. It is the same
	 * arrangement {@code WhatRegistrationAsksForTest} and {@code TeamWriteApiTest} have for
	 * what their own forms ask.
	 *
	 * <p><b>The file this opens changed on 28.09.2026 and the number did not.</b> That
	 * sentence used to name {@code registracija.form.json}, because the biography was
	 * written at the moment of joining. The owner moved it („Profilna sekcija se sa slikom i
	 * svojim recima izbacuje iz registracione forme - to ce clan popunjavati naknadno kad
	 * bude odobren"), and the limit moved with the box rather than being copied: the point
	 * of the decision is ONE home that both layers read, not the particular form that
	 * happened to hold it.
	 */
	@Test
	void theLimitIsTheOneTheMembersOwnBoxCarries() throws Exception {
		JsonNode theBox = null;

		for (JsonNode field : mapper.readTree(Files.readString(THE_FORM_THE_BIOGRAPHY_IS_ON))
				.path("fields")) {

			if ("bio".equals(field.path("name").asString())) {
				theBox = field;
			}
		}

		assertThat(theBox)
				.as("%s has no field called bio at all, so this compares nothing",
						THE_FORM_THE_BIOGRAPHY_IS_ON)
				.isNotNull();

		assertThat(theBox.path("maxLength").asInt())
				.as("the box the member types into and the number this server refuses him by are"
						+ " two different numbers, so one of them is a limit nobody decided")
				.isEqualTo(MeWriteApi.AS_LONG_AS_THE_FORM_ALLOWS);
	}

	@Test
	void somebodyWhoIsNotSignedInIsAskedToSignIn() throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = sent(change("  Tekst bez naloga.  ", true), null);

		assertThat(answer.getStatus()).isEqualTo(401);
		assertThat(howManyRowsInTheQueue())
				.as("a text was queued by somebody the portal knows nothing about")
				.isEqualTo(before);
	}

	/**
	 * AND A WRITE THAT NAMES NO TYPE IS AN ADDRESS THAT IS NOT THERE, NOT AN ADDRESS THAT
	 * WANTS A DIFFERENT TYPE.
	 *
	 * <p>415 says „this address is here and takes something else", which is the leak
	 * {@link NothingIsHereRatherThanAlmost} exists against and the one branch it says it
	 * cannot close, because a media type refused while a handler is already running is
	 * raised far from {@code handleNoMatch}. Declared on the mapping instead, the request
	 * never matches and the dispatcher raises it where the portal's rule turns it into „no
	 * handler". {@code TeamWriteApi} measured this on 19.09.2026.
	 *
	 * <p><b>Asked of a signed in member</b>, because a stranger is refused 401 by the chain
	 * before any of it.
	 */
	@Test
	void aWriteThatNamesNoTypeIsAnAddressThatIsNotThere() throws Exception {
		MockHttpServletResponse answer = http.perform(put("/api/me").with(csrf())
						.content(change("  Tekst bez tipa.  ", null))
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(ME))))
				.andReturn().getResponse();

		assertThat(answer.getStatus())
				.as("a write with no content type was told which type this address wants, which is"
						+ " the same sentence as telling him the address is there")
				.isEqualTo(404);

		assertThat(http.perform(put("/api/zzzzzz").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(ME))))
				.andReturn().getResponse().getStatus())
				.as("an address that maps nothing no longer answers 404, so there is nothing being"
						+ " compared here")
				.isEqualTo(answer.getStatus());
	}

	/* ------------------------------------------------------------------------------------
	   THE PERSONAL DATA, WHICH TAKE EFFECT AT ONCE - OWNER, PDL P28b, 1, 24.09.2026.
	   ------------------------------------------------------------------------------------ */

	/**
	 * One member's personal columns, read back in a fixed order.
	 *
	 * <p>Every one of them as TEXT, null included, so that „the column is empty" and „the
	 * column holds the word null" are one value here and a case comparing two of these lists
	 * never compares a null with a null and calls it agreement.
	 */
	private List<String> personalOf(String memberNumber) {
		return db.sql("select c.first_name, c.last_name, c.address, c.phone, p.geonames_id,"
						+ " c.city, k.code from competitor c"
						+ " left join place p on p.id = c.place_id"
						+ " left join country k on k.id = c.country_id"
						+ " where c.member_number = ?")
				.param(memberNumber)
				.query((row, one) -> List.of(String.valueOf(row.getString(1)),
						String.valueOf(row.getString(2)), String.valueOf(row.getString(3)),
						String.valueOf(row.getString(4)), String.valueOf(row.getObject(5)),
						String.valueOf(row.getString(6)), String.valueOf(row.getString(7))))
				.single();
	}

	/** A town of the codebook that is NOT the one every member in this fixture starts on. */
	private long anotherTownOfTheCodebook() {
		return db.sql("select geonames_id from place where rank <> 1 order by rank limit 1")
				.query(Long.class).single();
	}

	private String aCountryCode() {
		return db.sql("select code from country order by code limit 1").query(String.class)
				.single();
	}

	private List<String> fieldsIn(MockHttpServletResponse answer) throws Exception {
		List<String> named = new ArrayList<>();

		for (JsonNode one : answerIn(answer).path("fields")) {
			named.add(one.asString());
		}

		return named;
	}

	private List<String> missingIn(MockHttpServletResponse answer) throws Exception {
		List<String> named = new ArrayList<>();

		for (JsonNode one : answerIn(answer).path("missing")) {
			named.add(one.asString());
		}

		return named;
	}

	/**
	 * Gives one member a size of his own.
	 *
	 * <p>The fixture writes {@code 'M'} on every row, so a case about the size first moves the
	 * rows it reads to sizes that differ from each other and from {@code 'M'}: otherwise „the
	 * column was not touched", „it went back to what everybody has" and „somebody else's row
	 * moved" are one value.
	 */
	private void wearing(String memberNumber, String size) {
		db.sql("update competitor set shirt_size = ? where member_number = ?")
				.params(size, memberNumber).update();
	}

	private String shirtOf(String memberNumber) {
		return db.sql("select shirt_size from competitor where member_number = ?")
				.param(memberNumber).query(String.class).single();
	}

	/**
	 * A NAME, AN ADDRESS AND A TELEPHONE MOVE THE MOMENT THEY ARE SENT, AND NOTHING IS
	 * QUEUED FOR THEM.
	 *
	 * <p>Owner, PDL P28b, 1, 24.09.2026: „Licni podaci (adresa, telefon, grad, ime, prezime)
	 * stupaju odmah. Red za proveru ceka samo ono sto javnost vidi kao sadrzaj: biografija i
	 * slika." The entry says in as many words what it did to the wider reading of PDL P18
	 * that stood before it, which „se doslovno citalo tako da i promena telefona ceka
	 * odobrenje".
	 *
	 * <p><b>The values are sent with spaces around them</b>, so an answer echoed off the
	 * request and a row read out of the table are two different strings - and the row is what
	 * is read here.
	 */
	@Test
	void aMembersOwnNameAddressAndTelephoneTakeEffectAtOnce() throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = changeAs(ME, changing(
				"firstName", "  Jovana  ", "lastName", "  Jovanovic  ",
				"address", "  Bulevar oslobodjenja 12  ", "phone", "  +381641234567  "));

		assertThat(answer.getStatus()).isEqualTo(200);

		assertThat(personalOf(ME).subList(0, 4))
				.as("a personal field the owner put on the immediate road did not reach the row,"
						+ " or reached it with the spaces the member's box left around it")
				.containsExactly("Jovana", "Jovanovic", "Bulevar oslobodjenja 12",
						"+381641234567");

		assertThat(howManyRowsInTheQueue())
				.as("a moderator was given something to judge about a telephone number, which is"
						+ " the wide reading of PDL P18 the owner overturned on 24.09.2026")
				.isEqualTo(before);

		assertThat(profileOf(ME))
				.as("the biography moved while the personal fields did, so the two roads are one")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, false));
	}

	/**
	 * AND WHAT COMES BACK IS THE ROW AND NOT THE REQUEST.
	 *
	 * <p><b>Since 27.12.2026 the town comes back with both halves of what it is</b>: the codebook's mark, and the name
	 * and country of that row, which the request did not carry.
	 *
	 * <p>The same claim {@code Changed} already makes about the biography, asked of the
	 * fields added on 24.09.2026. <b>The mutation this is written against is the one that
	 * would pass otherwise:</b> answering off {@code typed} instead of off the table. It is
	 * caught because the request carries spaces and the row does not, and because
	 * {@code placeId} is answered as the codebook's own number while the row holds this
	 * database's key - a route that echoed the request would agree with itself.
	 */
	@Test
	void theAnswerIsReadBackOutOfTheRowAndNotOffTheRequest() throws Exception {
		long town = anotherTownOfTheCodebook();

		JsonNode answered = answerIn(changeAs(ME, changing(
				"firstName", "  Ana  ", "address", "  Kneza Milosa 1  ", "placeId", town)));

		assertThat(answered.path("firstName").asString()).isEqualTo("Ana");
		assertThat(answered.path("address").asString()).isEqualTo("Kneza Milosa 1");
		assertThat(answered.path("placeId").asLong())
				.as("the town came back as something other than the codebook number the member"
						+ " sent, so a screen could not draw what it just asked for")
				.isEqualTo(town);
		assertThat(answered.path("lastName").asString())
				.as("a field this request never named came back changed")
				.isEqualTo(MY_SURNAME);
		assertThat(List.of(answered.path("city").asString(), answered.path("country").asString()))
				.as("the town of the row is not answered with its name and country, which the request did not send")
				.containsExactly(db.sql("select p.name || '' from place p where p.geonames_id = ?").param(town)
						.query(String.class).single(), db.sql("select c.code from place p join country c"
						+ " on c.id = p.country_id where p.geonames_id = ?").param(town).query(String.class).single());
	}

	/** A town typed in English is written as its row, and the answer says what the row says and not what was typed. */
	@Test
	void aTownTypedByItsEnglishNameIsAnsweredAsTheRowItWasWrittenAs() throws Exception {
		JsonNode answered = answerIn(changeAs(ME, changing("city", "Vienna", "country", "AT")));

		assertThat(List.of(answered.path("placeId").asString(), answered.path("city").asString(),
				answered.path("country").asString())).containsExactly("2761369", "Beč", "AT");
	}

	/**
	 * A PERSONAL FIELD MOVES ONE MEMBER'S ROW AND NOBODY ELSE'S.
	 *
	 * <p><b>The mutation this is written against:</b> a statement that lost its
	 * {@code where id = ?}, or took the member off the request instead of off the session.
	 * {@link #ME} is written THIRD, so „the member asking" is never „the first row", and the
	 * two members compared afterwards start with names of their own.
	 */
	@Test
	void changingOnesOwnNameLeavesEverybodyElseAlone() throws Exception {
		assertThat(changeAs(ME, changing("firstName", "Zorana")).getStatus()).isEqualTo(200);

		assertThat(personalOf(FIRST_WRITTEN).get(0))
				.as("the first member by key had his name changed by somebody else's request")
				.isEqualTo("Prvi");
		assertThat(personalOf(SOMEONE_ELSE).get(0)).isEqualTo("Sasa");
		assertThat(personalOf(ME).get(0)).isEqualTo("Zorana");
	}

	/**
	 * WHAT A MEMBER SAVED IS WHAT HE IS HANDED THE NEXT TIME HE ASKS WHO HE IS.
	 *
	 * <p><b>The round trip, which is the case the fault of 18.10.2026 was invisible without.</b>
	 * The owner typed his postal address and his telephone on QA, pressed save, read „Sacuvano",
	 * refreshed the page and found both boxes empty. Every case above reads the ROW back after a
	 * write, and the row was always right: the write has been correct since 24.09.2026. What
	 * nothing asked was whether the route the screen draws itself from on its next visit
	 * ({@code GET /api/me}) hands those two values back, and it did not - they were stored and
	 * never served by any route at all.
	 *
	 * <p><b>Two sources of one value, and the case separates them.</b> The member who asks is
	 * written THIRD and another member also saves an address and a telephone of his own, so
	 * „his own values", „the first row's" and „whoever saved last" are three different answers.
	 * The value compared is the one the member TYPED with spaces around it, so an answer that
	 * echoed a request (which this case cannot do, it reads a second request) and an answer
	 * read off the row are not mistaken for each other; and it is compared with the column, so
	 * the case does not rest on the fixture's own address.
	 */
	@Test
	void whatAMemberSavedIsWhatHisNextVisitIsHanded() throws Exception {
		JsonNode before = hisOwnRecord(ME);

		assertThat(before.path("address").asString())
				.as("the address already on his row is not handed back, so the boxes open empty over a"
						+ " row that holds something")
				.isEqualTo(personalOf(ME).get(2)).isEqualTo("Ulica 1");
		assertThat(before.has("phone"))
				.as("a member with no telephone was handed one, or a null where the key is meant to be"
						+ " absent")
				.isFalse();

		assertThat(changeAs(ME, changing(
				"address", "  Bulevar oslobodjenja 12  ", "phone", "  +381641234567  "))
				.getStatus()).isEqualTo(200);
		assertThat(changeAs(SOMEONE_ELSE, changing(
				"address", "Kneza Milosa 1", "phone", "0601112223")).getStatus()).isEqualTo(200);

		JsonNode mine = hisOwnRecord(ME);

		assertThat(mine.path("address").asString())
				.as("the postal address he saved is not what the next visit is handed")
				.isEqualTo("Bulevar oslobodjenja 12").isEqualTo(personalOf(ME).get(2));
		assertThat(mine.path("phone").asString())
				.as("the telephone he saved is not what the next visit is handed")
				.isEqualTo("+381641234567").isEqualTo(personalOf(ME).get(3));

		JsonNode his = hisOwnRecord(SOMEONE_ELSE);

		assertThat(his.path("address").asString())
				.as("somebody else's address left through this member's door, or his own did not come"
						+ " out of his row")
				.isEqualTo("Kneza Milosa 1");
		assertThat(his.path("phone").asString()).isEqualTo("0601112223");
	}

	/**
	 * AND A TELEPHONE HE REMOVED IS GONE FROM THE NEXT VISIT TOO, while the address beside it
	 * stands.
	 *
	 * <p>A blank telephone is a removal (V8: „no phone is NULL"), and the record says so by
	 * leaving the key out, as {@code teamId} does for a member in no team. A box that opened
	 * with the old number after a removal would be the same fault the other way round.
	 */
	@Test
	void aTelephoneHeRemovedIsGoneFromHisNextVisit() throws Exception {
		assertThat(changeAs(ME, changing("phone", "0641112223")).getStatus()).isEqualTo(200);
		assertThat(hisOwnRecord(ME).path("phone").asString()).isEqualTo("0641112223");

		assertThat(changeAs(ME, changing("phone", "   ")).getStatus()).isEqualTo(200);

		JsonNode afterwards = hisOwnRecord(ME);

		assertThat(afterwards.has("phone"))
				.as("a telephone he removed is still handed back on his next visit")
				.isFalse();
		assertThat(afterwards.path("address").asString())
				.as("removing the telephone moved the address as well")
				.isEqualTo("Ulica 1");
	}

	/* ------------------------------------------------------------------------------------
	   THE COMMUNITY ON VIBER - OWNER, PDL P36, 20.11.2026: „Isti kvadratić stoji i na strani
	   „Moji podaci”, pa se postojeći članovi sami prijavljuju i odjavljuju."
	   ------------------------------------------------------------------------------------ */

	/** His wish as the row holds it: the moment, as text, or {@code -} where there is none. */
	private String wishOf(String memberNumber) {
		return db.sql("select coalesce(viber_community_at::text, '-') from competitor where member_number = ?")
				.param(memberNumber).query(String.class).single();
	}

	/**
	 * HE JOINS AND LEAVES HIMSELF, AT ONCE, AND ONLY HIS OWN ROW MOVES.
	 *
	 * <p><b>Three rows and three states</b>, so no two sources agree: the member written first never asks,
	 * somebody else asks before him and keeps his wish while this member takes his back, and this member is
	 * written third. Each is read off the row, off the answer of the write and off his next visit, because the
	 * screen opens from the last of the three.
	 */
	@Test
	void aMemberJoinsTheViberCommunityAndLeavesItHimselfAndAtOnce() throws Exception {
		assertThat(changeAs(SOMEONE_ELSE, changing("phone", "0601112223", "viberCommunity", true)).getStatus())
				.isEqualTo(200);
		assertThat(changeAs(ME, changing("phone", "0641112223")).getStatus()).isEqualTo(200);

		MockHttpServletResponse joined = changeAs(ME, changing("viberCommunity", true));

		assertThat(joined.getStatus())
				.as("a member with a telephone on his row could not ask to join: %s", joined.getContentAsString())
				.isEqualTo(200);
		assertThat(answerIn(joined).path("viberCommunity").asBoolean()).isTrue();
		assertThat(wishOf(ME)).as("the wish was not written on his row").isNotEqualTo("-");
		assertThat(hisOwnRecord(ME).path("viberCommunity").asBoolean())
				.as("his next visit opens the box empty over a row that holds the wish").isTrue();
		assertThat(hisOwnRecord(FIRST_WRITTEN).path("viberCommunity").asBoolean())
				.as("the wish of one member came out of another member's door").isFalse();

		/* TICKED AGAIN, THE MOMENT IT WAS FIRST GIVEN STANDS: ticking a box already ticked is not a new wish.
		   The moment is moved to a day long past first, because the case runs in one transaction and the
		   database's own clock answers the same instant to every statement of it: compared with what the
		   first tick wrote, a write of a fresh moment would read as the old one. */
		db.sql("update competitor set viber_community_at = timestamptz '2026-11-01 09:00:00+00'"
				+ " where member_number = ?").param(ME).update();

		String given = wishOf(ME);

		assertThat(changeAs(ME, changing("viberCommunity", true)).getStatus()).isEqualTo(200);
		assertThat(wishOf(ME)).as("ticking a box already ticked wrote a new moment").isEqualTo(given);

		MockHttpServletResponse left = changeAs(ME, changing("viberCommunity", false));

		assertThat(left.getStatus()).isEqualTo(200);
		assertThat(answerIn(left).path("viberCommunity").asBoolean()).isFalse();
		assertThat(wishOf(ME)).as("taking the wish back was not written").isEqualTo("-");
		assertThat(hisOwnRecord(ME).path("viberCommunity").asBoolean()).isFalse();
		assertThat(personalOf(ME).get(3)).as("leaving the community took his telephone with it")
				.isEqualTo("0641112223");
		assertThat(wishOf(SOMEONE_ELSE)).as("his leaving took somebody else's wish with it").isNotEqualTo("-");
		assertThat(wishOf(FIRST_WRITTEN)).isEqualTo("-");
	}

	/**
	 * A WISH NEEDS A TELEPHONE, AND THE TELEPHONE IS THE ONE THE ROW WOULD HOLD AFTER THE REQUEST.
	 *
	 * <p>Owner, PDL P36, 20.11.2026: „Kad je kvadratić štikliran, telefon je obavezan". Two sources of the one
	 * telephone, and each case takes one of them away: none on the row and none sent; spaces sent; a wish on the
	 * row and the telephone emptied by itself. And the two that must pass, so a route that refused every wish
	 * would not: a telephone sent beside the wish, and the wish taken back in the same request that empties the
	 * telephone.
	 */
	@Test
	void aWishToJoinNeedsATelephoneOnTheRowOrInTheRequest() throws Exception {
		for (String body : List.of(changing("viberCommunity", true),
				changing("viberCommunity", true, "phone", "   "),
				changing("viberCommunity", true, "phone", ""))) {

			MockHttpServletResponse refused = changeAs(ME, body);

			assertThat(refused.getStatus()).as("%s was taken from a member with no telephone", body).isEqualTo(400);
			assertThat(reasonIn(refused)).isEqualTo(MeWriteApi.THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE);
			assertThat(answerIn(refused).path("fields").toString()).isEqualTo("[\"phone\"]");
			assertThat(wishOf(ME)).isEqualTo("-");
		}

		assertThat(changeAs(ME, changing("viberCommunity", true, "phone", "  0641112223  ")).getStatus())
				.isEqualTo(200);
		assertThat(personalOf(ME).get(3)).isEqualTo("0641112223");

		MockHttpServletResponse emptied = changeAs(ME, changing("phone", ""));

		assertThat(emptied.getStatus()).as("the telephone of a member in the community was emptied").isEqualTo(400);
		assertThat(reasonIn(emptied)).isEqualTo(MeWriteApi.THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE);
		assertThat(personalOf(ME).get(3)).isEqualTo("0641112223");
		assertThat(wishOf(ME)).isNotEqualTo("-");

		assertThat(changeAs(ME, changing("viberCommunity", false, "phone", "")).getStatus())
				.as("leaving the community and removing the telephone in one request was refused")
				.isEqualTo(200);
		assertThat(personalOf(ME).get(3)).isEqualTo("null");
		assertThat(wishOf(ME)).isEqualTo("-");
	}

	/** A box answered with a word and not a tick is a form nobody's screen made, and nothing is written. */
	@Test
	void aWishThatIsNotATickIsRefused() throws Exception {
		assertThat(changeAs(ME, changing("phone", "0641112223")).getStatus()).isEqualTo(200);

		MockHttpServletResponse refused = changeAs(ME, changing("viberCommunity", "da"));

		assertThat(refused.getStatus()).isEqualTo(400);
		assertThat(reasonIn(refused)).isEqualTo(MeWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(wishOf(ME)).isEqualTo("-");
	}

	/**
	 * THE SWITCH THAT HIDES HIS PROFILE IS WHAT THE NEXT VISIT IS HANDED, both ways, on the two routes a
	 * screen draws it from: his own record and the list.
	 *
	 * <p>Owner, 18.10.2026: „budi siguran da se cuvaju i ostala polja". The row is read back by the
	 * cases above; this reads the ROUTES. Ticked and unticked, because a switch that only ever came
	 * back "on" passes the first, and the second member's answer beside his, so an answer read off the
	 * wrong row is told by the value.
	 */
	@Test
	void theSwitchThatHidesHisProfileIsWhatTheNextVisitIsHanded() throws Exception {
		assertThat(hisOwnRecord(ME).path("profileHidden").asBoolean()).isFalse();
		assertThat(hisOwnRecord(SOMEONE_ELSE).path("profileHidden").asBoolean()).isTrue();

		assertThat(changeAs(ME, change(null, true)).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("profileHidden").asBoolean())
				.as("the switch he ticked is not what the next visit is handed")
				.isTrue();
		assertThat(rowOnTheList(ME).path("profileHidden").asBoolean())
				.as("the list the screen draws the switch from does not carry what he ticked")
				.isTrue();

		assertThat(changeAs(ME, change(null, false)).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("profileHidden").asBoolean()).isFalse();
		assertThat(rowOnTheList(ME).path("profileHidden").asBoolean()).isFalse();
		assertThat(hisOwnRecord(SOMEONE_ELSE).path("profileHidden").asBoolean())
				.as("somebody else's switch moved with his")
				.isTrue();
	}

	/**
	 * THE WORDS HE TOOK DOWN ARE GONE FROM THE NEXT VISIT, AND THE WORDS HE SENT ARE NOT YET THERE.
	 *
	 * <p>An empty text removes what stands, at once (PDL P11, 19.09.2026), so the next visit is handed
	 * an empty biography. A new text waits for a moderator and the profile keeps the approved words, so
	 * the next visit is handed those and never the new ones - which is the half of "what he saved is what
	 * he sees" that the decisions leave to a moderator. What the next visit is NOT handed is the fact that
	 * a text of his waits, because no route serves it; that is a boundary and is written as one in
	 * {@code ProfileBio.tsx}.
	 */
	@Test
	void theWordsHeTookDownAreGoneAndTheWordsHeSentAreNotYetThere() throws Exception {
		assertThat(hisOwnRecord(ME).path("bio").asString()).isEqualTo(THE_TEXT_ON_MY_PROFILE);

		assertThat(changeAs(ME, change("Nove reci koje cekaju.", null)).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("bio").asString())
				.as("words nobody approved are what the next visit is handed")
				.isEqualTo(THE_TEXT_ON_MY_PROFILE);
		assertThat(rowOnTheList(ME).path("bio").asString()).isEqualTo(THE_TEXT_ON_MY_PROFILE);

		/* Taken down while the new text still waits: the removal is his right and stands at once. */
		assertThat(changeAs(ME, change("", null)).getStatus()).isEqualTo(200);

		assertThat(hisOwnRecord(ME).path("bio").asString())
				.as("words he took down are still what the next visit is handed")
				.isEmpty();
		assertThat(rowOnTheList(ME).path("bio").asString()).isEmpty();
		assertThat(hisOwnRecord(SOMEONE_ELSE).path("bio").asString())
				.as("somebody else's words went with his")
				.isNotEmpty();
	}

	/** HIS ROW on {@code GET /api/competitors}, which is what the settings screen draws the switch and the words from. */
	private JsonNode rowOnTheList(String memberNumber) throws Exception {
		for (JsonNode one : mapper.readTree(http.perform(get("/api/competitors")
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(memberNumber))))
				.andReturn().getResponse().getContentAsString())) {
			if (memberNumber.equals(one.path("memberNumber").asString())) {
				return one;
			}
		}

		throw new AssertionError("the list does not carry " + memberNumber);
	}

	/** HIS OWN RECORD as {@code GET /api/me} hands it to him, read with his own session. */
	private JsonNode hisOwnRecord(String memberNumber) throws Exception {
		return mapper.readTree(http.perform(get("/api/me")
						.cookie(new Cookie(SessionCookie.NAME, cookieOf(memberNumber))))
				.andReturn().getResponse().getContentAsString()).path("member");
	}

	/**
	 * THE DATE OF BIRTH AND THE GENDER ARE REFUSED, AND THE ANSWER SAYS WHICH ARRIVED.
	 *
	 * <p>Owner, PDL P28b, 2, 24.09.2026: „Datum rodjenja i pol menja samo administrator, jer
	 * iz njih se izvode kategorija i uzrasna grupa, pa bi slobodna izmena znacila da clan
	 * bira u kojoj kategoriji trci i menja vec odigran poredak unazad."
	 *
	 * <p><b>Refused and not dropped, which is the whole of the case.</b> Neither name is on
	 * {@link MeWriteApi.Change}, so Jackson would throw both away and answer 200 - and the
	 * member would read his old date of birth back with no sentence anywhere saying why. The
	 * mutation that proves this line is alive is taking the name off
	 * {@link MeWriteApi#ONLY_AN_ADMINISTRATOR_CHANGES}: the request then succeeds.
	 *
	 * <p><b>The father's name is the third since the owner chose, on the same day, that only an
	 * administrator changes it</b> (PDL, „Ime oca je pravni podatak istog reda kao datum
	 * rođenja"). Sent alone it would be answered {@code theFormIsNotComplete} if it were not
	 * named here, because nothing else in the body is a field this route takes - so the
	 * mutation taking it off the list fails this case on the reason as well as on the status.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "birthDate", "gender", "fatherName" })
	void whatOnlyAnAdministratorMovesIsRefusedRatherThanIgnored(String field) throws Exception {
		Object value = switch (field) {
			case "birthDate" -> "1980-05-05";
			case "gender" -> "M";
			default -> "Milorad";
		};

		MockHttpServletResponse answer = changeAs(ME, changing(field, value));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.NOT_YOURS_TO_CHANGE);
		assertThat(fieldsIn(answer))
				.as("the refusal does not say which field the member may not move, so he has to"
						+ " take his own form apart to find it")
				.containsExactly(field);

		assertThat(db.sql("select birth_date::text || ' ' || gender || ' ' || father_name"
						+ " from competitor where member_number = ?").param(ME).query(String.class)
						.single())
				.as("the row moved although the request was refused")
				.isEqualTo("1990-01-01 F Otac");
	}

	/**
	 * AND A REQUEST CARRYING ONE OF THEM BESIDE A LEGAL FIELD CHANGES NOTHING AT ALL.
	 *
	 * <p><b>Two axes at once, and both are the point.</b> The legal half must not be written
	 * „while we are here", because the member would then be told 400 over a change that was
	 * kept - which is the mistake {@code MeWriteApi} already writes down about deciding a 409
	 * after the switch had moved. And the refusal must still be about what is not his rather
	 * than about the form being incomplete, which a request naming only a date of birth
	 * could not tell apart.
	 */
	@Test
	void aRequestThatMixesTheForbiddenWithTheAllowedWritesNeither() throws Exception {
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = changeAs(ME, changing(
				"firstName", "Nikada", "gender", "M", "bio", "Tekst koji ne sme da prodje."));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.NOT_YOURS_TO_CHANGE);
		assertThat(fieldsIn(answer)).containsExactly("gender");

		assertThat(personalOf(ME).get(0))
				.as("the half of the request that WAS his to send was written although the request"
						+ " was refused")
				.isEqualTo(MY_NAME);
		assertThat(howManyRowsInTheQueue())
				.as("a text was queued by a request the portal answered 400")
				.isEqualTo(before);
	}

	/**
	 * A BLANK TELEPHONE REMOVES IT, AND A TELEPHONE LEFT OUT LEAVES IT ALONE.
	 *
	 * <p>Three instructions and not two, which is V8's own reading of its column:
	 * {@code competitor_phone_not_blank check (phone is null or btrim(phone) <> '')} with the
	 * reason written beside it - „an empty string would be a second way of saying the same
	 * absence. There is one way: no phone is NULL." It is the same shape the owner gave the
	 * biography on 19.09.2026.
	 *
	 * <p><b>The order is deliberate:</b> the phone is set first, because measured against a
	 * member who never had one „the column was emptied" and „the column was not touched" are
	 * one answer.
	 */
	@Test
	void aBlankTelephoneIsARemovalAndAnAbsentOneIsNotTouched() throws Exception {
		assertThat(changeAs(ME, changing("phone", "0641112223")).getStatus()).isEqualTo(200);
		assertThat(personalOf(ME).get(3)).isEqualTo("0641112223");

		assertThat(changeAs(ME, changing("firstName", "Iva")).getStatus()).isEqualTo(200);
		assertThat(personalOf(ME).get(3))
				.as("a request that never named the telephone emptied it, which is exactly the"
						+ " silent change ADL A54 refuses")
				.isEqualTo("0641112223");

		assertThat(changeAs(ME, changing("phone", "   ")).getStatus()).isEqualTo(200);
		assertThat(personalOf(ME).get(3))
				.as("a blank telephone was stored as a blank string or was ignored, and V8 says"
						+ " there is exactly one way to say a member has no telephone")
				.isEqualTo("null");
	}

	/**
	 * EMPTYING A FIELD THE PORTAL MUST HAVE IS REFUSED, AND THE ANSWER SAYS WHICH.
	 *
	 * <p>V7 puts {@code competitor_first_name_not_blank}, {@code competitor_last_name_not_blank}
	 * and V8 puts {@code competitor_address_not_blank} on the three, so the database would
	 * refuse them anyway - and that is precisely why this is asked here: a constraint
	 * violation aborts the whole transaction and comes back 500, taking the switch and the
	 * queue row with it, where the member should have been told which box he emptied.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "firstName", "lastName", "address" })
	void emptyingSomethingThePortalMustHaveIsRefusedBeforeAnythingIsWritten(String field)
			throws Exception {

		MockHttpServletResponse answer = changeAs(ME, changing(field, "   ", "phone", "0611"));

		assertThat(answer.getStatus())
				.as("emptying %s came back as something other than a refusal this member can act"
						+ " on, which is what a constraint violation would look like", field)
				.isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.A_FIELD_IS_BLANK);
		assertThat(fieldsIn(answer)).containsExactly(field);

		assertThat(personalOf(ME).get(3))
				.as("the rest of the request was written although it was refused")
				.isEqualTo("null");
	}

	/**
	 * A BOX FILLED PAST WHAT THE MEMBER'S OWN FORM HOLDS IS REFUSED, AND THE ANSWER SAYS
	 * WHICH BOX.
	 *
	 * <p>The same reasoning {@link MeWriteApi#AS_LONG_AS_THE_FORM_ALLOWS} carries for the
	 * biography, and {@link com.btl.portal.domain.registration.WhatRegistrationAsksFor} for
	 * what is required: „the form is JavaScript in somebody else's browser, and a request
	 * that never passed through it" is the one that puts a name of nine hundred characters
	 * on a card with room for one.
	 *
	 * <p><b>Both directions on one axis</b>, which is what makes the boundary a boundary: a
	 * value of exactly the box's length is taken, and one character more is not.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "firstName", "lastName", "address", "city", "phone" })
	void aBoxFilledPastTheFormsOwnLimitIsRefusedAndOneThatFitsIsTaken(String field)
			throws Exception {

		int longest = MeWriteApi.EACH_BOX_ON_THE_FORM.get(field).longest();

		MockHttpServletResponse over = changeAs(ME,
				"city".equals(field)
						? changing(field, "a".repeat(longest + 1), "country", aCountryCode())
						: changing(field, "a".repeat(longest + 1)));

		assertThat(over.getStatus())
				.as("%s was taken at %d characters, which is one more than the member's own box"
						+ " holds", field, longest + 1)
				.isEqualTo(400);
		assertThat(reasonIn(over)).isEqualTo(MeWriteApi.A_FIELD_IS_TOO_LONG);
		assertThat(fieldsIn(over)).containsExactly(field);

		MockHttpServletResponse exactly = changeAs(ME,
				"city".equals(field)
						? changing(field, "a".repeat(longest), "country", aCountryCode())
						: changing(field, "a".repeat(longest)));

		assertThat(exactly.getStatus())
				.as("%s at exactly the length of its own box was refused, so the boundary is in"
						+ " the wrong place", field)
				.isEqualTo(200);
	}

	/* ------------------------------------------------------------------------------------
	   THE SHIRT SIZE, WHICH THE MEMBER CHANGES HIMSELF - THE OWNER'S CHOICE OF 24.09.2026.
	   ------------------------------------------------------------------------------------ */

	/**
	 * A SIZE MOVES THE MOMENT IT IS SENT, ON HIS ROW AND ON NOBODY ELSE'S.
	 *
	 * <p>PDL, the entry of 24.09.2026 that also gives the father's name to the administration
	 * („Ime oca je pravni podatak istog reda kao datum rođenja"), gives the size to the member;
	 * that it waits for nobody follows from „Odobrenje čeka samo ono što javnost vidi kao
	 * sadržaj", which a size is not.
	 *
	 * <p><b>Sent alone</b>, so a request naming nothing but the size has to be one this route
	 * acts on - a size left out of {@code nothingWasNamed} or out of the condition that runs
	 * the statement answers 400 or writes nothing. <b>Three rows are read</b>: his, the first
	 * one written (which a statement that lost {@code where id = ?} would reach), and one that
	 * already holds the size sent, so „somebody now has S" is not the claim.
	 */
	@Test
	void aShirtSizeTakesEffectAtOnceOnTheCallersRowAndNobodyElses() throws Exception {
		wearing(ME, "L");
		wearing(SOMEONE_ELSE, "S");
		long before = howManyRowsInTheQueue();

		MockHttpServletResponse answer = changeAs(ME, changing("shirtSize", "S"));

		assertThat(answer.getStatus())
				.as("a request naming nothing but the size was not acted on")
				.isEqualTo(200);
		assertThat(shirtOf(ME))
				.as("the size the member sent did not reach his own row")
				.isEqualTo("S");
		assertThat(shirtOf(FIRST_WRITTEN))
				.as("the first member by key had his size changed by somebody else's request")
				.isEqualTo("M");
		assertThat(shirtOf(SOMEONE_ELSE)).isEqualTo("S");
		assertThat(shirtOf(WHOSE_TEXT_WAITS))
				.as("a member written AFTER the caller had his size changed by the caller's request, as a"
						+ " statement keyed on `id >= ?` instead of `id = ?` does: every row before the caller"
						+ " is left alone by it and only a row after him shows it")
				.isEqualTo("M");
		assertThat(howManyRowsInTheQueue())
				.as("a moderator was given a shirt size to judge, which is not content the public"
						+ " sees")
				.isEqualTo(before);
		assertThat(profileOf(ME))
				.as("the biography or the switch moved with the size")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, false));
		assertThat(answerIn(answer).path("shirtSize").asString()).isEqualTo("S");
	}

	/**
	 * A REQUEST THAT NAMES NO SIZE LEAVES IT, AND IS TOLD THE ONE THAT STANDS.
	 *
	 * <p>ADL A54, the meaning this route gives every field: left out is „do not touch", never
	 * „back to the default". <b>The size he wears is neither the fixture's nor a default</b>,
	 * so a statement that wrote one would be seen. And the answer is read off the row (decision
	 * 3 at the head of {@link MeWriteApi}): a request that sent no size and was answered one
	 * can only have read it there, while an answer built off the request would carry none.
	 */
	@Test
	void aRequestThatNamesNoShirtSizeLeavesItAndIsToldTheOneThatStands() throws Exception {
		wearing(ME, "XL");

		MockHttpServletResponse answer = changeAs(ME, changing("firstName", "Iva"));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(personalOf(ME).get(0))
				.as("the statement did not run, so nothing below says anything about it")
				.isEqualTo("Iva");
		assertThat(shirtOf(ME))
				.as("a request that never named the size moved it, which is the silent change ADL"
						+ " A54 refuses")
				.isEqualTo("XL");
		assertThat(answerIn(answer).path("shirtSize").asString())
				.as("the answer did not carry the size the row holds, so a screen that has no other"
						+ " way to learn it is told nothing true")
				.isEqualTo("XL");
	}

	/**
	 * A BLANK SIZE IS REFUSED BEFORE ANYTHING IS WRITTEN, AND THE ANSWER SAYS WHICH FIELD.
	 *
	 * <p>V8 holds the column {@code NOT NULL} and {@code competitor_shirt_size_known} takes
	 * nothing but the seven, so the database would refuse it anyway - as a 500 that takes the
	 * rest of the request down with it. The word is the one this route already answers for a
	 * name or an address emptied, {@link MeWriteApi#A_FIELD_IS_BLANK}, and no new word is
	 * added: no screen sends a size that is not chosen out of a list.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "", "   " })
	void aBlankShirtSizeIsRefusedBeforeAnythingIsWritten(String nothing) throws Exception {
		wearing(ME, "L");

		MockHttpServletResponse answer = changeAs(ME, changing("shirtSize", nothing,
				"phone", "0611"));

		assertThat(answer.getStatus())
				.as("a blank size came back as something other than a refusal the member can act"
						+ " on, which is what the constraint would look like")
				.isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.A_FIELD_IS_BLANK);
		assertThat(fieldsIn(answer)).containsExactly("shirtSize");
		assertThat(shirtOf(ME)).isEqualTo("L");
		assertThat(personalOf(ME).get(3))
				.as("the rest of the request was written although it was refused")
				.isEqualTo("null");
	}

	/**
	 * A SIZE THAT IS NOT ONE OF THE SEVEN IS REFUSED THE WAY THE REGISTRATION REFUSES IT.
	 *
	 * <p>{@code RegistrationApi.whatHeFilledIn} counts a size
	 * {@code WhatAFieldMeans.theShirtSize} does not know as a field not filled in, and this
	 * route answers it with the same word and that one name, rather than with a word of its own
	 * that no screen could draw. <b>Spelt exactly</b>, as the registration reads it: a lower
	 * case letter and a size with spaces around it are not sizes either.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "XXXXL", "m", " M " })
	void aSizeThatIsNotOneOfTheSevenIsRefusedTheWayTheRegistrationRefusesIt(String size)
			throws Exception {

		wearing(ME, "L");

		MockHttpServletResponse answer = changeAs(ME, changing("shirtSize", size,
				"phone", "0611"));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(missingIn(answer))
				.as("the refusal does not name the size, so it reads like a body the portal could"
						+ " not read at all")
				.containsExactly("shirtSize");
		assertThat(shirtOf(ME)).isEqualTo("L");
		assertThat(personalOf(ME).get(3))
				.as("the rest of the request was written although it was refused")
				.isEqualTo("null");
	}

	/**
	 * A SIZE SENT BESIDE THE FATHER'S NAME IS NOT WRITTEN EITHER.
	 *
	 * <p>The father's name is refused before anything else is looked at, so the size that is
	 * the member's to send must not be written „while we are here": he would be told 400 over
	 * a change that was kept. {@code aRequestThatMixesTheForbiddenWithTheAllowedWritesNeither}
	 * asks the same of the gender; this asks it of the field and the value this change added.
	 */
	@Test
	void aShirtSizeBesideTheFathersNameWritesNeither() throws Exception {
		wearing(ME, "L");

		MockHttpServletResponse answer = changeAs(ME, changing("shirtSize", "XS",
				"fatherName", "Milorad"));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.NOT_YOURS_TO_CHANGE);
		assertThat(fieldsIn(answer)).containsExactly("fatherName");
		assertThat(shirtOf(ME))
				.as("the size was written by a request the portal answered 400")
				.isEqualTo("L");
		assertThat(db.sql("select father_name from competitor where member_number = ?")
				.param(ME).query(String.class).single())
				.isEqualTo("Otac");
	}

	/**
	 * EVERY SIZE THE MEMBER'S OWN FORM OFFERS IS ONE THIS ROUTE TAKES, read off the file.
	 *
	 * <p>The form offers the sizes and {@code WhatAFieldMeans} decides which the server takes,
	 * so the two are the join between what a screen can send and what this route keeps. A
	 * size the form gained tomorrow that the server does not know would be a choice the member
	 * is offered and refused for; this case fails on that day rather than the member finding
	 * it.
	 */
	@Test
	void everySizeTheMembersFormOffersIsOneThisRouteTakes() throws Exception {
		List<String> offered = new ArrayList<>();

		for (JsonNode field : mapper.readTree(Files.readString(THE_FORM_HIS_ACCOUNT_IS_ON))
				.path("fields")) {

			if ("shirtSize".equals(field.path("name").asString())) {
				for (JsonNode option : field.path("options")) {
					offered.add(option.path("value").asString());
				}
			}
		}

		assertThat(offered)
				.as("the member's form offers no sizes at all, so this asks nothing")
				.hasSizeGreaterThan(1);

		for (String size : offered) {
			assertThat(changeAs(ME, changing("shirtSize", size)).getStatus())
					.as("the member's form offers %s and this route refused it", size)
					.isEqualTo(200);
			assertThat(shirtOf(ME)).isEqualTo(size);
		}
	}

	/**
	 * WHAT HIS PROFILE SHOWS OF HIS BIRTHDAY TAKES EFFECT AT ONCE, on his row and on nobody else's.
	 *
	 * <p>PDL, 06.09.2026: „Izbor privatnosti da li član želi da prikaže ceo datum rođenja, samo godinu
	 * ili ništa". Sent alone, so a request naming nothing but this has to be one the route acts on, and
	 * three rows are read: his, the first one written, and one written after him, for the reasons
	 * {@link #aShirtSizeTakesEffectAtOnceOnTheCallersRowAndNobodyElses} gives. A member who already
	 * shows the year stands among them, so „somebody shows the year" is not the claim.
	 */
	@Test
	void whatHisProfileShowsOfHisBirthdayTakesEffectAtOnceOnHisRowAndNobodyElses() throws Exception {
		showing(SOMEONE_ELSE, "year");
		long before = howManyRowsInTheQueue();

		for (String chosen : List.of("full", "year", "none")) {
			MockHttpServletResponse answer = changeAs(ME, changing("birthdayShown", chosen));

			assertThat(answer.getStatus()).as("a request naming nothing but the choice was not acted on")
					.isEqualTo(200);
			assertThat(shownOf(ME)).isEqualTo(chosen);
			assertThat(answerIn(answer).path("birthdayShown").asString()).isEqualTo(chosen);
			assertThat(hisOwnRecord(ME).path("birthdayShown").asString()).isEqualTo(chosen);
			assertThat(shownOf(FIRST_WRITTEN)).as("somebody else's birthday was published").isEqualTo("none");
			assertThat(shownOf(WHOSE_TEXT_WAITS)).as("somebody else's birthday was published").isEqualTo("none");
			assertThat(shownOf(SOMEONE_ELSE)).isEqualTo("year");
		}

		assertThat(howManyRowsInTheQueue()).as("a moderator was given a choice to judge").isEqualTo(before);
		assertThat(profileOf(ME)).as("the biography or the switch moved with it")
				.isEqualTo(List.of(THE_TEXT_ON_MY_PROFILE, false));
	}

	/**
	 * A REQUEST THAT DOES NOT NAME THE CHOICE LEAVES IT, whichever way it stands, and is told the one
	 * that stands (ADL A54). Both ways, because each is a harm of its own: a member who shows the year
	 * and mends his telephone must not lose it, and one who shows nothing must not be published by it.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "none", "year", "full" })
	void aRequestThatDoesNotNameTheBirthdayLeavesTheChoice(String standing) throws Exception {
		showing(ME, standing);

		MockHttpServletResponse answer = changeAs(ME, changing("firstName", "Iva", "profileHidden", true));

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(personalOf(ME).get(0)).as("the statement did not run, so the line below says nothing")
				.isEqualTo("Iva");
		assertThat(shownOf(ME)).isEqualTo(standing);
		assertThat(answerIn(answer).path("birthdayShown").asString()).isEqualTo(standing);
	}

	/**
	 * A CHOICE THAT IS NOT ONE OF THE THREE IS REFUSED BEFORE ANYTHING IS WRITTEN, naming the field, in
	 * the two words this route has for a value chosen out of a list. Spelt exactly.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "", "   ", "FULL", " year ", "day", "true" })
	void aBirthdayChoiceThatIsNotOneOfTheThreeIsRefusedBeforeAnythingIsWritten(String unknown)
			throws Exception {

		showing(ME, "year");

		MockHttpServletResponse answer = changeAs(ME, changing("birthdayShown", unknown, "phone", "0611"));

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(unknown.isBlank() ? MeWriteApi.A_FIELD_IS_BLANK
				: MeWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(unknown.isBlank() ? fieldsIn(answer) : missingIn(answer)).containsExactly("birthdayShown");
		assertThat(shownOf(ME)).isEqualTo("year");
		assertThat(personalOf(ME).get(3)).as("the rest of a refused request was written").isEqualTo("null");
	}

	/** The three this route takes are the three the column takes, asked of the database. */
	@Test
	void theThreeChoicesAreTheOnesTheColumnTakes() {
		String constraint = db.sql("select pg_get_constraintdef(oid) from pg_constraint"
				+ " where conname = 'competitor_birthday_shown_known'").query(String.class).single();

		assertThat(java.util.regex.Pattern.compile("'([a-z]+)'").matcher(constraint).results()
				.map(found -> found.group(1)))
				.containsExactlyInAnyOrderElementsOf(MeWriteApi.WHAT_A_PROFILE_MAY_SHOW_OF_A_BIRTHDAY);
	}

	private void showing(String memberNumber, String chosen) {
		db.sql("update competitor set birthday_shown = ? where member_number = ?").params(chosen, memberNumber)
				.update();
	}

	private String shownOf(String memberNumber) {
		return db.sql("select birthday_shown from competitor where member_number = ?").param(memberNumber)
				.query(String.class).single();
	}

	/**
	 * AND EVERY ONE OF THOSE NUMBERS IS THE FORM'S OWN, READ OFF THE FILE.
	 *
	 * <p>The floor under {@link MeWriteApi#EACH_BOX_ON_THE_FORM}, in the same commit as the
	 * map, and it is the arrangement this file already has for the biography. Two directions,
	 * because a map can be wrong either way: a number here that the form does not carry is a
	 * limit nobody decided, and a text box on the form that this route takes and has no entry
	 * for is a box the server does not bound at all.
	 */
	@Test
	void everyBoxTheServerBoundsIsBoundedByTheNumberOnTheForm() throws Exception {
		Map<String, Integer> onTheForm = new LinkedHashMap<>();

		/* BOTH FILES, because the boxes this route takes stand on two forms since
		   28.09.2026: five of them where a member joins, and the biography where he writes
		   it afterwards. Read from one alone this would go green while measuring nothing
		   about the other, which is the shape a split like this fails in. */
		for (Path form : List.of(THE_FORM_HIS_ACCOUNT_IS_ON, THE_FORM_THE_BIOGRAPHY_IS_ON)) {
			for (JsonNode field : mapper.readTree(Files.readString(form)).path("fields")) {
				if (field.has("maxLength")) {
					onTheForm.put(field.path("name").asString(), field.path("maxLength").asInt());
				}
			}
		}

		assertThat(onTheForm)
				.as("neither %s nor %s carries a maxLength, so this compares nothing",
						THE_FORM_HIS_ACCOUNT_IS_ON, THE_FORM_THE_BIOGRAPHY_IS_ON)
				.isNotEmpty();

		/* AND THE BIOGRAPHY REALLY CAME OUT OF THE SECOND FILE, not out of the first one
		   that happens to be read in the same loop. Without this, the day `bio` is put back
		   on the registration the merge would hide it and the split above would stop being
		   measured by anything. */
		assertThat(mapper.readTree(Files.readString(THE_FORM_THE_BIOGRAPHY_IS_ON)).path("fields")
				.valueStream().map(one -> one.path("name").asString()).toList())
				.as("%s does not carry the biography, so the merge above is reading it from"
						+ " the other file", THE_FORM_THE_BIOGRAPHY_IS_ON)
				.contains("bio");

		for (Map.Entry<String, MeWriteApi.Personal> one
				: MeWriteApi.EACH_BOX_ON_THE_FORM.entrySet()) {

			assertThat(onTheForm.get(one.getKey()))
					.as("the server bounds %s and the member's own form does not, so that number"
							+ " is a limit nobody decided", one.getKey())
					.isEqualTo(one.getValue().longest());
		}

		for (String taken : MeWriteApi.WHAT_THIS_ROUTE_TAKES) {
			if (onTheForm.containsKey(taken)) {
				assertThat(MeWriteApi.EACH_BOX_ON_THE_FORM)
						.as("this route takes %s and the member's own form bounds it, but the"
								+ " number is not in the one place this floor reads. Either the"
								+ " server does not bound it at all - and then a request that"
								+ " never passed through the form is unbounded - or it bounds it"
								+ " SOMEWHERE ELSE, which is the same fact living in two homes"
								+ " and free to disagree the day one of them is edited", taken)
						.containsKey(taken);
			}
		}
	}

	/**
	 * EVERY FIELD OF THE MEMBER'S OWN FORM IS IN EXACTLY ONE OF THREE STATES, AND THIS IS
	 * THE FLOOR THAT SAYS SO.
	 *
	 * <p><b>Written this way because a list cannot be finished by thinking about the
	 * list</b> ({@code CLAUDE.md}, 05.09.2026). The three states are: this route takes it,
	 * this route refuses it by name, or it is carried somewhere else entirely and named here
	 * with the reason. A field added to {@code registracija.form.json} tomorrow belongs to
	 * none of the three and fails here, so nobody can add a box to the member's form and have
	 * the server silently throw its contents away.
	 *
	 * <p>The third list is written out because each entry is a different sentence and none of
	 * them can be derived; what CANNOT happen is a field that is in none of the three.
	 */
	@Test
	void everyFieldOfTheMembersFormIsTakenRefusedOrNamedAsLivingElsewhere() throws Exception {
		/* NOT ON THIS ROUTE AT ALL, each with the reason it is not.

		   `fatherName` and `shirtSize` stood here until the owner's choice of 24.09.2026 - „Ime
		   oca je pravni podatak istog reda kao datum rođenja" is that entry's own sentence - with
		   reasons saying both waited for him. He had answered: the size is the member's own and
		   is TAKEN, the father's name is an administrator's and is REFUSED, so neither is
		   „somewhere else" any more, and the check after the sweep below is what stops an
		   answered entry from staying here as an excuse. */
		Map<String, String> elsewhere = new LinkedHashMap<>();

		elsewhere.put("beginner", "decides the CATEGORY exactly as the date of birth"
				+ " does (PDL P5), and the owner's reason for refusing those two covers it");
		elsewhere.put("email", "PDL P28b, 2: changed by the member himself but only against a"
				+ " confirmation of the new address, which is a second table and its own"
				+ " route - see the head of MeWriteApi");
		elsewhere.put("password", "MePasswordApi, which asks for the old one and ends every"
				+ " other session (PDL P28b, 5)");
		elsewhere.put("passwordRepeat", "the same route; it is not data at all but the form"
				+ " checking itself");
		/* ~~`photo`, MePhotoApi, because a picture is a file and waits for a moderator.~~
		   The registration stopped asking for a picture on 28.09.2026, so this name excused
		   a field the form no longer has - which is the very thing the second half of this
		   case now refuses. The picture still goes to MePhotoApi; it simply is not a box on
		   this form any more, so there is nothing here to account for. */
		elsewhere.put("idNumber", "ADL A12 keeps it out of the table the portal's screens"
				+ " read, in competitor_document, with its own right of access");
		elsewhere.put("healthStatement", "a moment recorded once at registration, not a"
				+ " setting");
		elsewhere.put("parentConsent", "evidence that a consent was given, which cannot be"
				+ " edited afterwards without being something else (V8, parental_consent)");
		elsewhere.put("parentRelation", "the same row");

		List<String> unaccounted = new ArrayList<>();
		List<String> drawn = new ArrayList<>();

		for (JsonNode field : mapper.readTree(Files.readString(THE_FORM_HIS_ACCOUNT_IS_ON))
				.path("fields")) {

			String name = field.path("name").asString();

			drawn.add(name);

			if (!MeWriteApi.WHAT_THIS_ROUTE_TAKES.contains(name)
					&& !MeWriteApi.ONLY_AN_ADMINISTRATOR_CHANGES.contains(name)
					&& !elsewhere.containsKey(name)) {

				unaccounted.add(name);
			}
		}

		assertThat(unaccounted)
				.as("a box on the member's own form is neither taken by this route, nor refused"
						+ " by it, nor named as living somewhere else - so whatever a member"
						+ " types into it is thrown away in silence")
				.isEmpty();

		/* AND THE OTHER DIRECTION, WHICH THIS CASE DID NOT HAVE UNTIL 28.09.2026 AND WHICH
		   IS WHY IT WENT STALE IN SILENCE. `photo` sat on the list above for the length of
		   one branch after the form stopped asking for it, excusing a field nobody could
		   type into: the sweep is one way, so a name that stops being drawn is never looked
		   at again. That is the same shape `RegistrationApi.NOT_COLLECTED_YET` was written
		   against and the same one the rest of this file guards in both directions. */
		assertThat(drawn)
				.as("a field is named here as living somewhere else which the member's own form"
						+ " does not draw at all, so that entry excuses nothing")
				.containsAll(elsewhere.keySet());

		assertThat(MeWriteApi.WHAT_THIS_ROUTE_TAKES)
				.as("a field cannot be both taken and refused")
				.doesNotContainAnyElementsOf(MeWriteApi.ONLY_AN_ADMINISTRATOR_CHANGES);

		/* AND A FIELD THIS ROUTE TAKES OR REFUSES IS NOT ALSO EXCUSED AS LIVING ELSEWHERE.
		   Without this the sweep above is satisfied by either list at once, so an excuse whose
		   question has been answered can stay here for good, saying the field waits for a
		   decision the route has already carried out - which is how the two entries removed
		   above outlived the owner's answer of 24.09.2026. */
		assertThat(elsewhere.keySet())
				.as("a field is excused as living somewhere else although this route takes it")
				.doesNotContainAnyElementsOf(MeWriteApi.WHAT_THIS_ROUTE_TAKES);
		assertThat(elsewhere.keySet())
				.as("a field is excused as living somewhere else although this route refuses it")
				.doesNotContainAnyElementsOf(MeWriteApi.ONLY_AN_ADMINISTRATOR_CHANGES);
	}

	/* ------------------------------------------------------------------------------------
	   THE TOWN, WHICH IS THREE COLUMNS AND ONE FACT (V7).
	   ------------------------------------------------------------------------------------ */

	/**
	 * A TOWN OUT OF THE CODEBOOK EMPTIES THE TYPED ONE, AND A TYPED ONE EMPTIES THE KEY.
	 *
	 * <p>V7: {@code competitor_town_is_from_the_codebook_or_typed check ((place_id is null)
	 * <> (city is null))} and {@code competitor_typed_town_names_its_country check ((city is
	 * null) = (country_id is null))}. So the three columns are one fact and cannot be
	 * written one at a time - which is exactly what a {@code coalesce} on each of them would
	 * do, and the row would then be refused by the constraint rather than by anybody.
	 *
	 * <p><b>Both directions in one case, and in this order</b>, because a member who starts
	 * on a codebook town (which every member in this fixture does) and moves to a typed one
	 * measures only half of it: the other half is moving BACK, which is the direction that
	 * has to empty {@code city} and {@code country_id} together.
	 */
	@Test
	void theTownIsWrittenWholeInBothDirections() throws Exception {
		String country = aCountryCode();

		assertThat(changeAs(ME, changing("city", "  Zrenjanin  ", "country", country))
				.getStatus()).isEqualTo(200);

		assertThat(personalOf(ME).subList(4, 7))
				.as("a town typed by hand left the codebook key standing beside it, which V7"
						+ " refuses outright")
				.containsExactly("null", "Zrenjanin", country);

		long town = anotherTownOfTheCodebook();

		assertThat(changeAs(ME, changing("placeId", town)).getStatus()).isEqualTo(200);

		assertThat(personalOf(ME).subList(4, 7))
				.as("a town chosen out of the codebook left the typed name or its country"
						+ " standing, so the member lives in two places at once")
				.containsExactly(String.valueOf(town), "null", "null");
	}

	/* ------------------------------------------------------------------------------------------
	 * AND A MEMBER WHO MOVES COUNTRY TAKES HIS BALANCE WITH HIM, RESTATED IN THE MONEY HE IS BILLED IN
	 *
	 * Owner, 27.09.2026 (PDL 26), chosen between three outcomes: „Dvojka, 120 je kurs i tako ostaje do
	 * daljnjeg." And PDL 25 is why it has to happen at all: a balance is „uvek u valuti zavisno od
	 * drzave", so a member billed in euro from now on cannot go on holding dinars.
	 *
	 * WHY THESE CASES LIVE IN THIS FILE, which is otherwise about a profile form. Because
	 * `PUT /api/me` is the only route in the portal that writes `competitor.country_id` - measured, not
	 * assumed: every `update competitor set` and every `insert into competitor` in `src/main` was
	 * counted - and the owner's sentence names that moment and no other: „Trenutak je promena zemlje na
	 * zapisu clana, ne prijava i ne pocetak sezone."
	 * --------------------------------------------------------------------------------------- */

	/** The book of one member, as lines with their money on them, because a sum would hide the money. */
	private List<String> bookOf(String memberNumber) {
		return db.sql("select reason || ' ' || amount || ' ' || currency from balance_entry"
						+ " where competitor_id = (select id from competitor where member_number = ?)"
						+ " order by id")
				.param(memberNumber).query(String.class).list();
	}

	/**
	 * ONE REFERRAL EARNED, in the money he is billed in at the moment it is written.
	 *
	 * <p>600 dinars, which is what V4's referral row really says on the dinar side - so a translation
	 * that went the wrong way lands on 72.000 rather than on 5, and a rate that is not 120 lands
	 * somewhere else again.
	 */
	private void earnedAReferral(String memberNumber, String amount, String currency) {
		earnedAReferral(memberNumber, amount, currency, WHOSE_TEXT_WAS_REFUSED);
	}

	/**
	 * @param broughtIn whose activation earned it. It is a parameter because
	 *                  {@code balance_entry_one_a_referral} (V38) allows one reward per person brought
	 *                  in, so a member holding two lines has to have brought in two people
	 */
	private void earnedAReferral(String memberNumber, String amount, String currency,
			String broughtIn) {

		db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
						+ " referred_competitor_id, occurred_at, recorded_by_name) values ("
						+ " (select id from competitor where member_number = ?), ?::numeric, ?,"
						+ " 'referral', (select id from competitor where member_number = ?),"
						+ " timestamptz '2026-10-02 09:00:00+00', 'Neko Ko Je Knjizio')")
				.params(memberNumber, amount, currency, broughtIn)
				.update();
	}

	/** A town of the codebook that is in Serbia, so moving there changes the money he is billed in. */
	private long atownInSerbia() {
		return db.sql("select geonames_id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1")
				.query(Long.class).single();
	}

	/**
	 * MOVING FROM ABROAD TO SERBIA RESTATES HIS BOOK IN DINARS, AS TWO LINES.
	 *
	 * <p><b>Two lines and not one, and that is the whole shape of the answer.</b> Every line carries its
	 * own money now, so the balance is the sum of the lines IN HIS CURRENCY - and a sum across two
	 * currencies is not a number. So the whole of the old balance is taken OUT of euro and the restated
	 * amount is put IN to dinars: the euro side then sums to exactly nought, which is the honest
	 * statement that nothing is left there, and every line still says truthfully what money it was
	 * written in.
	 *
	 * <p><b>And the old lines are NOT rewritten, which is not a preference:</b>
	 * {@code a_balance_entry_is_written_once} (V38) refuses it outright, and ADL asks for „nepromenljive
	 * stavke". A member is entitled to see THAT a translation happened.
	 *
	 * <p><b>The amount is the price list's own number in the other column</b>, 5 euro becoming 600
	 * dinars, which is the strongest form this case can take: a rate that was wrong would not land on
	 * the figure V4 publishes for the same thing.
	 */
	@Test
	void movingToSerbiaRestatesHisBookInDinarsAsTwoLines() throws Exception {
		earnedAReferral(ME, "5", "EUR");

		assertThat(changeAs(ME, changing("placeId", atownInSerbia())).getStatus()).isEqualTo(200);

		assertThat(bookOf(ME))
				.as("his balance was not restated in the money he is billed in from now on")
				.containsExactly("referral 5.00 EUR", "conversion -5.00 EUR", "conversion 600.00 RSD");
	}

	/**
	 * AND MOVING BACK GOES THE OTHER WAY, WHICH IS A SECOND CASE AND NOT THE SAME ONE MIRRORED.
	 *
	 * <p>A rate applied the wrong way round is right in exactly one direction, and which direction that
	 * is depends on which one the case happened to pick. 600 dinars back to 5 euro is the other half,
	 * and it goes through the typed-town road rather than the codebook one so that BOTH ways a country
	 * can arrive (V7) reach this code: a member moving to a town he types by hand is exactly as much a
	 * change of country as one picking out of the codebook, and a reading that only asked
	 * {@code place_id} would see nothing here.
	 */
	@Test
	void andMovingAbroadAgainGoesTheOtherWayThroughAtownHeTypesByHand() throws Exception {
		earnedAReferral(ME, "600", "RSD");

		db.sql("update competitor set place_id = " + "(select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1)"
						+ " where member_number = ?")
				.param(ME).update();

		String abroad = db.sql("select code from country where code <> 'RS' order by code limit 1")
				.query(String.class).single();

		assertThat(changeAs(ME, changing("city", "Zurich", "country", abroad)).getStatus())
				.isEqualTo(200);

		assertThat(bookOf(ME))
				.as("a balance moving the other way was not restated, or was restated at the wrong rate")
				.containsExactly("referral 600.00 RSD", "conversion -600.00 RSD", "conversion 5.00 EUR");
	}

	/**
	 * A CHANGE OF COUNTRY THAT DOES NOT CHANGE THE MONEY WRITES NOTHING, and that is its own state.
	 *
	 * <p>Germany to France is a change of country and no change of currency, and so is Shanghai to
	 * anywhere else outside Serbia. Without this case a route that restated a balance on every change of
	 * COUNTRY would pass, and a member moving between two euro countries would collect a pair of lines
	 * saying his five euro are five euro.
	 */
	@Test
	void achangeOfCountryThatDoesNotChangeTheMoneyWritesNothing() throws Exception {
		earnedAReferral(ME, "5", "EUR");

		String abroad = db.sql("select code from country where code <> 'RS' order by code limit 1")
				.query(String.class).single();

		assertThat(changeAs(ME, changing("city", "Zurich", "country", abroad)).getStatus())
				.isEqualTo(200);

		assertThat(bookOf(ME))
				.as("a balance was restated although the money he is billed in did not change")
				.containsExactly("referral 5.00 EUR");
	}

	/**
	 * AND A CHANGE OF TOWN INSIDE ONE COUNTRY WRITES NOTHING EITHER, which is a different state again.
	 *
	 * <p>Belgrade to Novi Sad. Without this a route that restated on every change of TOWN would pass,
	 * and this is the commonest edit anybody makes to that field.
	 */
	@Test
	void achangeOfTownInsideOneCountryWritesNothing() throws Exception {
		earnedAReferral(ME, "5", "EUR");

		assertThat(changeAs(ME, changing("placeId", anotherTownOfTheCodebook())).getStatus())
				.isEqualTo(200);

		assertThat(bookOf(ME))
				.as("a balance was restated although he stayed in the same country")
				.containsExactly("referral 5.00 EUR");
	}

	/**
	 * AND A REQUEST THAT NAMES NO TOWN AT ALL NEVER EVEN ASKS, which is the third way of writing
	 * nothing.
	 *
	 * <p>A member mending his telephone number cannot have changed his country, so the currency is not
	 * looked up at all - and a route that looked it up anyway would be a statement on every keystroke of
	 * a profile form. What this case can assert is the outcome: no line.
	 */
	@Test
	void arequestThatNamesNoTownRestatesNothing() throws Exception {
		earnedAReferral(ME, "5", "EUR");

		assertThat(changeAs(ME, changing("phone", "0601234")).getStatus()).isEqualTo(200);

		assertThat(bookOf(ME)).containsExactly("referral 5.00 EUR");
	}

	/**
	 * AN EMPTY BOOK WRITES NO LINES, WHICH IS NOT AN OPTIMISATION.
	 *
	 * <p>{@code balance_entry_a_conversion_moves_something} (V42) refuses a line of nought, and rightly:
	 * a member with no balance has nothing to restate, and a pair of lines saying so would be two facts
	 * about money that never moved. Without the guard this answers 500 on a member's own profile form,
	 * which is the commonest request the portal serves and the commonest member - most of them have
	 * brought in nobody.
	 */
	@Test
	void anemptyBookWritesNoLinesRatherThanAlineOfNothing() throws Exception {
		assertThat(bookOf(ME))
				.as("he holds a balance, so this case is not about an empty book")
				.isEmpty();

		assertThat(changeAs(ME, changing("placeId", atownInSerbia())).getStatus())
				.as("a member with an empty book was answered 500 for moving country")
				.isEqualTo(200);

		assertThat(bookOf(ME)).isEmpty();
	}

	/**
	 * AND A LINE IN A MONEY THAT IS NOT HIS IS NOT HIS BALANCE, WHICH IS THE ONE THING NO OTHER CASE
	 * CAN SAY.
	 *
	 * <p><b>This case exists because a mutation survived, and the survival was predicted.</b>
	 * {@code BalanceBook.of} sums his lines filtered by his currency, and
	 * {@code BalanceBook}'s own note says why that filter looks redundant: a correct translation takes
	 * the whole of the old balance OUT of the old money, so a member's lines in a currency he has left
	 * sum to exactly nought and an UNFILTERED sum would come out right anyway. Measured on this branch:
	 * loosening the filter to {@code (currency = ? or true)} left all 73 cases of this file green.
	 *
	 * <p><b>Which is precisely the trap, and it is the reason the filter is there.</b> The two readings
	 * agree while the translation is correct and part company the moment it is not - and that is the one
	 * moment anybody needs them to disagree. No behaviour can reach that state, because every route that
	 * writes a line writes it in the member's own money; so the state is arranged by the FIXTURE, which
	 * is what a fixture is for.
	 *
	 * <p><b>The numbers are chosen so a wrong reading is loud.</b> He is billed in euro and holds 5 of
	 * them, plus a stray 600 in dinars that is nobody's business. Filtered, he takes 5 euro to Serbia
	 * and gets 600 dinars - which is V4's own dinar figure for the same thing. Unfiltered he would take
	 * 605 and get 72.600, so a filter that stopped binding is out by two orders of magnitude rather than
	 * by a rounding.
	 */
	@Test
	void alineInAmoneyThatIsNotHisIsNotHisBalance() throws Exception {
		earnedAReferral(ME, "5", "EUR");
		earnedAReferral(ME, "600", "RSD", WAITING_IN_ANOTHER_TAB);

		assertThat(changeAs(ME, changing("placeId", atownInSerbia())).getStatus()).isEqualTo(200);

		assertThat(bookOf(ME))
				.as("the stray line in a money he is not billed in was counted as his, so the whole"
						+ " translation is out by the rate")
				.containsExactly("referral 5.00 EUR", "referral 600.00 RSD", "conversion -5.00 EUR",
						"conversion 600.00 RSD");
	}

	/**
	 * AND HIS STANDING PROMISE GOES, EVEN WHEN HIS BOOK IS EMPTY, WHICH IS WHERE THOSE TWO COME APART.
	 *
	 * <p><b>Why it goes at all.</b> V38 left {@code balance_promise} deliberately without an
	 * immutability trigger, „because the day a decision does call for re-minting a code, that is a
	 * decision about a screen and not a schema migration". This is that day: a slip minted before he
	 * moved is not payable either way, because {@code frontend/src/data/paymentQr.ts} mints a dinar
	 * member an IPS slip prefixed {@code RSD} and a euro member a PayPal link carrying
	 * {@code currency_code: 'EUR'} - two instruments on two accounts, not one slip in two currencies.
	 *
	 * <p><b>Why it goes even with an empty book, which is the point of this case.</b> A member whose book
	 * was empty was still minted a code, for the whole fee, and {@code balance_promise} records that
	 * nought so his next look is held to it. Written as ONE condition with the translation, his
	 * unpayable slip would survive exactly because he had no balance.
	 *
	 * <p><b>Every season's and not just the one on sale</b>, because minting spends nothing and V38 says
	 * two seasons' codes can both stand. A change of country happens at one instant, so every promise he
	 * holds was minted in the money he has just left.
	 */
	@Test
	void everyPromiseHeHoldsGoesWithTheChangeOfCountryEvenWithAnEmptyBook() throws Exception {
		for (int season : new int[] {2028, 2029}) {
			db.sql("insert into balance_promise (competitor_id, season, amount, currency, promised_at)"
							+ " values ((select id from competitor where member_number = ?), ?, 0, 'EUR',"
							+ " timestamptz '2026-10-02 09:00:00+00')")
					.params(ME, season).update();
		}

		assertThat(changeAs(ME, changing("placeId", atownInSerbia())).getStatus()).isEqualTo(200);

		assertThat(db.sql("select count(*) from balance_promise where competitor_id ="
						+ " (select id from competitor where member_number = ?)")
						.param(ME).query(Long.class).single())
				.as("a slip minted in the money he has left is still standing, so his next look is held"
						+ " to a number he cannot pay")
				.isZero();
	}

	/**
	 * AND THE BOOK SAYS WHO DID IT, WHICH IS HE HIMSELF.
	 *
	 * <p>{@code balance_entry.recorded_by_name} is {@code not null} and ADL asks for „ko". Nobody in the
	 * administration was involved in a member editing his own record, so naming a moderator would be a
	 * false record and leaving it blank is refused by
	 * {@code balance_entry_recorded_by_name_not_blank}. What it carries is the name on HIS OWN ACCOUNT,
	 * which this fixture deliberately makes different from his member name - so a line credited to the
	 * wrong reader shows up as a different name rather than as the same one twice.
	 */
	@Test
	void thebookSaysHeHimselfDidIt() throws Exception {
		earnedAReferral(ME, "5", "EUR");

		assertThat(changeAs(ME, changing("placeId", atownInSerbia())).getStatus()).isEqualTo(200);

		assertThat(db.sql("select distinct recorded_by_name from balance_entry"
						+ " where competitor_id = (select id from competitor where member_number = ?)"
						+ " and reason = 'conversion'")
						.param(ME).query(String.class).list())
				.containsExactly(THE_NAME_ON_THE_ACCOUNT + " " + THE_SURNAME_ON_THE_ACCOUNT);
	}

	/**
	 * AND A ROUNDED TRANSLATION IS ROUNDED HALF UP, WHICH IS THE PORTAL'S RULE AND NOT THIS BRANCH'S.
	 *
	 * <p>{@code BtlScoreCalculator} rounds its points that way and {@code WhatAResultChangeSays} its
	 * printed numbers, and every money column is {@code numeric(10,2)}. 650 dinars is 5.41666... euro,
	 * so it rounds up to 5.42; the case measures it through the ROUTE rather than through
	 * {@code Balance.translated} alone, because the column it lands in is what decides whether a third
	 * decimal was ever possible.
	 */
	@Test
	void aroundedTranslationLandsOnTwoDecimals() throws Exception {
		earnedAReferral(ME, "650", "RSD");

		db.sql("update competitor set place_id = (select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1)"
						+ " where member_number = ?")
				.param(ME).update();

		String abroad = db.sql("select code from country where code <> 'RS' order by code limit 1")
				.query(String.class).single();

		assertThat(changeAs(ME, changing("city", "Zurich", "country", abroad)).getStatus())
				.isEqualTo(200);

		assertThat(bookOf(ME))
				.containsExactly("referral 650.00 RSD", "conversion -650.00 RSD", "conversion 5.42 EUR");
	}

	/**
	 * AND A REQUEST THAT SAYS NOTHING ABOUT THE TOWN LEAVES ALL THREE COLUMNS ALONE.
	 *
	 * <p>ADL A54 on this route's own terms: „izostavljeno polje... sme da znaci 'ne diraj',
	 * nikad 'vrati na podrazumevano'." Read the other way, a member mending his telephone
	 * number would be moved out of his own town, and there is no default a town could fall
	 * back to that anybody chose.
	 */
	@Test
	void aRequestThatNamesNoTownLeavesTheTownAlone() throws Exception {
		List<String> before = personalOf(ME).subList(4, 7);

		assertThat(changeAs(ME, changing("phone", "0601234")).getStatus()).isEqualTo(200);

		assertThat(personalOf(ME).subList(4, 7))
				.as("a request that never mentioned the town moved it")
				.isEqualTo(before);
	}

	/**
	 * A TOWN SAID IN BOTH WAYS AT ONCE, OR IN HALF OF ONE, IS NOT A TOWN.
	 *
	 * <p>The owner, 11.08.2026: a town of the codebook „nosi svoju drzavu, koja se ne menja",
	 * so a country sent beside one would be the portal letting somebody put Belgrade in
	 * France. And half of the typed shape is not a town either - a name with no country, or a
	 * country with no name - because V7 binds those two to each other.
	 *
	 * <p>Refused rather than half-written, and the case reads the row afterwards to say so.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "both", "cityAlone", "countryAlone", "cityBlank", "countryBlank" })
	void aTownSaidTwiceOrHalfSaidIsRefused(String how) throws Exception {
		String country = aCountryCode();
		String body = switch (how) {
			case "both" -> changing("placeId", anotherTownOfTheCodebook(), "city", "Nis",
					"country", country);
			case "cityAlone" -> changing("city", "Nis");
			case "countryAlone" -> changing("country", country);
			/* SENT AND EMPTY, WHICH IS NOT THE SAME REQUEST AS NOT SENT, and the two rows
			   below are here because the coverage gate named the branch that tells them
			   apart. A form posts an untouched box as an empty value, so „he cleared the
			   town's name but left its country" is a request that really arrives - and it is
			   half a town, exactly like naming one of the two and nothing else. Read as „not
			   sent" it would be a country written beside a name that is no longer there,
			   which V7's `competitor_typed_town_names_its_country` refuses at the row. */
			case "cityBlank" -> changing("city", "   ", "country", country);
			default -> changing("city", "Nis", "country", "");
		};

		List<String> before = personalOf(ME);
		MockHttpServletResponse answer = changeAs(ME, body);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.THE_TOWN_IS_NOT_SAID_ONCE);
		assertThat(personalOf(ME))
				.as("the row moved although the town was refused")
				.isEqualTo(before);
	}

	/**
	 * AND A TOWN OR A COUNTRY THE CODEBOOK DOES NOT HAVE IS REFUSED BY THE PORTAL.
	 *
	 * <p>Told apart from the refusal above, because the member's way out differs: one is
	 * „you filled in two boxes that are alternatives" and the other is „nothing here is that
	 * place". Left to the foreign key, both would be a 500.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "place", "country" })
	void aTownNothingMapsIsRefusedByThePortalAndNotByAForeignKey(String which) throws Exception {
		String body = "place".equals(which)
				? changing("placeId", 999999999L)
				: changing("city", "Nis", "country", "ZZ");

		List<String> before = personalOf(ME);
		MockHttpServletResponse answer = changeAs(ME, body);

		assertThat(answer.getStatus())
				.as("a %s nothing maps came back as something other than a refusal the member can"
						+ " act on, which is what a foreign key violation would look like", which)
				.isEqualTo(400);
		assertThat(reasonIn(answer)).isEqualTo(MeWriteApi.THE_TOWN_IS_NOT_KNOWN);
		assertThat(personalOf(ME)).isEqualTo(before);
	}

	/**
	 * THE SAME MALFORMED TOWN IS REFUSED WHEREVER IT IS SENT, AND THIS IS THE MUTATION THAT
	 * CATCHES THE TWO HOMES DRIFTING APART.
	 *
	 * <p><b>Why it exists.</b> {@code CLAUDE.md}, 19.09.2026: „Svaka cinjenica koja zivi na
	 * dva mesta se imenuje pre koda, zajedno sa tim koje mesto odlucuje i kojom mutacijom se
	 * hvata da su se razisla." What shapes of town this portal accepts is such a fact:
	 * {@link RegistrationApi} answers it for a member being made, {@link EventWriteApi} for
	 * an event, and {@link MeWriteApi} for a member's own row. The place that decides FOR THE
	 * MEMBER'S OWN ROW is {@code MeWriteApi}; what this case holds is that loosening it alone
	 * goes red.
	 *
	 * <p>The two routes answer different things - registration refuses the whole form with
	 * its own word, and this one names the town - so what is compared is the only thing both
	 * of them promise: neither writes the row.
	 */
	@Test
	void theSameMalformedTownIsRefusedWhereverItIsSent() throws Exception {
		long town = anotherTownOfTheCodebook();
		String country = aCountryCode();

		assertThat(changeAs(ME, changing("placeId", town, "city", "Nis", "country", country))
				.getStatus())
				.as("a town named in both ways at once was taken on the member's own row")
				.isEqualTo(400);

		long before = db.sql("select count(*) from competitor").query(Long.class).single();

		Map<String, Object> registering = new LinkedHashMap<>();

		registering.put("firstName", "Petar");
		registering.put("lastName", "Petrovic");
		registering.put("fatherName", "Milorad");
		registering.put("birthDate", "1990-01-01");
		registering.put("gender", "M");
		registering.put("beginner", true);
		registering.put("email", "nov-clan@primer.rs");
		registering.put("password", "ovo je jedna duga lozinka");
		registering.put("passwordRepeat", "ovo je jedna duga lozinka");
		registering.put("address", "Ulica slobode 15");
		registering.put("placeId", town);
		registering.put("city", "Nis");
		registering.put("country", country);
		registering.put("idNumber", "AB1234567");
		registering.put("shirtSize", "M");
		registering.put("healthStatement", true);
		registering.put("formOpened", opened.openedAt(clock.instant().minusSeconds(60)));

		assertThat(http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
						.post("/api/registration").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(mapper.writeValueAsString(registering)))
				.andReturn().getResponse().getStatus())
				.as("the same town named in both ways at once was taken by registration, so the"
						+ " two homes of this rule have drifted apart")
				.isEqualTo(400);

		assertThat(db.sql("select count(*) from competitor").query(Long.class).single())
				.as("a member was written from a form carrying a town named twice")
				.isEqualTo(before);
	}

	// ------------------------------------------------------------------------------------
	// P8U: A MEMBER WHOSE FEE DOES NOT STAND (PDL P8, 10.10.2026)
	// ------------------------------------------------------------------------------------

	/**
	 * What PDL P8 gives a member before he pays, in the decision's own words, „svoje podatke za
	 * evidenciju i majicu", spelt as {@link MeWriteApi.Change} spells them. Written out here and
	 * not derived, because it is the half of the sentence the production list does not carry;
	 * {@link #everyFieldThisRouteTakesIsHisBeforeHePaysOrMakesHimSeen} is the floor under both.
	 */
	private static final List<String> HIS_BEFORE_HE_PAYS = List.of("firstName", "lastName",
			"address", "phone", "placeId", "city", "country", "shirtSize",
			/* The wish to join the community on Viber, which makes nobody seen by anybody but the moderation
			   of the members, and which the owner keeps from the registration on (20.11.2026: „želja se pamti od
			   registracije"). */
			"viberCommunity");

	/**
	 * The three ways of being a member whose fee does not stand. PDL P8 of 11.10.2026 reads them as two:
	 * somebody who registered and NEVER PAID keeps the list of 10.10.2026, and a member whose fee has
	 * LAPSED keeps the renewal and his profile and nothing else. The rule tells the two apart by the
	 * member number, so the third is there to say that a row of {@code membership} is not what tells
	 * them apart.
	 */
	private enum NotPaid {

		/** No number (V16), not active, and no row of membership. */
		NEVER_PAID,

		/** A number, not active, a row of membership for 2028 given free of the fee (a season that does
		 *  not count today), so a row of another season is not what tells him apart. */
		LAPSED_WITH_A_ROW,

		/** A number, not active, and no row at all: the one a rule that read the row would take for NEVER_PAID. */
		LAPSED_WITHOUT_A_ROW
	}

	/**
	 * A member who has not paid, behind an account of his own, and the address it signs in with.
	 *
	 * @param kind which of the three ways of not having paid he is (see {@link NotPaid})
	 */
	private String aMemberWhoHasNotPaid(NotPaid kind) {
		String email = switch (kind) {
			case NEVER_PAID -> "nikad-placeno@primer.rs";
			case LAPSED_WITH_A_ROW -> "istekla-clanarina@primer.rs";
			case LAPSED_WITHOUT_A_ROW -> "istekla-bez-reda@primer.rs";
		};

		long id = db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Neplacen', 'Neplacenic', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, ?,"
						+ " 'Tekst koji stoji.', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-01-01 10:00:00+00') returning id")
				.params(kind == NotPaid.NEVER_PAID ? null : "000900",
						String.format("%016x", ++issued))
				.query(Long.class).single();

		if (kind == NotPaid.LAPSED_WITH_A_ROW) {
			db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
							+ " values (?, 2028, 'feeExempt', 'Probni Probic',"
							+ " timestamptz '2026-10-20 10:00:00+00')")
					.param(id).update();
		}

		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values"
						+ " (?, ?, ?, (select id from role where code = 'competitor'), ?)")
				.params(THE_NAME_ON_THE_ACCOUNT, THE_SURNAME_ON_THE_ACCOUNT, email, id).update();

		openSession(email);

		return email;
	}

	private MockHttpServletResponse sentBy(String email, String body) throws Exception {
		return sent(body, new Cookie(SessionCookie.NAME, sessions.get(email).secret()));
	}

	/** Every column of his own the route could touch, read back in one fixed order. */
	private List<Object> everythingOf(String email) {
		return db.sql("select c.bio, c.profile_hidden, c.phone, c.address, c.shirt_size,"
						+ " c.birthday_shown, c.first_name from competitor c join account a on a.competitor_id = c.id"
						+ " where a.email = ?")
				.param(email)
				.query((row, one) -> java.util.Arrays.<Object>asList(row.getString(1),
						row.getBoolean(2), row.getString(3), row.getString(4), row.getString(5),
						row.getString(6), row.getString(7)))
				.single();
	}

	/**
	 * A MEMBER WHO HAS NEVER PAID CHANGES HIS DATA AND HIS SHIRT, AND IT TAKES EFFECT AT ONCE.
	 *
	 * <p>PDL P8, 10.10.2026: „Sme: ... svoje podatke za evidenciju i majicu", and PDL P8 of 11.10.2026
	 * keeps that list for „člana koji nikad nije platio". A member whose fee has LAPSED does not have it
	 * (see {@link #aMemberWhoseFeeHasLapsedChangesNothingHereWhateverHeSends}).
	 */
	@Test
	void aMemberWhoHasNeverPaidChangesHisDataAndHisShirt() throws Exception {
		String email = aMemberWhoHasNotPaid(NotPaid.NEVER_PAID);

		MockHttpServletResponse answer = sentBy(email, changing("phone", "0601234567", "address",
				"Nova ulica 2", "shirtSize", "L"));

		assertThat(answer.getStatus())
				.as("a member who has never paid was refused what PDL P8 gives him before he pays")
				.isEqualTo(200);
		assertThat(everythingOf(email))
				.as("his telephone, his address and his size were not written, or the rest was")
				.containsExactly("Tekst koji stoji.", false, "0601234567", "Nova ulica 2", "L",
						"none", "Neplacen");
	}

	/**
	 * AND WHAT MAKES HIM SEEN IS AN ADDRESS THAT IS NOT THERE, THE WHOLE REQUEST AND NOTHING
	 * WRITTEN, WHATEVER ELSE THE REQUEST CARRIES.
	 *
	 * <p>„Ne sme ništa što ga čini vidljivim ...: sliku, biografiju, skrivanje profila" (PDL P8,
	 * 10.10.2026), answered with ADL A8's 404. Each body is a different way of carrying one of the
	 * two: alone, sent as nothing, beside a field that IS his, and beside a field only an
	 * administrator changes - which shows the question is asked before that one, so the answer
	 * does not depend on what else came.
	 *
	 * <p><b>The member whose fee stands is the anchor, with a body of the same kind</b>: he is
	 * not turned away, so what turns the other away is his fee and not the body.
	 *
	 * <p><b>Only a member who has NEVER paid is asked here.</b> A member whose fee has lapsed is turned
	 * away from the whole route, so for him these five bodies are refused for another reason and would
	 * say nothing about the two fields; he is asked in
	 * {@link #aMemberWhoseFeeHasLapsedChangesNothingHereWhateverHeSends}.
	 */
	@Test
	void whatMakesAMemberWhoHasNeverPaidSeenIsAnAddressThatIsNotThere() throws Exception {

		String email = aMemberWhoHasNotPaid(NotPaid.NEVER_PAID);
		List<Object> before = everythingOf(email);
		long queued = howManyRowsInTheQueue();

		Map<String, String> bodies = new LinkedHashMap<>();
		bodies.put("the biography", changing("bio", "Trcim od 2010."));
		bodies.put("the switch", changing("profileHidden", true));
		bodies.put("what his profile shows of his birthday", changing("birthdayShown", "full"));
		bodies.put("the biography sent as nothing", changing("bio", null));
		bodies.put("the biography beside his telephone", changing("phone", "0601234567", "bio",
				"Trcim od 2010."));
		bodies.put("the switch beside a date of birth", changing("birthDate", "1990-01-01",
				"profileHidden", false));

		for (Map.Entry<String, String> one : bodies.entrySet()) {
			MockHttpServletResponse answer = sentBy(email, one.getValue());

			assertThat(answer.getStatus())
					.as("%s, from a member who has not paid, was not answered as an address that is"
							+ " not there", one.getKey())
					.isEqualTo(404);
			assertThat(answer.getContentAsString())
					.as("%s: a refusal that says anything says that a write lives here", one.getKey())
					.isEmpty();
		}

		assertThat(everythingOf(email))
				.as("a refused request wrote something of his anyway")
				.isEqualTo(before);
		assertThat(howManyRowsInTheQueue())
				.as("a refused request put something in front of a moderator anyway")
				.isEqualTo(queued);

		assertThat(changeAs(ME, changing("phone", "0601234567", "bio", "Moje nove reci."))
				.getStatus())
				.as("the member whose fee stands was turned away by a body of the same kind, so the"
						+ " body and not the fee is what the refusal reads")
				.isEqualTo(200);
	}

	/**
	 * A MEMBER WHOSE FEE HAS LAPSED CHANGES NOTHING HERE, WHATEVER HE SENDS: THE WHOLE REQUEST IS AN
	 * ADDRESS THAT IS NOT THERE, AND NOTHING IS WRITTEN.
	 *
	 * <p>PDL P8, 11.10.2026, the owner's choice between offered outcomes: „Istekao član po odluci od
	 * 19.09.2026 dopire samo do obnove i svog profila: izmena podataka (`PUT /api/me`) i lozinke
	 * (`PUT /api/me/password`) mu daje 404". So the data and the shirt that a member who never paid
	 * keeps are not his, and neither are the two fields that make a member seen; the answer is ADL A8's
	 * 404 with nothing in it.
	 *
	 * <p><b>Both kinds of lapsed member are asked</b>, the one who holds a row of {@code membership} and
	 * the one who holds none, because the rule tells him from somebody who never paid by the member
	 * number, and a rule that read the row would let the second one through.
	 *
	 * <p><b>Each body is a different way of being a body, and the question comes before every one of
	 * them</b>: what a member who may use the route changes (his data), what makes a member seen, a date
	 * of birth only an administrator changes (a member who may use the route is told 400 for it), and a
	 * body that cannot be read or is not there (he is told 400 for those too).
	 *
	 * <p><b>The anchors are members who may use the route, sent the SAME bodies</b>: one who never paid
	 * and one whose fee stands are each answered 200 for his data, and the one who never paid is
	 * answered 400 for the date of birth and for a body that cannot be read. So the 404 is the lapse,
	 * and not a request that was simply broken or a route that answers everybody so.
	 */
	@ParameterizedTest
	@EnumSource(value = NotPaid.class, names = {"LAPSED_WITH_A_ROW", "LAPSED_WITHOUT_A_ROW"})
	void aMemberWhoseFeeHasLapsedChangesNothingHereWhateverHeSends(NotPaid kind) throws Exception {
		String email = aMemberWhoHasNotPaid(kind);
		List<Object> before = everythingOf(email);
		long queued = howManyRowsInTheQueue();

		String hisData = changing("phone", "0601234567", "address", "Nova ulica 2", "shirtSize", "L");
		String aDateOfBirthBesideHisTelephone = changing("birthDate", "1990-01-01", "phone",
				"0601234567");

		Map<String, String> bodies = new LinkedHashMap<>();
		bodies.put("his data and his shirt", hisData);
		bodies.put("the biography", changing("bio", "Trcim od 2010."));
		bodies.put("the switch", changing("profileHidden", true));
		bodies.put("a date of birth beside his telephone", aDateOfBirthBesideHisTelephone);
		bodies.put("a body that cannot be read", "{");
		bodies.put("no body at all", "");

		for (Map.Entry<String, String> one : bodies.entrySet()) {
			MockHttpServletResponse answer = sentBy(email, one.getValue());

			assertThat(answer.getStatus())
					.as("%s, from a member whose fee has lapsed (%s), was not answered as an address that"
							+ " is not there", one.getKey(), kind)
					.isEqualTo(404);
			assertThat(answer.getContentAsString())
					.as("%s: a refusal that says anything says that a write lives here", one.getKey())
					.isEmpty();
		}

		assertThat(everythingOf(email))
				.as("a refused request wrote something of a member whose fee has lapsed anyway")
				.isEqualTo(before);
		assertThat(howManyRowsInTheQueue())
				.as("a refused request put something in front of a moderator anyway")
				.isEqualTo(queued);

		String neverPaid = aMemberWhoHasNotPaid(NotPaid.NEVER_PAID);

		assertThat(sentBy(neverPaid, hisData).getStatus())
				.as("a member who has never paid was turned away by the same data, so the 404 above is"
						+ " the body and not the lapse")
				.isEqualTo(200);
		assertThat(sentBy(neverPaid, aDateOfBirthBesideHisTelephone).getStatus())
				.as("a member who has never paid was not told 400 for a date of birth, so the question"
						+ " about the lapse is not shown to come before that one")
				.isEqualTo(400);
		assertThat(sentBy(neverPaid, "{").getStatus())
				.as("a member who has never paid was not told 400 for a body that cannot be read, so the"
						+ " question about the lapse is not shown to come before the body is read")
				.isEqualTo(400);
		assertThat(changeAs(ME, hisData).getStatus())
				.as("the member whose fee stands was turned away by the same data, so the body and not"
						+ " the lapse is what the refusals read")
				.isEqualTo(200);
	}

	/**
	 * EVERY FIELD THIS ROUTE TAKES IS EITHER HIS BEFORE HE PAYS OR ON THE LIST OF WHAT MAKES HIM
	 * SEEN, AND NONE IS BOTH.
	 *
	 * <p>The floor under {@link MeWriteApi#ONLY_A_MEMBER_WHOSE_FEE_STANDS_CHANGES}, in the same
	 * commit as the list. Read off {@link MeWriteApi.Change} itself, so a field added to the
	 * record tomorrow fails here until somebody says on which side of PDL P8's sentence of
	 * 10.10.2026 it stands, rather than being his before he pays by default.
	 */
	@Test
	void everyFieldThisRouteTakesIsHisBeforeHePaysOrMakesHimSeen() {
		List<String> onTheRecord = new ArrayList<>();

		for (RecordComponent one : MeWriteApi.Change.class.getRecordComponents()) {
			onTheRecord.add(one.getName());
		}

		assertThat(MeWriteApi.ONLY_A_MEMBER_WHOSE_FEE_STANDS_CHANGES)
				.as("a field is both his before he pays and something that makes him seen")
				.doesNotContainAnyElementsOf(HIS_BEFORE_HE_PAYS)
				.isNotEmpty();

		List<String> both = new ArrayList<>(MeWriteApi.ONLY_A_MEMBER_WHOSE_FEE_STANDS_CHANGES);
		both.addAll(HIS_BEFORE_HE_PAYS);

		assertThat(both)
				.as("a field this route takes is on neither side of PDL P8's sentence, or a side names"
						+ " a field the route does not take")
				.containsExactlyInAnyOrderElementsOf(onTheRecord);
	}
}
