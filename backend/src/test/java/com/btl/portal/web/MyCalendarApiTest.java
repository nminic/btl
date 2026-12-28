package com.btl.portal.web;

import com.btl.portal.domain.calendar.AnotherReader;
import net.fortuna.ical4j.model.component.VEvent;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/** What the phone finds at the address: which races, on which days, under which number, and what it is refused. */
@ExtendWith(OutputCaptureExtension.class)
class MyCalendarApiTest extends ACalendarOfACase {

	@org.springframework.beans.factory.annotation.Autowired
	private EventWriteApi events;

	@org.springframework.beans.factory.annotation.Autowired
	private ATownFromTheCodebookOrTyped entered;

	@org.springframework.beans.factory.annotation.Autowired
	private TownNamed changed;

	// -------------------------------------------------------------------------- what is in it

	@Test
	void theFirstChoiceCarriesTheRacesHeSaidHeIsGoingToAndNoOther() throws Exception {
		Map<Long, VEvent> events = eventsAt(addressOf(THE_ASKER, "mine"));

		assertThat(events).containsOnlyKeys(hisEvent);

		VEvent his = events.get(hisEvent);

		assertThat(AnotherReader.said(his, "SUMMARY")).isEqualTo("Njegova trka, jutarnja");
		assertThat(AnotherReader.said(his, "DTSTART")).isEqualTo("20270303");
		assertThat(AnotherReader.said(his, "DTEND")).isEqualTo("20270304");
		assertThat(AnotherReader.said(his, "STATUS")).isEqualTo("CONFIRMED");
		assertThat(AnotherReader.said(his, "LOCATION")).isEqualTo(db.sql("select p.name || ', ' || c.name from place p"
				+ " join country c on c.id = p.country_id where p.rank = 1").query(String.class).single());
		assertThat(AnotherReader.said(his, "DESCRIPTION"))
				.isEqualTo("Njegovih 10: 10 km, uspon 120 m\n" + PORTAL + "/sr/kalendar/njegova-trka");
		assertThat(AnotherReader.said(his, "URL")).isEqualTo(PORTAL + "/sr/kalendar/njegova-trka");
	}

	@Test
	void theOtherChoiceCarriesTheWholeCalendarWithEveryDayOfIt() throws Exception {
		long withoutARace = event("bez-trke", "Bez trke", "2027-01-05");
		Map<Long, VEvent> events = eventsAt(addressOf(THE_ASKER, "whole"));

		assertThat(events).containsKeys(othersEvent, hisEvent, twoDays, withoutARace);
		assertThat(AnotherReader.said(events.get(twoDays), "DTSTART")).isEqualTo("20270605");
		assertThat(AnotherReader.said(events.get(twoDays), "DTEND")).isEqualTo("20270607");
		assertThat(AnotherReader.said(events.get(twoDays), "DESCRIPTION")).isEqualTo("Prvo jutro (5.6.): 10 km, uspon 120 m\n"
				+ "Drugo jutro (6.6.): 10 km, uspon 120 m\n" + PORTAL + "/sr/kalendar/dva-jutra");
		assertThat(AnotherReader.said(events.get(withoutARace), "DTSTART")).isEqualTo("20270105");
		assertThat(AnotherReader.said(events.get(withoutARace), "DESCRIPTION"))
				.isEqualTo(PORTAL + "/sr/kalendar/bez-trke");
	}

	/** He is going to the race of the second day, so his phone shows that day and that race, and not the first. */
	@Test
	void anEventOfTwoDaysIsInHisCalendarOnTheDayHeRuns() throws Exception {
		going(firstMorning, SOMEBODY_ELSE);
		String address = addressOf(THE_ASKER, "mine");

		saysHeIsGoing(THE_ASKER, secondMorning);

		VEvent second = eventsAt(address).get(twoDays);

		assertThat(AnotherReader.said(second, "DTSTART")).isEqualTo("20270606");
		assertThat(AnotherReader.said(second, "DTEND")).isEqualTo("20270607");
		assertThat(AnotherReader.said(second, "DESCRIPTION")).startsWith("Drugo jutro: ").doesNotContain("Prvo jutro");

		saysHeIsGoing(THE_ASKER, firstMorning);

		assertThat(AnotherReader.said(eventsAt(address).get(twoDays), "DTSTART")).isEqualTo("20270605");
	}

