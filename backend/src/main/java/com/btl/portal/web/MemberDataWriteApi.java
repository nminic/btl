package com.btl.portal.web;

import com.btl.portal.domain.account.WhatAnAddressLooksLike;
import com.btl.portal.domain.mail.Gender;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatTheMessageSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.rights.TheNamedSuperadmin;
import com.btl.portal.domain.registration.Guardianship;
import com.btl.portal.domain.registration.WhatADataCorrectionSays;
import com.btl.portal.domain.registration.WhatADataCorrectionSays.Field;
import com.btl.portal.domain.registration.WhatAFieldMeans;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.WhatFailed;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;

/**
 * THE ADMINISTRATION CORRECTING A MEMBER'S DATA, ALL OF THEM BAR THE PASSWORD.
 *
 * <p>Owner, 22.10.2026 (PDL, „Red člana, kartica Podaci i strana Podešavanja"): „Dugme Edit otvara
 * popunjenu formu sa svim podacima kao registracionu, samo bez lozinke. Tu admini i moderatori imaju
 * pravo da izmene sve podatke takmičara." That sentence struck the narrower one of M7 (10.10.2026,
 * „administracija ispravlja samo datum rođenja, pol i ime oca"), which PDL now carries crossed out
 * and dated; the rest of the M7 sentence still stands, and each part of it is a rule of this class:
 *
 * <ol>
 * <li><b>„pol člana koji je bio u paru se ne menja (odbijanje uz rečenicu)"</b> - {@link
 * #A_PAIR_HOLDS_THE_GENDER}. The schema says the same thing in its own way: V12 points
 * {@code racing_pair (man_id, man_gender)} at {@code competitor (id, gender)}, so the update would be
 * refused by the key anyway, as a 500. Asked first, it is a sentence.</li>
 * <li><b>„moderator ne ispravlja svoj zapis, superadmin sme"</b> - answered 404, ADL A8's number for
 * somebody who lacks a right, because over his own record that is what a moderator lacks. Asked of
 * the record the address names against the account that asks, and the superadmin is told apart by
 * {@link WhatHeMayDo#holdsEveryRightThereIs}, the mode V5 lets one role carry, never by a word.</li>
 * <li><b>„ispravka koja člana čini mlađim od 16 bez saglasnosti se odbija"</b> - {@link
 * #A_MINOR_NEEDS_A_CONSENT}. Sixteen is {@link Guardianship#ACCOUNT_IS_HELD_BY_A_GUARDIAN_UNDER},
 * the age to which a parent holds the account (PDL P23), on the day in Belgrade the request is
 * made, and the consent is a row of {@code parental_consent}.</li>
 * <li><b>„a izdat iznos uplatnice se zaboravlja kao kod promene zemlje"</b> - a code already minted
 * for a season is forgotten where the corrected date of birth moves the member across the junior
 * price for that season ({@link MembershipPrice#juniorFor}), and only there: P5 of the questions of
 * 09.10.2026, which the owner answered with the recommendation, says „izdat iznos uplatnice kad se
 * promeni juniorska cena se zaboravlja". A date corrected by a day changes nothing he pays.</li>
 * <li><b>„adresu pošte administracija menja samo dok nije potvrđena"</b> - {@link
 * #THE_ADDRESS_IS_CONFIRMED}. A confirmed address is how somebody signs in, and changing it for him
 * is taking his account (the reason the owner gave on 24.09.2026). It covers the superadmin's own
 * address too, which M7 says is never changed through the portal: he is named only once it is
 * confirmed ({@code TheNamedSuperadmin}). <b>WIDENED ON 19.12.2026 FOR AN ACTIVATED MEMBER</b>, the
 * owner's choice between the outcomes put to him, against the recommendation and with its cost said
 * („greška u kucanju odseče člana od pisama i prijave”): „Administrator sme da ispravi i potvrđenu
 * adresu aktiviranog člana, i nova adresa odmah važi kao potvrđena.” Since an activation confirms the
 * address ({@link AnActivationConfirmsTheAddress}), the rule above would otherwise lock every activated
 * member's address for good. „Aktiviran” is read as the portal marks it, by the member number, which
 * the first activation draws and nothing takes away (ADL 14.09.2026, „Storno ne oslobađa članski
 * broj”), and which the screen has too, so the two cannot disagree; my reading, said in the report of
 * the branch. A confirmed address of somebody never activated stays his, and so does a moderator's or
 * the superadmin's, whatever number they carry. The superadmin is the account at an address the settings
 * name (confirmed), not a row with a role of its own, so he is asked by that address ({@code TheNamedSuperadmin}),
 * before the statement that moves it.</li>
 * <li><b>„član dobija poruku u sanduče kad mu administracija promeni podatke"</b> - one message,
 * from the league, naming which data and not what they are ({@link WhatADataCorrectionSays}). Only
 * when something actually changed: a form saved as it was opened has changed nothing he needs to
 * hear about.</li>
 * </ol>
 *
 * <p><b>AND THE OWNER'S OTHER SENTENCE OF 22.10.2026</b>, „promena mesta u drugu državu menja i
 * valutu", is {@link ACountryMovesTheMoney}, the same object {@link MeWriteApi} calls, so a town
 * corrected here moves his balance and forgets his codes exactly as his own change would; the book
 * names the moderator or the superadmin who sent it.
 *
 * <p><b>TWO THINGS HERE ARE THE ASSISTANT'S REASONING AND NOT A DECISION, and they are named so:</b>
 *
 * <ul>
 * <li>A corrected address of post retires every link already sent to the old one - the
 * confirmation and the setting of a password, which is also how an invitation is taken over.
 * Left standing, whoever holds the mistyped address could confirm the account or set its password
 * after the administration has given it to somebody else. A new link goes to the new address at
 * once, which is the owner's decision and not this reasoning (PDL 22.10.2026, and 23.10.2026 for
 * which link): the link to confirm for an account that has a password, and the link to set one
 * for an account that has none.</li>
 * <li>A document number emptied is a removal only for a member under sixteen, by the same rule
 * the registration asks it by („Od člana mlađeg od 16 godina se traži ali nije obavezan", the
 * privacy policy); for anybody older it is {@link MeWriteApi#A_FIELD_IS_BLANK}.</li>
 * </ul>
 *
 * <p><b>EVERY NAME THE ROUTE DOES NOT TAKE IS REFUSED BY NAME</b> ({@link #NOT_TAKEN_HERE}), not
 * dropped: ADL A54, „kad se forma odbije, kaže se šta fali", and a field Jackson throws away is a
 * field the administrator believes he changed. That is the password, the statement of health, the
 * parent's consent, the beginners' category, the biography and anything else.
 *
 * <p><b>THE WORDS THIS ROUTE SHARES WITH THE MEMBER'S OWN ARE HIS</b>: a box too long, a box emptied,
 * a form not complete, a town not said once or not known, and since 23.11.2026 the box for Viber ticked
 * with no telephone, are {@link MeWriteApi}'s constants, the
 * same sentences about the same boxes, so a screen reads them once. Only what is new is declared here.
 */
