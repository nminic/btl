package com.btl.portal.web;

import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.season.SeasonClock;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.Optional;

/**
 * THE EVENT'S DAY IS THE DAY OF ITS FIRST RACE, AND THE ADDRESS MOVES WITH THE YEAR OF THAT DAY.
 *
 * <p>Owner, 10.08.2026: „Datum dogadjaja nije zaseban podatak nego dan prve trke ... Trka uneta ili
 * pomerena na raniji dan ne pravi gresku: dogadjaj tog trenutka pocinje ranije i njegov datum je
 * taj dan", and, 19.10.2026, of the race a moderator adds to an event together with a member's
 * result (PDL P9, „Datum trke na događaju"): „ako pomerim datum trke unutar dogadjaja na ranije,
 * menja se i njemu datum. Ne moze poceti trka pre dogadjaja na kojem je".
 *
 * <p><b>Why this is a class of its own and not {@link RaceWriteApi}'s private methods, which is
 * what it was until 19.10.2026.</b> Two writers now put a race under an event that is already
 * there: the administration through {@code POST /api/races}, and the approval of a member's run
 * on a race the calendar does not hold, which since the owner's choice of 19.10.2026 puts its race
 * on an existing event instead of refusing (PDL P9, „Nova trka na postojećem događaju"). Both have
 * to ask the same three things in the same order - which day the event will begin on, which address
 * that day gives it, and writing the two down - and a second copy of them in
 * {@link VerificationWriteApi} would be a second home of one rule (ADL A31). So they moved here, word
 * for word, and both callers ask them of this class. Moved and not changed: the cases of
 * {@code RaceWriteApiTest} and {@code TheEventBeginsWithItsFirstRaceTest} hold what they did.
 *
 * <p>Static over a {@link JdbcClient} the caller hands in, the shape
 * {@link EventWriteApi#addressIsTakenBySomebodyElse} already has: every caller is inside a
 * transaction of its own, and a bean here would be a second object holding the same connection.
 */
final class TheDayOfAnEvent {

	/** The event a race hangs off, as it stands before the write decides its day. */
	record Standing(long id, String slug, String name, LocalDate date, String kind) {
	}

	private TheDayOfAnEvent() {
	}

	/**
	 * THE DAY THE EVENT WILL BEGIN ON ONCE THIS WRITE HAS LANDED.
	 *
	 * <p>Worked out BEFORE anything is written, which is the same order
	 * {@link EventWriteApi#change} keeps and for the same reason: the address is built out
	 * of this day and may be refused, and a refusal that had already written half of itself
	 * would answer 409 and leave the calendar changed.
	 *
	 * <p>{@code exceptRace} is the race this request is changing or taking away, so what is
	 * asked of the table is the races that will still be there. It is null for a race being
	 * entered, since there is nothing yet to leave out - asked as
	 * {@code id is distinct from null}, which every existing row satisfies, rather than
	 * through a key no row is supposed to hold.
	 *
	 * @param andThisRace the day the race will run on, or null where it is being deleted
	 */
	static LocalDate theDayItWillBeginOn(JdbcClient db, Standing event, Long exceptRace,
			LocalDate andThisRace) {
		/* The earliest morning as a ROW rather than as `min(date)`, so that "no race at
		   all" is no row instead of one row holding null: the two read alike through a
		   mapper and only one of them is a day. */
		Optional<LocalDate> others = db.sql("select date from race"
						+ " where event_id = ? and id is distinct from cast(? as bigint)"
						+ " order by date limit 1")
				.params(event.id(), exceptRace)
				.query((row, one) -> row.getDate(1).toLocalDate())
				.optional();

		/* THE LAST RACE TAKEN AWAY LEAVES THE DAY WHERE IT IS, for the reason the javadoc of
		   RaceWriteApi gives: „dan prve trke" has no answer where there is no race, the column
		   is NOT NULL, and an event with no race and a day of its own is the ordinary shape
		   a gathering already has. */
		if (andThisRace == null) {
			return others.orElse(event.date());
		}

		return others.filter(day -> day.isBefore(andThisRace)).orElse(andThisRace);
	}

