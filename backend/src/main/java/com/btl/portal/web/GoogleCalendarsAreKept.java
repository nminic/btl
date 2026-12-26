package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarWords;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.web.GoogleCalendars.Answer;
import com.btl.portal.web.GoogleCalendars.How;
import com.btl.portal.web.RacesForGoogle.ToStand;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * EVERY TWO MINUTES, WHAT STANDS IN EACH MEMBER'S GOOGLE CALENDAR IS COMPARED WITH WHAT IS TO STAND THERE, AND ONLY THE
 * DIFFERENCE IS SENT.
 *
 * <p><b>A COMPARISON ON A CLOCK AND NOT A CALL FROM EVERY ROAD THAT CHANGES A RACE</b>, for the reason
 * {@link FacebookIsAskedToReadAChangedCard} gives: an event, a race, a start, a limit, a town, an announcement and a language
 * change by a dozen roads, and one is no road at all (a fee that lapses, a day that passes). So no request of the
 * administration waits for Google or is slower for it, and a road somebody adds tomorrow is covered. A member who has just
 * given his permission, or changed what goes in, is not kept waiting for the clock ({@link #now}).
 *
 * <p><b>OFF THE CLOCK'S OWN THREAD.</b> The portal has one thread for everything it does on a clock, and Google may take its
 * time; so this works on threads of its own, one run at a time, and a run still going when the next is due is left to finish.
 *
 * <p><b>ONE HAND ON ONE CALENDAR.</b> Whoever writes into it holds its row ({@code held_by}, V139) and says so again before
 * every request, so two runs never make two calendars; and a member who has switched it off, or whose member was deleted,
 * is written to no more from that request on, because the row is gone.
 *
 * <p><b>A FEE THAT HAS LAPSED TAKES OUT WHAT IS STILL TO COME</b>, and the calendar stays with what has passed. PDL: „Izvoz
 * kalendara je benefit samo za članove. Neregistrovani i neplaćeni ga nemaju", and the calendar in a phone goes empty the
 * same way ({@link MyCalendarApi}). It fills again by itself with the season he pays for.
 *
 * <p><b>WHAT ENDS IT.</b> A permission taken back, or a calendar he deleted, is {@code broken} and is asked nothing more: the
 * screen offers him to connect it again. Too many requests or trouble at Google's end is tried again, each time after twice as
 * long, and after {@link #TRIES} times it is {@code broken} as well, so nothing is tried for ever.
 */
@Component
class GoogleCalendarsAreKept {

	private static final Logger LOG = LoggerFactory.getLogger(GoogleCalendarsAreKept.class);

	/** Longer than the few requests between two moments it is said again, each of which has its term. */
	private static final Duration A_HOLD = Duration.ofMinutes(3);

	/** A calendar nothing changes in is looked at once a day, or a permission taken back would show only months later. */
	private static final Duration A_LOOK_EVERY = Duration.ofDays(1);

	/** With the waits below, about four days. */
	static final int TRIES = 24;

	private static final int LONGEST_WAIT_IN_MINUTES = 6 * 60;

	/** How long Google is told that a member has left, before his permission is forgotten untold. */
	private static final Duration TOLD_FOR = Duration.ofDays(3);

	private final JdbcClient db;

	private final GoogleCalendars google;

	private final GoogleSettings settings;

	private final RacesForGoogle races;

	private final Clock clock;

	/** One run at a time; one more that is due while it goes is let go. */
	private final ExecutorService byTheClock = new ThreadPoolExecutor(0, 1, 1, TimeUnit.MINUTES, new SynchronousQueue<>(),
			new ThreadPoolExecutor.DiscardPolicy());

	private final ExecutorService whoeverWaits = Executors.newFixedThreadPool(2);

	GoogleCalendarsAreKept(JdbcClient db, GoogleCalendars google, GoogleSettings settings, RacesForGoogle races,
			Clock clock) {
		this.db = db;
		this.google = google;
		this.settings = settings;
		this.races = races;
		this.clock = clock;
	}

	@PreDestroy
	void stop() {
		byTheClock.shutdownNow();
		whoeverWaits.shutdownNow();
	}

	/** The first of them is set apart only so that a case may keep a server of its own from joining another's. */
	@Scheduled(fixedDelay = 2, initialDelayString = "${btl.google.first-run-in-minutes:1}", timeUnit = TimeUnit.MINUTES)
	void pass() {
		forget();

		if (settings.areSet()) {
			byTheClock.execute(this::everything);
		}
	}

	/** This member's calendar, without waiting for the clock and without the request waiting for Google. */
	void now(long member) {
		whoeverWaits.execute(() -> keep(member, races::whole));
	}

	/** Google is told of whoever has just left, on the same terms. */
	void someoneHasLeft() {
		whoeverWaits.execute(this::tellGoogleWhoLeft);
	}

	/** Who was sent to Google and did not come back, and who left so long ago that Google is not going to hear it. */
	private void forget() {
		db.sql("delete from google_calendar_start where expires_at <= ?").param(at(clock.instant())).update();
		db.sql("delete from google_calendar_leaving where left_at <= ?").param(at(clock.instant().minus(TOLD_FOR))).update();
	}

	/** One run: every calendar that is not {@code broken} and is not waiting, and then whoever left. */
	void everything() {
		Map<MailLanguage, List<ToStand>> whole = new EnumMap<>(MailLanguage.class);

		db.sql("select competitor_id from google_calendar where state <> 'broken'"
						+ " and (retry_at is null or retry_at <= ?) order by state, competitor_id")
				.param(at(clock.instant())).query(Long.class).list()
				.forEach(member -> keep(member, language -> whole.computeIfAbsent(language, races::whole)));

		tellGoogleWhoLeft();
	}

	/**
	 * His calendar as this run took it.
	 *
	 * @param by   the hold of this run, which every statement below asks for
	 * @param look whether it is time to look at the calendar itself, changed or not
	 */
	private record Held(long member, UUID by, boolean whole, boolean on, String sealed, String calendar, boolean look,
			boolean active, MailLanguage language) {
	}

	/** This run is over for this calendar: for good, or until later. Carries nothing, because it is never told to anybody. */
	private static final class Stopped extends RuntimeException {

		private final boolean forGood;

		Stopped(boolean forGood) {
			super(null, null, false, false);
			this.forGood = forGood;
		}
	}

	private static final boolean FOR_GOOD = true;

	private static final boolean UNTIL_LATER = false;

	/**
	 * Brings his calendar to what is to stand in it.
	 *
	 * @param whole gives the whole calendar in a language; a run over everybody works it out once
	 */
	void keep(long member, Function<MailLanguage, List<ToStand>> whole) {
		taken(member).ifPresent(his -> {
			try {
				write(his, whole);
			}
			catch (Stopped stopped) {
				putOff(his, stopped.forGood);
			}
			catch (RuntimeException unforeseen) {
				/* its name and not its words, which may quote what was being sent */
				LOG.warn("A Google calendar was not written: {}", unforeseen.getClass().getSimpleName());
				putOff(his, UNTIL_LATER);
			}
			finally {
				db.sql("update google_calendar set held_by = null, held_until = null where held_by = ?").param(his.by())
						.update();
			}
		});
	}

	private Optional<Held> taken(long member) {
		UUID by = UUID.randomUUID();
		Instant now = clock.instant();

		return db.sql("update google_calendar g set held_by = :by, held_until = :until from account a"
						+ " where a.competitor_id = g.competitor_id and g.competitor_id = :member and g.state <> 'broken'"
						+ " and (g.held_until is null or g.held_until <= :now)"
						+ " and (g.retry_at is null or g.retry_at <= :now)"
						+ " returning g.contents = 'all', g.state = 'on', g.sealed_grant, g.calendar_id,"
						+ " g.checked_at is null or g.checked_at <= :looked, "
						+ AMemberIsActive.of("g.competitor_id", now.atZone(SeasonClock.ZONE)) + ", a.mail_language")
				.param("by", by).param("until", at(now.plus(A_HOLD))).param("member", member).param("now", at(now))
				.param("looked", at(now.minus(A_LOOK_EVERY)))
				.query((row, one) -> new Held(member, by, row.getBoolean(1), row.getBoolean(2), row.getString(3),
						row.getString(4), row.getBoolean(5), row.getBoolean(6), MailLanguage.ofTheColumn(row.getString(7))))
				.optional();
	}

	private void write(Held his, Function<MailLanguage, List<ToStand>> whole) {
		List<ToStand> toStand = his.active() ? his.whole() ? whole.apply(his.language())
				: races.hisOwn(his.member(), his.language()) : List.of();
		Map<String, String> standing = new HashMap<>();
		List<String> toTakeOut = new ArrayList<>();
		Set<String> wanted = toStand.stream().map(one -> one.entry().id()).collect(Collectors.toSet());

		db.sql("select google_id, sent_sha256, day >= ? from google_calendar_entry where competitor_id = ? order by day")
				.params(AttendanceApi.today(clock), his.member())
				.query(row -> {
					standing.put(row.getString(1), row.getString(2));

					/* WHAT HAS PASSED STAYS, whatever is wanted now: it is where he was */
					if (row.getBoolean(3) && !wanted.contains(row.getString(1))) {
						toTakeOut.add(row.getString(1));
					}
				});

		List<ToStand> toSend = toStand.stream()
				.filter(one -> !one.sha256().equals(standing.get(one.entry().id()))).toList();
		boolean changes = !toSend.isEmpty() || !toTakeOut.isEmpty() || !his.on();

		if (!changes && !his.look()) {
			return;
		}

		String access = accessOf(his);
		String calendar = calendarOf(his, access);

		if (calendar.equals(his.calendar())) {
			toSend.forEach(one -> send(his, access, calendar, one, standing.containsKey(one.entry().id())));
			toTakeOut.forEach(id -> takeOut(his, access, calendar, id));
		}
		else {
			/* NOTHING STANDS IN A NEW ONE, whatever was sent into the one before it */
			toStand.forEach(one -> send(his, access, calendar, one, false));
		}

		db.sql("update google_calendar set state = 'on', failures = 0, retry_at = null,"
						+ " last_written_at = case when :changes then :now else last_written_at end where held_by = :by")
				.param("changes", changes).param("now", at(clock.instant())).param("by", his.by()).update();
	}

	private String accessOf(Held his) {
		String grant = settings.key().open(his.sealed(), his.member()).orElseThrow(() -> new Stopped(FOR_GOOD));

		return done(google.anHourOf(grant)).said("access_token");
	}

	/**
	 * The calendar that is written into, made now where there is none.
	 *
	 * <p>A member who connects again brings the calendar he had, if the account he chose still has it: it is looked at, and a
	 * new one is made only where it is gone. From a calendar that stands already, gone is the end: he deleted it.
	 */
	private String calendarOf(Held his, String access) {
		if (his.calendar() != null) {
			if (!his.look()) {
				return his.calendar();
			}

			Answer there = google.calendar(access, his.calendar());

			if (his.on() || !there.is(How.GONE)) {
				done(there);
				db.sql("update google_calendar set checked_at = ? where held_by = ?").params(at(clock.instant()), his.by())
						.update();

				return his.calendar();
			}

			db.sql("delete from google_calendar_entry where competitor_id = ?").param(his.member()).update();
		}

		return aNewOne(his, access);
	}

	private String aNewOne(Held his, String access) {
		stillHeld(his);

		Answer made = google.makeACalendar(access, new CalendarWords(his.language()).name(), SeasonClock.ZONE.getId());

		/* NOBODY CAN SAY WHETHER IT WAS MADE, and asking again could make a second one on his account. */
		if (made.is(How.NOBODY_KNOWS)) {
			throw new Stopped(FOR_GOOD);
		}

		String calendar = done(made).said("id");

		if (db.sql("update google_calendar set calendar_id = ?, checked_at = ? where held_by = ?")
				.params(calendar, at(clock.instant()), his.by()).update() == 0) {
			/* he left while it was being made, so nobody else knows of it: it is written down to be deleted, as any other */
			db.sql("insert into google_calendar_leaving (member, sealed_grant, calendar_id) values (?, ?, ?)")
					.params(his.member(), his.sealed(), calendar).update();
			throw new Stopped(UNTIL_LATER);
		}

		return calendar;
	}

	private void send(Held his, String access, String calendar, ToStand one, boolean stands) {
		stillHeld(his);

		String id = one.entry().id();
		Answer answer = stands ? google.change(access, calendar, id, one.entry().body())
				: google.add(access, calendar, one.entry().body());

		/* Taken out by hand and forgotten by Google since, or there under its name and not known here: the other verb. */
		if (stands && answer.is(How.GONE)) {
			answer = google.add(access, calendar, one.entry().body());
		}

		if (answer.is(How.THERE_ALREADY)) {
			answer = google.change(access, calendar, id, one.entry().body());
		}

		/* An entry Google will never take is remembered as sent, or it would be sent again every two minutes; the reason
		   is in the log, and the others go on. */
		if (!answer.is(How.NOT_TAKEN)) {
			done(answer);
		}

		db.sql("insert into google_calendar_entry (competitor_id, google_id, day, sent_sha256) values (?, ?, ?, ?)"
						+ " on conflict (competitor_id, google_id) do update set day = excluded.day,"
						+ " sent_sha256 = excluded.sent_sha256")
				.params(his.member(), id, one.entry().day(), one.sha256()).update();
	}

	private void takeOut(Held his, String access, String calendar, String id) {
		stillHeld(his);

		Answer answer = google.remove(access, calendar, id);

		if (!answer.is(How.GONE)) {
			done(answer);
		}

		db.sql("delete from google_calendar_entry where competitor_id = ? and google_id = ?").params(his.member(), id)
				.update();
	}

	/** Said again before every request that writes, so a run whose row is gone, or taken by another, writes no more. */
	private void stillHeld(Held his) {
		if (db.sql("update google_calendar set held_until = ? where held_by = ?")
				.params(at(clock.instant().plus(A_HOLD)), his.by()).update() == 0) {
			throw new Stopped(UNTIL_LATER);
		}
	}

	private static Answer done(Answer answer) {
		if (!answer.is(How.DONE)) {
			throw new Stopped(answer.is(How.TAKEN_BACK) || answer.is(How.GONE));
		}

		return answer;
	}

	/** Two minutes, four, eight, and at most six hours; after the last of them it is over. */
	private void putOff(Held his, boolean forGood) {
		db.sql("update google_calendar set state = case when :over or failures >= :tries then 'broken' else state end,"
						+ " failures = failures + 1,"
						+ " retry_at = cast(:now as timestamptz) + least(power(2, failures + 1), :longest)"
						+ " * interval '1 minute' where held_by = :by")
				.param("over", forGood).param("tries", TRIES).param("now", at(clock.instant()))
				.param("longest", LONGEST_WAIT_IN_MINUTES).param("by", his.by()).update();
	}

	private record Left(long id, long member, String sealed, String calendar) {
	}

	/**
	 * THE CALENDAR GOES FROM HIS ACCOUNT AND HIS PERMISSION IS GIVEN BACK, and then nothing of it is here. Until Google has
	 * said so, it is told again every hour. What nobody foresaw is the trouble of one of them, and those after him are told.
	 * Those with a calendar go first, because a permission given back may be the one that deletes it.
	 */
	void tellGoogleWhoLeft() {
		db.sql("select id, member, sealed_grant, calendar_id from google_calendar_leaving"
						+ " where retry_at is null or retry_at <= ? order by calendar_id is null, id")
				.param(at(clock.instant()))
				.query((row, one) -> new Left(row.getLong(1), row.getLong(2), row.getString(3), row.getString(4)))
				.list()
				.forEach(one -> {
					if (isToldWhateverHappens(one)) {
						db.sql("delete from google_calendar_leaving where id = ?").param(one.id()).update();
					}
					else {
						db.sql("update google_calendar_leaving set retry_at = ? where id = ?")
								.params(at(clock.instant().plus(Duration.ofHours(1))), one.id()).update();
					}
				});
	}

	private boolean isToldWhateverHappens(Left one) {
		try {
			return isTold(one);
		}
		catch (RuntimeException unforeseen) {
			/* its name and not its words, as above */
			LOG.warn("Google was not told of a calendar that is left: {}", unforeseen.getClass().getSimpleName());

			return false;
		}
	}

	/**
	 * What stands for that member now, if anything does.
	 *
	 * @param calendar the calendar his row names, which until it is looked at may be one from before
	 * @param seen     whether the permission he has now has reached it
	 * @param sealed   the permission he has now, or null where he has none
	 */
	private record Now(String calendar, boolean seen, boolean broken, String sealed) {

		/** The calendar the permission he has now is known to reach, or null. */
		String reached() {
			return seen ? calendar : null;
		}

		/** Nobody can say yet which account the permission he has now is of. A broken one is never going to say. */
		boolean isNotKnownYet() {
			return !seen && !broken;
		}
	}

	private static final Now NOTHING = new Now(null, false, true, null);

	/**
	 * One permission that is over: its calendar deleted, and then the permission itself given back.
	 *
	 * <p><b>HE MAY HAVE GIVEN ANOTHER ONE SINCE, AND ON THE SAME ACCOUNT GOOGLE TAKES BACK BOTH AT ONCE.</b> Which account a
	 * permission is of the portal does not know and does not ask to know. What it can ask is whether the old permission reaches
	 * the calendar the new one holds: Google answers 404 about a calendar of another account („Handle API errors"). Where it
	 * does reach it, the account is one, and the old permission goes with the new one the day he takes that off.
	 *
	 * <p><b>AND ANOTHER MEMBER MAY KEEP HIS CALENDAR ON THAT ACCOUNT</b> (a household with one account), so before any
	 * permission is given back it is asked whether it reaches the calendar of anybody else, one that lives or one that is
	 * still to be deleted ({@link #isGivenBack}).
	 */
	private boolean isTold(Left one) {
		Optional<String> grant = settings.key().open(one.sealed(), one.member());

		/* sealed under a key this server no longer has: there is nothing to tell Google with */
		if (grant.isEmpty()) {
			return true;
		}

		Answer access = google.anHourOf(grant.get());

		if (access.is(How.TAKEN_BACK)) {
			return true;
		}

		if (!access.is(How.DONE)) {
			return false;
		}

		Now now = db.sql("select calendar_id, checked_at is not null, state = 'broken', sealed_grant from google_calendar"
						+ " where competitor_id = ?").param(one.member())
				.query((row, at) -> new Now(row.getString(1), row.getBoolean(2), row.getBoolean(3), row.getString(4)))
				.optional()
				.orElse(NOTHING);

		if (one.calendar() != null) {
			/* THE CALENDAR HE HAS NOW IS NOT DELETED. This permission may still be of another account, where nothing was made. */
			if (one.calendar().equals(now.reached())) {
				return isGivenBack(grant.get(), access.said("access_token"), one.member(), now);
			}

			if (one.calendar().equals(now.calendar()) && now.isNotKnownYet()
					|| !isDeleted(access.said("access_token"), one)) {
				return false;
			}
		}

		return !now.isNotKnownYet() && !anotherOfHisIsStillToBeDeleted(one.member())
				&& isGivenBack(grant.get(), access.said("access_token"), one.member(), now);
	}

	private boolean isDeleted(String access, Left one) {
		Answer answer = google.deleteTheCalendar(access, one.calendar());

		if (!answer.is(How.DONE) && !answer.is(How.GONE)) {
			return false;
		}

		forgetTheCalendarOf(one);

		return true;
	}

	/** If it is on the same account, only the permission that is about to be given back can delete it. */
	private boolean anotherOfHisIsStillToBeDeleted(long member) {
		return db.sql("select exists (select 1 from google_calendar_leaving where member = ? and calendar_id is not null)")
				.param(member).query(Boolean.class).single();
	}

	/**
	 * GIVES THE PERMISSION BACK, UNLESS A CALENDAR THAT LIVES WOULD GO WITH IT: his own of now, or another member's. A
	 * calendar of another member lives only while his own permission does.
	 *
	 * <p>Whatever Google does not say for certain leaves the permission waiting, to be asked about again, and nothing more
	 * is asked this time.
	 *
	 * @return whether this permission is done with: given back, or left to the calendar that lives on its account
	 */
	private boolean isGivenBack(String grant, String access, long member, Now now) {
		if (now.reached() != null) {
			Answer there = google.calendar(access, now.reached());

			if (!there.is(How.GONE)) {
				return there.is(How.DONE);
			}

			/* Of another account, or deleted by hand so that no permission finds it. A broken one has nothing to lose. */
			if (!now.broken() && !isOfAnotherAccount(member, now)) {
				return false;
			}
		}

		List<Others> others = db.sql("select competitor_id, calendar_id, sealed_grant from google_calendar"
						+ " where competitor_id <> ? and state <> 'broken' and calendar_id is not null order by competitor_id")
				.param(member)
				.query((row, one) -> new Others(row.getLong(1), row.getString(2), row.getString(3))).list();

		for (Others other : others) {
			Answer there = google.isThereACalendar(access, other.calendar());

			if (there.is(How.GONE)) {
				continue;
			}

			if (!there.is(How.DONE)) {
				return false;
			}

			/* It is on this account. It keeps the permission unless its own is over, which may not be known here yet. */
			Optional<Answer> his = settings.key().open(other.sealed(), other.member()).map(google::anHourOf);

			if (his.isPresent() && !his.get().is(How.TAKEN_BACK)) {
				return his.get().is(How.DONE);
			}
		}

		if (!areDeletedThoseStillLeaving(access)) {
			return false;
		}

		if (!others.isEmpty()) {
			/* one line, and not one for every member whose calendar is on some other account */
			LOG.info("A Google permission is given back: {} calendars of other members were asked about", others.size());
		}

		Answer answer = google.giveBack(grant);

		return answer.is(How.DONE) || answer.is(How.NOT_TAKEN);
	}

	private record Others(long member, String calendar, String sealed) {
	}

	/**
	 * THE CALENDARS OF WHOEVER ELSE HAS LEFT AND MAY BE ON THIS ACCOUNT, before the permission that can delete them goes: two
	 * of one account who leave together would otherwise leave the second calendar on it for good, because the first
	 * permission given back takes the second with it. They are deleted now rather than waited for, so no two of them can wait
	 * for each other. A calendar somebody still has a row for is not touched.
	 *
	 * @return false where Google did not say, so the permission has to stay
	 */
	private boolean areDeletedThoseStillLeaving(String access) {
		for (Left one : db.sql("select l.id, l.member, l.sealed_grant, l.calendar_id from google_calendar_leaving l"
						+ " where l.calendar_id is not null and not exists (select 1 from google_calendar g"
						+ " where g.calendar_id = l.calendar_id) order by l.id")
				.query((row, at) -> new Left(row.getLong(1), row.getLong(2), row.getString(3), row.getString(4))).list()) {
			Answer answer = google.deleteTheCalendarIfThere(access, one.calendar());

			/* of another account: his own permission is the one that deletes it */
			if (answer.is(How.GONE)) {
				continue;
			}

			if (!answer.is(How.DONE)) {
				return false;
			}

			forgetTheCalendarOf(one);
		}

		return true;
	}

	private void forgetTheCalendarOf(Left one) {
		db.sql("update google_calendar_leaving set calendar_id = null where id = ?").param(one.id()).update();
	}

	/** Said by the permission he has now: it finds the calendar the old one did not, or it is over and has nothing to lose. */
	private boolean isOfAnotherAccount(long member, Now now) {
		return settings.key().open(now.sealed(), member).map(grant -> {
			Answer hour = google.anHourOf(grant);

			return hour.is(How.TAKEN_BACK)
					|| hour.is(How.DONE) && google.calendar(hour.said("access_token"), now.reached()).is(How.DONE);
		}).orElse(false);
	}

	private static Timestamp at(Instant moment) {
		return Timestamp.from(moment);
	}
}
