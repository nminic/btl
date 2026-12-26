package com.btl.portal.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.util.Optional;
import java.util.function.BiConsumer;

/**
 * A MEMBER SAYING HE IS GOING TO AN EVENT, OR THAT HE IS NOT ANY MORE, AND THE SERVER KEEPING
 * IT.
 *
 * <p><b>Why this exists, in the owner's words after testing on 03.10.2026:</b> „Prijavim se da
 * idem na ovaj događaj i kad osvežim stranu moja prijava nestane. Mora da se zapamti!" Until this
 * class the switch on the event's page wrote into the browser's session and nowhere else, so a
 * reload took it away. The decision that said it would wait until after launch (28.09.2026) is
 * overturned by that sentence, and the mechanics are the ones of 11.08.2026 (PDL P6): „Kad
 * kliknem na dugme da prijavljujem da idem na događaj, to dugme ostaje uključeno na nivou
 * događaja. Ako ponovo kliknem na njega i isključim ga, automatski treba i da se sklonim sa liste
 * posetioca događaja."
 *
 * <p><b>TWO VERBS ON ONE ADDRESS, AND BOTH ARE A STATE RATHER THAN AN ACT.</b> {@code PUT} says
 * „I am going", {@code DELETE} says „I am not", and each leaves the same row behind however
 * often it is sent: {@code attending_said_once} (V119) holds one row per member and race, the
 * {@code insert} steps aside from a row already there in the shape {@link InboxReadApi} marks a
 * message read, and a {@code delete} of nothing deletes nothing. A switch pressed twice from two
 * tabs therefore ends where the last press put it, never in a fault. 204 either way: a state
 * changed, and nothing new stands that the caller could not name himself (the shape
 * {@code askTheServer.ts} reads beside 200 and 201).
 *
 * <p><b>THE ADDRESS NAMES THE RACE AND NOTHING NAMES THE MEMBER.</b> „Na nivou događaja" was the
 * owner's word of 11.08.2026 and it was overturned on 28.11.2026: „Želim da se takmicari prijavljuju
 * ubuduće na nivou trke, a ne događaja" (PDL P6), each race of an event its own switch. So since V119
 * the key in the path is {@code race.id}, and a press on one race of an event touches no other race
 * of it. The member is read
 * off the session through {@link ActiveMemberOrAdministration#activeMember} and never off the
 * request, so „his own" is the only thing these two routes can express rather than a check that
 * could be forgotten - the reason {@code RightsAtTheDoorTest} gives for {@code GET
 * /api/me/membership}. The key is an {@link AKey}, so a word where it goes is the key no row has.
 *
 * <p><b>WHO MAY SAY IT: AN ACTIVE MEMBER, AND NOBODY ELSE.</b> The owner chose it between
 * offered outcomes on 03.10.2026, and PDL records the choice as „Najavu dolaska daju i spisak
 * najavljenih vide aktivni članovi (važeća članarina), a spisak vidi i administracija" (the
 * record's sentence, not his own words). The administration is in the second half and not the
 * first, so a moderator who races for nobody reads the list and says nothing on it, and one
 * whose own fee has lapsed reads it as the administration and is refused as a member. Anybody signed in who is not an
 * active member is answered 404, the answer an address that maps nothing gives (ADL A8,
 * „prijavljen kome pravo nedostaje dobija 404"), and a visitor is answered 401 by the chain before
 * this class runs: the address is not on {@link ApiSecurity#READ_BY_ANYBODY}.
 *
 * <p><b>ONLY AHEAD OF THE EVENT, BOTH WAYS.</b> „Na budući događaj" (PDL P6). Taking an
 * announcement back is held to the same day as giving one, and that half is not in the owner's
 * words: it was offered and confirmed before this class was written, for the reason that an event
 * {@link AttendanceApi} no longer shows has nothing left to switch, and one boundary is one thing
 * to keep right. The day is {@link AttendanceApi#STILL_AHEAD} in the
 * league's own time, the very words the list is filtered by, so a member can never take or drop
 * an announcement for an event the list would not show him. Refused by name,
 * {@link #THE_EVENT_HAS_BEEN_RUN}, as {@code CommentWriteApi} refuses a rating for an event not
 * yet run: the screen offers the switch by the same Belgrade day the server counts (see
 * {@link AttendanceApi}), so this refusal is reachable from the screen only by a page left open
 * across midnight, before the clock's next look, and is said in words there.
 *
 * <p><b>AND HIS ROW IS HELD AS A KEY BEFORE ANYTHING IS WRITTEN</b> (after the event, see {@code said}), until the write is done. The row of an
 * announcement and the row of his calendar both name him, and a deletion of him holds his row first and reaches them
 * after. Written in the other order, the two stood each behind the other: the calendar taken here and then his key, his
 * row taken there and then the calendar. Behind a deletion that is confirmed there is no row to hold, which is answered
 * as an address that is not there (ADL A8) and not as the broken foreign key it was.
 *
 * <p><b>THE ORDER OF THE QUESTIONS IS PART OF THE ANSWER.</b> The member first, so somebody this
 * address is not for learns nothing about any race from it; then whether the race exists, which
 * is the same 404 an address that maps nothing gives; then the day. Races are public
 * ({@code /api/races} is on the open list), so a 400 that says a race has been run tells an
 * active member nothing he could not read off the calendar.
 *
 * <p><b>NOTHING HERE IS TOLD TO ANYBODY.</b> No message and no mail: an intention is „samo
 * iskazana namera, ne obaveza" (PDL P10), and the way to reach somebody else who is going is the
 * envelope beside his name, which writes through {@link InboxWriteApi} and is not this class.
 */