	/**
	 * WHETHER THIS WRITE WOULD PULL AN EVENT THAT IS STILL AHEAD BACK INTO THE YEAR JUST ENDED, which is
	 * refused at every time of the year and on every road that puts a race under an event.
	 *
	 * <p>PDL P9, owner, 07.11.2026, „Trka koja bi događaj koji još predstoji povukla u prošlu godinu odbija
	 * se uvek, na svim putevima (administracija, liga, odobravanje), ne samo u prozoru 1.1. Izričito
	 * pomeranje celog događaja („Izmeni događaj”) ostaje dozvoljeno." (offered and not chosen: only in the
	 * window, as PR 696 had it). It widens the decision of 06.11.2026, „U prozoru 1. januara od 00:00 do
	 * 10:00 server odbija trku iz stare godine na događaju koji još predstoji. Povod (primer izložen
	 * vlasniku): događaj zakazan za 5.1. na koji se doda trka od 31.12. pomerio bi se na prošlu godinu
	 * (datum događaja je dan najranije trke, 21.09.2026) i izgubio najave dolaska.", which had the ten
	 * hours of 1 January in it and no longer does. It still narrows only what the decision of 20.10.2026
	 * allowed in those ten hours, „sme se sastaviti trka na događaju druge godine": the race of New Year's
	 * Eve goes on an event that is not ahead, and a race of the new year goes on an event of the old.
	 *
	 * <p><b>The two halves of the sentence, each asked of its own value:</b>
	 * <ul>
	 * <li><b>Still ahead</b> is {@code event.date() >= today} in the league's day, so the event dated today
	 * is ahead too (owner, 07.11.2026, „Događaj zakazan za danas takođe „još predstoji”, pa se u prozoru
	 * odbija i trka od 31.12. na događaju od 1.1. (najave dolaska ne nestaju)"; offered and not chosen:
	 * only an event after today). It is the reading {@code AttendanceApi.STILL_AHEAD} had over an event until
	 * 28.11.2026, and has over a race since (V119): a race dated today still takes announcements.
	 * <li><b>A race of an earlier year</b> is the day the event WOULD BEGIN ON falling in a year strictly
	 * before the year the event now begins in. PDL P9, owner, 07.11.2026, „„Prošla godina” znači svaka godina
	 * ranija od one u kojoj događaj sada počinje: odbija se i trka iz 2026. na događaju iz 2028, i trka od
	 * 30.12. na događaju zakazanom za 1.3. sledeće godine." (offered and not chosen: only the year before the
	 * current one). Nothing is compared with the league's current year. A race of the event's own year, or of
	 * a later one, moves the event into no earlier year and is not refused. For an event that is ahead the
	 * year of the day it will begin on is earlier than the event's exactly when the year of the day typed is,
	 * since the event begins on the earlier of the two; asked of the first because that is the day that moves.
	 * </ul>
	 *
	 * @param beginning the day the event will begin on once this write has landed
	 *                  ({@link #theDayItWillBeginOn})
	 * @param now       the moment of the write
	 */
	static boolean pullsAnEventStillAheadIntoTheYearJustEnded(Standing event, LocalDate beginning,
			ZonedDateTime now) {
		LocalDate today = now.withZoneSameInstant(SeasonClock.ZONE).toLocalDate();

		return !event.date().isBefore(today) && beginning.getYear() < event.date().getYear();
	}

	/**
	 * The address that event answers at once it begins on that day.
	 *
	 * <p>The SAME NAME on both sides, which is the whole of it: a race cannot rename an
	 * event, so the only thing that can move the address is the year. Asked this way the
	 * rule keeps an imported address carrying a month ({@code gradska-liga-usce-2017-05}),
	 * which no rule here could rebuild and everything joined to it is joined through.
	 */
	static String addressFor(Standing event, LocalDate beginning) {
		return EventAddress.keptOrRebuilt(event.name(), beginning,
				event.name(), event.date(), event.slug());
	}

	/** And writing that day and that address down, for a write of a race. */
	static void theEventNowBeginsOn(JdbcClient db, Standing event, LocalDate beginning,
			String address) {
		writingTheAddress(() -> db.sql("update btl_event set date = ?, slug = ? where id = ?")
				.params(beginning, address, event.id())
				.update());
	}

	/**
	 * A STATEMENT THAT MOVES AN EVENT'S ADDRESS, where another writer may have taken that address after it was asked
	 * about ({@link EventWriteApi#addressIsTakenBySomebodyElse}). The question holds nothing, so two writes may both
	 * find one address free, and {@code btl_event_slug_unique} then refuses the second. Met here and not around the
	 * transaction, so that no other unique index is ever answered as a taken address.
	 */
	static void writingTheAddress(Runnable statement) {
		try {
			statement.run();
		} catch (DuplicateKeyException taken) {
			throw new TheAddressWasTakenMeanwhile();
		}
	}

	/**
	 * <b>An exception and not an answer carried back</b>: the database has aborted the transaction, so nothing more
	 * may be asked of it and all of it goes back. Each route answers it, outside the transaction, with the sentence an
	 * address taken before the question gets. No stack: it is a refusal, not a fault.
	 */
	static final class TheAddressWasTakenMeanwhile extends RuntimeException {

