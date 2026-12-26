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
import java.util.concurrent.ConcurrentHashMap;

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

		assertThat(askedForHim()).extracting(Asked::line).containsExactly("POST /token");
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
