package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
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

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * A LINE OF A STATEMENT THAT NAMED A DELETED MAN IS NEVER RELIABLE FOR A NAMESAKE (review of e31b5ab2f, S1), nor one a
 * person had unbound from him, whatever it named when he went (review of ffe41a407, S1): the five roads it was measured
 * on, over each of the three ways a member is deleted, and the same property over random runs of everything that moves a
 * line.
 *
 * <p>A group confirmation books money, so what is asserted is what it does: the line is answered {@code notReliable}
 * and booked to nobody, while a person may still confirm it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class AStatementLineOfADeletedManIsNeverReliableTest {

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final String MODERATOR = "izvod-imenjaci-moderator@primer.rs";

	private static final String NAME = "PROBNI IMENJAK";

	private static final String OTHER_NAME = "OGLEDNI DRUGAR";

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock theTwentySixthOfNovember() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}

	/** The three ways a member goes: the administration's route, „Obriši nalog” and the twelve months, the five years. */
	enum Gone {
		BY_THE_ADMINISTRATION, BY_TAKE_AWAY, WITHOUT_A_WORD
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private CompetitorWriteApi members;

	private String cookie;

	private int issued;

	private int lines;

	@BeforeEach
	void aCashierAndAStatement() {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Blagajnik', 'Imenjaka', ?, (select id from role where code = 'moderator'), now())")
				.param(MODERATOR).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(MODERATOR, CompetitorApi.OVER_THE_MEMBERS).update();
		cookie = ASessionOfACase.openFor(db, MODERATOR, NOW).secret();
		db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name) values"
				+ " ('105-0000000003284-71', 9433, date '2027-11-16', now(), 'Probni')").update();
	}

	/**
	 * BOOKED WHEN HE GOES: the line names two namesakes, a person books it onto a third man, one namesake is deleted,
	 * and the booking is cancelled, which gives the line back.
	 */
	@ParameterizedTest
	@EnumSource(Gone.class)
	void aLineBookedOntoAThirdManThatComesBackByACancellation(Gone how) throws Exception {
		long first = member(NAME);
		member(NAME);
		long third = member("TRECI CLAN");
		long line = line(NAME, null);

		assertThat(confirmed(line, third)).isEqualTo(201);
		deleted(first, how);
		assertThat(cancelled(third)).isEqualTo(200);

		isForAPersonOnly(line);
	}

	/**
	 * UNBOUND WHEN HE GOES: unbound from the only man of the name, another registers under it, and the first is deleted,
	 * which empties the man of the unbinding.
	 */
	@ParameterizedTest
	@EnumSource(Gone.class)
	void aLineUnboundFromAManWhoGoesWhileANamesakeStands(Gone how) throws Exception {
		long first = member(NAME);
		long line = line(NAME, null);

		unbound(line, first);
		member(NAME);
		assertThat(wordOf(line)).as("while he stands").isEqualTo("unbound");
		deleted(first, how);

		isForAPersonOnly(line);
	}

	/** UNBOUND, DELETED, AND A NEW MEMBER OF THE SAME NAME AFTER. */
	@ParameterizedTest
	@EnumSource(Gone.class)
	void aLineUnboundFromAManWhoGoesBeforeANamesakeRegisters(Gone how) throws Exception {
		long first = member(NAME);
		long line = line(NAME, null);

		unbound(line, first);
		deleted(first, how);
		member(NAME);

		isForAPersonOnly(line);
	}

	/**
	 * UNBOUND, HE IS RENAMED, A NAMESAKE STANDS, AND HE GOES: the line does not name him any more when he is deleted, and
	 * a person had said it is not for a group to decide. Beside it a line that nobody unbound, of a man who stays, is
	 * reliable all along: what is read is the unbinding of this line and not that one exists.
	 */
	@ParameterizedTest
	@EnumSource(Gone.class)
	void aLineUnboundFromAManWhoIsRenamedAndThenGoes(Gone how) throws Exception {
		long first = member(NAME);
		long line = line(NAME, null);
		long staying = member(OTHER_NAME);
		long others = line(OTHER_NAME, null);

		unbound(line, first);
		renamed(first, "NOVO PREZIME");
		member(NAME);
		assertThat(wordOf(line)).as("while he stands").isEqualTo("unbound");
		deleted(first, how);

		assertThat(wordOf(others)).isEqualTo("reliable");
		assertThat(confirmedInAGroup(List.of(others))).containsExactly("booked");
		assertThat(bookedTo(others)).isEqualTo(staying);
		isForAPersonOnly(line);
	}

	/**
	 * UNBOUND WHILE ITS REFERENCE NAMED NOBODY, THE NUMBER GIVEN TO ANOTHER MEMBER, AND THE MAN IT WAS UNBOUND FROM GOES:
	 * from the day the number is given the line names its holder and not him.
	 */
	@ParameterizedTest
	@EnumSource(Gone.class)
	void aLineUnboundFromAManWhoseReferenceBecomesTheNumberOfAnother(Gone how) throws Exception {
		long first = member(NAME);
		long line = line(NAME, "2028" + theNextNumber());

		unbound(line, first);
		member(OTHER_NAME);
		assertThat(wordOf(line)).as("while he stands").isEqualTo("unbound");
		deleted(first, how);

		isForAPersonOnly(line);
	}

	/**
	 * AND WHAT NAMED NOBODY WHO WENT STAYS RELIABLE, beside a deletion: a line of another name, and a line whose
	 * reference names a man who stands although the payer carries the name of the one who goes.
	 */
	@ParameterizedTest
	@EnumSource(Gone.class)
	void aLineThatDidNotNameHimStaysReliable(Gone how) throws Exception {
		long leaving = member(NAME);
		long staying = member(OTHER_NAME);
		long third = member("TRECI CLAN");
		long others = line(OTHER_NAME, null);
		long byReference = line(NAME, "2028" + numberOf(third));

		assertThat(wordOf(others)).isEqualTo("reliable");
		assertThat(wordOf(byReference)).isEqualTo("reliable");
		deleted(leaving, how);

		assertThat(wordOf(others)).isEqualTo("reliable");
		assertThat(wordOf(byReference)).isEqualTo("reliable");
		assertThat(confirmedInAGroup(List.of(others, byReference))).containsExactly("booked", "booked");
		assertThat(bookedTo(others)).isEqualTo(staying);
		assertThat(bookedTo(byReference)).isEqualTo(third);
	}

	/**
	 * THE PROPERTY, over runs drawn from a fixed seed: lines taken, members registering and renamed, lines unbound,
	 * confirmed one by one and in a group, cancelled for either reason, set aside, credited to a balance, and members
	 * deleted by each of the three ways. The payers, the addresses that carry a second name, the references of a number
	 * nobody holds yet and the lines of a man already gone are drawn as the review of ffe41a407 drew them.
	 *
	 * <p><b>What „named him” is, is counted here by itself</b> and never asked of the server: at the moment a man goes,
	 * every line that is neither set aside nor credited and either carries the reference of his number, or names no
	 * standing man by a reference and carries his name as it then is, and every line that was unbound from him. After
	 * every step the lines that wait are read: none of those is reliable, and no other line is said to have lost its man.
	 */
	@ParameterizedTest
	@ValueSource(longs = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24})
	void noRunMakesALineOfADeletedManReliable(long seed) throws Exception {
		Random draw = new Random(seed);
		Set<Long> named = new HashSet<>();
		List<String> done = new ArrayList<>();

		member(NAME);
		member(OTHER_NAME);
		line(NAME, null);

		for (int step = 0; step < 40; step++) {
			done.add(oneStep(draw, named));

			for (var one : words().entrySet()) {
				if (named.contains(one.getKey())) {
					assertThat(one.getValue()).as("line %s of a deleted man after %s", one.getKey(), done)
							.isNotEqualTo("reliable");
				} else {
					assertThat(one.getValue()).as("line %s after %s", one.getKey(), done)
							.isNotEqualTo("pairedMemberLeft");
				}
			}
		}
	}

	private String oneStep(Random draw, Set<Long> named) throws Exception {
		List<Long> standing = db.sql("select id from competitor where first_name in ('PROBNI', 'OGLEDNI', 'TRECI')"
				+ " order by id").query(Long.class).list();
		List<Long> open = new ArrayList<>(words().keySet());

		switch (draw.nextInt(12)) {
			case 0 -> {
				String payer = draw.nextInt(3) == 0 ? OTHER_NAME : NAME;
				String address = draw.nextInt(6) == 0 ? ", " + OTHER_NAME + " 7" : ", ULICA 1";
				List<String> numbers = numbersStanding();
				String reference = switch (draw.nextInt(8)) {
					case 0, 1 -> numbers.isEmpty() ? null : "2028" + numbers.get(draw.nextInt(numbers.size()));
					case 2 -> "2028" + theNextNumber();
					default -> null;
				};
				return "line " + printed(payer + address, reference) + " of " + payer + address + " " + reference;
			}
			case 1 -> {
				String name = List.of(NAME, NAME, OTHER_NAME, "TRECI CLAN").get(draw.nextInt(4));
				return "new " + member(name) + " " + name;
			}
			case 2 -> {
				if (standing.isEmpty() || draw.nextInt(3) != 0) {
					return "nothing";
				}
				long whom = standing.get(draw.nextInt(standing.size()));
				String name = draw.nextBoolean() ? NAME : OTHER_NAME;
				renamed(whom, name);
				return "renamed " + whom + " " + name;
			}
			case 3, 4 -> {
				if (standing.isEmpty()) {
					return "nothing";
				}
				long whom = standing.get(draw.nextInt(standing.size()));
				Gone how = Gone.values()[draw.nextInt(3)];
				named.addAll(linesNaming(whom));
				deleted(whom, how);
				return "deleted " + whom + " " + how;
			}
			case 5 -> {
				for (JsonNode one : theLines()) {
					if (one.get("candidates").size() == 1 && draw.nextBoolean()) {
						long whom = one.get("candidates").get(0).get("competitorId").asLong();
						unbound(one.get("id").asLong(), whom);
						return "unbound " + one.get("id").asLong() + " from " + whom;
					}
				}
				return "nothing";
			}
			case 6, 7 -> {
				if (open.isEmpty() || standing.isEmpty()) {
					return "nothing";
				}
				long which = open.get(draw.nextInt(open.size()));
				long whom = standing.get(draw.nextInt(standing.size()));
				return "one " + which + " for " + whom + " " + confirmed(which, whom);
			}
			case 8 -> {
				if (open.isEmpty()) {
					return "nothing";
				}
				List<String> outcomes = confirmedInAGroup(open);
				for (int i = 0; i < open.size(); i++) {
					if (named.contains(open.get(i))) {
						assertThat(outcomes.get(i)).as("line %s in the group", open.get(i)).isNotEqualTo("booked");
					}
				}
				return "group " + open + " " + outcomes;
			}
			case 9, 10 -> {
				List<Long> booked = db.sql("select distinct p.competitor_id from bank_statement_line l join payment p"
						+ " on p.id = l.payment_id where p.competitor_id is not null and p.state = 'recorded'"
						+ " order by 1").query(Long.class).list();
				if (booked.isEmpty()) {
					return "nothing";
				}
				long whom = booked.get(draw.nextInt(booked.size()));
				String reason = draw.nextBoolean() ? "recordingError" : "paymentReversed";
				return "cancelled " + whom + " " + reason + " " + cancelled(whom, reason);
			}
			default -> {
				if (open.isEmpty() || draw.nextInt(3) != 0) {
					return "nothing";
				}
				long which = open.get(draw.nextInt(open.size()));
				if (!standing.isEmpty() && draw.nextBoolean()) {
					long whom = standing.get(draw.nextInt(standing.size()));
					return "credited " + which + " to " + whom + " " + credited(which, whom);
				}
				sent(post("/api/statements/lines/" + which + "/set-aside"));
				return "set aside " + which;
			}
		}
	}

	/**
	 * The lines that name him as he stands: by the reference of his number, or without such a one by his name anywhere
	 * in what the payer prints; and the lines unbound from him.
	 */
	private List<Long> linesNaming(long whom) {
		return db.sql("select l.id from bank_statement_line l, competitor c where c.id = ?"
						+ " and l.set_aside_at is null and l.credited_at is null and (l.reference = '2028' || c.member_number"
						+ " or (not exists (select 1 from competitor o where l.reference = '2028' || o.member_number)"
						+ " and position(c.first_name || ' ' || c.last_name in l.payer) > 0)"
						+ " or exists (select 1 from bank_statement_line_unbound u where u.line_id = l.id"
						+ " and u.competitor_id = c.id))")
				.param(whom).query(Long.class).list();
	}

	private void isForAPersonOnly(long line) throws Exception {
		assertThat(wordOf(line)).isEqualTo("pairedMemberLeft");
		assertThat(confirmedInAGroup(List.of(line))).containsExactly("notReliable");
		assertThat(bookedTo(line)).isZero();

		long namesake = theLines().get(0).get("candidates").get(0).get("competitorId").asLong();

		assertThat(confirmed(line, namesake)).as("a person still may").isEqualTo(201);
		assertThat(bookedTo(line)).isEqualTo(namesake);
	}

	/** A member with a number, born in 1990, so 4200 is what he sends for 2028. */
	private long member(String name) {
		int next = ++issued;

		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, ?, 'M', date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(String.format("0944%02d", next), name.split(" ")[0], name.split(" ")[1],
						String.format("00ccddee%08d", next))
				.query(Long.class).single();
	}

	private void renamed(long whom, String name) {
		db.sql("update competitor set first_name = ?, last_name = ? where id = ?")
				.params(name.split(" ")[0], name.split(" ")[1], whom).update();
	}

	/** The number the next {@link #member} is given, which nobody holds yet. */
	private String theNextNumber() {
		return String.format("0944%02d", issued + 1);
	}

	private String numberOf(long whom) {
		return db.sql("select member_number from competitor where id = ?").param(whom).query(String.class).single();
	}

	private List<String> numbersStanding() {
		return db.sql("select member_number from competitor where member_number like '0944%' order by 1")
				.query(String.class).list();
	}

	private long line(String payer, String reference) {
		return printed(payer + ", ULICA 1", reference);
	}

	private long printed(String payer, String reference) {
		int next = ++lines;

		return db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose,"
						+ " reference, season) values ((select id from bank_statement where number = 9433), ?, ?, ?,"
						+ " 4200.00, 'Clanarina', ?, 2028) returning id")
				.params(next, "I" + next, payer, reference).query(Long.class).single();
	}

	private void deleted(long whom, Gone how) throws Exception {
		switch (how) {
			case BY_THE_ADMINISTRATION -> assertThat(sent(delete("/api/competitors/" + numberOf(whom)
					+ "?account=delete")).getStatus()).isEqualTo(204);
			case BY_TAKE_AWAY -> members.takeAway(whom);
			case WITHOUT_A_WORD -> members.takeAwayWithoutAWord(whom);
		}

		assertThat(db.sql("select count(*) from competitor where id = ?").param(whom).query(Long.class).single())
				.as("he is gone").isZero();
	}

	private void unbound(long line, long from) throws Exception {
		assertThat(sent(post("/api/statements/lines/" + line + "/unbind")
				.contentType(MediaType.APPLICATION_JSON).content("{\"competitorId\": " + from + "}")).getStatus())
				.isEqualTo(204);
	}

	private int confirmed(long line, long whom) throws Exception {
		return sent(post("/api/payments").contentType(MediaType.APPLICATION_JSON)
				.content("{\"competitorId\": " + whom + ", \"received\": 4200.00, \"useTheBalance\": false,"
						+ " \"method\": \"ips\", \"statementLine\": " + line + "}")).getStatus();
	}

	private List<String> confirmedInAGroup(List<Long> which) throws Exception {
		MockHttpServletResponse answer = sent(post("/api/statements/lines/confirm-reliable")
				.contentType(MediaType.APPLICATION_JSON).content("{\"lines\": " + which + "}"));

		assertThat(answer.getStatus()).isEqualTo(200);

		List<String> outcomes = new ArrayList<>();

		for (JsonNode one : mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8))) {
			outcomes.add(one.get("outcome").asString());
		}

		return outcomes;
	}

	private int cancelled(long whom) throws Exception {
		return cancelled(whom, "recordingError");
	}

	private int cancelled(long whom, String reason) throws Exception {
		return sent(delete("/api/members/" + numberOf(whom) + "/membership").contentType(MediaType.APPLICATION_JSON)
				.content("{\"basis\": \"payment\", \"season\": 2028, \"reason\": \"" + reason + "\"}")).getStatus();
	}

	/** The line credited whole to the balance of a member, who is made exempt first when he holds nothing. */
	private int credited(long line, long whom) throws Exception {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
				+ " values (?, 2028, 'feeExempt', 'Odbor', now()) on conflict do nothing").param(whom).update();

		return sent(post("/api/statements/lines/" + line + "/to-the-balance").contentType(MediaType.APPLICATION_JSON)
				.content("{\"competitorId\": " + whom + "}")).getStatus();
	}

	private long bookedTo(long line) {
		return db.sql("select coalesce(p.competitor_id, 0) from bank_statement_line l left join payment p"
				+ " on p.id = l.payment_id where l.id = ?").param(line).query(Long.class).single();
	}

	private JsonNode theLines() throws Exception {
		MockHttpServletResponse answer = sent(get("/api/statements/lines"));

		assertThat(answer.getStatus()).isEqualTo(200);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	/** The word of every line that waits, or its state when it has no word, by its key. */
	private Map<Long, String> words() throws Exception {
		Map<Long, String> words = new LinkedHashMap<>();

		for (JsonNode one : theLines()) {
			words.put(one.get("id").asLong(), one.get("waitsBecause").isNull() ? one.get("state").asString()
					: one.get("waitsBecause").asString());
		}

		return words;
	}

	private String wordOf(long line) throws Exception {
		return words().getOrDefault(line, "settled");
	}

	private MockHttpServletResponse sent(MockHttpServletRequestBuilder asks) throws Exception {
		return http.perform(asks.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}
}
