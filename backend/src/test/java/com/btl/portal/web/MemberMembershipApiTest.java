package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * {@link MemberMembershipApi}: a season cancelled, or its basis changed, from the member's row.
 *
 * <p><b>THE SETUP SEPARATES EVERY SECOND SOURCE OF ONE VALUE</b>, and each is named so a case cannot
 * stand on two at once:
 * <ul>
 * <li><b>the season</b> is the clock's: the cases stand after 15 October (2028 on sale while 2027 is
 * run, and the member holds both), before it, at half past midnight of 1 January in Belgrade, which
 * is still 31 December in UTC, and in 2026; the season acted on is never the only one he holds;</li>
 * <li><b>whether he is active</b> is what the remaining rows say (nothing is written for it since V86): a
 * member who keeps the running season stays active, one who keeps only an older one does not, and one
 * who keeps nothing does not;</li>
 * <li><b>the book</b> is the season's: the member also holds a credit of 2027 and a reward of his own
 * for bringing somebody in, and neither is reversed; his referrer's book is not touched;</li>
 * <li><b>the promise</b> is the season's: one stands for 2027 as well, and stays;</li>
 * <li><b>the trail</b> is the account that asked: the member has an account of his own, under a name
 * that is not the moderator's;</li>
 * <li><b>the recipient</b> is the member: never the whole league, never the moderator (who is himself
 * a member), never the referrer, never a third member.</li>
 * </ul>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class MemberMembershipApiTest {

	/** 2028 on sale while 2027 is run: 35 EUR plus the fee of 3. */
	private static final Instant AFTER_THE_FIFTEENTH = Instant.parse("2027-11-26T09:00:00Z");

	/** 2027 on sale and run. */
	private static final Instant BEFORE_THE_FIFTEENTH = Instant.parse("2027-09-10T09:00:00Z");

	/** 00:30 of 1 January 2028 in Belgrade, still 2027 in UTC: 2028 on sale and run. */
	private static final Instant HALF_PAST_MIDNIGHT = Instant.parse("2027-12-31T23:30:00Z");

	/** 2027 on sale, by the floor of the first season, while the calendar runs 2026. */
	private static final Instant IN_2026 = Instant.parse("2026-10-18T09:00:00Z");

	private static final String THE_SUPERADMIN = "superadmin-storno@primer.rs";

	private static final String OVER_THE_MEMBERS = "moderator-clanovi-storno@primer.rs";

	private static final String A_MODERATOR_WHO_IS_A_MEMBER = "moderator-clan-storno@primer.rs";

	private static final String ANOTHER_OVER_THE_MEMBERS = "moderator-clanovi-drugi-storno@primer.rs";

	private static final String THE_MEMBERS_OWN = "clan-sopstveni-storno@primer.rs";

	private static final String OVER_THE_EVENTS_ONLY = "moderator-dogadjaji-storno@primer.rs";

	private static final String A_TOWN_ABROAD = "(select id from place where rank = 1)";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender,"
			+ " birth_date, place_id, city, country_id, first_season,"
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	/** The subject of the line a payment writes, which a cancellation must not stand beside on its own. */
	private static final String RECORDED = "Evidentirana je tvoja uplata članarine";

	private static final String CHANGED = "Promenjen je osnov tvog članstva";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private AClockTheCaseMoves clock;

	/** Watched and never stubbed: the decision is „bez mejla". */
	@MockitoSpyBean
	private Postman postman;

	/** Watched, since the ducats are followed after the commit, which a case that rolls back cannot read. */
	@MockitoSpyBean
	private DucatsFollowTheResults ducats;

	private final Map<String, String> cookies = new HashMap<>();

	private long referrer;

	private long theModeratorHimself;

	private long member;

	private long somebodyElse;

	@BeforeEach
	void membersAndTheAdministration() {
		clock.moveTo(AFTER_THE_FIFTEENTH);

		somebodyElse = competitor("000001", "b0", null);
		referrer = competitor("000002", "b1", null);
		theModeratorHimself = competitor("000003", "b2", null);
		member = competitor("000005", "b3", referrer);
		long broughtInByTheMember = competitor("000009", "b4", member);

		HeldOn.season(db, theModeratorHimself, 2027, "payment");
		HeldOn.season(db, theModeratorHimself, 2028, "payment");
		HeldOn.season(db, member, 2027, "payment");

		/* THE REFERRER'S REWARD FOR THE MEMBER, AND THE MEMBER'S OWN FOR THE MAN HE BROUGHT IN. Neither
		   names a season, so no reversal may reach either. */
		line(referrer, "5.00", "referral", member, null);
		line(member, "5.00", "referral", broughtInByTheMember, null);
		/* AND A CREDIT OF ANOTHER SEASON, which a reversal of 2028 must leave alone. */
		line(member, "4.00", "overpayment", null, 2027);

		promise(member, 2027);

		account(THE_SUPERADMIN, "superadmin", null, "Super", "Admin");
		account(OVER_THE_MEMBERS, "moderator", null, "Mira", "Clanovic");
		ticked(OVER_THE_MEMBERS, "entity:members");
		account(A_MODERATOR_WHO_IS_A_MEMBER, "moderator", theModeratorHimself, "Pera", "Sopstveni");
		ticked(A_MODERATOR_WHO_IS_A_MEMBER, "entity:members");
		account(ANOTHER_OVER_THE_MEMBERS, "moderator", null, "Kasa", "Uplatic");
		ticked(ANOTHER_OVER_THE_MEMBERS, "entity:members");
		account(OVER_THE_EVENTS_ONLY, "moderator", null, "Prof", "Ilic");
		ticked(OVER_THE_EVENTS_ONLY, "entity:events");
		account(THE_MEMBERS_OWN, "competitor", member, "Sam", "Clan");

		assertThat(somebodyElse).isNotZero();
	}

	/* ------------------------------------------------------------------------------------
	   THE FIXTURE
	   ------------------------------------------------------------------------------------ */

	private long competitor(String number, String suffix, Long referredBy) {
		return db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, 'Probni', 'Clan',"
						+ " 'M', date '1990-05-15', " + A_TOWN_ABROAD + ", null, null, 2027, ?, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.params(number, "0011aabbccddee" + suffix, referredBy)
				.query(Long.class).single();
	}

	private void line(long competitor, String amount, String reason, Long referred, Integer season) {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, referred_competitor_id,"
						+ " season, occurred_at, recorded_by_name) values (?, ?::numeric, 'EUR', ?, ?, ?,"
						+ " timestamptz '2027-01-10 10:00:00+00', 'Blagajnik Probni')")
				.params(competitor, amount, reason, referred, season).update();
	}

	private void lineIn(long competitor, String amount, String currency, String reason, Integer season) {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, ?::numeric, ?, ?, ?,"
						+ " timestamptz '2027-01-10 10:00:00+00', 'Blagajnik Probni')")
				.params(competitor, amount, currency, reason, season).update();
	}

	private void promise(long competitor, int season) {
		db.sql("insert into balance_promise (competitor_id, season, amount, currency, promised_at)"
						+ " values (?, ?, 4.00, 'EUR', timestamptz '2027-01-10 10:00:00+00')")
				.params(competitor, season).update();
	}

	private void account(String email, String role, Long competitor, String first, String last) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values (?, ?, ?, (select id from role where code = ?), ?)")
				.params(first, last, email, role, competitor).update();

		SecretToken session = ASessionOfACase.openForAnyDay(db, email);

		cookies.put(email, session.secret());
	}

	private void ticked(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(email, right).update();
	}

	private long accountOf(String email) {
		return db.sql("select id from account where email = ?").param(email).query(Long.class).single();
	}

	private MockHttpServletResponse sent(MockHttpServletRequestBuilder asks, String json, String email)
			throws Exception {
		asks = asks.with(csrf()).contentType(MediaType.APPLICATION_JSON).content(json);

		return http.perform(email == null ? asks : asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(email))))
				.andReturn().getResponse();
	}

	/**
	 * THE BOX OF THE SEASON ON SALE, as the screen sends it: the season it names is the one
	 * {@code RosterApi} serves as {@code seasonOnSale} at this case's clock. Every case about another
	 * season names it itself ({@link #cancelledFor}), and those are the cases that tell the season of the
	 * request from the season of the clock, since in these two the two are one.
	 */
	private MockHttpServletResponse cancelled(String number, String basis, String email) throws Exception {
		return cancelledFor(number, onSale(), basis, email);
	}

	/**
	 * THE CANCELLATIONS THESE CASES WERE WRITTEN FOR, the storno of before 19.12.2026, are „Greška u
	 * evidenciji” since the four reasons (owner, 19.12.2026): it undoes what was booked, gives back what the
	 * balance paid and leaves the payment marked. The cases of the reasons name their own ({@link #deactivated}).
	 */
	private MockHttpServletResponse cancelledFor(String number, int season, String basis, String email)
			throws Exception {
		return deactivated(number, season, basis, "recordingError", null, email);
	}

	private MockHttpServletResponse deactivated(String number, int season, String basis, String reason, String note,
			String email) throws Exception {
		return deactivated(number, season, basis, reason, note, null, email);
	}

	/** With „Drugi razlog”'s choice whether the payment goes, which nothing else sends. */
	private MockHttpServletResponse deactivated(String number, int season, String basis, String reason, String note,
			Boolean undoes, String email) throws Exception {
		return sent(delete("/api/members/" + number + "/membership"),
				"{\"basis\": \"" + basis + "\", \"season\": " + season + ", \"reason\": \"" + reason + "\""
						+ (note == null ? "" : ", \"note\": \"" + note + "\"")
						+ (undoes == null ? "" : ", \"undoesThePayment\": " + undoes) + "}", email);
	}

	private int onSale() {
		return SeasonClock.seasonBeingPaidFor(clock.instant().atZone(SeasonClock.ZONE));
	}

	private MockHttpServletResponse changed(String number, String json, String email) throws Exception {
		return sent(put("/api/members/" + number + "/membership"), json, email);
	}

	/** The box of the season on sale, ticked (see {@link #cancelled}). */
	private MockHttpServletResponse granted(String number, String basis, String email) throws Exception {
		return grantedFor(number, onSale(), basis, email);
	}

	private MockHttpServletResponse grantedFor(String number, int season, String basis, String email)
			throws Exception {
		return sent(post("/api/members/" + number + "/membership"),
				"{\"basis\": \"" + basis + "\", \"season\": " + season + "}", email);
	}

	private JsonNode body(MockHttpServletResponse answer) throws Exception {
		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private long count(String sql, Object... params) {
		return db.sql(sql).params(params).query(Long.class).single();
	}

	private List<String> messages() {
		return db.sql("select coalesce(to_id::text, 'everybody') || ' ' || subject from message order by id")
				.query(String.class).list();
	}

	private List<String> trail() {
		return db.sql("select competitor_id || ' ' || season || ' ' || action || ' ' || basis_before || ' '"
						+ " || coalesce(basis_after, '-') || ' ' || decided_by || ' ' || decided_by_name"
						+ " from membership_change order by id")
				.query(String.class).list();
	}

	private List<String> seasonsOf(long competitor) {
		return db.sql("select m.season || ' ' || m.basis || ' ' || coalesce(p.season::text, '-')"
						+ " from membership m left join payment p on p.id = m.payment_id"
						+ " where m.competitor_id = ? order by m.season")
				.param(competitor).query(String.class).list();
	}

	private List<String> bookOf(long competitor) {
		return db.sql("select reason || ' ' || amount || ' ' || coalesce(season::text, '-')"
						+ " from balance_entry where competitor_id = ? order by id")
				.param(competitor).query(String.class).list();
	}

	/* ------------------------------------------------------------------------------------
	   WHO MAY
	   ------------------------------------------------------------------------------------ */

	@Test
	void aVisitorIsAskedToSignInAndNothingIsWritten() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		assertThat(cancelled("000005", "payment", null).getStatus()).isEqualTo(401);
		assertThat(changed("000005", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", null).getStatus())
				.isEqualTo(401);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
	}

	/**
	 * „Članstvo i uplate menja svako ko ima pravo nad Članovima ili pravo nad Uplatama” (owner, 19.12.2026): the
	 * right over the profiles alone, and a member on his own row, are told there is nothing here (ADL A8).
	 */
	@Test
	void anybodyWithoutTheRightOverTheMembersOrThePaymentsIsToldThereIsNothingHere() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		for (String refused : List.of(THE_MEMBERS_OWN, OVER_THE_EVENTS_ONLY)) {
			assertThat(cancelled("000005", "payment", refused).getStatus()).as(refused).isEqualTo(404);
			assertThat(changed("000005", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", refused).getStatus())
					.as(refused).isEqualTo(404);
		}

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	@Test
	void aNumberNobodyHasIsAnAddressThatIsNotThere() throws Exception {
		MockHttpServletResponse answer = cancelled("009999", "payment", THE_SUPERADMIN);

		assertThat(answer.getStatus()).isEqualTo(404);
		assertThat(answer.getContentAsString()).isEmpty();
		assertThat(changed("009999", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", THE_SUPERADMIN).getStatus())
				.isEqualTo(404);
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"{}                                                                         | theFormIsNotComplete",
			"{\"season\": 2028, \"reason\": \"withdrawal\"}                          | theFormIsNotComplete",
			"{\"basis\": \"\", \"season\": 2028, \"reason\": \"withdrawal\"}         | theFormIsNotComplete",
			"{\"basis\": \"payment\", \"reason\": \"withdrawal\"}                    | theFormIsNotComplete",
			"{\"basis\": \"payment\", \"season\": 2028}                              | theFormIsNotComplete",
			"{\"basis\": \"payment\", \"season\": 2028, \"reason\": \" \"}           | theFormIsNotComplete",
			"{\"basis\": \"honorary\", \"season\": 2028, \"reason\": \"withdrawal\"} | theBasisIsNotKnown",
			"{\"basis\": \"payment\", \"season\": 2028, \"reason\": \"disqualified\"} | theReasonIsNotKnown",
			"{\"basis\": \"payment\", \"season\": 2028, \"reason\": \"other\"}      | theReasonIsNotExplained",
			"{\"basis\": \"payment\", \"season\": 2028, \"reason\": \"other\", \"note\": \"  \"} | theReasonIsNotExplained"})
	void aCancellationThatSaysNoBasisOrAnUnknownOneIsRefused(String json, String reason) throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse answer = sent(delete("/api/members/000005/membership"), json.strip(), OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo(reason);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
	}

	/** The two changes the owner gave the row, and nothing else: not from a balance, not to one. */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"{\"to\": \"feeExempt\"}                          | theFormIsNotComplete",
			"{\"from\": \"payment\"}                          | theFormIsNotComplete",
			"{\"from\": \"\", \"to\": \"feeExempt\"}           | theFormIsNotComplete",
			"{\"from\": \"payment\", \"to\": \"\"}             | theFormIsNotComplete",
			"{\"from\": \"honorary\", \"to\": \"payment\"}   | theBasisIsNotKnown",
			"{\"from\": \"payment\", \"to\": \"honorary\"}    | theBasisIsNotKnown",
			"{\"from\": \"balance\", \"to\": \"payment\"}     | thisChangeIsNotOffered",
			"{\"from\": \"balance\", \"to\": \"feeExempt\"}   | thisChangeIsNotOffered",
			"{\"from\": \"payment\", \"to\": \"balance\"}     | thisChangeIsNotOffered",
			"{\"from\": \"feeExempt\", \"to\": \"balance\"}   | thisChangeIsNotOffered",
			"{\"from\": \"payment\", \"to\": \"payment\"}     | thisChangeIsNotOffered"})
	void aChangeTheRowWasNotGivenIsRefused(String json, String reason) throws Exception {
		HeldOn.season(db, member, 2028, "balance");

		MockHttpServletResponse answer = changed("000005", json.strip(), OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo(reason);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 balance -");
		assertThat(trail()).isEmpty();
	}

	/* ------------------------------------------------------------------------------------
	   STORNO
	   ------------------------------------------------------------------------------------ */

	/**
	 * A PAYMENT CANCELLED AFTER 15 OCTOBER, part of which his balance paid: the season on sale goes and
	 * the running one stays, and so does everything that is not that season's.
	 */
	@Test
	void aPaymentCancelledTakesItsSeasonAndGivesBackWhatTheBalancePaid() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		line(member, "-10.00", "membership", null, 2028);
		promise(member, 2028);
		/* ANOTHER MEMBER'S PROMISE FOR THE SAME SEASON, which a cancellation of THIS member's season must
		   leave alone: the delete is by member and by season, and either half dropped takes it. */
		promise(somebodyElse, 2028);
		List<String> theReferrersBook = bookOf(referrer);

		MockHttpServletResponse answer = cancelled("000005", "payment", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2028);
		assertThat(body(answer).path("basis").isNull()).isTrue();

		/* THE MEMBERSHIP OF THAT SEASON GOES, and only of that season; and since 19.12.2026 the payment stays,
		   marked cancelled and naming the trail row that says why (owner, „Storno ne briše uplatu”). */
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(db.sql("select p.season || ' ' || p.state || ' ' || coalesce(h.reason, '-') from payment p"
						+ " left join membership_change h on h.id = p.cancelled_by_change"
						+ " where p.competitor_id = ? order by p.season")
				.param(member).query(String.class).list())
				.containsExactly("2027 recorded -", "2028 cancelled recordingError");

		/* THE BOOK: one new line, giving back the 10, and the reward and the credit of 2027 alone. */
		assertThat(bookOf(member)).containsExactly("referral 5.00 -", "overpayment 4.00 2027",
				"membership -10.00 2028", "reversal 10.00 2028");
		assertThat(bookOf(referrer)).as("the referrer's reward was touched").isEqualTo(theReferrersBook);

		/* THE PROMISE OF 2028 GOES, the one of 2027 stays. */
		assertThat(db.sql("select season from balance_promise where competitor_id = ? order by season")
				.param(member).query(Integer.class).list()).containsExactly(2027);
		assertThat(db.sql("select season from balance_promise where competitor_id = ? order by season")
				.param(somebodyElse).query(Integer.class).list())
				.as("a cancellation took another member's promise for the same season").containsExactly(2028);

		/* HIS NUMBER IS HIS. */
		assertThat(db.sql("select member_number from competitor where id = ?").param(member)
				.query(String.class).single()).isEqualTo("000005");

		assertThat(trail()).containsExactly(member + " 2028 cancelled payment - " + accountOf(OVER_THE_MEMBERS)
				+ " Mira Clanovic");
		/* „Bez poruke za storno bilo kome” (owner, 19.12.2026). */
		assertThat(messages()).isEmpty();

		verifyNoInteractions(postman);
	}

	/** A CREDIT CANCELLED BEFORE 15 OCTOBER: the season on sale is the one run, and he keeps nothing. */
	@Test
	void beforeTheFifteenthTheRunningSeasonIsCancelledAndItsCreditTakenBack() throws Exception {
		clock.moveTo(BEFORE_THE_FIFTEENTH);
		long alone = competitor("000011", "c1", null);
		HeldOn.season(db, alone, 2027, "payment");
		line(alone, "3.00", "overpayment", null, 2027);

		assertThat(cancelled("000011", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(seasonsOf(alone)).isEmpty();
		assertThat(bookOf(alone)).containsExactly("overpayment 3.00 2027", "reversal -3.00 2027");
		assertThat(messages()).isEmpty();
	}

	/** AN EXEMPTION CANCELLED, held alone: nothing is written in the book, and he is inactive. */
	@Test
	void anExemptionCancelledWritesNoLineAndLeavesHimInactiveWhenNothingRemains() throws Exception {
		long exempt = competitor("000012", "c2", null);
		HeldOn.season(db, exempt, 2028, "feeExempt");

		assertThat(cancelled("000012", "feeExempt", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(seasonsOf(exempt)).isEmpty();
		assertThat(bookOf(exempt)).isEmpty();
		assertThat(trail()).containsExactly(exempt + " 2028 cancelled feeExempt - " + accountOf(OVER_THE_MEMBERS)
				+ " Mira Clanovic");
	}

	/**
	 * A BALANCE CANCELLED AT HALF PAST MIDNIGHT OF 1 JANUARY IN BELGRADE: 2028 is run and on sale, and
	 * the 2027 he keeps is an older season, so he is no longer active. Read in UTC it would still be
	 * 2027 with 2028 in the window, and he would stay active.
	 */
	@Test
	void onTheFirstOfJanuaryAnOlderSeasonDoesNotKeepHimActive() throws Exception {
		clock.moveTo(HALF_PAST_MIDNIGHT);
		HeldOn.season(db, member, 2028, "balance");

		assertThat(cancelled("000005", "balance", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(bookOf(member)).containsExactly("referral 5.00 -", "overpayment 4.00 2027",
				"membership -30.00 2028", "reversal 30.00 2028");
	}

	/**
	 * A SEASON CANCELLED IN FEBRUARY, AFTER IT BEGAN, TAKES HIM OUT OF HIS TEAM AND HIS PAIR AT ONCE (PDL
	 * 05.11.2026, „Storno sezone posle 1. januara u 16h izbacuje člana iz tima i para odmah"), with the
	 * messages of the turn of the season. He administered the team, so the member left in it is told he
	 * does now: which is only true if the seat was read BEFORE the cancellation took the rows away,
	 * since read after it the lead had already passed to that member and nothing would seem to move.
	 */
	@Test
	void aSeasonCancelledAfterItBeganTakesHimOutOfHisTeamAndHisPairAtOnce() throws Exception {
		clock.moveTo(Instant.parse("2028-02-10T09:00:00Z"));
		theJobFroze(2027);
		long partner = aTeamAndAPair(2028, 2028);

		assertThat(cancelled("000005", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(db.sql("select season_from || ' ' || coalesce(season_to::text, '-') || ' '"
						+ " || coalesce(left_reason, '-') from team_membership where competitor_id = ?")
				.param(member).query(String.class).single())
				.isEqualTo("2027 2027 " + com.btl.portal.domain.team.Membership.THE_FEE_LAPSED);
		assertThat(count("select count(*) from racing_pair where man_id = ?", member)).isZero();
		/* THE ONE LEFT LEADS BY THE RULE, AND NOTHING IS WRITTEN INTO THE SEAT (owner, PDL 20.12.2026, „Timovi faza 1, PR
		   938” (d): „Storno organizatorovog članstva u toku godine ne upisuje i ne označava sedište”); the seat that named
		   the cancelled member is emptied. ~~The seat says the one left~~ was the shape before (d). */
		assertThat(db.sql("select coalesce(admin_id, 0) from team where slug = 'tim-storna'").query(Long.class).single())
				.isZero();
		assertThat(db.sql("with standing as (" + TeamApi.whoStandsInATeam(java.time.ZonedDateTime.of(2028, 2, 10, 12, 0, 0, 0,
								com.btl.portal.domain.season.SeasonClock.ZONE)) + ")"
						+ " select " + TeamApi.WHO_ADMINISTERS_IT + " from team t where t.slug = 'tim-storna'")
				.query(Long.class).single())
				.isEqualTo(somebodyElse);
		assertThat(messages()).contains(somebodyElse + " " + ASeasonBegins.YOU_ADMINISTER + "Tim storna",
				partner + " " + PairWriteApi.THE_PAIR_IS_BROKEN);
	}

	/**
	 * AFTER 16:00 BUT BEFORE THE JOB HAS RUN NOTHING MOVES EITHER, because it is the record of the freeze and
	 * not the hour that says the season has begun (PENDING, PR 673, krug 1, „Storno posle 16h, a pre nego
	 * što je posao od 1. januara stvarno prošao, ispada po satu umesto po zapisu"): a server that was down at
	 * 16:00 has frozen nothing, so a team he administers has not been written down yet and the job drops him
	 * itself, in the transaction that writes it. Read off the clock he would be out, the member left in his team
	 * would be named its administrator, and the team would go before its snapshot.
	 */
	@Test
	void aSeasonCancelledAfterSixteenBeforeTheJobHasRunLeavesHisTeamAndPairToTheJob() throws Exception {
		clock.moveTo(Instant.parse("2028-01-01T16:00:00Z"));
		aTeamAndAPair(2028, 2028);

		assertThat(cancelled("000005", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertNobodyMoved();
	}

	/**
	 * AND AT HALF PAST MIDNIGHT ON 1 JANUARY NOTHING MOVES YET: 2027 has not frozen, and the turn drops him
	 * at 16:00 because he holds nothing for 2028 then.
	 */
	@Test
	void aSeasonCancelledBeforeTheTurnLeavesHisTeamAndPairToTheTurn() throws Exception {
		clock.moveTo(HALF_PAST_MIDNIGHT);
		aTeamAndAPair(2028, 2028);

		assertThat(cancelled("000005", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(count("select count(*) from team_membership where competitor_id = ? and season_to is null",
				member)).isEqualTo(1);
		assertThat(count("select count(*) from racing_pair where man_id = ?", member)).isEqualTo(1);
		assertThat(messages()).noneMatch(one -> one.contains(PairWriteApi.THE_PAIR_IS_BROKEN)
				|| one.contains(ASeasonBegins.YOU_ADMINISTER));
	}

	/**
	 * A SEASON CANCELLED FOR 2027 MOVES NOBODY (PDL 05.11.2026, „Storno sezone 2027 ne izbacuje iz tima ni
	 * para"): in February 2027 he stays in his team, in his pair and in the seat, and nobody is told.
	 */
	@Test
	void aSeasonCancelledFor2027LeavesHisTeamAndPairAlone() throws Exception {
		clock.moveTo(Instant.parse("2027-02-10T09:00:00Z"));
		aTeamAndAPair(2027);

		assertThat(cancelled("000005", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertNobodyMoved();
	}

	/**
	 * A SEASON CANCELLED IN THE TRANSFER WINDOW MOVES NOBODY: in November 2027 the season on sale is 2028,
	 * which has not begun, and he holds 2027 as well, in a pair of it.
	 */
	@Test
	void aSeasonCancelledInTheWindowOf2027LeavesHisTeamAndPairAlone() throws Exception {
		clock.moveTo(Instant.parse("2027-11-26T09:00:00Z"));
		aTeamAndAPair(2027, 2028);

		assertThat(cancelled("000005", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertNobodyMoved();
	}

	/**
	 * THE SEASON CANCELLED IS THE ONE ON SALE, NOT THE ONE BEING RUN: in November 2028 it is 2029, which has
	 * not begun, while 2028 is run and has, so a cancellation that asked about the season being run would take
	 * him out of his team and his pair of 2028. From 2028 on, where the rule works, the season run and the
	 * season cancelled are different seasons for a quarter of the year.
	 */
	@Test
	void aSeasonCancelledInTheWindowOf2028IsNotTheSeasonBeingRun() throws Exception {
		clock.moveTo(Instant.parse("2028-11-26T09:00:00Z"));
		theJobFroze(2027);
		aTeamAndAPair(2028, 2028, 2029);

		assertThat(cancelled("000005", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertNobodyMoved();
	}

	/* ------------------------------------------------------------------------------------
	   THE SEASON OF THE BOX (the column „Sezone", owner 22.10.2026: „da dodam ili oduzmem neku
	   štikliranu unazad")

	   THE SETUP SEPARATES THREE SEASONS THAT ARE ONE IN EVERY CASE ABOVE: in November 2028 the season
	   on sale is 2029, the season being run is 2028, and the frozen one is 2027, and the member holds
	   all three. A route that read the season off the clock, off the season being run, or off any
	   season but the one the box names acts on another row than the one asserted.
	   ------------------------------------------------------------------------------------ */

	/** 26.11.2028: 2029 on sale, 2028 run, 2027 frozen once its row is there. */
	private static final Instant IN_THE_WINDOW_OF_2029 = Instant.parse("2028-11-26T09:00:00Z");

	@Test
	void theBoxOfAFrozenSeasonCancelsThatSeasonAndNoOther() throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		HeldOn.season(db, member, 2028, "payment");
		HeldOn.season(db, member, 2029, "payment");

		MockHttpServletResponse answer = cancelledFor("000005", 2027, "payment", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2027);
		assertThat(seasonsOf(member)).containsExactly("2028 payment 2028", "2029 payment 2029");
		assertThat(trail()).containsExactly(member + " 2027 cancelled payment - " + accountOf(OVER_THE_MEMBERS)
				+ " Mira Clanovic");
		assertThat(messages()).isEmpty();
	}

	@Test
	void theBoxOfAFrozenSeasonGrantsThatSeasonAndNoOther() throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		HeldOn.season(db, somebodyElse, 2028, "payment");
		HeldOn.season(db, somebodyElse, 2029, "payment");

		MockHttpServletResponse answer = grantedFor("000001", 2027, "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2027);
		assertThat(seasonsOf(somebodyElse))
				.containsExactly("2027 feeExempt -", "2028 payment 2028", "2029 payment 2029");
		assertThat(db.sql("select decided_by || ' ' || decided_by_name from membership"
						+ " where competitor_id = ? and season = 2027")
				.param(somebodyElse).query(String.class).single())
				.isEqualTo(accountOf(OVER_THE_MEMBERS) + " Mira Clanovic");
		assertThat(messages()).containsExactly(somebodyElse + " " + GRANTED);
		assertThat(db.sql("select body from message where to_id = ?").param(somebodyElse).query(String.class)
				.single()).contains("2027").doesNotContain("2028").doesNotContain("2029");
	}

	/**
	 * A FROZEN SEASON HELD ON THE BALANCE IS TAKEN OFF BY ITS OWN SEASON, NOT BY THE ONE ON SALE: three seasons
	 * that are three years (2027 frozen and named by the box, 2028 run, 2029 on sale), a row of the member in
	 * each of the two ends, held on the balance because that is the basis whose rows go by season and not by
	 * the payment a payment season goes by. The row of 2027 goes and the row of 2029 stays; the book gets the
	 * line back for 2027 and none for 2029; the promise of 2027 goes and the promise of 2029 stays.
	 */
	@Test
	void aFrozenSeasonHeldOnTheBalanceGoesByItsOwnSeasonAndTheSeasonOnSaleStays() throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		HeldOn.season(db, somebodyElse, 2027, "balance");
		HeldOn.season(db, somebodyElse, 2029, "balance");
		promise(somebodyElse, 2027);
		promise(somebodyElse, 2029);

		MockHttpServletResponse answer = cancelledFor("000001", 2027, "balance", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(db.sql("select season || ' ' || basis from membership where competitor_id = ? order by season")
				.param(somebodyElse).query(String.class).list()).containsExactly("2029 balance");
		assertThat(bookOf(somebodyElse)).containsExactly("membership -30.00 2027", "membership -30.00 2029",
				"reversal 30.00 2027");
		assertThat(db.sql("select season from balance_promise where competitor_id = ? order by season")
				.param(somebodyElse).query(Integer.class).list()).containsExactly(2029);
	}

	/** A frozen season held free of the fee goes by its own season too: its row has no payment to go by. */
	@Test
	void aFrozenExemptionCancelledLeavesTheRowOfTheSeasonOnSale() throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		HeldOn.season(db, somebodyElse, 2027, "feeExempt");
		HeldOn.season(db, somebodyElse, 2029, "feeExempt");

		MockHttpServletResponse answer = cancelledFor("000001", 2027, "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(db.sql("select season || ' ' || basis from membership where competitor_id = ? order by season")
				.param(somebodyElse).query(String.class).list()).containsExactly("2029 feeExempt");
		assertThat(bookOf(somebodyElse)).isEmpty();
	}

	/**
	 * IN NOVEMBER 2028 THE SEASON BEING RUN IS REFUSED WHILE AN EARLIER ONE HAS FROZEN: 2027 has its row of the
	 * freeze, 2028 has ended without one, and the window of PDL 24.11.2026, „Sezona koja se završila ne dira se
	 * od 15.10. do zamrzavanja 1.1. u 16:00", is open for 2028 whatever 2027 has. From 2028 on that is the
	 * ordinary state of the window, so the case with no row of the freeze at all
	 * ({@link #theRunningSeasonIsRefusedUntilItsRowOfTheFreezeIsThere}) is not the one the route lives in.
	 */
	@Test
	void theRunningSeasonIsRefusedInTheWindowWhileAnEarlierOneHasFrozen() throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse cancelling = cancelledFor("000005", 2028, "payment", OVER_THE_MEMBERS);
		MockHttpServletResponse granting = grantedFor("000001", 2028, "feeExempt", OVER_THE_MEMBERS);

		assertThat(cancelling.getStatus()).isEqualTo(409);
		assertThat(body(cancelling).path("reason").asString()).isEqualTo("theSeasonIsNotOffered");
		assertThat(granting.getStatus()).isEqualTo(409);
		assertThat(body(granting).path("reason").asString()).isEqualTo("theSeasonIsNotOffered");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
		assertThat(seasonsOf(somebodyElse)).isEmpty();
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	/**
	 * THE ZAMRZNUTE TABLES, RANKINGS AND POINTS OF THE SEASON STAY BYTE FOR BYTE (owner, 03.10.2026, „Tabele i
	 * rang liste kao gomila konstanti umesto varijabli"). The floor is every table of the catalog whose name
	 * begins with {@code season_} and that has a {@code season} column, read whole for 2027 before the box is
	 * cleared and ticked again and after, so a table of the freeze added tomorrow is read without a line
	 * here. The snapshot names the member, so a cascade or a statement that reached it would show.
	 */
	@Test
	void theFrozenTablesOfTheSeasonAreTheSameAfterItsBoxIsClearedAndTickedAgain() throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		db.sql("insert into season_points_at_freeze (season, competitor_id, points) values (2027, ?, 123.45)")
				.param(member).update();
		db.sql("insert into season_competitor (season, position, competitor_id, who, gender, category, points,"
						+ " races, kilometers, ascent, descent, seconds, category_position) values (2027, 1, ?,"
						+ " 'Probni Clan', 'M', 'M35', 123.45, 3, 42.1950, 300, 250, 12000, 1)")
				.param(member).update();

		List<String> tables = db.sql("select t.table_name from information_schema.tables t"
						+ " where t.table_schema = current_schema() and t.table_name like 'season\\_%'"
						+ " and exists (select 1 from information_schema.columns c where c.table_schema = t.table_schema"
						+ " and c.table_name = t.table_name and c.column_name = 'season') order by 1")
				.query(String.class).list();
		String before = frozen(tables);

		assertThat(tables).contains("season_competitor", "season_points_at_freeze", "season_frozen");
		assertThat(before).contains("123.45");

		assertThat(cancelledFor("000005", 2027, "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(grantedFor("000005", 2027, "feeExempt", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);

		assertThat(seasonsOf(member)).containsExactly("2027 feeExempt -");
		assertThat(frozen(tables)).isEqualTo(before);
	}

	/** Every row of 2027 of every table named, as text, in an order that does not depend on the plan. */
	private String frozen(List<String> tables) {
		StringBuilder all = new StringBuilder();

		for (String table : tables) {
			all.append(table).append(": ").append(db.sql("select coalesce(string_agg(r::text, ' | ' order by r::text),"
							+ " '') from " + table + " r where r.season = 2027")
					.query(String.class).single()).append('\n');
		}

		return all.toString();
	}

	/**
	 * THE SEASON BEING RUN AFTER 15 OCTOBER IS NOT A BOX THAT ACTS, UNTIL ITS ROW OF THE FREEZE IS THERE.
	 * Kept from before the route took a season, and not decided here: PDL P8, 18.10.2026, „Tekuća sezona se
	 * posle 14.10. na redu člana ne dira (ni upis uplate, ni promena osnova, ni storno)". After 16:00 of 1
	 * January the clock says 2027 has frozen, and the route still refuses until the job has written the row
	 * (ADL 08.11.2026, the row and never the clock); with the row it acts.
	 */
	@ParameterizedTest
	@CsvSource({"2027-11-26T09:00:00Z", "2028-01-02T10:00:00Z"})
	void theRunningSeasonIsRefusedUntilItsRowOfTheFreezeIsThere(Instant when) throws Exception {
		clock.moveTo(when);
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse cancelling = cancelledFor("000005", 2027, "payment", OVER_THE_MEMBERS);
		MockHttpServletResponse granting = grantedFor("000001", 2027, "feeExempt", OVER_THE_MEMBERS);

		assertThat(cancelling.getStatus()).isEqualTo(409);
		assertThat(body(cancelling).path("reason").asString()).isEqualTo("theSeasonIsNotOffered");
		assertThat(granting.getStatus()).isEqualTo(409);
		assertThat(body(granting).path("reason").asString()).isEqualTo("theSeasonIsNotOffered");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
		assertThat(seasonsOf(somebodyElse)).isEmpty();
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();

		if (when.isAfter(Instant.parse("2028-01-01T00:00:00Z"))) {
			theJobFroze(2027);

			assertThat(cancelledFor("000005", 2027, "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
			assertThat(seasonsOf(member)).containsExactly("2028 payment 2028");
		}
	}

	/** Before the league, and after the season on sale: no season the column lists, for either box. */
	@ParameterizedTest
	@CsvSource({"DELETE, 2026", "DELETE, 2030", "POST, 2026", "POST, 2030"})
	void aSeasonTheColumnDoesNotListIsRefused(String verb, int season) throws Exception {
		clock.moveTo(IN_THE_WINDOW_OF_2029);
		theJobFroze(2027);
		HeldOn.season(db, member, 2029, "payment");

		MockHttpServletResponse answer = "DELETE".equals(verb)
				? cancelledFor("000005", season, "payment", OVER_THE_MEMBERS)
				: grantedFor("000001", season, "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theSeasonIsNotOffered");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2029 payment 2029");
		assertThat(seasonsOf(somebodyElse)).isEmpty();
		assertThat(messages()).isEmpty();
	}

	/**
	 * A FROZEN SEASON CANCELLED LEAVES HIS TEAM AND HIS PAIR OF THE SEASON BEING RUN ALONE. In February 2029
	 * 2028 has frozen, and so has 2027, which is what makes a cancellation of 2028 look, to the job's rule,
	 * like a season that began; his team is of 2029, and „bez članarine za sezonu nema tima ni para te
	 * sezone" (PDL 05.11.2026) is about the season he no longer holds, not this one.
	 */
	@Test
	void aFrozenSeasonCancelledLeavesHisTeamAndPairOfTheRunningSeasonAlone() throws Exception {
		clock.moveTo(Instant.parse("2029-02-10T09:00:00Z"));
		theJobFroze(2027);
		theJobFroze(2028);
		aTeamAndAPair(2029, 2028, 2029);

		assertThat(cancelledFor("000005", 2028, "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2029 payment 2029");
		assertNobodyMoved();
	}

	/** What the job of 1 January 2028 wrote first, the record the cancellation reads. */
	private void theJobFroze(int season) {
		db.sql("insert into season_frozen (season, frozen_at) values (?, timestamptz '2028-01-01 15:00:00+00')")
				.param(season)
				.update();
	}

	private void assertNobodyMoved() {
		assertThat(count("select count(*) from team_membership where competitor_id = ? and season_to is null",
				member)).isEqualTo(1);
		assertThat(count("select count(*) from racing_pair where man_id = ?", member)).isEqualTo(1);
		assertThat(db.sql("select admin_id from team where slug = 'tim-storna'").query(Long.class).single())
				.isEqualTo(member);
		assertThat(messages()).noneMatch(one -> one.contains(PairWriteApi.THE_PAIR_IS_BROKEN)
				|| one.contains(ASeasonBegins.YOU_ADMINISTER));
	}

	/**
	 * The member administers a team with somebody else in it, and is in a pair of the season with a woman;
	 * those two hold the season, and the member holds the seasons named, besides the 2027 the setup gives him.
	 *
	 * @return the woman
	 */
	private long aTeamAndAPair(int season, int... heldByTheMember) {
		for (int each : heldByTheMember) {
			HeldOn.season(db, member, each, "payment");
		}

		HeldOn.season(db, somebodyElse, season, "payment");

		long partner = db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values ('000077', 'Ana',"
						+ " 'Partnerka', 'F', date '1990-05-15', " + A_TOWN_ABROAD + ", null, null, 2027,"
						+ " '0011aabbccddeee9', null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.query(Long.class).single();
		HeldOn.season(db, partner, season, "payment");

		long team = db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id,"
						+ " first_season, admin_id) values ('tim-storna', 'Tim storna', '', '', " + A_TOWN_ABROAD
						+ ", null, null, null, 2027, ?) returning id")
				.param(member).query(Long.class).single();

		for (long each : List.of(member, somebodyElse)) {
			db.sql("insert into team_membership (competitor_id, team_id, season_from) values (?, ?, 2027)")
					.params(each, team).update();
		}

		db.sql("insert into racing_pair (season, man_id, woman_id) values (?, ?, ?)")
				.params(season, member, partner).update();

		return partner;
	}

	/** In 2026 the season on sale is the first one, 2027, and the calendar's 2026 is no season. */
	@Test
	void in2026TheFirstSeasonIsTheOneCancelled() throws Exception {
		clock.moveTo(IN_2026);
		long first = competitor("000013", "c3", null);
		HeldOn.season(db, first, 2027, "feeExempt");

		MockHttpServletResponse answer = cancelled("000013", "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2027);
		assertThat(seasonsOf(first)).isEmpty();
	}

	@Test
	void aBasisTheScreenDidNotShowIsRefusedAndNothingMoves() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse answer = cancelled("000005", "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theBasisHasChanged");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	/** Nothing to cancel is done already: nothing is written, nothing said, nobody made inactive. */
	@Test
	void aSeasonWithNothingToCancelIsAnsweredAsDoneAndNothingIsWritten() throws Exception {
		MockHttpServletResponse answer = cancelled("000005", "payment", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2028);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(db.sql("select count(*) from balance_promise where competitor_id = ?").param(member)
				.query(Long.class).single()).isOne();
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	/** On his own row, and the trail names him; nothing is said to him (owner, 19.12.2026). */
	@Test
	void aModeratorCancelsOnHisOwnRowAndTheTrailNamesHim() throws Exception {
		assertThat(cancelled("000003", "payment", A_MODERATOR_WHO_IS_A_MEMBER).getStatus()).isEqualTo(200);

		assertThat(seasonsOf(theModeratorHimself)).containsExactly("2027 payment 2027");
		assertThat(trail()).containsExactly(theModeratorHimself + " 2028 cancelled payment - "
				+ accountOf(A_MODERATOR_WHO_IS_A_MEMBER) + " Pera Sopstveni");
		assertThat(messages()).isEmpty();
	}

	@Test
	void theSuperadminCancelsWithoutATick() throws Exception {
		HeldOn.season(db, member, 2028, "feeExempt");

		assertThat(cancelled("000005", "feeExempt", THE_SUPERADMIN).getStatus()).isEqualTo(200);
		assertThat(trail()).containsExactly(member + " 2028 cancelled feeExempt - " + accountOf(THE_SUPERADMIN)
				+ " Super Admin");
	}

	/* ------------------------------------------------------------------------------------
	   A CHANGE OF BASIS
	   ------------------------------------------------------------------------------------ */

	/** „Uplata” to the exemption: the payment goes, the balance it used comes back, the exemption carries its trail. */
	@Test
	void aPaymentChangedToAnExemptionGivesBackWhatTheBalancePaidAndCarriesTheTrail() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		line(member, "-10.00", "membership", null, 2028);
		long seqBefore = count("select last_value from member_number_seq");

		MockHttpServletResponse answer = changed("000005", "{\"from\": \"payment\", \"to\": \"feeExempt\"}",
				OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("basis").asString()).isEqualTo("feeExempt");

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 feeExempt -");
		assertThat(count("select count(*) from payment where competitor_id = ? and season = 2028", member)).isZero();
		assertThat(db.sql("select decided_by || ' ' || decided_by_name || ' ' || (decided_at is not null)"
						+ " from membership where competitor_id = ? and season = 2028")
				.param(member).query(String.class).single())
				.isEqualTo(accountOf(OVER_THE_MEMBERS) + " Mira Clanovic true");
		assertThat(bookOf(member)).containsExactly("referral 5.00 -", "overpayment 4.00 2027",
				"membership -10.00 2028", "reversal 10.00 2028");
		assertThat(count("select count(*) from balance_entry where competitor_id = ?", referrer))
				.as("the referrer was rewarded a second time").isOne();

		assertThat(count("select last_value from member_number_seq")).isEqualTo(seqBefore);
		assertThat(trail()).containsExactly(member + " 2028 basisChanged payment feeExempt "
				+ accountOf(OVER_THE_MEMBERS) + " Mira Clanovic");
		assertThat(messages()).containsExactly(member + " " + CHANGED);
		assertThat(db.sql("select body from message").query(String.class).single())
				.contains("osnov tvog članstva je sada: oslobođenje od članarine.");
	}

	@Test
	void aPaymentThatCreditedASurplusHasItTakenBackWhenItBecomesAnExemption() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		line(member, "5.00", "overpayment", null, 2028);

		assertThat(changed("000005", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS)
				.getStatus()).isEqualTo(200);

		assertThat(bookOf(member)).containsExactly("referral 5.00 -", "overpayment 4.00 2027",
				"overpayment 5.00 2028", "reversal -5.00 2028");
	}

	/**
	 * A SURPLUS TAKEN BACK NEVER TAKES MORE THAN THE BALANCE HOLDS (PDL P8, 19.10.2026, my derivation,
	 * told to the owner: „Protivstavka viška pri stornu nikad ne skida više nego što je u tom
	 * trenutku na balansu člana").
	 *
	 * <p>A member in dinars is credited 100 dinars of surplus for 2028, moves abroad (100 dinars become
	 * 0.83 euro) and back (0.83 euro become 99.60 dinars: the rounding of each move is the portal's own,
	 * {@code Balance#translated}), and is then cancelled, or freed of the fee. The credit the season
	 * holds is 100, the balance is 99.60: taking back 100 would write a balance of -0.40, which
	 * {@code Balance.Money} refuses, and with it the whole members list and the payments list for every
	 * moderator. The line takes back 99.60 and the member keeps the 0.40 the rounding cost him.
	 *
	 * <p><b>The money is moved by his own record</b> ({@code PUT /api/me}) and not written into the
	 * book, so the 99.60 is what the portal's own conversion leaves and not a number this case chose.
	 */
	@ParameterizedTest
	@CsvSource({"cancelled", "madeAnExemption"})
	void aSurplusTakenBackAfterAnAbroadAndBackStopsAtWhatTheBalanceHolds(String door) throws Exception {
		String his = "clan-dinari-storno@primer.rs";
		long dinars = competitor("000014", "d1", null);
		db.sql("update competitor set place_id = (select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1) where id = ?")
				.param(dinars).update();
		account(his, "competitor", dinars, "Dinar", "Clan");
		HeldOn.season(db, dinars, 2027, "feeExempt");
		HeldOn.season(db, dinars, 2028, "payment");
		lineIn(dinars, "100.00", "RSD", "overpayment", 2028);

		long abroad = count("select geonames_id from place where country_id <>"
				+ " (select id from country where code = 'RS') order by rank limit 1");
		long home = count("select geonames_id from place where country_id ="
				+ " (select id from country where code = 'RS') order by rank limit 1");

		assertThat(sent(put("/api/me"), "{\"placeId\": " + abroad + "}", his).getStatus()).isEqualTo(200);
		assertThat(sent(put("/api/me"), "{\"placeId\": " + home + "}", his).getStatus()).isEqualTo(200);

		assertThat(bookOf(dinars)).containsExactly("overpayment 100.00 2028", "conversion -100.00 -",
				"conversion 0.83 -", "conversion -0.83 -", "conversion 99.60 -");

		MockHttpServletResponse answer = "cancelled".equals(door)
				? cancelled("000014", "payment", OVER_THE_MEMBERS)
				: changed("000014", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(bookOf(dinars)).as("the counter-entry took back more than the balance held")
				.endsWith("reversal -99.60 2028");
		assertThat(db.sql("select sum(amount) from balance_entry where competitor_id = ? and currency = 'RSD'")
				.param(dinars).query(BigDecimal.class).single()).isEqualByComparingTo("0.00");

		/* AND THE LIST THAT READS EVERY BOOK STILL ANSWERS, which is what a balance below nothing took away. */
		MockHttpServletResponse members = http.perform(get("/api/roster")
				.cookie(new Cookie(SessionCookie.NAME, cookies.get(OVER_THE_MEMBERS)))).andReturn().getResponse();

		assertThat(members.getStatus()).isEqualTo(200);
		JsonNode hers = null;

		for (JsonNode one : body(members).path("competitors")) {
			if ("000014".equals(one.path("memberNumber").asString())) {
				hers = one;
			}
		}

		assertThat(hers).as("the member is not on the list").isNotNull();
		assertThat(hers.path("balance").decimalValue()).isEqualByComparingTo("0.00");
	}

	/**
	 * THE EXEMPTION TO „uplata”: booked through the one booking, the rest off his balance, and told
	 * once as a change, not also as a payment recorded.
	 */
	@Test
	void anExemptionChangedToAPaymentIsBookedWithTheRestOffTheBalance() throws Exception {
		HeldOn.season(db, member, 2028, "feeExempt");
		line(member, "16.00", "overpayment", null, 2027);

		MockHttpServletResponse answer = changed("000005",
				"{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 18, \"method\": \"paypal\"}",
				OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("basis").asString()).isEqualTo("payment");

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
		assertThat(db.sql("select received || ' ' || recorded_by_name from payment"
						+ " where competitor_id = ? and season = 2028")
				.param(member).query(String.class).single()).isEqualTo("18.00 Mira Clanovic");
		/* 38 expected, 18 arrived, his book of 25 pays the 20. */
		assertThat(bookOf(member)).containsExactly("referral 5.00 -", "overpayment 4.00 2027",
				"overpayment 16.00 2027", "membership -20.00 2028");

		assertThat(trail()).containsExactly(member + " 2028 basisChanged feeExempt payment "
				+ accountOf(OVER_THE_MEMBERS) + " Mira Clanovic");
		assertThat(messages()).containsExactly(member + " " + CHANGED);
		assertThat(db.sql("select body from message").query(String.class).single())
				.contains("osnov tvog članstva je sada: uplata.");
	}

	/** What the payments screen refuses about a payment, refused here in its words, with nothing moved. */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"\"received\": 0, \"method\": \"paypal\"   | theAmountIsNotMoney",
			"\"received\": 18                         | theFormIsNotComplete",
			"\"received\": 18, \"method\": \"\"         | theFormIsNotComplete",
			"\"received\": 18, \"method\": \"card\"     | theMethodIsNotKnown"})
	void whatCannotBeBookedLeavesTheExemptionStanding(String money, String reason) throws Exception {
		HeldOn.season(db, member, 2028, "feeExempt");

		MockHttpServletResponse answer = changed("000005",
				"{\"from\": \"feeExempt\", \"to\": \"payment\", " + money.strip() + "}", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo(reason);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 feeExempt -");
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	/**
	 * A BOOKING THE PRICE LIST REFUSES TAKES THE DELETION BACK: the exemption was deleted before the
	 * booking was asked, and a free price row refuses the booking, so the transaction rolls back.
	 */
	@Test
	void aBookingThatIsRefusedTakesTheDeletionOfTheExemptionBackWithIt() throws Exception {
		HeldOn.season(db, member, 2028, "feeExempt");
		db.sql("update price_row set eur = 0, rsd = 0 where kind = 'period'").update();

		MockHttpServletResponse answer = changed("000005",
				"{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 18, \"method\": \"paypal\"}",
				OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theMembershipCostsNothing");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 feeExempt -");
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	@Test
	void aSecondPressOfAChangeIsAnsweredAsDoneAndWritesNothing() throws Exception {
		HeldOn.season(db, member, 2028, "feeExempt");

		MockHttpServletResponse answer = changed("000005", "{\"from\": \"payment\", \"to\": \"feeExempt\"}",
				OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("basis").asString()).isEqualTo("feeExempt");
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({"balance", "none"})
	void aChangeOverASeasonThatIsNotWhatTheScreenShowedIsRefused(String held) throws Exception {
		if (!"none".equals(held)) {
			HeldOn.season(db, member, 2028, held);
		}

		MockHttpServletResponse answer = changed("000005", "{\"from\": \"payment\", \"to\": \"feeExempt\"}",
				OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theBasisHasChanged");
		assertThat(trail()).isEmpty();
		assertThat(messages()).isEmpty();
	}

	/* ------------------------------------------------------------------------------------
	   AN EXEMPTION GRANTED ON A ROW THAT HOLDS NO SEASON ON SALE (20.10.2026)
	   ------------------------------------------------------------------------------------ */

	private static final String GRANTED = "Oslobođen si članarine";

	@Test
	void aGrantIsRefusedToAVisitorAndToAnybodyWithoutTheRight() throws Exception {
		assertThat(granted("000005", "feeExempt", null).getStatus()).isEqualTo(401);

		for (String refused : List.of(THE_MEMBERS_OWN, OVER_THE_EVENTS_ONLY)) {
			assertThat(granted("000005", "feeExempt", refused).getStatus()).as(refused).isEqualTo(404);
		}

		assertThat(granted("009999", "feeExempt", THE_SUPERADMIN).getStatus()).isEqualTo(404);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(messages()).isEmpty();
	}

	/**
	 * THE EXEMPTION OF THE SEASON ON SALE, with the trail of who and when on the row, nothing off a book
	 * that would cover the whole fee, no second reward for his referrer, his number kept, and one message
	 * to him in the approved words. No row in the trail of changes: nothing stood to be changed.
	 */
	@Test
	void anExemptionIsGrantedForTheSeasonOnSaleWithItsTrailAndHeIsToldOnce() throws Exception {
		lineIn(member, "100.00", "EUR", "overpayment", 2027);
		List<String> hisBook = bookOf(member);
		long seqBefore = count("select last_value from member_number_seq");

		MockHttpServletResponse answer = granted("000005", "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2028);
		assertThat(body(answer).path("basis").asString()).isEqualTo("feeExempt");

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 feeExempt -");
		assertThat(db.sql("select decided_by || ' ' || decided_by_name || ' ' || (decided_at is not null)"
						+ " from membership where competitor_id = ? and season = 2028")
				.param(member).query(String.class).single())
				.isEqualTo(accountOf(OVER_THE_MEMBERS) + " Mira Clanovic true");

		assertThat(bookOf(member)).as("the exemption spent his balance").isEqualTo(hisBook);
		assertThat(count("select count(*) from balance_entry where competitor_id = ?", referrer))
				.as("the referrer was rewarded a second time").isOne();
		assertThat(count("select last_value from member_number_seq")).isEqualTo(seqBefore);
		assertThat(db.sql("select member_number from competitor where id = ?").param(member)
				.query(String.class).single()).isEqualTo("000005");

		assertThat(trail()).isEmpty();
		assertThat(messages()).containsExactly(member + " " + GRANTED);
		assertThat(db.sql("select body from message").query(String.class).single())
				.isEqualTo("Za sezonu 2028 oslobođen si plaćanja članarine i član si lige.\n\nBalkanska trkačka liga");

		verifyNoInteractions(postman);
	}

	/**
	 * THE EXEMPTION IS TOLD BY THE SEX OF THE ONE WHO IS EXEMPTED (owner, 21.11.2026: „po polu primaoca"),
	 * and not of the administrator who grants it: the fixture's member is a man, here she is a woman, and the
	 * one who decides is the same account as in the case above.
	 */
	@Test
	void aWomanGrantedTheExemptionIsToldInTheFeminine() throws Exception {
		long woman = competitor("000014", "c4", referrer);

		db.sql("update competitor set gender = 'F' where id = ?").param(woman).update();

		assertThat(granted("000014", "feeExempt", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);

		assertThat(db.sql("select subject || '|' || body from message where to_id = ? and subject like 'Oslobo%'")
				.param(woman).query(String.class).single())
				.startsWith("Oslobođena si članarine|Za sezonu ")
				.endsWith(" oslobođena si plaćanja članarine i član si lige.\n\nBalkanska trkačka liga")
				.doesNotContain("Oslobođen si");
	}

	/** A lapsed member is made active again, and a referrer never rewarded for him is rewarded now. */
	@Test
	void aLapsedMemberIsMadeActiveAndHisReferrerRewardedTheFirstTime() throws Exception {
		long lapsed = competitor("000014", "c4", referrer);

		assertThat(granted("000014", "feeExempt", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);

		assertThat(seasonsOf(lapsed)).as("he was let into no season").isNotEmpty();
		assertThat(count("select count(*) from balance_entry where competitor_id = ? and reason = 'referral'"
				+ " and referred_competitor_id = ?", referrer, lapsed)).isOne();
		/* THE REFERRER IS THANKED FOR THE REWARD (owner, 29.10.2026), in the order the route writes: the
		   reward and its thanks inside the grant, then the notice to the member after it. The words
		   themselves are held by `TheReferrerIsThankedTest`. */
		assertThat(messages()).containsExactly(referrer + " Hvala na preporuci", lapsed + " " + GRANTED);
	}

	/** The season is the clock's: before 15 October the one run, at 00:30 of 1 January the new one, in 2026 the first. */
	@ParameterizedTest
	@CsvSource({"2027-09-10T09:00:00Z, 2027", "2027-12-31T23:30:00Z, 2028", "2026-10-18T09:00:00Z, 2027"})
	void theSeasonGrantedIsTheOneOnSaleThatDay(Instant when, int season) throws Exception {
		clock.moveTo(when);
		long fresh = competitor("000015", "c5", null);

		MockHttpServletResponse answer = granted("000015", "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(body(answer).path("season").asInt()).isEqualTo(season);
		assertThat(seasonsOf(fresh)).containsExactly(season + " feeExempt -");
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"{}                                                  | theFormIsNotComplete",
			"{\"season\": 2028}                                 | theFormIsNotComplete",
			"{\"basis\": \"\", \"season\": 2028}                | theFormIsNotComplete",
			"{\"basis\": \"feeExempt\"}                         | theFormIsNotComplete",
			"{\"basis\": \"honorary\", \"season\": 2028}        | theBasisIsNotKnown",
			"{\"basis\": \"payment\", \"season\": 2028}         | thisChangeIsNotOffered",
			"{\"basis\": \"balance\", \"season\": 2028}         | thisChangeIsNotOffered"})
	void aGrantOfAnythingButTheExemptionIsRefused(String json, String reason) throws Exception {
		MockHttpServletResponse answer = sent(post("/api/members/000005/membership"), json.strip(), OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo(reason);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(messages()).isEmpty();
	}

	/** A season already free of the fee is the second press; one on another basis is what the screen did not show. */
	@ParameterizedTest
	@CsvSource({"feeExempt, 200", "payment, 409", "balance, 409"})
	void aSeasonThatStandsAlreadyIsNotGrantedAgain(String held, int status) throws Exception {
		HeldOn.season(db, member, 2028, held);

		MockHttpServletResponse answer = granted("000005", "feeExempt", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(status);
		if (status == 409) {
			assertThat(body(answer).path("reason").asString()).isEqualTo("theBasisHasChanged");
		}
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 " + held + " "
				+ ("payment".equals(held) ? "2028" : "-"));
		assertThat(messages()).isEmpty();
	}

	/** On his own row, and the row names him; the message goes to the member, who is him. */
	@Test
	void aModeratorGrantsOnHisOwnRowAndTheRowNamesHim() throws Exception {
		db.sql("delete from payment where competitor_id = ? and season = 2028").param(theModeratorHimself).update();

		assertThat(granted("000003", "feeExempt", A_MODERATOR_WHO_IS_A_MEMBER).getStatus()).isEqualTo(201);

		assertThat(db.sql("select decided_by || ' ' || decided_by_name from membership"
						+ " where competitor_id = ? and season = 2028")
				.param(theModeratorHimself).query(String.class).single())
				.isEqualTo(accountOf(A_MODERATOR_WHO_IS_A_MEMBER) + " Pera Sopstveni");
		assertThat(messages()).containsExactly(theModeratorHimself + " " + GRANTED);
	}

	/* ------------------------------------------------------------------------------------
	   THE FOUR REASONS OF A DEACTIVATION AND THE REACTIVATION (owner, 19.12.2026)
	   ------------------------------------------------------------------------------------ */

	/**
	 * A LINE OF A BANK STATEMENT BOOKED TO THE PAYMENT OF THE SEASON, so a case can see whether the
	 * cancellation hands the line back to the lines that wait.
	 */
	private long aStatementLineBookedTo(long payment) {
		long statement = db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name)"
						+ " values ('160-0000000000000-00', 1, date '2027-11-20', timestamptz '2027-11-20 10:00:00+00',"
						+ " 'Blagajnik Probni') returning id")
				.query(Long.class).single();

		return db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount,"
						+ " purpose, season, payment_id) values (?, 1, 'NALOG-1', 'Probni Clan', 33.00,"
						+ " 'clanarina', 2028, ?) returning id")
				.params(statement, payment).query(Long.class).single();
	}

	/** Each payment of the member, by season, with its state and the reason of the act that cancelled it. */
	private List<String> paymentsOf(long competitor) {
		return db.sql("select p.season || ' ' || p.state || ' ' || coalesce(h.reason, '-') from payment p"
						+ " left join membership_change h on h.id = p.cancelled_by_change"
						+ " where p.competitor_id = ? order by p.season, p.id")
				.param(competitor).query(String.class).list();
	}

	private List<String> reasonsOf(long competitor) {
		return db.sql("select season || ' ' || action || ' ' || coalesce(basis_before, '-') || ' '"
						+ " || coalesce(reason, '-') || ' ' || coalesce(note, '-')"
						+ " from membership_change where competitor_id = ? order by id")
				.param(competitor).query(String.class).list();
	}

	/**
	 * THE FOUR REASONS, EACH WITH ITS OWN MONEY (owner, 19.12.2026): „Stornirana uplata i Greška u evidenciji
	 * poništavaju uplatu (zapis ostaje, označen); Odustajanje: članstvo prestaje, uplata ostaje zabeležena, bez
	 * povraćaja”, and „Uz „Drugi razlog” administrator pri deaktiviranju bira i da li se uplata poništava”, whose
	 * „da” is „Stornirana uplata”'s money. One member, one season and one amount for every row, so nothing but the
	 * reason and the choice tells them apart; his season of 2027 is held on a payment as well, and stays whatever
	 * the reason.
	 *
	 * <p><b>And nothing is said to him</b> („Bez poruke za storno bilo kome”, 19.12.2026), while a payment of
	 * another member, booked in the same case after the cancellation, still tells that member („Upis uplate ... i
	 * dalje šalju poruku”): a route that sent nothing at all, or a reading of the inbox that saw nothing, would not
	 * pass on the empty half alone.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"paymentReversed | -                  | -     | cancelled | true",
			"recordingError  | uplata dvaput      | -     | cancelled | true",
			"withdrawal      | -                  | -     | recorded  | false",
			"other           | preselio se        | false | recorded  | false",
			"other           | vraceno uplatiocu  | true  | cancelled | true"})
	void eachReasonMovesTheMoneyItsOwnWayAndTheSeasonGoesWhateverItIs(String reason, String note, String choice,
			String state, boolean undoes) throws Exception {
		long payment = HeldOn.season(db, member, 2028, "payment", HeldOn.AUTUMN_OF_THE_FIRST_SALE);
		line(member, "-10.00", "membership", null, 2028);
		long statementLine = aStatementLineBookedTo(payment);

		MockHttpServletResponse answer = deactivated("000005", 2028, "payment", reason,
				"-".equals(note) ? null : note, "-".equals(choice) ? null : Boolean.valueOf(choice), OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(paymentsOf(member))
				.as("the payment of 2028 is not where the reason %s leaves it", reason)
				.containsExactly("2027 recorded -", "2028 " + state + " " + (undoes ? reason : "-"));
		assertThat(bookOf(member)).as("what the balance paid").isEqualTo(undoes
				? List.of("referral 5.00 -", "overpayment 4.00 2027", "membership -10.00 2028", "reversal 10.00 2028")
				: List.of("referral 5.00 -", "overpayment 4.00 2027", "membership -10.00 2028"));
		assertThat(db.sql("select coalesce(payment_id, 0) from bank_statement_line where id = ?").param(statementLine)
				.query(Long.class).single())
				.as("the line of the statement").isEqualTo(undoes ? 0L : payment);
		assertThat(reasonsOf(member)).containsExactly("2028 cancelled payment " + reason + " " + note);

		assertThat(paidByHand("000001", "33").getStatus()).isEqualTo(201);
		assertThat(messages()).as("the cancellation told him, or the payment told nobody")
				.containsExactly(somebodyElse + " " + RECORDED);
	}

	/**
	 * „DRUGI RAZLOG” OF A PAYMENT THAT DOES NOT SAY WHETHER THE PAYMENT GOES IS NOT COMPLETE, and nothing moves: the
	 * administrator chooses (owner, 19.12.2026), so the route guesses neither way.
	 */
	@Test
	void anotherReasonThatDoesNotSayWhetherThePaymentGoesIsRefusedAndNothingMoves() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse answer = deactivated("000005", 2028, "payment", "other", "zato", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theFormIsNotComplete");
		assertThat(seasonsOf(member)).hasSize(2);
		assertThat(paymentsOf(member)).containsExactly("2027 recorded -", "2028 recorded -");
		assertThat(trail()).isEmpty();
	}

	/**
	 * „DRUGI RAZLOG” OF AN EXEMPTION ASKS NOTHING ABOUT A PAYMENT: there is none to undo, so the request is complete
	 * without the choice, and the season goes as for every reason.
	 */
	@Test
	void anotherReasonOfAnExemptionNeedsNoChoiceAboutAPayment() throws Exception {
		HeldOn.season(db, member, 2028, "feeExempt");

		assertThat(deactivated("000005", 2028, "feeExempt", "other", "zato", OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(reasonsOf(member)).containsExactly("2028 cancelled feeExempt other zato");
		assertThat(paymentsOf(member)).containsExactly("2027 recorded -");
	}

	/**
	 * A SEASON ON A BALANCE IS LEFT FOR TWO REASONS AND BOTH GIVE THE BALANCE BACK (owner, 19.12.2026, chosen between
	 * the outcomes put to him: „Član aktiviran iz balansa ima samo dva razloga deaktiviranja, „Stornirana uplata” i
	 * „Greška u evidenciji”, i oba vraćaju balans”). The season of 2027 is his on a payment and keeps its money.
	 */
	@ParameterizedTest
	@CsvSource({"paymentReversed", "recordingError"})
	void aSeasonOnTheBalanceIsLeftForEitherOfItsTwoReasonsAndTheBalanceComesBack(String reason) throws Exception {
		HeldOn.season(db, member, 2028, "balance");
		List<String> before = bookOf(member);

		assertThat(deactivated("000005", 2028, "balance", reason, null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);

		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(bookOf(member)).as("what the balance paid for 2028 did not come back")
				.containsExactly(java.util.stream.Stream.concat(before.stream(), java.util.stream.Stream.of("reversal 30.00 2028"))
						.toArray(String[]::new));
		assertThat(reasonsOf(member)).containsExactly("2028 cancelled balance " + reason + " -");
		assertThat(messages()).isEmpty();
	}

	/**
	 * A MEMBER IN DINARS WHO PAID MORE THAN THE FEE, with part of the surplus spent since: a payment of 6000 for
	 * 2028 against a fee of 4800 credited 1200 to his balance, and 500 of it went on 2027, so his balance stands at
	 * 700. Every number is his own and none is the fixture's other member's, so a
	 * reversal that read another book or another season would show.
	 */
	private long aMemberWhoPaidOverAndSpentPartOfIt(String number, String suffix) {
		long dinars = competitor(number, suffix, null);
		db.sql("update competitor set place_id = (select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1) where id = ?")
				.param(dinars).update();

		long payment = db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee,"
						+ " method, state, recorded_at, recorded_by_name, received) values (?, 2028,"
						+ " (select id from price_row order by sort_order limit 1), 4800.00, 'RSD', 0, 'ips',"
						+ " 'recorded', timestamptz '2027-11-20 10:00:00+00', 'Blagajnik Probni', 6000.00)"
						+ " returning id")
				.param(dinars).query(Long.class).single();
		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, 2028, 'payment', ?)")
				.params(dinars, payment).update();
		lineIn(dinars, "1200.00", "RSD", "overpayment", 2028);

		HeldOn.season(db, dinars, 2027, "feeExempt");
		lineIn(dinars, "-500.00", "RSD", "membership", 2027);

		return dinars;
	}

	private BigDecimal balanceOf(long competitor) {
		return db.sql("select coalesce(sum(amount), 0) from balance_entry where competitor_id = ?")
				.param(competitor).query(BigDecimal.class).single();
	}

	/**
	 * „STORNO PLAĆENE ČLANARINE STORNIRA SAMO IZNOS KNJIŽEN KAO ČLANARINA; VIŠAK KNJIŽEN U BALANS OSTAJE” (owner,
	 * 20.12.2026, PDL „višak knjižen u balans ostaje”), for the reason „Stornirana uplata”, and „„Drugi razlog” uz
	 * „Da, poništava se”: višak ostaje, kao kod „Stornirane uplate”” (owner, the same day): the season goes, the
	 * payment is marked, and the 700 he holds stays 700, with no line written; a second press finds nothing to
	 * cancel and moves nothing. „Greška u evidenciji” keeps the counter-entry of 18.10.2026 („skida višak koji je
	 * otišao u balans”), taken only as far as the balance reaches (19.10.2026), so there the 700 goes. One member,
	 * one season and one book for every row: nothing but the reason tells them apart.
	 */
	@ParameterizedTest
	@CsvSource({"paymentReversed, -, 700.00, false", "other, vraceno uplatiocu, 700.00, false",
			"recordingError, -, 0.00, true"})
	void aSurplusOfAPaymentStaysOnTheBalanceWhenThePaymentIsReversedAndGoesWhenItWasAnError(String reason,
			String note, String after, boolean takenBack) throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		List<String> before = bookOf(dinars);
		String said = "-".equals(note) ? null : note;
		Boolean undoes = "other".equals(reason) ? Boolean.TRUE : null;

		assertThat(balanceOf(dinars)).isEqualByComparingTo("700.00");

		assertThat(deactivated("000015", 2028, "payment", reason, said, undoes, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		assertThat(seasonsOf(dinars)).containsExactly("2027 feeExempt -");
		assertThat(paymentsOf(dinars)).containsExactly("2028 cancelled " + reason);
		assertThat(bookOf(dinars)).as("the book after %s", reason).isEqualTo(takenBack
				? java.util.stream.Stream.concat(before.stream(), java.util.stream.Stream.of("reversal -700.00 2028"))
						.toList()
				: before);
		assertThat(balanceOf(dinars)).isEqualByComparingTo(after);

		/* THE SECOND PRESS: the season is gone, so nothing is cancelled and nothing is written. */
		List<String> afterTheFirst = bookOf(dinars);

		assertThat(deactivated("000015", 2028, "payment", reason, said, undoes, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(bookOf(dinars)).isEqualTo(afterTheFirst);
		assertThat(balanceOf(dinars)).isEqualByComparingTo(after);
		assertThat(reasonsOf(dinars)).containsExactly("2028 cancelled payment " + reason + " " + note);
	}

	/** The key of the book a cancellation's trail remembered (V126), by season. */
	private List<String> bookReachedOf(long competitor) {
		return db.sql("select season || ' ' || coalesce(reason, '-') || ' ' || coalesce(book_reached::text, '-')"
						+ " from membership_change where competitor_id = ? order by id")
				.param(competitor).query(String.class).list();
	}

	private long lastLineOf(long competitor) {
		return db.sql("select max(id) from balance_entry where competitor_id = ?").param(competitor)
				.query(Long.class).single();
	}

	/** The season paid again, after the cancellation, with what arrived this time. */
	private void paidAgain(long competitor, String received) {
		long again = db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee, method,"
						+ " state, recorded_at, recorded_by_name, received) values (?, 2028,"
						+ " (select id from price_row order by sort_order limit 1), 4800.00, 'RSD', 0, 'ips', 'recorded',"
						+ " timestamptz '2027-11-25 10:00:00+00', 'Blagajnik Probni', ?::numeric) returning id")
				.params(competitor, received).query(Long.class).single();
		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, 2028, 'payment', ?)")
				.params(competitor, again).update();
	}

	/**
	 * „GRANICA U TRAGU STORNA: ZAPIS STORNA PAMTI DOKLE JE KNJIGA BALANSA STIGLA, PA KASNIJI STORNO ISTE SEZONE (NPR.
	 * „GREŠKA U EVIDENCIJI” NOVE UPLATE) NE SKIDA VIŠAK KOJI JE RANIJI STORNO OSTAVIO” (owner, 20.12.2026, V126). The
	 * 1200 left by „Stornirana uplata” (or by „Drugi razlog” undoing the payment), then 2028 paid again, then that
	 * payment cancelled for „Greška u evidenciji” or changed to an exemption: the old 1200 is no longer the season's,
	 * and the balance stays 700. Measured on PR 936 before V126: the 700 went to nought.
	 *
	 * <p>The second payment sends 5100, so it credits a surplus of its own, 300, and that one IS taken back: the key
	 * closes the earlier pass and not the season, so a reading that dropped every credit of the season, or that took
	 * the old one with the new, would not pass.
	 */
	@ParameterizedTest
	@CsvSource({"paymentReversed, -, cancelled", "paymentReversed, -, madeAnExemption",
			"other, vraceno uplatiocu, cancelled"})
	void theSurplusAnEarlierCancellationLeftIsNotTakenBackWhenTheSeasonIsPaidAgainAndCancelled(String reason,
			String note, String door) throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		long theBookBefore = lastLineOf(dinars);

		assertThat(deactivated("000015", 2028, "payment", reason, "-".equals(note) ? null : note,
				"other".equals(reason) ? Boolean.TRUE : null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(bookReachedOf(dinars)).containsExactly("2028 " + reason + " " + theBookBefore);

		paidAgain(dinars, "5100.00");
		lineIn(dinars, "300.00", "RSD", "overpayment", 2028);
		assertThat(balanceOf(dinars)).isEqualByComparingTo("1000.00");

		/* The window splits the payment the season stands on now, and not the earlier one of the same season. */
		JsonNode window = body(paymentOf("000015", "2028", OVER_THE_MEMBERS));

		assertThat(window.path("received").decimalValue()).isEqualByComparingTo("5100.00");
		assertThat(window.path("credit").decimalValue()).isEqualByComparingTo("300.00");

		MockHttpServletResponse answer = "cancelled".equals(door)
				? deactivated("000015", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS)
				: changed("000015", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(bookOf(dinars)).as("what the second act took back").endsWith("reversal -300.00 2028");
		assertThat(balanceOf(dinars)).isEqualByComparingTo("700.00");
	}

	/**
	 * THE DUCATS FOLLOW A CANCELLATION THAT LEAVES THE PAYMENT AND THE REACTIVATION AFTER IT: he is no member of the
	 * season and then one again.
	 */
	@ParameterizedTest
	@CsvSource({"withdrawal, -", "other, zato"})
	void theDucatsFollowACancellationThatLeavesThePaymentAndTheReactivation(String reason, String note)
			throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");

		assertThat(deactivated("000015", 2028, "payment", reason, "-".equals(note) ? null : note,
				"other".equals(reason) ? Boolean.FALSE : null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		verify(ducats).follow(dinars);

		clearInvocations(ducats);

		assertThat(grantedFor("000015", 2028, "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);
		verify(ducats).follow(dinars);
	}

	/**
	 * A CANCELLATION THAT LEAVES THE PAYMENT STANDING ENDS NO PASS AND REMEMBERS NOTHING: „Odustajanje” and „Drugi razlog”
	 * that leaves the payment, on which a reactivation stands, so the season's surplus is still the season's.
	 */
	@ParameterizedTest
	@CsvSource({"withdrawal, -", "other, zato"})
	void aCancellationThatLeavesThePaymentRemembersNothing(String reason, String note) throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");

		assertThat(deactivated("000015", 2028, "payment", reason, "-".equals(note) ? null : note,
				"other".equals(reason) ? Boolean.FALSE : null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(bookReachedOf(dinars)).containsExactly("2028 " + reason + " -");
	}

	/**
	 * EVERY ACT THAT ENDS A PASS REMEMBERS HOW FAR THE BOOK HAD COME, after what it wrote, whatever it took off: one
	 * threshold for every reading of the season (review of PR 936, round five). „Greška u evidenciji” over a credit spent
	 * whole writes no reversal, and the change into an exemption over one writes none either: the threshold is then the
	 * book as it stood, and it is still written. A balance left writes its reversal and the threshold after it.
	 */
	@ParameterizedTest
	@CsvSource({"recordingError", "madeAnExemption", "aBalanceLeft"})
	void everyActThatEndsAPassRemembersTheBook(String act) throws Exception {
		long dinars = "aBalanceLeft".equals(act) ? member : aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");

		if ("aBalanceLeft".equals(act)) {
			HeldOn.season(db, member, 2028, "balance");
			assertThat(deactivated("000005", 2028, "balance", "paymentReversed", null, OVER_THE_MEMBERS).getStatus())
					.isEqualTo(200);
		}
		else {
			lineIn(dinars, "-700.00", "RSD", "membership", 2027);
			assertThat(("recordingError".equals(act)
					? deactivated("000015", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS)
					: changed("000015", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS))
					.getStatus()).isEqualTo(200);
			assertThat(count("select count(*) from balance_entry where competitor_id = ? and reason = 'reversal'",
					dinars)).as("a credit spent whole has nothing to take back").isZero();
		}

		assertThat(count("select coalesce(max(book_reached), 0) from membership_change where competitor_id = ?"
				+ " and season = 2028", dinars)).isEqualTo(lastLineOf(dinars));
	}

	/**
	 * „GREŠKA U EVIDENCIJI” OVER AN EXEMPTION TOUCHES NO BOOK AND WRITES NO THRESHOLD (owner, 20.12.2026, PDL „1i”,
	 * measured by the review of PR 936, round five): „„Greška u evidenciji” nad oslobođenjem ne dira knjigu balansa i
	 * ne piše prag, jer oslobođenje ne drži nijedan dinar; višak uplate iste sezone koja i dalje stoji ostaje na
	 * balansu, a stavka izvoda te uplate se oslobađa tek „Greškom” nad samom uplatom, po 1g.”
	 *
	 * The wrong member A confirms a line of 6000 (surplus 1800), leaves the season („Odustajanje”, or „Drugi razlog” with
	 * „Ne”: the payment stands), is given an exemption for the same season, and that exemption is found an error. Before:
	 * `reversal -1800`, the balance 1800 to 0 while the payment stood, a threshold over the payment, and then the error
	 * over the payment freed nothing, so the right member B met 409 for good.
	 */
	@ParameterizedTest
	@CsvSource({"withdrawal, -", "other, zato"})
	void anErrorOverAnExemptionGrantedOverAStandingPaymentTakesNothingOffTheBook(String reason, String note)
			throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long right = aMemberInDinars("000017", "d4");
		long line = aFreeStatementLine("6000.00");

		assertThat(confirmed(wrong, "6000", line).getStatus()).isEqualTo(201);
		assertThat(balanceOf(wrong)).isEqualByComparingTo("1800.00");
		assertThat(deactivated("000016", 2028, "payment", reason, "-".equals(note) ? null : note,
				"other".equals(reason) ? Boolean.FALSE : null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(granted("000016", "feeExempt", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);

		assertThat(deactivated("000016", 2028, "feeExempt", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		assertThat(balanceOf(wrong)).as("the surplus of the payment that stands").isEqualByComparingTo("1800.00");
		assertThat(count("select count(*) from balance_entry where competitor_id = ? and reason = 'reversal'", wrong))
				.as("a counter-entry of an exemption").isZero();
		assertThat(bookReachedOf(wrong)).as("the trail of the error over the exemption writes no threshold")
				.last().isEqualTo("2028 recordingError -");

		assertThat(granted("000016", "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);
		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(line)).as("the error over the payment frees its line").isOne();
		assertThat(lineBoundTo(line)).isZero();
		assertThat(balanceOf(wrong)).isEqualByComparingTo("0");

		assertThat(confirmed(right, "6000", line).getStatus()).isEqualTo(201);
		assertThat(balanceOf(right)).isEqualByComparingTo("1800.00");
	}

	/** A line of a bank statement of this amount, booked to this payment. */
	private int statementsSoFar = 1;

	/** Each on a statement and an order of its own, so a case may hold two. Null is a line no payment holds. */
	private long aStatementLineOf(Long payment, String amount) {
		statementsSoFar++;
		long statement = db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name)"
						+ " values ('160-0000000000000-00', ?, date '2027-11-20', timestamptz '2027-11-20 10:00:00+00',"
						+ " 'Blagajnik Probni') returning id")
				.param(statementsSoFar).query(Long.class).single();

		return db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount,"
						+ " purpose, season, payment_id) values (?, 1, ?, 'Probni Clan', ?::numeric,"
						+ " 'clanarina', 2028, ?) returning id")
				.params(statement, "NALOG-" + statementsSoFar, amount, payment).query(Long.class).single();
	}

	private long paymentOf(long competitor, int season) {
		return db.sql("select id from payment where competitor_id = ? and season = ? order by id desc limit 1")
				.params(competitor, season).query(Long.class).single();
	}

	/** The keys of the lines the payments screen lists as waiting (`GET /api/statements/lines`). */
	private List<Long> linesThatWait() throws Exception {
		List<Long> ids = new java.util.ArrayList<>();

		for (JsonNode one : body(http.perform(get("/api/statements/lines")
				.cookie(new Cookie(SessionCookie.NAME, cookies.get(THE_SUPERADMIN)))).andReturn().getResponse())) {
			ids.add(one.path("id").asLong());
		}

		return ids;
	}

	private long lineBoundTo(long line) {
		return db.sql("select coalesce(payment_id, 0) from bank_statement_line where id = ?").param(line)
				.query(Long.class).single();
	}

	/**
	 * „STORNO KOJI OSTAVLJA VIŠAK NE VRAĆA STAVKU IZVODA U RED ZA POTVRĐIVANJE: STAVKA OSTAJE VEZANA ZA STORNIRANU
	 * UPLATU, JER SE DEO TOG NOVCA (KREDIT) I DALJE PRIZNAJE, PA ISTA STAVKA NE MOŽE DA SE PROKNJIŽI PONOVO” (owner,
	 * 20.12.2026). The security review of PR 936 measured the other way: the same line confirmed again after each
	 * cancellation, and the balance went 700, 2500, 4300, 6100. Here the line stays bound to the cancelled payment, the
	 * confirmation of the same line is refused as a line already settled, and the balance stays 700, through the
	 * payments screen's own route and for both reasons that leave the surplus.
	 */
	@ParameterizedTest
	@CsvSource({"paymentReversed, -", "other, vraceno uplatiocu"})
	void aLineWhoseSurplusStaysIsNotConfirmedAgain(String reason, String note) throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		long payment = paymentOf(dinars, 2028);
		long line = aStatementLineOf(payment, "6000.00");

		assertThat(deactivated("000015", 2028, "payment", reason, "-".equals(note) ? null : note,
				"other".equals(reason) ? Boolean.TRUE : null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(lineBoundTo(line)).as("the line went back to the lines that wait").isEqualTo(payment);
		assertThat(linesThatWait()).doesNotContain(line);

		MockHttpServletResponse again = sent(post("/api/payments"), "{\"competitorId\": " + dinars
				+ ", \"received\": 6000, \"useTheBalance\": false, \"method\": \"ips\", \"statementLine\": "
				+ line + "}", THE_SUPERADMIN);

		assertThat(again.getStatus()).isEqualTo(409);
		assertThat(body(again).path("reason").asString()).isEqualTo("theStatementLineIsSettled");
		assertThat(balanceOf(dinars)).isEqualByComparingTo("700.00");
		assertThat(seasonsOf(dinars)).containsExactly("2027 feeExempt -");
	}

	/** A line of a statement of this amount that no payment holds yet. */
	private long aFreeStatementLine(String amount) {
		return aStatementLineOf(null, amount);
	}

	private MockHttpServletResponse confirmed(long competitor, String received, long line) throws Exception {
		return sent(post("/api/payments"), "{\"competitorId\": " + competitor + ", \"received\": " + received
				+ ", \"useTheBalance\": false, \"method\": \"ips\", \"statementLine\": " + line + "}", THE_SUPERADMIN);
	}

	/**
	 * „POTVRDA STAVKE IZVODA KOJA NAĐE VEĆ UPISANU UPLATU VEŽE STAVKU ZA TU UPLATU” (owner, 20.12.2026), probe A of the
	 * narrow second round of the review of PR 936: the payment of 6000 was recorded by hand on the member's row, and
	 * the statement's line came later and waits as „Već evidentirano”. Its confirmation finds the payment standing,
	 * answers the harmless repeat, and now binds the line to it; the payment is then cancelled leaving its surplus,
	 * and the same line cannot be confirmed into a second surplus. Measured before: 700 went to 2500.
	 */
	@Test
	void aLineConfirmedOntoAPaymentThatStoodIsBoundToItAndBringsNoSecondSurplus() throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		long payment = paymentOf(dinars, 2028);
		long line = aFreeStatementLine("6000.00");

		assertThat(confirmed(dinars, "6000", line).getStatus()).isEqualTo(200);
		assertThat(lineBoundTo(line)).as("the line found the payment and was left free").isEqualTo(payment);
		assertThat(linesThatWait()).doesNotContain(line);

		assertThat(deactivated("000015", 2028, "payment", "paymentReversed", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(lineBoundTo(line)).isEqualTo(payment);

		MockHttpServletResponse again = confirmed(dinars, "6000", line);

		assertThat(again.getStatus()).isEqualTo(409);
		assertThat(body(again).path("reason").asString()).isEqualTo("theStatementLineIsSettled");
		assertThat(balanceOf(dinars)).isEqualByComparingTo("700.00");
	}

	/**
	 * PROBE C of the same round, in the order the decision reaches: the line bound to the first payment is freed when
	 * the payment becomes an exemption (the payment is deleted, `bank_statement_line_payment_fk` sets the line free,
	 * and the surplus is taken back), the season goes back to a payment typed by hand, and the line confirmed then
	 * finds that payment and is bound to it. Cancelled leaving its surplus, that payment keeps the line, and the line
	 * brings no second surplus.
	 */
	@Test
	void aLineFreedByAnExemptionIsBoundToThePaymentTheSeasonGoesBackTo() throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		long line = aStatementLineOf(paymentOf(dinars, 2028), "6000.00");

		assertThat(changed("000015", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS)
				.getStatus()).isEqualTo(200);
		assertThat(lineBoundTo(line)).as("the exemption takes the payment, and the line with it").isZero();

		assertThat(changed("000015", "{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 6000,"
				+ " \"method\": \"ips\"}", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		long theSecond = paymentOf(dinars, 2028);

		assertThat(confirmed(dinars, "6000", line).getStatus()).isEqualTo(200);
		assertThat(lineBoundTo(line)).isEqualTo(theSecond);

		assertThat(deactivated("000015", 2028, "payment", "paymentReversed", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		BigDecimal afterTheCancellation = balanceOf(dinars);

		assertThat(confirmed(dinars, "6000", line).getStatus()).isEqualTo(409);
		assertThat(balanceOf(dinars)).isEqualByComparingTo(afterTheCancellation);
	}

	/**
	 * A PAYMENT THAT ALREADY CARRIES A LINE OF ITS OWN IS NOT BOUND TO A SECOND (the coordinator's derivation, see
	 * {@code ALineFindsItsPayment}): the second line is a second transfer, and it keeps waiting instead of vanishing
	 * into a payment it did not pay.
	 */
	@Test
	void aSecondLineFindingAPaymentThatHasItsLineStaysFree() throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		long payment = paymentOf(dinars, 2028);
		long its = aStatementLineOf(payment, "6000.00");
		long second = aFreeStatementLine("6000.00");

		assertThat(confirmed(dinars, "6000", second).getStatus()).isEqualTo(200);
		assertThat(lineBoundTo(its)).isEqualTo(payment);
		assertThat(lineBoundTo(second)).isZero();
		assertThat(linesThatWait()).contains(second);
	}

	private long aMemberInDinars(String number, String suffix) {
		long dinars = competitor(number, suffix, null);
		db.sql("update competitor set place_id = (select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1) where id = ?")
				.param(dinars).update();

		return dinars;
	}

	private long surplusesOf(long line) {
		return count("select count(*) from balance_entry where statement_line_id = ?", line);
	}

	/**
	 * „JEDAN BANKOVNI PRENOS DAJE NAJVIŠE JEDAN VIŠAK: SVAKI VIŠAK U KNJIZI BALANSA PAMTI STAVKU IZVODA IZ KOJE JE
	 * NASTAO, A BAZA NE DOZVOLJAVA DRUGI VIŠAK IZ ISTE STAVKE, BEZ OBZIRA NA REDOSLED RADNJI” (owner, 20.12.2026, V126).
	 * A transfer of 6000 confirmed from its line credits one surplus, which names the line. Then each row takes the
	 * season another way, and the same line is confirmed again: whatever the way, the book never holds a second surplus
	 * out of that line, and the balance is never more than the one.
	 *
	 * <ul>
	 * <li>„Stornirana uplata” and „Drugi razlog” undoing the payment: the line stays bound to the payment, and is
	 * settled (`theStatementLineIsSettled`).</li>
	 * <li>The payment made an exemption, the season put back on a payment typed by hand, and that payment cancelled
	 * leaving its surplus, before anybody confirms the line: probe C of the review in its own order. The line is free,
	 * and the schema refuses the second surplus: the change into an exemption took the surplus back, but only „Greška u
	 * evidenciji” frees a line (PDL „1f” (b)).</li>
	 * </ul>
	 *
	 * <p>„Greška u evidenciji” frees the line and has cases of its own below.
	 */
	@ParameterizedTest
	@CsvSource({"paymentReversed, theStatementLineIsSettled", "other, theStatementLineIsSettled",
			"madeAnExemption, theStatementLineHasGivenItsSurplus"})
	void oneTransferGivesOneSurplusWhateverTheOrderOfTheActs(String way, String refusal) throws Exception {
		long dinars = aMemberInDinars("000016", "d3");
		long line = aFreeStatementLine("6000.00");

		assertThat(confirmed(dinars, "6000", line).getStatus()).isEqualTo(201);
		assertThat(surplusesOf(line)).as("the surplus names the line it came from").isOne();
		BigDecimal theOne = balanceOf(dinars);

		assertThat(theOne).isPositive();

		if ("madeAnExemption".equals(way)) {
			assertThat(changed("000016", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS)
					.getStatus()).isEqualTo(200);
			assertThat(changed("000016", "{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 6000,"
					+ " \"method\": \"ips\"}", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
			assertThat(deactivated("000016", 2028, "payment", "paymentReversed", null, OVER_THE_MEMBERS).getStatus())
					.isEqualTo(200);
			assertThat(lineBoundTo(line)).as("probe C: the line is free when it is confirmed").isZero();
		}
		else {
			assertThat(deactivated("000016", 2028, "payment", way, "other".equals(way) ? "vraceno" : null,
					"other".equals(way) ? Boolean.TRUE : null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		}

		BigDecimal before = balanceOf(dinars);
		MockHttpServletResponse again = confirmed(dinars, "6000", line);

		assertThat(again.getStatus()).isEqualTo(409);
		assertThat(body(again).path("reason").asString()).isEqualTo(refusal);
		assertThat(surplusesOf(line)).as("a second surplus out of one transfer").isOne();
		assertThat(balanceOf(dinars)).isEqualByComparingTo(before);
		assertThat(before).isLessThanOrEqualTo(theOne.add(theOne));
	}

	/**
	 * „VIŠAK KOJI „GREŠKA U EVIDENCIJI” SKINE OSLOBAĐA STAVKU IZVODA: ISTA STAVKA SME PONOVO DA DA VIŠAK PRAVOM ČLANU;
	 * PROTIVSTAVKA PAMTI STAVKU, A PRAVILO U BAZI BROJI SAMO VIŠAK KOJI NIJE SKINUT” (owner, 20.12.2026, PDL „1f” (b)).
	 * The line booked in error to one member, whose surplus is taken back whole, is booked to the right member, and he
	 * gets the surplus; the reversal names the line. Then the line is his, and confirming it once more is settled.
	 */
	@Test
	void aSurplusTakenBackForAnErrorFreesTheLineForTheRightMember() throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long right = aMemberInDinars("000017", "d4");
		long line = aFreeStatementLine("6000.00");

		assertThat(confirmed(wrong, "6000", line).getStatus()).isEqualTo(201);
		BigDecimal theSurplus = balanceOf(wrong);

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(balanceOf(wrong)).isEqualByComparingTo("0");
		assertThat(count("select count(*) from balance_entry where statement_line_id = ? and reason = 'reversal'",
				line)).as("the reversal remembers the line").isOne();
		assertThat(lineBoundTo(line)).isZero();

		assertThat(confirmed(right, "6000", line).getStatus()).isEqualTo(201);
		assertThat(balanceOf(right)).isEqualByComparingTo(theSurplus);
		assertThat(count("select count(*) from balance_entry where statement_line_id = ? and reason = 'overpayment'",
				line)).isEqualTo(2);

		assertThat(confirmed(right, "6000", line).getStatus()).isEqualTo(409);
		assertThat(balanceOf(right)).isEqualByComparingTo(theSurplus);
	}

	/**
	 * „„GREŠKA U EVIDENCIJI” UVEK OSLOBAĐA STAVKU IZVODA, I KAD JE POGREŠNI ČLAN KREDIT POTROŠIO CEO ILI DELIMIČNO: PRAVI
	 * ČLAN UVEK MOŽE DA DOBIJE ČLANARINU I SVOJ VIŠAK IZ TE STAVKE; ONO ŠTO JE POGREŠNI ČLAN POTROŠIO OSTAJE GREŠKA KOJA SE
	 * REŠAVA RUČNO (BALANS I DALJE NE IDE U MINUS)” (owner, 20.12.2026, PDL „1g”). The wrong member spent none, part
	 * (500) or all of the credit before the error was found: in every row the line is freed (the trail names it), the
	 * right member gets the membership and the whole surplus, and the wrong member's balance does not go below nothing.
	 */
	@ParameterizedTest
	@CsvSource({"none", "part", "whole"})
	void anErrorFreesTheLineHoweverMuchOfTheCreditWasSpent(String spent) throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long right = aMemberInDinars("000017", "d4");
		long line = aFreeStatementLine("6000.00");

		assertThat(confirmed(wrong, "6000", line).getStatus()).isEqualTo(201);
		BigDecimal theSurplus = balanceOf(wrong);
		BigDecimal spentOfIt = switch (spent) {
			case "part" -> new BigDecimal("500");
			case "whole" -> theSurplus;
			default -> BigDecimal.ZERO;
		};

		if (spentOfIt.signum() > 0) {
			lineIn(wrong, spentOfIt.negate().toPlainString(), "RSD", "membership", 2027);
		}

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(balanceOf(wrong)).as("the wrong member's balance").isEqualByComparingTo("0");
		assertThat(count("select count(*) from membership_change where freed_statement_line_id = ?", line))
				.as("the trail of the error names the line it freed").isOne();
		assertThat(lineBoundTo(line)).isZero();

		assertThat(confirmed(right, "6000", line).getStatus()).isEqualTo(201);
		assertThat(seasonsOf(right)).containsExactly("2028 payment 2028");
		assertThat(balanceOf(right)).as("the right member's surplus").isEqualByComparingTo(theSurplus);

		MockHttpServletResponse again = confirmed(right, "6000", line);

		assertThat(again.getStatus()).isEqualTo(409);
		assertThat(balanceOf(right)).isEqualByComparingTo(theSurplus);
	}

	private long freedTimes(long line) {
		return count("select count(*) from membership_change where freed_statement_line_id = ?", line);
	}

	private MockHttpServletResponse paidByHand(String number, String received) throws Exception {
		return paidOnHisRow(number, received, OVER_THE_MEMBERS);
	}

	/** A press on his row, as the screen sends it: what arrived, by ips, with his balance used. */
	private MockHttpServletResponse paidOnHisRow(String number, String received, String email) throws Exception {
		long member = db.sql("select id from competitor where member_number = ?").param(number)
				.query(Long.class).single();

		return sent(post("/api/payments"), "{\"competitorId\": " + member + ", \"received\": " + received
				+ ", \"useTheBalance\": true, \"method\": \"ips\"}", email);
	}

	/**
	 * THE START OF EVERY CASE OF THE FIFTH ROUND OF REVIEW OF PR 936: the wrong member A (000016) is booked from the line
	 * of 6000, spends the whole surplus on 2027, and „Greška u evidenciji” frees the line with nothing to take back, so
	 * no reversal is written and only the threshold of the trail ends his pass.
	 */
	private long anErrorOverACreditSpentWhole(long wrong, long line) throws Exception {
		assertThat(confirmed(wrong, "6000", line).getStatus()).isEqualTo(201);
		BigDecimal surplus = balanceOf(wrong);
		lineIn(wrong, surplus.negate().toPlainString(), "RSD", "membership", 2027);
		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(line)).isOne();

		return surplus.longValue();
	}

	/**
	 * ONE THRESHOLD, PROBES (a) AND (b) OF THE REVIEW: after the line was freed and the right member B booked from it,
	 * A pays 2028 again by hand and his second „Greška” frees nothing more, because his first pass ended at the threshold
	 * and the line he freed is not read again (before: the line freed twice). So B's own „Greška” over his payment goes
	 * through (before: 500), and a third member C cannot be booked from the line while B's surplus stands (before: 201
	 * and a third surplus out of one transfer).
	 */
	@ParameterizedTest
	@CsvSource({"thirdMember", "errorOfTheRight"})
	void anErrorReadsTheSeasonAfterTheThresholdAndFreesALineOnce(String then) throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long right = aMemberInDinars("000017", "d4");
		long third = aMemberInDinars("000018", "d5");
		long line = aFreeStatementLine("6000.00");

		anErrorOverACreditSpentWhole(wrong, line);
		assertThat(confirmed(right, "6000", line).getStatus()).isEqualTo(201);
		assertThat(paidByHand("000016", "4800").getStatus()).isEqualTo(201);

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(line)).as("the second error freed the old line again").isOne();
		assertThat(count("select count(*) from balance_entry where statement_line_id = ? and reason = 'reversal'", line))
				.as("a reversal of a surplus typed by hand named the old line").isZero();

		if ("thirdMember".equals(then)) {
			lineIn(right, balanceOf(right).negate().toPlainString(), "RSD", "membership", 2027);
			assertThat(changed("000017", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS)
					.getStatus()).isEqualTo(200);

			assertThat(confirmed(third, "6000", line).getStatus()).isEqualTo(409);
			assertThat(balanceOf(third)).isEqualByComparingTo("0");
			assertThat(count("select count(*) from balance_entry where statement_line_id = ? and reason = 'overpayment'",
					line)).as("surpluses out of one transfer").isEqualTo(2);
		}
		else {
			assertThat(deactivated("000017", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
					.as("the error over the right member's own payment").isEqualTo(200);
			assertThat(freedTimes(line)).isEqualTo(2);
		}
	}

	/**
	 * PROBE (c): the wrong member, his credit spent and the line freed, really pays 2028 later by hand, and that payment
	 * is found an error too. It frees nothing and takes back the 600 of its own surplus (before: 500).
	 */
	@Test
	void anErrorOverAPaymentByHandAfterAnEarlierErrorGoesThrough() throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long line = aFreeStatementLine("6000.00");

		anErrorOverACreditSpentWhole(wrong, line);
		assertThat(paidByHand("000016", "4800").getStatus()).isEqualTo(201);
		BigDecimal itsSurplus = balanceOf(wrong);

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(line)).isOne();
		assertThat(balanceOf(wrong)).isEqualByComparingTo("0");
		assertThat(itsSurplus).isPositive();
	}

	/**
	 * PROBE (d): a second line L2 of 4800, loaded before L1 (a smaller key), books A's second payment of 2028, and his
	 * second „Greška” frees L2, the line of the surplus his pass holds, and not L1 again (before: L1 freed twice and L2
	 * never).
	 */
	@Test
	void anErrorFreesTheLineOfItsOwnPassAndNotAnEarlierOne() throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long earlier = aFreeStatementLine("4800.00");
		long line = aFreeStatementLine("6000.00");

		anErrorOverACreditSpentWhole(wrong, line);
		assertThat(confirmed(wrong, "4800", earlier).getStatus()).isEqualTo(201);

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(line)).isOne();
		assertThat(freedTimes(earlier)).isOne();
	}

	/**
	 * PROBE (e): the payment made an exemption over a credit spent whole ends the pass too. The line stays spent (only
	 * an error frees it), the season goes back to a payment typed by hand, its „Greška” frees nothing (before: it freed
	 * the old line), and a third member still cannot be booked from the line.
	 */
	@Test
	void theChangeIntoAnExemptionEndsThePassAndTheLineStaysSpent() throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long third = aMemberInDinars("000018", "d5");
		long line = aFreeStatementLine("6000.00");

		assertThat(confirmed(wrong, "6000", line).getStatus()).isEqualTo(201);
		lineIn(wrong, balanceOf(wrong).negate().toPlainString(), "RSD", "membership", 2027);
		assertThat(changed("000016", "{\"from\": \"payment\", \"to\": \"feeExempt\"}", OVER_THE_MEMBERS)
				.getStatus()).isEqualTo(200);
		assertThat(confirmed(third, "6000", line).getStatus()).isEqualTo(409);

		assertThat(changed("000016", "{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 4200,"
				+ " \"method\": \"ips\"}", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(line)).isZero();

		assertThat(confirmed(third, "6000", line).getStatus()).isEqualTo(409);
		assertThat(balanceOf(third)).isEqualByComparingTo("0");
	}

	/**
	 * PROBE (f): the old surplus the first error left („ono što je pogrešni član potrošio ostaje greška koja se rešava
	 * ručno”, PDL „1g”) is not taken back out of a later, unrelated credit of 1800: the second error takes back the 600 of
	 * its own pass and nothing of the earlier one (before: 2400).
	 */
	@Test
	void anErrorDoesNotTakeAnEarlierSurplusOutOfALaterCredit() throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long line = aFreeStatementLine("6000.00");

		anErrorOverACreditSpentWhole(wrong, line);
		assertThat(paidByHand("000016", "4800").getStatus()).isEqualTo(201);
		BigDecimal itsSurplus = balanceOf(wrong);
		lineIn(wrong, "1800.00", "RSD", "conversion", null);

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(balanceOf(wrong)).isEqualByComparingTo("1800.00");
		assertThat(db.sql("select amount from balance_entry where competitor_id = ? and reason = 'reversal'")
				.param(wrong).query(BigDecimal.class).single()).isEqualByComparingTo(itsSurplus.negate());
	}

	/**
	 * THE LATEST THRESHOLD AND NOT THE FIRST: three passes of one season, each found an error. The first two credited a
	 * surplus from a line (L1, then L2) that was spent whole, so neither error wrote a reversal and only the thresholds
	 * end them. The third is typed by hand, and its error reads the season after the second threshold: it frees nothing
	 * and takes back its own 600. Read after the first threshold it would find L2 again and free it a second time.
	 */
	@Test
	void everyReadingOfTheSeasonStartsAfterTheLatestThreshold() throws Exception {
		long wrong = aMemberInDinars("000016", "d3");
		long first = aFreeStatementLine("6000.00");
		long second = aFreeStatementLine("4800.00");

		anErrorOverACreditSpentWhole(wrong, first);
		assertThat(confirmed(wrong, "4800", second).getStatus()).isEqualTo(201);
		lineIn(wrong, balanceOf(wrong).negate().toPlainString(), "RSD", "membership", 2027);
		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(second)).isOne();

		assertThat(paidByHand("000016", "4800").getStatus()).isEqualTo(201);
		BigDecimal itsSurplus = balanceOf(wrong);

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(freedTimes(first)).isOne();
		assertThat(freedTimes(second)).isOne();
		assertThat(balanceOf(wrong)).isEqualByComparingTo(BigDecimal.ZERO);
		assertThat(itsSurplus).isPositive();
	}

	/**
	 * „GREŠKA U EVIDENCIJI” OVER A PAYMENT OF EXACTLY WHAT WAS EXPECTED, which credited nothing: the season goes, the
	 * line goes back to the lines that wait, nothing is freed and nothing is written in the book, and no 500.
	 */
	@Test
	void anErrorOverAnExactPaymentGoesThroughAndFreesNothing() throws Exception {
		long dinars = aMemberInDinars("000016", "d3");
		long line = aFreeStatementLine("4200.00");

		assertThat(confirmed(dinars, "4200", line).getStatus()).isEqualTo(201);
		assertThat(balanceOf(dinars)).isEqualByComparingTo("0");

		assertThat(deactivated("000016", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(seasonsOf(dinars)).isEmpty();
		assertThat(lineBoundTo(line)).isZero();
		assertThat(freedTimes(line)).isZero();
		assertThat(bookOf(dinars)).isEmpty();
	}

	/**
	 * A SURPLUS OF A PAYMENT TYPED BY HAND NAMES NO LINE, and the rule of V126 does not reach it: two such surpluses
	 * stand side by side. That is the boundary of the rule, written down in the report of PR 936, and this case holds
	 * it where it is, so that a change of it is a decision and not an accident.
	 */
	@Test
	void aSurplusTypedByHandNamesNoLine() throws Exception {
		long dinars = aMemberInDinars("000016", "d3");

		assertThat(paidByHand("000016", "6000").getStatus()).isEqualTo(201);
		assertThat(count("select count(*) from balance_entry where competitor_id = ? and reason = 'overpayment'"
				+ " and statement_line_id is null", dinars)).isOne();
	}

	/**
	 * A CANCELLATION THAT LEAVES NO SURPLUS HANDS THE LINE BACK, as it always did: „Greška u evidenciji” takes the
	 * surplus back, and „Stornirana uplata” of a payment that credited none recognises none of the money.
	 */
	@ParameterizedTest
	@CsvSource({"recordingError, 6000.00", "paymentReversed, 4800.00"})
	void aLineWhoseSurplusDoesNotStayGoesBackToTheLinesThatWait(String reason, String received) throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		long payment = paymentOf(dinars, 2028);
		db.sql("update payment set received = ?::numeric where id = ?").params(received, payment).update();
		long line = aStatementLineOf(payment, received);

		assertThat(deactivated("000015", 2028, "payment", reason, null, OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(lineBoundTo(line)).isZero();
		assertThat(linesThatWait()).contains(line);
	}

	/**
	 * „GREŠKA U EVIDENCIJI” TAKES OFF WHAT THE WINDOW SAID, read of the same function (owner, 20.12.2026, „Iznos koji
	 * se skida računa ista funkcija kojom ga ruta skida”): the credit of 1200 whole while nothing of it is spent, the
	 * 700 left of it after 500 went on 2027, and nothing once all of it went. Each row moves the balance of the fixture
	 * (700) by one more line of its own: 500 more onto it (so 1200 stands), nothing, or 700 more spent on 2027. Each
	 * reads the window, cancels, and finds the line the cancellation wrote to be exactly what the window said.
	 */
	@ParameterizedTest
	@CsvSource({"conversion, 500.00, 1200.00", "-, -, 700.00", "membership, -700.00, 0.00"})
	void theWindowSaysWhatGreskaUEvidencijiTakesOff(String reason, String amount, String takenBack) throws Exception {
		long dinars = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");

		if (!"-".equals(reason)) {
			lineIn(dinars, amount, "RSD", reason, "membership".equals(reason) ? 2027 : null);
		}

		MockHttpServletResponse window = paymentOf("000015", "2028", OVER_THE_MEMBERS);

		assertThat(body(window).path("credit").decimalValue()).isEqualByComparingTo("1200.00");
		assertThat(body(window).path("takenBack").decimalValue()).isEqualByComparingTo(takenBack);
		assertThat(body(window).path("takenBackCurrency").asString()).isEqualTo("RSD");

		assertThat(deactivated("000015", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(db.sql("select coalesce(sum(amount), 0) from balance_entry where competitor_id = ? and reason ="
						+ " 'reversal'").param(dinars).query(BigDecimal.class).single())
				.isEqualByComparingTo(new BigDecimal(takenBack).negate());
	}

	/**
	 * A MEMBER WHO PAID IN DINARS AND HAS MOVED ABROAD SINCE: what comes off is in euros, so the window is also told
	 * the credit in euros, translated as the book translates it, and „all of it comes off” is read off two amounts of
	 * one money. His balance of 700 dinars was restated as 5.83 euro; the first row brings it to the whole credit
	 * before he moves. The third row is a credit that does not divide: 1000 dinars are 8.33 euro.
	 */
	@ParameterizedTest
	@CsvSource({"6000.00, 1200.00, 10.00, 10.00, 10.00", "6000.00, 700.00, 5.83, 10.00, 5.83",
			"5800.00, 1000.00, 8.33, 8.33, 8.33"})
	void theWindowSaysTheCreditInTheMoneyWhatComesOffIsIn(String received, String dinarsLeft, String euro,
			String creditToday, String takenBack) throws Exception {
		long moved = aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		String credit = new BigDecimal(received).subtract(new BigDecimal("4800.00")).toPlainString();

		db.sql("update payment set received = ?::numeric where id = ?").params(received, paymentOf(moved, 2028))
				.update();
		lineIn(moved, "-" + dinarsLeft, "RSD", "conversion", null);
		lineIn(moved, euro, "EUR", "conversion", null);
		db.sql("update competitor set place_id = (select id from place where country_id ="
				+ " (select id from country where code = 'ME') order by rank limit 1) where id = ?")
				.param(moved).update();

		MockHttpServletResponse window = paymentOf("000015", "2028", OVER_THE_MEMBERS);

		assertThat(body(window).path("credit").decimalValue()).isEqualByComparingTo(credit);
		assertThat(body(window).path("currency").asString()).isEqualTo("RSD");
		assertThat(body(window).path("creditToday").decimalValue()).isEqualByComparingTo(creditToday);
		assertThat(body(window).path("takenBack").decimalValue()).isEqualByComparingTo(takenBack);
		assertThat(body(window).path("takenBackCurrency").asString()).isEqualTo("EUR");
	}

	/**
	 * THE OTHER SIGN OF WHAT THE WINDOW SAYS: A SEASON THE BALANCE PAID PART OF, AND NO SURPLUS. A payment of 4200 for a
	 * fee of 4800 stands on 600 the member's balance paid (`BookingAPayment` writes that `membership` line when his
	 * balance honours a promise), so the season holds -600 and „Greška u evidenciji” does not take anything off the
	 * balance: it gives the 600 back. The window says nothing is taken off (owner, 20.12.2026, „Iznos koji se skida
	 * računa ista funkcija kojom ga ruta skida”: a line that gives something back takes nothing off), and the line the
	 * cancellation then writes is the +600 the window did not call a taking. Without this row the window is only ever
	 * asked about a season that holds a credit or nothing.
	 */
	@Test
	void theWindowOfASeasonTheBalancePaidPartOfSaysNothingIsTakenOffAndTheCancellationGivesTheBalanceBack()
			throws Exception {
		long dinars = competitor("000015", "d2", null);
		db.sql("update competitor set place_id = (select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1) where id = ?")
				.param(dinars).update();
		long payment = db.sql("insert into payment (competitor_id, season, price_row_id, amount, currency, fee,"
						+ " method, state, recorded_at, recorded_by_name, received) values (?, 2028,"
						+ " (select id from price_row order by sort_order limit 1), 4200.00, 'RSD', 0, 'ips',"
						+ " 'recorded', timestamptz '2027-11-20 10:00:00+00', 'Blagajnik Probni', 4200.00)"
						+ " returning id")
				.param(dinars).query(Long.class).single();
		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, 2028, 'payment', ?)")
				.params(dinars, payment).update();
		lineIn(dinars, "-600.00", "RSD", "membership", 2028);

		MockHttpServletResponse window = paymentOf("000015", "2028", OVER_THE_MEMBERS);

		assertThat(window.getStatus()).isEqualTo(200);
		assertThat(body(window).path("takenBack").decimalValue()).isEqualByComparingTo("0.00");

		assertThat(deactivated("000015", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(db.sql("select coalesce(sum(amount), 0) from balance_entry where competitor_id = ? and reason ="
						+ " 'reversal'").param(dinars).query(BigDecimal.class).single())
				.as("the balance he spent on the season came back").isEqualByComparingTo("600.00");
	}

	private MockHttpServletResponse paymentOf(String number, String season, String email) throws Exception {
		MockHttpServletRequestBuilder asks = get("/api/members/" + number + "/membership"
				+ (season == null ? "" : "?season=" + season));

		return http.perform(email == null ? asks : asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(email))))
				.andReturn().getResponse();
	}

	/**
	 * „PROZOR PRE POTVRDE POKAZUJE OBA IZNOSA” (owner, 20.12.2026): the payment of 6000 split into the 4800 booked as
	 * the membership and the 1200 that went onto the balance, in his dinars. Another member
	 * holds 2028 on another payment, and the same member holds 2027 on an exemption, so neither another member's
	 * payment nor another season answers this one. Either moderator who may deactivate may read it.
	 */
	@ParameterizedTest
	@CsvSource({OVER_THE_MEMBERS, ANOTHER_OVER_THE_MEMBERS, THE_SUPERADMIN})
	void theWindowOfADeactivationIsToldThePaymentSplitIntoTheMembershipAndTheCredit(String who) throws Exception {
		aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse answer = paymentOf("000015", "2028", who);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("season").asInt()).isEqualTo(2028);
		assertThat(body(answer).path("basis").asString()).isEqualTo("payment");
		assertThat(body(answer).path("received").decimalValue()).isEqualByComparingTo("6000.00");
		assertThat(body(answer).path("asMembership").decimalValue()).isEqualByComparingTo("4800.00");
		assertThat(body(answer).path("credit").decimalValue()).isEqualByComparingTo("1200.00");
		assertThat(body(answer).path("currency").asString()).isEqualTo("RSD");
		assertThat(body(answer).path("creditToday").decimalValue()).isEqualByComparingTo("1200.00");

		/* AND A READ WRITES NOTHING. */
		assertThat(trail()).isEmpty();
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027", "2028 payment 2028");
	}

	/**
	 * A payment of exactly what was expected credited nothing, and the whole of it was the membership: 30 and the
	 * processing fee of 3 in euros, so a surplus measured against the 30 alone would answer a credit of 3.
	 */
	@Test
	void aPaymentOfExactlyTheFeeHasNoCredit() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse answer = paymentOf("000005", "2028", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("received").decimalValue()).isEqualByComparingTo("33.00");
		assertThat(body(answer).path("asMembership").decimalValue()).isEqualByComparingTo("33.00");
		assertThat(body(answer).path("credit").decimalValue()).isEqualByComparingTo("0.00");
		assertThat(body(answer).path("currency").asString()).isEqualTo("EUR");
	}

	/**
	 * A payment that came short of what was expected, the rest knowingly accepted: nothing went onto the balance, so
	 * the credit is nought and not the shortfall with its sign turned, and all that arrived was the membership.
	 */
	@Test
	void aPaymentThatCameShortHasNoCredit() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		db.sql("update payment set received = 25.00 where competitor_id = ? and season = 2028").param(member).update();

		MockHttpServletResponse answer = paymentOf("000005", "2028", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("received").decimalValue()).isEqualByComparingTo("25.00");
		assertThat(body(answer).path("asMembership").decimalValue()).isEqualByComparingTo("25.00");
		assertThat(body(answer).path("credit").decimalValue()).isEqualByComparingTo("0.00");
	}

	/** A season on an exemption, and a season he does not hold, stand on no payment, and say so. */
	@ParameterizedTest
	@CsvSource({"2027, feeExempt", "2029, -"})
	void aSeasonOnNoPaymentHasNoAmounts(String season, String basis) throws Exception {
		aMemberWhoPaidOverAndSpentPartOfIt("000015", "d2");

		MockHttpServletResponse answer = paymentOf("000015", season, OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(200);
		assertThat(body(answer).path("season").asInt()).isEqualTo(Integer.parseInt(season));
		assertThat(body(answer).path("basis").isNull() ? "-" : body(answer).path("basis").asString()).isEqualTo(basis);

		for (String amount : List.of("received", "asMembership", "credit", "currency", "creditToday")) {
			assertThat(body(answer).path(amount).isNull()).as(amount).isTrue();
		}
	}

	@ParameterizedTest
	@CsvSource(value = {"-", "''", "abc", "20280", "-2028"}, nullValues = "-")
	void aSeasonThatIsNotFourDigitsIsRefused(String season) throws Exception {
		MockHttpServletResponse answer = paymentOf("000005", season, OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theFormIsNotComplete");
	}

	/** A visitor is asked to sign in; whoever may not deactivate, and a number nobody has, find nothing here. */
	@Test
	void thePaymentOfASeasonIsReadOnlyByWhoeverMayDeactivateIt() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		assertThat(paymentOf("000005", "2028", null).getStatus()).isEqualTo(401);
		assertThat(paymentOf("000005", "2028", OVER_THE_EVENTS_ONLY).getStatus()).isEqualTo(404);
		assertThat(paymentOf("000005", "2028", THE_MEMBERS_OWN).getStatus()).isEqualTo(404);
		assertThat(paymentOf("999999", "2028", OVER_THE_MEMBERS).getStatus()).isEqualTo(404);
	}

	/** An exemption held no money; a balance is not left by withdrawal or another reason (owner, 19.12.2026). */
	@ParameterizedTest
	@CsvSource({"feeExempt, paymentReversed", "balance, withdrawal", "balance, other"})
	void aReasonTheBasisDoesNotTakeIsRefusedAndNothingMoves(String held, String reason) throws Exception {
		HeldOn.season(db, member, 2028, held);

		MockHttpServletResponse answer = deactivated("000005", 2028, held, reason, "zato", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theReasonIsNotOffered");
		assertThat(seasonsOf(member)).hasSize(2);
		assertThat(trail()).isEmpty();
	}

	@Test
	void aNoteLongerThanFiveHundredIsRefused() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		MockHttpServletResponse answer = deactivated("000005", 2028, "payment", "other", "x".repeat(501), false,
				OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theNoteIsTooLong");
		assertThat(trail()).isEmpty();
	}

	/** A second moderator over the members deactivates under his own name, and not under the first one's. */
	@Test
	void anotherModeratorDeactivatesAndIsNamed() throws Exception {
		HeldOn.season(db, member, 2028, "payment");

		assertThat(deactivated("000005", 2028, "payment", "withdrawal", null, ANOTHER_OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(db.sql("select decided_by_name from membership_change").query(String.class).single())
				.isEqualTo("Kasa Uplatic");
	}

	/**
	 * „PONOVNO AKTIVIRANJE POSLE ODUSTAJANJA KORISTI POSTOJEĆU UPLATU ISTE SEZONE KAO OSNOV, BEZ NOVE FINANSIJSKE
	 * TRANSAKCIJE” (owner, 19.12.2026). The member's payment of 2027 stands too, so a reactivation that took any
	 * payment of his would name the wrong one; and the season keeps the moment of its payment, so its right to
	 * rank is the payment's.
	 */
	@Test
	void aSeasonLeftIsActivatedAgainOnItsOwnPaymentAndNothingIsBooked() throws Exception {
		long payment = HeldOn.season(db, member, 2028, "payment", HeldOn.AUTUMN_OF_THE_FIRST_SALE);
		line(member, "-10.00", "membership", null, 2028);
		assertThat(deactivated("000005", 2028, "payment", "withdrawal", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		List<String> theBook = bookOf(member);

		MockHttpServletResponse answer = grantedFor("000005", 2028, "payment", ANOTHER_OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(db.sql("select payment_id from membership where competitor_id = ? and season = 2028")
				.param(member).query(Long.class).single())
				.as("the season stands on a payment that is not its own").isEqualTo(payment);
		assertThat(paymentsOf(member)).containsExactly("2027 recorded -", "2028 recorded -");
		assertThat(bookOf(member)).as("a reactivation moved money").isEqualTo(theBook);
		assertThat(count("select count(*) from payment where competitor_id = ?", member)).isEqualTo(2);
		assertThat(reasonsOf(member)).containsExactly("2028 cancelled payment withdrawal -",
				"2028 reactivated - - -");
		assertThat(messages()).as("„ponovno aktiviranje takođe ne šalje poruku” (owner, 19.12.2026)").isEmpty();

		/* The second press is the harmless repeat. */
		assertThat(grantedFor("000005", 2028, "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(reasonsOf(member)).hasSize(2);
	}

	/** A FROZEN SEASON LEFT IS ACTIVATED AGAIN ON ITS OWN PAYMENT, while another season is the one on sale. */
	@Test
	void aFrozenSeasonLeftIsActivatedAgainOnTheOneOfThatSeasonAndNotTheOneOnSale() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		theJobFroze(2027);
		long of2027 = db.sql("select payment_id from membership where competitor_id = ? and season = 2027")
				.param(member).query(Long.class).single();

		assertThat(deactivated("000005", 2027, "payment", "other", "greska", false, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);
		assertThat(grantedFor("000005", 2027, "payment", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);

		assertThat(db.sql("select season || ' ' || payment_id from membership where competitor_id = ? order by season")
				.param(member).query(String.class).list())
				.containsExactly("2027 " + of2027, "2028 " + db.sql("select id from payment where competitor_id = ?"
						+ " and season = 2028").param(member).query(Long.class).single());
	}

	/** A reactivation asks the rule of the season as an exemption does: the running season is not offered. */
	@Test
	void theRunningSeasonIsNotActivatedAgainBeforeItHasFrozen() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		/* The row is gone and its payment stands, which is all a reactivation asks of the season itself. */
		db.sql("delete from membership where competitor_id = ? and season = 2027").param(member).update();

		MockHttpServletResponse answer = grantedFor("000005", 2027, "payment", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(body(answer).path("reason").asString()).isEqualTo("theSeasonIsNotOffered");
		assertThat(seasonsOf(member)).containsExactly("2028 payment 2028");
	}

	/** Nothing stands to reactivate on after a payment was cancelled: the refusal a payment always met here. */
	@Test
	void aCancelledPaymentIsNoGroundForAReactivation() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		assertThat(deactivated("000005", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		MockHttpServletResponse answer = grantedFor("000005", 2028, "payment", OVER_THE_MEMBERS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(body(answer).path("reason").asString()).isEqualTo("thisChangeIsNotOffered");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
	}

	/**
	 * A SEASON WHOSE PAYMENT WAS CANCELLED IS PAID AGAIN, and the new payment stands beside the cancelled one
	 * („Broj člana ostaje njegov”, and „vraća mu se kad ponovo plati”, 14.09.2026).
	 */
	@Test
	void aCancelledSeasonIsPaidAgainBesideItsCancelledPaymentUnderTheSameNumber() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		assertThat(deactivated("000005", 2028, "payment", "paymentReversed", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		MockHttpServletResponse paid = paidByHand("000005", "33");

		assertThat(paid.getStatus()).isEqualTo(201);
		assertThat(paymentsOf(member)).containsExactly("2027 recorded -", "2028 cancelled paymentReversed",
				"2028 recorded -");
		assertThat(db.sql("select p.state from membership m join payment p on p.id = m.payment_id"
						+ " where m.competitor_id = ? and m.season = 2028")
				.param(member).query(String.class).single()).isEqualTo("recorded");
		assertThat(db.sql("select member_number from competitor where id = ?").param(member)
				.query(String.class).single()).isEqualTo("000005");
	}

	/**
	 * THE REFERENCE OF A CANCELLED PAYMENT IS FREE AGAIN: it is the season and the number run together (V68), so the
	 * payment written after the cancellation, off the same line of a bank statement, carries the same one, and one
	 * line still names one payment that stands (V121).
	 */
	@Test
	void aCancelledSeasonIsPaidAgainUnderTheSameReference() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		db.sql("update payment set reference = '2028000005' where competitor_id = ? and season = 2028").param(member)
				.update();
		assertThat(deactivated("000005", 2028, "payment", "paymentReversed", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		MockHttpServletResponse paid = sent(post("/api/payments"), "{\"competitorId\": " + member
				+ ", \"received\": 33, \"useTheBalance\": false, \"method\": \"paypal\", \"reference\": \"2028000005\"}",
				OVER_THE_MEMBERS);

		assertThat(paid.getStatus()).as(paid.getContentAsString()).isEqualTo(201);
		assertThat(db.sql("select state || ' ' || reference from payment where competitor_id = ? and season = 2028"
						+ " order by id").param(member).query(String.class).list())
				.containsExactly("cancelled 2028000005", "recorded 2028000005");
	}

	/** A PAYMENT THAT STANDS OVER A SEASON LEFT IS NOT ANSWERED AS RECORDED: the way back is the reactivation. */
	@Test
	void aSecondPaymentOfASeasonLeftIsRefusedAndTheMemberIsNotToldItWasRecorded() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		assertThat(deactivated("000005", 2028, "payment", "withdrawal", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		MockHttpServletResponse paid = paidByHand("000005", "33");

		assertThat(paid.getStatus()).isEqualTo(409);
		assertThat(body(paid).path("reason").asString()).isEqualTo("thePaymentOfTheSeasonStands");
		assertThat(seasonsOf(member)).containsExactly("2027 payment 2027");
		assertThat(paymentsOf(member)).containsExactly("2027 recorded -", "2028 recorded -");
	}

	/**
	 * AND A MEMBER WHOSE CANCELLED PAYMENT STAYS MAY STILL BE DELETED: V79 empties the member and the reference of
	 * his payments, and the cancelled one lets exactly those go (V121), keeping its amount without his name.
	 */
	@Test
	void aMemberWithACancelledPaymentIsDeletedAndTheMoneyStaysWithoutHim() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		db.sql("update payment set reference = '2028000005' where competitor_id = ? and season = 2028").param(member)
				.update();
		assertThat(deactivated("000005", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		db.sql("delete from account where competitor_id = ?").param(member).update();
		db.sql("delete from competitor where id = ?").param(member).update();

		assertThat(db.sql("select coalesce(competitor_id::text, '-') || ' ' || coalesce(reference, '-') || ' ' || state"
						+ " || ' ' || received from payment where season = 2028 and state = 'cancelled'")
				.query(String.class).list())
				.containsExactly("- - cancelled 33.00");
	}

	/* ------------------------------------------------------------------------------------
	   AN ACTIVATION CONFIRMS THE ADDRESS (owner, 19.12.2026)
	   ------------------------------------------------------------------------------------ */

	/** Each account of the fixture with whether its address is confirmed, in the order they were written. */
	private List<String> confirmations() {
		return db.sql("select email || ' ' || (email_confirmed_at is not null) from account order by id")
				.query(String.class).list();
	}

	private String confirmedAt(String email) {
		return db.sql("select coalesce(to_char(email_confirmed_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI'), '-')"
						+ " from account where email = ?")
				.param(email).query(String.class).single();
	}

	/**
	 * „KAD NEKOM ODOBRIM CLANARINU, SVAKAKO GA RACUNAJ KAO DA JE ADRESA E-POSTE POTVRDJENA TOM AKCIJOM” (owner,
	 * 19.12.2026), on each road an administrator activates a season by: a payment on his row ({@code BookingAPayment},
	 * the booking the payments screen and a line of a statement go through too), the exemption ({@code
	 * GrantingASeason}, which the balance goes through too) and the reactivation. His address goes from unconfirmed
	 * to confirmed; the moderator who is a member and holds seasons of his own, and the moderator who is nobody's
	 * member, stay as they were, so a statement that confirmed everybody, or the asker, fails. And the cancellation
	 * after it leaves it confirmed („potvrda se ne poništava stornom”).
	 */
	@ParameterizedTest
	@CsvSource({"payment", "exemption", "reactivation"})
	void anActivationConfirmsHisAddressAndNobodyElsesAndACancellationLeavesItSo(String road) throws Exception {
		if ("reactivation".equals(road)) {
			HeldOn.season(db, member, 2028, "payment");
			assertThat(deactivated("000005", 2028, "payment", "withdrawal", null, OVER_THE_MEMBERS).getStatus())
					.isEqualTo(200);
		}

		List<String> before = confirmations();

		assertThat(before).as("the fixture already confirmed somebody").noneMatch(one -> one.endsWith(" true"));

		MockHttpServletResponse answer = switch (road) {
			case "payment" -> paidOnHisRow("000005", "33", ANOTHER_OVER_THE_MEMBERS);
			case "exemption" -> grantedFor("000005", 2028, "feeExempt", OVER_THE_MEMBERS);
			default -> grantedFor("000005", 2028, "payment", OVER_THE_MEMBERS);
		};

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(201);
		assertThat(confirmations()).as("whose address the %s confirmed", road)
				.containsExactlyElementsOf(before.stream()
						.map(one -> one.startsWith(THE_MEMBERS_OWN + " ") ? THE_MEMBERS_OWN + " true" : one)
						.toList());

		assertThat(deactivated("000005", 2028, seasonsOf(member).getLast().split(" ")[1], "recordingError", null,
				OVER_THE_MEMBERS).getStatus()).isEqualTo(200);
		assertThat(confirmations()).as("the cancellation took the confirmation back")
				.contains(THE_MEMBERS_OWN + " true");
	}

	/** AN ADDRESS CONFIRMED BEFORE KEEPS ITS MOMENT: only an empty column is written. */
	@Test
	void anAddressConfirmedBeforeTheActivationKeepsItsMoment() throws Exception {
		db.sql("update account set email_confirmed_at = timestamptz '2026-09-02 08:00:00+00' where email = ?")
				.param(THE_MEMBERS_OWN).update();

		assertThat(grantedFor("000005", 2028, "feeExempt", OVER_THE_MEMBERS).getStatus()).isEqualTo(201);

		assertThat(confirmedAt(THE_MEMBERS_OWN)).isEqualTo("2026-09-02 08:00");
	}

	/** A CANCELLED PAYMENT IS KEPT AS IT WAS (V121): the database refuses to change it. */
	@Test
	void aCancelledPaymentCannotBeChanged() throws Exception {
		HeldOn.season(db, member, 2028, "payment");
		assertThat(deactivated("000005", 2028, "payment", "recordingError", null, OVER_THE_MEMBERS).getStatus())
				.isEqualTo(200);

		org.assertj.core.api.Assertions.assertThatThrownBy(() -> db.sql("update payment set received = 1"
						+ " where competitor_id = ? and season = 2028").param(member).update())
				.hasMessageContaining("cannot be changed");
	}

	static final class AClockTheCaseMoves extends Clock {

		private Instant now;

		AClockTheCaseMoves(Instant now) {
			this.now = now;
		}

		void moveTo(Instant when) {
			this.now = when;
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

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves(AFTER_THE_FIFTEENTH);
		}
	}
}
