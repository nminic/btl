package com.btl.portal.web;

import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.photo.SmallPicture;
import com.btl.portal.domain.photo.WhatAPictureIs;
import com.btl.portal.domain.photo.WithoutMetadata;
import com.btl.portal.domain.registration.WhatAProfileChangeSays;
import com.btl.portal.domain.registration.WhatAProfileChangeSays.Change;
import com.btl.portal.web.MePhotoApi.Crop;
import com.btl.portal.web.MePhotoApi.Picture;
import com.btl.portal.web.MePhotoApi.Refused;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Objects;
import java.util.Optional;

/**
 * THE ADMINISTRATION CHANGING A MEMBER'S PICTURE AND HIS WORDS ABOUT HIMSELF, AT ONCE.
 *
 * <p>Owner, 06.11.2026 (PDL „Boksovi „Profilna slika" i „Tekst o sebi" prelaze sa Podešavanja"):
 * „Administracija na tuđoj kartici Podaci sme i da menja članovu sliku i tekst o sebi" (chosen against
 * the recommendation), and, chosen with it, „Izmena administracije stupa odmah na profil, bez reda za
 * proveru, i član dobija poruku u sanduče da mu je administracija promenila sliku ili tekst o sebi".
 *
 * <p><b>WHO MAY, AND WHAT THE OTHERS ARE TOLD</b>, copied from {@link MemberDataWriteApi}, the
 * administration's other route on the same card, with its guards:
 *
 * <ul>
 * <li>the right over the members ({@link CompetitorApi#OVER_THE_MEMBERS}), asked at the door, so a
 * moderator without it is answered 404 like an address that is not there (ADL A8);</li>
 * <li>a member deleted while the request is being carried out is 404 too, like a number nobody has;</li>
 * <li>a number nobody has is 404, and so is a moderator about the member his own account names (PDL, M7:
 * „moderator ne ispravlja svoj zapis"): his own picture and words go through {@code /api/me/photo} and
 * {@code PUT /api/me}, into the queue, like every member's. The superadmin may, as on the data;</li>
 * <li>somebody signed out is answered 401 before any of this, by the chain.</li>
 * </ul>
 *
 * <p><b>THE PICTURE IS HELD TO WHAT A MEMBER'S IS</b> ({@link MePhotoApi#send}): the type by its bytes and
 * never by the name or the header (ADL A12a, „1. Slika kao dokaz."), the size before the bytes are read,
 * the circle as three fractions the column holds, the file under the name the database issues. And it
 * takes the member's turn ({@link MePhotoApi#oneSendOfAMemberAtATime}), so an administrator and the
 * member sending at one moment are one after the other.
 *
 * <p><b>WHAT OF HIS WAITS IS TAKEN AWAY</b>: the picture of his that waits when a picture is set, his words
 * that wait when words are set. That is the assistant's reasoning, offered to the owner with the work and
 * not yet answered by him: the administration's change stands at once, and a row of his left in the queue
 * would, once a moderator approved it, put back on the profile what the administration has just replaced,
 * with nobody told. The same shape the owner gave a member's own second send: „gazi trenutan red"
 * (PDL 27.09.2026).
 *
 * <p><b>ONE MESSAGE TO HIM, AND ONLY WHEN SOMETHING CHANGED</b> ({@link WhatAProfileChangeSays}), from the
 * league, to the member whose number the address names: {@code to_id} is his row, never nobody's and
 * never the administrator's. Words sent that are the words standing change nothing he needs to hear
 * about, as a form of data saved as it was opened (`MemberDataWriteApi`). <b>And none at all for the circle
 * moved over the picture that stands</b> (owner, 23.11.2026: „Član ne dobija poruku kad administracija
 * pomeri krug."), which {@link #setThePicture} says beside the branch.
 */
@RestController
class MemberPictureAndWordsApi {

	/** The address a picture is named by, which is the one the screen is served and names back in `over`. */
	private static final String A_PICTURE_IS_NAMED_BY = "/api/photos/";

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	private final WhatHeMayDo mayHe;

	private final ObjectMapper json;

	private final Path folder;

	MemberPictureAndWordsApi(JdbcClient db, MemberOfAccount memberOfAccount, WhatHeMayDo mayHe,
			ObjectMapper json, @Value("${btl.photos.folder}") String folder) {

		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.mayHe = mayHe;
		this.json = json;
		this.folder = Path.of(folder);
	}

