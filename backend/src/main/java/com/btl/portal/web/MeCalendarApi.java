package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarSecret;
import com.btl.portal.domain.token.SecretToken;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * A MEMBER SETS UP THE CALENDAR IN HIS PHONE: he chooses what goes in, is given the address, and may replace it.
 *
 * <p><b>Owner, 25.12.2026</b> (PDL, „ODLUKE 25.12.2026 uveče, vlasnik, kalendar u telefonu"): the member chooses, and
 * „Trke na koje idem" is what stands chosen at first; that first choice is the screen's and arrives here as any other.
 *
 * <p><b>WHO MAY: A MEMBER WHOSE FEE STANDS</b> (PDL: „Izvoz kalendara je benefit samo za članove. Neregistrovani i
 * neplaćeni ga nemaju"). Everybody else who is signed in is told the address is not there (ADL A8), with one
 * exception, for reading alone: a member whose fee has lapsed is told whether he has a calendar, so „Moja članarina"
 * can say why it is empty. He is not shown the address and may change nothing. A member who never paid is told
 * nothing.
 *
 * <p>MY REASONING AND NOT THE OWNER'S WORD, 26.12.2026: he is told that he has none as well. Until then that one case
 * was a 404, which the browser wrote into its console on „Moja članarina" of every lapsed member without a calendar.
 *
 * <p><b>WHAT IS LEFT OUT (ADL A54).</b> The one field of the one body is what the write is about, so leaving it out is
 * a form that is not complete and never „leave it as it was".
 */
@RestController
class MeCalendarApi {

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** The server has no secret to make an address of ({@link CalendarSecret}), which is nothing the member did. */
	static final String NO_ADDRESS_CAN_BE_MADE = "noAddressCanBeMade";

	private static final Set<String> CONTENTS = Set.of("mine", "whole");

	/**
	 * Never backwards and never the same second twice, as V134 moves the moment of an event.
	 *
	 * <p>A method and not a constant, because a constant one route reads of another is a reason of a refusal to the
	 * floor of the screens ({@code frontend/src/pages/account/refusals.test.ts}).
	 */
	static String hisCalendarChangesNow() {
		return "greatest(clock_timestamp(), calendar_address.changed_at + interval '1 second')";
	}

	/**
	 * A choice that is the one that stood moves neither moment: nothing in his calendar changed. A choice that is another
	 * one moves both to the same moment, never behind the one that stood, because the number of the whole calendar is
	 * made of {@code contents_since}.
	 */
	private static final String THE_CHOICE = " set contents = :contents,"
			+ " contents_since = case when calendar_address.contents = :contents then calendar_address.contents_since"
			+ " else " + hisCalendarChangesNow() + " end,"
			+ " changed_at = case when calendar_address.contents = :contents then calendar_address.changed_at"
			+ " else " + hisCalendarChangesNow() + " end";

	/**
	 * ANOTHER CHOICE FORGETS WHAT HE WAS TOLD OF DELETED RACES OF EVENTS THAT STAND. Such a race was told of because
	 * nothing of its event was left for him. In the whole calendar the event stands, and when he goes back to his own
	 * races it leaves by his choice, which is not a cancellation. What was told of a deleted EVENT stays.
	 *
	 * <p>Asked of the choice as it stood, which the same statement has not yet changed.
	 */
	private static final String WHAT_STANDS_IS_FORGOTTEN = "with forgotten as (delete from calendar_cancelled g"
			+ " using calendar_address m where g.competitor_id = :member and m.competitor_id = g.competitor_id"
			+ " and m.contents <> :contents and exists (select 1 from btl_event e where e.id = g.event_id)) ";

	private final JdbcClient db;

	private final ActiveMemberOrAdministration readers;

	private final MemberOfAccount memberOfAccount;

	private final CalendarSecret secret;

	private final String portal;

	MeCalendarApi(JdbcClient db, ActiveMemberOrAdministration readers, MemberOfAccount memberOfAccount,
			CalendarSecret secret, @Value("${btl.portal.address}") String portal) {
		this.db = db;
		this.readers = readers;
		this.memberOfAccount = memberOfAccount;
		this.secret = secret;
		this.portal = portal;
	}

	/** @param contents {@code mine} or {@code whole} */
	record Chosen(String contents) {
	}

	/**
	 * His calendar as it stands.
	 *
	 * @param active           whether his fee stands; where it does not, his calendar is empty
	 * @param contents         what he chose, or null where he has not made one yet
	 * @param address          the address to add to the phone; null where he has none, where his fee has lapsed, and
	 *                         where it cannot be shown because the secret of the server is gone or changed
	 * @param canMakeAnAddress whether one can be made for him now, a first one or a new one
	 */
	record Calendar(boolean active, String contents, String address, boolean canMakeAnAddress) {
	}

	record Refused(String reason) {
	}

	record NotComplete(String reason, List<String> missing) {
	}

	@GetMapping("/api/me/calendar")
	Calendar his(@AuthenticationPrincipal WhoIsAsking.Member asking) {
		Optional<Long> member = readers.activeMember(asking);

		if (member.isPresent()) {
			return of(member.get()).orElseGet(() -> new Calendar(true, null, null, secret.isSet()));
		}

		if (!readers.hasLapsed(asking)) {
			throw nothingIsHere();
		}

		/* ASKED OF THE MEMBER AND NOT OF THE CALENDAR ALONE, because `hasLapsed` answers yes for a member deleted
		   meanwhile as well, and he is told there is nothing here (ADL A8). */
		return db.sql("select m.contents from competitor c left join calendar_address m on m.competitor_id = c.id"
						+ " where c.id = ?")
				.param(memberOfAccount.competitorId(asking.account()))
				.query((row, one) -> new Calendar(false, row.getString(1), null, false))
				.optional()
				.orElseThrow(MeCalendarApi::nothingIsHere);
	}

	/**
	 * What goes in, and with it the calendar itself on the first time. The address stays the one he has: his phone
	 * goes on reading it and finds the other races in it.
	 */
	@PutMapping(path = "/api/me/calendar", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<?> choose(@AuthenticationPrincipal WhoIsAsking.Member asking, WhatWasSent<Chosen> sent)
			throws IOException {
		long member = readers.activeMember(asking).orElseThrow(MeCalendarApi::nothingIsHere);
		Chosen typed = sent.read();

		if (typed == null || typed.contents() == null || !CONTENTS.contains(typed.contents())) {
			return ResponseEntity.badRequest().body(new NotComplete(THE_FORM_IS_NOT_COMPLETE, List.of("contents")));
		}

		Optional<Calendar> changed = db.sql(WHAT_STANDS_IS_FORGOTTEN + "update calendar_address" + THE_CHOICE
						+ " where competitor_id = :member"
						+ " returning contents, salt, token_hash")
				.param("contents", typed.contents())
				.param("member", member)
				.query(asHeSeesIt())
				.optional();

		if (changed.isPresent()) {
			return ResponseEntity.ok(changed.get());
		}

		String salt = SecretToken.fresh().secret();
		Optional<String> address = secret.addressOf(salt);

		if (address.isEmpty()) {
			return noAddressCanBeMade();
		}

		/* HIS OWN ROW IS HELD AS A KEY and found again under it, so a member deleted since the question above is told
		   there is nothing here instead of breaking the foreign key; and two first choices of one member at once end
		   in one calendar, under the address the first one made. */
		return ResponseEntity.ok(db.sql("insert into calendar_address (competitor_id, contents, salt, token_hash)"
						+ " select id, :contents, :salt, :hash from competitor where id = :member for key share"
						+ " on conflict (competitor_id) do update" + THE_CHOICE
						+ " returning contents, salt, token_hash")
				.param("contents", typed.contents())
				.param("salt", salt)
				.param("hash", SecretToken.hashOf(address.get()))
				.param("member", member)
				.query(asHeSeesIt())
				.optional()
				.orElseThrow(MeCalendarApi::nothingIsHere));
	}

	/** A new address, and with it the end of the old one: whoever has the old one reads nothing from then on. */
	@PostMapping("/api/me/calendar/address")
	ResponseEntity<?> replaceTheAddress(@AuthenticationPrincipal WhoIsAsking.Member asking) {
		long member = readers.activeMember(asking).orElseThrow(MeCalendarApi::nothingIsHere);
		String salt = SecretToken.fresh().secret();
		Optional<String> address = secret.addressOf(salt);

		if (address.isEmpty()) {
			return noAddressCanBeMade();
		}

		return ResponseEntity.ok(db.sql("update calendar_address set salt = ?, token_hash = ? where competitor_id = ?"
						+ " returning contents, salt, token_hash")
				.params(salt, SecretToken.hashOf(address.get()), member)
				.query(asHeSeesIt())
				.optional()
				.orElseThrow(MeCalendarApi::nothingIsHere));
	}

	private Optional<Calendar> of(long member) {
		return db.sql("select contents, salt, token_hash from calendar_address where competitor_id = ?")
				.param(member)
				.query(asHeSeesIt())
				.optional();
	}

	private RowMapper<Calendar> asHeSeesIt() {
		return (row, one) -> new Calendar(true, row.getString(1),
				secret.addressOf(row.getString(2), row.getString(3))
						.map(part -> MyCalendarApi.addressAt(portal, part)).orElse(null),
				secret.isSet());
	}

	private static ResponseEntity<?> noAddressCanBeMade() {
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(new Refused(NO_ADDRESS_CAN_BE_MADE));
	}

	private static ResponseStatusException nothingIsHere() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}
}
