package com.btl.portal.web;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.TheEndOfTheTransaction;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.photo.WithoutMetadata;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.mock.web.MockPart;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A MEMBER CHANGES A RUN OF HIS THAT STILL WAITS, AND TAKES ONE BACK.
 *
 * <p>The owner, 27.12.2026, told that a run that waits could be neither: „Zasto to ne bi odmah radio?" What a change
 * is comes from decisions already written: the same row and not a second one (27.09.2026), and to the end of the
 * queue, so that a moderator cannot approve new figures he has not seen (27.08.2026).
 *
 * <p><b>THE AXES, each with both its states in the fixture.</b> Whose the run is (mine, somebody else's, nobody's);
 * whether it waits (waiting, approved, refused); what it is (on a race of the calendar, on one he described, a
 * correction of a counted result); whether it holds a picture; what the moderator saw (the run as it is, the run as
 * it was). <b>My run that a case is about is never the only one of mine and never the first</b>: another run of mine
 * waits before it, and one of somebody else's before that.
 *
 * <p>What meets a decision at the same instant is {@code AWaitingRunMeetsItsDecisionTest}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, AWaitingRunIsChangedOrTakenBackTest.InJune.class })
@Transactional
class AWaitingRunIsChangedOrTakenBackTest {

	private static final Instant IN_JUNE = Instant.parse("2027-06-15T10:00:00Z");

	@TestConfiguration(proxyBeanMethods = false)
	static class InJune {

		@Bean
		@Primary
		Clock inJuneOf2027() {
			return Clock.fixed(IN_JUNE, ZoneOffset.UTC);
		}
	}

	private static final String ME = "000931";

	private static final String SOMEBODY_ELSE = "000932";

	private static final String THE_MODERATOR = "moderator-prijava-ceka@primer.rs";

	private static final String THE_RUN_WAS_CHANGED = "Prijava je promenjena, pogledaj je ponovo.";

	private static final Path PHOTOS = aFolderOfThisRunsOwn();

	private static Path aFolderOfThisRunsOwn() {
		try {
			return Files.createTempDirectory("btl-photos-waiting-run-");
		}
		catch (IOException noFolder) {
			throw new IllegalStateException("no temporary folder to keep pictures in", noFolder);
		}
	}

	@DynamicPropertySource
	static void thePortalKeepsItsPicturesHere(DynamicPropertyRegistry registry) {
		registry.add("btl.photos.folder", PHOTOS::toString);
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@MockitoSpyBean
	private Postman postman;

	private final Map<String, String> cookies = new HashMap<>();

	private long race;

	private long anotherRace;

	private long ranRace;

	private long myResult;

	private long somebodyElses;

	private long myOther;

	private long mine;

	private long issued;

	@BeforeEach
	void aRunOfSomebodyElseAndTwoOfMineWait() throws Exception {
		member(ME, "Vera", "Ceka");
		member(SOMEBODY_ELSE, "Bojan", "Drugi");
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Moderator', 'Probni', ?, (select id from role where code = 'moderator'))")
				.param(THE_MODERATOR).update();

		for (String right : List.of("entity:events", "entity:members")) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(THE_MODERATOR, right).update();
		}

		session(THE_MODERATOR);

		race = race("Dugi maraton", "2027-05-05");
		anotherRace = race("Brza trka", "2027-05-06");
		ranRace = race("Polumaraton", "2027-04-04");
		myResult = db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m,"
						+ " seconds, points) values ((select id from competitor where member_number = ?), ?,"
						+ " date '2027-04-04', 21.10, 0, 0, 6000, 50.00) returning id")
				.params(ME, ranRace).query(Long.class).single();

