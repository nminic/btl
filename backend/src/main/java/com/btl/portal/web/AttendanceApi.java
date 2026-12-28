package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.List;

/**
 * WHO SAID THEY ARE COMING, closed in two steps: a visitor by the chain, and anybody signed
 * in who is neither an active member nor the administration by this class.
 *
 * <p><b>Read by active members and by the administration, and by nobody else, since
 * 03.10.2026.</b> The owner, 11.08.2026: „Tu listu ko je prijavljen takođe vide samo ulogovani
 * članovi" (PDL P6, „Spisak najavljenih vide samo prijavljeni"), narrowed on 03.10.2026 by his
 * choice between offered outcomes, which PDL records as „Najavu dolaska daju i spisak
 * najavljenih vide aktivni članovi (važeća članarina), a spisak vidi i administracija" (the
 * record's sentence, not his own words). A visitor sees the calendar and its
 * results; who plans to be at one of them he does not, and since that day neither does somebody
 * whose fee has lapsed, somebody who registered and never paid, or an account that races for
 * nobody unless it is the administration.
 *
 * <p><b>The visitor is still the chain's.</b> Everything under {@code /api} is shut and
 * {@link ApiSecurity#READ_BY_ANYBODY} opens a few things by name; this route is simply absent
 * from it, so the chain answers 401 before this class ever runs, which is how
 * {@link CommentApi} closes {@code /api/comments} toward a visitor (and, since 03.10.2026, it asks
 * the rest of the same class, in the same words). <b>The rest is asked here</b>, of
 * {@link ActiveMemberOrAdministration}, and the refusal is the 404 an address that maps
 * nothing answers, sent through {@code sendError} the way {@link InboxApi} refuses an account
 * that names no member: ADL A8, „prijavljen kome pravo nedostaje dobija 404".
 *
 * <p><b>And it needs no {@link RightIsNeeded}.</b> Reading who is going is not a moderator's
 * action and there is no box a superadmin ticks for it: it comes with being a member in good
 * standing, or with being the administration at all, so it is named in
 * {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT} rather than asking for a tick nobody was
 * ever going to be given.
 *
 * <p><b>The answer is the same list of rows to everybody who may read it, the administration
 * included.</b> Who may read is one thing that differs by reader; which rows they read does not,
 * so the paragraph below about a lapsed membership holds for a moderator too. That is this
 * class's reasoning and not a recorded decision: nothing the owner said gives the
 * administration a wider list, and a second shape of the same answer would be a second thing
 * to keep right. <b>One field of a row does differ by reader, {@code resultEntered}, and only
 * in one direction</b>; the paragraph under {@link Attendance} says why.
 *
 * <p><b>A RACE AND NOT AN EVENT, SINCE 28.11.2026 (V119).</b> The owner: „Želim da se takmicari
 * prijavljuju ubuduće na nivou trke, a ne događaja" (PDL P6, „Najava dolaska ide na nivo TRKE"). So
 * a row names {@code raceId}, a member may stand on two races of one event, and the screen draws
 * each race's own (PDL, „Izgled i zatečene najave": „svaka trka ima nezavisan prekidač"). The event
 * a race belongs to is the race's to say ({@code /api/races} serves {@code eventId}), so it is not
 * answered here a second time.
 *
 * <p><b>ONLY A RACE STILL AHEAD, which is the noun the owner's decision is built on.</b>
 * „Prijavljen član najavljuje odlazak na BUDUĆI događaj" (PDL P6, 11.08.2026, „Prijavljen član
 * najavljuje odlazak na budući"), and on 28.11.2026 the planned race on the profile „nestaje kad
 * datum trke prođe": the day is THE RACE'S, so on an event of two mornings the race of the first
 * stops answering while the race of the second still does. PDL P10 has said from the start that
 * saying so is „samo iskazana namera, ne obaveza" - an intention, not a memory. PDL P5, „DNF i
 * nedolazak se ne evidentiraju" is the other half of the same sentence, so the portal never turns
 * an intention into a record of what really happened. A row in {@code attending} does not delete
 * itself the day its race is run, so without this filter every race ever held would keep answering
 * with whoever last said they meant to go to it.
 *
 * <p><b>The boundary is the database's schema and not `current_date`, and for the
 * reason {@code WhatTimeItIs} gives: a server kept in UTC is still living in yesterday
 * for the first hour of a Belgrade day.</b> The clock is a bean so the one day this
 * class is about - the day an event stops being future - can be measured on a chosen
 * date instead of waiting for the calendar to cross it, the same shape
 * {@code ResultApi} already reads the running season by.
 *
 * <p><b>ONE BOUNDARY FOR THE LIST AND FOR THE WRITE, AND IT IS {@link #STILL_AHEAD}.</b>
 * {@link AttendanceWriteApi} refuses to take or drop an announcement for an event this list
 * would no longer show, and it asks with the same words in the same zone rather than with a
 * comparison of its own: two spellings of one boundary are two boundaries the day one of them
 * is edited. {@code >=}, so a race run today is still ahead for this purpose - a member
 * can still say they are coming to something that has not finished being run (PDL, 07.11.2026,
 * „Događaj zakazan za danas takođe „još predstoji”").
 *
 * <p><b>THE SCREEN DRAWS THE SAME COMPARISON ON THE SAME DAY, SINCE 20.10.2026.</b> This said
 * until then that the frontend „already draws this exact boundary, one field away", and the
 * field was right and the day was not: {@code GoingToEvent.tsx} hides the section when
 * {@code event.date < today}, and the screen's {@code today} was then the day in UTC, so at the
 * instant {@code AttendanceApiTest} is fixed on, 2026-09-14T22:30Z, the screen answered the 14th
 * while Belgrade was already on the 15th. The owner struck that day with „Zajednički sat ekrana
 * vraća beogradski dan" (ADL A7, 20.10.2026): the shared clock, {@code realToday()} in
 * {@code clock/context.ts}, now reads the day in {@code Europe/Belgrade}, winter and summer
 * alike, so the screen and this server count the same day at the same instant. What is left is a
 * boundary of time and not of zone: the clock looks again once a minute and on return to the
 * tab, so a page left open across Belgrade midnight can still offer the switch on the event of
 * the day before until its next look, and this server then refuses it with
 * {@link AttendanceWriteApi#THE_EVENT_HAS_BEEN_RUN}, which the screen says in words. The server
 * is what decides.
 *
 * <p><b>AND WITHOUT A MEMBERSHIP IN GOOD STANDING, AN INTENTION DOES NOT COME OUT OF
 * HERE EITHER - the fourth time this exact class of leak has been named, after pairs,
 * results and comments, all on 13.09.2026.</b> {@code PairApi}: „Ne postoji par onda,
 * raskida se" excludes both halves of a pair the same way; {@code CommentApi}
 * ({@code b53-komentari}, PR 278) withholds only the number, because a comment carries
 * a name to keep beside it ({@code who}, V7's tombstone). {@code attending} carries no
 * such second field -
 * {@code ADL.md} measured it directly: „attendance.json | 28 | 2 | nema ključ | tabela
 * attending; samo par (eventId, memberNumber)" - so there is nothing here for a lapsed
 * member's row to survive as. Leaving the bare number in would do exactly what
 * {@code PairApi} already refuses: a number that leaves THIS answer and not
 * {@code /api/competitors} names, through the DIFFERENCE between the two rather than
 * through any field in either, the one thing section 3 of the privacy policy puts beside the date of birth -
 * „sve u vezi sa članarinom" ({@code ADL.md} P-javno, 13.09.2026, naming „prisustvo"
 * among the seven resources that rule covers by name). So the row is left out whole,
 * not half-answered: there is no partial shape between "in" and "out" for a pair this
 * bare.
 *
 * <p><b>What the file the portal served until 21.09.2026 carries is not read as a
 * floor for this.</b> {@code mock/attendance.json} still names member {@code 000032}
 * (whose fee has lapsed) and {@code 999999} (no competitor by that number exists at
 * all) against the same event - prototype fixtures older than the decision above,
 * and never a requirement this class had to keep meeting. Mock data is temporary and
 * is never imported (`CLAUDE.md`); until that day the frontend read that file rather
 * than this endpoint (A50: the portal changes files once, together, when every
 * resource exists), so nothing wired then read what this class answers with. PR 340
 * was the day A50 named, and {@code attendance} is one of the fourteen names the
 * same commit carried to {@code /api}, so what is wired now does.
 *
 * <p><b>Nor does a departed member need a tombstone the way a comment does.</b> Both
 * of {@code attending}'s foreign keys are {@code on delete cascade} - an intention
 * about a member who no longer exists in the record is nothing, and the row is gone
 * with him. A member whose fee merely lapsed is not this case: his row in
 * {@code competitor} stays, and the paragraph above is what keeps his intention from
 * answering.
 *
 * <p><b>And the name is never a question this class can get wrong, because
 * {@code attending} does not carry one.</b> Unlike {@code event_comment.who}, there is
 * no column here to read a name off besides the join to {@code competitor} - the only
 * source {@code memberNumber} could come from is {@code competitor.member_number},
 * because no second source exists to disagree with it.
 *
 * <p><b>The shapes are the schema's, not the file's</b> - the same decision
 * {@code CalendarApi} already took on 12.09.2026: {@code raceId} answers with
 * {@code race.id}, a {@code bigserial} (it was {@code eventId}, {@code btl_event.id}, until V119),
 * and not with the text slugs
 * ({@code evt-beogradski-maraton-2027-04-03}) the prototype file used before a
 * schema existed to answer from.
 *
 * <p><b>In race order, and within a race by member number</b> - the last tie-break
 * so the order is total, the same shape {@code PairApi} orders by season and then by
 * the man's number. Nothing downstream depends on this order today (the screen that
 * draws it sorts its own copy by surname), but a list with no settled order is a
 * list that can reshuffle between two readings of data nobody touched, and every other
 * resource in this package decides one.
 */