	/**
	 * A NEW PICTURE ON HIS PROFILE, at once, OR THE CIRCLE MOVED OVER THE ONE THAT STANDS.
	 *
	 * <p><b>A request with no file moves the circle of the picture that stands</b> (owner, 23.11.2026, PDL
	 * „Administracija sama podešava krug na članovoj slici": „Čak i kad mu uđem u podatke, želim da mogu da
	 * se poigram krugom pa da je sačuvam."). The shape is the member's own door's ({@link MePhotoApi#send},
	 * „A SEND WITH NO FILE"): the same row, the same bytes under the same digest, and only the three
	 * fractions change. <b>He is told nothing about it</b> (the same decision, chosen between the outcomes
	 * offered, with the recommendation: „Član ne dobija poruku kad administracija pomeri krug."), and nothing
	 * of his that waits is touched: the administration's circle replaces the value of the circle and does no
	 * more. With no picture standing there is nothing to move it on, and that is a form not filled in, as for
	 * the member.
	 *
	 * @param picture the file, or nothing where only the circle of the picture that stands is moved
	 * @return the picture that now stands, at its public address, with its circle
	 */
	@PostMapping(path = "/api/members/{memberNumber}/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	@Transactional(rollbackFor = IOException.class)
	ResponseEntity<?> setThePicture(@PathVariable String memberNumber,
			@AuthenticationPrincipal WhoIsAsking.Member asking,
			@RequestPart(name = "picture", required = false) MultipartFile picture,
			@RequestParam(name = "cropX", required = false) String cropX,
			@RequestParam(name = "cropY", required = false) String cropY,
			@RequestParam(name = "cropSize", required = false) String cropSize,
			@RequestParam(name = "over", required = false) String over,
			HttpServletResponse response) throws IOException {

		Long member = hisIfTheAskingMayChangeIt(memberNumber, asking);

		if (member == null) {
			return away(response);
		}

		boolean onlyTheCircle = picture == null || picture.isEmpty();
		Optional<String> standing = onlyTheCircle ? theDigestStandingOn(member) : Optional.empty();

		if (onlyTheCircle && standing.isEmpty()) {
			if (isGone(member)) {
				return away(response);
			}

			return no(MePhotoApi.THE_FORM_IS_NOT_COMPLETE);
		}

		BigDecimal x = MePhotoApi.fraction(cropX, true);
		BigDecimal y = MePhotoApi.fraction(cropY, true);
		BigDecimal size = MePhotoApi.fraction(cropSize, false);

		if (x == null || y == null || size == null) {
			return no(MePhotoApi.THE_CROP_IS_NOT_A_CIRCLE);
		}

		/* THE CIRCLE ALONE, ON THE ROW THAT STANDS: no second `photo` row, no file, no message, and the
		   digest the profile is served at does not move. The small circle is asked for at an address that
		   names the circle (`PhotoApi.A_SMALL_PICTURE_IS_ASKED_FOR_AT`), so every place that draws him asks
		   for the new cut by itself. His turn first, the one every send of his takes. */
		if (onlyTheCircle) {
			MePhotoApi.oneSendOfAMemberAtATime(db, member);

			/* AND OVER WHICH PICTURE (owner, 24.11.2026, PDL „Sitnice iz recenzije PR-a 815 i 811 i panela tima":
			   „ako je u međuvremenu odobrena nova slika, portal odbija upis kruga"). A circle is three fractions
			   of one particular picture, so a request that moves one names the picture it was drawn over
			   (`over`, the address the screen was served it at) and the route asks it of the picture that stands
			   NOW, read after his turn is taken: asked of the one read before it, a picture set in between would
			   still be given a circle meant for the one it replaced. A request that names none is a form not
			   filled in, never „the picture that stands", which is what it used to mean. */
			if (over == null) {
				return no(MePhotoApi.THE_FORM_IS_NOT_COMPLETE);
			}

			standing = theDigestStandingOnUnderALock(member);

			if (!standing.map(digest -> over.equals(A_PICTURE_IS_NAMED_BY + digest)).orElse(false)) {
				/* Nothing to move the circle on may also mean that he was deleted while this waited for his row. */
				if (isGone(member)) {
					return away(response);
				}

				return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(MePhotoApi.THE_PICTURE_HAS_CHANGED));
			}

			db.sql("update photo set crop_x = ?, crop_y = ?, crop_diameter = ?"
							+ " where id = (select photo_id from competitor where id = ?)")
					.params(x, y, size, member)
					.update();

			return ResponseEntity.ok(new Picture(A_PICTURE_IS_NAMED_BY + standing.get(), new Crop(x, y, size)));
		}

		if (picture.getSize() > WhatAPictureIs.AT_MOST_BYTES) {
			return no(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		}

		byte[] bytes = picture.getBytes();
		String mediaType = WhatAPictureIs.sniff(bytes);

		if (mediaType == null) {
			return no(MePhotoApi.THIS_IS_NOT_A_PICTURE);
		}

		/* AND NO LARGER THAN THE CUT TAKES, for the reason `MePhotoApi.send` gives. */
		if (SmallPicture.isLargerThanItCuts(bytes, mediaType)) {
			return no(MePhotoApi.THE_PICTURE_IS_TOO_BIG);
		}

		/* THE METADATA GOES HERE TOO, for the same decision, which names both doors: „pri svakom otpremanju
		   slike (član i administracija)". Before the digest, so the address names the stored bytes. */
		bytes = WithoutMetadata.of(bytes, mediaType);

		/* HIS TURN, the one his own sends take, so this and a send of his are one after the other. */
		MePhotoApi.oneSendOfAMemberAtATime(db, member);

		if (!theMemberIsHeldBeforeWhatOfHisWaits(member)) {
			return away(response);
		}

		String digest = WhatAPictureIs.digestOf(bytes);
		long photo = db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y,"
						+ " crop_diameter) values (?, ?, ?, ?, ?, ?) returning id")
				.params(mediaType, bytes.length, digest, x, y, size)
				.query(Long.class)
				.single();

		/* THE PICTURE OF HIS THAT WAITED GOES, with its row (see the class note), and the one that stood
		   stops standing. Their `photo` rows go by the database's own rule at the end of the transaction
		   (V54, ADL A68: a `photo` row no column holds is deleted), and their FILES are left to the sweep
		   (`ThePicturesFolderIsSwept`, owner 02.10.2026: „fajlove slika koji nemaju svoj red", older than
		   ten minutes). Not deleted here, which `MePhotoApi.remove` does: that is a member taking his own
		   picture down, where the bytes should leave as soon as they can; here the administration replaces
		   one, and an hour later is soon enough for bytes nothing serves. */
		db.sql("delete from verification where id in " + THE_ROW_OF_HIS_THAT_WAITS_UNDER_LOCK)
				.param("me", member)
				.param("tab", MePhotoApi.THE_PROFILES_TAB)
				.update();

		db.sql("update competitor set photo_id = ? where id = ?").params(photo, member).update();

		Files.createDirectories(folder);
		Files.write(folder.resolve(String.valueOf(photo)), bytes, StandardOpenOption.CREATE_NEW,
				StandardOpenOption.WRITE);

		tell(member, WhatAProfileChangeSays.about(Change.PICTURE));

		return ResponseEntity.ok(new Picture("/api/photos/" + digest, new Crop(x, y, size)));
	}