@RestController
class MemberDataWriteApi {

	private static final Logger LOG = LoggerFactory.getLogger(MemberDataWriteApi.class);

	/** A name in the body this route does not take, and the answer says which. */
	static final String NOT_TAKEN_HERE = "notTakenHere";

	/** The member was in a racing pair, so his gender is held by it (V12, M7). */
	static final String A_PAIR_HOLDS_THE_GENDER = "aPairHoldsTheGender";

	/** The corrected date makes him younger than sixteen and no parent ever consented. */
	static final String A_MINOR_NEEDS_A_CONSENT = "aMinorNeedsAConsent";

	/** His address of post is confirmed, so it is his to change and nobody else's. */
	static final String THE_ADDRESS_IS_CONFIRMED = "theAddressIsConfirmed";

	/** He has no account, so there is no address of post to correct. */
	static final String THERE_IS_NO_ACCOUNT = "thereIsNoAccount";

	/** Another account already signs in with that address. */
	static final String THE_ADDRESS_IS_TAKEN = "theAddressIsTaken";

	/**
	 * The member asked to join the league's community on Viber, so his telephone is not emptied for him.
	 *
	 * <p>Owner, 20.11.2026, chosen between the options offered with the recommendation (PDL P36, „Ko je
	 * štiklirao, vidi se na ekranu Moderacija članova"): when the administration tries to empty the telephone
	 * of a member who ticked the box, the server refuses it, „Član je prijavljen za Viber zajednicu, pa broj ne
	 * može da se obriše dok se ne odjavi." ~~The wish stays his: he takes it back himself on „Moji podaci", and
	 * this route does not take the box at all.~~ Since 23.11.2026 the route takes the box (owner, PDL „Tri brze
	 * izmene administracije", „I da menja"; see {@link #WHAT_THIS_ROUTE_TAKES}), and this refusal still stands
	 * for a member who IS in the community and stays in it: one whose box the same request takes back is no
	 * longer in it once the request is written, and his telephone may go with it, the way the member's own
	 * route reads the row as it would stand ({@link MeWriteApi#THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE}; the
	 * assistant's reasoning, 23.11.2026, and not the owner's word). A number corrected to another number is not
	 * refused. V106's {@code competitor_viber_community_needs_a_phone} would refuse the row anyway, as a 500.
	 */
	static final String THE_VIBER_COMMUNITY_HOLDS_THE_PHONE = "theViberCommunityHoldsThePhone";

	/**
	 * The address is one the settings name as the superadmin's (owner, 23.10.2026, PDL „Administracija
	 * ne sme da ispravi adresu pošte člana na adresu imenovanog superadmina"). The sentence the screen
	 * says for it is the assistant's and the owner changes it on QA: „Ova adresa pripada administraciji
	 * portala i ne može biti adresa člana."
	 */
	static final String THE_ADDRESS_IS_THE_SUPERADMINS = "theAddressIsTheSuperadmins";

	/**
	 * Every name the body may carry, spelt as the registration's form spells them.
	 *
	 * <p><b>{@code viberCommunity} since 23.11.2026</b>, the box „Želim u BTL zajednicu na Viberu" (owner, PDL
	 * „Tri brze izmene administracije": the box on the card „Podaci", „ne samo za čitanje, ako hoću želim da je
	 * kao admin i promenim", and „I da menja"). Ticked, it asks for a telephone exactly as it does of the member
	 * ({@link MeWriteApi#THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE}, the same sentence on the screen).
	 */
	static final List<String> WHAT_THIS_ROUTE_TAKES = List.of("firstName", "lastName", "fatherName",
			"gender", "birthDate", "idNumber", "email", "address", "phone", "viberCommunity", "placeId", "city",
			"country", "shirtSize");

	/**
	 * The boxes that are typed, with the most each may hold, which is the number on
	 * {@code registracija.form.json}; {@code MemberDataWriteApiTest} reads that file and requires
	 * every one of these to be exactly it.
	 */
	static final Map<String, Box> EACH_BOX_ON_THE_FORM = Map.of(
			"firstName", new Box(60, Correction::firstName),
			"lastName", new Box(60, Correction::lastName),
			"fatherName", new Box(60, Correction::fatherName),
			"address", new Box(120, Correction::address),
			"city", new Box(80, Correction::city),
			"phone", new Box(30, Correction::phone));

	/** The boxes V7 and V8 hold NOT NULL, so emptying one is refused rather than written. */
	static final List<String> NEVER_EMPTIED = List.of("firstName", "lastName", "fatherName", "address");

	record Box(int longest, Function<Correction, String> in) {
	}

