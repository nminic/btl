package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.web.AGoogleOfItsOwn.Asked;
import com.btl.portal.web.AGoogleOfItsOwn.Reply;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Optional;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT A RUN WRITES, TO WHOM, AND WHEN IT STOPS.
 *
 * <p>Other classes commit events of their own into the same database, so the whole calendar is asked for the entries of this
 * case and never for exactly them.
 */
@ExtendWith(OutputCaptureExtension.class)
class GoogleCalendarsAreKeptTest extends AGoogleCalendarOfACase {

	private static final String A_CALENDAR = "/calendar/v3/calendars";

	private String day(long event, int which) {
		return "btla" + event + "n" + which;
	}

	private String race(long race) {
		return "btlr" + race;
	}

	private void set(String what) {
		db.sql("update google_calendar set " + what + " where competitor_id = ?").param(idOf(ASKER)).update();
	}

	/** What was asked of Google for him, and nobody else. */
	private List<Asked> askedForHim() {
		return GOOGLE.asked.stream().filter(one -> one.bearer().equals("access-of-" + HIS_ACCOUNT)
				|| HIS_PERMISSION.equals(one.form().get("refresh_token"))).toList();
	}

	private List<String> writtenForHim() {
		return askedForHim().stream().filter(one -> !one.verb().equals("GET") && one.path().contains("/events"))
				.map(one -> one.verb() + " " + one.path().replaceFirst(".*/events/?", "")).toList();
	}

	private static Reply onlyFor(Asked one, String verb, String part, Reply reply) {
		return one.bearer().equals("access-of-" + HIS_ACCOUNT) && one.verb().equals(verb) && one.path().contains(part)
				? reply : null;
	}

	private void hisIsWritten(String contents) {
		connecting(contents);
		run();
		assertThat(column("state", ASKER)).isEqualTo("on");
		GOOGLE.asked.clear();
	}

	@Test
	void hisOwnRacesGoIntoOneCalendarOnHisOwnAccount() {
		connecting("mine");
		run();

		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(standingInHis().get(race(hisRace))).containsEntry("summary", "Njegovih 10")
				.containsEntry("start", Map.of("date", "2027-03-03")).containsEntry("end", Map.of("date", "2027-03-04"));
		assertThat((String) standingInHis().get(race(hisRace)).get("description"))
				.isEqualTo("Njegovih 10: 10 km, uspon 120 m\n" + PORTAL + "/sr/kalendar/njegova-trka");
		assertThat(askedForHim()).filteredOn(one -> one.path().equals(A_CALENDAR)).singleElement()
				.extracting(Asked::body).asString().contains("\"summary\":\"BTL kalendar\"")
				.contains("\"timeZone\":\"Europe/Belgrade\"");
		assertThat(column("concat_ws(' ', state, calendar_id, failures, held_by, held_until, retry_at)", ASKER))
				.isEqualTo("on " + hisOnGoogle() + " 0");
		assertThat(column("last_written_at = '2026-09-14T22:30:00Z' and checked_at = last_written_at", ASKER))
				.isEqualTo("true");
		assertThat(GOOGLE.standingIn(OTHERS_CALENDAR)).as("the other member has his own race").hasSize(1)
				.allSatisfy((id, entry) -> assertThat(entry).containsEntry("summary", "Tuđih 5"));
	}

	@Test
	void theWholeCalendarHasAnEntryADayAndAsksOnlyOnceWhereNothingChanged() {
		connecting("all");
		run();

		assertThat(standingInHis()).containsKeys(day(othersEvent, 1), day(hisEvent, 1), day(twoDays, 1), day(twoDays, 2))
				.doesNotContainKey(race(hisRace)).doesNotContainKey(day(hisEvent, 2));
		assertThat(standingInHis().get(day(twoDays, 2))).containsEntry("summary", "Dva jutra - 2. dan")
				.containsEntry("start", Map.of("date", "2027-06-06"));
		assertThat(standingInHis().get(day(hisEvent, 1))).containsEntry("summary", "Njegova trka, jutarnja");
		assertThat((String) standingInHis().get(day(twoDays, 2)).get("description")).startsWith("Drugo jutro:")
				.doesNotContain("Prvo jutro");

		GOOGLE.asked.clear();
		run();

		assertThat(GOOGLE.asked).as("nothing changed, and nobody is asked anything").isEmpty();
	}

	/** A training has an hour of its own; the hour of an event of races is said by its races, and here nobody wrote one. */
	@Test
	void anEventWithoutARaceStandsToo() {
		long training = event("trening", "Zajednički trening", "2027-02-10");
		long unwritten = event("bez-trka", "Trka bez spiska", "2027-02-11");
		db.sql("update btl_event set kind = 'training' where id = ?").param(training).update();
		db.sql("update btl_event set start_time = '18:30' where id in (?, ?)").params(training, unwritten).update();
		connecting("all");

		run();

		assertThat(standingInHis().get(day(training, 1))).containsEntry("summary", "Zajednički trening")
				.containsEntry("start", Map.of("dateTime", "2027-02-10T10:30:00Z", "timeZone", "Asia/Shanghai"));
		assertThat(standingInHis().get(day(unwritten, 1))).containsEntry("summary", "Trka bez spiska")
				.containsEntry("start", Map.of("date", "2027-02-11"));
	}

	@Test
	void onlyWhatChangedIsSent() {
		hisIsWritten("all");
		db.sql("update race set start_time = '09:30', cutoff_seconds = 7200 where id = ?").param(secondMorning).update();
		set("last_written_at = '2026-09-01'");

		run();

		assertThat(writtenForHim()).containsExactly("PUT " + day(twoDays, 2));
		assertThat(standingInHis().get(day(twoDays, 2)).get("start"))
				.isEqualTo(Map.of("dateTime", "2027-06-06T01:30:00Z", "timeZone", "Asia/Shanghai"));
		assertThat(column("last_written_at = '2026-09-14T22:30:00Z'", ASKER)).isEqualTo("true");

		GOOGLE.asked.clear();
		run();

		assertThat(askedForHim()).as("what was changed is known to have been sent").isEmpty();
	}

	@Test
	void whatWasDeletedOrTakenBackLeavesAndWhatIsAddedComes() throws Exception {
		hisIsWritten("mine");
		saysHeIsNotGoing(THE_ASKER, hisRace);
		saysHeIsGoing(THE_ASKER, firstMorning);

		run();

		assertThat(standingInHis()).containsOnlyKeys(race(firstMorning));

		db.sql("delete from btl_event where id = ?").param(twoDays).update();
		run();

		assertThat(standingInHis()).isEmpty();
	}

	/** The name of an entry is taken for ever at Google, so one that comes back is changed and not added. */
	@Test
	void whatHeGoesToAgainStandsAgain() throws Exception {
		hisIsWritten("mine");
		saysHeIsNotGoing(THE_ASKER, hisRace);
		run();
		saysHeIsGoing(THE_ASKER, hisRace);
		GOOGLE.asked.clear();

		run();

		assertThat(writtenForHim()).containsExactly("POST ", "PUT " + race(hisRace));
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
	}