@RestController
class AttendanceApi {

	/**
	 * A RACE STILL AHEAD, as a condition over {@code race r} with the day bound as {@code :today}:
	 * „Prijavljen član najavljuje odlazak na budući događaj" (PDL P6, 11.08.2026), read over the race
	 * since 28.11.2026 („nestaje kad datum trke prođe"). {@link AttendanceWriteApi} asks it in these
	 * words as well; see the class note on why there is one spelling of it.
	 */
	static final String STILL_AHEAD = "r.date >= :today";

	/**
	 * A RESULT OF HIS ON THE RACE HE SAID HE IS GOING TO IS IN, as far as the reader may know: a condition over
	 * {@code attending a} and {@code competitor c}, with {@code :theQueue} and {@code :himself} bound, both
	 * explained on {@link Attendance}. {@link CompetitorMapApi} leaves the same planned race out by the same
	 * words, so the map of a profile and the list beside it cannot disagree about which races are still planned.
	 */
	static final String A_RESULT_OF_HIS_IS_IN =
			/* A COUNTED RESULT, which every reader may know. By the race and by the member, never by the event: a
			   run of the other race of one event leaves this one planned. */
			"(exists (select 1 from result res"
			+ "   where res.race_id = a.race_id and res.competitor_id = c.id)"
			/* OR ONE STILL WAITING, to the two readers who already see it. */
			+ " or ((:theQueue or coalesce(c.id = cast(:himself as bigint), false))"
			+ "   and exists (select 1 from result_submission rs"
			+ "     join verification v on v.result_submission_id = rs.id"
			+ "     where rs.race_id = a.race_id and rs.competitor_id = c.id"
			+ "     and v.state = 'waiting')))";

