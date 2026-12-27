package com.btl.portal.web;

import com.btl.portal.domain.calendar.AnotherReader;
import com.jayway.jsonpath.JsonPath;
import net.fortuna.ical4j.model.component.VEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE HOUR OF A START AND THE LIMIT, FROM THE FORM OF THE LEAGUE TO THE PAGE OF THE EVENT AND TO THE PHONE.
 *
 * <p>No two races here start at the same hour or have the same limit, and none of them has the hour a training has, so
 * an hour taken from another race, or from the event, is another figure. All of it is run in Belgrade: the first town of
 * the codebook, where the other cases are, is Shanghai.
 */
class AnHourIsWrittenAndReadTest extends ACalendarOfACase {

	private static final String IN_BELGRADE = "(select %s from place p join country c on c.id = p.country_id"
			+ " where c.code = 'RS' order by p.rank limit 1)";

	@BeforeEach
	void theModeratorEntersEventsAndTheOtherRacesHaveHoursOfTheirOwn() {
		db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?),"
				+ " 'entity:events')").param(A_MODERATOR).update();
		db.sql("update btl_event set place_id = " + IN_BELGRADE.formatted("p.id")).update();
		db.sql("update race set start_time = '07:15', cutoff_seconds = 60").update();
		db.sql("update race set start_time = null, cutoff_seconds = 0 where id = ?").param(hisRace).update();
		aDayPasses();
	}

	// ------------------------------------------------------------------------------ what is sent

	/** @param start  what stands under {@code startTime}, and null to leave both fields out
	 */
	private String aRace(String start, Integer cutoff) {
		return """
				{"eventId": %d, "name": "Maraton", "renamed": true, "date": "2027-03-03", "kind": "length",
				 "limitSeconds": null, "distanceKm": 42.2, "ascentM": 0, "descentM": 0%s}""".formatted(hisEvent,
				start == null ? "" : ", 'startTime': '%s', 'cutoffSeconds': %d".formatted(start, cutoff).replace('\'', '"'));
	}

	/** @param start what stands under {@code startTime}, and null to leave the field out */
	private String anEvent(String kind, String start) {
		return """
				{"name": "Trening na keju", "date": "2027-04-04", "placeId": %d, "city": "", "country": "", "kind": "%s",
				 "featured": false, "description": "", "link": ""%s}""".formatted(
				db.sql(IN_BELGRADE.formatted("p.geonames_id")).query(Long.class).single(), kind,
				start == null ? "" : ", 'startTime': '%s'".formatted(start).replace('\'', '"'));
	}

	private MockHttpServletResponse sends(MockHttpServletRequestBuilder where, String body) throws Exception {
		return as(A_MODERATOR, where.contentType(MediaType.APPLICATION_JSON).content(body));
	}

	private MockHttpServletResponse changesHisRace(String start, int cutoff) throws Exception {
		return sends(put("/api/races/" + hisRace), aRace(start, cutoff));
	}

	private void hisRaceIs(String start, int cutoff) throws Exception {
		assertThat(changesHisRace(start, cutoff).getStatus()).isEqualTo(200);
	}

	private long enteredTraining(String kind, String start) throws Exception {
		assertThat(sends(post("/api/events"), anEvent(kind, start)).getStatus()).isEqualTo(201);

		return db.sql("select max(id) from btl_event").query(Long.class).single();
	}

	private static String reasonIn(MockHttpServletResponse answered) throws Exception {
		assertThat(answered.getStatus()).isEqualTo(400);

		return JsonPath.read(answered.getContentAsString(), "$.reason");
	}

	private Map<String, Object> read(String path, long id) throws Exception {
		List<Map<String, Object>> rows = JsonPath.read(
				http.perform(get(path)).andReturn().getResponse().getContentAsString(), "$[?(@.id == " + id + ")]");

		assertThat(rows).hasSize(1);

		return rows.getFirst();
	}

	private void readsBeside(long race, String start, int cutoff, String end) throws Exception {
		assertThat(read("/api/races", race)).containsEntry("startTime", start).containsEntry("cutoffSeconds", cutoff)
				.containsEntry("endsAt", end);
	}

	private String storedOf(long race) {
		return db.sql("select coalesce(start_time::text, 'none') || ' ' || cutoff_seconds from race where id = ?").param(race)
				.query(String.class).single();
	}

	private String startOf(long event) {
		return db.sql("select coalesce(start_time::text, 'none') from btl_event where id = ?").param(event)
				.query(String.class).single();
	}

	// ------------------------------------------------------------------------------ a race

	@Test
	void whatIsWrittenBesideARaceIsReadBesideItAndBesideNoOther() throws Exception {
		hisRaceIs("09:00", 21600);

		readsBeside(hisRace, "09:00", 21600, "2027-03-03T15:00");
		readsBeside(secondMorning, "07:15", 60, "2027-06-06T07:16");
		assertThat(read("/api/events", hisEvent)).containsEntry("startTime", "");
	}

	@Test
	void bothAreTakenAwayAndEitherStandsWithoutTheOther() throws Exception {
		hisRaceIs("09:00", 21600);
		hisRaceIs("", 7200);
		readsBeside(hisRace, "", 7200, "");

		hisRaceIs("10:30", 0);
		readsBeside(hisRace, "10:30", 0, "");
	}

	@Test
	void aRaceIsEnteredWithThemAndWithoutThem() throws Exception {
		assertThat(sends(post("/api/races"), aRace("08:00", 3600)).getStatus()).isEqualTo(201);
		assertThat(storedOf(db.sql("select max(id) from race").query(Long.class).single())).isEqualTo("08:00:00 3600");

		/* As a page opened before the fields existed enters one. */
		assertThat(sends(post("/api/races"), aRace(null, null)).getStatus()).isEqualTo(201);
		assertThat(storedOf(db.sql("select max(id) from race").query(Long.class).single())).isEqualTo("none 0");
	}

	@ParameterizedTest
	@CsvSource({"9.00, 0, theStartIsNotAnHour", "24:00, 0, theStartIsNotAnHour", "'', -1, theCutoffIsNotOfThisRace",
			"'', 720001, theCutoffIsNotOfThisRace"})
	void whatIsNoHourAndWhatIsNoLimitIsRefusedAndNothingIsWritten(String start, int cutoff, String reason) throws Exception {
		assertThat(reasonIn(changesHisRace(start, cutoff))).isEqualTo(reason);
		assertThat(storedOf(hisRace)).isEqualTo("none 0");
		assertThat(reasonIn(sends(post("/api/races"), aRace(start, cutoff)))).isEqualTo(reason);
	}

	/** The most the form takes, two hundred hours, is taken here too. */
	@Test
	void aCourseMayBeOpenTwoHundredHours() throws Exception {
		hisRaceIs("", 720000);

		assertThat(storedOf(hisRace)).isEqualTo("none 720000");
	}

	/** And the least, the tenth of an hour: under it a limit is refused, where one is said at all. */
	@ParameterizedTest
	@CsvSource({"1", "359"})
	void aCourseIsOpenNoShorterThanTheFormTakes(int cutoff) throws Exception {
		assertThat(reasonIn(changesHisRace("", cutoff))).isEqualTo("theCutoffIsNotOfThisRace");
		assertThat(reasonIn(sends(post("/api/races"), aRace("", cutoff)))).isEqualTo("theCutoffIsNotOfThisRace");
		assertThat(storedOf(hisRace)).isEqualTo("none 0");

		hisRaceIs("", 360);

		assertThat(storedOf(hisRace)).isEqualTo("none 360");
	}

	/** A shorter one already written stays as it is, through an edit that does not move it, and is moved only to one the
	 *  form takes: not to another short one, longer or shorter, and not to the limit another race has. */
	@Test
	void aShortLimitAlreadyWrittenStays() throws Exception {
		db.sql("update race set cutoff_seconds = 200 where id = ?").param(hisRace).update();

		hisRaceIs("09:00", 200);
		assertThat(storedOf(hisRace)).isEqualTo("09:00:00 200");

		for (int another : new int[] {201, 100, 60}) {
			assertThat(reasonIn(changesHisRace("09:00", another))).isEqualTo("theCutoffIsNotOfThisRace");
		}

		assertThat(storedOf(hisRace)).isEqualTo("09:00:00 200");
	}

	private String aTimedRace(int cutoff) {
		return aRace("10:00", cutoff).replace("\"length\"", "\"time\"").replace("\"limitSeconds\": null", "\"limitSeconds\": 86400")
				.replace("\"distanceKm\": 42.2", "\"distanceKm\": null");
	}

	/** What a timed race lasts is its limit: the end is worked out of it, and a second one beside it is refused. */
	@Test
	void aTimedRaceEndsWhenItsTimeRunsOut() throws Exception {
		assertThat(sends(put("/api/races/" + hisRace), aTimedRace(0)).getStatus()).isEqualTo(200);
		readsBeside(hisRace, "10:00", 0, "2027-03-04T10:00");
		assertThat(reasonIn(sends(put("/api/races/" + hisRace), aTimedRace(1)))).isEqualTo("theCutoffIsNotOfThisRace");
	}

	/** As the server before V137 leaves a race with a limit that it has turned into a timed one. */
	@Test
	void aLimitLeftOnATimedRaceIsNotSent() throws Exception {
		assertThat(sends(put("/api/races/" + hisRace), aTimedRace(0)).getStatus()).isEqualTo(200);
		db.sql("update race set cutoff_seconds = 3600 where id = ?").param(hisRace).update();

		readsBeside(hisRace, "10:00", 0, "2027-03-04T10:00");
	}

	@Test
	void theRaceMovedWithItsEventKeepsItsHour() throws Exception {
		hisRaceIs("09:00", 21600);

		assertThat(sends(put("/api/events/" + hisEvent), anEvent("race", null)).getStatus()).isEqualTo(200);
		assertThat(read("/api/races", hisRace)).containsEntry("date", "2027-04-04");
		readsBeside(hisRace, "09:00", 21600, "2027-04-04T15:00");
	}

	// ------------------------------------------------------------------------------ a training

	@ParameterizedTest
	@CsvSource({"training", "gathering"})
	void aTrainingAndAGatheringHaveAnHourOfTheirOwn(String kind) throws Exception {
		long entered = enteredTraining(kind, "18:30");

		assertThat(read("/api/events", entered)).containsEntry("startTime", "18:30");

		/* Left out by a page opened before the field existed, it stands; sent empty, it goes. */
		assertThat(sends(put("/api/events/" + entered), anEvent(kind, null)).getStatus()).isEqualTo(200);
		assertThat(startOf(entered)).isEqualTo("18:30:00");
		assertThat(sends(put("/api/events/" + entered), anEvent(kind, "07:00")).getStatus()).isEqualTo(200);
		assertThat(startOf(entered)).isEqualTo("07:00:00");
		assertThat(sends(put("/api/events/" + entered), anEvent(kind, "")).getStatus()).isEqualTo(200);
		assertThat(startOf(entered)).isEqualTo("none");
	}

	/** The words of the entry are read by the kind, so a change of the kind alone brings the entry again. */
	@Test
	void theKindChangedAloneMovesTheNumberOfTheEntry() throws Exception {
		String address = addressOf(THE_ASKER, "whole");
		long entered = enteredTraining("training", "18:30");
		aDayPasses();
		int number = numberOf(eventsAt(address).get(entered));

		assertThat(sends(put("/api/events/" + entered), anEvent("gathering", "18:30")).getStatus()).isEqualTo(200);

		assertThat(numberOf(eventsAt(address).get(entered))).isGreaterThan(number);
	}

	@Test
	void anEventThatHoldsRacesHasNoHourOfItsOwn() throws Exception {
		assertThat(reasonIn(sends(post("/api/events"), anEvent("race", "18:30")))).isEqualTo("theStartBelongsToTheRaces");
		assertThat(reasonIn(sends(put("/api/events/" + hisEvent), anEvent("race", "18:30"))))
				.isEqualTo("theStartBelongsToTheRaces");
		assertThat(sends(put("/api/events/" + hisEvent), anEvent("race", "")).getStatus()).isEqualTo(200);
		assertThat(reasonIn(sends(post("/api/events"), anEvent("training", "18.30")))).isEqualTo("theStartIsNotAnHour");
	}

	@Test
	void aTrainingThatBecomesARaceKeepsNoHour() throws Exception {
		long entered = enteredTraining("training", "18:30");

		assertThat(sends(put("/api/events/" + entered), anEvent("race", null)).getStatus()).isEqualTo(200);
		assertThat(startOf(entered)).isEqualTo("none");
	}

	/** Left by an older server that turned it into a race: the hour stands in the row and is read by nobody. */
	@Test
	void anHourLeftOnAnEventThatHoldsRacesIsNotRead() throws Exception {
		long bare = event("bez-trke", "Bez trke", "2027-01-05");
		db.sql("update btl_event set start_time = '18:30' where id = ?").param(bare).update();

		assertThat(read("/api/events", bare)).containsEntry("startTime", "");
		assertThat(AnotherReader.said(eventsAt(addressOf(THE_ASKER, "whole")).get(bare), "DTSTART")).isEqualTo("20270105");
	}

	// ------------------------------------------------------------------------------ the moment a list goes by

	private void startsAt(long race, String start) {
		db.sql("update race set start_time = ?::time where id = ?").params(start, race).update();
	}

	private void heldIn(String country) {
		db.sql("update btl_event set place_id = (select p.id from place p join country c on c.id = p.country_id"
				+ " where c.code = ? order by p.rank limit 1)").param(country).update();
	}

	/** The second morning starts earlier in the day than the first, and another race of the first earlier than both. */
	@Test
	void anEventStartsWithTheFirstRaceOfItsFirstDay() throws Exception {
		startsAt(firstMorning, "09:00");
		startsAt(secondMorning, "06:00");

		assertThat(read("/api/events", twoDays)).containsEntry("startsAt", "2027-06-05T07:00:00Z");
		assertThat(read("/api/races", firstMorning)).containsEntry("startsAt", "2027-06-05T07:00:00Z");
		assertThat(read("/api/races", secondMorning)).containsEntry("startsAt", "2027-06-06T04:00:00Z");

		startsAt(race(twoDays, "Rana", "2027-06-05"), "07:30");
		race(twoDays, "Bez sata", "2027-06-05");

		assertThat(read("/api/events", twoDays)).containsEntry("startsAt", "2027-06-05T05:30:00Z");
	}

	/** By the clock of the country, winter's too, and nothing where a country has more than one. */
	@Test
	void theMomentIsByTheClockOfTheCountry() throws Exception {
		startsAt(hisRace, "09:00");
		startsAt(firstMorning, "09:00");

		assertThat(read("/api/events", hisEvent)).containsEntry("startsAt", "2027-03-03T08:00:00Z");

		heldIn("GB");

		assertThat(read("/api/events", hisEvent)).containsEntry("startsAt", "2027-03-03T09:00:00Z");
		assertThat(read("/api/events", twoDays)).containsEntry("startsAt", "2027-06-05T08:00:00Z");
		assertThat(read("/api/races", firstMorning)).containsEntry("startsAt", "2027-06-05T08:00:00Z");

		heldIn("US");

		assertThat(read("/api/events", hisEvent)).containsEntry("startsAt", "");
		assertThat(read("/api/races", hisRace)).containsEntry("startsAt", "").containsEntry("startTime", "09:00");
	}

	/** A race without an hour gives its event none, and the hour an older server left on the event is not read here either. */
	@Test
	void withoutAnHourThereIsNoMoment() throws Exception {
		db.sql("update btl_event set start_time = '18:30' where id = ?").param(hisEvent).update();

		assertThat(read("/api/events", hisEvent)).containsEntry("startsAt", "");
		assertThat(read("/api/races", hisRace)).containsEntry("startsAt", "");
	}

	@ParameterizedTest
	@CsvSource({"training", "gathering"})
	void aTrainingAndAGatheringStartAtTheirOwnHour(String kind) throws Exception {
		long entered = enteredTraining(kind, "18:30");

		assertThat(read("/api/events", entered)).containsEntry("date", "2027-04-04")
				.containsEntry("startsAt", "2027-04-04T16:30:00Z");

		assertThat(sends(put("/api/events/" + entered), anEvent(kind, "")).getStatus()).isEqualTo(200);
		assertThat(read("/api/events", entered)).containsEntry("startsAt", "");
	}

	// ------------------------------------------------------------------------------ who may

	@Test
	void nobodyElseWritesThem() throws Exception {
		for (Map.Entry<String, String> one : Map.of("/api/races/" + hisRace, aRace("09:00", 21600),
				"/api/events/" + hisEvent, anEvent("training", "18:30")).entrySet()) {
			assertThat(http.perform(put(one.getKey()).contentType(MediaType.APPLICATION_JSON).content(one.getValue())
					.with(csrf())).andReturn().getResponse().getStatus()).isEqualTo(401);
			assertThat(as(THE_ASKER, put(one.getKey()).contentType(MediaType.APPLICATION_JSON).content(one.getValue()))
					.getStatus()).isEqualTo(404);
		}

		assertThat(storedOf(hisRace)).isEqualTo("none 0");
		assertThat(startOf(hisEvent)).isEqualTo("none");
	}

	// ------------------------------------------------------------------------------ the phone

	private VEvent hisAt(String address) throws Exception {
		return eventsAt(address).get(hisEvent);
	}

	private static void stands(VEvent one, String from, String to) {
		assertThat(AnotherReader.said(one, "DTSTART")).isEqualTo(from);
		assertThat(AnotherReader.said(one, "DTEND")).isEqualTo(to);
	}

	/** One entry under one name the whole time: over the day, at the hour, at another, longer, and over the day again. */
	@Test
	void theEntryInThePhoneFollowsTheHourUnderTheSameNameAndAHigherNumber() throws Exception {
		record Step(String start, int cutoff, String from, String to, String said) {
		}

		String address = addressOf(THE_ASKER, "mine");

		stands(hisAt(address), "20270303", "20270304");

		for (Step step : List.of(
				new Step("09:00", 0, "20270303T080000Z", "20270303T140000Z", "start 9:00, 42,2 km"),
				new Step("10:00", 0, "20270303T090000Z", "20270303T150000Z", "start 10:00, 42,2 km"),
				new Step("10:00", 18000, "20270303T090000Z", "20270303T140000Z", "start 10:00, 42,2 km, limit 5 h"),
				new Step("", 18000, "20270303", "20270304", "42,2 km, limit 5 h"))) {
			aDayPasses();

			int number = numberOf(hisAt(address));

			hisRaceIs(step.start(), step.cutoff());

			Map<Long, VEvent> events = eventsAt(address);
			VEvent his = events.get(hisEvent);

			assertThat(events).as("one entry of it").containsOnlyKeys(hisEvent);
			stands(his, step.from(), step.to());
			assertThat(AnotherReader.said(his, "DESCRIPTION")).startsWith("Maraton: " + step.said() + "\n");
			assertThat(numberOf(his)).as(step.toString()).isGreaterThan(number);
		}
	}

	/** A save that changes nothing does not bring the entry again. */
	@Test
	void theSameHourSavedAgainMovesNoNumber() throws Exception {
		String address = addressOf(THE_ASKER, "mine");
		hisRaceIs("09:00", 21600);
		int number = numberOf(hisAt(address));

		hisRaceIs("09:00", 21600);

		assertThat(numberOf(hisAt(address))).isEqualTo(number);
	}

	/** He runs one of two on one day: his phone stands at its hour, and the whole calendar from the first to the last. */
	@Test
	void whoChoseOneOfTwoRacesHasItsHourAndTheWholeCalendarHasBoth() throws Exception {
		db.sql("update race set date = date '2027-06-05', start_time = '11:00', cutoff_seconds = 7200 where id = ?")
				.param(secondMorning).update();
		going(secondMorning, ASKER);

		String address = addressOf(THE_ASKER, "mine");

		stands(eventsAt(address).get(twoDays), "20270605T090000Z", "20270605T110000Z");

		chooses(THE_ASKER, "whole");

		stands(eventsAt(address).get(twoDays), "20270605T051500Z", "20270605T110000Z");
	}

	/** Over two days it stays over both, and says when each of them starts. */
	@Test
	void anEventOfTwoDaysStaysOverThemAndSaysTheHours() throws Exception {
		VEvent both = eventsAt(addressOf(THE_ASKER, "whole")).get(twoDays);

		stands(both, "20270605", "20270607");
		assertThat(AnotherReader.said(both, "DESCRIPTION")).startsWith("Prvo jutro (5.6.): start 7:15, 10 km");
	}

	/** At nine in Athens it is eight in Belgrade; and across the ocean the portal does not know whose nine it is. */
	@ParameterizedTest
	@CsvSource({"GR, 20270303T070000Z", "GB, 20270303T090000Z", "US, 20270303"})
	void aRaceAbroadStandsByTheClockOfItsCountry(String country, String start) throws Exception {
		db.sql("update btl_event set place_id = null, city = 'Mesto', country_id = (select id from country where code = ?)"
				+ " where id = ?").params(country, hisEvent).update();
		hisRaceIs("09:00", 3600);

		assertThat(AnotherReader.said(hisAt(addressOf(THE_ASKER, "mine")), "DTSTART")).isEqualTo(start);
		readsBeside(hisRace, "09:00", 3600, "2027-03-03T10:00");
	}

	/** The clocks of Belgrade move on the night of 28.03.2027: six hours from eleven end at six, on the page and in the phone. */
	@Test
	void aRaceOverTheNightTheClocksMoveEndsAtTheSameMomentInBoth() throws Exception {
		db.sql("update race set date = date '2027-03-27', start_time = '23:00', cutoff_seconds = 21600 where id = ?")
				.param(hisRace).update();

		readsBeside(hisRace, "23:00", 21600, "2027-03-28T06:00");
		stands(hisAt(addressOf(THE_ASKER, "mine")), "20270327T220000Z", "20270328T040000Z");
	}

	/** The same night in Türkiye, whose clocks do not move: the end is worked out by the clock of the race and not by ours. */
	@Test
	void aRaceOverThatNightWhereTheClocksStandStillEndsAnHourEarlierByItsClock() throws Exception {
		db.sql("update btl_event set place_id = null, city = 'Mesto', country_id = (select id from country where code = 'TR')"
				+ " where id = ?").param(hisEvent).update();
		db.sql("update race set date = date '2027-03-27', start_time = '23:00', cutoff_seconds = 21600 where id = ?")
				.param(hisRace).update();

		readsBeside(hisRace, "23:00", 21600, "2027-03-28T05:00");
	}

	@Test
	void aTrainingStandsAtItsHour() throws Exception {
		String address = addressOf(THE_ASKER, "whole");
		long entered = enteredTraining("training", "18:30");

		stands(eventsAt(address).get(entered), "20270404T163000Z", "20270404T183000Z");
		aDayPasses();

		int number = numberOf(eventsAt(address).get(entered));

		sends(put("/api/events/" + entered), anEvent("training", "19:00"));

		stands(eventsAt(address).get(entered), "20270404T170000Z", "20270404T190000Z");
		assertThat(numberOf(eventsAt(address).get(entered))).isGreaterThan(number);
	}

	/** Deleted at its hour, it is cancelled over its day under the same name, which takes it out of the phone. */
	@Test
	void anEventWithAnHourIsCancelledOverItsDay() throws Exception {
		String address = addressOf(THE_ASKER, "mine");
		hisRaceIs("09:00", 3600);
		int number = numberOf(hisAt(address));

		db.sql("delete from btl_event where id = ?").param(hisEvent).update();

		assertThat(AnotherReader.said(hisAt(address), "STATUS")).isEqualTo("CANCELLED");
		stands(hisAt(address), "20270303", "20270304");
		assertThat(numberOf(hisAt(address))).isGreaterThan(number);
	}
}