	@Test
	void anotherChoiceIsAnotherContentOfTheSameCalendar() {
		hisIsWritten("all");
		String calendar = hisOnGoogle();
		set("contents = 'mine'");

		run();

		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(hisOnGoogle()).isEqualTo(calendar);
	}

	@Test
	void anEventThatIsMovedKeepsItsEntry() {
		hisIsWritten("all");
		db.sql("update race set date = '2027-04-04' where id = ?").param(hisRace).update();
		db.sql("update btl_event set date = '2027-04-04' where id = ?").param(hisEvent).update();

		run();

		assertThat(writtenForHim()).containsExactly("PUT " + day(hisEvent, 1));
		assertThat(standingInHis().get(day(hisEvent, 1))).containsEntry("start", Map.of("date", "2027-04-04"));
	}

	/** Today is 15.09.2026 in Belgrade, and still the day before by UTC. */
	@Test
	void fromTodayOnAndWhatHasPassedStays() {
		long event = event("tri-dana", "Tri dana", "2026-09-14");
		race(event, "Juče", "2026-09-14");
		long today = race(event, "Danas", "2026-09-15");
		race(event, "Sutra", "2026-09-16");
		hisIsWritten("all");

		assertThat(standingInHis()).containsKeys(day(event, 2), day(event, 3)).doesNotContainKey(day(event, 1));
		assertThat(standingInHis().get(day(event, 2))).containsEntry("summary", "Tri dana - 2. dan");

		db.sql("update google_calendar_entry set day = '2026-09-14' where google_id = ?").param(day(event, 2)).update();
		db.sql("delete from race where event_id = ? and id >= ?").params(event, today).update();
		run();

		assertThat(standingInHis()).as("the one of yesterday stays, the one of tomorrow is not run")
				.containsKey(day(event, 2)).doesNotContainKey(day(event, 3));
	}

	@Test
	void aFeeThatHasLapsedTakesOutWhatIsToComeAndTheNextOneBringsItBack() {
		hisIsWritten("mine");
		db.sql("insert into google_calendar_entry values (?, 'btlr999999999', '2026-09-14', repeat('a', 64))")
				.param(idOf(ASKER)).update();
		GOOGLE.entries.get(hisOnGoogle()).put("btlr999999999", Map.of("summary", "prošla"));
		db.sql("delete from membership where competitor_id = ?").param(idOf(ASKER)).update();

		run();

		assertThat(standingInHis()).containsOnlyKeys("btlr999999999");
		assertThat(column("state", ASKER)).isEqualTo("on");

		HeldOn.activeAt(db, idOf(ASKER), NOW.atZone(SeasonClock.ZONE));
		run();

		assertThat(standingInHis()).containsOnlyKeys("btlr999999999", race(hisRace));
	}

	@Test
	void itIsWrittenInTheLanguageOfHisLetters() {
		db.sql("update account set mail_language = 'en' where competitor_id = ?").param(idOf(ASKER)).update();
		connecting("all");
		run();

		assertThat(standingInHis().get(day(twoDays, 1))).containsEntry("summary", "Dva jutra - day 1");
		assertThat(askedForHim()).filteredOn(one -> one.path().equals(A_CALENDAR)).singleElement()
				.extracting(Asked::body).asString().contains("BTL calendar");
	}

	@Test
	void aPermissionTakenBackIsTheEndAndIsAskedOnce() {
		hisIsWritten("mine");
		GOOGLE.permissions.remove(HIS_PERMISSION);
		set("contents = 'all'");

		run();
		run();

		assertThat(askedForHim()).extracting(Asked::line).containsExactly("POST /token");
		assertThat(column("concat_ws(' ', state, held_by)", ASKER)).isEqualTo("broken");
		assertThat(column("state", SOMEBODY_ELSE)).isEqualTo("on");
	}