	@Test
	void whatHeSaysAndTakesBackIsInTheCalendarAndOutOfItUnderAHigherNumber() throws Exception {
		String address = addressOf(THE_ASKER, "mine");
		int atFirst = numberOf(eventsAt(address).get(hisEvent));

		saysHeIsGoing(THE_ASKER, firstMorning);

		Map<Long, VEvent> withIt = eventsAt(address);

		assertThat(withIt).containsOnlyKeys(hisEvent, twoDays);
		assertThat(numberOf(withIt.get(hisEvent))).isGreaterThan(atFirst);

		saysHeIsNotGoing(THE_ASKER, firstMorning);

		Map<Long, VEvent> without = eventsAt(address);

		assertThat(without).as("it leaves without a cancellation, because the race stands").containsOnlyKeys(hisEvent);
		assertThat(numberOf(without.get(hisEvent))).isGreaterThan(numberOf(withIt.get(hisEvent)));
	}

	/** Said again, or taken back where it was not said, nothing changed and no number moves; nor by what another says. */
	@Test
	void nothingThatChangesNothingMovesTheNumber() throws Exception {
		String address = addressOf(THE_ASKER, "mine");
		byte[] before = reads(address).getContentAsByteArray();

		saysHeIsGoing(THE_ASKER, hisRace);
		saysHeIsNotGoing(THE_ASKER, firstMorning);
		saysHeIsGoing(THE_OTHER, secondMorning);
		db.sql("update btl_event set description = 'Drugi opis', featured = true, link = 'https://primer.rs' where id = ?")
				.param(hisEvent).update();
		db.sql("update race set descent_m = 77 where id = ?").param(hisRace).update();

		assertThat(reads(address).getContentAsByteArray()).isEqualTo(before);
	}

	/** Twelve months back from the day in Belgrade, by the last day of what HE sees. */
	@ParameterizedTest
	@ValueSource(strings = {"mine", "whole"})
	void whatWasRunIsKeptForTwelveMonths(String contents) throws Exception {
		long justIn = event("pre-godinu", "Pre godinu dana", "2025-09-15");
		going(race(justIn, "Pre godinu", "2025-09-15"), ASKER);
		long justOut = event("dan-ranije", "Dan ranije", "2025-09-14");
		going(race(justOut, "Dan ranije", "2025-09-14"), ASKER);
		long endedIn = event("na-granici", "Na granici", "2025-09-14");
		race(endedIn, "Prvi dan", "2025-09-14");
		going(race(endedIn, "Drugi dan", "2025-09-15"), ASKER);

		assertThat(eventsAt(addressOf(THE_ASKER, contents))).containsKeys(justIn, endedIn, hisEvent)
				.doesNotContainKey(justOut);
	}

	// ------------------------------------------------------------------------------ what changes

	@Test
	void whatChangesKeepsItsNameInThePhoneAndCarriesAHigherNumber() throws Exception {
		String address = addressOf(THE_ASKER, "mine");
		aDayPasses();
		int number = numberOf(eventsAt(address).get(hisEvent));

		for (String change : List.of(
				"update btl_event set name = 'Preimenovana' where id = %d".formatted(hisEvent),
				"update btl_event set slug = 'druga-adresa' where id = %d".formatted(hisEvent),
				"update btl_event set place_id = (select id from place where rank = 2) where id = %d".formatted(hisEvent),
				"update btl_event set place_id = null, city = 'Selo', country_id = (select id from country where code = 'RS')"
						+ " where id = %d".formatted(hisEvent),
				"update btl_event set country_id = (select id from country where code = 'HR') where id = %d".formatted(hisEvent),
				"update race set name = 'Druga staza' where id = %d".formatted(hisRace),
				"update race set distance_km = 12.5 where id = %d".formatted(hisRace),
				"update race set ascent_m = 0 where id = %d".formatted(hisRace),
				"insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
						+ " values (%d, 'Dodata', false, date '2027-03-03', 'length', 0, 5, 0, 0)".formatted(hisEvent),
				"delete from race where name = 'Dodata' and event_id = %d".formatted(hisEvent),
				"with moved as (update btl_event set date = date '2027-04-04' where id = %1$d)".formatted(hisEvent)
						+ " update race set date = date '2027-04-04' where event_id = %d".formatted(hisEvent))) {
			assertThat(db.sql(change).update()).as(change).isPositive();

			Map<Long, VEvent> events = eventsAt(address);

			assertThat(events).as("the same event under the same name: %s", change).containsOnlyKeys(hisEvent);
			assertThat(numberOf(events.get(hisEvent))).as(change).isGreaterThan(number);

			number = numberOf(events.get(hisEvent));
		}

		VEvent atTheEnd = eventsAt(address).get(hisEvent);

		assertThat(AnotherReader.said(atTheEnd, "SUMMARY")).isEqualTo("Preimenovana");
		assertThat(AnotherReader.said(atTheEnd, "DTSTART")).isEqualTo("20270404");
		assertThat(AnotherReader.said(atTheEnd, "URL")).endsWith("/sr/kalendar/druga-adresa");
		assertThat(AnotherReader.said(atTheEnd, "LOCATION")).isEqualTo("Selo, Hrvatska");
		assertThat(AnotherReader.said(atTheEnd, "DESCRIPTION")).startsWith("Druga staza: 12,5 km\n");
	}

