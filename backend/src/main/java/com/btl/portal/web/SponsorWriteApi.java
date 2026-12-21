package com.btl.portal.web;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * THE ADMINISTRATION ENTERING, CHANGING, ORDERING AND DELETING THE SPONSORS.
 *
 * <p>Owner, PDL 24.11.2026, „Strana za upravljanje sponzorima u Administraciji → Podaci → Sponzori”: „Zelim
 * da mogu da u sekciji Administracija > Podaci odem na Sponzori, i da tu dodajem, menjam ili brisem sponzore.”
 *
 * <p><b>WHO MAY</b>: „Sponzore uređuje i moderator sa pravom (novo pravo „Sponzori”, kao ostala prava), ne samo
 * administrator.” So every door here asks {@code entity:sponsors} (V111), which the superadmin holds without a
 * tick; a moderator without it and a member are answered 404 like an address that is not there, and somebody
 * signed out is answered 401 by the chain before any of this (ADL A8). A sponsor that is not there is the same
 * 404, which is A8 applied to a row.
 *
 * <p><b>WHAT IS REFUSED, AND BY WHOSE SENTENCE</b>:
 * <ul>
 * <li>a name, a link or a Serbian description missing ({@link #THE_FORM_IS_NOT_COMPLETE});</li>
 * <li>a name over 80 characters ({@link #THE_NAME_IS_TOO_LONG}), which is {@code sponsor_name_shape} (V111)
 * said before the database says it as a 500. [IZVEDENO 24.11.2026, my reasoning] The owner set 80 for the
 * description; the name is drawn on the same box, and the price list holds its names to the same 80;</li>
 * <li>a link that is not {@code http://} or {@code https://} with no white space ({@link #THE_LINK_IS_NOT_A_LINK}),
 * since it is opened in a new window from the front page, and anything else there is an address a visitor's
 * browser would be asked to run;</li>
 * <li>a description, Serbian or English, over 200 characters ({@link #THE_DESCRIPTION_IS_TOO_LONG}): „Opis sponzora
 * sme da ima do 200 znakova, na srpskom i engleskom” (owner, 20.12.2026; it was 80, „Ograničenje od 80 znakova važi
 * za obe”, 18.11.2026).</li>
 * </ul>
 * <b>A description written in capitals is NOT refused</b>, and that is the owner's own word on the question
 * which sentence the portal should say: „Kako napiše neka napiše. Ovo uređuje osoba koja zna šta radi.” (PDL,
 * 24.11.2026), which overturns the rule of 18.11.2026 for capitals and keeps the 80 characters.
 * The characters are counted as a reader counts them, one per letter whatever its encoding, which is what
 * {@code char_length} counts in V111's checks: „č” is one, as „c” is.
 *
 * <p><b>THE MAIN SPONSOR IS AT MOST ONE, AND MARKING A NEW ONE TAKES THE MARK OFF THE OLD IN THE SAME
 * WRITE</b>: „Glavni sponzor je najviše jedan.”, and the derivation told the owner with the plan he approved
 * on 24.11.2026, „označavanje novog glavnog sponzora skida oznaku sa prethodnog”. The index
 * {@code sponsor_main_is_one} is the floor under it; this class takes the mark off first, so the index is
 * never what answers.
 *
 * <p><b>EVERY WRITE TAKES THE TABLE'S OWN LOCK FIRST</b> ({@code share row exclusive}, which conflicts with
 * itself and with no reader). Two administrations marking two different main sponsors at the same moment
 * would otherwise each take the mark off a row the other has not written yet, and the second would meet the
 * index as a 500; two sponsors added at once would read the same last place. The table is a few rows and is
 * written by hand, so the cost is nothing anybody can wait on.
 *
 * <p><b>THE ORDER IS MOVED ONE PLACE AT A TIME, AMONG THE SPONSORS THAT ARE NOT MAIN</b>: the strip draws the
 * main one first whatever its place, so the place of the main one is not something a press of „up” could be
 * seen to change. A move swaps the place with the neighbour's, through a free place past the end, because
 * {@code sponsor_position_unique} is checked at the end of every statement (V111 says why it is not deferred).
 * Moving the first one up or the last one down changes nothing and is not an error: the list is then as it
 * was asked to be.
 *
 * <p><b>A NEW SPONSOR IS ENTERED SWITCHED OFF, AND ITS TWO SWITCHES ARE WRITTEN ONLY BY A DOOR OF THEIR OWN</b>
 * (owner, PDL 21.12.2026, the plan of the screen Sponzori accepted whole, „Potvrdjujem sve”): „(1) prekidač u redu
 * deluje odmah, uz oblačić, i isti klik vraća; […] (3) novi sponzor nastaje sa oba prekidača isključena”. So
 * {@link #add} writes both off whatever the request carries, {@link #change} writes neither, and
 * {@link #shown} writes the one or the two it is sent and nothing else. [IZVEDENO 21.12.2026, my reasoning] Until then
 * a change read a box missing from the request as unticked; the window „Podaci sponzora” carries no box, so a change of
 * a description would have switched off a sponsor the owner had switched on, and GB3 and Sportska prodavnica stand on
 * the production with exactly those two switches for him to turn.
 *
 * <p><b>DELETING A SPONSOR DELETES ITS LOGO</b> (the plan approved 24.11.2026, „brisanje sponzora briše i
 * njegov logo"): the {@code photo} row goes at the end of the transaction by V111's trigger, and its file with
 * the sweep ({@code ThePicturesFolderIsSwept}), as every picture of the portal does.
 */
@RestController
class SponsorWriteApi {

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	static final String THE_NAME_IS_TOO_LONG = "theNameIsTooLong";

	static final String THE_LINK_IS_NOT_A_LINK = "theLinkIsNotALink";

	static final String THE_DESCRIPTION_IS_TOO_LONG = "theDescriptionIsTooLong";

	/** The ceiling on a name, 80: V111's {@code sponsor_name_shape}, and what the owner set on the description on 18.11.2026 before he raised that one. */
	static final int AT_MOST = 80;

	/** The ceiling on a description, Serbian or English: „Opis sponzora sme da ima do 200 znakova, na srpskom i engleskom; obara granicu od 80 iz odluke od 18.11.2026.” (owner, PDL 20.12.2026), V124. */
	static final int DESCRIPTION_AT_MOST = 200;

	/** The ceiling on a link, which nobody types and V111 holds as a floor. */
	static final int A_LINK_AT_MOST = 2000;

	/*
	 * White space in the sense of UNICODE and not of ASCII: {@code sponsor_url_shape} (V111) refuses {@code [[:space:]]},
	 * which takes in U+2028, so a pattern that knew only the ASCII kind let such a link through to the table and
	 * answered it with a 500 (independent security review of PR 826, 24.11.2026). A no-break space is refused too;
	 * the table would take it, and a link with one in it is not a link.
	 */
	private static final Pattern A_LINK = Pattern.compile("^https?://\\S+$", Pattern.UNICODE_CHARACTER_CLASS);

	private final JdbcClient db;

	SponsorWriteApi(JdbcClient db) {
		this.db = db;
	}

	/**
	 * What a sponsor is entered and changed as. Every field may be missing from the request; a missing box is not
	 * ticked, a missing English description is none. The two switches are not here: a new sponsor is entered with
	 * both off, and they are turned by {@link #shown} alone.
	 */
	record Upsert(String name, String url, String descriptionSr, String descriptionEn, Boolean main) {
	}

	/**
	 * What one press of a switch asks: the state the switch is to stand in, never „the other one”, so a request sent
	 * twice leaves it where the press put it. A switch left out of the request stays as it is.
	 *
	 * @param inRotation whether the sponsor takes its turn in the box „Sponzor dana”, or null to leave it
	 * @param inStrip    whether it stands in the strip at the foot of the front page, or null to leave it
	 */
	record Switches(Boolean inRotation, Boolean inStrip) {
	}

	/**
	 * One sponsor as the administration's list draws it.
	 *
	 * @param logo      the public address of the logo as it was sent, or null where none has been sent
	 * @param boxLogo   the address the box „Sponzor dana” draws it from, its cut for the box (V123) or, where it
	 *                  has none, the original, exactly as {@link SponsorApi} answers the front page; null where no
	 *                  logo has been sent
	 * @param stripLogo the same for the strip
	 */
	record Entered(long id, String name, String url, String descriptionSr, String descriptionEn, boolean main,
			boolean inRotation, boolean inStrip, int position, String logo, String boxLogo, String stripLogo) {
	}

	record Written(long id) {
	}

	record Refused(String reason) {
	}

	private record Row(long id, String name, String url, String descriptionSr, String descriptionEn, boolean main,
			boolean inRotation, boolean inStrip, int position, String digest, String box, String strip) {
	}

	/** Every sponsor, in the order of the strip: the main one first, then the manual order. */
	@GetMapping("/api/sponsors/all")
	@RightIsNeeded("entity:sponsors")
	List<Entered> all() {
		return db.sql("select s.id, s.name, s.url, s.description_sr, s.description_en, s.main, s.in_rotation,"
						+ " s.in_strip, s.position, p.digest, coalesce(bp.digest, p.digest) as box,"
						+ " coalesce(sp.digest, p.digest) as strip from sponsor s left join photo p on p.id = s.logo_id"
						+ " left join sponsor_logo_cut b on b.sponsor_id = s.id and b.place = 'box'"
						+ " left join photo bp on bp.id = b.photo_id"
						+ " left join sponsor_logo_cut st on st.sponsor_id = s.id and st.place = 'strip'"
						+ " left join photo sp on sp.id = st.photo_id"
						+ " order by s.main desc, s.position, s.id")
				.query(Row.class).list().stream()
				.map(one -> new Entered(one.id(), one.name(), one.url(), one.descriptionSr(), one.descriptionEn(),
						one.main(), one.inRotation(), one.inStrip(), one.position(), address(one.digest()),
						address(one.box()), address(one.strip())))
				.toList();
	}

	private static String address(String digest) {
		return digest == null ? null : "/api/photos/" + digest;
	}

	/** A new sponsor, at the end of the manual order. */
	@PostMapping("/api/sponsors")
	@RightIsNeeded("entity:sponsors")
	@Transactional
	ResponseEntity<?> add(@RequestBody Upsert typed) {
		String wrong = whatIsWrongWith(typed);

		if (wrong != null) {
			return no(wrong);
		}

		lock();

		boolean main = Boolean.TRUE.equals(typed.main());

		if (main) {
			db.sql("update sponsor set main = false where main").update();
		}

		/* BOTH SWITCHES OFF, written out and not left to the columns' defaults: „novi sponzor nastaje sa oba prekidača
		   isključena” (owner, 21.12.2026), so it is looked at before a visitor sees it. */
		long id = db.sql("insert into sponsor (name, url, description_sr, description_en, main, in_rotation,"
						+ " in_strip, position) values (?, ?, ?, ?, ?, false, false,"
						+ " (select coalesce(max(position) + 1, 0) from sponsor)) returning id")
				.params(typed.name().strip(), typed.url().strip(), typed.descriptionSr().strip(),
						englishOf(typed), main)
				.query(Long.class).single();

		return ResponseEntity.status(HttpStatus.CREATED).body(new Written(id));
	}

	/**
	 * A sponsor changed. Its place in the order, its logo and its two switches are not on the form and stay as they
	 * were.
	 */
	@PutMapping("/api/sponsors/{id}")
	@RightIsNeeded("entity:sponsors")
	@Transactional
	ResponseEntity<?> change(@PathVariable long id, @RequestBody Upsert typed, HttpServletResponse response)
			throws IOException {
		String wrong = whatIsWrongWith(typed);

		if (wrong != null) {
			return no(wrong);
		}

		lock();

		/* BEFORE the mark is taken off the old main sponsor, and not after the update finds no row: an address
		   that is not there changes nothing (ADL A8), and a write that took the mark off and then answered 404
		   would commit and leave the league with no main sponsor. Read under a lock on the row, as
		   SponsorLogoApi does; the table lock above already holds every other write off. */
		if (db.sql("select id from sponsor where id = ? for update").param(id).query(Long.class).optional()
				.isEmpty()) {
			return away(response);
		}

		boolean main = Boolean.TRUE.equals(typed.main());

		if (main) {
			db.sql("update sponsor set main = false where main and id <> ?").param(id).update();
		}

		db.sql("update sponsor set name = ?, url = ?, description_sr = ?, description_en = ?, main = ? where id = ?")
				.params(typed.name().strip(), typed.url().strip(), typed.descriptionSr().strip(),
						englishOf(typed), main, id)
				.update();

		return ResponseEntity.ok(new Written(id));
	}

	/**
	 * ONE PRESS OF A SWITCH IN THE ROW, AT ONCE (owner, 21.12.2026: „prekidač u redu deluje odmah, uz oblačić, i isti
	 * klik vraća”). Writes the switch or the two it is sent, on this sponsor alone, and nothing else of it. A switch
	 * may be turned on for a sponsor that has no logo yet: the front page does not draw it until it has one
	 * ({@link SponsorApi}), and the screen says so in its row.
	 *
	 * @return 204, or 400 {@link #THE_FORM_IS_NOT_COMPLETE} where the request names neither switch
	 */
	@PutMapping("/api/sponsors/{id}/shown")
	@RightIsNeeded("entity:sponsors")
	@Transactional
	ResponseEntity<?> shown(@PathVariable long id, @RequestBody Switches pressed, HttpServletResponse response)
			throws IOException {
		if (pressed.inRotation() == null && pressed.inStrip() == null) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		lock();

		int written = db.sql("update sponsor set in_rotation = coalesce(cast(? as boolean), in_rotation),"
						+ " in_strip = coalesce(cast(? as boolean), in_strip)"
						+ " where id = ?")
				.params(pressed.inRotation(), pressed.inStrip(), id)
				.update();

		return written == 0 ? away(response) : ResponseEntity.noContent().build();
	}

	/** A sponsor deleted, and with it its logo. */
	@DeleteMapping("/api/sponsors/{id}")
	@RightIsNeeded("entity:sponsors")
	@Transactional
	ResponseEntity<?> remove(@PathVariable long id, HttpServletResponse response) throws IOException {
		lock();

		int gone = db.sql("delete from sponsor where id = ?").param(id).update();

		return gone == 0 ? away(response) : ResponseEntity.noContent().build();
	}

	/** One place earlier in the manual order. */
	@PostMapping("/api/sponsors/{id}/up")
	@RightIsNeeded("entity:sponsors")
	@Transactional
	ResponseEntity<?> up(@PathVariable long id, HttpServletResponse response) throws IOException {
		return move(id, true, response);
	}

	/** One place later in the manual order. */
	@PostMapping("/api/sponsors/{id}/down")
	@RightIsNeeded("entity:sponsors")
	@Transactional
	ResponseEntity<?> down(@PathVariable long id, HttpServletResponse response) throws IOException {
		return move(id, false, response);
	}

	private record Place(int position, boolean main) {
	}

	private record Neighbour(long id, int position) {
	}

	private ResponseEntity<?> move(long id, boolean earlier, HttpServletResponse response) throws IOException {
		lock();

		Optional<Place> place = db.sql("select position, main from sponsor where id = ?").param(id)
				.query(Place.class).optional();

		if (place.isEmpty()) {
			return away(response);
		}

		if (place.get().main()) {
			return ResponseEntity.noContent().build();
		}

		Optional<Neighbour> neighbour = db.sql(earlier
						? "select id, position from sponsor where not main and position < ? order by position desc limit 1"
						: "select id, position from sponsor where not main and position > ? order by position limit 1")
				.param(place.get().position()).query(Neighbour.class).optional();

		if (neighbour.isPresent()) {
			db.sql("update sponsor set position = (select max(position) + 1 from sponsor) where id = ?").param(id)
					.update();
			db.sql("update sponsor set position = ? where id = ?")
					.params(place.get().position(), neighbour.get().id()).update();
			db.sql("update sponsor set position = ? where id = ?").params(neighbour.get().position(), id).update();
		}

		return ResponseEntity.noContent().build();
	}

	/**
	 * What is wrong with what was sent, as the refusal that names it, or null where nothing is.
	 */
	static String whatIsWrongWith(Upsert typed) {
		if (blank(typed.name()) || blank(typed.url()) || blank(typed.descriptionSr())) {
			return THE_FORM_IS_NOT_COMPLETE;
		}

		if (length(typed.name().strip()) > AT_MOST) {
			return THE_NAME_IS_TOO_LONG;
		}

		String url = typed.url().strip();

		if (!A_LINK.matcher(url).matches() || url.length() > A_LINK_AT_MOST) {
			return THE_LINK_IS_NOT_A_LINK;
		}

		for (String description : new String[] {typed.descriptionSr(), englishOf(typed)}) {
			if (description == null) {
				continue;
			}

			if (length(description.strip()) > DESCRIPTION_AT_MOST) {
				return THE_DESCRIPTION_IS_TOO_LONG;
			}
		}

		return null;
	}

	/** The English description as it is stored: none where nothing but white space was sent. */
	private static String englishOf(Upsert typed) {
		return blank(typed.descriptionEn()) ? null : typed.descriptionEn().strip();
	}

	private static boolean blank(String text) {
		return text == null || text.isBlank();
	}

	private static int length(String text) {
		return text.codePointCount(0, text.length());
	}

	private void lock() {
		lock(db);
	}

	/**
	 * THE TABLE LOCK EVERY WRITE OF A SPONSOR TAKES FIRST, and so does the write of a logo
	 * ({@link SponsorLogoApi}): the table, and only then a row of it. Taken in the other order by the one route, a
	 * request that held a row of a sponsor and wanted the table met a request that held the table and wanted that
	 * row, and the database ended one of them with {@code deadlock detected}, an answer of 500 (independent review of
	 * PR 826, round 2, 24.11.2026; the two were measured in two {@code psql} sessions). One order for both is the
	 * whole of the cure.
	 */
	static void lock(JdbcClient db) {
		db.sql("lock table sponsor in share row exclusive mode").update();
	}

	static ResponseEntity<?> away(HttpServletResponse response) throws IOException {
		response.sendError(HttpStatus.NOT_FOUND.value());
		return null;
	}

	private static ResponseEntity<?> no(String reason) {
		return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new Refused(reason));
	}
}