@RestController
class AttendanceWriteApi {

	/**
	 * The event is not ahead any more: „najavljuje odlazak na budući događaj" (PDL P6, 11.08.2026),
	 * for both verbs (03.10.2026).
	 */
	static final String THE_EVENT_HAS_BEEN_RUN = "theEventHasBeenRun";

	/**
	 * AND THE CALENDAR IN HIS PHONE HAS CHANGED, where he has one: the number of a change of every race in it is
	 * worked out of this moment too (V134). Only when a row was really written or taken away, so saying the same twice
	 * changes nothing; and in the statement that writes it, because this class is the one road an announcement has. A
	 * trigger on {@code attending} would run for the cascades of a deleted race and a deleted member as well, and take
	 * the rows of the calendars in an order nobody chose.
	 */
	private static final String HIS_CALENDAR_CHANGES = " update calendar_address set changed_at = "
			+ MeCalendarApi.hisCalendarChangesNow() + " where competitor_id in (select competitor_id from said)";

	/**
	 * AND WHAT HIS CALENDAR WAS TOLD OF A RACE OF THIS EVENT THAT WAS DELETED IS FORGOTTEN, because the event stands in
	 * it again. Kept, it would come back as cancelled the day he takes this announcement back, about an event that is
	 * run: a deletion is told of only while nothing of the event stands for him.
	 */
	private static final String HIS_DELETED_RACE_OF_THIS_EVENT_IS_FORGOTTEN = ", forgotten as (delete from"
			+ " calendar_cancelled g using said, race r where r.id = said.race_id and g.event_id = r.event_id"
			+ " and g.competitor_id = said.competitor_id)";

	private final JdbcClient db;

	private final Clock clock;

	private final ActiveMemberOrAdministration readers;

	AttendanceWriteApi(JdbcClient db, Clock clock, ActiveMemberOrAdministration readers) {
		this.db = db;
		this.clock = clock;
		this.readers = readers;
	}

	/** Why it could not be said. */
	record Refused(String reason) {
	}

	/**
	 * „I am going."
	 *
	 * @param id     {@code race.id}
	 * @param asking read off the session, never off anything the caller sent
	 */
	@PutMapping("/api/attendance/{id}")
	@Transactional
	ResponseEntity<?> going(@PathVariable AKey id, @AuthenticationPrincipal WhoIsAsking.Member asking) {
		return said(id, asking, (race, member) -> db.sql("with said as (insert into attending (race_id, competitor_id)"
						+ " values (?, ?) on conflict (race_id, competitor_id) do nothing"
						+ " returning race_id, competitor_id)" + HIS_DELETED_RACE_OF_THIS_EVENT_IS_FORGOTTEN
						+ HIS_CALENDAR_CHANGES)
				.params(race, member)
				.update());
	}

