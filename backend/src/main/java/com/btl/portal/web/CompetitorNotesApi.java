package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

/**
 * THE NOTES THE ADMINISTRATION KEEPS ABOUT A MEMBER (V146): written in the window of his row on „Takmičari”, and the last
 * three on the front page of the administration.
 *
 * <p><b>THE ADMINISTRATOR ALONE.</b> The owner: „interne beleške o članu vidljive samo administraciji” (P21), and in the
 * draft he accepted on 27.12.2026 the block is the administrator's. A moderator over the members reads the roster, so
 * neither a note nor the fact that there is one is on {@link RosterApi}: which rows carry the mark is a route of its own
 * here ({@link #whoHasOne}). Every handler of this class wears {@link OnlyTheSuperadmin}, no other class reads the table,
 * and {@code TheNotesReachOnlyTheAdministratorTest} asks both, and every address there is, whether a note comes out.
 *
 * <p><b>TWO WINDOWS OVER ONE NOTE.</b> The precedent is the draft of a page ({@link PageWriteApi}): a change and a deletion
 * say which revision they were made over, and one made over an older text is refused ({@link #THE_NOTE_HAS_MOVED_ON}), so
 * nobody's words are written over in silence. A note that is gone refuses a change ({@link #THE_NOTE_IS_GONE}) and not a
 * deletion, which has what it wanted.
 *
 * <p>Every write answers with all the notes of the member as they stand after it, so the window needs no second read. The
 * member is told nothing.
 */
@RestController
class CompetitorNotesApi {

	/** How long a note may be, the length of the note of a deactivation ({@link MemberMembershipApi#A_NOTE_AT_MOST}). */
	static final int A_NOTE_AT_MOST = 500;

	/** How many stand on the front page of the administration (the draft accepted on 27.12.2026). */
	static final int ON_THE_PANEL = 3;