	private final JdbcClient db;

	private final Clock clock;

	private final ActiveMemberOrAdministration readers;

	private final WhatHeMayDo mayHe;

	AttendanceApi(JdbcClient db, Clock clock, ActiveMemberOrAdministration readers, WhatHeMayDo mayHe) {
		this.db = db;
		this.clock = clock;
		this.readers = readers;
		this.mayHe = mayHe;
	}

	/**
	 * One member going to one race.
	 *
	 * <p><b>{@code resultEntered}: a result of HIS on THIS race is in, as far as the reader may
	 * know.</b> The owner, 07.12.2026 (PDL P6, „Planirana trka nestaje sa liste planiranih"): „Kad
	 * prodje datum planirane trke ILI kad se clanu unese rezultat sa planirane trke, ona treba da
	 * nestane iz liste planiranih trka na njegovom profilu", and on which result counts he chose,
	 * between offered outcomes, the one entered and still waiting as well as the approved one. The
	 * row is NOT left out for it: the race on the page of an event and the number on the calendar
	 * read this same list, and the decision is about the list on the profile, so the profile filters
	 * on this field and nothing else reads it ({@code data/going.ts}, {@code plannedBy}).
	 *
	 * <p><b>Why it is asked here and not on the screen.</b> A counted result is public
	 * ({@code /api/competitors/{memberNumber}/results}), but one still waiting is not: PDL,
	 * „Javno se ne prikazuje pre verifikacije: član svoj rezultat na čekanju vidi u „Moji
	 * rezultati” sa oznakom „Čeka proveru”, a moderator u redu za proveru". A moderator without a
	 * right to the queue reads nothing the waiting run is in, so the screen of the administration
	 * could not know it, and only the server can answer it for every reader the same way.
	 *
	 * <p><b>So the waiting half is answered only to the readers who already see the run</b>: the
	 * member himself, the superadmin, and a moderator who holds the right over the events. To another
	 * active member it is left out, and the planned race stays on the profile until the result is
	 * counted or the day passes. The owner decided it on 07.12.2026, between offered outcomes and
	 * with my recommendation (PDL P6): „Drugom članu koji gleda profil planirana trka nestaje tek
	 * kad je rezultat odobren (ili kad prođe dan trke)", and the result waiting for a check „se
	 * računa samo kad gleda sam član ili administracija, da ništa o rezultatu na čekanju ne curi".
	 * <b>„Administracija" is narrowed in the same entry, the derivation being recorded and not the
	 * owner's own words</b>: it „znači superadmina i moderatora sa pravom nad redom za proveru
	 * rezultata, isto kao na redu za proveru; moderatoru bez tog prava rezultat na čekanju se ne
	 * računa", from the decision of 30.07.2026, „Moderator vidi samo redove i entitete za koje ima
	 * pravo" (owner: „Ne treba ni da budu svesni moderatori da postoje akcije koje im nisu
	 * dodeljene"). So a moderator without the right over the events, the section the results wait in
	 * (V138), is told what another member is told. A run sent back ({@code rejected}) is not a
	 * result and does not count.
	 */
	record Attendance(long raceId, String memberNumber, boolean resultEntered) {
	}