	@Test
	void aDeletedEventIsToldAsCancelledAndNotTakenAwayWithoutAWord() throws Exception {
		going(secondMorning, ASKER);
		String mine = addressOf(THE_ASKER, "mine");
		String anothers = addressOf(THE_OTHER, "mine");
		int number = numberOf(eventsAt(mine).get(twoDays));

		db.sql("delete from btl_event where id = ?").param(twoDays).update();

		Map<Long, VEvent> events = eventsAt(mine);
		VEvent gone = events.get(twoDays);

		assertThat(events).containsOnlyKeys(twoDays, hisEvent);
		assertThat(AnotherReader.said(gone, "STATUS")).isEqualTo("CANCELLED");
		assertThat(AnotherReader.said(gone, "SUMMARY")).isEqualTo("Dva jutra");
		assertThat(AnotherReader.said(gone, "DTSTART")).as("the day HE was running").isEqualTo("20270606");
		assertThat(numberOf(gone)).isGreaterThan(number);
		assertThat(AnotherReader.said(events.get(hisEvent), "STATUS")).isEqualTo("CONFIRMED");
		assertThat(eventsAt(anothers)).as("it was never in this one").containsOnlyKeys(othersEvent);
	}

	/** In the whole calendar for whoever had it then, and never for whoever chose it since: it was never in his phone. */
	@Test
	void theWholeCalendarIsToldOfWhatWasDeletedWhileItWasTheWholeOne() throws Exception {
		String whole = addressOf(THE_ASKER, "whole");
		String anothers = addressOf(THE_OTHER, "mine");

		db.sql("delete from btl_event where id = ?").param(twoDays).update();

		VEvent gone = eventsAt(whole).get(twoDays);

		assertThat(AnotherReader.said(gone, "STATUS")).isEqualTo("CANCELLED");
		assertThat(AnotherReader.said(gone, "DTSTART")).isEqualTo("20270605");
		assertThat(AnotherReader.said(gone, "DTEND")).isEqualTo("20270607");

		chooses(THE_OTHER, "whole");
		assertThat(eventsAt(anothers)).containsKeys(othersEvent, hisEvent).doesNotContainKey(twoDays);

		chooses(THE_ASKER, "mine");
		assertThat(eventsAt(whole)).as("he was not going to it").containsOnlyKeys(hisEvent);
	}

	@Test
	void anEventWithoutARaceIsCancelledOnItsOwnDay() throws Exception {
		long withoutARace = event("bez-trke", "Bez trke", "2027-01-05");
		String whole = addressOf(THE_ASKER, "whole");

		db.sql("delete from btl_event where id = ?").param(withoutARace).update();

		assertThat(AnotherReader.said(eventsAt(whole).get(withoutARace), "DTSTART")).isEqualTo("20270105");
		assertThat(AnotherReader.said(eventsAt(whole).get(withoutARace), "DTEND")).isEqualTo("20270106");
	}

	/** The race goes and the event stays: whoever has another race of it keeps the event, whoever has none is told. */
	@Test
	void aDeletedRaceIsCancelledForWhoeverHasNoOtherOfTheSameEvent() throws Exception {
		going(firstMorning, ASKER);
		going(firstMorning, SOMEBODY_ELSE);
		going(secondMorning, SOMEBODY_ELSE);
		String his = addressOf(THE_ASKER, "mine");
		String anothers = addressOf(THE_OTHER, "mine");
		int number = numberOf(eventsAt(his).get(twoDays));

		db.sql("update btl_event set date = date '2027-06-05' where id = ?").param(twoDays).update();
		db.sql("delete from race where id = ?").param(firstMorning).update();

		VEvent toldTo = eventsAt(his).get(twoDays);
		VEvent keptBy = eventsAt(anothers).get(twoDays);

		assertThat(AnotherReader.said(toldTo, "STATUS")).isEqualTo("CANCELLED");
		assertThat(AnotherReader.said(toldTo, "DTSTART")).isEqualTo("20270605");
		assertThat(numberOf(toldTo)).isGreaterThan(number);
		assertThat(AnotherReader.said(keptBy, "STATUS")).isEqualTo("CONFIRMED");
		assertThat(AnotherReader.said(keptBy, "DTSTART")).isEqualTo("20270606");

		/* AND NOTHING WAS LEFT BEHIND FOR HIM: the living entry would hide it until he says he is not going. */
		saysHeIsNotGoing(THE_OTHER, secondMorning);

		assertThat(eventsAt(anothers)).as("the event stands, and he is going to none of it").doesNotContainKey(twoDays);
	}