	/**
	 * HIS PICTURE TAKEN DOWN, at once: the one that stands and the one of his that waits (owner, 06.11.2026,
	 * the answer „Da, i uklanjanje" to whether the administration may also remove). He is told, as for a
	 * change, and only where there was something to take down. The files go with the sweep, for the reason
	 * {@link #setThePicture} gives.
	 */
	@DeleteMapping("/api/members/{memberNumber}/photo")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	@Transactional
	ResponseEntity<?> takeThePictureDown(@PathVariable String memberNumber,
			@AuthenticationPrincipal WhoIsAsking.Member asking, HttpServletResponse response) throws IOException {

		Long member = hisIfTheAskingMayChangeIt(memberNumber, asking);

		if (member == null) {
			return away(response);
		}

		MePhotoApi.oneSendOfAMemberAtATime(db, member);

		if (!theMemberIsHeldBeforeWhatOfHisWaits(member)) {
			return away(response);
		}

		int waited = db.sql("delete from verification where id in " + THE_ROW_OF_HIS_THAT_WAITS_UNDER_LOCK)
				.param("me", member)
				.param("tab", MePhotoApi.THE_PROFILES_TAB)
				.update();
		int stood = db.sql("update competitor set photo_id = null where id = ? and photo_id is not null")
				.param(member)
				.update();

		if (waited + stood > 0) {
			tell(member, WhatAProfileChangeSays.about(Change.PICTURE_REMOVED));
		}

		return ResponseEntity.ok().build();
	}