	/**
	 * What the administration sent. A field left out is left alone, which is ADL A54's reading of a
	 * form, and the phone is the one field whose blank is a removal.
	 */
	record Correction(String firstName, String lastName, String fatherName, String gender,
			String birthDate, String idNumber, String email, String address, String phone, Long placeId,
			String city, String country, String shirtSize, Boolean viberCommunity) {
	}

	private final JdbcClient db;

	private final MemberDataApi data;

	private final MemberOfAccount memberOfAccount;

	private final WhatHeMayDo mayHe;

	private final TownNamed towns;

	private final ACountryMovesTheMoney money;

	private final BalanceBook book;

	private final ObjectMapper json;

	private final TransactionTemplate inOneTransaction;

	private final Clock clock;

	private final Postman postman;

	/** When each letter went (V128, `TheLettersSent`). */
	private final TheLettersSent letters;

	private final Portal portal;

	private final TheNamedSuperadmin superadmin;

	MemberDataWriteApi(JdbcClient db, MemberDataApi data, MemberOfAccount memberOfAccount,
			WhatHeMayDo mayHe, TownNamed towns, ACountryMovesTheMoney money, BalanceBook book,
			ObjectMapper json, TransactionTemplate inOneTransaction, Clock clock, Postman postman,
			@Value("${btl.portal.address}") String portalAddress, TheNamedSuperadmin superadmin,
			TheLettersSent letters) {

		this.letters = letters;
		this.db = db;
		this.data = data;
		this.memberOfAccount = memberOfAccount;
		this.mayHe = mayHe;
		this.towns = towns;
		this.money = money;
		this.book = book;
		this.json = json;
		this.inOneTransaction = inOneTransaction;
		this.clock = clock;
		this.postman = postman;
		this.portal = new Portal(portalAddress);
		this.superadmin = superadmin;
	}

	/**
	 * THE BODY ARRIVES AS BYTES AND IS READ ONLY AFTER „IS THERE A MEMBER HERE, AND IS HE YOURS TO
	 * CORRECT" IS ANSWERED, for the reason {@link MeWriteApi} gives at length: bound as an argument,
	 * a body nobody can parse would be answered 400 before the method ran, while the same body sent
	 * to a number nobody has, or by a moderator about himself, is answered 404.
	 */
	@PutMapping(path = "/api/members/{memberNumber}/data", consumes = MediaType.APPLICATION_JSON_VALUE)
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> correct(@PathVariable String memberNumber,
			@AuthenticationPrincipal WhoIsAsking.Member asking, HttpServletRequest request,
			HttpServletResponse response) throws IOException {

		return correct(data.numbered(memberNumber), asking, request, response);
	}

	/**
	 * THE SAME CORRECTION OF SOMEBODY WHO REGISTERED AND HAS NO MEMBER NUMBER, from the screen Uplate
	 * (owner, 10.11.2026; {@link MemberDataApi#readUnnumbered} says whom the key names and why). Every
	 * rule of this class holds for him unchanged, the moderator's own record included: a moderator who
	 * races and has not paid is on that list too, and is answered 404 about himself here as above.
	 */
	@PutMapping(path = MemberDataApi.UNNUMBERED, consumes = MediaType.APPLICATION_JSON_VALUE)
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> correctUnnumbered(@PathVariable String competitorId,
			@AuthenticationPrincipal WhoIsAsking.Member asking, HttpServletRequest request,
			HttpServletResponse response) throws IOException {

		return correct(data.unnumbered(competitorId), asking, request, response);
	}

	private ResponseEntity<?> correct(Optional<Long> member, WhoIsAsking.Member asking,
			HttpServletRequest request, HttpServletResponse response) throws IOException {

		if (member.isEmpty() || hisOwnAndHeIsNotTheSuperadmin(member.get(), asking)) {
			response.sendError(HttpStatus.NOT_FOUND.value());
			return null;
		}

		JsonNode sent = read(request.getInputStream().readAllBytes());

		if (sent == null || !sent.isObject()) {
			return notComplete(WHAT_THIS_ROUTE_TAKES);
		}

		List<String> foreign = new ArrayList<>();

		for (String name : sent.propertyNames()) {
			if (!WHAT_THIS_ROUTE_TAKES.contains(name)) {
				foreign.add(name);
			}
		}

		if (!foreign.isEmpty()) {
			return ResponseEntity.badRequest().body(new MeWriteApi.NotAllowed(NOT_TAKEN_HERE, foreign));
		}

		Correction typed = typedFrom(sent);

		if (typed == null || nothingWasNamed(typed)) {
			return notComplete(WHAT_THIS_ROUTE_TAKES);
		}

		ResponseEntity<?> refused = refusedBeforeTheRowIsRead(typed);

		if (refused != null) {
			return refused;
		}

		Optional<TownNamed.Town> town = towns.named(typed.placeId(), typed.city(), typed.country());

		if (town.isPresent() && town.orElseThrow().refused() != null) {
			return ResponseEntity.badRequest().body(new MeWriteApi.Refused(town.orElseThrow().refused()));
		}

		LocalDate today = LocalDate.ofInstant(clock.instant(), SeasonClock.ZONE);

		Corrected done = inOneTransaction.execute(committing ->
				write(member.get(), asking.account(), typed, town.orElse(null), today));

		/* THE NEW LINK GOES OUT ONLY ONCE THE CORRECTION IS COMMITTED, the order
		   `EmailConfirmationApi.resend` keeps: a letter sent from inside the transaction would be a
		   link to a row that a rollback could still take back. */
		if (done.answer() == null) {
			response.sendError(HttpStatus.NOT_FOUND.value());
			return null;
		}

		if (done.link() != null) {
			send(done.link());
		}

		return done.answer();
	}

	/** What the transaction answers, and the link to send once it has committed, if there is one. */
	private record Corrected(ResponseEntity<?> answer, ToSend link) {

		static Corrected refused(ResponseEntity<?> answer) {
			return new Corrected(answer, null);
		}