	/** Deleted before he took the whole calendar, and HIS then: it goes on being cancelled and does not vanish. */
	@Test
	void whatWasHisIsStillToldWhenHeTakesTheWholeCalendar() throws Exception {
		going(firstMorning, ASKER);
		String his = addressOf(THE_ASKER, "mine");
		String anothers = addressOf(THE_OTHER, "mine");
		db.sql("delete from btl_event where id = ?").param(twoDays).update();
		aDayPasses();

		chooses(THE_ASKER, "whole");
		chooses(THE_OTHER, "whole");

		assertThat(AnotherReader.said(eventsAt(his).get(twoDays), "STATUS")).isEqualTo("CANCELLED");
		assertThat(eventsAt(anothers)).as("it was never in his").doesNotContainKey(twoDays);
	}

	/** One UID stands once: told of a deleted race and going to another of the same event, he has the living one. */
	@Test
	void theLivingOneStandsWhereHeWasToldOfADeletedOne() throws Exception {
		going(firstMorning, ASKER);
		String his = addressOf(THE_ASKER, "mine");
		db.sql("delete from race where id = ?").param(firstMorning).update();
		aDayPasses();
		int cancelled = numberOf(eventsAt(his).get(twoDays));

		saysHeIsGoing(THE_ASKER, secondMorning);

		VEvent again = eventsAt(his).get(twoDays);

		assertThat(AnotherReader.said(again, "STATUS")).isEqualTo("CONFIRMED");
		assertThat(numberOf(again)).isGreaterThan(cancelled);

		db.sql("delete from btl_event where id = ?").param(twoDays).update();

		VEvent goneToo = eventsAt(his).get(twoDays);

		assertThat(AnotherReader.said(goneToo, "STATUS")).isEqualTo("CANCELLED");
		assertThat(AnotherReader.said(goneToo, "DTSTART")).as("the day he had last").isEqualTo("20270606");
		assertThat(numberOf(goneToo)).isGreaterThan(numberOf(again));
	}

	// ------------------------------------------------------- what stands is never told as cancelled

	/**
	 * He said another race of the event and took it back: the event is run, and he left it himself. What another member
	 * was told of the same event, and what this one was told of another, stay.
	 */
	@Test
	void anEventHeCameBackToAndThenLeftHimselfIsNotCancelled() throws Exception {
		going(firstMorning, ASKER);
		going(firstMorning, SOMEBODY_ELSE);
		String his = addressOf(THE_ASKER, "mine");
		String anothers = addressOf(THE_OTHER, "mine");
		db.sql("delete from race where id = ?").param(firstMorning).update();
		race(hisEvent, "Ostaje", "2027-03-03");
		db.sql("delete from race where id = ?").param(hisRace).update();

		saysHeIsGoing(THE_ASKER, secondMorning);
		saysHeIsNotGoing(THE_ASKER, secondMorning);

		Map<Long, VEvent> events = eventsAt(his);

		assertThat(events).containsOnlyKeys(hisEvent);
		assertThat(AnotherReader.said(events.get(hisEvent), "STATUS")).isEqualTo("CANCELLED");
		assertThat(AnotherReader.said(eventsAt(anothers).get(twoDays), "STATUS")).isEqualTo("CANCELLED");
	}

	/** In the whole calendar the event stood, so going back to his own races takes it out without a cancellation. */
	@Test
	void anEventThatStoodInTheWholeCalendarLeavesHisOwnWithoutACancellation() throws Exception {
		going(firstMorning, ASKER);
		going(firstMorning, SOMEBODY_ELSE);
		String his = addressOf(THE_ASKER, "whole");
		String anothers = addressOf(THE_OTHER, "mine");
		db.sql("delete from race where id = ?").param(firstMorning).update();
		db.sql("delete from btl_event where id = ?").param(hisEvent).update();

		chooses(THE_ASKER, "mine");

		Map<Long, VEvent> events = eventsAt(his);

		assertThat(events).as("the deleted event is still told, the standing one is not").containsOnlyKeys(hisEvent);
		assertThat(AnotherReader.said(eventsAt(anothers).get(twoDays), "STATUS")).as("another member's")
				.isEqualTo("CANCELLED");
	}

	/** In the whole calendar the event stands without the race he was going to, so it is there once and confirmed. */
	@Test
	void theWholeCalendarKeepsAStandingEventWhoseRaceOfHisWasDeleted() throws Exception {
		going(firstMorning, ASKER);
		String whole = addressOf(THE_ASKER, "whole");

		db.sql("delete from race where id = ?").param(firstMorning).update();

		assertThat(AnotherReader.said(eventsAt(whole).get(twoDays), "STATUS")).isEqualTo("CONFIRMED");
	}