	/**
	 * HIS WORDS ABOUT HIMSELF, at once. Blank is a removal, as it is for the member himself (owner,
	 * 19.09.2026, „skloni moju biografiju"), and the most a text may be is the member's own number
	 * ({@link MeWriteApi#AS_LONG_AS_THE_FORM_ALLOWS}).
	 *
	 * <p>THE BODY IS READ ONLY AFTER „IS THERE A MEMBER HERE, AND IS HE YOURS TO CHANGE" IS ANSWERED, for
	 * the reason {@link MemberDataWriteApi} gives: bound as an argument, a body nobody can parse would be
	 * answered 400 before the method ran, while the same body sent to a number nobody has is 404.
	 *
	 * @return the words that now stand
	 */
	@PutMapping(path = "/api/members/{memberNumber}/bio", consumes = MediaType.APPLICATION_JSON_VALUE)
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	@Transactional
	ResponseEntity<?> setTheWords(@PathVariable String memberNumber,
			@AuthenticationPrincipal WhoIsAsking.Member asking, HttpServletRequest request,
			HttpServletResponse response) throws IOException {

		Long member = hisIfTheAskingMayChangeIt(memberNumber, asking);

		if (member == null) {
			return away(response);
		}

		String sent = wordsIn(request.getInputStream().readAllBytes());

		if (sent == null) {
			return no(MeWriteApi.THE_FORM_IS_NOT_COMPLETE);
		}

		String words = sent.strip();

		if (words.length() > MeWriteApi.AS_LONG_AS_THE_FORM_ALLOWS) {
			return no(MeWriteApi.THE_TEXT_IS_TOO_LONG);
		}

		if (!theMemberIsHeldBeforeWhatOfHisWaits(member)) {
			return away(response);
		}

		String standing = db.sql("select coalesce(bio, '') from competitor where id = ?")
				.param(member)
				.query(String.class)
				.single();

		/* WHAT OF HIS WAITS GOES, whether or not the words change: the administration has said what
		   stands, and a text of his approved later would undo it (see the class note). */
		int withdrawn = db.sql("delete from verification v where v.competitor_id = ? and "
						+ MeWriteApi.A_TEXT_THAT_WAITS)
				.param(member)
				.update();

		if (!words.equals(standing)) {
			db.sql("update competitor set bio = ? where id = ?").params(words, member).update();
		}

		if (!words.equals(standing) || withdrawn > 0) {
			tell(member, WhatAProfileChangeSays.about(Change.WORDS));
		}

		return ResponseEntity.ok(new Words(words));
	}

	/**
	 * THE MEMBER BEFORE HIS CARD, AS EVERY DECISION TAKES THEM ({@code VerificationWriteApi#theMemberIsHeldBeforeHisCard}).
	 * All three doors here take away what of his waits and then write his own row. Taken the other way round, this
	 * request held the card and waited for him while a moderator's decision about that very card held him and waited for
	 * the card, and the decision was answered 500 (finding 1 of the review of PR 980, measured as {@code deadlock
	 * detected} at each of the three doors, for an approval and for a refusal). At the strength his own row is written at,
	 * so whoever only names him goes through.
	 *
	 * @return false where there is no row to hold: the administration deleted him while this waited for it, and the
	 *         request is answered as for a number nobody has
	 */
	private boolean theMemberIsHeldBeforeWhatOfHisWaits(long member) {
		return db.sql("select id from competitor where id = ? for no key update")
				.param(member)
				.query(Long.class)
				.optional()
				.isPresent();
	}

	/** Whether the row the number named a moment ago is no longer there. */
	private boolean isGone(long member) {
		return db.sql("select id from competitor where id = ?").param(member).query(Long.class).optional().isEmpty();
	}

	/** What the words route answers: the words that now stand on his profile. */
	record Words(String bio) {
	}