	/**
	 * The day {@link #STILL_AHEAD} is asked about: today in the league's own time, never in the
	 * machine's. One home for the reason the constant has one.
	 */
	static LocalDate today(Clock clock) {
		return LocalDate.now(clock.withZone(SeasonClock.ZONE));
	}

	/**
	 * @param asking   read off the session; whoever has none never reaches this, the chain
	 *                 answers him 401
	 * @param response asked for so a refusal goes down the road an address that is not there
	 *                 takes, exactly as {@link InboxApi#inbox} does
	 */
	@GetMapping("/api/attendance")
	List<Attendance> attendance(@AuthenticationPrincipal WhoIsAsking.Member asking,
			HttpServletResponse response) throws IOException {
		/* AN ACTIVE MEMBER OR THE ADMINISTRATION, and anybody else signed in is told the
		   address is not there (owner, 03.10.2026; ADL A8). The clock is read once, for the door and
		   for the list behind it. */
		ZonedDateTime now = ZonedDateTime.now(clock);

		if (!readers.includes(asking, now)) {
			response.sendError(HttpStatus.NOT_FOUND.value());
			return null;
		}

		/* WHO MAY KNOW OF A RUN STILL WAITING (see `Attendance`): the superadmin and a moderator who
		   holds the right over the events, of every member's, and a member of his own. NOT every moderator: one
		   without that right is not to learn that a result is waiting (PDL, 30.07.2026, „Moderator
		   vidi samo redove i entitete za koje ima pravo"). `himself` is null for a reader who races
		   for nobody, and then only the first half can be true. */
		boolean theQueue = mayHe.may(asking, EventWriteApi.OVER_THE_EVENTS);
		Long himself = readers.activeMember(asking, now).orElse(null);

		return db.sql("select a.race_id, c.member_number, "
						+ A_RESULT_OF_HIS_IS_IN
						+ " as result_entered"
						+ " from attending a"
						/* INNER, safely: both of attending's foreign keys are `on delete
						   cascade`, so a row here always names a race and a competitor
						   that still exist. */
						+ " join race r on r.id = a.race_id"
						+ " join competitor c on c.id = a.competitor_id"
						/* ONLY A RACE STILL AHEAD (PDL P6, 11.08.2026, „Prijavljen član najavljuje odlazak na
						   budući", and 28.11.2026, „nestaje kad datum trke prođe"), by the race's own day and
						   read in the league's own time and not the server's. */
						+ " where " + STILL_AHEAD
						/* AND ONLY A MEMBERSHIP IN GOOD STANDING, for the reason PairApi
						   already refuses the same leak: a number that left here and not
						   /api/competitors would name, by subtraction, whoever has not
						   renewed. */
						+ " and " + AMemberIsActive.of("c.id", now)
						+ " order by a.race_id, c.member_number")
				.param("theQueue", theQueue)
				.param("himself", himself)
				.param("today", now.withZoneSameInstant(SeasonClock.ZONE).toLocalDate())
				.query((row, one) -> new Attendance(row.getLong(1), row.getString(2), row.getBoolean(3)))
				.list();
	}
}