	/**
	 * „I am not going any more", which takes his name and nobody else's off the race.
	 *
	 * @param id     {@code race.id}
	 * @param asking read off the session, never off anything the caller sent
	 */
	@DeleteMapping("/api/attendance/{id}")
	@Transactional
	ResponseEntity<?> notGoing(@PathVariable AKey id,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {
		return said(id, asking, (race, member) -> db.sql("with said as (delete from attending"
						+ " where race_id = ? and competitor_id = ? returning competitor_id)"
						+ HIS_CALENDAR_CHANGES)
				.params(race, member)
				.update());
	}

	/**
	 * THE THREE QUESTIONS BOTH VERBS ASK, IN THE ORDER THE CLASS NOTE GIVES, AND THEN THE ONE
	 * STATEMENT THAT DIFFERS.
	 *
	 * <p>Written once so the two verbs cannot come to ask different things: a switch that may be
	 * turned on by somebody who may not turn it off, or the other way round, would be two rules
	 * where the owner gave one.
	 *
	 * @param writing the statement, handed the race and the member in that order
	 */
	private ResponseEntity<?> said(AKey id, WhoIsAsking.Member asking,
			BiConsumer<Long, Long> writing) {
		long member = readers.activeMember(asking).orElseThrow(AttendanceWriteApi::nothingIsHere);

		/* THE EVENT FIRST, shared, before his row and before anything is read of the race. A deletion of a race or of
		   the event holds it `for no key update`, so whichever is second sees what the first left: a race that went
		   is not there, and what his calendar was told of another race of the event is seen to be forgotten. Before
		   his row, because every other write takes the event and then members: taken after him, an edit of a race
		   that waits for an older member, the activation that holds that member and then him, and this stood in a
		   ring (review of PR 1046). A deletion of him takes no event, so none closes through it. */
		db.sql("select id from btl_event where id = (select event_id from race where id = ?) for share")
				.param(id.value()).query(Long.class).list();

		/* Only his key, so what writes his row does not wait (the shape of `MyMembershipApi.mine`). */
		db.sql("select id from competitor where id = ? for key share").param(member).query(Long.class)
				.optional().orElseThrow(AttendanceWriteApi::nothingIsHere);

		boolean ahead = stillAhead(id.value()).orElseThrow(AttendanceWriteApi::nothingIsHere);

		if (!ahead) {
			return no(THE_EVENT_HAS_BEEN_RUN);
		}

		writing.accept(id.value(), member);

		return ResponseEntity.noContent().build();
	}

	/**
	 * Whether this race is still ahead, or nothing where the key names no race at all.
	 *
	 * <p>Asked of the row and in the list's own words, {@link AttendanceApi#STILL_AHEAD} over
	 * {@code race r}, so the day this refuses on is the day the list stops showing.
	 */
	private Optional<Boolean> stillAhead(long race) {
		return db.sql("select " + AttendanceApi.STILL_AHEAD + " from race r where r.id = :id")
				.param("today", AttendanceApi.today(clock))
				.param("id", race)
				.query(Boolean.class)
				.optional();
	}

	/**
	 * THE ANSWER FOR SOMEBODY THIS ADDRESS IS NOT FOR, AND FOR AN EVENT THAT IS NOT THERE.
	 *
	 * <p>{@link ResponseStatusException} is answered through {@code sendError}, the road an
	 * address that maps nothing takes, so the two cannot be told apart by their bytes - the
	 * difference {@code CommentWriteApi}'s own note measured, a status written onto the
	 * response coming back shorter than the container's error document. Made here and thrown by
	 * the caller, so the line that makes it is a line that returns and the coverage report
	 * counts it as run.
	 */
	private static ResponseStatusException nothingIsHere() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}

	private static ResponseEntity<?> no(String reason) {
		return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new Refused(reason));
	}
}