	/** Nothing was written, or a change does not say over which revision it was made. */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** A note longer than {@link #A_NOTE_AT_MOST} characters. */
	static final String THE_NOTE_IS_TOO_LONG = "theNoteIsTooLong";

	/** Somebody changed it since it was read. */
	static final String THE_NOTE_HAS_MOVED_ON = "theNoteHasMovedOn";

	/** Somebody deleted it since it was read. */
	static final String THE_NOTE_IS_GONE = "theNoteIsGone";

	private final JdbcClient db;

	private final TransactionTemplate inOneTransaction;

	private final MemberOfAccount memberOfAccount;

	private final Clock clock;

	CompetitorNotesApi(JdbcClient db, TransactionTemplate inOneTransaction, MemberOfAccount memberOfAccount, Clock clock) {
		this.db = db;
		this.inOneTransaction = inOneTransaction;
		this.memberOfAccount = memberOfAccount;
		this.clock = clock;
	}

	/**
	 * What a window sends.
	 *
	 * @param body     the text, plain
	 * @param revision which revision a change was made over; a new note has none and says none
	 */
	record Typed(String body, Integer revision) {
	}

	/**
	 * One note.
	 *
	 * @param writtenOn the day, in the league's zone
	 * @param writtenBy the name it was written under, which outlives the account
	 * @param editedOn  the day of the last change, null for a note as it was written
	 * @param editedBy  who made it, null with it
	 */
	record Note(long id, String body, int revision, LocalDate writtenOn, String writtenBy, LocalDate editedOn,
			String editedBy) {
	}

	/** The notes of one member, the newest first. */
	record Notes(List<Note> notes) {
	}

	/** How many notes a member has, for the mark on his row. */
	record HasNotes(long competitorId, int notes) {
	}

	/** Everybody who has one. */
	record WhoHasNotes(List<HasNotes> competitors) {
	}

	/** A note of the front page: whose it is, what it says and the day it was written. */
	record LatestNote(long id, long competitorId, String memberNumber, String firstName, String lastName, String body,
			LocalDate writtenOn) {
	}

	/** The last {@link #ON_THE_PANEL} of all, the newest first. */
	record LatestNotes(List<LatestNote> notes) {
	}

	@GetMapping("/api/roster/notes")
	@OnlyTheSuperadmin
	WhoHasNotes whoHasOne() {
		return new WhoHasNotes(db
				.sql("select competitor_id, count(*) from competitor_note group by competitor_id order by competitor_id")
				.query((row, i) -> new HasNotes(row.getLong(1), row.getInt(2)))
				.list());
	}

	/** The last three by the day they were WRITTEN: correcting a word in an old one does not make it news. */
	@GetMapping("/api/panel/notes")
	@OnlyTheSuperadmin
	LatestNotes latest() {
		return new LatestNotes(db
				.sql("select n.id, c.id, c.member_number, c.first_name, c.last_name, n.body, n.written_at"
						+ " from competitor_note n join competitor c on c.id = n.competitor_id"
						+ " order by n.written_at desc, n.id desc limit ?")
				.param(ON_THE_PANEL)
				.query((row, i) -> new LatestNote(row.getLong(1), row.getLong(2), row.getString(3), row.getString(4),
						row.getString(5), row.getString(6), dayOf(row.getTimestamp(7))))
				.list());
	}

	@GetMapping("/api/roster/{competitorId}/notes")
	@OnlyTheSuperadmin
	ResponseEntity<?> read(@PathVariable long competitorId) {
		return RosterApi.onTheRoster(db, competitorId) ? ResponseEntity.ok(notesOf(competitorId))
				: ResponseEntity.notFound().build();
	}

	/**
	 * A NEW NOTE. His row is held while it is written, so a member deleted at that moment is answered as one who is not
	 * there and not with the refusal of the foreign key.
	 */
	@PostMapping("/api/roster/{competitorId}/notes")
	@OnlyTheSuperadmin
	ResponseEntity<?> write(@PathVariable long competitorId, @RequestBody Typed typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		String body = stripped(typed);
		String wrong = whatIsWrongWith(body);

		if (wrong != null) {
			return refused(HttpStatus.BAD_REQUEST, wrong);
		}

		boolean written = Boolean.TRUE.equals(inOneTransaction.execute(committing -> {
			if (db.sql("select c.id from competitor c left join account a on a.competitor_id = c.id where c.id = ? and "
							+ RosterApi.ON_THE_ROSTER + " for key share of c")
					.param(competitorId).query(Long.class).optional().isEmpty()) {
				return false;
			}

			db.sql("insert into competitor_note (competitor_id, body, written_at, written_by, written_by_name)"
							+ " values (?, ?, ?, ?, ?)")
					.params(competitorId, body, now(), asking.account(), memberOfAccount.nameOf(asking.account()))
					.update();

			return true;
		}));

		return written ? ResponseEntity.status(HttpStatus.CREATED).body(notesOf(competitorId))
				: ResponseEntity.notFound().build();
	}

	@PutMapping("/api/roster/{competitorId}/notes/{id}")
	@OnlyTheSuperadmin
	ResponseEntity<?> change(@PathVariable long competitorId, @PathVariable long id, @RequestBody Typed typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		String body = stripped(typed);
		String wrong = typed.revision() == null ? THE_FORM_IS_NOT_COMPLETE : whatIsWrongWith(body);

		if (wrong != null) {
			return refused(HttpStatus.BAD_REQUEST, wrong);
		}

		Integer changed = inOneTransaction.execute(committing -> db
				.sql("update competitor_note set body = ?, revision = revision + 1, edited_at = ?, edited_by = ?,"
						+ " edited_by_name = ? where id = ? and competitor_id = ? and revision = ?")
				.params(body, now(), asking.account(), memberOfAccount.nameOf(asking.account()), id, competitorId,
						typed.revision())
				.update());

		if (changed == 0) {
			return refused(HttpStatus.CONFLICT, stands(competitorId, id) ? THE_NOTE_HAS_MOVED_ON : THE_NOTE_IS_GONE);
		}

		return ResponseEntity.ok(notesOf(competitorId));
	}

	@DeleteMapping("/api/roster/{competitorId}/notes/{id}/{revision}")
	@OnlyTheSuperadmin
	ResponseEntity<?> takeAway(@PathVariable long competitorId, @PathVariable long id, @PathVariable int revision) {
		int deleted = db.sql("delete from competitor_note where id = ? and competitor_id = ? and revision = ?")
				.params(id, competitorId, revision).update();

		return deleted == 0 && stands(competitorId, id) ? refused(HttpStatus.CONFLICT, THE_NOTE_HAS_MOVED_ON)
				: ResponseEntity.ok(notesOf(competitorId));
	}

	private Notes notesOf(long competitorId) {
		return new Notes(db
				.sql("select id, body, revision, written_at, written_by_name, edited_at, edited_by_name"
						+ " from competitor_note where competitor_id = ? order by written_at desc, id desc")
				.param(competitorId)
				.query((row, i) -> new Note(row.getLong(1), row.getString(2), row.getInt(3), dayOf(row.getTimestamp(4)),
						row.getString(5), row.getTimestamp(6) == null ? null : dayOf(row.getTimestamp(6)),
						row.getString(7)))
				.list());
	}

	private boolean stands(long competitorId, long id) {
		return db.sql("select exists(select 1 from competitor_note where id = ? and competitor_id = ?)")
				.params(id, competitorId).query(Boolean.class).single();
	}

	private OffsetDateTime now() {
		return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
	}

	private static LocalDate dayOf(Timestamp at) {
		return LocalDate.ofInstant(at.toInstant(), SeasonClock.ZONE);
	}

	private static String stripped(Typed typed) {
		return typed.body() == null ? "" : typed.body().strip();
	}

	/** Why the text is refused, or null when it is not. */
	private static String whatIsWrongWith(String body) {
		return body.isEmpty() ? THE_FORM_IS_NOT_COMPLETE : body.length() > A_NOTE_AT_MOST ? THE_NOTE_IS_TOO_LONG : null;
	}

	private static ResponseEntity<?> refused(HttpStatus status, String reason) {
		return ResponseEntity.status(status).body(new MeWriteApi.Refused(reason));
	}
}