	/** And the same where he was told first and took the whole calendar after. */
	@Test
	void aDeletedRaceToldBeforeTheWholeCalendarIsNotToldAgainAfterIt() throws Exception {
		going(firstMorning, ASKER);
		going(firstMorning, SOMEBODY_ELSE);
		String his = addressOf(THE_ASKER, "mine");
		String anothers = addressOf(THE_OTHER, "mine");
		db.sql("delete from race where id = ?").param(firstMorning).update();
		assertThat(AnotherReader.said(eventsAt(his).get(twoDays), "STATUS")).isEqualTo("CANCELLED");
		chooses(THE_ASKER, "mine");
		assertThat(AnotherReader.said(eventsAt(his).get(twoDays), "STATUS")).as("the choice that stood, again")
				.isEqualTo("CANCELLED");

		chooses(THE_ASKER, "whole");
		chooses(THE_ASKER, "mine");

		assertThat(eventsAt(his)).containsOnlyKeys(hisEvent);
		assertThat(AnotherReader.said(eventsAt(anothers).get(twoDays), "STATUS")).as("another member's")
				.isEqualTo("CANCELLED");
	}

	/** An event put back under its key, as from a copy, is deleted through the route a second time. */
	@Test
	void anEventPutBackByHandIsDeletedAgain() throws Exception {
		db.sql("insert into account_admin_right (account_id, right_code) values ((select id from account where email = ?),"
				+ " 'entity:events')").param(A_MODERATOR).update();
		String mine = addressOf(THE_ASKER, "mine");
		String whole = addressOf(THE_OTHER, "whole");
		db.sql("create temp table saved_event on commit drop as select * from btl_event where id = ?").param(hisEvent)
				.update();
		db.sql("create temp table saved_race on commit drop as select * from race where event_id = ?").param(hisEvent)
				.update();

		assertThat(as(A_MODERATOR, delete("/api/events/" + hisEvent)).getStatus()).isEqualTo(204);

		db.sql("insert into btl_event select * from saved_event").update();
		db.sql("insert into race (id, event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m) select id, event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m from saved_race").update();
		going(hisRace, ASKER);
		db.sql("update btl_event set name = 'Vraćena' where id = ?").param(hisEvent).update();
		aDayPasses();

		assertThat(as(A_MODERATOR, delete("/api/events/" + hisEvent)).getStatus()).isEqualTo(204);

		for (String address : List.of(mine, whole)) {
			VEvent gone = eventsAt(address).get(hisEvent);

			assertThat(AnotherReader.said(gone, "STATUS")).isEqualTo("CANCELLED");
			assertThat(AnotherReader.said(gone, "SUMMARY")).as("the newer deletion").isEqualTo("Vraćena");
		}
	}

	// ------------------------------------------------------------------ the days and the numbers

	@Test
	void theDayOfASecondRaceAndTheLimitOfATimedOneMoveTheNumber() throws Exception {
		long timed = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, 'Sat', false, date '2027-06-06', 'time', 3600, 0, 0, 0) returning id")
				.param(twoDays).query(Long.class).single();
		String whole = addressOf(THE_ASKER, "whole");
		int number = numberOf(eventsAt(whole).get(twoDays));

		db.sql("update race set date = date '2027-06-07' where id = ?").param(secondMorning).update();
		int moved = numberOf(eventsAt(whole).get(twoDays));
		assertThat(moved).isGreaterThan(number);