		/** The member was deleted while this waited for him: no answer of its own, the route answers 404. */
		static Corrected gone() {
			return new Corrected(null, null);
		}
	}

	/** What the statement that moved an address found: whether the account has a password, and whether the
	 * address was confirmed (an activated member's, 19.12.2026). */
	private record Moved(boolean noPassword, boolean confirmed) {
	}

	/**
	 * A new link to an address the administration corrected, the address it goes to, which letter it
	 * is and the language its reader chose.
	 *
	 * @param message {@link Message#CONFIRM_THE_ADDRESS} for an account that has a password, and
	 *                {@link Message#INVITED_AS_A_MEMBER} for one that has none (see {@link #write})
	 */
	private record ToSend(long account, String address, String link, MailLanguage language, Message message,
			Instant endsAt) {
	}

	private void send(ToSend made) {
		try {
			/* THE INVITATION IS ALWAYS SERBIAN and has no language to be given (owner, 10.10.2026,
			   Q4, `Message#followsTheReader`); the confirmation follows its reader. */
			Gender sex = TheSexOfAMember.ofTheAccount(db, made.account()).orElseThrow();

			postman.send(made.message().followsTheReader()
					? WhatTheMessageSays.about(made.message(), made.language(), portal, made.link(), made.endsAt(), sex)
					: WhatTheMessageSays.about(made.message(), portal, made.link(), sex, made.endsAt()),
					made.address());
			letters.went(made.account(), made.message() == Message.INVITED_AS_A_MEMBER
					? TheLettersSent.Kind.INVITATION : TheLettersSent.Kind.CONFIRMATION);
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("a link for account {} after the administration corrected its address did not go out;"
					+ " the token is written and asking again is what gets him out of it ({})",
					made.account(), WhatFailed.kindOf(theRelayDidNotTakeIt));
		}
	}

	/**
	 * Whether this is a moderator asking about the member his own account names. The superadmin may
	 * („superadmin sme"), so he is asked about first and the question ends there for him.
	 */
	private boolean hisOwnAndHeIsNotTheSuperadmin(long member, WhoIsAsking.Member asking) {
		return hisOwnAndHeIsNotTheSuperadmin(mayHe, memberOfAccount, member, asking);
	}

	/**
	 * „Moderator ne ispravlja svoj zapis, superadmin sme" (M7, see the head of this class), asked in one
	 * place for every route of the card „Podaci" that writes: this one, and the choice of category on the
	 * same card ({@link MemberCategoryApi}), whose right is „isto ono što važi za ostala polja te forme".
	 */
	static boolean hisOwnAndHeIsNotTheSuperadmin(WhatHeMayDo mayHe, MemberOfAccount memberOfAccount,
			long member, WhoIsAsking.Member asking) {

		return !mayHe.holdsEveryRightThereIs()
				&& Objects.equals(memberOfAccount.competitorId(asking.account()), member);
	}

	/**
	 * Everything about the form that can be answered without reading his row, in the order a reader
	 * would want to be told: what is too long, what was emptied, and what is not one of the things
	 * the form offers.
	 */
	private static ResponseEntity<?> refusedBeforeTheRowIsRead(Correction typed) {
		List<String> tooLong = new ArrayList<>();

		for (String name : WHAT_THIS_ROUTE_TAKES) {
			Box box = EACH_BOX_ON_THE_FORM.get(name);
			String value = box == null ? null : box.in().apply(typed);

			if (value != null && value.strip().length() > box.longest()) {
				tooLong.add(name);
			}
		}

		if (!tooLong.isEmpty()) {
			return ResponseEntity.badRequest().body(new MeWriteApi.NotAllowed(MeWriteApi.A_FIELD_IS_TOO_LONG, tooLong));
		}

		List<String> emptied = new ArrayList<>();

		for (String name : NEVER_EMPTIED) {
			String value = EACH_BOX_ON_THE_FORM.get(name).in().apply(typed);

			if (value != null && value.isBlank()) {
				emptied.add(name);
			}
		}

		/* AND THE FOUR THAT ARE CHOSEN OR SPELT RATHER THAN TYPED FREELY, which may not be emptied
		   either: a gender, a day, a size and an address of post are each NOT NULL somewhere. */
		Map<String, String> chosen = new LinkedHashMap<>();
		chosen.put("gender", typed.gender());
		chosen.put("birthDate", typed.birthDate());
		chosen.put("email", typed.email());
		chosen.put("shirtSize", typed.shirtSize());

		chosen.forEach((name, value) -> {
			if (value != null && value.isBlank()) {
				emptied.add(name);
			}
		});

		if (!emptied.isEmpty()) {
			return ResponseEntity.badRequest().body(new MeWriteApi.NotAllowed(MeWriteApi.A_FIELD_IS_BLANK, emptied));
		}

		/* WHAT IS NOT ONE OF THE THINGS THE FORM OFFERS, named the way MeWriteApi names a size that
		   is not one of the seven: the form was not filled in as the form fills itself in. The date
		   is asked against no day here, only whether it is one; that it is not in the future is
		   asked with the day below. */
		List<String> notOffered = new ArrayList<>();

		if (typed.gender() != null && WhatAFieldMeans.theGender(typed.gender()) == null) {
			notOffered.add("gender");
		}

		if (typed.birthDate() != null && WhatAFieldMeans.theDay(typed.birthDate(), LocalDate.MAX) == null) {
			notOffered.add("birthDate");
		}

		if (typed.idNumber() != null && !typed.idNumber().isBlank()
				&& WhatAFieldMeans.theDocument(typed.idNumber()) == null) {
			notOffered.add("idNumber");
		}

		if (typed.email() != null && !WhatAnAddressLooksLike.itDoes(WhatAnAddressLooksLike.asItIsStored(typed.email()))) {
			notOffered.add("email");
		}

		if (typed.shirtSize() != null && WhatAFieldMeans.theShirtSize(typed.shirtSize()) == null) {
			notOffered.add("shirtSize");
		}

		return notOffered.isEmpty() ? null : notComplete(notOffered);
	}