	/**
	 * THE ROW OF HIS THAT WAITS, READ UNDER A LOCK, for the two deletes that take it. Read without one, the
	 * question is answered from the statement's snapshot, a moderator's decision committed while the delete
	 * stood behind it is not seen, and once the decision lets go the delete removes the row by its key
	 * although it no longer waits (ADL A42 point 2: a row in the queue stands for ever, approved or refused).
	 * With {@code for update} the delete stands behind the decision at the row in the subquery, and when it
	 * goes on it asks the question again of the row as the decision left it. This is the lock
	 * {@code MePhotoApi.theOneThatWaits} takes for the member's own removal.
	 */
	private static final String THE_ROW_OF_HIS_THAT_WAITS_UNDER_LOCK =
			"(select v.id" + MePhotoApi.THE_ONE_OF_MINE_THAT_WAITS + " for update)";

	/** The digest of the picture that stands on his profile, or nothing where none does. */
	private Optional<String> theDigestStandingOn(long member) {
		return db.sql("select p.digest from competitor c join photo p on p.id = c.photo_id where c.id = ?")
				.param(member)
				.query(String.class)
				.optional();
	}

	/**
	 * THE SAME QUESTION, ASKED UNDER A LOCK ON THE MEMBER'S ROW, for the circle that is written on the picture the
	 * answer names (independent security review of PR 825, 24.11.2026, medium). His turn
	 * ({@link MePhotoApi#oneSendOfAMemberAtATime}) keeps out the sends of his own and this administration's, and a
	 * moderator's approval of a new picture takes no such turn: it sets {@code competitor.photo_id} and nothing else
	 * here would see it. Read without a lock, the answer could be true when it was read and false by the time the
	 * circle was written, and a circle drawn over the old picture would be written onto the one the moderator had just
	 * approved, over the circle he had set, with a 200. Read {@code for update of c}, the approval's own write to that
	 * row waits behind this request until it has written, or, where the approval was first, this read waits for it and
	 * is then answered with the row as the approval left it, which names a picture the request did not. The precedent
	 * is {@code VerificationWriteApi#theMemberIsHeldBeforeHisCard}, which takes the same row for the same reason.
	 */
	private Optional<String> theDigestStandingOnUnderALock(long member) {
		return db.sql("select p.digest from competitor c join photo p on p.id = c.photo_id where c.id = ?"
						+ " for update of c")
				.param(member)
				.query(String.class)
				.optional();
	}

	/**
	 * His row, where the address names a member and the one asking may change him; nothing otherwise, and
	 * nothing is told apart: a number nobody has and a moderator about himself are the same 404.
	 */
	private Long hisIfTheAskingMayChangeIt(String memberNumber, WhoIsAsking.Member asking) {
		Optional<Long> member = db.sql("select id from competitor where member_number = ?")
				.param(memberNumber)
				.query(Long.class)
				.optional();

		if (member.isEmpty()) {
			return null;
		}

		boolean hisOwn = Objects.equals(memberOfAccount.competitorId(asking.account()), member.get());

		return hisOwn && !mayHe.holdsEveryRightThereIs() ? null : member.get();
	}

	/**
	 * The words of a body that is an object with a {@code bio} of text, and nothing for any other body.
	 *
	 * <p>TYPED THROUGH THE APPLICATION'S MAPPER ({@link Words}), and not read off the tree, for the reason
	 * {@link NoTextHoldsAZero} gives: the mapper refuses a text holding a zero character, which PostgreSQL
	 * cannot store, and a text taken off the tree by hand would carry it into the statement as a 500.
	 * The tree is asked first only whether {@code bio} is a text at all, since the record would take a
	 * number as its digits.
	 */
	private String wordsIn(byte[] sent) {
		try {
			/* `get` of a name is nothing on every node that is not an object (a list, a number, `null`, the
			   node of an empty body), so the one question covers them all. */
			JsonNode read = json.readTree(sent);
			JsonNode bio = read.get("bio");

			return bio == null || !bio.isString() ? null : json.treeToValue(read, Words.class).bio();
		}
		catch (JacksonException notWords) {
			return null;
		}
	}

	private void tell(long member, Said said) {
		db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, ?, ?, ?)")
				.params(member, PairWriteApi.THE_LEAGUE, said.subject(), said.body())
				.update();
	}

	private static ResponseEntity<?> away(HttpServletResponse response) throws IOException {
		response.sendError(HttpStatus.NOT_FOUND.value());
		return null;
	}

	private static ResponseEntity<?> no(String reason) {
		return ResponseEntity.badRequest().body(new Refused(reason));
	}
}
