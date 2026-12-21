package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.statement.ASyntheticStatement;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * {@link ABeginnersCategoryAMembershipMoves}: a membership written or cancelled closes the beginners'
 * category for the season after it, or opens it again, and the member is told in his inbox, on every
 * road that writes or cancels a season.
 *
 * <p><b>THE ROADS</b> are every route that inserts or deletes a row of {@code membership}, found by
 * asking the code for every such statement and the route above it: the payments screen
 * ({@code POST /api/payments}), a payment on the member's row ({@code POST
 * /api/members/{n}/payment}), an exemption and a balance from the payments screen ({@code POST
 * /api/memberships}), the member's own activation ({@code POST /api/me/membership}) and the
 * cancellation on his row ({@code DELETE /api/members/{n}/membership}), and since 25.10.2026 a bank
 * statement, which since 19.12.2026 books its reliable line through „Potvrdi sve pouzdane (N)” ({@code POST
 * /api/statements/lines/confirm-reliable}). The change of basis
 * ({@code PUT} on the same address) deletes and writes the row in one go and is held to saying
 * nothing.
 *
 * <p><b>THE SETUP SEPARATES EVERY SECOND SOURCE OF ONE VALUE:</b>
 * <ul>
 * <li><b>the season of the membership and the season of the category are two numbers</b>: the cases
 * stand in September 2027, where the membership is 2027's and the category 2028's, and in September
 * 2028, where they are 2028 and 2029, and the line is required to name each in its place;</li>
 * <li><b>above and below the threshold</b>: a member with 12,50 in 2027 and one with 11,99, written by
 * the same road;</li>
 * <li><b>the wish</b>: a member who ticked the beginners' category and one who did not, both told;</li>
 * <li><b>the recipient</b>: the member written, never a second member with the very same runs whom
 * nobody wrote, never a third with nothing, and never the whole league;</li>
 * <li><b>a run before the league</b>: fifty points in 2026, which count for nobody;</li>
 * <li><b>an earlier season that already closed it</b>: then the membership moves nothing;</li>
 * <li><b>the season on sale after 15 October</b>, which has no runs, so writing it moves nothing.</li>
 * </ul>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class ABeginnersCategoryAMembershipMovesTest {

	/** 2027 on sale and run: the membership is 2027's and the category it can close is 2028's. */
	private static final Instant SEPTEMBER_2027 = Instant.parse("2027-09-10T09:00:00Z");

	/** The first instant the screen asks about 2028, which is what the line said closed or opened. */
	private static final Instant THE_FIFTEENTH = Instant.parse("2027-11-21T09:00:00Z");

	/** 2028 on sale while 2027 is run: a membership of a season with no runs. */
	private static final Instant AFTER_THE_FIFTEENTH = Instant.parse("2027-11-26T09:00:00Z");

	/** 2028 on sale and run, with 2027 behind it. */
	private static final Instant SEPTEMBER_2028 = Instant.parse("2028-09-10T09:00:00Z");

	private static final String THE_SUPERADMIN = "superadmin-pocetnicka@primer.rs";

	private static final String THE_LEAGUE = "Balkanska trkačka liga";

	private static final String CLOSED = "Početnička kategorija ti je zatvorena";

	private static final String CLOSED_2027 = "Početnička kategorija ti je zatvorena za sezonu 2028,"
			+ " jer si u sezoni 2027 prešao prag od 12 bodova.\n\nBalkanska trkačka liga";


	private static final String A_TOWN_ABROAD = "(select id from place where rank = 1)";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender,"
			+ " birth_date, place_id, city, country_id, first_season,"
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	/** Ticked the beginners' category, 12,50 in 2027, no membership of it. */
	private static final String TICKED = "000101";

	/** The same runs, never ticked it. */
	private static final String NOT_TICKED = "000102";

	/** 11,99 in 2027, no membership of it. */
	private static final String JUST_UNDER = "000103";

	/** The very runs {@link #TICKED} has, and nobody writes his season. */
	private static final String THE_TWIN = "000104";

	/** Nothing at all. */
	private static final String A_THIRD = "000105";

	/** Holds 2027 on a payment, 12,50 in it. */
	private static final String HELD_ON_A_PAYMENT = "000106";

	/** Holds 2027 free of the fee, 12,50 in it. */
	private static final String HELD_FREE = "000107";

	/** Holds 2027 on a payment, 11,99 in it. */
	private static final String HELD_JUST_UNDER = "000108";

	/** Holds 2027 with 12,50 in it, and has 12,50 in 2028 as well: 2027 already closed it. */
	private static final String CLOSED_BEFORE = "000109";

	/** Holds 2027 with 5,00 in it, and has 12,50 in 2028. */
	private static final String CLOSED_BY_2028 = "000110";

	/** Exactly 12,00 in 2027, over two runs, no membership of it. */
	private static final String AT_THE_LINE = "000111";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private AClockTheCaseMoves clock;

	private final Map<String, String> cookies = new HashMap<>();

	private int issued;

	@Autowired
	private PriceRows priceRows;

	private int statements;

	/** The same shape {@code MemberMembershipApiTest} uses, and it reports UTC for the same reason. */
	static final class AClockTheCaseMoves extends Clock {

		private Instant now;

		private AClockTheCaseMoves(Instant now) {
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
			return new AClockTheCaseMoves(SEPTEMBER_2027);
		}
	}

	/** Every road that writes a season for a member, each the way its screen sends it. */
	enum Road {
		THE_PAYMENTS_SCREEN, A_PAYMENT_ON_HIS_ROW, FREE_OF_THE_FEE, FROM_HIS_BALANCE, HIS_OWN_ACTIVATION,
		/** The exemption granted on his row, where no season on sale stood (20.10.2026). */
		AN_EXEMPTION_ON_HIS_ROW,
		/** A bank statement whose reference names him with exactly the expected amount (PDL 24.10.2026). */
		A_BANK_STATEMENT
	}

	@BeforeEach
	void membersRunsAndTheSuperadmin() {
		clock.moveTo(SEPTEMBER_2027);

		for (String number : List.of(TICKED, NOT_TICKED, JUST_UNDER, THE_TWIN, A_THIRD, HELD_ON_A_PAYMENT,
				HELD_FREE, HELD_JUST_UNDER, CLOSED_BEFORE, CLOSED_BY_2028, AT_THE_LINE)) {
			long id = competitor(number, !NOT_TICKED.equals(number));

			account(number + "@primer.rs", "competitor", id);

			/* ENOUGH IN HIS BOOK FOR ANY FEE, so the balance and his own activation can spend it. */
			db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
							+ " recorded_by_name) values (?, 100.00, 'EUR', 'overpayment', 2027,"
							+ " timestamptz '2027-01-10 10:00:00+00', 'Blagajnik Probni')")
					.param(id).update();
		}

		account(THE_SUPERADMIN, "superadmin", null);

		aRace("pre-lige", "2026-05-10");
		aRace("prolece-2027", "2027-05-10");
		aRace("leto-2027", "2027-06-12");
		aRace("prolece-2028", "2028-05-10");

		/* TWO RUNS AND NOT ONE, so no single run is the threshold, and fifty points before the league. */
		for (String number : List.of(TICKED, NOT_TICKED, THE_TWIN, HELD_ON_A_PAYMENT, HELD_FREE, CLOSED_BEFORE)) {
			aRun(number, "pre-lige", "50.00");
			aRun(number, "prolece-2027", "7.00");
			aRun(number, "leto-2027", "5.50");
		}

		aRun(JUST_UNDER, "prolece-2027", "11.99");
		aRun(HELD_JUST_UNDER, "prolece-2027", "11.99");
		aRun(CLOSED_BY_2028, "prolece-2027", "5.00");
		aRun(AT_THE_LINE, "prolece-2027", "7.00");
		aRun(AT_THE_LINE, "leto-2027", "5.00");
		aRun(CLOSED_BEFORE, "prolece-2028", "12.50");
		aRun(CLOSED_BY_2028, "prolece-2028", "12.50");

		HeldOn.season(db, idOf(HELD_ON_A_PAYMENT), 2027, "payment");
		HeldOn.season(db, idOf(HELD_FREE), 2027, "feeExempt");
		HeldOn.season(db, idOf(HELD_JUST_UNDER), 2027, "payment");
		HeldOn.season(db, idOf(CLOSED_BEFORE), 2027, "feeExempt");
		HeldOn.season(db, idOf(CLOSED_BY_2028), 2027, "feeExempt");
	}

	/* ------------------------------------------------------------------------------------
	   A SEASON WRITTEN
	   ------------------------------------------------------------------------------------ */

	/**
	 * A MEMBERSHIP OF 2027 WRITTEN OVER 12,50 OF 2027 CLOSES 2028, AND HE IS TOLD, on every road, ticked
	 * or not; the member below the threshold, written by the same road, is told nothing, and so is the
	 * member with the very same runs whom nobody wrote, a third member, and the league.
	 */
	@ParameterizedTest
	@EnumSource(Road.class)
	void aSeasonWrittenOverTheThresholdClosesTheNextOneAndHeIsTold(Road road) throws Exception {
		/* ONE AT A TIME AND READ BACK BETWEEN THEM: the two who are told get the same words, so with both
		   written before anything is read, a line sent to the other one would read exactly the same. */
		assertThat(written(road, TICKED).getStatus()).isIn(200, 201);

		assertThat(linesTo(TICKED)).containsExactly(CLOSED + "|" + CLOSED_2027);
		assertThat(linesTo(NOT_TICKED)).isEmpty();

		assertThat(written(road, NOT_TICKED).getStatus()).isIn(200, 201);
		assertThat(written(road, JUST_UNDER).getStatus()).isIn(200, 201);

		assertThat(linesTo(TICKED)).containsExactly(CLOSED + "|" + CLOSED_2027);
		assertThat(linesTo(NOT_TICKED)).containsExactly(CLOSED + "|" + CLOSED_2027);
		assertThat(linesTo(JUST_UNDER)).isEmpty();
		assertThat(linesTo(THE_TWIN)).isEmpty();
		assertThat(linesTo(A_THIRD)).isEmpty();
		assertThat(linesToEverybody()).isZero();
		assertThat(sendersOfTheLines()).containsOnly(THE_LEAGUE);
	}

	/**
	 * THE SEASON WRITTEN IS 2028 AND THE CATEGORY 2029, a year on: two numbers that are neither the year
	 * the first case names, and one apart, so a line about the wrong season reads differently. And the
	 * member whose 2027 already closed it is told nothing, because nothing moved.
	 */
	@Test
	void aYearOnTheLineNamesThatYearsSeasonsAndAnEarlierClosureMovesNothing() throws Exception {
		clock.moveTo(SEPTEMBER_2028);

		assertThat(written(Road.FREE_OF_THE_FEE, CLOSED_BY_2028).getStatus()).isEqualTo(201);
		assertThat(written(Road.FREE_OF_THE_FEE, CLOSED_BEFORE).getStatus()).isEqualTo(201);

		assertThat(linesTo(CLOSED_BY_2028)).containsExactly(CLOSED + "|"
				+ "Početnička kategorija ti je zatvorena za sezonu 2029, jer si u sezoni 2028 prešao prag od"
				+ " 12 bodova.\n\nBalkanska trkačka liga");
		assertThat(linesTo(CLOSED_BEFORE)).isEmpty();
	}

	/**
	 * AFTER 15 OCTOBER THE SEASON ON SALE IS 2028, WHICH HAS NO RUNS, so writing it moves nothing and he
	 * is told nothing, though 2027 holds 12,50 of his: 2027 counts only where he holds 2027.
	 */
	@ParameterizedTest
	@EnumSource(Road.class)
	void aSeasonWithNoRunsYetMovesNothing(Road road) throws Exception {
		clock.moveTo(AFTER_THE_FIFTEENTH);

		assertThat(written(road, TICKED).getStatus()).isIn(200, 201);
		assertThat(seasonsOf(TICKED)).containsExactly(2028);
		assertThat(linesTo(TICKED)).isEmpty();
	}

	/**
	 * WHAT THE LINE SAID IS WHAT THE SCREEN SAYS FROM 15 OCTOBER, and these are the two homes of the
	 * right: this class asks it for the season after the membership's, {@code TheChoiceAsItStands} for
	 * the season on sale, and from 15 October those are one season. The member written is refused the
	 * category for 2028 and the twin nobody wrote is not. A season cancelled as „Greška u evidenciji” opens it
	 * again on the screen and says nothing (owner, 19.12.2026, „vraća, bez poruke”).
	 */
	@Test
	void theScreenFromTheFifteenthSaysWhatTheLineSaid() throws Exception {
		assertThat(written(Road.FREE_OF_THE_FEE, TICKED).getStatus()).isEqualTo(201);
		assertThat(cancelled(HELD_ON_A_PAYMENT, "payment", "recordingError", null).getStatus()).isEqualTo(200);

		assertThat(linesTo(TICKED)).containsExactly(CLOSED + "|" + CLOSED_2027);
		assertThat(linesTo(HELD_ON_A_PAYMENT)).isEmpty();

		clock.moveTo(THE_FIFTEENTH);

		JsonNode ticked = category(TICKED);
		JsonNode reopened = category(HELD_ON_A_PAYMENT);

		assertThat(ticked.get("season").asInt()).isEqualTo(2028);
		assertThat(ticked.get("firstSeasonAllowed").asBoolean()).isFalse();
		assertThat(reopened.get("firstSeasonAllowed").asBoolean()).isTrue();
		assertThat(category(THE_TWIN).get("firstSeasonAllowed").asBoolean()).isTrue();
		assertThat(category(HELD_FREE).get("firstSeasonAllowed").asBoolean()).isFalse();
	}

	/**
	 * EXACTLY TWELVE CLOSES IT, AND THE LINE AND THE SCREEN SAY SO TOGETHER. The threshold is reached at
	 * twelve and not passed above it (PDL P7: a season finished „sa 12 ili vise bodova"), which is the
	 * one value where a comparison written the wrong way round answers differently: 12,00 in 2027, over
	 * two runs so that no single run is it, and no membership of 2027 until the exemption below.
	 */
	@Test
	void exactlyTheThresholdClosesItAndTheScreenFromTheFifteenthAgrees() throws Exception {
		assertThat(written(Road.FREE_OF_THE_FEE, AT_THE_LINE).getStatus()).isEqualTo(201);

		assertThat(linesTo(AT_THE_LINE)).containsExactly(CLOSED + "|" + CLOSED_2027);

		clock.moveTo(THE_FIFTEENTH);

		JsonNode screen = category(AT_THE_LINE);

		assertThat(screen.get("season").asInt()).isEqualTo(2028);
		assertThat(screen.get("firstSeasonAllowed").asBoolean()).isFalse();
	}

	/* ------------------------------------------------------------------------------------
	   A SEASON CANCELLED, AND A BASIS CHANGED
	   ------------------------------------------------------------------------------------ */

	/**
	 * A SEASON CANCELLED OVER THE THRESHOLD OPENS THE NEXT ONE AGAIN ONLY WHEN IT WAS WRITTEN IN ERROR, AND NOBODY IS
	 * TOLD EITHER WAY. The owner, 19.12.2026, chosen between the outcomes put to him, with the recommendation:
	 * „Početnička kategorija se vraća samo kad je članstvo upisano greškom. Storno sa razlogom „Greška u evidenciji”
	 * znači da sezona nikad nije bila članova, pa se početnička za narednu sezonu vraća, bez poruke. Za „Stornirana
	 * uplata”, „Odustajanje” i „Drugi razlog” zatvorena početnička ostaje zatvorena.”
	 *
	 * <p>One member and one season for every reason, 12,50 in 2027 and 2027 held on a payment, so nothing but the
	 * reason tells the rows apart; „Drugi razlog” both ways, because whether its payment is undone is not what moves
	 * the category. Beside him {@link #HELD_FREE}, the very runs and his own 2027, whom nothing touches and who stays
	 * shut, and {@link #THE_TWIN}, the very runs and no season, who stays open: the source of the answer is 2027 and
	 * the subject is 2028, never one season for both. Read on the screen from the fifteenth, where the season on sale
	 * is 2028.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"paymentReversed | -     | false",
			"recordingError  | -     | true",
			"withdrawal      | -     | false",
			"other           | true  | false",
			"other           | false | false"})
	void aSeasonCancelledOverTheThresholdOpensTheNextOneOnlyForAnErrorAndNobodyIsTold(String reason, String undoes,
			boolean opens) throws Exception {
		assertThat(cancelled(HELD_ON_A_PAYMENT, "payment", reason, "-".equals(undoes) ? null : undoes).getStatus())
				.isEqualTo(200);
		assertThat(seasonsOf(HELD_ON_A_PAYMENT)).isEmpty();

		clock.moveTo(THE_FIFTEENTH);

		assertThat(category(HELD_ON_A_PAYMENT).get("season").asInt()).isEqualTo(2028);
		assertThat(category(HELD_ON_A_PAYMENT).get("firstSeasonAllowed").asBoolean())
				.as("the category of 2028 after 2027 was left for %s", reason).isEqualTo(opens);
		assertThat(category(HELD_FREE).get("firstSeasonAllowed").asBoolean()).isFalse();
		assertThat(category(THE_TWIN).get("firstSeasonAllowed").asBoolean()).isTrue();
		assertThat(db.sql("select count(*) from message where subject like 'Početnička kategorija%'")
				.query(Long.class).single()).as("a line about the category was written").isZero();
		assertThat(linesToEverybody()).isZero();
	}

	/**
	 * THE LAST CANCELLATION OF A SEASON IS THE ONE THAT SAYS WHETHER IT WAS HIS. A season left by „Odustajanje”, taken
	 * up again and then cancelled as „Greška u evidenciji” was written in error, so 2028 opens; a season cancelled as
	 * „Greška u evidenciji”, paid again and then left by „Odustajanje” was his, so 2028 stays shut. The same two
	 * reasons in the two orders, so a reading of the first cancellation instead of the last answers both wrong.
	 */
	@ParameterizedTest
	@CsvSource({"withdrawal, recordingError, true", "recordingError, withdrawal, false"})
	void theLastCancellationOfASeasonSaysWhetherItWasHis(String first, String last, boolean opens) throws Exception {
		assertThat(cancelled(HELD_ON_A_PAYMENT, "payment", first, null).getStatus()).isEqualTo(200);
		assertThat(("withdrawal".equals(first)
				? sent(post("/api/members/" + HELD_ON_A_PAYMENT + "/membership"),
						"{\"basis\": \"payment\", \"season\": " + onSale() + "}", THE_SUPERADMIN)
				: written(Road.A_PAYMENT_ON_HIS_ROW, HELD_ON_A_PAYMENT)).getStatus()).isEqualTo(201);
		assertThat(seasonsOf(HELD_ON_A_PAYMENT)).containsExactly(2027);
		assertThat(cancelled(HELD_ON_A_PAYMENT, "payment", last, null).getStatus()).isEqualTo(200);

		clock.moveTo(THE_FIFTEENTH);

		assertThat(category(HELD_ON_A_PAYMENT).get("firstSeasonAllowed").asBoolean())
				.as("2028 after 2027 was cancelled for %s and then for %s", first, last).isEqualTo(opens);
	}

	/**
	 * A CHANGE OF BASIS SAYS NOTHING ABOUT THE CATEGORY, either way, though it deletes the season's row
	 * and writes it again on the way: the season stands before and after. This is the case that fails if
	 * the right is asked where the row is written ({@code BookingAPayment}, {@code GrantingASeason})
	 * instead of on the route.
	 */
	@Test
	void aChangeOfBasisSaysNothingAboutTheCategory() throws Exception {
		assertThat(changed(HELD_ON_A_PAYMENT, "{\"from\": \"payment\", \"to\": \"feeExempt\"}").getStatus())
				.isEqualTo(200);
		assertThat(changed(HELD_FREE,
				"{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 38.00, \"method\": \"paypal\"}")
				.getStatus()).isEqualTo(200);

		assertThat(seasonsOf(HELD_ON_A_PAYMENT)).containsExactly(2027);
		assertThat(seasonsOf(HELD_FREE)).containsExactly(2027);
		assertThat(linesTo(HELD_ON_A_PAYMENT)).isEmpty();
		assertThat(linesTo(HELD_FREE)).isEmpty();
	}

	/* ------------------------------------------------------------------------------------
	   THE FIXTURE
	   ------------------------------------------------------------------------------------ */

	private long competitor(String number, boolean ticked) {
		long id = db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, 'Probni', 'Clan',"
						+ " 'M', date '1990-05-15', " + A_TOWN_ABROAD + ", null, null, 2027, ?, null,"
						+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.params(number, String.format("00aabbccdd%06x", ++issued))
				.query(Long.class).single();

		db.sql("insert into category_wish (competitor_id, season, beginner) values (?, 2027, ?)")
				.params(id, ticked).update();

		return id;
	}

	private void account(String email, String role, Long competitor) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values ('Probni', 'Probic', ?, (select id from role where code = ?), ?)")
				.params(email, role, competitor).update();

		SecretToken session = ASessionOfACase.openForAnyDay(db, email);

		cookies.put(email, session.secret());
	}

	/** One race on its own event, on its day, since a result needs both. */
	private void aRace(String slug, String day) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link) values (?, ?, cast(? as date),"
						+ " (select id from place where rank = 1), null, null, 'race', false, '', '')")
				.params(slug, "Dogadjaj " + slug, day).update();

		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m) values ((select id from btl_event where slug = ?), ?, false,"
						+ " cast(? as date), 'length', 0, 10.00, 0, 0)")
				.params(slug, "Trka " + slug, day).update();
	}

	private void aRun(String number, String slug, String points) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m,"
						+ " seconds, points) select c.id, r.id, r.date, 10.00, 0, 0, 3600, cast(? as numeric)"
						+ " from competitor c, race r where c.member_number = ? and r.name = ?")
				.params(points, number, "Trka " + slug).update();
	}

	private long idOf(String number) {
		return db.sql("select id from competitor where member_number = ?").param(number)
				.query(Long.class).single();
	}

	/* ------------------------------------------------------------------------------------
	   THE ROADS
	   ------------------------------------------------------------------------------------ */

	private MockHttpServletResponse written(Road road, String number) throws Exception {
		long id = idOf(number);

		return switch (road) {
			case THE_PAYMENTS_SCREEN -> sent(post("/api/payments"), "{\"competitorId\": " + id
					+ ", \"received\": 38.00, \"useTheBalance\": false, \"method\": \"paypal\"}", THE_SUPERADMIN);
			case A_PAYMENT_ON_HIS_ROW -> sent(post("/api/members/" + number + "/payment"),
					"{\"received\": 38.00, \"method\": \"paypal\"}", THE_SUPERADMIN);
			case FREE_OF_THE_FEE -> sent(post("/api/memberships"),
					"{\"competitorId\": " + id + ", \"ground\": \"feeExempt\"}", THE_SUPERADMIN);
			case FROM_HIS_BALANCE -> sent(post("/api/memberships"),
					"{\"competitorId\": " + id + ", \"ground\": \"balance\"}", THE_SUPERADMIN);
			case HIS_OWN_ACTIVATION -> sent(post("/api/me/membership"), "{}", number + "@primer.rs");
			case AN_EXEMPTION_ON_HIS_ROW -> sent(post("/api/members/" + number + "/membership"),
					"{\"basis\": \"feeExempt\", \"season\": " + onSale() + "}", THE_SUPERADMIN);
			case A_BANK_STATEMENT -> aStatementPaying(number);
		};
	}

	/**
	 * A STATEMENT THAT BOOKS HIS SEASON BY ITSELF: his reference of the season on sale and exactly the
	 * amount the label expects of him. A statement pays into the dinar account, so he is moved to Serbia
	 * first; nothing else this file measures reads his country. And the statement is required to have
	 * booked him, so a case below that says „nothing moved" cannot pass on a statement that booked nothing.
	 */
	private MockHttpServletResponse aStatementPaying(String number) throws Exception {
		db.sql("update competitor set place_id = (select id from place where country_id ="
						+ " (select id from country where code = 'RS') order by rank limit 1) where member_number = ?")
				.param(number).update();

		int season = SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock));
		BigDecimal expected = MembershipPrice.on(priceRows.all(),
				LocalDate.ofInstant(clock.instant(), SeasonClock.ZONE), 1990, season, Currency.RSD)
				.expected();

		statements++;

		byte[] statement = ASyntheticStatement.number(statements)
				.credit("PROBNI CLAN", expected.toPlainString(), season + number,
						String.format("59%014d (19%014d-1)", statements, statements))
				.bytes();

		MockHttpServletResponse answer = http.perform(multipart("/api/statements")
						.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", statement))
						.with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookies.get(THE_SUPERADMIN))))
				.andReturn().getResponse();

		/* THE STATEMENT BOOKS NOTHING (owner, 19.12.2026); its reliable line is booked by „Potvrdi sve pouzdane (N)”. */
		long line = mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).get("lines").get(0).get("id")
				.asLong();
		MockHttpServletResponse confirmed = sent(post("/api/statements/lines/confirm-reliable"),
				"{\"lines\": [" + line + "]}", THE_SUPERADMIN);

		assertThat(mapper.readTree(confirmed.getContentAsString(StandardCharsets.UTF_8)).get(0).get("outcome").asString())
				.as("the group booked his reliable line").isEqualTo("booked");

		return confirmed;
	}

	/** A deactivation of the season on sale, with its reason and, for „Drugi razlog”, whether the payment goes. */
	private MockHttpServletResponse cancelled(String number, String basis, String reason, String undoes)
			throws Exception {
		return sent(delete("/api/members/" + number + "/membership"),
				"{\"basis\": \"" + basis + "\", \"season\": " + onSale() + ", \"reason\": \"" + reason + "\""
						+ ("other".equals(reason) ? ", \"note\": \"zato\"" : "")
						+ (undoes == null ? "" : ", \"undoesThePayment\": " + undoes) + "}", THE_SUPERADMIN);
	}

	/** The box of the row's season on sale, the one the screen sends at this case's clock. */
	private int onSale() {
		return SeasonClock.seasonBeingPaidFor(clock.instant().atZone(SeasonClock.ZONE));
	}

	private MockHttpServletResponse changed(String number, String json) throws Exception {
		return sent(put("/api/members/" + number + "/membership"), json, THE_SUPERADMIN);
	}

	private MockHttpServletResponse sent(MockHttpServletRequestBuilder asks, String json, String email)
			throws Exception {
		return http.perform(asks.with(csrf()).contentType(MediaType.APPLICATION_JSON).content(json)
						.cookie(new Cookie(SessionCookie.NAME, cookies.get(email))))
				.andReturn().getResponse();
	}

	private JsonNode category(String number) throws Exception {
		return mapper.readTree(http.perform(get("/api/me/category")
						.cookie(new Cookie(SessionCookie.NAME, cookies.get(number + "@primer.rs"))))
				.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
	}

	/* ------------------------------------------------------------------------------------
	   WHAT IS READ BACK
	   ------------------------------------------------------------------------------------ */

	/** Every line about the beginners' category addressed to him, subject and body. */
	private List<String> linesTo(String number) {
		return db.sql("select subject || '|' || body from message where to_id = ?"
						+ " and subject like 'Početnička kategorija%' order by id")
				.param(idOf(number)).query(String.class).list();
	}

	private long linesToEverybody() {
		return db.sql("select count(*) from message where to_id is null").query(Long.class).single();
	}

	private List<String> sendersOfTheLines() {
		return db.sql("select from_name from message where subject like 'Početnička kategorija%'")
				.query(String.class).list();
	}

	private List<Integer> seasonsOf(String number) {
		return db.sql("select season from membership where competitor_id = ? order by season")
				.param(idOf(number)).query(Integer.class).list();
	}

	/**
	 * THE SAME LINE FOR A WOMAN (owner, 21.11.2026: „po polu primaoca"): the member of the case above is a man
	 * and here the row says a woman, so a line that says „prešao" to everybody, or reads the sex of anybody
	 * but the one it is addressed to, fails on one of the two.
	 */
	@Test
	void aWomanWhoseSeasonClosedTheNextOneIsToldInTheFeminine() throws Exception {
		clock.moveTo(SEPTEMBER_2028);
		db.sql("update competitor set gender = 'F' where member_number = ?").param(CLOSED_BY_2028).update();

		assertThat(written(Road.FREE_OF_THE_FEE, CLOSED_BY_2028).getStatus()).isEqualTo(201);

		assertThat(linesTo(CLOSED_BY_2028)).containsExactly(CLOSED + "|"
				+ "Početnička kategorija ti je zatvorena za sezonu 2029, jer si u sezoni 2028 prešla prag od"
				+ " 12 bodova.\n\nBalkanska trkačka liga");
	}
}