		db.sql("update race set limit_seconds = 7200 where id = ?").param(timed).update();
		assertThat(numberOf(eventsAt(whole).get(twoDays))).isGreaterThan(moved);
	}

	/** What he says he is going to does not decide what the whole calendar was told of. */
	@Test
	void anAnnouncementAfterADeletionKeepsItToldInTheWholeCalendar() throws Exception {
		String whole = addressOf(THE_ASKER, "whole");
		aDayPasses();
		db.sql("delete from btl_event where id = ?").param(twoDays).update();
		aDayPasses();

		saysHeIsGoing(THE_ASKER, race(othersEvent, "Još jedna", "2027-02-02"));

		assertThat(AnotherReader.said(eventsAt(whole).get(twoDays), "STATUS")).isEqualTo("CANCELLED");
	}

	@Test
	void aDeletedRaceOfTheSecondDayIsCancelledOnItsOwnDay() throws Exception {
		going(secondMorning, ASKER);
		String his = addressOf(THE_ASKER, "mine");

		db.sql("delete from race where id = ?").param(secondMorning).update();

		assertThat(AnotherReader.said(eventsAt(his).get(twoDays), "DTSTART")).isEqualTo("20270606");
	}

	/** The whole calendar showed both days, whatever of them he was going to. */
	@Test
	void theWholeCalendarIsToldOfADeletedEventOnAllItsDays() throws Exception {
		going(secondMorning, ASKER);
		String whole = addressOf(THE_ASKER, "whole");

		db.sql("delete from btl_event where id = ?").param(twoDays).update();

		VEvent gone = eventsAt(whole).get(twoDays);

		assertThat(AnotherReader.said(gone, "DTSTART")).isEqualTo("20270605");
		assertThat(AnotherReader.said(gone, "DTEND")).isEqualTo("20270607");
	}

	/** Nothing of the whole calendar depends on what he says, so no number in it moves and the file is the same. */
	@Test
	void anAnnouncementMovesNoNumberInTheWholeCalendar() throws Exception {
		String whole = addressOf(THE_ASKER, "whole");
		db.sql("delete from btl_event where id = ?").param(othersEvent).update();
		aDayPasses();
		byte[] before = reads(whole).getContentAsByteArray();

		saysHeIsGoing(THE_ASKER, secondMorning);

		assertThat(reads(whole).getContentAsByteArray()).isEqualTo(before);
	}

	/** Another choice is a change of every event in it, also where his own moment stands ahead of the clock. */
	@Test
	void theWholeCalendarTakenAfterHisOwnCarriesAHigherNumber() throws Exception {
		String his = addressOf(THE_ASKER, "mine");
		db.sql("update calendar_address set changed_at = clock_timestamp() + interval '1 hour'").update();
		int own = numberOf(eventsAt(his).get(hisEvent));

		chooses(THE_ASKER, "whole");

		assertThat(numberOf(eventsAt(his).get(hisEvent))).isGreaterThan(own);
	}

	@Test
	void theFileHasANameOfItsOwn() throws Exception {
		assertThat(reads(addressOf(THE_ASKER, "mine")).getHeaderValues("Content-Disposition"))
				.containsExactly("inline; filename=\"btl.ics\"");
	}

	/** Told of for sixty days after the later of its last day and the day it was deleted, and no longer. */
	@Test
	void aCancelledOneIsToldOfForSixtyDays() throws Exception {
		String his = addressOf(THE_ASKER, "mine");
		long member = idOf(ASKER);

		cancelled(91_001, member, "2026-07-17", "2026-01-01 12:00");
		cancelled(91_002, member, "2026-07-16", "2026-01-01 12:00");
		cancelled(91_003, member, "2026-02-02", "2026-07-16 22:30");
		cancelled(91_004, member, "2026-02-02", "2026-07-16 21:30");
		cancelled(91_005, member, "2025-09-15", "2026-09-01 12:00");
		cancelled(91_006, member, "2025-09-14", "2026-09-01 12:00");

		assertThat(eventsAt(his)).containsOnlyKeys(hisEvent, 91_001L, 91_003L, 91_005L);
	}

	private void cancelled(long event, long member, String lastDay, String cancelledAtByUtc) {
		db.sql("insert into calendar_cancelled (event_id, competitor_id, name, first_day, last_day, cancelled_at)"
						+ " values (?, ?, 'Obrisana', ?::date, ?::date, (? || '+00')::timestamptz)")
				.params(event, member, lastDay, lastDay, cancelledAtByUtc).update();
	}

	// ------------------------------------------------------------------------------- who is refused

	/** ONE ANSWER FOR ALL OF THEM, to the last byte and the last header: what was never there and what was taken away. */
	@Test
	void anAddressThatOpensNothingIsAnsweredTheSameWhyeverItDoes() throws Exception {
		String replaced = addressOf(THE_ASKER, "mine");
		String current = addressIn(asksForANewAddress(THE_ASKER));
		String ofADeletedMember = addressOf(THE_OTHER, "mine");

		assertThat(eventsAt(current)).as("the new one opens the same calendar").containsOnlyKeys(hisEvent);
		assertThat(reads(ofADeletedMember).getStatus()).isEqualTo(200);

		db.sql("update account set competitor_id = null where email = ?").param(THE_OTHER).update();
		db.sql("delete from competitor where id = ?").param(idOf(SOMEBODY_ELSE)).update();

		String never = current.replaceAll("[^/]+$", "A".repeat(43) + ".ics");
		MockHttpServletResponse first = reads(never);

		assertThat(first.getStatus()).isEqualTo(404);

		for (String address : List.of(replaced, ofADeletedMember, current.replace(".ics", ""), current + "x",
				current.replaceAll("[^/]+$", "x"), current.replaceAll("[^/]+$", "%C4%8D%20"))) {
			MockHttpServletResponse answered = reads(address);

			assertThat(answered.getStatus()).as(address).isEqualTo(404);
			assertThat(answered.getContentAsByteArray()).as(address).isEqualTo(first.getContentAsByteArray());
			assertThat(answered.getErrorMessage()).as(address).isEqualTo(first.getErrorMessage());
			assertThat(answered.getHeaderNames()).as(address).isEqualTo(first.getHeaderNames());
		}
	}

	/** An empty calendar and not an error, which would leave the races standing; and they are back with the fee. */
	@Test
	void aFeeThatHasLapsedEmptiesTheCalendarAndTheNextOneFillsItAgain() throws Exception {
		String his = addressOf(THE_ASKER, "whole");
		String anothers = addressOf(THE_OTHER, "whole");
		db.sql("delete from btl_event where id = ?").param(twoDays).update();
		assertThat(eventsAt(his)).containsKeys(hisEvent, twoDays);

		db.sql("delete from membership where competitor_id = ?").param(idOf(ASKER)).update();

		assertThat(eventsAt(his)).isEmpty();
		assertThat(new String(reads(his).getContentAsByteArray())).contains("X-WR-CALNAME:BTL kalendar");
		assertThat(eventsAt(anothers)).containsKeys(hisEvent, twoDays);

		HeldOn.activeAt(db, idOf(ASKER), NOW.atZone(com.btl.portal.domain.season.SeasonClock.ZONE));

		assertThat(eventsAt(his)).containsKeys(hisEvent, twoDays);
	}

	// --------------------------------------------------------------------------------- how it is served

	@Test
	void itSpeaksTheLanguageOfTheMailOfItsMember() throws Exception {
		db.sql("update btl_event set place_id = (select id from place where english_name = 'Bucharest') where id = ?")
				.param(hisEvent).update();
		db.sql("update account set mail_language = 'en' where email = ?").param(THE_ASKER).update();

		String his = addressOf(THE_ASKER, "whole");
		VEvent english = eventsAt(his).get(hisEvent);

		assertThat(AnotherReader.said(english, "LOCATION")).isEqualTo("Bucharest, Romania");
		assertThat(AnotherReader.said(english, "DESCRIPTION"))
				.isEqualTo("Njegovih 10: 10 km, ascent 120 m\n" + PORTAL + "/en/kalendar/njegova-trka");
		assertThat(new String(reads(his).getContentAsByteArray())).contains("X-WR-CALNAME:BTL calendar\r\n");
		assertThat(AnotherReader.said(eventsAt(addressOf(THE_OTHER, "whole")).get(hisEvent), "DESCRIPTION"))
				.contains("uspon 120 m");
	}

	/**
	 * The form sends a town as the page it stands on writes it (owner, 27.12.2026): „Beč" from the Serbian portal and
	 * „Vienna" from the English one. Saved either way the event stands in the codebook's Vienna, and the calendar of each
	 * language says its own name.
	 */
	@Test
	void anEventSavedUnderEitherNameOfATownStandsInTheOneTownAndEachCalendarSaysItsOwnName() throws Exception {
		long vienna = db.sql("select id from place where geonames_id = 2761369").query(Long.class).single();
		String his = addressOf(THE_ASKER, "whole");

		for (String typed : List.of("Beč", "Vienna", "Beč")) {
			var standing = db.sql("select name, date from btl_event where id = ?").param(hisEvent)
					.query((row, one) -> Map.entry(row.getString(1), row.getDate(2).toLocalDate())).single();
			events.change(hisEvent, new EventWriteApi.Upsert(standing.getKey(), standing.getValue(), null, typed, "AT",
					"race", false, "", "", null, null));

			assertThat(db.sql("select place_id || '|' || coalesce(city, '-') from btl_event where id = ?").param(hisEvent)
					.query(String.class).single()).as(typed).isEqualTo(vienna + "|-");

			db.sql("update account set mail_language = 'sr' where email = ?").param(THE_ASKER).update();
			assertThat(AnotherReader.said(eventsAt(his).get(hisEvent), "LOCATION")).as(typed).startsWith("Beč, ");
			db.sql("update account set mail_language = 'en' where email = ?").param(THE_ASKER).update();
			assertThat(AnotherReader.said(eventsAt(his).get(hisEvent), "LOCATION")).as(typed).isEqualTo("Vienna, Austria");
		}
	}

	/**
	 * A town is tied only where the name is one town's of that country, letter for letter: a name of another country, a
	 * name the codebook does not hold and a name two towns answer to are kept as they were typed.
	 */
	@Test
	void aNameThatIsNotExactlyOneTownOfItsCountryStaysAsTyped() {
		long austria = db.sql("select id from country where code = 'AT'").query(Long.class).single();
		long serbia = db.sql("select id from country where code = 'RS'").query(Long.class).single();

		assertThat(TypedTown.written(db, null, "Vienna", serbia)).isEqualTo(new TypedTown.Columns(null, "Vienna", serbia));
		// The one row of that name stands in Austria, so under Serbia it is not that town.
		assertThat(TypedTown.written(db, null, "Beč", serbia)).isEqualTo(new TypedTown.Columns(null, "Beč", serbia));
		assertThat(TypedTown.written(db, null, "vienna", austria)).isEqualTo(new TypedTown.Columns(null, "vienna", austria));

		db.sql("update place set english_name = 'Vienna' where id = (select id from place where country_id = ?"
				+ " and name <> 'Beč' order by rank limit 1)").param(austria).update();

		assertThat(TypedTown.written(db, null, "Vienna", austria)).isEqualTo(new TypedTown.Columns(null, "Vienna", austria));
	}

	/** „Sremski Karlovci” is the English column of a town called „Srijemski Karlovci”, so it is kept as typed. */
	@Test
	void aDomesticNameTheCodebookHoldsAsEnglishOnlyIsKeptAsTypedOnAnEvent() {
		var standing = db.sql("select name, date from btl_event where id = ?").param(hisEvent)
				.query((row, one) -> Map.entry(row.getString(1), row.getDate(2).toLocalDate())).single();

		for (int saved = 0; saved < 2; saved++) {
			events.change(hisEvent, new EventWriteApi.Upsert(standing.getKey(), standing.getValue(), null,
					"Sremski Karlovci", "RS", "race", false, "", "", null, null));

			assertThat(db.sql("select coalesce(place_id, 0) || '|' || city from btl_event where id = ?").param(hisEvent)
					.query(String.class).single()).isEqualTo("0|Sremski Karlovci");
		}
	}

	/** The town of a member, at registration and entry and at his own and the administration's change. */
	@Test
	void theTownOfAMemberTypedByEitherNameIsTheCodebooksRow() {
		long vienna = db.sql("select id from place where geonames_id = 2761369").query(Long.class).single();

		for (String typed : List.of("Vienna", " Beč ")) {
			assertThat(entered.of(null, typed, "AT")).isEqualTo(new ATownFromTheCodebookOrTyped.Town(vienna, null, null));
			assertThat(changed.named(null, typed, "AT")).contains(new TownNamed.Town(vienna, null, null, null));
		}
	}

	@Test
	void whoeverHasItAlreadyIsNotSentItAgain() throws Exception {
		String his = addressOf(THE_ASKER, "mine");
		MockHttpServletResponse first = reads(his);
		String mark = first.getHeader("ETag");

		assertThat(first.getContentType()).isEqualTo("text/calendar;charset=UTF-8");
		assertThat(first.getHeader("Cache-Control")).isEqualTo("no-cache, private");
		assertThat(first.getHeader("Set-Cookie")).as("nothing is asked of it and nothing is set").isNull();

		assertThat(asking(his, mark).getStatus()).isEqualTo(304);
		assertThat(asking(his, mark).getContentAsByteArray()).isEmpty();

		db.sql("update btl_event set name = 'Preimenovana' where id = ?").param(hisEvent).update();

		assertThat(asking(his, mark).getStatus()).isEqualTo(200);
	}

	private MockHttpServletResponse asking(String address, String mark) throws Exception {
		return http.perform(get(URI.create(address)).header("If-None-Match", mark)).andReturn().getResponse();
	}

	/** Neither when it is answered, nor when it opens nothing, nor when the database fails under it. */
	@Test
	void theAddressIsInNoLogAndInNoException(CapturedOutput printed) throws Exception {
		String his = addressOf(THE_ASKER, "mine");
		String secret = his.replaceAll("^.*/|\\.ics$", "");

		reads(his);
		reads(his.replace(".ics", ".ics2"));
		asksForANewAddress(THE_ASKER);
		db.sql("alter table calendar_address rename column contents to contents_gone").update();

		Throwable failed = catchThrowable(() -> reads(his));
		StringWriter all = new StringWriter();

		assertThat(failed).as("a failure is a failure and never an empty calendar").isNotNull();
		failed.printStackTrace(new PrintWriter(all));

		assertThat(secret).hasSize(43);
		assertThat(all.toString()).contains("calendar_address").doesNotContain(secret);
		assertThat(printed.getAll()).doesNotContain(secret);
	}

	/** One reading for all its questions, or an event deleted between two of them would be in neither answer. */
	@Test
	void everyQuestionIsAskedOfOneStateOfTheDatabase() throws Exception {
		String his = addressOf(THE_ASKER, "whole");
		List<TransactionDefinition> begun = new ArrayList<>();
		PlatformTransactionManager watched = new PlatformTransactionManager() {

			@Override
			public TransactionStatus getTransaction(TransactionDefinition asked) {
				begun.add(asked);
				return new SimpleTransactionStatus();
			}

			@Override
			public void commit(TransactionStatus status) {
			}

			@Override
			public void rollback(TransactionStatus status) {
			}
		};

		new MyCalendarApi(db, clock, PORTAL, new TransactionTemplate(watched))
				.calendar(his.replaceAll("^.*/", ""));

		assertThat(begun).singleElement().satisfies(one -> {
			assertThat(one.getIsolationLevel()).isEqualTo(TransactionDefinition.ISOLATION_REPEATABLE_READ);
			assertThat(one.isReadOnly()).isTrue();
		});
	}
}
