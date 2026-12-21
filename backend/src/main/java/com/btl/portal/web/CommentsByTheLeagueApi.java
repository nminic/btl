package com.btl.portal.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * THE ADMINISTRATION TAKES A PUBLISHED COMMENT DOWN, the one road to that on this portal: until this class only the
 * author could ({@link CommentWriteApi}), and the administration had neither a route nor a screen for it (PDL „Ekran
 * „Događaji” u administraciji”, 19.12.2026, anchor „Objavljeni komentari se vide ispod događaja i administracija ih
 * briše u prozoru, uz potvrdu”).
 *
 * <p><b>What goes is the whole record, the three marks and the words.</b> PDL „[ODLUKE 21.12.2026, vlasnik, Događaji
 * faza 3 (komentari)]”, (a), anchor „briše ceo zapis, i ocene i tekst”, chosen by the owner between offered outcomes:
 * one row of {@code event_comment} is one rating, so the row goes, and a rating of marks alone goes the same way. Its
 * translations go with it by the schema ({@code text_translation_event_comment_fk … on delete cascade}, V115).
 *
 * <p><b>Nothing else is written, and nothing else goes.</b> No trace and no note, (b) of the same entry („Bez traga i
 * bez polja za napomenu”), and nothing to the author: „autor ne dobija poruku” (19.12.2026, the same anchor as above).
 * The member's newer rating that still WAITS stays in the queue, which is where this road parts from his own deletion
 * ({@link CommentWriteApi}, which takes both): (f) of the same entry, „Kad administracija briše objavljen komentar,
 * odlazi samo objavljen zapis; članova novija ocena koja čeka ostaje u radnoj listi”. „Kao kad član sam briše” in (a)
 * is the marks going with the words, not what waits.
 *
 * <p><b>The row named, and only under the event named.</b> The shape of {@link ResultsByTheLeagueApi#remove}: the
 * comment sits under its event in the address, and a key that names a comment of another event is answered as one that
 * names nothing, so a window that sent the wrong event deletes nothing. The event is the comment's OWN, which for a
 * comment carried over from an earlier edition (PDL P6, 11.08.2026, „Kopiranje povezuje izdanja”) is that earlier
 * event and not the one whose window it was read in. A row a member replaced or took back while the window stood is not
 * there any more, so its key deletes nothing and the newer row stays: what the reader did not see is not deleted.
 *
 * <p><b>Who may:</b> the right that decides the comments waiting ({@code queue:comments}), and the superadmin, at the
 * door ({@link RightIsNeeded}); everybody else is told 401 or 404 there (ADL A8). That the same right takes down what
 * it let out is this class's reasoning and not a recorded decision; there are no moderators until the administration
 * is done (PDL, 20.12.2026, „Moderatora nema do završetka administracije”), so today it is the superadmin.
 */
@RestController
class CommentsByTheLeagueApi {

	/** The right that decides the comments, and the only one that opens this road. */
	static final String THE_RIGHT = "queue:comments";

	private final JdbcClient db;

	CommentsByTheLeagueApi(JdbcClient db) {
		this.db = db;
	}

	/**
	 * @param id      the event the comment was written about, which is its own event and not the edition it was read
	 *                beside
	 * @param comment the published comment, as {@code GET /api/comments} answers it
	 */
	@DeleteMapping("/api/events/{id}/comments/{comment}")
	@RightIsNeeded(THE_RIGHT)
	ResponseEntity<Void> remove(@PathVariable long id, @PathVariable long comment) {
		int gone = db.sql("delete from event_comment where id = ? and event_id = ?")
				.params(comment, id)
				.update();

		return gone == 0 ? ResponseEntity.status(HttpStatus.NOT_FOUND).build() : ResponseEntity.noContent().build();
	}
}