		somebodyElses = made(sent(post("/api/results"), onTheRace(race, 7100, "https://primer.rs/tudja"), SOMEBODY_ELSE));
		myOther = made(sent(post("/api/results"), onTheRace(race, 7200, "https://primer.rs/druga-moja"), ME));
		mine = made(sent(post("/api/results"), onTheRace(race, 7300, "https://primer.rs/moja"), ME));
	}

	// A CHANGE --------------------------------------------------------------------------------------------

	/**
	 * THE SAME ROW, TO THE END OF THE QUEUE, AND NOBODY IS WRITTEN TO. The other two runs stand as they were, so a
	 * change that reached more than the row it names is heard here.
	 */
	@Test
	void aChangeIsWrittenOnTheRowThatWaitsAndGoesToTheEndOfTheQueue() throws Exception {
		long card = theCardOf(mine);
		String others = asItStands(myOther) + asItStands(somebodyElses);
		long messages = messages();

		MockHttpServletResponse answered = sent(put(at(mine)), Map.of("raceId", anotherRace, "seconds", 6900,
				"link", " https://primer.rs/ispravljena ", "comment", "Pogresna trka"), ME);

		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(200);
		assertThat(made(answered, 200)).isEqualTo(mine);
		assertThat(theCardOf(mine)).isEqualTo(card);
		assertThat(db.sql("select race_id || ' ' || race_date || ' ' || seconds || ' ' || link || ' ' || comment"
						+ " from result_submission where id = ?").param(mine).query(String.class).single())
				.isEqualTo(anotherRace + " 2027-05-06 6900 https://primer.rs/ispravljena Pogresna trka");
		assertThat(db.sql("select subject || ' | ' || body || ' | ' || state from verification where id = ?")
				.param(card).query(String.class).single()).isEqualTo("Brza trka | Pogresna trka | waiting");
		assertThat(asItStands(myOther) + asItStands(somebodyElses)).isEqualTo(others);
		assertThat(runsInTheQueue()).endsWith(card).hasSize(3);
		assertThat(messages()).isEqualTo(messages);
		verifyNoInteractions(postman);
	}

	/** And never to a moment the row has held, whatever the clock of the machine says. */
	@Test
	void aChangeAlwaysMovesTheMomentForward() throws Exception {
		db.sql("update verification set raised_at = clock_timestamp() + interval '1 hour' where id = ?")
				.param(theCardOf(mine)).update();
		Instant before = Instant.parse(servedMomentOf(mine));

		assertThat(sent(put(at(mine)), onTheRace(race, 6900, "https://primer.rs/moja"), ME).getStatus()).isEqualTo(200);
		assertThat(Instant.parse(servedMomentOf(mine))).isEqualTo(before.plusNanos(1000));
	}

	/** Off the calendar onto a race he describes, on an event he typed and on one he chose, and back. */
	@Test
	void aFreshRunMayBeMovedToARaceHeDescribesAndBack() throws Exception {
		assertThat(sent(put(at(mine)), described(Map.of("eventName", "Dogadjaj van kalendara", "eventKind", "race",
				"city", "Negde", "country", "RS")), ME).getStatus()).isEqualTo(200);
		assertThat(theRaceOf(mine)).isEqualTo("- 2027-05-20 Van kalendara length Negde RS 12.5000 100 90 -"
				+ " Dogadjaj van kalendara race");
		assertThat(db.sql("select subject from verification where id = ?").param(theCardOf(mine))
				.query(String.class).single()).isEqualTo("Van kalendara");

		long event = db.sql("select event_id from race where id = ?").param(anotherRace).query(Long.class).single();

		assertThat(sent(put(at(mine)), described(Map.of("eventId", event)), ME).getStatus()).isEqualTo(200);
		assertThat(theRaceOf(mine)).isEqualTo("- 2027-05-20 Van kalendara length - - 12.5000 100 90 " + event
				+ " - race");

		assertThat(sent(put(at(mine)), onTheRace(race, 7000, "https://primer.rs/moja"), ME).getStatus()).isEqualTo(200);
		assertThat(theRaceOf(mine)).isEqualTo(race + " 2027-05-05 - - - - 21.1000 0 0 - - -");
	}

	/** An event that is not there is refused as a send refuses it, and the run stands. */
	@Test
	void anEventThatIsNotThereIsRefused() throws Exception {
		String before = asItStands(mine);

		assertThat(refusal(sent(put(at(mine)), described(Map.of("eventId", 0)), ME), 400))
				.isEqualTo(ResultWriteApi.THE_RACE_IS_NOT_KNOWN);
		assertThat(asItStands(mine)).isEqualTo(before);
	}

	/** Judged by every question a run sent in is judged by, and a refusal leaves the run as it was. */
	@Test
	void whatASendRefusesAChangeRefusesTooAndTheRunStands() throws Exception {
		String before = asItStands(mine);
		long old = race("Prosla sezona", "2026-05-05");
		long ahead = race("Tek dolazi", "2027-07-05");
		Map<String, Map<String, Object>> refused = new HashMap<>();

		refused.put(ResultWriteApi.THE_FORM_IS_NOT_COMPLETE, Map.of("raceId", race, "link", "https://primer.rs/x"));
		refused.put(ResultWriteApi.THE_RACE_IS_OUTSIDE_THE_SEASON, onTheRace(old, 7000, "https://primer.rs/x"));
		refused.put(ResultWriteApi.THE_RACE_HAS_NOT_BEEN_RUN, onTheRace(ahead, 7000, "https://primer.rs/x"));
		refused.put(ResultWriteApi.HE_HAS_A_RESULT_ON_THIS_RACE, onTheRace(ranRace, 7000, "https://primer.rs/x"));
		refused.put(ResultWriteApi.THE_RUN_IS_IMPOSSIBLE, onTheRace(race, 60, "https://primer.rs/x"));
		refused.put("nothingShowsItHappened", onTheRace(race, 7000, ""));

		for (Map.Entry<String, Map<String, Object>> one : refused.entrySet()) {
			assertThat(refusal(sent(put(at(mine)), one.getValue(), ME), 400)).isEqualTo(one.getKey());
			assertThat(asItStands(mine)).as(one.getKey()).isEqualTo(before);
		}

		assertThat(refusal(http.perform(as(ME, put(at(mine)).contentType(MediaType.APPLICATION_JSON).content("nije json")))
				.andReturn().getResponse(), 400)).isEqualTo(ResultWriteApi.THE_FORM_IS_NOT_COMPLETE);
	}

	// A CORRECTION THAT WAITS -----------------------------------------------------------------------------

	/** Its figures change and its race does not, and the counted result stands until a moderator approves it. */
	@Test
	void aCorrectionThatWaitsChangesItsFiguresAndTheResultStands() throws Exception {
		long correction = aCorrection();
		String counted = theResult();

		assertThat(sent(put(at(correction)), figures(5100, "https://primer.rs/nova"), ME).getStatus()).isEqualTo(200);
		assertThat(db.sql("select race_id || ' ' || amends_result_id || ' ' || seconds || ' ' || link"
						+ " from result_submission where id = ?").param(correction).query(String.class).single())
				.isEqualTo(ranRace + " " + myResult + " 5100 https://primer.rs/nova");
		assertThat(theResult()).isEqualTo(counted);

		assertThat(decided(correction, "{\"approved\":true}", servedMomentOf(correction)).getStatus()).isEqualTo(200);
		assertThat(db.sql("select seconds from result where id = ?").param(myResult).query(Integer.class).single())
				.isEqualTo(5100);
	}

	/** PDL, 04.09.2026: the event and the race of a verified result are not his to change. */
	@Test
	void aCorrectionThatWaitsNamesNoRaceAndIsJudgedLikeOne() throws Exception {
		long correction = aCorrection();
		String before = asItStands(correction);

		for (Map<String, Object> race : List.<Map<String, Object>>of(Map.of("raceId", anotherRace),
				Map.of("day", "2027-05-06"), Map.of("raceName", "Druga"), Map.of("eventName", "Drugi"))) {
			Map<String, Object> body = new HashMap<>(figures(5100, "https://primer.rs/nova"));
			body.putAll(race);
			assertThat(refusal(sent(put(at(correction)), body, ME), 400)).isEqualTo(ResultWriteApi.THE_RACE_IS_NAMED_TWICE);
		}

		assertThat(refusal(sent(put(at(correction)), Map.of("link", "https://primer.rs/nova"), ME), 400))
				.isEqualTo(ResultWriteApi.THE_FORM_IS_NOT_COMPLETE);
		assertThat(refusal(sent(put(at(correction)), figures(60, "https://primer.rs/nova"), ME), 400))
				.isEqualTo(ResultWriteApi.THE_RUN_IS_IMPOSSIBLE);
		assertThat(asItStands(correction)).isEqualTo(before);
	}

	// THE PICTURE -----------------------------------------------------------------------------------------

	/** Left out, the picture that is there stays and is the proof with the words; sent, it takes its place. */
	@Test
	void thePictureStaysUnlessAnotherIsSentAndTheOldOneGoesWithItsFile() throws Exception {
		assertThat(withAPicture(mine, onTheRace(race, 7000, ""), "Sat", "prva").getStatus()).isEqualTo(200);

		long first = thePictureOf(mine);

		assertThat(served(mine, "/api/me/result-submissions", ME).path("hasPicture").asBoolean()).isTrue();
		assertThat(served(myOther, "/api/me/result-submissions", ME).path("hasPicture").asBoolean()).isFalse();
		assertThat(Files.readAllBytes(fileOf(first))).isEqualTo(WithoutMetadata.of(aJpeg("prva"), "image/jpeg"));

		assertThat(sent(put(at(mine)), Map.of("raceId", race, "seconds", 6950, "link", "", "comment", "I dalje sat"), ME)
				.getStatus()).isEqualTo(200);
		assertThat(thePictureOf(mine)).isEqualTo(first);
		assertThat(Files.exists(fileOf(first))).isTrue();
		assertThat(refusal(sent(put(at(mine)), onTheRace(race, 6950, ""), ME), 400)).isEqualTo("aPhotographNeverStandsAlone");

		assertThat(withAPicture(mine, onTheRace(race, 6900, ""), "Drugi sat", "druga").getStatus()).isEqualTo(200);

		long second = thePictureOf(mine);
		TheEndOfTheTransaction.broughtForward(db);

		assertThat(second).isNotEqualTo(first);
		assertThat(stands(first)).isFalse();
		assertThat(Files.exists(fileOf(first))).isFalse();
		assertThat(Files.readAllBytes(fileOf(second))).isEqualTo(WithoutMetadata.of(aJpeg("druga"), "image/jpeg"));
	}

	/** A refused change with a picture leaves the picture that waits, on the row and on the disk. */
	@Test
	void aRefusedChangeLeavesThePictureThatWaits() throws Exception {
		assertThat(withAPicture(mine, onTheRace(race, 7000, ""), "Sat", "prva").getStatus()).isEqualTo(200);

		long first = thePictureOf(mine);
		int files = files();

		assertThat(refusal(withAPicture(mine, onTheRace(ranRace, 7000, ""), "Sat", "druga"), 400))
				.isEqualTo(ResultWriteApi.HE_HAS_A_RESULT_ON_THIS_RACE);
		assertThat(refusal(http.perform(as(ME, multipart(HttpMethod.PUT, at(mine))
						.file(new MockMultipartFile("picture", "sat.jpg", "image/jpeg", "nije slika".getBytes(StandardCharsets.UTF_8)))
						.part(new MockPart("run", mapper.writeValueAsBytes(Map.of("raceId", race, "seconds", 7000, "comment", "Sat"))))))
				.andReturn().getResponse(), 400)).isEqualTo(ResultWriteApi.THIS_IS_NOT_A_PICTURE);
		assertThat(thePictureOf(mine)).isEqualTo(first);
		assertThat(Files.exists(fileOf(first))).isTrue();
		assertThat(files()).isEqualTo(files);
	}

	/** Three wait at most (the owner, 28.11.2026); one in place of one of the three is not a fourth. */
	@Test
	void aPictureInPlaceOfOneThatWaitsIsNotAFourth() throws Exception {
		for (long run : List.of(mine, myOther, aCorrection())) {
			assertThat(withAPicture(run, run == mine || run == myOther ? onTheRace(race, 7000, "") : figures(5000, ""), "Sat",
					"jedna od tri " + run).getStatus()).isEqualTo(200);
		}

		assertThat(withAPicture(mine, onTheRace(race, 7000, ""), "Sat", "umesto prve").getStatus()).isEqualTo(200);

		long fourth = made(sent(post("/api/results"), onTheRace(anotherRace, 7000, "https://primer.rs/cetvrta"), ME));
		String before = asItStands(fourth);

		assertThat(refusal(withAPicture(fourth, onTheRace(anotherRace, 7000, ""), "Sat", "cetvrta"), 400))
				.isEqualTo(ResultWriteApi.THREE_PICTURES_WAIT);
		assertThat(asItStands(fourth)).isEqualTo(before);
	}

	/** A file that will not go is the operator's trouble: the member is answered as if it had (PDL P28e). */
	@Test
	void aFileThatWillNotGoIsLoggedAndTheMemberIsAnsweredAsUsual() throws Exception {
		assertThat(withAPicture(mine, onTheRace(race, 7000, ""), "Sat", "prva").getStatus()).isEqualTo(200);

		long photo = thePictureOf(mine);
		Files.delete(fileOf(photo));
		Files.createDirectory(fileOf(photo));
		Files.write(fileOf(photo).resolve("zauzeto"), new byte[] { 1 });

		Logger log = (Logger) LoggerFactory.getLogger(ResultWriteApi.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();
		heard.start();
		log.addAppender(heard);

		try {
			assertThat(takenBack(mine, ME).getStatus()).isEqualTo(204);
		}
		finally {
			log.detachAppender(heard);
			Files.delete(fileOf(photo).resolve("zauzeto"));
			Files.delete(fileOf(photo));
		}

		assertThat(heard.list).hasSize(1);
		assertThat(heard.list.get(0).getLevel()).isEqualTo(Level.WARN);
		assertThat(heard.list.get(0).getFormattedMessage()).contains("photo " + photo + " could not be removed");
	}

	// TAKEN BACK ------------------------------------------------------------------------------------------

	/** The run, the row it waited in, the hold on it and the picture with its file; and nothing else of anybody's. */
	@Test
	void aRunTakenBackLeavesNothingOfItselfAndTouchesNothingElse() throws Exception {
		assertThat(withAPicture(mine, onTheRace(race, 7000, ""), "Sat", "prva").getStatus()).isEqualTo(200);

		long card = theCardOf(mine);
		long photo = thePictureOf(mine);
		String others = asItStands(myOther) + asItStands(somebodyElses);
		long messages = messages();

		assertThat(http.perform(as(THE_MODERATOR, post("/api/verification/" + card + "/hold"))).andReturn().getResponse()
				.getStatus()).isEqualTo(200);

		MockHttpServletResponse gone = takenBack(mine, ME);

		assertThat(gone.getStatus()).isEqualTo(204);
		TheEndOfTheTransaction.broughtForward(db);
		assertThat(db.sql("select (select count(*) from result_submission where id = ?) + (select count(*) from"
						+ " verification where id = ?) + (select count(*) from verification_lock where verification_id = ?)"
						+ " + (select count(*) from photo where id = ?)")
				.params(mine, card, card, photo).query(Long.class).single()).isZero();
		assertThat(Files.exists(fileOf(photo))).isFalse();
		assertThat(asItStands(myOther) + asItStands(somebodyElses)).isEqualTo(others);
		assertThat(messages()).isEqualTo(messages);
		assertThat(takenBack(mine, ME).getStatus()).isEqualTo(404);
		verifyNoInteractions(postman);
	}

	/** Only the correction goes: the result it was about is counted as it was. */
	@Test
	void aCorrectionTakenBackLeavesTheResult() throws Exception {
		long correction = aCorrection();
		String counted = theResult();

		assertThat(takenBack(correction, ME).getStatus()).isEqualTo(204);
		assertThat(db.sql("select count(*) from result_submission where id = ?").param(correction).query(Long.class)
				.single()).isZero();
		assertThat(theResult()).isEqualTo(counted);
	}

	/** The season closes the sending and not his right to delete what is his. */
	@Test
	void aRunOfAClosedSeasonMayStillBeTakenBackAndNotChanged() throws Exception {
		long old = race("Prosla sezona", "2026-05-05");
		db.sql("update result_submission set race_id = ?, race_date = date '2026-05-05' where id = ?")
				.params(old, mine).update();

		assertThat(refusal(sent(put(at(mine)), onTheRace(old, 7000, "https://primer.rs/x"), ME), 400))
				.isEqualTo(ResultWriteApi.THE_RACE_IS_OUTSIDE_THE_SEASON);
		assertThat(takenBack(mine, ME).getStatus()).isEqualTo(204);
	}

	// WHOSE AND WHEN --------------------------------------------------------------------------------------

	@Test
	void aRunThatIsNotHisIsNotThereAndAVisitorIsAskedToSignIn() throws Exception {
		String before = asItStands(somebodyElses);
		Map<String, Object> body = onTheRace(race, 7000, "https://primer.rs/x");

		for (String address : List.of(at(somebodyElses), at(0), "/api/me/result-submissions/rec")) {
			assertThat(sent(put(address), body, ME).getStatus()).as(address).isEqualTo(404);
			assertThat(http.perform(as(ME, delete(address))).andReturn().getResponse().getStatus()).as(address).isEqualTo(404);
		}

		assertThat(sent(put(at(mine)), body, THE_MODERATOR).getStatus()).isEqualTo(404);
		assertThat(takenBack(mine, THE_MODERATOR).getStatus()).isEqualTo(404);
		assertThat(sent(put(at(mine)), body, null).getStatus()).isEqualTo(401);
		assertThat(takenBack(mine, null).getStatus()).isEqualTo(401);
		assertThat(asItStands(somebodyElses)).isEqualTo(before);
	}

	/** Answered, it is neither changed nor taken back, and he is told so. */
	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void aRunAModeratorHasAnsweredIsNeitherChangedNorTakenBack(boolean approved) throws Exception {
		assertThat(decided(mine, approved ? "{\"approved\":true}" : "{\"approved\":false,\"reason\":\"Ne vidi se\"}",
				servedMomentOf(mine)).getStatus()).isEqualTo(200);
		String before = asItStands(mine);

		assertThat(refusal(sent(put(at(mine)), onTheRace(race, 7000, "https://primer.rs/x"), ME), 409))
				.isEqualTo(ResultWriteApi.THE_RUN_IS_ALREADY_DECIDED);
		assertThat(refusal(takenBack(mine, ME), 409)).isEqualTo(ResultWriteApi.THE_RUN_IS_ALREADY_DECIDED);
		assertThat(asItStands(mine)).isEqualTo(before);
	}

	// WHAT THE MODERATOR SAW ------------------------------------------------------------------------------

	/** Neither answer is carried out about a run he has not seen; about the one he has, both are. */
	@ParameterizedTest
	@ValueSource(strings = { "{\"approved\":true}", "{\"approved\":false,\"reason\":\"Ne vidi se\"}" })
	void aDecisionAboutTheRunAsItWasIsRefusedAndOneAboutTheRunAsItIsIsNot(String answer) throws Exception {
		String saw = servedMomentOf(mine);

		assertThat(sent(put(at(mine)), onTheRace(race, 7000, "https://primer.rs/moja"), ME).getStatus()).isEqualTo(200);

		String before = asItStands(mine);

		assertThat(refusal(decided(mine, answer, saw), 409)).isEqualTo(THE_RUN_WAS_CHANGED);
		assertThat(asItStands(mine)).isEqualTo(before);
		assertThat(decided(mine, answer, servedMomentOf(mine)).getStatus()).isEqualTo(200);
	}

	/** A picture added since is a change of the run, and not a form he has left unfilled. */
	@Test
	void aPictureAddedSinceHeLookedIsAChangeOfTheRun() throws Exception {
		String saw = servedMomentOf(mine);

		assertThat(withAPicture(mine, onTheRace(race, 7300, ""), "Sat", "naknadna").getStatus()).isEqualTo(200);
		assertThat(refusal(decided(mine, "{\"approved\":true}", saw), 409)).isEqualTo(THE_RUN_WAS_CHANGED);
	}

	/** Asked of every decision about a run and refused beside any other, never taken and dropped. */
	@Test
	void theMomentIsAskedOfARunAndRefusedBesideAnythingElse() throws Exception {
		assertThat(refusal(decided(mine, "{\"approved\":true}", null), 400)).isEqualTo("Forma nije popunjena.");
		assertThat(refusal(decided(mine, "{\"approved\":false,\"reason\":\"Ne\"}", null), 400)).isEqualTo("Forma nije popunjena.");

		long text = db.sql("insert into verification (queue, competitor_id, subject, body) values ('profiles',"
						+ " (select id from competitor where member_number = ?), 'Biografija', 'Reci') returning id")
				.param(ME).query(Long.class).single();

		assertThat(refusal(onTheCard(text, "{\"approved\":true,\"seenText\":\"Reci\",\"seenRunSentAt\":\""
				+ servedMomentOf(mine) + "\"}"), 400)).isEqualTo("Viđena prijava se zadaje samo uz odluku o prijavi rezultata.");
		assertThat(theCard(text).path("runSentAt").isNull()).isTrue();
	}

	// ASKING ----------------------------------------------------------------------------------------------

	private static String at(long run) {
		return "/api/me/result-submissions/" + run;
	}

	private AbstractMockHttpServletRequestBuilder<?> as(String who, AbstractMockHttpServletRequestBuilder<?> asks) {
		asks.with(csrf());

		return who == null ? asks : asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(who)));
	}

	private MockHttpServletResponse sent(AbstractMockHttpServletRequestBuilder<?> asks, Map<String, Object> body, String who)
			throws Exception {
		return http.perform(as(who, asks.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body))))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse takenBack(long run, String who) throws Exception {
		return http.perform(as(who, delete(at(run)))).andReturn().getResponse();
	}

	private MockHttpServletResponse withAPicture(long run, Map<String, Object> body, String comment, String tail)
			throws Exception {
		Map<String, Object> whole = new HashMap<>(body);
		whole.put("comment", comment);

		return http.perform(as(ME, multipart(HttpMethod.PUT, at(run))
						.file(new MockMultipartFile("picture", "sat.jpg", MediaType.IMAGE_JPEG_VALUE, aJpeg(tail)))
						.part(new MockPart("run", mapper.writeValueAsBytes(whole)))))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse decided(long run, String body, String moment) throws Exception {
		return onTheCard(theCardOf(run), moment == null ? body
				: body.substring(0, body.length() - 1) + ",\"seenRunSentAt\":\"" + moment + "\"}");
	}

	private MockHttpServletResponse onTheCard(long card, String body) throws Exception {
		return http.perform(as(THE_MODERATOR, post("/api/verification/" + card + "/decision")
				.contentType(MediaType.APPLICATION_JSON).content(body))).andReturn().getResponse();
	}

	private static Map<String, Object> onTheRace(long race, int seconds, String link) {
		return Map.of("raceId", race, "seconds", seconds, "link", link);
	}

	private static Map<String, Object> figures(int seconds, String link) {
		return Map.of("distanceKm", "21.10", "ascentM", 0, "descentM", 0, "seconds", seconds, "link", link);
	}

	private static Map<String, Object> described(Map<String, Object> event) {
		Map<String, Object> body = new HashMap<>(Map.of("raceName", " Van kalendara ", "day", "2027-05-20", "raceKind",
				"length", "distanceKm", "12.5", "ascentM", 100, "descentM", 90, "seconds", 4000, "link",
				"https://primer.rs/van"));
		body.putAll(event);

		return body;
	}

	private long made(MockHttpServletResponse answered) throws Exception {
		return made(answered, 201);
	}

	private long made(MockHttpServletResponse answered, int status) throws Exception {
		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(status);

		return mapper.readTree(answered.getContentAsString()).path("id").asLong();
	}

	private long aCorrection() throws Exception {
		MockHttpServletResponse answered = sent(put("/api/results/" + myResult), figures(5500, "https://primer.rs/ispravka"), ME);

		assertThat(answered.getStatus()).isEqualTo(200);
		org.mockito.Mockito.clearInvocations(postman);

		return db.sql("select id from result_submission where amends_result_id = ?").param(myResult).query(Long.class)
				.single();
	}

	// READING THE STATE -----------------------------------------------------------------------------------

	private String refusal(MockHttpServletResponse answered, int status) throws Exception {
		String body = answered.getContentAsString(StandardCharsets.UTF_8);

		assertThat(answered.getStatus()).as(body).isEqualTo(status);

		return mapper.readTree(body).path("reason").asString();
	}

	private JsonNode answer(String address, String who) throws Exception {
		return mapper.readTree(http.perform(as(who, get(address))).andReturn().getResponse()
				.getContentAsString(StandardCharsets.UTF_8));
	}

	private JsonNode served(long id, String address, String who) throws Exception {
		for (JsonNode one : answer(address, who)) {
			if (one.path("id").asLong() == id) {
				return one;
			}
		}

		throw new AssertionError(address + " does not serve " + id);
	}

	private JsonNode theCard(long card) throws Exception {
		return served(card, "/api/verification", THE_MODERATOR);
	}

	/** The moment as the QUEUE serves it, letter by letter, which is what the screen sends back. */
	private String servedMomentOf(long run) throws Exception {
		return theCard(theCardOf(run)).path("runSentAt").asString();
	}

	private List<Long> runsInTheQueue() throws Exception {
		List<Long> cards = new ArrayList<>();

		for (JsonNode one : answer("/api/verification", THE_MODERATOR)) {
			if (!one.path("runSentAt").isNull()) {
				cards.add(one.path("id").asLong());
			}
		}

		return cards;
	}

	private long theCardOf(long run) {
		return db.sql("select id from verification where result_submission_id = ?").param(run).query(Long.class).single();
	}

	private long thePictureOf(long run) {
		return db.sql("select photo_id from verification where result_submission_id = ?").param(run).query(Long.class).single();
	}

	/** Every column of the run and of its row, so „it stands as it was" leaves nothing out. */
	private String asItStands(long run) {
		return db.sql("select rs::text || v::text from result_submission rs join verification v"
				+ " on v.result_submission_id = rs.id where rs.id = ?").param(run).query(String.class).single();
	}

	private String theRaceOf(long run) {
		return db.sql("select concat_ws(' ', coalesce(rs.race_id::text, '-'), rs.race_date, coalesce(rs.race_name, '-'),"
						+ " coalesce(rs.race_kind, '-'), coalesce(rs.city, '-'), coalesce(c.code, '-'), rs.distance_km,"
						+ " rs.ascent_m, rs.descent_m, coalesce(rs.event_id::text, '-'), coalesce(rs.event_name, '-'),"
						+ " coalesce(rs.event_kind, '-')) from result_submission rs left join country c on c.id = rs.country_id"
						+ " where rs.id = ?")
				.param(run).query(String.class).single();
	}

	private String theResult() {
		return db.sql("select r::text from result r where id = ?").param(myResult).query(String.class).single();
	}

	private long messages() {
		return db.sql("select count(*) from message").query(Long.class).single();
	}

	private boolean stands(long photo) {
		return db.sql("select exists(select 1 from photo where id = ?)").param(photo).query(Boolean.class).single();
	}

	private static Path fileOf(long photo) {
		return PHOTOS.resolve(String.valueOf(photo));
	}

	private static int files() {
		return PHOTOS.toFile().list().length;
	}

	// FIXTURE ---------------------------------------------------------------------------------------------

	private void member(String number, String first, String last) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at)"
						+ " values (?, ?, ?, 'F', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " ?, '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-01-01 10:00:00+00')")
				.params(number, first, last, String.format("%016x", 0x9310L + ++issued))
				.update();

		HeldOn.activeAt(db, number, IN_JUNE.atZone(SeasonClock.ZONE));

		String email = number + "@primer.rs";

		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values"
						+ " (?, ?, ?, (select id from role where code = 'competitor'),"
						+ " (select id from competitor where member_number = ?))")
				.params(first, last, email, number).update();

		session(email);
		cookies.put(number, cookies.get(email));
	}

	private void session(String email) {
		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(IN_JUNE.minus(Duration.ofDays(1))),
						Timestamp.from(IN_JUNE), Timestamp.from(IN_JUNE.plus(SessionLife.LASTS)))
				.update();

		cookies.put(email, session.secret());
	}

	private long race(String name, String day) {
		long event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured,"
						+ " description, link) values (?, ?, date '" + day + "',"
						+ " (select id from place where rank = 1), 'race', false, '', '') returning id")
				.params("prijava-ceka-" + String.format("%016x", ++issued), name)
				.query(Long.class).single();

		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m)"
						+ " values (?, ?, false, date '" + day + "', 'length', 0, 21.10, 0, 0) returning id")
				.params(event, name)
				.query(Long.class).single();
	}

	private static byte[] aJpeg(String tail) {
		byte[] rest = tail.getBytes(StandardCharsets.UTF_8);
		byte[] whole = new byte[3 + rest.length];

		whole[0] = (byte) 0xFF;
		whole[1] = (byte) 0xD8;
		whole[2] = (byte) 0xFF;
		System.arraycopy(rest, 0, whole, 3, rest.length);

		return whole;
	}
}
