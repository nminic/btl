package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * {@link RosterShirtApi}: A SHIRT OF A SEASON IS ORDERED AND GIVEN, EACH IS TAKEN BACK, AND THE LIST OF THE SCREEN SAYS SO.
 *
 * <p>Every fact has its other value in the arrangement: Rade holds 2027 and not 2028, Olga holds both, Bivsi holds
 * nothing, and a third member already has a shirt somebody else ordered on one day and gave on another, in a size that is
 * not his of today, so a route that read the first row it met, the wrong season, the wrong man or the wrong day answers
 * with something else.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class RosterShirtApiTest {

	private static final String THE_SUPERADMIN = "superadmin-majice@primer.rs";

	private static final String OVER_THE_MEMBERS = "moderator-clanovi-majice@primer.rs";

	private static final String OVER_THE_EVENTS = "moderator-dogadjaji-majice@primer.rs";

	private static final String A_COMPETITOR = "takmicar-majice@primer.rs";

	private static final String OF_THE_THIRD = "{\"season\":2027,\"size\":\"XS\",\"gender\":\"F\",\"orderedOn\":\"2027-01-02\","
			+ "\"orderedBy\":\"Neko Drugi\",\"givenOn\":\"2027-01-05\",\"givenBy\":\"Neko Treci\"}";

	/** Treci is a man, and the shirt that was ordered for him was a woman's. */
	private static final List<String> WOMEN = List.of("Olga", "Nova", "Vera");

	private static final String OF_2027 = file(2027, "[0,0,1,0,0,0,0]", "[0,0,0,2,0,0,0]");

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private long treci;

	private long rade;

	private long olga;

	private long bivsi;

	private long history;

	@BeforeEach
	void membersOfTwoSeasons() {
		treci = competitor("000090", "Treci", "S");
		HeldOn.season(db, treci, 2027, "feeExempt");
		ordered(treci, 2027, "XS", "2027-01-02 11:00:00+00", "Neko Drugi");
		given(treci, 2027, "2027-01-05 11:00:00+00", "Neko Treci");

		rade = competitor("000091", "Rade", "M");
		HeldOn.season(db, rade, 2027, "feeExempt");
		olga = competitor("000092", "Olga", "L");
		HeldOn.season(db, olga, 2027, "feeExempt");
		HeldOn.season(db, olga, 2028, "feeExempt");
		bivsi = competitor("000093", "Bivsi", "XL");
		history = competitor(null, "Istorija", "M");

		staff(THE_SUPERADMIN, "Sava", "superadmin", null);
		staff(OVER_THE_MEMBERS, "Mila", "moderator", "entity:members");
		staff(OVER_THE_EVENTS, "Dana", "moderator", "entity:events");
		staff(A_COMPETITOR, "Obican", "competitor", null);
	}

	@Test
	void theDoorIsTheScreens() throws Exception {
		String everybody = order(2027, rade, "M", "M");

		assertThat(http.perform(put("/api/roster/" + rade + "/shirt").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"season\":2027,\"given\":true}"))
				.andReturn().getResponse().getStatus()).as("a visitor").isEqualTo(401);
		assertThat(http.perform(post("/api/roster/shirts/order").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(everybody))
				.andReturn().getResponse().getStatus()).as("a visitor").isEqualTo(401);
		assertThat(http.perform(post("/api/roster/shirts/order/undo").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"season\":2027,\"at\":\"2027-01-02T11:00:00Z\"}"))
				.andReturn().getResponse().getStatus()).as("a visitor").isEqualTo(401);

		assertThat(http.perform(post("/api/roster/shirts/file").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(OF_2027))
				.andReturn().getResponse().getStatus()).as("a visitor").isEqualTo(401);

		for (String without : List.of(OVER_THE_EVENTS, A_COMPETITOR)) {
			assertThat(taken(without, OF_2027).getStatus()).isEqualTo(404);
			assertThat(give(without, rade, 2027, true).getStatus()).isEqualTo(404);
			assertThat(order(without, rade, 2027, true).getStatus()).isEqualTo(404);
			assertThat(orderAll(without, everybody).getStatus()).isEqualTo(404);
			assertThat(undo(without, "{\"season\":2027,\"at\":\"2027-01-02T11:00:00Z\"}").getStatus()).isEqualTo(404);
		}

		assertThat(shirtsOf("Rade")).as("nobody of them wrote a thing").isEmpty();
		assertThat(files()).as("nor of the file").isEmpty();

		assertThat(give(OVER_THE_MEMBERS, rade, 2027, true).getStatus()).isEqualTo(200);
		assertThat(give(THE_SUPERADMIN, olga, 2027, true).getStatus()).isEqualTo(200);
		/* She holds 2027 and 2028 (review of PR 1088): the shirt of one season is not written for the later one too. */
		assertThat(shirtsOf("Olga")).as("one season, the one asked").singleElement().asString().contains("\"season\":2027");
		assertThat(orderAll(OVER_THE_MEMBERS, order(2028, olga, "L", "F")).getStatus()).isEqualTo(200);
	}

	/** What the route answers is what the list then carries: his season, his size, the day and who ordered it. */
	@Test
	void aShirtIsOrderedWithItsSizeTheDayAndWhoOrderedIt() throws Exception {
		ordered(olga, 2027, "M", "2027-03-04 11:00:00+00", "Prvi Beleznik");

		JsonNode shirt = read(order(OVER_THE_MEMBERS, olga, 2028, true));
		Instant at = at("ordered_at", olga);

		assertThat(shirt.toString()).isEqualTo("{\"season\":2028,\"size\":\"L\",\"gender\":\"F\",\"orderedOn\":\"" + day(at)
				+ "\",\"orderedBy\":\"Mila Majic\"}");
		assertThat(at).isBetween(Instant.now().minusSeconds(600), Instant.now());
		assertThat(db.sql("select ordered_by from member_shirt where competitor_id = ? and season = 2028").param(olga)
				.query(Long.class).single()).isEqualTo(accountOf(OVER_THE_MEMBERS));
		assertThat(shirtsOf("Olga")).as("2027 was not touched").containsExactly(
				"{\"season\":2027,\"size\":\"M\",\"gender\":\"F\",\"orderedOn\":\"2027-03-04\",\"orderedBy\":\"Prvi Beleznik\"}",
				shirt.toString());
		assertThat(shirtsOf("Rade")).isEmpty();
	}

	/** Given without an order before it, a shirt is ordered by the same press; another season of hers stays as it was. */
	@Test
	void givingOneNobodyOrderedOrdersItToo() throws Exception {
		ordered(olga, 2027, "M", "2027-03-04 11:00:00+00", "Prvi Beleznik");

		JsonNode shirt = read(give(OVER_THE_MEMBERS, olga, 2028, true));
		String today = day(at("given_at", olga));

		assertThat(at("ordered_at", olga)).isEqualTo(at("given_at", olga));
		assertThat(shirt.toString()).isEqualTo("{\"season\":2028,\"size\":\"L\",\"gender\":\"F\",\"orderedOn\":\"" + today
				+ "\",\"orderedBy\":\"Mila Majic\",\"givenOn\":\"" + today + "\",\"givenBy\":\"Mila Majic\"}");
		assertThat(db.sql("select given_by from member_shirt where competitor_id = ? and season = 2028").param(olga)
				.query(Long.class).single()).isEqualTo(accountOf(OVER_THE_MEMBERS));
		assertThat(shirtsOf("Olga").getFirst()).doesNotContain("given");
	}

	/** The shirt that is handed over is the one that was ordered, whatever his size is by then (owner, 24.09.2026). */
	@Test
	void anOrderedShirtIsGivenInTheSizeAndUnderTheNameItWasOrderedIn() throws Exception {
		ordered(rade, 2027, "XS", "2027-01-03 11:00:00+00", "Prvi Beleznik");
		ordered(olga, 2027, "M", "2027-03-04 11:00:00+00", "Prvi Beleznik");

		JsonNode shirt = read(give(OVER_THE_MEMBERS, rade, 2027, true));

		assertThat(shirt.path("size").asString()).isEqualTo("XS");
		assertThat(shirt.path("orderedOn").asString()).isEqualTo("2027-01-03");
		assertThat(shirt.path("orderedBy").asString()).isEqualTo("Prvi Beleznik");
		assertThat(shirt.path("givenBy").asString()).isEqualTo("Mila Majic");
		assertThat(shirtsOf("Rade")).containsExactly(shirt.toString());
		assertThat(shirtsOf("Olga")).as("hers was not given").singleElement().asString().doesNotContain("given");
	}

	/** Oldest season first, the shirts of one man apart from another's, and each day read in the league's zone. */
	@Test
	void theListCarriesEveryShirtOfEveryMemberAndHisSizeOfToday() throws Exception {
		ordered(olga, 2028, "XXL", "2028-02-01 11:00:00+00", "Drugi Beleznik");
		ordered(olga, 2027, "M", "2027-03-04 23:30:00+00", "Prvi Beleznik");
		given(olga, 2027, "2027-04-05 22:30:00+00", "Treci Beleznik");

		assertThat(shirtsOf("Olga")).containsExactly(
				"{\"season\":2027,\"size\":\"M\",\"gender\":\"F\",\"orderedOn\":\"2027-03-05\",\"orderedBy\":\"Prvi Beleznik\","
						+ "\"givenOn\":\"2027-04-06\",\"givenBy\":\"Treci Beleznik\"}",
				"{\"season\":2028,\"size\":\"XXL\",\"gender\":\"F\",\"orderedOn\":\"2028-02-01\",\"orderedBy\":\"Drugi Beleznik\"}");
		assertThat(shirtsOf("Treci")).containsExactly(OF_THE_THIRD);
		assertThat(row("Olga").path("shirtSize").asString()).isEqualTo("L");
		assertThat(row("Treci").path("shirtSize").asString()).isEqualTo("S");
	}

	/** Owner, 24.09.2026: a member changes his size himself. What was ordered for him does not change with it. */
	@Test
	void theSizeThatWasOrderedStaysWhenHeChangesHis() throws Exception {
		order(OVER_THE_MEMBERS, rade, 2027, true);
		db.sql("update competitor set shirt_size = 'XXXL' where id = ?").param(rade).update();

		assertThat(row("Rade").path("shirts").get(0).path("size").asString()).isEqualTo("M");
		assertThat(row("Rade").path("shirtSize").asString()).isEqualTo("XXXL");
	}

	/** The maker is sent men's and women's shirts apart, so a sex put right later does not move one that was ordered. */
	@Test
	void theSexItWasOrderedInStaysWhenHisIsPutRight() throws Exception {
		order(OVER_THE_MEMBERS, rade, 2027, true);
		give(OVER_THE_MEMBERS, olga, 2027, true);
		db.sql("update competitor set gender = case gender when 'M' then 'F' else 'M' end where id in (?, ?)")
				.params(rade, olga).update();

		/* Ordered as a man's, put right, and only then given. */
		give(OVER_THE_MEMBERS, rade, 2027, true);

		assertThat(row("Rade").path("shirts").get(0).path("givenOn").isMissingNode()).isFalse();
		assertThat(row("Rade").path("shirts").get(0).path("gender").asString()).isEqualTo("M");
		assertThat(row("Olga").path("shirts").get(0).path("gender").asString()).isEqualTo("F");
		assertThat(row("Rade").path("gender").asString()).isEqualTo("F");
	}

	/** Two administrators at one table: the second is told what the first wrote. */
	@Test
	void theFirstWritingStands() throws Exception {
		for (MockHttpServletResponse again : List.of(give(OVER_THE_MEMBERS, treci, 2027, true),
				order(OVER_THE_MEMBERS, treci, 2027, true))) {
			assertThat(again.getStatus()).isEqualTo(200);
			assertThat(read(again).toString()).isEqualTo(OF_THE_THIRD);
		}
	}

	@Test
	void onlyAMemberOfThatSeasonHasOne() throws Exception {
		/* Ordered while he was a member, and he is not one any more. */
		ordered(bivsi, 2028, "XL", "2027-01-03 11:00:00+00", "Prvi Beleznik");

		for (MockHttpServletResponse answer : List.of(give(THE_SUPERADMIN, rade, 2028, true),
				order(THE_SUPERADMIN, rade, 2028, true), give(THE_SUPERADMIN, bivsi, 2027, true),
				order(THE_SUPERADMIN, bivsi, 2027, true), give(THE_SUPERADMIN, bivsi, 2028, true))) {
			assertThat(answer.getStatus()).isEqualTo(409);
			assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"notAMemberOfTheSeason\"}");
		}

		assertThat(shirtsOf("Rade")).isEmpty();
		assertThat(shirtsOf("Bivsi")).singleElement().asString().contains("2028").doesNotContain("given");
	}

	/** A giving taken back leaves the order that was made before it, on its own day, and twice is once. */
	@Test
	void aGivingTakenBackLeavesTheOrderBeforeIt() throws Exception {
		ordered(rade, 2027, "M", "2027-01-03 11:00:00+00", "Prvi Beleznik");
		given(rade, 2027, "2027-01-04 11:00:00+00", "Prvi Beleznik");

		for (int time = 0; time < 2; time++) {
			assertThat(give(OVER_THE_MEMBERS, rade, 2027, false).getStatus()).isEqualTo(204);
			assertThat(shirtsOf("Rade")).containsExactly(
					"{\"season\":2027,\"size\":\"M\",\"gender\":\"M\",\"orderedOn\":\"2027-01-03\",\"orderedBy\":\"Prvi Beleznik\"}");
		}

		assertThat(shirtsOf("Treci")).as("another man of the season keeps his").containsExactly(OF_THE_THIRD);
	}

	/** One press gave and ordered it, so the press back takes both, of one season of one man, whatever became of it. */
	@Test
	void aMistakeOfOnePressLeavesNothing() throws Exception {
		give(OVER_THE_MEMBERS, olga, 2027, true);
		give(OVER_THE_MEMBERS, olga, 2028, true);
		give(OVER_THE_MEMBERS, rade, 2027, true);
		db.sql("delete from membership where competitor_id = ? and season = 2028").param(olga).update();

		MockHttpServletResponse answer = give(OVER_THE_MEMBERS, olga, 2028, false);

		assertThat(answer.getStatus()).isEqualTo(204);
		assertThat(answer.getContentAsString()).isEmpty();
		assertThat(shirtsOf("Olga")).singleElement().asString().contains("\"season\":2027").contains("givenOn");
		assertThat(shirtsOf("Rade")).singleElement().asString().contains("givenOn");
	}

	@Test
	void anOrderIsTakenBackOnlyWhileTheShirtIsNotGiven() throws Exception {
		ordered(olga, 2027, "M", "2027-03-04 11:00:00+00", "Prvi Beleznik");
		ordered(olga, 2028, "L", "2028-03-04 11:00:00+00", "Prvi Beleznik");
		ordered(rade, 2028, "M", "2028-03-04 11:00:00+00", "Prvi Beleznik");

		for (int time = 0; time < 2; time++) {
			assertThat(order(OVER_THE_MEMBERS, olga, 2028, false).getStatus()).isEqualTo(204);
		}

		assertThat(shirtsOf("Olga")).singleElement().asString().contains("\"season\":2027");
		assertThat(shirtsOf("Rade")).hasSize(1);

		MockHttpServletResponse held = order(OVER_THE_MEMBERS, treci, 2027, false);

		assertThat(held.getStatus()).isEqualTo(409);
		assertThat(held.getContentAsString()).isEqualTo("{\"reason\":\"theShirtIsGiven\"}");
		assertThat(shirtsOf("Treci")).containsExactly(OF_THE_THIRD);
	}

	/** Everybody who was counted, in the size he was counted in, of the season counted, and nobody who was not. */
	@Test
	void everybodyTheWindowCountedIsOrderedForAndNobodyElse() throws Exception {
		long joined = competitor("000094", "Nova", "M");
		HeldOn.season(db, joined, 2027, "feeExempt");

		MockHttpServletResponse answer = orderAll(OVER_THE_MEMBERS, order(2027, olga, "L", "F", rade, "M", "M"));

		assertThat(OffsetDateTime.parse(read(answer).path("at").asString()).toInstant()).isEqualTo(at("ordered_at", rade));

		String today = day(at("ordered_at", rade));

		assertThat(shirtsOf("Rade")).containsExactly("{\"season\":2027,\"size\":\"M\",\"gender\":\"M\",\"orderedOn\":\"" + today
				+ "\",\"orderedBy\":\"Mila Majic\"}");
		assertThat(shirtsOf("Olga")).containsExactly("{\"season\":2027,\"size\":\"L\",\"gender\":\"F\",\"orderedOn\":\"" + today
				+ "\",\"orderedBy\":\"Mila Majic\"}");
		assertThat(shirtsOf("Nova")).as("she joined after the count").isEmpty();
		assertThat(db.sql("select distinct ordered_by from member_shirt where competitor_id in (?, ?)").params(rade, olga)
				.query(Long.class).single()).isEqualTo(accountOf(OVER_THE_MEMBERS));
	}

	/**
	 * Of the four the order wrote down, Rade is given his since, and Olga's was made not ordered and ordered again by hand:
	 * neither is this press's to take back any more. An older order, another season and another administrator's stay.
	 */
	@Test
	void anOrderTakenBackTakesWhatThatPressWroteAndNothingElse() throws Exception {
		long nova = competitor("000094", "Nova", "M");
		HeldOn.season(db, nova, 2027, "feeExempt");
		HeldOn.season(db, nova, 2028, "feeExempt");
		ordered(nova, 2028, "M", "2027-01-03 11:00:00+00", "Prvi Beleznik");
		long vera = competitor("000095", "Vera", "S");
		HeldOn.season(db, vera, 2027, "feeExempt");

		String at = read(orderAll(OVER_THE_MEMBERS, order(2027, olga, "L", "F", rade, "M", "M", nova, "M", "F", vera, "S", "F"))).path("at").asString();
		db.sql("update member_shirt set ordered_at = ordered_at + interval '1 microsecond' where competitor_id = ?")
				.param(olga).update();
		give(OVER_THE_MEMBERS, rade, 2027, true);

		String undo = "{\"season\":2027,\"at\":\"" + at + "\"}";

		assertThat(read(undo(THE_SUPERADMIN, undo)).toString()).as("not his order").isEqualTo("{\"shirts\":0}");
		assertThat(read(undo(OVER_THE_MEMBERS, undo.replace("2027,", "2028,"))).toString()).isEqualTo("{\"shirts\":0}");
		assertThat(read(undo(OVER_THE_MEMBERS, undo)).toString()).isEqualTo("{\"shirts\":2}");
		assertThat(shirtsOf("Vera")).isEmpty();
		assertThat(shirtsOf("Nova")).singleElement().asString().contains("\"season\":2028");
		assertThat(shirtsOf("Olga")).hasSize(1);
		assertThat(shirtsOf("Rade")).singleElement().asString().contains("givenOn");
		assertThat(shirtsOf("Treci")).containsExactly(OF_THE_THIRD);
	}

	/** One of them is not as he was counted, whichever way, and then nobody is ordered for. */
	@Test
	void aCountThatMovedOrdersNothing() throws Exception {
		for (String moved : List.of(order(2027, olga, "L", "F", rade, "S", "M"), order(2027, olga, "L", "F", rade, "M", "F"),
				order(2028, olga, "L", "F", rade, "M", "M"),
				order(2027, olga, "L", "F", treci, "S", "M"), order(2027, olga, "L", "F", olga, "L", "F"),
				order(2027, olga, "L", "F", 999_999_999L, "M", "M"))) {
			MockHttpServletResponse answer = orderAll(OVER_THE_MEMBERS, moved);

			assertThat(answer.getStatus()).as(moved).isEqualTo(409);
			assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"theCountHasMoved\"}");
			assertThat(shirtsOf("Rade")).as(moved).isEmpty();
			/* Olga is ordered by each of them until the transaction goes, and the next is not to be refused for that. */
			db.sql("delete from member_shirt where competitor_id = ?").param(olga).update();
		}

		/* The requests of this class share the transaction of the case, so what a refusal took back is asked in
		   AnOrderOfShirtsSentTwiceAtOnceTest, where every request has its own. */
		assertThat(shirtsOf("Treci")).containsExactly(OF_THE_THIRD);
	}

	/** What was in the file, when and by whom it was taken, of every season apart, and the next one written over it. */
	@Test
	void theListSaysWhatTheLastFileOfASeasonHeld() throws Exception {
		assertThat(taken(THE_SUPERADMIN, file(2028, "[7,0,0,0,0,0,0]", "[0,0,0,0,0,0,0]")).getStatus()).isEqualTo(204);
		assertThat(taken(THE_SUPERADMIN, file(2027, "[1,2,3,4,5,6,7]", "[7,6,5,4,3,2,1]")).getStatus()).isEqualTo(204);
		db.sql("update shirt_file set taken_at = '2027-01-02 11:00:00+00'").update();
		assertThat(taken(OVER_THE_MEMBERS, OF_2027).getStatus()).isEqualTo(204);

		List<JsonNode> files = files();

		assertThat(files).hasSize(2);
		assertThat(OffsetDateTime.parse(files.getFirst().path("takenAt").asString()).toInstant())
				.isBetween(Instant.now().minusSeconds(600), Instant.now());
		assertThat(files.getFirst().toString()).startsWith("{\"season\":2027,\"takenAt\":\"")
				.endsWith("\",\"takenBy\":\"Mila Majic\",\"men\":[0,0,1,0,0,0,0],\"women\":[0,0,0,2,0,0,0]}");
		assertThat(files.getLast().toString()).isEqualTo("{\"season\":2028,\"takenAt\":\"2027-01-02T11:00:00Z\","
				+ "\"takenBy\":\"Sava Majic\",\"men\":[7,0,0,0,0,0,0],\"women\":[0,0,0,0,0,0,0]}");
		assertThat(db.sql("select taken_by from shirt_file where season = 2027").query(Long.class).single())
				.isEqualTo(accountOf(OVER_THE_MEMBERS));
	}

	/** The next order has no file until one is taken for it, and an order taken back has its own again. */
	@Test
	void aFileBelongsToTheOrderWrittenDownAfterIt() throws Exception {
		taken(OVER_THE_MEMBERS, OF_2027);
		taken(OVER_THE_MEMBERS, file(2028, "[7,0,0,0,0,0,0]", "[0,0,0,0,0,0,0]"));
		List<JsonNode> both = files();

		order(OVER_THE_MEMBERS, rade, 2027, true);
		assertThat(files()).as("one box is no order of the file").isEqualTo(both);
		order(OVER_THE_MEMBERS, rade, 2027, false);

		String undo = "{\"season\":2027,\"at\":\"" + read(orderAll(OVER_THE_MEMBERS, order(2027, olga, "L", "F", rade, "M", "M")))
				.path("at").asString() + "\"}";

		assertThat(files()).containsExactly(both.getLast());
		undo(THE_SUPERADMIN, undo);
		assertThat(files()).as("nothing of his was taken back").containsExactly(both.getLast());
		undo(OVER_THE_MEMBERS, undo);
		assertThat(files()).isEqualTo(both);

		/* One order has its file, and the other season is ordered and taken back: the first one's stays where it is. */
		orderAll(OVER_THE_MEMBERS, order(2027, rade, "M", "M"));
		String ofTheNext = read(orderAll(OVER_THE_MEMBERS, order(2028, olga, "L", "F"))).path("at").asString();
		undo(OVER_THE_MEMBERS, "{\"season\":2028,\"at\":\"" + ofTheNext + "\"}");
		assertThat(files()).containsExactly(both.getLast());

		taken(OVER_THE_MEMBERS, OF_2027);
		assertThat(files()).as("a file for whoever is left").hasSize(2);
	}

	@Test
	void aRequestThatDoesNotSayIsRefusedAndAStrangerIsNotThere() throws Exception {
		for (String silence : List.of("{}", "{\"season\":2027}", "{\"given\":true}", "{\"ordered\":true}",
				"{\"season\":2027,\"ordered\":true,\"given\":true}")) {
			refusedAsNotComplete(silence, write(THE_SUPERADMIN, rade, silence));
		}

		for (String silence : List.of("{}", "{\"season\":2027}", "{\"season\":2027,\"shirts\":[]}",
				"{\"season\":2027,\"shirts\":[null]}", "{\"season\":2027,\"shirts\":[{\"size\":\"M\",\"gender\":\"M\"}]}",
				"{\"season\":2027,\"shirts\":[{\"competitorId\":" + rade + ",\"gender\":\"M\"}]}",
				"{\"season\":2027,\"shirts\":[{\"competitorId\":" + rade + ",\"size\":\"M\"}]}",
				order(2027, rade, "M", "M").replace("\"season\":2027,", ""))) {
			refusedAsNotComplete(silence, orderAll(THE_SUPERADMIN, silence));
		}

		for (String silence : List.of("{}", "{\"season\":2027}", "{\"at\":\"2027-01-02T11:00:00Z\"}")) {
			refusedAsNotComplete(silence, undo(THE_SUPERADMIN, silence));
		}

		String whole = file(2027, "[0,0,0,0,0,0,0]", "[0,0,0,0,0,0,1]");

		for (String silence : List.of("{}", whole.replace("\"season\":2027,", ""), whole.replace("2027", "2026"),
				whole.replace("\"men\"", "\"nesto\""), whole.replace("\"women\"", "\"nesto\""),
				file(2027, "[0,0,0,0,0,0]", "[0,0,0,0,0,0,1]"), file(2027, "[0,0,0,0,0,0,null]", "[0,0,0,0,0,0,1]"),
				file(2027, "[0,0,0,0,0,0,1]", "[0,0,0,0,0,0,-1]"))) {
			refusedAsNotComplete(silence, taken(THE_SUPERADMIN, silence));
		}

		assertThat(files()).isEmpty();

		assertThat(give(THE_SUPERADMIN, history, 2027, true).getStatus()).isEqualTo(404);
		assertThat(order(THE_SUPERADMIN, 999_999_999L, 2027, false).getStatus()).isEqualTo(404);
		assertThat(shirtsOf("Rade")).isEmpty();
	}

	private static void refusedAsNotComplete(String silence, MockHttpServletResponse answer) throws Exception {
		assertThat(answer.getStatus()).as(silence).isEqualTo(400);
		assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"theFormIsNotComplete\"}");
	}

	private MockHttpServletResponse give(String email, long competitor, int season, boolean given) throws Exception {
		return write(email, competitor, "{\"season\":" + season + ",\"given\":" + given + "}");
	}

	private MockHttpServletResponse order(String email, long competitor, int season, boolean ordered) throws Exception {
		return write(email, competitor, "{\"season\":" + season + ",\"ordered\":" + ordered + "}");
	}

	/** The body of an order: a season, and after it a member, the size and the sex he was counted in, in turn. */
	static String order(int season, Object... counted) {
		StringBuilder shirts = new StringBuilder();

		for (int i = 0; i < counted.length; i += 3) {
			shirts.append(i == 0 ? "" : ",").append("{\"competitorId\":").append(counted[i])
					.append(",\"size\":\"").append(counted[i + 1]).append("\"")
					.append(",\"gender\":\"").append(counted[i + 2]).append("\"}");
		}

		return "{\"season\":" + season + ",\"shirts\":[" + shirts + "]}";
	}

	private MockHttpServletResponse orderAll(String email, String body) throws Exception {
		return sent("/api/roster/shirts/order", email, body);
	}

	private MockHttpServletResponse taken(String email, String body) throws Exception {
		return sent("/api/roster/shirts/file", email, body);
	}

	private static String file(int season, String men, String women) {
		return "{\"season\":" + season + ",\"men\":" + men + ",\"women\":" + women + "}";
	}

	private MockHttpServletResponse undo(String email, String body) throws Exception {
		return sent("/api/roster/shirts/order/undo", email, body);
	}

	private MockHttpServletResponse sent(String path, String email, String body) throws Exception {
		return http.perform(post(path).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()))
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andReturn().getResponse();
	}

	private Instant at(String column, long competitor) {
		return db.sql("select " + column + " from member_shirt where competitor_id = ? order by season desc limit 1")
				.param(competitor).query(Timestamp.class).single().toInstant();
	}

	private static String day(Instant at) {
		return at.atZone(SeasonClock.ZONE).toLocalDate().toString();
	}

	private long accountOf(String email) {
		return db.sql("select id from account where email = ?").param(email).query(Long.class).single();
	}

	private MockHttpServletResponse write(String email, long competitor, String body) throws Exception {
		return http.perform(put("/api/roster/" + competitor + "/shirt").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email).secret()))
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andReturn().getResponse();
	}

	private static JsonNode read(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private JsonNode roster() throws Exception {
		return read(http.perform(get("/api/roster")
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(THE_SUPERADMIN).secret())))
				.andReturn().getResponse());
	}

	private List<JsonNode> files() throws Exception {
		return StreamSupport.stream(roster().path("shirtFiles").spliterator(), false).toList();
	}

	private JsonNode row(String firstName) throws Exception {
		return StreamSupport.stream(roster().path("competitors").spliterator(), false)
				.filter(one -> one.path("firstName").asString().equals(firstName)).findFirst().orElseThrow();
	}

	private List<String> shirtsOf(String firstName) throws Exception {
		return StreamSupport.stream(row(firstName).path("shirts").spliterator(), false).map(JsonNode::toString).toList();
	}

	private void ordered(long competitor, int season, String size, String at, String by) {
		db.sql("insert into member_shirt (competitor_id, season, size, gender, ordered_at, ordered_by_name)"
						+ " values (?, ?, ?, ?, ?::timestamptz, ?)")
				.params(competitor, season, size, competitor == olga || competitor == treci ? "F" : "M", at, by).update();
	}

	private void given(long competitor, int season, String at, String by) {
		db.sql("update member_shirt set given_at = ?::timestamptz, given_by_name = ? where competitor_id = ? and season = ?")
				.params(at, by, competitor, season).update();
	}

	private long competitor(String number, String first, String size) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, ?, 'Majic', ?, date '1990-05-05',"
						+ " (select id from place where rank = 1), 2027, substr(md5(?), 1, 16), '', false, 'none', 'Otac',"
						+ " 'Ulica 1', ?, timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, first, WOMEN.contains(first) ? "F" : "M", first, size).query(Long.class).single();
	}

	private void staff(String email, String first, String role, String right) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values (?, 'Majic', ?, (select id from role where code = ?))")
				.params(first, email, role).update();

		if (right != null) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)").params(email, right).update();
		}

		sessions.put(email, ASessionOfACase.openFor(db, email, Instant.now()));
	}
}