	private Corrected write(long member, long account, Correction typed, TownNamed.Town town,
			LocalDate today) {

		/* HIS ACCOUNT IS HELD FIRST AND HIS ROW SECOND, the order every deletion of a member keeps
		   (`MeLeavingApi`, `ARegistrationIsDeletedApi`, `CompetitorWriteApi.delete`). Held the other way
		   round, as it was until PR 916, a correction that moves the address and a deletion of the same
		   member each held what the other needed next, and PostgreSQL threw one of the two out as a
		   deadlock (measured, `ACorrectionOfHisAddressAsHeIsDeletedTest`). A member with no account has
		   nothing to hold here. Two corrections at one instant are one after the other, and what stood
		   before is read under these holds: it is what every rule below compares with, and what decides
		   which data the message names.

		   THE ACCOUNT IS HELD `for no key update` AND NOT `for update` (review of PR 918), the difference
		   `BalanceBook` gives for the referrer's row, where `for update` also stops the `FOR KEY SHARE`
		   „that every line of his book takes on his row". Every row that names an account by a foreign key takes
		   `FOR KEY SHARE` on it when written, and his own activation from the balance holds his row and
		   then writes a line of his book naming his own account (`MyMembershipWriteApi.lockHim`, then
		   `BalanceBook.spentOnAMembership`). Held `for update`, a correction of any field and that
		   activation each held what the other needed next, and PostgreSQL threw one of the two out
		   (measured, `ACorrectionOfHisDataAsHisBalancePaysHisFeeTest`). `for no key update` still stops
		   every deletion, confirmation and request for a link, which all hold the account `for update`,
		   and it is the mode the statement that moves the address below takes anyway: `account_email_unique`
		   (V6) is an index over an expression, which PostgreSQL does not count as a key. */
		db.sql("select id from account where competitor_id = ? for no key update").param(member).query(Long.class).list();
		/* A DELETION THAT WAS WAITING ON THE SAME HOLDS AND WAS CONFIRMED FIRST has taken the row away
		   by the time this one gets it, and a member who is gone is answered as a number nobody has is
		   (ADL A8: 404, the same answer as for an address that does not exist), not as the 500 that
		   `.single()` on no row used to give (review of PR 916, a finding that stood before it). */
		if (db.sql("select id from competitor where id = ? for update").param(member).query(Long.class)
				.optional().isEmpty()) {

			return Corrected.gone();
		}

		MemberDataApi.Data before = data.of(member).orElseThrow();

		LocalDate born = typed.birthDate() == null
				? LocalDate.parse(before.birthDate())
				: WhatAFieldMeans.theDay(typed.birthDate(), today);

		/* A DAY AFTER TODAY IS NOT A DAY OF BIRTH, and it is the one question about the form that
		   needs the day. */
		if (born == null) {
			return Corrected.refused(notComplete(List.of("birthDate")));
		}

		/* THE ADDRESS OF POST: only an account's, and only while it is not confirmed or he was activated
		   (19.12.2026, see the class note). Whether it may move is NOT asked here: it is the condition of the
		   statement that moves it, below, which runs under the hold on the account taken at the top. */
		String address = typed.email() == null ? null : WhatAnAddressLooksLike.asItIsStored(typed.email());
		boolean readdressed = address != null && !address.equals(before.email());

		if (readdressed && before.emailConfirmed() == null) {
			return Corrected.refused(conflict(THERE_IS_NO_ACCOUNT));
		}

		/* NOR THE CONFIRMED ADDRESS OF THE NAMED SUPERADMIN, WHOEVER THE ROW SAYS HE IS (review of PR 932, round
		   2; derived from the owner's decision of 23.10.2026, „put do lažnog superadmina", and from 20.12.2026,
		   „Ne važi za naloge moderatora i superadmina... njihovu adresu menja samo vlasnik naloga"; my
		   reasoning). The superadmin is not told apart by the role of his row, which stays `competitor`
		   (`RegistrationApi`), but by his address (`TheNamedSuperadmin.covers`), so the statement below, which
		   asks the role and the number, would let a moderator move it. Asked here of the address as it stands,
		   read under the hold. Answered as a confirmed address is: it is his. */
		if (readdressed && Boolean.TRUE.equals(before.emailConfirmed()) && superadmin.names(before.email())) {
			return Corrected.refused(conflict(THE_ADDRESS_IS_CONFIRMED));
		}

		/* NOT AN ADDRESS THE SETTINGS NAME AS THE SUPERADMIN'S (owner, 23.10.2026). Asked of what was
		   typed, and `names` folds it the way it folds the settings, so the comparison is the one the
		   taken address below makes, small letters on both sides. Left to stand, a correction to a
		   named address that nobody holds yet would send that address the link the correction mails,
		   and confirming it would make the member the superadmin (`TheNamedSuperadmin.covers`). */
		if (readdressed && superadmin.names(typed.email())) {
			return Corrected.refused(conflict(THE_ADDRESS_IS_THE_SUPERADMINS));
		}

		if (readdressed && db.sql("select count(*) from account where lower(email) = lower(?)"
						+ " and competitor_id is distinct from ?")
				.params(address, member).query(Long.class).single() > 0) {

			return Corrected.refused(conflict(THE_ADDRESS_IS_TAKEN));
		}

		/* THE GENDER, which a racing pair holds. „Bio u paru" is read as the schema reads it: a row
		   of `racing_pair` naming him, whatever its season, because that is the row whose key
		   would refuse the update. */
		if (typed.gender() != null && !typed.gender().equals(before.gender())
				&& db.sql("select count(*) from racing_pair where man_id = ? or woman_id = ?")
				.params(member, member).query(Long.class).single() > 0) {

			return Corrected.refused(conflict(A_PAIR_HOLDS_THE_GENDER));
		}

		LocalDate wasBorn = LocalDate.parse(before.birthDate());
		boolean underSixteen = Guardianship.accountIsHeldByAGuardian(born, today);

		/* „ČINI mlađim od 16": a date the request moved, not one it sent back as it stood. */
		if (underSixteen && !born.equals(wasBorn)
				&& db.sql("select count(*) from parental_consent where competitor_id = ?")
				.param(member).query(Long.class).single() == 0) {

			return Corrected.refused(conflict(A_MINOR_NEEDS_A_CONSENT));
		}

		boolean documentEmptied = typed.idNumber() != null && typed.idNumber().isBlank();

		if (documentEmptied && !underSixteen) {
			return Corrected.refused(ResponseEntity.badRequest()
					.body(new MeWriteApi.NotAllowed(MeWriteApi.A_FIELD_IS_BLANK, List.of("idNumber"))));
		}

		/* THE COMMUNITY ON VIBER AND HIS TELEPHONE, asked of the row as it WOULD stand, which is two sources and
		   not one: what the request sends and, for whatever it leaves out, what the row holds under the hold taken
		   above (the shape `MeWriteApi.aWishIsLeftWithNoTelephone` keeps for the member's own route).

		   A wish that would be left with no telephone is refused in one of two sentences, and which one is asked
		   of where the wish came from. He was IN the community and stays in it while this request empties his
		   telephone: that is the owner's refusal of 20.11.2026, „Član je prijavljen za Viber zajednicu, pa broj ne
		   može da se obriše dok se ne odjavi." Otherwise the administration is ticking the box now, and it is
		   told what the member is told when he ticks it with no number (owner, 23.11.2026, the rule derived from
		   P36: „telefon je obavezan, uz istu rečenicu „Za Viber zajednicu upišite broj telefona.”").

		   „HE WAS IN IT" IS ENOUGH TO KNOW THAT THIS REQUEST EMPTIED HIS TELEPHONE: a wish never stands on a row
		   with no telephone (V106, `competitor_viber_community_needs_a_phone`), so a wish that stood and is left
		   with none is a telephone this request took away. */
		boolean wishAfter = typed.viberCommunity() == null ? before.viberCommunity() : typed.viberCommunity();
		boolean noPhoneAfter = typed.phone() == null ? before.phone() == null : typed.phone().isBlank();

		if (wishAfter && noPhoneAfter) {
			return Corrected.refused(before.viberCommunity()
					? conflict(THE_VIBER_COMMUNITY_HOLDS_THE_PHONE)
					: ResponseEntity.badRequest().body(new MeWriteApi.NotAllowed(
							MeWriteApi.THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE, List.of("phone"))));
		}

		/* EVERY REFUSAL IS BEHIND US BUT ONE, and nothing has been written yet.

		   THE ADDRESS MOVES ONLY WHILE IT IS NOT CONFIRMED, AND THAT IS ASKED BY THE STATEMENT THAT
		   MOVES IT (22.10.2026, the security review of PR 633). A confirmation opened in the same
		   instant (`EmailConfirmationApi.confirm`) holds the same row before it reads its link, so the
		   two are one after the other and never interleaved: if it got there first, the row is
		   confirmed and this moves nothing, and the answer is that the address is his; if this got
		   there first, the link it opened is gone by the time it reads it. Exactly one row or none,
		   because `account_competitor_unique` (V23) gives a member at most one account. Nothing was
		   written before this line, so a refusal here leaves nothing behind.

		   THE ROW IS HELD SINCE THE TOP OF THIS METHOD, and everything about the account's links is done
		   under it: every link sent to the old address is retired, and a request for a new one at the
		   old address (`resend`, `PasswordResetApi.request`) waits and then finds nothing. */
		ToSend link = null;

		if (readdressed) {
			/* WHETHER HE HAS A PASSWORD IS ANSWERED BY THIS SAME STATEMENT, under the hold it takes
			   (PDL, owner, 23.10.2026: an account with none is sent a link to set one, which confirms
			   the address too, and one with a password is sent the link to confirm). A password set in
			   the same instant (`PasswordReset.confirm`) spends a token this correction deletes below,
			   after it has waited for the row, so what is read here is what the link is written for. */
			/* THE INDEX IS ASKED TOO, because the count of taken addresses above reads only what is
			   committed: another correction of another member to this very address, held at the same
			   instant, is a row it cannot see, and this statement then waits for it and meets
			   `account_email_unique` (V6) when it commits. `ModeratorWriteApi.write` and
			   `RegistrationApi.write` ask the index itself with `on conflict`; an update has no such
			   clause, so the violation is caught behind a savepoint, which takes back exactly this
			   statement and leaves the transaction usable (the shape `MemberMembershipApi` gives its
			   exemption). Any duplicate key is this index: the statement writes the address and no
			   other unique column.

			   THE BOUNDARY, measured 11.12.2026 (review of PR 921/922): the `rollback to` below has no
			   guard. Taken out, `ATwoCorrectionsToOneAddressAtOnceTest` stays green (1 case), and no case
			   can be written for it, because this transaction has written NOTHING before the savepoint
			   (only the two holds above and reads), so a transaction left aborted instead of taken back to
			   here commits the same empty set as one taken back. The statement is kept for the day a write
			   is put above this line; that day a case that writes first and then meets the index is the
			   guard, and this paragraph is to be deleted with it. */
			db.sql("savepoint before_the_address_moved").update();

			Optional<Moved> moved;

			/* AND AN ACTIVATED MEMBER'S CONFIRMED ADDRESS MOVES TOO, and stays confirmed: „nova adresa odmah
			   važi kao potvrđena” (owner, 19.12.2026). The column is not touched, so its moment is the one it
			   had; the statement returns whether it was set, which decides the link below.

			   ONLY A MEMBER'S ACCOUNT, NEVER A MODERATOR'S OR THE SUPERADMIN'S, though either may race and carry a
			   number. The moderator's is asked here, by the role and the number; THE SUPERADMIN'S IS ASKED ABOVE,
			   by his address, because his row keeps the role `competitor`. My reasoning, open in the report of the branch: a confirmed address is the way into an
			   account (the reset link goes there), so a moderator who moved another moderator's address, or the
			   superadmin's, would take the rights that account holds. The decision names „aktiviranog člana”. */
			try {
				moved = db.sql("update account set email = ? where competitor_id = ? and (email_confirmed_at is null"
								+ " or (account.role_id = (select id from role where code = 'competitor')"
								+ " and exists (select 1 from competitor c where c.id = account.competitor_id"
								+ " and c.member_number is not null)))"
								+ " returning password_hash is null, email_confirmed_at is not null")
						.params(address, member)
						.query((row, i) -> new Moved(row.getBoolean(1), row.getBoolean(2))).optional();
			} catch (DuplicateKeyException taken) {
				db.sql("rollback to savepoint before_the_address_moved").update();

				return Corrected.refused(conflict(THE_ADDRESS_IS_TAKEN));
			}

			db.sql("release savepoint before_the_address_moved").update();

			if (moved.isEmpty()) {
				return Corrected.refused(conflict(THE_ADDRESS_IS_CONFIRMED));
			}

			db.sql("delete from email_verification_token where account_id ="
							+ " (select id from account where competitor_id = ?)")
					.param(member).update();
			db.sql("delete from password_reset_token where account_id ="
							+ " (select id from account where competitor_id = ?)")
					.param(member).update();
			db.sql("delete from email_change_token where account_id ="
							+ " (select id from account where competitor_id = ?)")
					.param(member).update();

			/* AND A NEW LINK, AT ONCE, TO THE CORRECTED ADDRESS (owner, PDL 22.10.2026: „portal odmah
			   šalje novu vezu za potvrdu na ispravljenu adresu"). Written under the same hold, so no
			   request at the old address can come between the retiring and the new one, and the
			   address is the one the row now carries.

			   WHICH LINK IS THE ACCOUNT'S OWN STATE (owner, PDL 23.10.2026, „Kad administracija ispravi
			   adresu pošte člana koji NEMA lozinku, portal mu šalje vezu za postavljanje lozinke (ona
			   potvrđuje i adresu), umesto veze za potvrdu. Član koji ima lozinku i dalje dobija vezu za
			   potvrdu"). An account with no password is one the administration entered and that nobody
			   has taken over (V18), and the link that gets him in is the invitation's own road:
			   `password_reset_token`, the seven days the owner gave it on 23.10.2026, the words of
			   `Message#INVITED_AS_A_MEMBER`, and spending it sets the password and confirms the address in
			   the same statement (`PasswordReset`). An account with a password is sent the link to
			   confirm, in its language, as `resend` sends it. */
			boolean noPassword = moved.orElseThrow().noPassword();

			/* A CONFIRMED ADDRESS THAT MOVED IS SENT NO LINK TO CONFIRM IT: „nova adresa odmah važi kao potvrđena”
			   (owner, 19.12.2026). An account with no password, an activated member the administration entered, is
			   still sent the link to set one, the way in of 23.10.2026, which then confirms nothing new. */
			if (noPassword || !moved.orElseThrow().confirmed()) {
				SecretToken fresh = SecretToken.fresh();

				/* THE INVITATION'S ROW IS WRITTEN WHERE THE GROUP ENTRY WRITES ITS OWN, so it lasts the
				   seven days the owner gave it on 23.10.2026 and not the hour of the column's default. */
				long hisAccount = db.sql("select id from account where competitor_id = ?")
						.param(member).query(Long.class).single();
				Instant endsAt;

				if (noPassword) {
					/* AND ITS LETTER SAYS THE MOMENT THE ROW ENDS, `AnInvitationOfAMember.mint` hands it back. */
					endsAt = AnInvitationOfAMember.mint(db, clock, hisAccount, fresh);
				} else {
					/* THE LINK TO CONFIRM ENDS AT THE MOMENT `TheMomentAConfirmationLinkEnds` GIVES, and the
					   letter says that same moment. */
					endsAt = TheMomentAConfirmationLinkEnds.write(db, clock, hisAccount, fresh);
				}

				Instant linkEnds = endsAt;

				link = db.sql("select id, email, mail_language from account where competitor_id = ?")
						.param(member)
						.query((row, i) -> new ToSend(row.getLong(1), row.getString(2), fresh.secret(),
								MailLanguage.ofTheColumn(row.getString(3)),
								noPassword ? Message.INVITED_AS_A_MEMBER : Message.CONFIRM_THE_ADDRESS, linkEnds))
						.single();
			}
		}

		Currency was = town == null ? null : money.before(member);
		boolean phoneNamed = typed.phone() != null;

		db.sql("update competitor set first_name = coalesce(cast(? as text), first_name),"
						+ " last_name = coalesce(cast(? as text), last_name),"
						+ " father_name = coalesce(cast(? as text), father_name),"
						+ " gender = coalesce(cast(? as text), gender),"
						+ " birth_date = cast(? as date),"
						+ " address = coalesce(cast(? as text), address),"
						+ " shirt_size = coalesce(cast(? as text), shirt_size),"
						+ " phone = case when cast(? as boolean) then cast(? as text) else phone end,"
						+ " place_id = case when cast(? as boolean) then cast(? as bigint) else place_id end,"
						+ " city = case when cast(? as boolean) then cast(? as text) else city end,"
						+ " country_id = case when cast(? as boolean) then cast(? as bigint) else country_id end,"
						/* THE WISH, WITH THE MOMENT IT WAS FIRST GIVEN KEPT while it is kept, the statement
						   `MeWriteApi` writes it with: a box ticked again is not a new wish. Taken back, NULL (V106). */
						+ " viber_community_at = case when cast(? as boolean) is null then viber_community_at"
						+ "   when cast(? as boolean) then coalesce(viber_community_at, now())"
						+ "   else null end"
						+ " where id = ?")
				.params(strippedOrNull(typed.firstName()), strippedOrNull(typed.lastName()),
						strippedOrNull(typed.fatherName()), typed.gender(), born.toString(),
						strippedOrNull(typed.address()), typed.shirtSize(),
						phoneNamed, WhatAFieldMeans.thePhone(typed.phone()),
						town != null, town == null ? null : town.placeKey(),
						town != null, town == null ? null : town.city(),
						town != null, town == null ? null : town.countryId(),
						typed.viberCommunity(), typed.viberCommunity(),
						member)
				.update();

		if (documentEmptied) {
			db.sql("delete from competitor_document where competitor_id = ?").param(member).update();
		} else if (typed.idNumber() != null) {
			db.sql("insert into competitor_document (competitor_id, document_number) values (?, ?)"
							+ " on conflict (competitor_id) do update set document_number = excluded.document_number,"
							+ " written_at = now()")
					.params(member, WhatAFieldMeans.theDocument(typed.idNumber()))
					.update();
		}

		forgetWhatTheJuniorPriceMoved(member, wasBorn.getYear(), born.getYear());

		if (was != null) {
			money.after(member, was, account);
		}

		MemberDataApi.Data after = data.of(member).orElseThrow();
		List<Field> moved = whatMoved(before, after);

		if (!moved.isEmpty()) {
			tell(member, WhatADataCorrectionSays.corrected(moved));
		}

		return new Corrected(ResponseEntity.ok(after), link);
	}