		private static final long serialVersionUID = 1L;

		private TheAddressWasTakenMeanwhile() {
			super(null, null, false, false);
		}
	}

	static Optional<Standing> theEvent(JdbcClient db, long id) {
		return db.sql("select id, slug, name, date, kind from btl_event where id = ?")
				.param(id).query(TheDayOfAnEvent::standing).optional();
	}

	static Optional<Standing> theEventOfTheRace(JdbcClient db, long race) {
		return db.sql("select e.id, e.slug, e.name, e.date, e.kind from race r"
						+ " join btl_event e on e.id = r.event_id where r.id = ?")
				.param(race).query(TheDayOfAnEvent::standing).optional();
	}

	/**
	 * THE EVENT, AND HELD FOR THIS WRITE UNTIL IT COMMITS ({@code for no key update}), for a writer that
	 * asked about the event before it began to write and must not write over a change made since.
	 *
	 * <p>Asked by {@link VerificationWriteApi} and, since the
	 * reviews of PR 504 and PR 577, by {@link RaceWriteApi} too, which used to read the event plainly and
	 * write in the same breath. A writer asks its questions before it writes, so between the two another
	 * writer can delete the event, or put a race on it that moves its day: held, the event is read again
	 * after that writer has committed, and what it reads is what the day and the address are worked out
	 * from. Unheld, a deleted event would reach the writer as {@code race_event_fk} and a 500, and two
	 * races put on one event at once would each set its day without seeing the other's, which the schema
	 * refuses at commit (V29) as a 500 as well.
	 *
	 * <p><b>{@code for no key update} AND NOT {@code for update}, and the difference is one lock mode.</b>
	 * {@code for update} also stops {@code FOR KEY SHARE}, which a row that points at the event takes on it
	 * through its foreign key. {@code CommentWriteApi#write} is that row: it takes the member's
	 * {@code competitor} row {@code for update} first and then inserts the card, which wants the event
	 * {@code FOR KEY SHARE}; a race change holds the event first and its recount then writes the member a
	 * {@code message}, which wants his {@code competitor} row {@code FOR KEY SHARE}. Each waits for what the
	 * other holds, and the database breaks it with a 500 (measured on the review of PR 597, two runs in two,
	 * and not on {@code main}, which locked the event only through its {@code update}). Held {@code for no
	 * key update} the event still stops every writer that holds it the same way (two of those, an event's
	 * delete, and a change of its address, which is a key update), and no longer stops a row that merely
	 * points at it: the card and the recount cannot wait for each other.
	 *
	 * <p><b>Where a card still waits for the event.</b> {@link #theEventNowBeginsOn} rewrites the address,
	 * and where the year moved that is a key update, which stops {@code FOR KEY SHARE} again from that
	 * statement to the commit. It comes before the recount in {@link RaceWriteApi#change}, but a recount
	 * only writes to members who have a run at the race, and a race with a run is not moved into another
	 * year (P10b, {@code EventWriteApi#wouldStrandAResultInAnotherYear}, asked before anything is written;
	 * a scratch change that moved a marathon with a counted run into 2028 was answered at once, without
	 * standing behind any lock), so the two are not in one transaction.
	 */
	static Optional<Standing> theEventHeldForThisWrite(JdbcClient db, long id) {
		return db.sql("select id, slug, name, date, kind from btl_event where id = ? for no key update")
				.param(id).query(TheDayOfAnEvent::standing).optional();
	}

	/**
	 * THE EVENT THAT ANSWERS AT AN ADDRESS, which is how an approval finds the event a name and a
	 * year already belong to (PDL P9, owner, 19.10.2026, „Isti naziv ne pravi drugi događaj").
	 *
	 * <p>By the address and not by the name, because the address is what is unique
	 * ({@code btl_event_slug_unique}) and what the decision of 10.10.2026 already called the same
	 * event: the name and the year, so a name spelt with letters the address does not keep is the
	 * same event, and the same name in another year is another one.
	 */
	static Optional<Standing> theEventAt(JdbcClient db, String address) {
		return db.sql("select id, slug, name, date, kind from btl_event where slug = ?")
				.param(address).query(TheDayOfAnEvent::standing).optional();
	}

	/** One home for reading an event's standing, since three questions ask for it. */
	private static Standing standing(ResultSet row, int one) throws SQLException {
		return new Standing(row.getLong(1), row.getString(2), row.getString(3),
				row.getDate(4).toLocalDate(), row.getString(5));
	}
}