	/** Nothing changed, so only the daily look finds it. */
	@Test
	void aCalendarHeDeletedIsFoundWithinADayAndNoneIsMadeInItsPlace() {
		hisIsWritten("mine");
		GOOGLE.on.remove(hisOnGoogle());

		set("checked_at = '2026-09-13T22:30:01Z'");
		run();
		assertThat(askedForHim()).as("not yet a day").isEmpty();

		set("checked_at = '2026-09-13T22:30:00Z'");
		run();

		assertThat(column("state", ASKER)).isEqualTo("broken");
		assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).isEmpty();
	}

	@Test
	void aCalendarThatStandsIsLookedAtOnceADayAndThatIsNotAWriting() {
		hisIsWritten("mine");
		set("checked_at = '2026-09-13T22:30:00Z', last_written_at = '2026-09-01T00:00:00Z'");

		run();
		run();

		assertThat(askedForHim()).extracting(Asked::verb).containsExactly("POST", "GET");
		assertThat(column("last_written_at = '2026-09-01T00:00:00Z' and checked_at = '2026-09-14T22:30:00Z'", ASKER))
				.isEqualTo("true");
	}

	@Test
	void aCalendarDeletedSinceItWasLookedAtIsFoundByWhatIsSent() {
		hisIsWritten("mine");
		GOOGLE.on.remove(hisOnGoogle());
		set("contents = 'all'");

		run();

		assertThat(column("state", ASKER)).isEqualTo("broken");
		assertThat(writtenForHim()).containsExactly("POST ");
	}

	@Test
	void connectedAgainHeHasTheCalendarHeHadAndWhatStandsIsNotSentAgain() {
		hisIsWritten("mine");
		String calendar = hisOnGoogle();
		set("state = 'connecting', checked_at = null");

		run();

		assertThat(askedForHim()).extracting(Asked::verb).containsExactly("POST", "GET");
		assertThat(hisOnGoogle()).isEqualTo(calendar);
		assertThat(column("state", ASKER)).isEqualTo("on");
	}

	/** Whether he chose the same as before, so nothing he is to have has changed, or something else. */
	@ParameterizedTest
	@ValueSource(strings = { "mine", "all" })
	void connectedAgainOnAnAccountThatHasItNotHeIsGivenANewOneWithEverythingInIt(String before) {
		hisIsWritten(before);
		String old = hisOnGoogle();
		GOOGLE.on.put(old, "his-other-account");
		set("state = 'connecting', checked_at = null, contents = 'mine'");

		run();

		assertThat(hisOnGoogle()).isNotEqualTo(old);
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(writtenForHim()).as("nothing is changed or taken out where nothing stands").containsExactly("POST ");
		assertThat(column("concat_ws(' ', state, calendar_id)", ASKER)).isEqualTo("on " + hisOnGoogle());
		assertThat(db.sql("select google_id from google_calendar_entry where competitor_id = ?").param(idOf(ASKER))
				.query(String.class).list()).containsExactly(race(hisRace));
	}

	/** The second of his two entries is refused: the first is not sent twice, and the calendar is not made twice. */
	@ParameterizedTest
	@CsvSource({"403", "429", "500", "503"})
	void troubleIsTriedAgainLaterFromWhereItStopped(int status) throws Exception {
		saysHeIsGoing(THE_ASKER, secondMorning);
		connecting("mine");
		GOOGLE.instead = one -> one.body().contains(race(secondMorning))
				? Reply.refusing(status, "rateLimitExceeded") : null;

		run();

		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(column("concat_ws(' ', state, failures, retry_at = '2026-09-14T22:32:00Z', held_by)", ASKER))
				.isEqualTo("connecting 1 t");

		GOOGLE.instead = one -> null;
		GOOGLE.asked.clear();
		run();
		assertThat(askedForHim()).as("it is not time yet").isEmpty();

		set("retry_at = '2026-09-14T22:30:00Z'");
		run();

		assertThat(writtenForHim()).containsExactly("POST ");
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace), race(secondMorning));
		assertThat(column("concat_ws(' ', state, failures, retry_at)", ASKER)).isEqualTo("on 0");
	}

	@Test
	void theWaitDoublesUpToSixHoursAndIsNotForEver() {
		connecting("mine");
		GOOGLE.instead = one -> HIS_PERMISSION.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;

		set("failures = 3");
		run();
		assertThat(column("concat_ws(' ', state, failures, retry_at - '2026-09-14T22:30:00Z')", ASKER))
				.isEqualTo("connecting 4 00:16:00");

		set("failures = 23, retry_at = null");
		run();
		assertThat(column("concat_ws(' ', state, failures, retry_at - '2026-09-14T22:30:00Z')", ASKER))
				.isEqualTo("connecting 24 06:00:00");

		set("retry_at = null");
		run();
		assertThat(column("state", ASKER)).isEqualTo("broken");
	}

	/** An answer that cannot be read is no answer: the calendar may be there, and a second one is not made. */
	@Test
	void whereNobodyKnowsWhetherItWasMadeAnotherIsNotMade() {
		connecting("mine");
		GOOGLE.instead = one -> onlyFor(one, "POST", A_CALENDAR, new Reply(200, " ".repeat(1_000_001)));

		run();
		run();

		assertThat(askedForHim()).filteredOn(one -> one.path().equals(A_CALENDAR)).hasSize(1);
		assertThat(column("state", ASKER)).isEqualTo("broken");
	}

	@Test
	void anEntryGoogleWillNeverTakeIsSentOnceAndTheOthersGoOn() throws Exception {
		saysHeIsGoing(THE_ASKER, secondMorning);
		connecting("mine");
		GOOGLE.instead = one -> one.body().contains(race(hisRace)) ? Reply.refusing(400, "invalid") : null;

		run();
		GOOGLE.asked.clear();
		run();

		assertThat(standingInHis()).containsOnlyKeys(race(secondMorning));
		assertThat(askedForHim()).isEmpty();
		assertThat(column("state", ASKER)).isEqualTo("on");
	}

	@Test
	void anEntryGoogleHasForgottenIsAddedAgain() {
		hisIsWritten("mine");
		GOOGLE.entries.get(hisOnGoogle()).clear();
		db.sql("update race set name = 'Njegovih 11' where id = ?").param(hisRace).update();

		run();

		assertThat(writtenForHim()).containsExactly("PUT " + race(hisRace), "POST ");
		assertThat(standingInHis().get(race(hisRace))).containsEntry("summary", "Njegovih 11");
	}

	@Test
	void anEntryTakenOutByHimIsNoTroubleAndTroubleKeepsItToBeTakenOut() throws Exception {
		hisIsWritten("mine");
		saysHeIsNotGoing(THE_ASKER, hisRace);
		GOOGLE.instead = one -> onlyFor(one, "DELETE", "/events/", Reply.refusing(503, "backendError"));
		run();
		assertThat(db.sql("select count(*) from google_calendar_entry where competitor_id = ?").param(idOf(ASKER))
				.query(Long.class).single()).isOne();

		GOOGLE.instead = one -> null;
		GOOGLE.entries.get(hisOnGoogle()).clear();
		set("retry_at = null");
		run();

		assertThat(db.sql("select count(*) from google_calendar_entry where competitor_id = ?").param(idOf(ASKER))
				.query(Long.class).single()).isZero();
		assertThat(column("concat_ws(' ', state, failures)", ASKER)).isEqualTo("on 0");
	}

	@Test
	void aPermissionFromAnotherMembersRowIsNotUsed() {
		connecting("mine");
		db.sql("update google_calendar set sealed_grant = (select sealed_grant from google_calendar"
				+ " where competitor_id = ?) where competitor_id = ?").params(idOf(SOMEBODY_ELSE), idOf(ASKER)).update();

		run();

		assertThat(column("state", ASKER)).isEqualTo("broken");
		assertThat(GOOGLE.calendarsOf("tudji")).containsExactly(OTHERS_CALENDAR);
	}

	/** An hour of access that cannot stand in a header: the words of that exception carry it. */
	@Test
	void whatNobodyForesawIsOneMembersTroubleAndSaysNothingOfHis(CapturedOutput printed) {
		connecting("mine");
		long third = idOf(LAPSED);
		HeldOn.activeAt(db, third, NOW.atZone(SeasonClock.ZONE));
		GOOGLE.permissions.put("permission-of-treci", "treci");
		db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) values (?, 'all', ?)")
				.params(third, settings.key().seal("permission-of-treci", third)).update();
		GOOGLE.instead = one -> HIS_PERMISSION.equals(one.form().get("refresh_token"))
				? new Reply(200, "{\"access_token\":\"tajni\\npristup\"}") : null;

		run();

		assertThat(column("concat_ws(' ', state, failures, held_by)", ASKER)).isEqualTo("connecting 1");
		assertThat(column("state", LAPSED)).as("the one after him").isEqualTo("on");
		assertThat(printed.getAll()).contains("A Google calendar was not written: IllegalArgumentException")
				.doesNotContain("tajni").doesNotContain("pristup");
	}

	@Test
	void aCalendarAnotherRunHoldsIsLeftToIt() {
		connecting("mine");
		set("held_by = gen_random_uuid(), held_until = '2026-09-14T22:30:01Z'");
		run();
		assertThat(askedForHim()).isEmpty();

		set("held_until = '2026-09-14T22:30:00Z'");
		run();
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
	}

	private List<Long> leaving() {
		return db.sql("select member from google_calendar_leaving").query(Long.class).list();
	}

	private void heLeaves() {
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(ASKER)).update();
		assertThat(leaving()).containsExactly(idOf(ASKER));
	}

	@Test
	void whoeverLeavesHasNoCalendarOfOursAndNoPermissionStands() {
		hisIsWritten("mine");
		heLeaves();

		run();

		assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(GOOGLE.calendarsOf("tudji")).containsExactly(OTHERS_CALENDAR);
		assertThat(leaving()).isEmpty();
	}

	@Test
	void aDeletedMemberLeavesTheSameWay() {
		hisIsWritten("mine");
		db.sql("delete from account where competitor_id = ?").param(idOf(ASKER)).update();
		db.sql("delete from competitor where id = ?").param(idOf(ASKER)).update();

		run();

		assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(leaving()).isEmpty();
	}

	private static final String FROM_BEFORE = "permission-from-before";

	private static final String CALENDAR_FROM_BEFORE = "pre@group.calendar.google.com";

	/** He had a calendar on this account that no longer worked, and has just given another permission. */
	private void isPermittedAnew(String accountFromBefore) {
		GOOGLE.permissions.put(FROM_BEFORE, accountFromBefore);
		GOOGLE.permissions.put(HIS_PERMISSION, HIS_ACCOUNT);
		GOOGLE.on.put(CALENDAR_FROM_BEFORE, accountFromBefore);
		GOOGLE.entries.put(CALENDAR_FROM_BEFORE, new ConcurrentHashMap<>());
		stands(ASKER, "mine", FROM_BEFORE, CALENDAR_FROM_BEFORE);
		gives(HIS_PERMISSION);
		assertThat(leaving()).containsExactly(idOf(ASKER));
	}

	private void gives(String permission) {
		db.sql("update google_calendar set state = 'connecting', failures = 0, checked_at = null, sealed_grant = ?"
				+ " where competitor_id = ?").params(settings.key().seal(permission, idOf(ASKER)), idOf(ASKER)).update();
	}

	private void anHourLater() {
		db.sql("update google_calendar_leaving set retry_at = null").update();
		db.sql("update google_calendar set retry_at = null").update();
		GOOGLE.instead = one -> null;
		GOOGLE.asked.clear();
	}

	@Test
	void onAnotherAccountTheOldCalendarAndTheOldPermissionAreGone() {
		isPermittedAnew("prvi");

		run();

		assertThat(GOOGLE.calendarsOf("prvi")).isEmpty();
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION, HIS_PERMISSION);
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(leaving()).isEmpty();
	}

	/** Given back, the old one would take the new one with it. */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void onTheSameAccountTheNewPermissionStandsAndSoDoesTheCalendarThatIsStillThere(boolean isThere) {
		isPermittedAnew(HIS_ACCOUNT);

		if (!isThere) {
			GOOGLE.on.remove(CALENDAR_FROM_BEFORE);
		}

		run();

		assertThat(hisOnGoogle().equals(CALENDAR_FROM_BEFORE)).isEqualTo(isThere);
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(leaving()).isEmpty();

		heLeaves();
		run();

		assertThat(GOOGLE.permissions).as("both go the day he takes it off").containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).isEmpty();
	}

	/** Until the new permission has reached a calendar nobody knows whose account it is, so nothing of his is touched. */
	@ParameterizedTest
	@ValueSource(strings = {"prvi", HIS_ACCOUNT})
	void whileNobodyKnowsWhichAccountItIsTheOldOneWaits(String before) {
		isPermittedAnew(before);
		GOOGLE.instead = one -> HIS_PERMISSION.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;

		run();

		assertThat(GOOGLE.calendarsOf(before)).containsExactly(CALENDAR_FROM_BEFORE);
		assertThat(GOOGLE.permissions).containsKeys(FROM_BEFORE, HIS_PERMISSION);
		assertThat(leaving()).containsExactly(idOf(ASKER));

		anHourLater();
		run();

		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(GOOGLE.permissions.containsKey(FROM_BEFORE)).isEqualTo(before.equals(HIS_ACCOUNT));
		assertThat(leaving()).isEmpty();
	}

	/** He took it off while Google did not answer, and has connected another account since. */
	@Test
	void whoeverIsBackOnAnotherAccountLeavesNothingOnTheFirst() {
		GOOGLE.permissions.put(FROM_BEFORE, "prvi");
		GOOGLE.on.put(CALENDAR_FROM_BEFORE, "prvi");
		stands(ASKER, "mine", FROM_BEFORE, CALENDAR_FROM_BEFORE);
		heLeaves();
		connecting("mine");
		GOOGLE.instead = one -> HIS_PERMISSION.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;

		run();

		assertThat(GOOGLE.calendarsOf("prvi")).as("the calendar is nobody's now").isEmpty();
		assertThat(GOOGLE.permissions).as("the permission is not known to be of another account").containsKey(FROM_BEFORE);

		anHourLater();
		GOOGLE.instead = one -> one.bearer().equals("access-of-prvi") ? Reply.refusing(503, "backendError") : null;
		run();

		assertThat(GOOGLE.permissions).as("and an answer that is none does not say so").containsKey(FROM_BEFORE);

		anHourLater();
		run();

		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION, HIS_PERMISSION);
		assertThat(standingInHis()).containsOnlyKeys(race(hisRace));
		assertThat(leaving()).isEmpty();
	}

	/** On the second account nothing was made, so he went back to the first: the second is asked for nothing any more. */
	@Test
	void whoeverIsBackOnTheFirstAccountLeavesNoPermissionOnTheSecond() {
		String again = "permission-given-again";
		isPermittedAnew("prvi");
		GOOGLE.instead = one -> FROM_BEFORE.equals(one.form().get("refresh_token")) ? new Reply(503, "")
				: onlyFor(one, "POST", A_CALENDAR, new Reply(200, " ".repeat(1_000_001)));
		run();
		assertThat(column("state", ASKER)).isEqualTo("broken");

		GOOGLE.permissions.put(again, "prvi");
		gives(again);
		assertThat(leaving()).hasSize(2);
		anHourLater();
		run();

		assertThat(GOOGLE.calendarsOf("prvi")).as("the one he has now").containsExactly(CALENDAR_FROM_BEFORE);
		assertThat(GOOGLE.standingIn(CALENDAR_FROM_BEFORE)).containsOnlyKeys(race(hisRace));
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION, FROM_BEFORE, again);
		assertThat(leaving()).isEmpty();

		heLeaves();
		run();

		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(GOOGLE.calendarsOf("prvi")).isEmpty();
	}

	/** Back on the first account after a second one that another member of the house keeps his calendar on. */
	@Test
	void thePermissionOnAnAccountAnotherMemberKeepsHisCalendarOnIsNotGivenBack() {
		String again = "permission-given-again";
		String second = "permission-on-the-shared";
		GOOGLE.permissions.put(FROM_BEFORE, "prvi");
		GOOGLE.permissions.put(second, "tudji");
		GOOGLE.on.put(CALENDAR_FROM_BEFORE, "prvi");
		GOOGLE.entries.put(CALENDAR_FROM_BEFORE, new ConcurrentHashMap<>());
		stands(ASKER, "mine", FROM_BEFORE, CALENDAR_FROM_BEFORE);
		gives(second);
		GOOGLE.instead = one -> FROM_BEFORE.equals(one.form().get("refresh_token")) ? new Reply(503, "")
				: "POST".equals(one.verb()) && "access-of-tudji".equals(one.bearer()) ? new Reply(200, " ".repeat(1_000_001)) : null;
		run();
		GOOGLE.permissions.put(again, "prvi");
		gives(again);
		anHourLater();
		/* what that account holds of the other cannot be told: nothing is taken back */
		GOOGLE.instead = one -> "GET".equals(one.verb()) && one.path().endsWith(OTHERS_CALENDAR)
				? Reply.refusing(503, "backendError") : null;

		run();

		assertThat(GOOGLE.permissions).containsKeys(OTHERS_PERMISSION, second);
		assertThat(leaving()).containsExactly(idOf(ASKER));

		anHourLater();
		run();

		assertThat(GOOGLE.permissions).containsKeys(OTHERS_PERMISSION, second, again);
		assertThat(GOOGLE.permissions).as("nothing was revoked").containsKey(FROM_BEFORE);
		assertThat(leaving()).isEmpty();
		assertThat(column("state", SOMEBODY_ELSE)).isEqualTo("on");
	}

	/** Nobody's calendar but a broken one: that one keeps no permission standing. */
	@Test
	void aBrokenCalendarOfAnotherKeepsNoPermission() {
		GOOGLE.permissions.put(HIS_PERMISSION, "tudji");
		connectingWith(HIS_PERMISSION);
		heLeaves();
		db.sql("update google_calendar set state = 'broken' where competitor_id = ?").param(idOf(SOMEBODY_ELSE)).update();

		run();

		assertThat(GOOGLE.permissions).isEmpty();
		assertThat(leaving()).isEmpty();
	}

	private void connectingWith(String permission) {
		db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) values (?, 'mine', ?)")
				.params(idOf(ASKER), settings.key().seal(permission, idOf(ASKER))).update();
	}

	/**
	 * He connects the same account again, the old permission gets no answer, and then he deletes the calendar by hand:
	 * that the old one does not find it says nothing about the account, so the new one is asked too.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"its calendar is gone", "no answer to the hour", "no answer to the look"})
	void aCalendarDeletedByHandIsNotTakenForAnotherAccount(String how) {
		isPermittedAnew(HIS_ACCOUNT);
		GOOGLE.instead = one -> FROM_BEFORE.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;
		run();
		anHourLater();

		if (how.equals("its calendar is gone")) {
			GOOGLE.on.remove(CALENDAR_FROM_BEFORE);
		}
		else {
			/* the calendar stands, and only the old permission is told it is not there */
			AtomicInteger looks = new AtomicInteger();
			GOOGLE.instead = one -> {
				if (how.equals("no answer to the hour") && HIS_PERMISSION.equals(one.form().get("refresh_token"))) {
					return new Reply(503, "");
				}

				return "GET".equals(one.verb()) && one.path().contains("pre")
						? (looks.getAndIncrement() == 0 ? Reply.refusing(404, "notFound")
								: Reply.refusing(503, "backendError")) : null;
			};
		}

		run();

		assertThat(GOOGLE.permissions).containsKeys(FROM_BEFORE, HIS_PERMISSION);
		assertThat(leaving()).containsExactly(idOf(ASKER));
	}

	/** The new permission is taken back at Google after it reached the calendar: the old one of another account still goes. */
	@Test
	void besideAPermissionThatIsOverTheOldOneOfAnotherAccountGoes() {
		isPermittedAnew("prvi");
		GOOGLE.instead = one -> FROM_BEFORE.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;
		run();
		anHourLater();
		GOOGLE.permissions.remove(HIS_PERMISSION);

		run();

		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(leaving()).isEmpty();
	}

	/**
	 * TWO MEMBERS, TWO ACCOUNTS, IN ANY ORDER: connecting, taking off, deleting by hand, and Google answering, not answering
	 * or not saying whether a calendar was made. After every run a calendar that lived before it lives still, and after both
	 * have left and Google answers again no permission stands. Fixed seeds, so what fails once fails again.
	 */
	@Test
	void noRunTakesACalendarThatLivesAndNoPermissionOutlivesTheLast() {
		List<String> broken = new ArrayList<>();
		List<String> left = new ArrayList<>();

		for (int seed = 0; seed < 300; seed++) {
			Random random = new Random(seed);
			startOver();

			for (int step = 0; step < 9; step++) {
				String member = random.nextBoolean() ? ASKER : SOMEBODY_ELSE;
				int act = random.nextInt(8);

				if (act < 4) {
					connects(member, random.nextBoolean() ? "prvi" : "drugi", "permission-" + step);
				}
				else if (act == 4) {
					db.sql("delete from google_calendar where competitor_id = ?").param(idOf(member)).update();
				}
				else if (act == 5) {
					calendarOf(member).ifPresent(GOOGLE.on::remove);
				}

				List<Living> before = living();
				somethingMayNotAnswer(random);
				again(random.nextBoolean());

				for (Living one : before) {
					if (!GOOGLE.permissions.containsKey(one.permission())) {
						broken.add("seed " + seed + " step " + step);
					}
				}
			}

			GOOGLE.instead = one -> null;
			db.sql("delete from google_calendar where competitor_id in (?, ?)").params(idOf(ASKER), idOf(SOMEBODY_ELSE)).update();
			again(true);
			again(true);

			if (!GOOGLE.permissions.isEmpty() || !leaving().isEmpty()) {
				left.add("seed " + seed);
			}
		}

		assertThat(broken).as("runs that took a living calendar").isEmpty();
		assertThat(left).as("orders that left a permission behind").isEmpty();
	}

	private record Living(String permission) {
	}

	private final Map<Long, String> given = new HashMap<>();

	private void startOver() {
		db.sql("delete from google_calendar where competitor_id in (?, ?)").params(idOf(ASKER), idOf(SOMEBODY_ELSE)).update();
		db.sql("delete from google_calendar_leaving").update();
		GOOGLE.forget();
		given.clear();
	}

	/** As the way back from Google does it: only where he has none, or one that is broken. */
	private void connects(String member, String account, String permission) {
		long id = idOf(member);
		GOOGLE.permissions.put(permission, account);

		if (db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) values (?, 'mine', ?)"
						+ " on conflict (competitor_id) do update set sealed_grant = excluded.sealed_grant,"
						+ " state = 'connecting', failures = 0, retry_at = null, checked_at = null"
						+ " where google_calendar.state = 'broken'")
				.params(id, settings.key().seal(permission, id)).update() == 0) {
			GOOGLE.permissions.remove(permission);
		}
		else {
			given.put(id, permission);
		}
	}

	private Optional<String> calendarOf(String member) {
		return db.sql("select calendar_id from google_calendar where competitor_id = ? and calendar_id is not null")
				.param(idOf(member)).query(String.class).optional();
	}

	/** The permission of each member whose calendar stands on the account that permission is of. */
	private List<Living> living() {
		List<Living> living = new ArrayList<>();

		for (String member : List.of(ASKER, SOMEBODY_ELSE)) {
			String permission = given.get(idOf(member));
			String account = permission == null ? null : GOOGLE.permissions.get(permission);

			calendarOf(member).filter(calendar -> account != null && account.equals(GOOGLE.on.get(calendar)))
					.ifPresent(calendar -> living.add(new Living(permission)));
		}

		return living;
	}

	private void somethingMayNotAnswer(Random random) {
		int what = random.nextInt(6);
		List<String> permissions = GOOGLE.permissions.keySet().stream().sorted().toList();
		String mute = permissions.isEmpty() ? "" : permissions.get(random.nextInt(permissions.size()));
		String account = random.nextBoolean() ? "access-of-prvi" : "access-of-drugi";

		GOOGLE.instead = switch (what) {
			case 0 -> one -> mute.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;
			case 1 -> one -> "GET".equals(one.verb()) && account.equals(one.bearer()) ? new Reply(503, "") : null;
			case 2 -> one -> "POST".equals(one.verb()) && one.path().equals(A_CALENDAR)
					? new Reply(200, " ".repeat(1_000_001)) : null;
			default -> one -> null;
		};
	}

	/** One run with nothing waiting for later, and a look at every calendar where one is due. */
	private void again(boolean look) {
		db.sql("update google_calendar_leaving set retry_at = null").update();
		db.sql("update google_calendar set retry_at = null").update();

		if (look) {
			db.sql("update google_calendar set checked_at = timestamptz '2020-01-01' where checked_at is not null").update();
		}

		run();
	}

	/** The new permission is over before it reached anything: he has to give a third one whatever happens to the first. */
	@Test
	void besideAnotherThatIsBrokenTheOldOneGoesWhole() {
		isPermittedAnew("prvi");
		GOOGLE.permissions.remove(HIS_PERMISSION);

		run();

		assertThat(column("state", ASKER)).isEqualTo("broken");
		assertThat(GOOGLE.calendarsOf("prvi")).isEmpty();
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(leaving()).isEmpty();
	}

	/** Two permissions of one account: the first given back takes the second with it, and the calendar would stay. */
	@Test
	void noPermissionIsGivenBackWhileACalendarOfHisIsStillToBeDeleted() {
		hisIsWritten("mine");
		heLeaves();
		db.sql("insert into google_calendar_leaving (member, sealed_grant) values (?, ?)")
				.params(idOf(ASKER), settings.key().seal(HIS_PERMISSION, idOf(ASKER))).update();
		GOOGLE.instead = one -> onlyFor(one, "DELETE", A_CALENDAR, Reply.refusing(503, "backendError"));

		run();

		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(leaving()).hasSize(2);

		anHourLater();
		run();

		assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(leaving()).isEmpty();
	}

	/** An hour of access that cannot stand in a header, as above: the words of that exception carry it. */
	@Test
	void whatNobodyForesawOfOneWhoLeftSaysNothingOfHisAndTheNextIsTold(CapturedOutput printed) {
		hisIsWritten("mine");
		heLeaves();
		long other = idOf(SOMEBODY_ELSE);
		db.sql("delete from google_calendar where competitor_id = ?").param(other).update();
		GOOGLE.instead = one -> HIS_PERMISSION.equals(one.form().get("refresh_token"))
				? new Reply(200, "{\"access_token\":\"tajni\\npristup\"}") : null;

		run();

		assertThat(leaving()).as("the one after him is told").containsExactly(idOf(ASKER));
		assertThat(GOOGLE.permissions).containsOnlyKeys(HIS_PERMISSION);
		assertThat(db.sql("select retry_at = '2026-09-14T23:30:00Z' from google_calendar_leaving").query(Boolean.class)
				.single()).isTrue();
		assertThat(printed.getAll()).contains("Google was not told of a calendar that is left: IllegalArgumentException")
				.doesNotContain("tajni").doesNotContain("pristup");
	}

	/** The other member of the house keeps a calendar on the asker's account, under a permission of his own. */
	private String theOtherIsOnHisAccount() {
		GOOGLE.permissions.put(OTHERS_PERMISSION, HIS_ACCOUNT);
		GOOGLE.on.put(OTHERS_CALENDAR, HIS_ACCOUNT);

		return OTHERS_CALENDAR;
	}

	private void theOtherLeaves() {
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(SOMEBODY_ELSE)).update();
	}

	/** The first permission given back takes the second with it, so his calendar has to be gone before that. */
	@Test
	void twoOfOneAccountWhoLeaveTogetherLeaveNoCalendarOnIt() {
		theOtherIsOnHisAccount();
		hisIsWritten("mine");
		theOtherLeaves();
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(ASKER)).update();

		run();

		assertThat(GOOGLE.on).as("no calendar stays on the account").isEmpty();
		assertThat(GOOGLE.permissions).isEmpty();

		anHourLater();
		run();

		assertThat(leaving()).isEmpty();
	}

	/**
	 * Google does not delete the calendar of the one, and the other leaves meanwhile; then it does not delete for either, and
	 * neither waits for the other.
	 */
	@ParameterizedTest
	@ValueSource(booleans = {false, true})
	void whoLeavesWhileTheCalendarOfAnotherStillWaitsDeletesItFirst(boolean secondRefusedToo) {
		String others = theOtherIsOnHisAccount();
		hisIsWritten("mine");
		theOtherLeaves();
		GOOGLE.instead = one -> "DELETE".equals(one.verb()) && one.path().endsWith(others)
				? Reply.refusing(503, "backendError") : null;
		run();
		assertThat(GOOGLE.permissions).as("his own calendar waits for it").containsKey(OTHERS_PERMISSION);

		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(ASKER)).update();
		if (!secondRefusedToo) {
			GOOGLE.instead = one -> null;
		}
		run();

		if (secondRefusedToo) {
			assertThat(GOOGLE.permissions).as("nothing is given back while it stands").containsKey(HIS_PERMISSION);
			assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).containsExactly(others);
			anHourLater();
			run();
		}

		assertThat(GOOGLE.on).isEmpty();
		assertThat(GOOGLE.permissions).isEmpty();

		anHourLater();
		run();

		assertThat(leaving()).isEmpty();
	}

	/** It is not on this account, so it is left to the permission it was made with. */
	@Test
	void aCalendarStillLeavingOnAnotherAccountIsLeftToItsOwnPermission() {
		hisIsWritten("mine");
		theOtherLeaves();
		GOOGLE.instead = one -> OTHERS_PERMISSION.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;
		run();
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(ASKER)).update();

		run();

		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(db.sql("select calendar_id from google_calendar_leaving where member = ?").param(idOf(SOMEBODY_ELSE))
				.query(String.class).list()).containsExactly(OTHERS_CALENDAR);

		anHourLater();
		run();

		assertThat(GOOGLE.on).isEmpty();
		assertThat(GOOGLE.permissions).isEmpty();
		assertThat(leaving()).isEmpty();
	}

	/** The other has not switched it off: his calendar is broken and an old permission of it still waits. */
	@Test
	void aCalendarSomebodyStillHasIsNotDeletedByWhoLeaves() {
		String others = theOtherIsOnHisAccount();
		GOOGLE.permissions.put(FROM_BEFORE, "prvi");
		db.sql("insert into google_calendar_leaving (member, sealed_grant, calendar_id) values (?, ?, ?)")
				.params(idOf(SOMEBODY_ELSE), settings.key().seal(FROM_BEFORE, idOf(SOMEBODY_ELSE)), others).update();
		db.sql("update google_calendar set state = 'broken' where competitor_id = ?").param(idOf(SOMEBODY_ELSE)).update();
		GOOGLE.instead = one -> FROM_BEFORE.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;
		hisIsWritten("mine");
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(ASKER)).update();

		run();

		assertThat(GOOGLE.calendarsOf(HIS_ACCOUNT)).containsExactly(others);
	}

	private static final String LEFT_BEHIND = "ostavljen@group.calendar.google.com";

	/**
	 * The other member left once and is back with a new calendar on an account of his own, and the old one, on the asker's
	 * account, still waits for its hour: only the permission of the asker can reach it now.
	 */
	private void theOldCalendarOfTheOtherWaitsOnHisAccount() {
		GOOGLE.permissions.put(FROM_BEFORE, HIS_ACCOUNT);
		GOOGLE.on.put(LEFT_BEHIND, HIS_ACCOUNT);
		db.sql("insert into google_calendar_leaving (member, sealed_grant, calendar_id, retry_at)"
						+ " values (?, ?, ?, '2026-09-14T23:30:00Z')")
				.params(idOf(SOMEBODY_ELSE), settings.key().seal(FROM_BEFORE, idOf(SOMEBODY_ELSE)), LEFT_BEHIND).update();
	}

	/** As {@link #heLeaves}, where the row of another may be waiting already. */
	private void askerSwitchesItOff() {
		db.sql("delete from google_calendar where competitor_id = ?").param(idOf(ASKER)).update();
	}

	/** A calendar somebody left is kept by the row that names it, and not by whoever left it having another one now. */
	@Test
	void theOldCalendarOfAMemberWhoHasANewOneIsDeletedByWhoLeaves() {
		theOldCalendarOfTheOtherWaitsOnHisAccount();
		hisIsWritten("mine");
		askerSwitchesItOff();

		kept.tellGoogleWhoLeft();

		assertThat(GOOGLE.on).containsOnlyKeys(OTHERS_CALENDAR);
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
	}

	/**
	 * A 403 is not an answer that the calendar is not there, whatever reason it carries: Google says that with a 404
	 * („Handle API errors"). Each refusal is one line in the log, which is how it would be found on the server.
	 */
	@ParameterizedTest
	@CsvSource({"GET, 403, forbidden", "GET, 403, insufficientPermissions", "GET, 429, rateLimitExceeded",
			"GET, 503, backendError", "DELETE, 403, forbidden", "DELETE, 403, insufficientPermissions",
			"DELETE, 429, rateLimitExceeded", "DELETE, 503, backendError"})
	void whatGoogleRefusesOfAnotherIsSaidInTheLogAndThePermissionWaits(String verb, int status, String reason,
			CapturedOutput printed) {
		boolean isLooked = "GET".equals(verb);
		String asked = OTHERS_CALENDAR;
		if (!isLooked) {
			theOldCalendarOfTheOtherWaitsOnHisAccount();
			asked = LEFT_BEHIND;
		}
		String refused = asked;
		connecting("mine");
		askerSwitchesItOff();
		GOOGLE.instead = one -> verb.equals(one.verb()) && one.path().endsWith(refused)
				? Reply.refusing(status, reason) : null;

		kept.tellGoogleWhoLeft();

		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(db.sql("select calendar_id from google_calendar_leaving where calendar_id is not null")
				.query(String.class).list()).isEqualTo(isLooked ? List.of() : List.of(LEFT_BEHIND));
		assertThat(printed.getAll())
				.containsOnlyOnce("Google did not " + (isLooked ? "look at" : "delete") + " the calendar: " + status + " "
						+ reason)
				.doesNotContain("access-of-", HIS_PERMISSION, refused, "what-was-sent");
	}

	/** He deleted the calendar on the second account by hand: there is nothing there to keep the old permission for. */
	@Test
	void besideABrokenOneTheOldPermissionDoesNotWaitToBeForgotten() {
		isPermittedAnew("prvi");
		GOOGLE.instead = one -> FROM_BEFORE.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;
		run();
		anHourLater();
		GOOGLE.on.remove(column("calendar_id", ASKER));
		set("checked_at = '2020-01-01T00:00:00Z'");

		run();

		assertThat(column("state", ASKER)).isEqualTo("broken");
		assertThat(GOOGLE.permissions).doesNotContainKey(FROM_BEFORE);
		assertThat(leaving()).isEmpty();
	}

	/** He took the permission of the portal back at Google, which the portal has not found out yet. */
	@Test
	void aPermissionOfAnotherThatIsOverKeepsNone() {
		theOtherIsOnHisAccount();
		GOOGLE.permissions.remove(OTHERS_PERMISSION);
		connecting("mine");
		heLeaves();

		/* the look at his calendar is once a day, so only who left is told here */
		kept.tellGoogleWhoLeft();

		assertThat(column("state", SOMEBODY_ELSE)).as("not found out yet").isEqualTo("on");
		assertThat(GOOGLE.permissions).isEmpty();
		assertThat(leaving()).isEmpty();
	}

	@Test
	void whereNobodyKnowsWhetherTheOthersStandsThePermissionWaits() {
		theOtherIsOnHisAccount();
		connecting("mine");
		heLeaves();
		GOOGLE.instead = one -> OTHERS_PERMISSION.equals(one.form().get("refresh_token")) ? new Reply(503, "") : null;

		run();

		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(leaving()).containsExactly(idOf(ASKER));
	}

	/** A third one of the same account, whose permission stands, comes after one whose permission is over. */
	@Test
	void behindOneThatIsOverAnotherThatStandsStillKeepsIt() {
		theOtherIsOnHisAccount();
		GOOGLE.permissions.remove(OTHERS_PERMISSION);
		long third = idOf(LAPSED);
		GOOGLE.permissions.put("permission-of-treci", HIS_ACCOUNT);
		GOOGLE.on.put("treci@g", HIS_ACCOUNT);
		db.sql("insert into google_calendar (competitor_id, contents, state, sealed_grant, calendar_id, checked_at)"
						+ " values (?, 'mine', 'on', ?, 'treci@g', ?)")
				.params(third, settings.key().seal("permission-of-treci", third), java.sql.Timestamp.from(NOW)).update();
		assertThat(third).isGreaterThan(idOf(SOMEBODY_ELSE));
		connecting("mine");
		heLeaves();

		kept.tellGoogleWhoLeft();

		assertThat(column("state", SOMEBODY_ELSE)).as("not found out yet, so he is looked at first").isEqualTo("on");
		assertThat(GOOGLE.permissions).containsKeys(HIS_PERMISSION, "permission-of-treci");
		assertThat(leaving()).isEmpty();
	}

	/**
	 * The other's permission is sealed under a number that is not his, as one under a key this server no longer has: the
	 * portal can never write his calendar again, so it keeps nobody's permission.
	 */
	@Test
	void aPermissionOfAnotherThatCannotBeOpenedKeepsNone() {
		theOtherIsOnHisAccount();
		db.sql("update google_calendar set sealed_grant = ? where competitor_id = ?")
				.params(settings.key().seal(OTHERS_PERMISSION, idOf(ASKER)), idOf(SOMEBODY_ELSE)).update();
		/* the change of his permission put the old one among those leaving, which is not what this case is about */
		db.sql("delete from google_calendar_leaving").update();
		connecting("mine");
		heLeaves();

		/* the look at his calendar is once a day, so only who left is told here */
		kept.tellGoogleWhoLeft();

		assertThat(column("state", SOMEBODY_ELSE)).as("not found out yet, so he is looked at").isEqualTo("on");
		assertThat(GOOGLE.permissions).isEmpty();
		assertThat(leaving()).isEmpty();
	}

	/** The first of the others is on an account of his own, and the second on the one of who leaves. */
	@Test
	void theCalendarOfEveryOtherMemberIsAskedAbout() {
		long third = idOf(LAPSED);
		GOOGLE.permissions.put("permission-of-treci", HIS_ACCOUNT);
		GOOGLE.on.put("treci@g", HIS_ACCOUNT);
		db.sql("insert into google_calendar (competitor_id, contents, state, sealed_grant, calendar_id, checked_at)"
						+ " values (?, 'mine', 'on', ?, 'treci@g', ?)")
				.params(third, settings.key().seal("permission-of-treci", third), java.sql.Timestamp.from(NOW)).update();
		assertThat(third).isGreaterThan(idOf(SOMEBODY_ELSE));
		connecting("mine");
		heLeaves();

		kept.tellGoogleWhoLeft();

		assertThat(GOOGLE.permissions).containsKeys(HIS_PERMISSION, "permission-of-treci");
		assertThat(leaving()).isEmpty();
	}

	private long anotherWithACalendarElsewhere() {
		long third = idOf(LAPSED);
		GOOGLE.permissions.put("permission-of-treci", "treci");
		GOOGLE.on.put("treci@g", "treci");
		db.sql("insert into google_calendar (competitor_id, contents, state, sealed_grant, calendar_id, checked_at)"
						+ " values (?, 'mine', 'on', ?, 'treci@g', ?)")
				.params(third, settings.key().seal("permission-of-treci", third), java.sql.Timestamp.from(NOW)).update();

		return third;
	}

	@Test
	void calendarsOnOtherAccountsAreOneLineInTheLogAndNotOneEach(CapturedOutput printed) {
		anotherWithACalendarElsewhere();
		connecting("mine");
		heLeaves();

		run();

		assertThat(GOOGLE.permissions).doesNotContainKey(HIS_PERMISSION);
		assertThat(printed.getAll()).doesNotContain("Google did not look at the calendar")
				.containsOnlyOnce("A Google permission is given back: 2 calendars of other members were asked about");
	}

	@Test
	void afterOneAnswerThatIsNoneTheOthersAreNotAsked() {
		anotherWithACalendarElsewhere();
		connecting("mine");
		heLeaves();
		GOOGLE.instead = one -> "GET".equals(one.verb()) ? new Reply(503, "") : null;

		run();

		assertThat(GOOGLE.asked).filteredOn(one -> "GET".equals(one.verb())).hasSize(1);
		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(leaving()).containsExactly(idOf(ASKER));
	}

	/** Google takes back everything of this portal on an account at once, so the old one goes with the calendar alone. */
	@Test
	void whoeverIsBackAlreadyKeepsHisNewPermission() {
		hisIsWritten("mine");
		String old = hisOnGoogle();
		heLeaves();
		connecting("mine");

		run();

		assertThat(hisOnGoogle()).isNotEqualTo(old);
		assertThat(GOOGLE.permissions).containsKey(HIS_PERMISSION);
		assertThat(leaving()).isEmpty();
	}

	@Test
	void whoeverLeavesBeforeOneWasMadeOnlyGivesHisPermissionBack() {
		connecting("mine");
		heLeaves();

		run();

		assertThat(askedForHim()).extracting(Asked::line).containsExactly("POST /token",
				"GET /calendar/v3/calendars/" + OTHERS_CALENDAR);
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
		assertThat(leaving()).isEmpty();
	}

	@Test
	void whatIsGoneAlreadyIsNoTrouble() {
		hisIsWritten("mine");
		GOOGLE.on.remove(hisOnGoogle());
		heLeaves();
		GOOGLE.instead = one -> one.path().equals("/revoke") ? new Reply(400, "{\"error\":\"invalid_token\"}") : null;
		run();
		assertThat(leaving()).isEmpty();

		connecting("mine");
		GOOGLE.permissions.remove(HIS_PERMISSION);
		heLeaves();
		run();
		assertThat(leaving()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({"/token", "/calendar/v3/calendars/", "/revoke"})
	void googleIsToldAgainInAnHourWhereItDidNotHear(String where) {
		hisIsWritten("mine");
		heLeaves();
		GOOGLE.instead = one -> one.path().startsWith(where) && !one.form().containsValue(OTHERS_PERMISSION)
				? new Reply(503, "") : null;

		run();
		run();

		assertThat(leaving()).containsExactly(idOf(ASKER));
		assertThat(GOOGLE.asked).filteredOn(one -> HIS_PERMISSION.equals(one.form().get("refresh_token"))).hasSize(1);
		assertThat(db.sql("select retry_at = '2026-09-14T23:30:00Z' from google_calendar_leaving").query(Boolean.class)
				.single()).isTrue();

		GOOGLE.instead = one -> null;
		db.sql("update google_calendar_leaving set retry_at = '2026-09-14T22:30:00Z'").update();
		run();

		assertThat(leaving()).isEmpty();
		assertThat(GOOGLE.permissions).containsOnlyKeys(OTHERS_PERMISSION);
	}

	@Test
	void aPermissionThatNoLongerOpensHasNobodyToBeToldTo() {
		db.sql("insert into google_calendar_leaving (member, sealed_grant) values (1, 'v1.AAAA')").update();

		run();

		assertThat(leaving()).isEmpty();
	}
}