	/**
	 * A CODE MINTED FOR A SEASON IS FORGOTTEN WHERE THE CORRECTED YEAR OF BIRTH MOVES HIM ACROSS THE
	 * JUNIOR PRICE OF THAT SEASON, and nowhere else (M7, see the head of this class). One season at a
	 * time, because V38 lets a promise for one season and one for the next both stand, and a year
	 * that crosses the line for one of them need not cross it for the other.
	 */
	private void forgetWhatTheJuniorPriceMoved(long member, int wasBorn, int isBorn) {
		for (int season : db.sql("select season from balance_promise where competitor_id = ?")
				.param(member).query(Integer.class).list()) {

			if (MembershipPrice.juniorFor(wasBorn, season) != MembershipPrice.juniorFor(isBorn, season)) {
				book.forgetThePromise(member, season);
			}
		}
	}

	/** Which of the facts the message can name are different after the request than before it. */
	private static List<Field> whatMoved(MemberDataApi.Data before, MemberDataApi.Data after) {
		List<Field> moved = new ArrayList<>();

		movedIf(moved, Field.FIRST_NAME, before.firstName(), after.firstName());
		movedIf(moved, Field.LAST_NAME, before.lastName(), after.lastName());
		movedIf(moved, Field.FATHER_NAME, before.fatherName(), after.fatherName());
		movedIf(moved, Field.GENDER, before.gender(), after.gender());
		movedIf(moved, Field.BIRTH_DATE, before.birthDate(), after.birthDate());
		movedIf(moved, Field.ID_NUMBER, before.idNumber(), after.idNumber());
		movedIf(moved, Field.EMAIL, before.email(), after.email());
		movedIf(moved, Field.ADDRESS, before.address(), after.address());
		movedIf(moved, Field.PHONE, before.phone(), after.phone());
		movedIf(moved, Field.VIBER_COMMUNITY, before.viberCommunity(), after.viberCommunity());
		/* BY THE NAME AND THE COUNTRY AND NOT BY THE MARK: a typed town the codebook holds is written as the codebook's
		   row (`TypedTown`), which moves nothing the member can see, and no two towns of one country share a name. */
		movedIf(moved, Field.TOWN, List.of(Objects.toString(before.city()), Objects.toString(before.country())),
				List.of(Objects.toString(after.city()), Objects.toString(after.country())));
		movedIf(moved, Field.SHIRT_SIZE, before.shirtSize(), after.shirtSize());

		return moved;
	}

