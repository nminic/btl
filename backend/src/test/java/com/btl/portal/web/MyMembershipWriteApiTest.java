package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * POST /api/me/membership: A MEMBER LETTING HIMSELF IN ON HIS OWN BALANCE.
 *
 * <p><b>Owner, 26.09.2026:</b> „Balans veci ili jednak clanarini: QR koda nema, clanstvo se aktivira
 * iz balansa, a visak ostaje za sledecu godinu." And the cost he accepted with it: this is a new road
 * to something that is worth money, and „taj put mora da nosi istu proveru kao i onaj kroz uplatu".
 *
 * <p><b>The clock stands on 3 October 2027</b>, so the fee is V4's {@code early} row - 35 euro and
 * 4.200 dinars - and the season on sale is 2028. Seven members brought in is exactly one membership
 * and eight is one with change, both of which the fixture holds.
 *
 * <p><b>FIVE MEMBERS, EACH REFUSED OR ADMITTED FOR A DIFFERENT REASON, AND NO CASE ASKS ABOUT THE
 * FIRST ROW OF ANYTHING.</b> Two of them hold a covering balance and differ only in whether they
 * already carry a member number, which is what makes the two ways of saying yes distinguishable; one
 * is short; one is freed of the fee while holding a covering balance, so his refusal cannot be coming
 * out of the money; and one is already a member of the season on sale.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class MyMembershipWriteApiTest {

	private static final String PATH = "/api/me/membership";

	private static final String NOTHING_IS_THERE = "/api/zzzzzzzzzz";

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final int THE_SEASON_ON_SALE = 2028;

	/* Well clear of 000001, because `member_number_seq` starts there and hands out numbers this
	   file's fixtures must never already be holding. */
	private static final String ALREADY_IN_FOR_THIS_SEASON = "007001";

	private static final String FREED_OF_THE_FEE = "007002";

	private static final String COMING_BACK = "007003";

	private static final String SHORT_BY_SIX_HUNDRED = "007004";

	/** He has never paid, so he carries no number: PDL P8's „registrovan a neplacen clan". */
	private static final String NEVER_NUMBERED = null;

	private static final String THE_MAN_WHO_BROUGHT_HIM_IN = "007005";

	/**
	 * AND ONE WHOSE BALANCE IS EXACTLY THE FEE, which is the boundary itself and had no member
	 * standing on it until a mutation said so.
	 *
	 * <p>V4 prices the early period at 4.200 dinars and a referral at 600, so SEVEN members brought
	 * in is one membership to the dinar. Everybody else here holds eight, and with eight alone
	 * „greater or equal" and „greater" answer the same thing at this route: the mutation that
	 * narrowed the owner's boundary to „greater" passed all twelve cases of this file.
	 */
	private static final String EXACTLY_ENOUGH = "007006";

	private static final Map<String, String> EMAIL = Map.of(
			ALREADY_IN_FOR_THIS_SEASON, "vec-clan@primer.rs",
			FREED_OF_THE_FEE, "oslobodjen@primer.rs",
			COMING_BACK, "vraca-se@primer.rs",
			SHORT_BY_SIX_HUNDRED, "nedostaje@primer.rs",
			EXACTLY_ENOUGH, "tacno@primer.rs",
			THE_MAN_WHO_BROUGHT_HIM_IN, "preporucilac@primer.rs");

	private static final String FIRST_TIMER = "prvi-put@primer.rs";

	private static final String A_MODERATOR_WHO_DOES_NOT_RACE = "mod@primer.rs";

	/**
	 * A MEMBERSHIP HELD FREE OF THE FEE, WITH THE TRAIL V35 ASKS FOR.
	 *
	 * <p>`membership_free_of_the_fee_says_who` and `..._says_when` (V35, owner 27.09.2026) refuse an
	 * exemption that does not say who freed him and when. They are `not valid`, which spares the one
	 * row a real database already carried and refuses every NEW one - and a fixture writes new ones.
	 *
	 * <p>The two constants split where the insert splits: the columns, and then everything from the
	 * basis rightwards, so a call site names only whose membership it is and for which season.
	 */
	private static final String MEMBERSHIP_FREE_OF_THE_FEE = "competitor_id, season, basis,"
			+ " payment_id, decided_by, decided_by_name, decided_at";

	/** The basis, no receipt to name, and who entered it and when. */
	private static final String A_TRAIL = "'feeExempt', null,"
			+ " (select id from account where email = 'mod@primer.rs'), 'Probni Probic',"
			+ " timestamptz '2026-09-20 09:00:00+00'";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private int issued;

	private long theFirstTimer;

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock aClockInsideTheEarlyPeriod() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}

	@BeforeEach
	void fiveMembersAndFiveReasons() {
		competitor(ALREADY_IN_FOR_THIS_SEASON);
		competitor(FREED_OF_THE_FEE);
		competitor(THE_MAN_WHO_BROUGHT_HIM_IN);
		competitor(COMING_BACK);
		competitor(SHORT_BY_SIX_HUNDRED);
		competitor(EXACTLY_ENOUGH);

		/* THE ONE WITH NO NUMBER, and he is the one the referral cases are about: he was brought in
		   by somebody, so activating him has to pay that somebody. Written last, so no case about
		   him is satisfied by his being the first row of anything. */
		theFirstTimer = competitor(NEVER_NUMBERED);
		db.sql("update competitor set referred_by ="
						+ " (select id from competitor where member_number = ?) where id = ?")
				.params(THE_MAN_WHO_BROUGHT_HIM_IN, theFirstTimer).update();

		EMAIL.forEach((number, email) -> {
			account(email, "competitor");
			db.sql("update account set competitor_id ="
							+ " (select id from competitor where member_number = ?) where email = ?")
					.params(number, email).update();
		});

		account(FIRST_TIMER, "competitor");
		db.sql("update account set competitor_id = ? where email = ?").params(theFirstTimer, FIRST_TIMER)
				.update();

		account(A_MODERATOR_WHO_DOES_NOT_RACE, "moderator");

		/* EIGHT for the two who are admitted, so that what is spent (the fee) and what they hold
		   (the balance) are different numbers and „the surplus stays" can be measured at all. */
		brought(theFirstTimer, 8);
		brought(idOf(COMING_BACK), 8);
		brought(idOf(ALREADY_IN_FOR_THIS_SEASON), 8);
		brought(idOf(FREED_OF_THE_FEE), 8);
		brought(idOf(SHORT_BY_SIX_HUNDRED), 6);

		/* SEVEN, which is the fee to the dinar and the only fixture in this file that stands on
		   the boundary rather than to one side of it. */
		brought(idOf(EXACTLY_ENOUGH), 7);

		/* ALREADY IN ON HIS OWN BALANCE, AND DELIBERATELY NOT FREE OF THE FEE. An exemption IS a
		   membership - the owner, 27.09.2026, „red u `membership` postoji za svaku sezonu posebno, a
		   `feeExempt` je osnov TOG reda" - so a fixture that made him a member by freeing him would
		   leave `alreadyAMember` and `exemptFromTheFee` true at once and neither refusal could be told
		   from the other. This row was written that way until the season's own basis became the
		   source, which was harmless only while „exempt" was read off the per-person column.

		   The entry is 600 of his 4.800, so what is left is exactly the fee: he is still COVERED, and
		   his refusal is therefore still not the money talking. */
		alreadyInOnHisOwnBalance(idOf(ALREADY_IN_FOR_THIS_SEASON), THE_SEASON_ON_SALE);

		/* AND THE ONE THE BOARD FREED HOLDS A ROW FOR THE SEASON ON SALE, because that is what being
		   freed of THIS season's fee is, and since V62 it is the only place that says so. */
		db.sql("insert into membership (" + MEMBERSHIP_FREE_OF_THE_FEE + ") values (?, ?, " + A_TRAIL + ")")
				.params(idOf(FREED_OF_THE_FEE), THE_SEASON_ON_SALE).update();
	}

	/**
	 * A MEMBERSHIP HE LET HIMSELF IN ON, which is „already a member" without being free of the fee.
	 *
	 * <p>The shape this very route writes: basis {@code balance}, naming the line in the book that
	 * paid for it, which {@code membership_basis_says_whether_a_book_entry_is_named} (V38) requires.
	 */
	private void alreadyInOnHisOwnBalance(long competitorId, int season) {
		long entry = db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season,"
						+ " occurred_at, recorded_by, recorded_by_name)"
						+ " values (?, -600, 'RSD', 'membership', ?, ?,"
						+ " (select id from account where email = ?), 'Blagajnik Probni') returning id")
				.params(competitorId, season, Timestamp.from(NOW), A_MODERATOR_WHO_DOES_NOT_RACE)
				.query(Long.class).single();

		db.sql("insert into membership (competitor_id, season, basis, balance_entry_id)"
						+ " values (?, ?, 'balance', ?)")
				.params(competitorId, season, entry).update();
	}

	/** The Managing Board frees him of one NAMED season, never of him. */
	private void freeOfTheFeeFor(long competitorId, int season) {
		db.sql("insert into membership (" + MEMBERSHIP_FREE_OF_THE_FEE + ") values (?, ?, " + A_TRAIL + ")")
				.params(competitorId, season).update();
	}

	private long idOf(String memberNumber) {
		return db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).single();
	}

	private void brought(long referrer, int howMany) {
		for (int one = 0; one < howMany; one++) {
			long newcomer = competitor("009" + String.format("%03d", ++issued));

			db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
							+ " referred_competitor_id, occurred_at, recorded_by, recorded_by_name)"
							+ " values (?, 600, 'RSD', 'referral', ?, ?,"
							+ " (select id from account where email = ?), 'Blagajnik Probni')")
					.params(referrer, newcomer, Timestamp.from(NOW.minus(Duration.ofDays(30))),
							A_MODERATOR_WHO_DOES_NOT_RACE)
					.update();
		}
	}

	private long competitor(String number) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Clan', 'M', date '1990-01-01',"
						/* IN SERBIA, because since V42 his country decides the money he is billed in
						   (owner, 27.09.2026, PDL 25) and every amount in this file is the price
						   list's DINAR column: 4.200 for the early period, 600 a referral. Until V42
						   an invoice carried both columns and where he lived changed nothing. */
						+ " (select id from place where country_id = (select id from country"
						+ "   where code = 'RS') order by rank limit 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, String.format("%016x", ++issued))
				.query(Long.class).single();
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Probni', 'Probic', ?, (select id from role where code = ?))")
				.params(email, role).update();

		SecretToken session = ASessionOfACase.openFor(db, email, clock.instant());

		sessions.put(email, session);
	}

	/** The press of a member who was shown the fee of the early period, 4.200 dinars. */
	private MockHttpServletResponse activate(String email) throws Exception {
		return activate(email, TheFeeHeSaw.body("4200", "RSD"));
	}

	private MockHttpServletResponse activate(String email, String body) throws Exception {
		MockHttpServletRequestBuilder asks = post(PATH).with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content(body);

		if (email != null) {
			asks = asks.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()));
		}

		return http.perform(asks).andReturn().getResponse();
	}

	private JsonNode bodyOf(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString());
	}

	private JsonNode invoice(String email) throws Exception {
		return new ObjectMapper().readTree(http.perform(get(PATH)
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret())))
				.andReturn().getResponse().getContentAsString());
	}

	/** In HIS money, which since V42 is what a balance is: this fixture's town is in Serbia. */
	private BigDecimal bookOf(long competitor) {
		return db.sql("select coalesce(sum(amount), 0) from balance_entry"
						+ " where competitor_id = ? and currency = 'RSD'")
				.param(competitor).query(BigDecimal.class).single();
	}

	private long entriesAgainst(long competitor) {
		return db.sql("select count(*) from balance_entry where competitor_id = ?"
				+ " and reason = 'membership'").param(competitor).query(Long.class).single();
	}

	/**
	 * The membership for the season on sale as one readable line, or the words for none.
	 *
	 * <p>Read back as a STRING with all three facts in it rather than as three separate questions:
	 * a basis asserted on its own is satisfied by a row whose evidence column names the wrong thing,
	 * and the point of V38 is that the two go together.
	 */
	private String membershipOf(long competitor) {
		return db.sql("select coalesce((select basis || ' ' || coalesce(payment_id::text, 'no receipt')"
						+ " || ' ' || coalesce(balance_entry_id::text, 'no entry') from membership"
						+ " where competitor_id = ? and season = ?), 'not a member')")
				.params(competitor, THE_SEASON_ON_SALE).query(String.class).single();
	}

	/** Already the generic floor for every route; here beside a fixture that is admitted. */
	@Test
	void aVisitorWhoIsNotSignedInIsRefused() throws Exception {
		assertThat(activate(null).getStatus()).isEqualTo(401);
		assertThat(activate(FIRST_TIMER).getStatus()).isEqualTo(201);
	}

	/** An account with no member behind it has no membership to buy. */
	@Test
	void anAccountWithNoMemberBehindItIsToldTheAddressIsNotThere() throws Exception {
		MockHttpServletResponse refused = activate(A_MODERATOR_WHO_DOES_NOT_RACE);

		assertThat(refused.getStatus()).isEqualTo(http.perform(post(NOTHING_IS_THERE).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME,
								sessions.get(A_MODERATOR_WHO_DOES_NOT_RACE).secret())))
				.andReturn().getResponse().getStatus());

		assertThat(refused.getContentAsString()).isEmpty();
	}

	/**
	 * A FIRST TIME MEMBER IS LET IN, NUMBERED, AND THE BOOK SAYS WHAT PAID FOR IT.
	 *
	 * <p>Every row this writes is asserted, and the membership's evidence is asserted to be the very
	 * line the book gained rather than merely to be present: {@code membership_basis_says_whether_a_book_entry_is_named}
	 * (V38) would refuse an empty one, so „not empty" says nothing on its own.
	 *
	 * <p><b>The surplus stays</b>, which is the owner's own words: he held 4.800 and the membership
	 * cost 4.200, so 600 is left. The two numbers differ on purpose - a fixture where the balance
	 * equalled the fee could not tell „spend the fee" from „spend the balance" apart.
	 */
	@Test
	void afirstTimeMemberIsLetInNumberedAndTheBookSaysWhatPaidForIt() throws Exception {
		MockHttpServletResponse answer = activate(FIRST_TIMER);

		assertThat(answer.getStatus()).isEqualTo(201);

		JsonNode body = bodyOf(answer);
		assertThat(body.path("season").asInt()).isEqualTo(THE_SEASON_ON_SALE);
		assertThat(body.path("memberNumber").asString()).matches("^[0-9]{6}$");
		assertThat(body.path("fromTheBalance").path("amount").asDouble()).isEqualTo(4200.0);

		assertThat(db.sql("select member_number from competitor where id = ?")
						.param(theFirstTimer).query(String.class).single())
				.isEqualTo(body.path("memberNumber").asString());

		long entry = db.sql("select id from balance_entry where competitor_id = ? and reason ="
						+ " 'membership'").param(theFirstTimer).query(Long.class).single();

		assertThat(membershipOf(theFirstTimer)).isEqualTo("balance no receipt " + entry);

		assertThat(db.sql("select amount, currency, season from balance_entry where id = ?").param(entry)
						.query((row, i) -> row.getBigDecimal(1) + " " + row.getString(2) + " "
								+ row.getInt(3)).single())
				.as("the line in the book is not the fee, taken away, in his money, for this season")
				.isEqualTo("-4200.00 RSD " + THE_SEASON_ON_SALE);

		assertThat(bookOf(theFirstTimer))
				.as("the surplus was spent as well, so the owner's 'visak ostaje za sledecu godinu'"
						+ " is broken")
				.isEqualByComparingTo("600.00");
	}

	/**
	 * AND SOMEBODY COMING BACK KEEPS THE NUMBER HE HAS.
	 *
	 * <p>PDL P8: „vraca isti broj i isti profil, ne pravi nov". The number is asserted to be the
	 * one he already had and not merely to be six digits, because a freshly drawn one is six digits
	 * too.
	 */
	@Test
	void amemberComingBackKeepsHisOwnNumber() throws Exception {
		MockHttpServletResponse answer = activate(EMAIL.get(COMING_BACK));

		assertThat(answer.getStatus()).isEqualTo(201);
		assertThat(bodyOf(answer).path("memberNumber").asString()).isEqualTo(COMING_BACK);

		assertThat(db.sql("select member_number from competitor where id = ?").param(idOf(COMING_BACK))
						.query(String.class).single())
				.isEqualTo(COMING_BACK);
	}

	/**
	 * A MEMBER OF THIS SEASON ALREADY IS REFUSED, AND NOTHING IS TAKEN OFF HIS BALANCE.
	 *
	 * <p>He holds a covering balance, so the refusal cannot be coming out of the money. Without this
	 * the second row would collide with {@code membership_one_a_season} and he would be answered 500.
	 *
	 * <p><b>He is in on his OWN BALANCE and not free of the fee, which is what makes this case about
	 * {@code alreadyAMember}.</b> An exemption is a membership too, and {@code ActivatingFromBalance}
	 * answers that one {@code thereIsNoFeeToPay} - so a fixture that freed him would be measuring the
	 * other refusal under this name.
	 *
	 * <p><b>The count of lines is compared to ITSELF and not to nought</b>, because he now legitimately
	 * carries the one his membership was bought with: what is asserted is that this request added none.
	 */
	@Test
	void amemberOfThisSeasonAlreadyIsRefusedAndKeepsHisBalance() throws Exception {
		BigDecimal before = bookOf(idOf(ALREADY_IN_FOR_THIS_SEASON));
		long linesBefore = entriesAgainst(idOf(ALREADY_IN_FOR_THIS_SEASON));

		MockHttpServletResponse refused = activate(EMAIL.get(ALREADY_IN_FOR_THIS_SEASON));

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(bodyOf(refused).path("reason").asString())
				.as("a member already in on his own balance was told he owes no fee, which is a"
						+ " different refusal about a different fact")
				.isEqualTo(MyMembershipWriteApi.ALREADY_A_MEMBER);

		assertThat(bookOf(idOf(ALREADY_IN_FOR_THIS_SEASON))).isEqualByComparingTo(before);
		assertThat(entriesAgainst(idOf(ALREADY_IN_FOR_THIS_SEASON))).isEqualTo(linesBefore);
	}

	/**
	 * A MEMBER FREED OF THIS SEASON'S FEE IS REFUSED, AND HIS BALANCE IS UNTOUCHED.
	 *
	 * <p><b>Derived rather than decided, and from PDL 11.08.2026:</b> „Balans ne propada nikad i
	 * prenosi se iz sezone u sezonu." He owes nothing, so there is nothing to take it off, and it
	 * keeps until a season in which he is no longer exempt. He holds a COVERING balance, so his
	 * refusal is not the money talking.
	 *
	 * <p><b>And the refusal is {@code thereIsNoFeeToPay} rather than {@code alreadyAMember}, which is
	 * the order in {@code ActivatingFromBalance} and not an accident.</b> Both are true of him - an
	 * exemption IS a membership - and the one that names WHY is the one he is told. That order is also
	 * what keeps the branch alive at all: asked the other way round, no exempt member would ever reach
	 * it.
	 *
	 * <p><b>What this fixture used to be, because it is the finding:</b> the exemption was
	 * {@code competitor.membership_basis}, a column written once per PERSON and never taken back, and
	 * he held no {@code membership} row at all. So „not a member" was assertable and „freed of the fee"
	 * meant freed of every season there will ever be. It is now a row for the season on sale, and what
	 * is asserted instead is that the row he holds is the one the Board gave him and nothing was added
	 * beside it.
	 */
	@Test
	void amemberFreedOfTheFeeIsRefusedAndHisBalanceIsUntouched() throws Exception {
		BigDecimal before = bookOf(idOf(FREED_OF_THE_FEE));

		MockHttpServletResponse refused = activate(EMAIL.get(FREED_OF_THE_FEE));

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(bodyOf(refused).path("reason").asString())
				.as("he was told only that the season is taken, which says nothing about a fee he does"
						+ " not owe")
				.isEqualTo(MyMembershipWriteApi.HE_OWES_NOTHING);

		assertThat(bookOf(idOf(FREED_OF_THE_FEE)))
				.as("an exempt member was charged for a season he was going to get free")
				.isEqualByComparingTo(before);

		assertThat(membershipOf(idOf(FREED_OF_THE_FEE)))
				.as("the row the Board gave him was written over, or a second one appeared beside it")
				.isEqualTo("feeExempt no receipt no entry");

		assertThat(entriesAgainst(idOf(FREED_OF_THE_FEE)))
				.as("a line was written into the book for a membership nobody bought")
				.isZero();
	}

	/**
	 * AND AN EXEMPTION FOR ONE SEASON DOES NOT FREE HIM OF THE NEXT, so he is LET IN rather than
	 * refused.
	 *
	 * <p><b>The owner, 27.09.2026, in his own capital letters:</b> „BESPLATNI CLANOVI NISU BESPLATNI
	 * DOZIVOTNO. Admin moze da odobri (jednu po jednu) godinu clanarine, ne postaju ljudi besplatni
	 * zauvek!" This is that sentence at the writing door: the fact is genuinely there, with the trail
	 * V38 asks for, and the only thing that may not carry forward is the year.
	 *
	 * <p><b>Why it asserts 201 and not merely „not 409".</b> „He is no longer exempt" has to reach the
	 * end of the road: a membership is written for the season on sale, on the basis {@code balance},
	 * and the fee comes off his book. A route that stopped refusing him but also stopped letting him
	 * in would satisfy a weaker claim.
	 *
	 * <p><b>He is the one COMING BACK, who already carries a number</b>, so this case is about the
	 * exemption and not about drawing one - that rule has cases of its own.
	 */
	@Test
	void anexemptionForOneSeasonDoesNotFreeHimOfTheNext() throws Exception {
		long him = idOf(COMING_BACK);

		freeOfTheFeeFor(him, THE_SEASON_ON_SALE - 1);

		BigDecimal before = bookOf(him);

		MockHttpServletResponse answered = activate(EMAIL.get(COMING_BACK));

		assertThat(answered.getStatus())
				.as("a season the Board gave him last year freed him of the one he is buying")
				.isEqualTo(201);

		assertThat(membershipOf(him))
				.as("he was let in on the wrong basis, or on none")
				.startsWith("balance ");

		assertThat(bookOf(him))
				.as("he was let in and his balance was not asked to pay for it")
				.isEqualByComparingTo(before.subtract(new BigDecimal("4200")));
	}

	/**
	 * A SEASON THE PRICE LIST SAYS IS WORTH NOTHING IS REFUSED HERE TOO, and before this was written
	 * it answered 500 to EVERY member on the portal.
	 *
	 * <p><b>The road, measured rather than imagined.</b> {@code price_row_eur_not_negative} (V4)
	 * lets a row be nought and {@code PUT /api/pricing/{key}} has no lower bound - it refuses a
	 * negative price and one above what a row may cost, and nothing in between - so one edit of the
	 * period row through an administrator's own screen is all it takes. Then {@code Balance.against}
	 * finds the balance covers the fee by {@code 0 >= 0}, the route reaches the book, and
	 * {@code balance_entry_a_membership_takes} (V38) refuses an entry that moves nothing.
	 *
	 * <p><b>This is NOT the {@code if} the payments route already has.</b> There a membership stands
	 * on {@code basis = 'payment'} and the book entry may simply be left out, which is what
	 * {@code PaymentApi} does when there is nothing to spend. Here
	 * {@code membership_basis_says_whether_a_book_entry_is_named} (V38) REQUIRES a
	 * {@code balance} membership to name an entry, so there is no leaving it out: the only answer is
	 * not to let him in.
	 *
	 * <p><b>The price is moved over the ROWS THE PORTAL SHIPS</b> and not over one this file inserted,
	 * so what is measured is the real list going free. <b>And the member is not exempt and his book is
	 * not empty:</b> exempt reaches this same refusal one clause earlier, and a fee of nought is
	 * covered by an empty book just as well as by a full one, so either of those would leave the
	 * outcome satisfied by two things at once.
	 *
	 * <p><b>Whether a price of nothing should be allowed at all is NOT decided here</b>, exactly as it
	 * was not decided for a referral reward of nothing: the route declines, the price list keeps its
	 * nought.
	 */
	@Test
	void aseasonThePriceListMakesFreeIsRefusedRatherThanBreakingTheBook() throws Exception {
		db.sql("update price_row set eur = 0, rsd = 0 where kind = 'period'").update();

		long him = idOf(SHORT_BY_SIX_HUNDRED);

		assertThat(bookOf(him))
				.as("his book is empty, so the assertion below about an untouched balance would be vacuous")
				.isEqualByComparingTo("3600.00");

		MockHttpServletResponse refused = activate(EMAIL.get(SHORT_BY_SIX_HUNDRED));

		assertThat(refused.getStatus())
				.as("a membership worth nothing reached the book, which answers 500 rather than 409")
				.isEqualTo(409);

		assertThat(bodyOf(refused).path("reason").asString())
				.isEqualTo(MyMembershipWriteApi.HE_OWES_NOTHING);

		assertThat(membershipOf(him))
				.as("he was let in on a fee of nothing")
				.isEqualTo("not a member");

		assertThat(entriesAgainst(him))
				.as("an entry that moves nothing was written into the book")
				.isZero();

		assertThat(bookOf(him))
				.as("a season that costs nothing cost him his balance")
				.isEqualByComparingTo("3600.00");
	}

	/**
	 * A BALANCE THAT IS EXACTLY THE FEE LETS HIM IN, WHICH IS THE BOUNDARY THE OWNER DREW.
	 *
	 * <p><b>Owner, 26.09.2026:</b> „Balans <b>veci ili jednak</b> clanarini: QR koda nema, clanstvo
	 * se aktivira iz balansa." Seven members brought in is 4.200 dinars and the early period costs
	 * 4.200, so this member owes exactly nothing - and asking him to transfer nothing is the shape
	 * the owner refused when he refused the symbolic code.
	 *
	 * <p><b>This case exists because a mutation found it missing.</b> Narrowing „greater or equal" to
	 * „greater" passed every other case in this file, because everybody else here holds EIGHT
	 * referrals and at eight the two readings agree. The boundary was measured in the domain and
	 * nowhere at the route that acts on it, which is the one place a member is let in without paying.
	 *
	 * <p>And his book ends at nothing, not below it: what the membership takes is the fee, and the
	 * fee is all he had.
	 */
	@Test
	void abalanceThatIsExactlyTheFeeLetsHimIn() throws Exception {
		MockHttpServletResponse answer = activate(EMAIL.get(EXACTLY_ENOUGH));

		assertThat(answer.getStatus())
				.as("a balance equal to the fee was treated as short, so the boundary moved")
				.isEqualTo(201);

		assertThat(bodyOf(answer).path("fromTheBalance").path("amount").asDouble()).isEqualTo(4200.0);

		assertThat(membershipOf(idOf(EXACTLY_ENOUGH))).startsWith("balance ");

		assertThat(bookOf(idOf(EXACTLY_ENOUGH)))
				.as("the book is not empty, so either less was taken than he owed or more")
				.isEqualByComparingTo("0.00");
	}

	/** And a short balance is sent to the invoice, with nothing written. */
	@Test
	void ashortBalanceIsRefusedAndNothingIsWritten() throws Exception {
		MockHttpServletResponse refused = activate(EMAIL.get(SHORT_BY_SIX_HUNDRED));

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(bodyOf(refused).path("reason").asString()).isEqualTo(MyMembershipWriteApi.NOT_ENOUGH);

		assertThat(bookOf(idOf(SHORT_BY_SIX_HUNDRED))).isEqualByComparingTo("3600.00");
		assertThat(membershipOf(idOf(SHORT_BY_SIX_HUNDRED))).isEqualTo("not a member");
	}

	/**
	 * BEING LET IN ON THE BALANCE IS WHAT HIS OWN SCREEN IS TOLD HIS BASIS IS, for the season on sale.
	 *
	 * <p>Until V62 this case required the per-person column {@code competitor.membership_basis} to
	 * still say {@code payment} after he was let in, because V7's rule knew no {@code balance}, and
	 * {@code /api/me} answered him that per-person word. The owner's decision of 18.10.2026 (PDL P8,
	 * „Osnov clanstva ima jedan dom") made the season's row the one home, so what is asked now is the
	 * other end: the row this door writes is the basis his own record answers, with its season.
	 */
	@Test
	void beingLetInOnTheBalanceIsTheBasisHisOwnRecordAnswers() throws Exception {
		JsonNode before = new ObjectMapper().readTree(http.perform(get("/api/me")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(FIRST_TIMER).secret())))
				.andReturn().getResponse().getContentAsString()).path("member");
		assertThat(before.has("membershipBasis"))
				.as("he already holds a basis for the season on sale, so the answer below need not"
						+ " have come from the row this door writes")
				.isFalse();

		assertThat(activate(FIRST_TIMER).getStatus()).isEqualTo(201);

		assertThat(membershipOf(theFirstTimer)).startsWith("balance ");

		JsonNode after = new ObjectMapper().readTree(http.perform(get("/api/me")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(FIRST_TIMER).secret())))
				.andReturn().getResponse().getContentAsString()).path("member");
		assertThat(after.path("membershipBasis").asString())
				.as("he was let in on his balance and his own record does not say so")
				.isEqualTo("balance");
		assertThat(after.path("membershipSeason").asInt()).isEqualTo(THE_SEASON_ON_SALE);
	}

	/**
	 * WHAT THE INVOICE SAYS IS WHAT THE ACTIVATION SPENDS.
	 *
	 * <p>{@link MembershipInvoice} exists so these two cannot be two numbers, and this is the case
	 * that holds it: the member is shown what his balance would cover, then he is let in, and the
	 * line in the book is compared with the number he was shown.
	 */
	@Test
	void whatTheInvoiceSaysIsWhatTheActivationSpends() throws Exception {
		JsonNode shown = invoice(FIRST_TIMER);

		assertThat(shown.path("coveredByTheBalance").asBoolean()).isTrue();

		assertThat(activate(FIRST_TIMER).getStatus()).isEqualTo(201);

		assertThat(db.sql("select -amount from balance_entry where competitor_id = ? and reason ="
						+ " 'membership'").param(theFirstTimer).query(BigDecimal.class).single())
				.isEqualByComparingTo(shown.path("fromTheBalance").path("amount").decimalValue());
	}

	/**
	 * AND IT IS HIS OWN BALANCE THAT IS SPENT AND NOBODY ELSE'S.
	 *
	 * <p>Five members hold a book here and four of them hold the same amount, which is why this case
	 * asserts the OTHER man's book is unchanged rather than only that a number came out right: a
	 * route reading the wrong row would answer 4.200 either way, and the only thing that separates
	 * the two is whose line the book gained.
	 */
	@Test
	void itIsHisOwnBookThatIsSpentAndNobodyElses() throws Exception {
		BigDecimal anotherMansBook = bookOf(idOf(COMING_BACK));

		assertThat(activate(FIRST_TIMER).getStatus()).isEqualTo(201);

		assertThat(entriesAgainst(theFirstTimer)).isOne();
		assertThat(entriesAgainst(idOf(COMING_BACK)))
				.as("somebody else's balance paid for this membership")
				.isZero();
		assertThat(bookOf(idOf(COMING_BACK))).isEqualByComparingTo(anotherMansBook);
	}

	/**
	 * AND WHOEVER BROUGHT HIM IN IS PAID, because activation is activation whichever door it came
	 * through.
	 *
	 * <p>PDL: „Iznos leže na balans automatski, u trenutku kad se novom članu aktivira članarina."
	 * Nothing in any decision makes the reward depend on how the newcomer's season was paid for, and
	 * {@link PaymentApi} pays it on the other road for the same reason.
	 */
	@Test
	void whoeverBroughtHimInIsPaidWhenHeLetsHimselfIn() throws Exception {
		long referrer = idOf(THE_MAN_WHO_BROUGHT_HIM_IN);
		BigDecimal before = bookOf(referrer);

		assertThat(activate(FIRST_TIMER).getStatus()).isEqualTo(201);

		assertThat(bookOf(referrer))
				.as("the man who brought him in was not paid for an activation out of a balance")
				.isEqualByComparingTo(before.add(new BigDecimal("600")));

		assertThat(db.sql("select count(*) from balance_entry where competitor_id = ? and reason ="
						+ " 'referral' and referred_competitor_id = ?")
						.params(referrer, theFirstTimer).query(Long.class).single())
				.isOne();
	}

	/** And a member nobody brought in earns nobody anything, which is most of them. */
	@Test
	void amemberNobodyBroughtInEarnsNobodyAnything() throws Exception {
		long entriesBefore = db.sql("select count(*) from balance_entry where reason = 'referral'")
				.query(Long.class).single();

		assertThat(activate(EMAIL.get(COMING_BACK)).getStatus()).isEqualTo(201);

		assertThat(db.sql("select count(*) from balance_entry where reason = 'referral'")
						.query(Long.class).single())
				.isEqualTo(entriesBefore);
	}

	/* ------------------------------------------------------------------------------------
	   WHAT HE SAW AGAINST WHAT WOULD COME OFF HIS BOOK (owner, 23.12.2026)
	   ------------------------------------------------------------------------------------ */

	private void theEarlyPeriodCosts(String dinars) {
		db.sql("update price_row set rsd = ?::numeric where key = 'early'").param(dinars).update();
	}

	/** Refused with this reason, not a member, and the book as it was. */
	private JsonNode refusedAndNothingWasTaken(String email, String body, int status, String reason, String book)
			throws Exception {

		long him = db.sql("select competitor_id from account where email = ?").param(email).query(Long.class)
				.single();
		String numberBefore = numberOf(him);

		MockHttpServletResponse refused = activate(email, body);

		assertThat(refused.getStatus()).as(refused.getContentAsString()).isEqualTo(status);

		JsonNode said = bodyOf(refused);
		assertThat(said.path("reason").asString()).isEqualTo(reason);
		assertThat(membershipOf(him)).as("he was let in on an amount he did not see").isEqualTo("not a member");
		assertThat(entriesAgainst(him)).as("a line was written into his book").isZero();
		assertThat(bookOf(him)).isEqualByComparingTo(book);
		assertThat(numberOf(him)).as("a number was spent on a refusal").isEqualTo(numberBefore);

		return said;
	}

	private String numberOf(long competitor) {
		return db.sql("select coalesce(member_number, 'none') from competitor where id = ?").param(competitor)
				.query(String.class).single();
	}

	private static void now(JsonNode said, String amount, String currency) {
		assertThat(said.path("now").path("amount").decimalValue()).isEqualByComparingTo(amount);
		assertThat(said.path("now").path("currency").asString()).isEqualTo(currency);
	}

	/**
	 * THE FEE WENT UP, OR DOWN, BETWEEN THE LOOK AND THE PRESS: nothing is taken and the answer says what would be
	 * now; and the same press with that amount lets him in. His 4.800 covers every figure here, so no refusal is the
	 * balance talking, and none of the figures is his balance.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"4700", "3900", "4200.01"})
	void aFeeThatMovedTakesNothingAndTheNextPressTakesTheNewOne(String moved) throws Exception {
		theEarlyPeriodCosts(moved);

		now(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "RSD"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "4800"), moved, "RSD");

		assertThat(activate(FIRST_TIMER, TheFeeHeSaw.body(moved, "RSD")).getStatus()).isEqualTo(201);
		assertThat(bookOf(theFirstTimer)).isEqualByComparingTo(new BigDecimal("4800").subtract(new BigDecimal(moved)));
	}

	/** AND WHERE IT MOVES AGAIN BEFORE HE PRESSES AGAIN, he is refused again, with the amount that stands by then. */
	@Test
	void aFeeThatMovedTwiceIsRefusedTwice() throws Exception {
		theEarlyPeriodCosts("4500");
		now(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "RSD"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "4800"), "4500", "RSD");

		theEarlyPeriodCosts("4600");
		now(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4500", "RSD"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "4800"), "4600", "RSD");
	}

	/** THE SAME AMOUNT WRITTEN ANOTHER WAY IS THE SAME AMOUNT. */
	@ParameterizedTest
	@ValueSource(strings = {"4200", "4200.0", "4200.00", "4.2E3"})
	void theSameFeeWrittenAnotherWayLetsHimIn(String written) throws Exception {
		assertThat(activate(FIRST_TIMER, TheFeeHeSaw.body(written, "RSD")).getStatus()).isEqualTo(201);
		assertThat(bookOf(theFirstTimer)).isEqualByComparingTo("600");
	}

	/** A REQUEST THAT DOES NOT SAY WHAT HE SAW TAKES NOTHING: a screen loaded before 23.12.2026 sends the first of these. */
	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"seen\": null}", "{\"seen\": {}}", "{\"seen\": {\"amount\": 4200}}",
			"{\"seen\": {\"currency\": \"RSD\"}}"})
	void aRequestThatDoesNotSayWhatHeSawTakesNothing(String body) throws Exception {
		assertThat(refusedAndNothingWasTaken(FIRST_TIMER, body, 400, MyMembershipWriteApi.THE_FORM_IS_NOT_COMPLETE,
				"4800").has("now")).isFalse();
	}

	/** And a body that cannot be read, or none, is no agreement either, and it is answered in the same words. */
	@ParameterizedTest
	@ValueSource(strings = {"", "null", "{\"seen\": {\"amount\": 4200, \"currency\": \"USD\"}}",
			"{\"seen\": {\"amount\": \"four\", \"currency\": \"RSD\"}}"})
	void aBodyThatCannotBeReadTakesNothing(String body) throws Exception {
		refusedAndNothingWasTaken(FIRST_TIMER, body, 400, MyMembershipWriteApi.THE_FORM_IS_NOT_COMPLETE, "4800");
	}

	/** THE FIGURE IS RIGHT AND THE MONEY IS NOT: compared by the figure alone, he would be let in. */
	@Test
	void theRightFigureInAnotherMoneyIsAnotherAmount() throws Exception {
		now(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "EUR"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "4800"), "4200", "RSD");
	}

	/**
	 * HE MOVED ABROAD WITH THE PAGE OPEN. His 4.800 dinars become 40 euro and the fee 35, so the press with the
	 * dinars he saw is refused, and the one with the euro takes 35: the fee and not the 38 a transfer from abroad
	 * costs, because nothing is transferred.
	 */
	@Test
	void aMemberWhoMovedAbroadIsAskedAboutTheEuro() throws Exception {
		long abroad = db.sql("select geonames_id from place where rank = 1").query(Long.class).single();
		assertThat(http.perform(put("/api/me").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(FIRST_TIMER).secret()))
						.contentType(MediaType.APPLICATION_JSON).content("{\"placeId\": " + abroad + "}"))
				.andReturn().getResponse().getStatus()).isEqualTo(200);

		now(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "RSD"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "0"), "35", "EUR");

		assertThat(activate(FIRST_TIMER, TheFeeHeSaw.body("35", "EUR")).getStatus()).isEqualTo(201);
		assertThat(db.sql("select sum(amount) from balance_entry where competitor_id = ? and currency = 'EUR'")
				.param(theFirstTimer).query(BigDecimal.class).single()).isEqualByComparingTo("5");
	}

	/** A JUNIOR IS ASKED ABOUT THE JUNIOR FEE, 2.400, and the price of the period is not his. */
	@Test
	void aJuniorIsAskedAboutTheJuniorFee() throws Exception {
		db.sql("update competitor set birth_date = date '2014-05-05' where id = ?").param(theFirstTimer).update();

		now(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "RSD"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "4800"), "2400", "RSD");

		assertThat(activate(FIRST_TIMER, TheFeeHeSaw.body("2400", "RSD")).getStatus()).isEqualTo(201);
		assertThat(bookOf(theFirstTimer)).isEqualByComparingTo("2400");
	}

	/**
	 * WHAT HE IS ASKED ABOUT IS THE FEE AND NOT WHAT HIS SLIP PROMISED. His invoice was first read with 3.600 on the
	 * book, so the slip of the season takes 3.600; one more member brought in makes it 4.200, and the press takes the
	 * whole fee.
	 */
	@Test
	void theFeeIsAskedAboutAndNotThePromiseOfTheSlip() throws Exception {
		String email = EMAIL.get(SHORT_BY_SIX_HUNDRED);
		assertThat(invoice(email).path("fromTheBalance").path("amount").decimalValue()).isEqualByComparingTo("3600");
		brought(idOf(SHORT_BY_SIX_HUNDRED), 1);

		JsonNode shown = invoice(email);
		assertThat(shown.path("fromTheBalance").path("amount").decimalValue()).isEqualByComparingTo("3600");
		assertThat(shown.path("fee").path("amount").decimalValue()).isEqualByComparingTo("4200");

		now(refusedAndNothingWasTaken(email, TheFeeHeSaw.body("3600", "RSD"), 409,
				MyMembershipWriteApi.THE_FEE_HAS_MOVED, "4200"), "4200", "RSD");
		assertThat(activate(email, TheFeeHeSaw.body("4200", "RSD")).getStatus()).isEqualTo(201);
	}

	/** THE BALANCE MOVED AND STILL COVERS THE SAME FEE: what comes off is what he saw, so he is let in. */
	@Test
	void aBalanceThatMovedAndStillCoversTheFeeLetsHimIn() throws Exception {
		db.sql("delete from balance_entry where id = (select min(id) from balance_entry where competitor_id = ?)")
				.param(theFirstTimer).update();
		assertThat(bookOf(theFirstTimer)).isEqualByComparingTo("4200");

		assertThat(activate(FIRST_TIMER).getStatus()).isEqualTo(201);
	}

	/** AND ONE THAT NO LONGER COVERS IT IS TOLD THAT, whether the book fell or the price rose over it, and never that
	 *  the fee moved: there is no amount left to agree to. */
	@Test
	void aBalanceThatNoLongerCoversTheFeeIsSaidFirst() throws Exception {
		theEarlyPeriodCosts("5000");
		assertThat(refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "RSD"), 409,
				MyMembershipWriteApi.NOT_ENOUGH, "4800").has("now")).isFalse();

		theEarlyPeriodCosts("4200");
		db.sql("delete from balance_entry where competitor_id = ? and id in (select id from balance_entry"
						+ " where competitor_id = ? order by id limit 2)")
				.params(theFirstTimer, theFirstTimer).update();
		refusedAndNothingWasTaken(FIRST_TIMER, TheFeeHeSaw.body("4200", "RSD"), 409,
				MyMembershipWriteApi.NOT_ENOUGH, "3600");
	}

	/** AND THE TWO WHO OWE NOTHING ARE TOLD THAT, whatever amount they send. */
	@Test
	void whoHoldsTheSeasonOrOwesNothingIsNotAskedAboutAnAmount() throws Exception {
		assertThat(bodyOf(activate(EMAIL.get(ALREADY_IN_FOR_THIS_SEASON), "{}")).path("reason").asString())
				.isEqualTo(MyMembershipWriteApi.ALREADY_A_MEMBER);
		assertThat(bodyOf(activate(EMAIL.get(FREED_OF_THE_FEE), TheFeeHeSaw.body("1", "RSD"))).path("reason")
				.asString()).isEqualTo(MyMembershipWriteApi.HE_OWES_NOTHING);
	}
}