	private static void movedIf(List<Field> moved, Field field, Object was, Object is) {
		if (!Objects.equals(was, is)) {
			moved.add(field);
		}
	}

	private void tell(long member, Said said) {
		db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, ?, ?, ?)")
				.params(member, PairWriteApi.THE_LEAGUE, said.subject(), said.body())
				.update();
	}

	private JsonNode read(byte[] sent) {
		try {
			return json.readTree(sent);
		}
		catch (JacksonException cannot) {
			return null;
		}
	}

	private Correction typedFrom(JsonNode sent) {
		try {
			return json.treeToValue(sent, Correction.class);
		}
		catch (JacksonException cannot) {
			/* A field of the right NAME carrying the wrong SORT - `placeId: "Beograd"` - which the
			   tree held and the record cannot. */
			return null;
		}
	}

	private static boolean nothingWasNamed(Correction typed) {
		return typed.firstName() == null && typed.lastName() == null && typed.fatherName() == null
				&& typed.gender() == null && typed.birthDate() == null && typed.idNumber() == null
				&& typed.email() == null && typed.address() == null && typed.phone() == null
				&& typed.placeId() == null && typed.city() == null && typed.country() == null
				&& typed.shirtSize() == null && typed.viberCommunity() == null;
	}

	private static String strippedOrNull(String value) {
		return value == null ? null : value.strip();
	}

	private static ResponseEntity<?> notComplete(List<String> which) {
		return ResponseEntity.badRequest()
				.body(new MeWriteApi.NotComplete(MeWriteApi.THE_FORM_IS_NOT_COMPLETE, which));
	}

	private static ResponseEntity<?> conflict(String reason) {
		return ResponseEntity.status(HttpStatus.CONFLICT).body(new MeWriteApi.Refused(reason));
	}
}
