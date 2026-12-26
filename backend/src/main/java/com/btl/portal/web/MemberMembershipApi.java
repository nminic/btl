package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.balance.ReversingAMembership;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.membership.Basis;
import com.btl.portal.domain.membership.WhatAMembershipChangeSays;
import com.btl.portal.domain.pricing.Currency;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.Optional;
import java.util.Set;

/**
 * A SEASON CANCELLED, ITS BASIS CHANGED, OR AN EXEMPTION GRANTED, FROM THE MEMBER'S ROW IN THE
 * MODERATION OF THE MEMBERS.
 *
 * <p><b>The owner, 18.10.2026</b> (PDL P8, the section „Osnov članstva ima jedan dom”): „Osnov se
 * menja i uplata stornira opcijama na redu člana u moderaciji članova, ne posebnim ekranom.” And,
 * each chosen with the recommendation unless said otherwise:
 *
 * <ul>
 * <li>„Promene osnova na redu člana idu u oba smera. Oslobođenje se može povući (storno) i preko njega
 * se može upisati uplata; aktivacija iz balansa se može stornirati, uz protivstavku u knjizi.”
 * <li>„Iz aktivacije iz balansa se na redu ne prelazi direktno u uplatu ni u oslobođenje: storno
 * (balans se vraća protivstavkom), pa nova radnja.”
 * <li>„Kad se osnov promeni iz „uplata” ili se uplata stornira, zapis o uplati se BRIŠE.” (chosen
 * between the outcomes put to him, against the recommendation) <b>OVERTURNED FOR THE STORNO on
 * 19.12.2026</b> (below); the change of basis still deletes it.
 * <li>„Storno: ... posle potvrde se brišu zapis o uplati i zapis o članstvu za tu sezonu, uz trag ko i
 * kada; članski broj ostaje rezervisan (14.09.2026); rezultati koje je član već imao ostaju na
 * profilu.” Since 19.12.2026 the membership goes and the payment stays (below).
 * </ul>
 *
 * <p><b>The owner, 19.12.2026</b> (PDL, „Ekran „Takmičari” u administraciji”), each chosen with the
 * recommendation:
 *
 * <ul>
 * <li>„Storno ne briše uplatu: zapis ostaje sa iznosom, označen kao storniran, uz razlog, ko i kad”.
 * <li>„Deaktiviranje članstva ima četiri razloga: Stornirana uplata i Greška u evidenciji poništavaju
 * uplatu (zapis ostaje, označen); Odustajanje: članstvo prestaje, uplata ostaje zabeležena, bez povraćaja;
 * Drugi razlog: obavezno obrazloženje. Uz svaki napomena po želji.”
 * <li>„Ponovno aktiviranje posle odustajanja koristi postojeću uplatu iste sezone kao osnov, bez nove
 * finansijske transakcije.” ({@code POST} with the basis {@code payment})
 * <li>„Članstvo i uplate menja svako ko ima pravo nad Članovima ili pravo nad Uplatama”.
 * </ul>
 *
 * <p>And of 18.10.2026, still standing:
 *
 * <ul>
 * <li>„Knjiga balansa pri stornu i pri promeni „uplata” u oslobođenje: protivstavka.”
 * <li>„Trag storna i promene osnova živi u posebnom zapisu koji se ne menja, BEZ iznosa.”
 * <li>„Upis uplate, promena osnova i storno stižu članu kao poruka u portalskom sandučetu, sa sezonom
 * i novim stanjem, bez mejla.” <b>OVERTURNED FOR THE STORNO on 19.12.2026</b>, the owner's own words: „Bez
 * poruke za storno bilo kome”, for all four reasons and for the old screens, and a reactivation sends none
 * either; the payment and the change of basis still tell him.
 * <li>„Obećan popust iz balansa za storniranu sezonu se briše”.
 * <li>„Nagrada preporučiocu ostaje kad se članstvo preporučenog stornira; preporučilac se ne
 * obaveštava”.
 * <li>„Oslobođenje ostaje izbor na redu člana.” (the decision on recording a payment on the row,
 * 18.10.2026), and the words of the message it sends, approved by the owner that day („Može ovako”):
 * „Oslobođeni ste članarine” / „Za sezonu {sezona} oslobođeni ste plaćanja članarine i član ste
 * lige.”
 * </ul>
 *
 * <p><b>THREE ROUTES ON ONE ADDRESS</b>: {@code DELETE} cancels a season (the owner's „storno”),
 * {@code PUT} changes the basis of the season on sale, and {@code POST} grants a season free of the fee
 * to a member who holds none of it, since 20.10.2026; which season {@code DELETE} and {@code POST} act
 * on is the request's, since the change of the branch {@code b-clanstvo-po-sezoni} (below). The two changes there are are the two the owner named,
 * {@code payment} to {@code feeExempt} and back; anything else is {@link #THIS_CHANGE_IS_NOT_OFFERED},
 * a balance included by his decision above, and a balance is never the basis a change leads to („balans
 * se ne bira ručno kao osnov”). The one basis {@code POST} writes is the exemption, for the same
 * reason and because a payment on a row that holds none is {@link PaymentApi}'s.
 *
 * <p><b>THE SEASON OF A GRANT AND OF A CANCELLATION IS THE REQUEST'S; THE SEASON OF A CHANGE IS THE
 * CLOCK'S.</b> The owner, 22.10.2026 (PDL, „Red na ekranu članova ima pet kolona”): the column „Sezone”
 * lists every season „i da dodam ili oduzmem neku štikliranu unazad i na taj način promenim nečije
 * članstvo, iako je nebitno po zamrznute tabele i rang liste”, and, chosen with the recommendation,
 * „Štikliranje sezone unazad upisuje oslobođenje (ime i vreme odluke); odštikliranje je storno te
 * sezone.” A box sends {@code POST} (the exemption) or {@code DELETE} (the cancellation), so those two
 * carry the {@code season} the box is of, and a request without one is incomplete: a default would be a
 * second source of the one value, the clock, which is exactly what made a box of 2027 change 2028 until
 * this change (the coordinator's addition of 22.10.2026, „Ruta danas ne prima sezonu nego je čita sa
 * sata”). {@code PUT} is not a box: „Promeni osnov u oslobođenje” stands beside the season on sale only,
 * so its season stays {@link SeasonClock#seasonBeingPaidFor}, read once, and feeds the rows, the book,
 * the trail, the message and the booking itself
 * ({@link BookingAPayment#book(PaymentApi.Confirm, String, WhoIsAsking.Member, int)}).
 *
 * <p><b>WHICH SEASONS A BOX MAY NAME ({@link #whyNot})</b>: the season on sale, and a season of the league
 * that has FROZEN, by the row of {@code season_frozen} and never by the clock (ADL 08.11.2026), read under
 * the lock of the freeze each road takes first. Nothing before {@link SeasonClock#FIRST_SEASON} and nothing
 * after the season on sale is a season the column lists (PDL [IZVEDENO] „Sezone nude samo sezone lige (od
 * 2027)”), so either is {@link #THE_SEASON_IS_NOT_OFFERED} with a 400, the shape of
 * {@code LeagueWriteApi.THE_SEASON_IS_NOT_THIS_ONE_OR_THE_NEXT}. <b>A season in between that has not
 * frozen</b>, the season being run from 15 October to its freeze, is refused with the same reason and a
 * 409, the shape of {@code LeagueWriteApi.THE_SEASON_IS_FROZEN}, because it is a state of the clock and
 * not of the form. That is the answer this route gave that box before it took a season, kept and NOT
 * decided: PDL P8, 18.10.2026, „Tekuća sezona se posle 14.10. na redu člana ne dira (ni upis uplate, ni
 * promena osnova, ni storno)”, stands against „unazad” of 22.10.2026 for exactly that box, and the two
 * were put to the coordinator with both sentences rather than settled here.
 *
 * <p><b>WHAT A SEASON THAT IS NOT ON SALE DOES NOT MOVE.</b> His team and his pair: a cancellation of the
 * season on sale after it began takes him out at once (PDL 05.11.2026, „bez članarine za sezonu nema tima
 * ni para te sezone”), but the teams he stands in are the running season's and a frozen season's are its
 * snapshot („Ništa iz zamrznute sezone se ne sklanja”, 03.10.2026), so a cancellation of any other season
 * asks {@link ASeasonBegins} nothing. And the ducats of a frozen season, by the owner's decision of
 * 23.11.2026, chosen with the recommendation: „Storno ili oslobođenje već zamrznute sezone u koloni Sezone
 * ne dira dukate te sezone”. That holds without a branch here: the reconciliation after the commit runs
 * for every cancellation, and {@link AwardingDucats} touches no ducat of a month or a season whose season
 * has its row of {@code season_frozen}.
 *
 * <p><b>THE REQUEST SAYS WHAT THE SCREEN SHOWED, AND THE ROUTE ACTS ONLY ON THAT.</b> A grant is sent
 * from a row that showed no basis, so a season that stands on one by then is refused the same way, and
 * a season already free of the fee is the second press, answered as done. PDL P8, recorded
 * as a derivation and told to the owner, who may object: „Zahtev za storno ili promenu nosi osnov koji
 * je ekran pokazao; ako se razlikuje od stanja u bazi, odbija se uz rečenicu (409), a ako nema ničega
 * za storno, odgovor je uspeh bez upisa.” So a season standing on another basis than the one sent is
 * refused with {@link #THE_BASIS_HAS_CHANGED}, and a season with nothing to cancel is answered as done
 * and writes nothing. <b>My reasoning, beyond that sentence:</b> a change whose basis the season
 * already stands on is answered as done and writes nothing too, which is the harmless repeat
 * {@code RecordingAPayment} and {@link MembershipWriteApi} keep for a second press; read literally,
 * the sentence would refuse it, since the screen sent the basis it saw before the first press
 * landed. The cost, written down rather than found: a
 * cancellation, a new payment on the same basis by somebody else, and then a stale second press would
 * cancel the new payment, because a basis is all a request can name.
 *
 * <p><b>WHO MAY</b>: „Ko sme: superadmin i moderator sa pravom nad članovima, uz trag ko i kada” (18.10.2026),
 * widened on 19.12.2026 to „svako ko ima pravo nad Članovima ili pravo nad Uplatama”: either
 * {@link CompetitorApi#OVER_THE_MEMBERS} or {@link RosterApi#PAYMENTS}; anybody else signed in is answered 404
 * (ADL A8). On his own row as well („Moderator i superadmin smeju da rade na sopstvenom
 * redu, uz trag koji ih imenuje”), so nothing compares the account with the member.
 *
 * <p><b>THE MEMBER'S ROW IS LOCKED FIRST</b>, {@code for update}, before anything is read, and that is
 * not only the reason {@link PaymentApi} takes it. {@link BalanceBook#reversed} reads the book and writes
 * from what it read, so two cancellations at one instant would both give the balance back; held here,
 * the second waits, finds the season gone, and is the harmless repeat.
 * {@code MemberMembershipTwiceAtOneInstantTest} measures it.
 *
 * <p><b>WHAT A CANCELLATION LEAVES</b>: the member's number (14.09.2026), his results (they stop
 * counting in that season and come back with a new membership, PDL P8, „Storno jedine sezone:
 * rezultati se ne brišu”), and the referrer's reward. Whether he is active afterwards is what the rows that remain say:
 * „aktivan je onaj ko ima zapis za tekuću sezonu, a u prelaznom roku i onaj ko ga ima za narednu” (PDL
 * P8, 13.09.2026). A member cancelled for next season who holds the running one stays active. Nothing is
 * written for it (the column went in V86): whether he is active is {@link AMemberIsActive}, asked of the
 * rows themselves, so the cancellation makes him inactive by taking the row away.
 *
 * <p><b>THE FOUR REASONS (19.12.2026)</b>: every reason takes the membership row away and writes the trail
 * with its reason and note (V121). „Stornirana uplata” and „Greška u evidenciji” also mark the payment
 * cancelled, give back what the season held against the balance and hand its line of a bank statement back
 * to the lines that wait; „Stornirana uplata”, and „Drugi razlog” with the payment undone, give back only what the
 * season took off the balance and leave the surplus it credited there, „Storno plaćene članarine stornira samo iznos
 * knjižen kao članarina; višak knjižen u balans ostaje” and „„Drugi razlog” uz „Da, poništava se”: višak ostaje, kao
 * kod „Stornirane uplate”” (owner, 20.12.2026), and the trail of such a cancellation of a payment remembers how far
 * his book had come (V126); „Odustajanje” leaves the payment and the book as they were, and the payment that
 * stands is what a reactivation stands on. „Drugi razlog” does either, as the administrator chooses: „Uz
 * „Drugi razlog” administrator pri deaktiviranju bira i da li se uplata poništava” (owner, 19.12.2026, chosen
 * between the outcomes put to him), and the choice is {@link Cancelling#undoesThePayment}, asked only of a
 * season on a payment. A season on a balance has two reasons: „Član aktiviran iz balansa ima samo dva razloga
 * deaktiviranja, „Stornirana uplata” i „Greška u evidenciji”, i oba vraćaju balans” (owner, 19.12.2026). What
 * the team, the pair and the ducats do is the same for all four: he is no member of that season. <b>Nothing is
 * said to him</b> („Bez poruke za storno bilo kome”, 19.12.2026). And the beginners' category comes back for
 * „Greška u evidenciji” alone, and silently: „Početnička kategorija se vraća samo kad je članstvo upisano
 * greškom” (owner, 19.12.2026); that is {@link BestOfficialSeason}'s to answer, off the trail this writes.
 */
@RestController
class MemberMembershipApi {

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** A word for a basis that the schema does not hold. */
	static final String THE_BASIS_IS_NOT_KNOWN = "theBasisIsNotKnown";

	/**
	 * A change the owner did not give the row: anything but {@code payment} to {@code feeExempt} and
	 * back, so from a balance and to a balance as well (PDL P8, 18.10.2026, „Iz aktivacije iz balansa se
	 * na redu ne prelazi direktno u uplatu ni u oslobođenje”).
	 */
	static final String THIS_CHANGE_IS_NOT_OFFERED = "thisChangeIsNotOffered";

	/** The season stands on another basis than the one the screen showed, so nothing is done. */
	static final String THE_BASIS_HAS_CHANGED = "theBasisHasChanged";

	/**
	 * A season a box of the column „Sezone” may not name: before the league or after the season on sale
	 * (400), or one in between that has not frozen (409). See the class note.
	 */
	static final String THE_SEASON_IS_NOT_OFFERED = "theSeasonIsNotOffered";

	/** A word for a reason of a deactivation that is not one of the four. */
	static final String THE_REASON_IS_NOT_KNOWN = "theReasonIsNotKnown";

	/**
	 * A reason the season's basis does not take: „Stornirana uplata” names money paid, so it is no reason to
	 * deactivate an exemption; and a season on a balance is not left by withdrawal or another reason (the class
	 * note, „The four reasons”).
	 */
	static final String THE_REASON_IS_NOT_OFFERED = "theReasonIsNotOffered";

	/** „Drugi razlog: obavezno obrazloženje” (owner, 19.12.2026): the reason other with no note. */
	static final String THE_REASON_IS_NOT_EXPLAINED = "theReasonIsNotExplained";

	/** A note longer than {@link #A_NOTE_AT_MOST} characters. */
	static final String THE_NOTE_IS_TOO_LONG = "theNoteIsTooLong";

	/** How long a note of a deactivation may be. */
	static final int A_NOTE_AT_MOST = 500;

	/** The four reasons of a deactivation (owner, 19.12.2026), as the trail writes them (V121). */
	static final String PAYMENT_REVERSED = "paymentReversed";

	static final String RECORDING_ERROR = "recordingError";

	static final String WITHDRAWAL = "withdrawal";

	static final String OTHER = "other";

	/** The two of the four that undo the payment: „Stornirana uplata i Greška u evidenciji poništavaju uplatu”. */
	private static final Set<String> UNDOING = Set.of(PAYMENT_REVERSED, RECORDING_ERROR);

	private static final Set<String> REASONS = Set.of(PAYMENT_REVERSED, RECORDING_ERROR, WITHDRAWAL, OTHER);

	/** The two changes there are, as „from to". */
	private static final Set<String> OFFERED = Set.of(
			Basis.PAYMENT.word() + " " + Basis.FEE_EXEMPT.word(),
			Basis.FEE_EXEMPT.word() + " " + Basis.PAYMENT.word());

	private final JdbcClient db;

	private final DucatsFollowTheResults ducats;

	private final Clock clock;

	private final TransactionTemplate inOneTransaction;

	private final BalanceBook book;

	private final BookingAPayment booking;

	private final GrantingASeason granting;

	private final CurrencyOfMember currencyOf;

	private final MemberOfAccount memberOfAccount;

	private final ABeginnersCategoryAMembershipMoves category;

	private final ASeasonBegins teamsAndPairs;

	private final AnActivationConfirmsTheAddress confirming;

	MemberMembershipApi(JdbcClient db, Clock clock, TransactionTemplate inOneTransaction, BalanceBook book,
			BookingAPayment booking, GrantingASeason granting, CurrencyOfMember currencyOf,
			MemberOfAccount memberOfAccount, ABeginnersCategoryAMembershipMoves category,
			ASeasonBegins teamsAndPairs, DucatsFollowTheResults ducats, AnActivationConfirmsTheAddress confirming) {
		this.db = db;
		this.confirming = confirming;
		this.ducats = ducats;
		this.clock = clock;
		this.inOneTransaction = inOneTransaction;
		this.book = book;
		this.booking = booking;
		this.granting = granting;
		this.currencyOf = currencyOf;
		this.memberOfAccount = memberOfAccount;
		this.category = category;
		this.teamsAndPairs = teamsAndPairs;
	}

	/**
	 * @param basis            the basis the screen showed for the season, which is the one cancelled
	 * @param season           the season of the box that was cleared
	 * @param reason           one of the four reasons of a deactivation
	 * @param note             the note, optional except for {@link #OTHER}
	 * @param undoesThePayment for {@link #OTHER} of a season on a payment, and asked of nothing else: whether
	 *                         the payment is undone as „Stornirana uplata” undoes it; a request of that reason
	 *                         and basis without it is incomplete, so no default decides money for the screen
	 */
	record Cancelling(String basis, Integer season, String reason, String note, Boolean undoesThePayment) {
	}

	/**
	 * @param from     the basis the screen showed
	 * @param to       the basis the season is to stand on
	 * @param received for a payment only: what arrived, in his money, refused as the payments screen
	 *                 refuses it ({@link PaymentApi#whatIsWrongWith})
	 * @param method   for a payment only: how it arrived, one of {@link PaymentApi#METHODS}
	 */
	record Changing(String from, String to, BigDecimal received, String method) {
	}

	/**
	 * @param basis  the basis the season is to stand on: {@code feeExempt}, or {@code payment} for the
	 *               reactivation on the payment of the season that stands
	 * @param season the season of the box that was ticked
	 */
	record Granting(String basis, Integer season) {
	}

	/**
	 * What the season stands on now, and which season it is.
	 *
	 * @param basis {@code null} once it is cancelled
	 */
	record Changed(int season, String basis) {
	}

	record Refused(String reason) {
	}

	/**
	 * WHAT THE WINDOW OF A DEACTIVATION SAYS BEFORE IT IS CONFIRMED, about the payment a season stands on: „Prozor pre
	 * potvrde pokazuje oba iznosa (primer R4: „Članstvo za 2027. se gasi. Od uplate od 6.000 RSD stornira se samo
	 * članarina od 4.800 RSD. Kredit od 1.200 RSD ostaje evidentiran. Trenutni balans se ne menja.”)” (owner,
	 * 20.12.2026). The first three amounts are in the money of the payment; all of them are null for a season that
	 * does not stand on a payment.
	 *
	 * @param received     what arrived: „uplata od 6.000 RSD”
	 * @param asMembership what of it was booked as the membership: „članarina od 4.800 RSD”
	 * @param credit       what of it went onto the balance as a surplus: „kredit od 1.200 RSD”, nought when nothing did
	 * @param takenBack    what „Greška u evidenciji” would take off the balance now, in {@code takenBackCurrency}:
	 *                     „Kredit od 1.200 RSD se poništava; sa balansa se skida 700 RSD, koliko je od njega ostalo”
	 *                     (owner, 20.12.2026), nought when nothing would come off
	 * @param creditToday  {@code credit} in {@code takenBackCurrency}, translated as the book translates it. A member
	 *                     who changed country since he paid has the two in different money, and only an amount in one
	 *                     money says whether all of the credit comes off
	 */
	record ThePaymentOfTheSeason(int season, String basis, BigDecimal received, BigDecimal asMembership,
			BigDecimal credit, String currency, BigDecimal takenBack, String takenBackCurrency, BigDecimal creditToday) {
	}

	/** What the season holds, read under the lock. */
	private record Held(String basis, Long paymentId) {
	}

	@PostMapping("/api/members/{memberNumber}/membership")
	@RightIsNeeded({CompetitorApi.OVER_THE_MEMBERS, RosterApi.PAYMENTS})
	ResponseEntity<?> grant(@PathVariable String memberNumber, @RequestBody Granting typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		ResponseEntity<?> answer = confirming.withItsLetters(inOneTransaction,
				committing -> grantingTheExemption(memberNumber, typed, asking));

		/* A REACTIVATION GIVES HIS DUCATS OF THE SEASON BACK, after the commit and for the reason a cancellation
		   takes them (below): the season stands again. An exemption granted asks nothing here, as before. */
		if (answer.getStatusCode().is2xxSuccessful() && Basis.PAYMENT.word().equals(typed.basis())) {
			followTheDucatsOf(memberNumber);
		}

		return answer;
	}

	private void followTheDucatsOf(String memberNumber) {
		db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).optional().ifPresent(ducats::follow);
	}

	/**
	 * THE PAYMENT ONE SEASON STANDS ON, SPLIT INTO WHAT WAS BOOKED AS THE MEMBERSHIP AND THE SURPLUS: what the window of
	 * a deactivation shows before it is confirmed (see {@link ThePaymentOfTheSeason}). Read off the payment row and not
	 * off the book, because the row is this payment and no other: the surplus is what arrived over what the price list
	 * expected, „visak ulazi u balans kao kredit” (owner, 27.09.2026, PDL 19), which is the line `BookingAPayment`
	 * writes, while the season's lines in the book may still hold the credit of an earlier payment of the same season
	 * that „Stornirana uplata” left standing. The same rights as the cancellation it comes before.
	 */
	@GetMapping("/api/members/{memberNumber}/membership")
	@RightIsNeeded({CompetitorApi.OVER_THE_MEMBERS, RosterApi.PAYMENTS})
	ResponseEntity<?> payment(@PathVariable String memberNumber,
			@RequestParam(name = "season", required = false) String season) {

		Optional<Long> member = db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).optional();

		if (member.isEmpty()) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		if (season == null || !season.matches("[0-9]{4}")) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		int asked = Integer.parseInt(season);
		Optional<Held> held = heldIn(member.get(), asked);

		if (held.isEmpty() || held.get().paymentId() == null) {
			return ResponseEntity.ok(new ThePaymentOfTheSeason(asked, held.map(Held::basis).orElse(null), null, null,
					null, null, null, null, null));
		}

		/* WHAT „GREŠKA U EVIDENCIJI” WOULD TAKE OFF THE BALANCE, asked of the very function its cancellation writes the
		   line from (`BalanceBook.whatAReversalWouldWrite`): „Iznos koji se skida računa ista funkcija kojom ga ruta
		   skida” (owner, 20.12.2026). A line that gives something back takes nothing off. */
		Currency today = currencyOf.of(member.get());
		BigDecimal takenBack = book.whatAReversalWouldWrite(member.get(), asked, today)
				.map(ReversingAMembership.Reversal::amount)
				.filter(amount -> amount.signum() < 0)
				.map(BigDecimal::negate)
				.orElse(BigDecimal.ZERO);

		return ResponseEntity.ok(thePaymentOf(held.get().paymentId(), (received, credit, currency) ->
				new ThePaymentOfTheSeason(asked, held.get().basis(), received, received.subtract(credit), credit,
						currency, takenBack, today.name(),
						Balance.translated(new Balance.Money(credit, Currency.valueOf(currency)), today).amount())));
	}

	private interface ASplit<T> {
		T of(BigDecimal received, BigDecimal credit, String currency);
	}

	/**
	 * ONE PAYMENT SPLIT INTO WHAT ARRIVED AND THE SURPLUS IT CREDITED, read off its row: the surplus is what arrived
	 * over what the price list expected, „visak ulazi u balans kao kredit” (owner, 27.09.2026, PDL 19), which is the
	 * line `BookingAPayment` writes. Read by the window's route and by the cancellation, which keeps the line of a
	 * bank statement bound to a payment whose surplus stays ({@link #cancelled}), so the two cannot disagree about
	 * whether there was one.
	 */
	private <T> T thePaymentOf(long payment, ASplit<T> split) {
		/* WHAT ARRIVED IS `received`, and where the schema lets it be empty (V42, `received is null or received > 0`)
		   it is what was expected, which is what V42 wrote into every row it found. */
		return db.sql("select coalesce(received, amount + fee), amount + fee, currency from payment where id = ?")
				.param(payment)
				.query((row, i) -> {
					BigDecimal received = row.getBigDecimal(1);

					return split.of(received, received.subtract(row.getBigDecimal(2)).max(BigDecimal.ZERO),
							row.getString(3));
				})
				.single();
	}

	@DeleteMapping("/api/members/{memberNumber}/membership")
	@RightIsNeeded({CompetitorApi.OVER_THE_MEMBERS, RosterApi.PAYMENTS})
	ResponseEntity<?> cancel(@PathVariable String memberNumber, @RequestBody Cancelling typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		ResponseEntity<?> answer = inOneTransaction.execute(committing -> cancelling(memberNumber, typed, asking));

		/* AND HIS DUCATS ONCE THE CANCELLATION HAS COMMITTED; what it takes away is never told (PDL,
		   08.11.2026), and what it writes is told by {@link AwardingDucats} by the rule of 12.11.2026. Derived by the coordinator (ADL,
		   08.11.2026), from „u godini u kojoj nije bio član dobija samo trajne dukate” and „Stornirana uplata:
		   … član postaje neaktivan za tu sezonu”: „Storno je zato okidač usklađivanja.” After the commit and
		   never inside it, because this route holds his row `for update` and a reconciliation from inside
		   would wait on it without end. A cancellation that wrote nothing is reconciled all the same, which
		   changes nothing; a number nobody holds finds nobody. */
		if (answer.getStatusCode().is2xxSuccessful()) {
			followTheDucatsOf(memberNumber);
		}

		return answer;
	}

	@PutMapping("/api/members/{memberNumber}/membership")
	@RightIsNeeded({CompetitorApi.OVER_THE_MEMBERS, RosterApi.PAYMENTS})
	ResponseEntity<?> change(@PathVariable String memberNumber, @RequestBody Changing typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		return confirming.withItsLetters(inOneTransaction, committing -> changing(memberNumber, typed, asking));
	}

	/**
	 * <p><b>THE ORDER OF THE REFUSALS</b>, as {@link CompetitorWriteApi} keeps it: a number nobody has is answered
	 * first, then what the request says, then what the season holds.
	 */
	private ResponseEntity<?> cancelling(String memberNumber, Cancelling typed, WhoIsAsking.Member asking) {
		/* THE JOB OF 1 JANUARY IS NOT RUNNING WHILE THIS CANCELLATION IS, AND THE OTHER WAY ROUND: the lock
		   comes before the row of the member, in the order the job takes them in. */
		teamsAndPairs.holdingTheFreezeStill();

		/* AND THE OTHER HALF OF HIS PAIR AND HIS TEAM, with him and in the order of the keys, because a season that has
		   begun takes him out of both and tells the other half and the next leader (`ASeasonBegins.cancelled`, below). */
		teamsAndPairs.holdHimAndEverybodyWhoMayBeTold(memberNumber, typed.season());

		Optional<Long> member = locked(memberNumber);

		if (member.isEmpty()) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		if (typed.basis() == null || typed.basis().isBlank() || typed.season() == null
				|| typed.reason() == null || typed.reason().isBlank()) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		if (!known(typed.basis())) {
			return no(HttpStatus.BAD_REQUEST, THE_BASIS_IS_NOT_KNOWN);
		}

		if (!REASONS.contains(typed.reason())) {
			return no(HttpStatus.BAD_REQUEST, THE_REASON_IS_NOT_KNOWN);
		}

		if (!offered(typed.reason(), typed.basis())) {
			return no(HttpStatus.BAD_REQUEST, THE_REASON_IS_NOT_OFFERED);
		}

		String note = typed.note() == null || typed.note().isBlank() ? null : typed.note().strip();

		if (OTHER.equals(typed.reason()) && note == null) {
			return no(HttpStatus.BAD_REQUEST, THE_REASON_IS_NOT_EXPLAINED);
		}

		/* „DRUGI RAZLOG” OF A PAYMENT SAYS WHETHER THE PAYMENT IS UNDONE, and only it: the administrator chooses
		   (owner, 19.12.2026), so a request that does not say is not complete. */
		boolean asksAboutThePayment = OTHER.equals(typed.reason()) && Basis.PAYMENT.word().equals(typed.basis());

		if (asksAboutThePayment && typed.undoesThePayment() == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		if (note != null && note.length() > A_NOTE_AT_MOST) {
			return no(HttpStatus.BAD_REQUEST, THE_NOTE_IS_TOO_LONG);
		}

		ZonedDateTime now = ZonedDateTime.now(clock);
		int onSale = SeasonClock.seasonBeingPaidFor(now);
		int season = typed.season();
		Optional<ResponseEntity<?>> notOffered = whyNot(season, onSale);

		if (notOffered.isPresent()) {
			return notOffered.get();
		}

		Optional<Held> held = heldIn(member.get(), season);

		/* NOTHING TO CANCEL IS DONE ALREADY, and nothing is written or said. */
		if (held.isEmpty()) {
			return ResponseEntity.ok(new Changed(season, null));
		}

		if (!held.get().basis().equals(typed.basis())) {
			return no(HttpStatus.CONFLICT, THE_BASIS_HAS_CHANGED);
		}

		String name = memberOfAccount.nameOf(asking.account());

		/* NOTHING IS ASKED ABOUT THE BEGINNERS' CATEGORY HERE, ON PURPOSE. „Početnička kategorija se vraća samo kad
		   je članstvo upisano greškom ... bez poruke” (owner, 19.12.2026): the season keeps counting toward it after
		   „Stornirana uplata”, „Odustajanje” and „Drugi razlog”, and after „Greška u evidenciji” it stops counting
		   and nobody is told. Which seasons count is {@link BestOfficialSeason}'s, read off the trail written
		   below; this route tells nothing either way. */

		/* WHO ADMINISTERS HIS TEAMS IS ASKED FIRST, before the rows go: he stands in a team
		   while he holds the season (`AMemberIsActive`), so read after the row went he would already be
		   missing and the member who takes his seat would not be told. */
		boolean ofTheSeasonOnSale = season == onSale;
		ASeasonBegins.Before seated = ofTheSeasonOnSale ? teamsAndPairs.before(member.get(), season, now) : null;

		/* WHETHER THE PAYMENT IS UNDONE, AND WHETHER ITS SURPLUS STAYS. The payment stays, by the owner's decision of
		   19.12.2026, „Storno ne briše uplatu: zapis ostaje sa iznosom, označen kao storniran, uz razlog, ko i kad”.
		   Two of the four reasons undo it, „Stornirana uplata i Greška u evidenciji poništavaju uplatu (zapis ostaje,
		   označen)”; „Odustajanje” leaves it as it was, „Odustajanje: članstvo prestaje, uplata ostaje zabeležena, bez
		   povraćaja”, and it is the payment a reactivation stands on; and „Drugi razlog” does what the administrator
		   chose, „da” being exactly „Stornirana uplata”.

		   OF THE ONES THAT UNDO IT, ONLY „GREŠKA U EVIDENCIJI” TAKES THE SURPLUS BACK. The owner, 20.12.2026: „Storno
		   plaćene članarine stornira samo iznos knjižen kao članarina; višak knjižen u balans ostaje”, and „„Drugi
		   razlog” uz „Da, poništava se”: višak ostaje, kao kod „Stornirane uplate”.” The counter-entry of the surplus of
		   18.10.2026 stays for „Greška u evidenciji” and for the change of a payment into an exemption. */
		boolean undoes = UNDOING.contains(typed.reason())
				|| (asksAboutThePayment && typed.undoesThePayment());
		/* „GREŠKA U EVIDENCIJI” OVER AN EXEMPTION TOUCHES NO BOOK AND WRITES NO THRESHOLD: „[IZVEDENO 20.12.2026 iz 1a(a) i
		   1g, ispravka visokog nalaza petog kruga PR-a 936] „Greška u evidenciji” nad oslobođenjem ne dira knjigu balansa
		   i ne piše prag, jer oslobođenje ne drži nijedan dinar; višak uplate iste sezone koja i dalje stoji ostaje na
		   balansu, a stavka izvoda te uplate se oslobađa tek „Greškom” nad samom uplatom, po 1g.” The exemption may have
		   been granted after a „Odustajanje” that left the payment of the season standing with its surplus on the book,
		   and that surplus is the payment's, not the exemption's: the reading of the season would take it off, and the
		   threshold written here would hide it from the error over the payment. */
		boolean itHeldNothing = Basis.FEE_EXEMPT.word().equals(held.get().basis());
		boolean takesTheBookBack = undoes && !itHeldNothing;
		boolean theCreditStays = takesTheBookBack && !RECORDING_ERROR.equals(typed.reason());

		/* „GREŠKA U EVIDENCIJI” ALWAYS FREES THE LINE THE SURPLUS CAME FROM, read before the reversal closes the
		   season's lines: „„Greška u evidenciji” uvek oslobađa stavku izvoda, i kad je pogrešni član kredit potrošio ceo
		   ili delimično: pravi član uvek može da dobije članarinu i svoj višak iz te stavke” (owner, 20.12.2026, PDL
		   „1g”). Written on the trail below, because a credit spent whole writes no reversal to carry it (V126). */
		Long freedLine = RECORDING_ERROR.equals(typed.reason()) && Basis.PAYMENT.word().equals(held.get().basis())
				? book.theLineOfTheSurplusHeld(member.get(), season)
				: null;

		/* WHAT THE SEASON HELD AGAINST THE BALANCE COMES BACK OFF IT, by a line of its own, under the lock taken above
		   (see `BalanceBook.reversed`), and only where the reason undoes what was booked: „bez povraćaja” of a
		   withdrawal gives nothing back, and a reactivation on the same payment then books nothing either. An
		   exemption held nothing, and nothing is written for it. Where the surplus stays, only what the season took
		   comes back.

		   BEFORE THE TRAIL, because the trail of a cancellation that leaves the credit remembers how far the book has
		   come (below), and the line given back here is part of the book it has come to. */
		if (theCreditStays) {
			book.reversedLeavingTheCredit(member.get(), season, currencyOf.of(member.get()), asking.account(), name);
		} else if (takesTheBookBack) {
			book.reversed(member.get(), season, currencyOf.of(member.get()), true, asking.account(), name);
		}

		/* THE TRAIL BEFORE THE PAYMENT IS MARKED, because a cancelled payment names it (V121). And EVERY cancellation that
		   undoes what was booked ends the pass, so it remembers the last line of his book, taken after the reversal
		   above, whatever that took off: „Granica u tragu storna: zapis storna pamti dokle je knjiga balansa stigla, pa
		   kasniji storno iste sezone (npr. „Greška u evidenciji” nove uplate) ne skida višak koji je raniji storno
		   ostavio” (owner, 20.12.2026, V126). ONE threshold for every act that ends a pass, read by every reading of the
		   season (`ReversingAMembership.whatTheSeasonHolds`): an error over a credit spent whole writes no reversal, and
		   without the threshold the next error of the season freed the old line again (review of PR 936, round five).
		   A withdrawal leaves the payment standing, and a reactivation on it is the same pass, so it writes none. */
		Long bookReached = takesTheBookBack ? book.lastLineOf(member.get()).orElse(null) : null;
		long change = trail(member.get(), season, "cancelled", held.get().basis(), null, typed.reason(), note,
				bookReached, freedLine, asking.account(), name);

		/* THE MEMBERSHIP OF THE SEASON GOES, whatever the reason: he is not a member of it any more. */
		db.sql("delete from membership where competitor_id = ? and season = ?").params(member.get(), season).update();

		if (undoes && held.get().paymentId() != null) {
			cancelled(held.get().paymentId(), change, theCreditStays
					&& thePaymentOf(held.get().paymentId(), (received, credit, currency) -> credit.signum() > 0));
		}

		/* AND A SEASON THAT HAS BEGUN TAKES HIM OUT OF HIS TEAM AND HIS PAIR AT ONCE, PDL 05.11.2026, „Storno
		   sezone posle 1. januara u 16h izbacuje člana iz tima i para odmah": „Jedno pravilo: bez članarine
		   za sezonu nema tima ni para te sezone." The seats before are the ones read above, before the rows
		   went. Only for the season on sale: no other season is the one his teams stand in (the class note,
		   „What a season that is not on sale does not move"). */
		if (ofTheSeasonOnSale) {
			teamsAndPairs.cancelled(member.get(), season, now, seated);
		}

		/* AND THE PROMISE OF THAT SEASON IS GONE, so his next look at „Moja članarina" mints a new
		   code against the book as it now stands. */
		book.forgetThePromise(member.get(), season);

		/* AND NOTHING IS SAID TO HIM, whatever the reason and from whichever screen. The owner, 19.12.2026, in his
		   words: „Bez poruke za storno bilo kome”. */

		return ResponseEntity.ok(new Changed(season, null));
	}

	/**
	 * AN EXEMPTION GRANTED TO A MEMBER WHO HOLDS NOTHING OF THE SEASON THE BOX NAMES, by the statements the payments screen
	 * grants one with ({@link GrantingASeason}): the row free of the fee with the trail of who and when,
	 * because the act forgives money (PDL P8, 03.10.2026, „Trag (ko je odobrio i kada) ide uz svaku
	 * radnju koja prašta novac”), nothing off his balance, because a man who owes nothing has nothing for
	 * a balance to pay ({@link BalanceBook#spentOnAMembership}), the referrer's reward, paid once
	 * („OK je da se za preporuku dobije balans čak i ako je preporučen član dobio počasnu aktivaciju”,
	 * 13.08.2026). His number is the one he has: only a member who was ever given
	 * one is on the row.
	 *
	 * <p><b>No row in {@code membership_change}</b>, for V63's own reason: that table is the trail of a
	 * cancellation and of a change of basis, and a season written where none stood is neither; the
	 * trail of this act is on the row it writes, as a payment's is on the payment.
	 *
	 * <p><b>The member is told</b> in the words approved for it, and his beginners' category is asked
	 * about before the write and after it ({@link ABeginnersCategoryAMembershipMoves}), as every route
	 * that writes a season asks it.
	 */
	private ResponseEntity<?> grantingTheExemption(String memberNumber, Granting typed, WhoIsAsking.Member asking) {
		/* THE FREEZE IS HELD STILL FIRST, before his row and before the clock ({@link ASeasonBegins#holdTheFreezeStill}). */
		ASeasonBegins.holdTheFreezeStill(db);

		Optional<Long> member = lockedForAnActivation(memberNumber);

		if (member.isEmpty()) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		if (typed.basis() == null || typed.basis().isBlank() || typed.season() == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		if (!known(typed.basis())) {
			return no(HttpStatus.BAD_REQUEST, THE_BASIS_IS_NOT_KNOWN);
		}

		boolean reactivating = Basis.PAYMENT.word().equals(typed.basis());

		if (!Basis.FEE_EXEMPT.word().equals(typed.basis()) && !reactivating) {
			return no(HttpStatus.BAD_REQUEST, THIS_CHANGE_IS_NOT_OFFERED);
		}

		int season = typed.season();
		Optional<ResponseEntity<?>> notOffered =
				whyNot(season, SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock)));

		if (notOffered.isPresent()) {
			return notOffered.get();
		}

		Optional<Held> held = heldIn(member.get(), season);

		if (held.isPresent()) {
			return held.get().basis().equals(typed.basis())
					? ResponseEntity.ok(new Changed(season, typed.basis()))
					: no(HttpStatus.CONFLICT, THE_BASIS_HAS_CHANGED);
		}

		if (reactivating) {
			return reactivated(member.get(), season, asking);
		}

		String number = db.sql("select member_number from competitor where id = ?")
				.param(member.get()).query(String.class).single();

		ABeginnersCategoryAMembershipMoves.Before before = category.before(member.get(), season);

		granting.grant(member.get(), number, season, Basis.FEE_EXEMPT.word(),
				Balance.Money.nothingIn(currencyOf.of(member.get())), true, asking.account());

		tell(member.get(), WhatAMembershipChangeSays.exemptionGranted(season, TheSexOfAMember.of(db, member.get())));
		category.tellHimIfItMoved(before);

		return ResponseEntity.status(HttpStatus.CREATED).body(new Changed(season, Basis.FEE_EXEMPT.word()));
	}

	private ResponseEntity<?> changing(String memberNumber, Changing typed, WhoIsAsking.Member asking) {

		/* NO LOCK OF THE FREEZE HERE, and that is measured and not forgotten ({@code
		   AMembershipWrittenAsTheSeasonBeginsTest#aChangeOfBasisInFlightWhenTheJobTakesItsSnapshotKeepsHim}): the
		   change deletes the row of the season and writes it again carrying the first day
		   ({@code first_activation_carried}, V82), so a snapshot sees the old row or the new one and both answer
		   the same moment. Every road that writes a NEW moment takes it ({@link ASeasonBegins#holdTheFreezeStill}). */
		Optional<Long> member = lockedForAnActivation(memberNumber);

		if (member.isEmpty()) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		if (typed.from() == null || typed.from().isBlank() || typed.to() == null || typed.to().isBlank()) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		if (!known(typed.from()) || !known(typed.to())) {
			return no(HttpStatus.BAD_REQUEST, THE_BASIS_IS_NOT_KNOWN);
		}

		if (!OFFERED.contains(typed.from() + " " + typed.to())) {
			return no(HttpStatus.BAD_REQUEST, THIS_CHANGE_IS_NOT_OFFERED);
		}

		int season = SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock));
		Optional<Held> held = heldIn(member.get(), season);

		/* THE SEASON ALREADY STANDS ON WHAT WAS ASKED FOR: the second press, answered as done. */
		if (held.isPresent() && held.get().basis().equals(typed.to())) {
			return ResponseEntity.ok(new Changed(season, typed.to()));
		}

		if (held.isEmpty() || !held.get().basis().equals(typed.from())) {
			return no(HttpStatus.CONFLICT, THE_BASIS_HAS_CHANGED);
		}

		/* NOTHING IS ASKED ABOUT THE BEGINNERS' CATEGORY HERE, ON PURPOSE. The season stands before the
		   change and after it, on either basis (a booking that refuses goes back to the savepoint and
		   leaves the exemption standing), and `BestOfficialSeason` reads no basis, so the right cannot
		   move. The row is deleted and written again on the way, and a question asked between the two
		   would tell him his category closed when nothing moved; that is why
		   `ABeginnersCategoryAMembershipMoves` is asked by the routes and not by `BookingAPayment` or
		   `GrantingASeason`. `ABeginnersCategoryAMembershipMovesTest` holds it. */

		/* THE DAY THE SEASON WAS FIRST ACTIVATED, read on the row before it goes, because the row is
		   the only place it is written and the change deletes it. Read through
		   `WhenASeasonWasActivated.of`, so a row an earlier change already wrote hands on the day IT
		   carried, never its own evidence, which is the day of that change. */
		Optional<Timestamp> first = firstActivation(member.get(), season);

		return Basis.PAYMENT.word().equals(typed.to())
				? aPaymentOverTheExemption(member.get(), season, held.get(), typed, first, asking)
				: anExemptionOverThePayment(member.get(), season, held.get(), first, asking);
	}

	/**
	 * „Uplata” TO THE EXEMPTION. The payment goes and its membership with it, what the season held
	 * against the balance comes back off it, and the season is granted free of the fee with the trail
	 * every act that forgives money carries (PDL P8, 03.10.2026), by the very statements the payments
	 * screen grants it with ({@link GrantingASeason}). The member keeps his number and stays active,
	 * because the season still stands; the referrer's reward was paid with the payment and is not paid
	 * twice ({@code balance_entry_one_a_referral}, V38).
	 */
	private ResponseEntity<?> anExemptionOverThePayment(long member, int season, Held held,
			Optional<Timestamp> first, WhoIsAsking.Member asking) {

		String name = memberOfAccount.nameOf(asking.account());
		String number = db.sql("select member_number from competitor where id = ?")
				.param(member).query(String.class).single();

		gone(member, season, held);
		book.reversed(member, season, currencyOf.of(member), false, asking.account(), name);
		granting.grant(member, number, season, Basis.FEE_EXEMPT.word(),
				Balance.Money.nothingIn(currencyOf.of(member)), true, asking.account());
		carried(member, season, first);

		/* THE PAYMENT'S PASS ENDS HERE, so the trail remembers how far his book has come, after the reversal above and
		   whatever it took off, for the reason the cancellation gives (`cancelling`, „ONE threshold”): a credit spent
		   whole writes no reversal, and the next reading of the season would otherwise find the old surplus again. */
		trail(member, season, "basisChanged", held.basis(), Basis.FEE_EXEMPT.word(), null, null,
				book.lastLineOf(member).orElse(null), null, asking.account(), name);
		tell(member, WhatAMembershipChangeSays.basisChanged(season, Basis.FEE_EXEMPT));

		return ResponseEntity.ok(new Changed(season, Basis.FEE_EXEMPT.word()));
	}

	/**
	 * THE EXEMPTION TO „uplata”: „preko njega se može upisati uplata”. The exemption goes, and the
	 * payment is booked in its place by {@link BookingAPayment}, the one booking {@link PaymentApi} uses too,
	 * with the rest off his balance as on the row's own payment („Ostalo se skida sa balansa”). An
	 * exemption held nothing against the balance, so nothing is reversed.
	 *
	 * <p><b>A booking that refuses takes the deletion back with it</b>: the exemption is deleted behind a
	 * savepoint, the transaction goes back to it, and the booking's own answer is the answer, so a free
	 * price row leaves the exemption standing exactly as it was. A savepoint and not a transaction marked
	 * to roll back, because what is undone is exactly the deletion and nothing the transaction did before
	 * it, and because it holds whether this transaction is the request's own or one it joined. Written in
	 * SQL and not through {@code TransactionStatus.createSavepoint}, because the portal's transaction
	 * manager refuses nested transactions and that call is one (measured: {@code
	 * NestedTransactionNotSupportedException}); PostgreSQL's own {@code savepoint} is a statement inside
	 * the one transaction and asks the manager for nothing.
	 */
	private ResponseEntity<?> aPaymentOverTheExemption(long member, int season, Held held, Changing typed,
			Optional<Timestamp> first, WhoIsAsking.Member asking) {

		if (typed.method() == null || typed.method().isBlank()) {
			return PaymentApi.no(HttpStatus.BAD_REQUEST, PaymentApi.THE_FORM_IS_NOT_COMPLETE);
		}

		String wrongWithTheAmount = PaymentApi.whatIsWrongWith(typed.received());

		if (wrongWithTheAmount != null) {
			return PaymentApi.no(HttpStatus.BAD_REQUEST, wrongWithTheAmount);
		}

		if (!PaymentApi.METHODS.contains(typed.method())) {
			return PaymentApi.no(HttpStatus.BAD_REQUEST, PaymentApi.THE_METHOD_IS_NOT_KNOWN);
		}

		db.sql("savepoint before_the_exemption_went").update();

		gone(member, season, held);

		ResponseEntity<?> booked = booking.book(
				new PaymentApi.Confirm(member, typed.received(), true, typed.method(), null), null, asking,
				season);

		if (booked.getStatusCode() != HttpStatus.CREATED) {
			db.sql("rollback to savepoint before_the_exemption_went").update();

			return booked;
		}

		carried(member, season, first);

		db.sql("release savepoint before_the_exemption_went").update();

		String name = memberOfAccount.nameOf(asking.account());

		trail(member, season, "basisChanged", held.basis(), Basis.PAYMENT.word(), asking.account(), name);
		tell(member, WhatAMembershipChangeSays.basisChanged(season, Basis.PAYMENT));

		return ResponseEntity.ok(new Changed(season, Basis.PAYMENT.word()));
	}

	/**
	 * The member's row as {@link #locked} takes it, for a route that may activate him, with his account held before
	 * him, and his referrer where the referrer's key is the smaller
	 * ({@link BalanceBook#holdHisAccountAndTheOlderReferrerFirst}): a grant of an exemption and a change of basis both
	 * write a season, and a season confirms his address and may write a reward. A cancellation does neither, and what
	 * it holds beside him is whom it may have to tell ({@link ASeasonBegins#holdHimAndEverybodyWhoMayBeTold}).
	 */
	private Optional<Long> lockedForAnActivation(String memberNumber) {
		db.sql("select id from competitor where member_number = ?").param(memberNumber).query(Long.class).optional()
				.ifPresent(book::holdHisAccountAndTheOlderReferrerFirst);

		return locked(memberNumber);
	}

	/** The member's row, locked for the rest of the transaction, or nothing for a number nobody has. */
	private Optional<Long> locked(String memberNumber) {
		return db.sql("select id from competitor where member_number = ? for update")
				.param(memberNumber)
				.query(Long.class)
				.optional();
	}

	/**
	 * WHY A BOX MAY NOT NAME THIS SEASON, or nothing where it may (the class note, „Which seasons a box may
	 * name"): the season on sale, or a season of the league with its row of {@code season_frozen}. Asked
	 * after the lock of the freeze is held, so the row cannot appear between this answer and the write.
	 */
	private Optional<ResponseEntity<?>> whyNot(int season, int onSale) {
		if (season < SeasonClock.FIRST_SEASON || season > onSale) {
			return Optional.of(no(HttpStatus.BAD_REQUEST, THE_SEASON_IS_NOT_OFFERED));
		}

		if (season == onSale || hasFrozen(season)) {
			return Optional.empty();
		}

		return Optional.of(no(HttpStatus.CONFLICT, THE_SEASON_IS_NOT_OFFERED));
	}

	private boolean hasFrozen(int season) {
		return Boolean.TRUE.equals(db.sql("select exists(select 1 from season_frozen where season = ?)")
				.param(season).query(Boolean.class).single());
	}

	private static boolean known(String word) {
		for (Basis basis : Basis.values()) {
			if (basis.word().equals(word)) {
				return true;
			}
		}

		return false;
	}

	private Optional<Held> heldIn(long member, int season) {
		return db.sql("select basis, payment_id from membership where competitor_id = ? and season = ?")
				.params(member, season)
				.query((row, i) -> new Held(row.getString(1), row.getObject(2, Long.class)))
				.optional();
	}

	/**
	 * When the season was first activated, as {@link WhenASeasonWasActivated#of} reads it on the row
	 * that stands, which the caller has already found; empty for the one exemption written before V35,
	 * which has no moment and ranks, and for a row a change already carried that missing moment onto.
	 * Read as a list because the one row it reads may answer NULL, and an empty answer is not „no row".
	 */
	private Optional<Timestamp> firstActivation(long member, int season) {
		return Optional.ofNullable(db.sql("select " + WhenASeasonWasActivated.of("m") + " from membership m"
						+ " where m.competitor_id = ? and m.season = ?")
				.params(member, season)
				.query((row, i) -> row.getTimestamp(1))
				.list()
				.getFirst());
	}

	/**
	 * THE FIRST DAY GOES ONTO THE ROW THE CHANGE WROTE (V82). The owner, 30.10.2026: „Promena osnova
	 * članstva (uplata u oslobođenje i obrnuto) zadržava dan prve aktivacije te sezone". The flag is
	 * written whether or not the day is known, so a row with no moment hands on „no moment", which
	 * ranks, rather than the day of this change. An update of the row just inserted and of nothing
	 * else: the one row V35 cannot update, the exemption from before its trail, is the row the change
	 * has already deleted.
	 */
	private void carried(long member, int season, Optional<Timestamp> first) {
		db.sql("update membership set first_activation_carried = true,"
						+ " first_activated_at = cast(? as timestamptz) where competitor_id = ? and season = ?")
				.params(first.orElse(null), member, season)
				.update();
	}

	/** The season's rows go: the payment, which takes its membership with it, or the membership. */
	private void gone(long member, int season, Held held) {
		if (held.paymentId() != null) {
			db.sql("delete from payment where id = ?").param(held.paymentId()).update();
		}
		else {
			db.sql("delete from membership where competitor_id = ? and season = ?")
					.params(member, season).update();
		}
	}

	/** The trail, without an amount, by the owner's decision; who and when from this request alone. */
	private void trail(long member, int season, String action, String before, String after, long account,
			String name) {

		trail(member, season, action, before, after, null, null, null, null, account, name);
	}

	/** The trail with the reason and the note of a deactivation (V121), and the key it was written under. */
	private long trail(long member, int season, String action, String before, String after, String reason,
			String note, Long bookReached, Long freedLine, long account, String name) {

		return db.sql("insert into membership_change (competitor_id, season, action, basis_before, basis_after,"
						+ " reason, note, book_reached, freed_statement_line_id, decided_by, decided_by_name, decided_at)"
						+ " values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id")
				.params(member, season, action, before, after, reason, note, bookReached, freedLine, account, name,
						Timestamp.from(clock.instant()))
				.query(Long.class).single();
	}

	/**
	 * WHETHER A REASON IS ONE THE SEASON'S BASIS TAKES. A season on a balance has exactly two, the owner's
	 * decision of 19.12.2026, chosen between the outcomes put to him: „Član aktiviran iz balansa ima samo dva
	 * razloga deaktiviranja, „Stornirana uplata” i „Greška u evidenciji”, i oba vraćaju balans; ponovo se
	 * aktivira kao novo aktiviranje iz balansa.” An exemption holds no money, so „Stornirana uplata” is no reason
	 * to deactivate it (my reasoning, as of the branch's first draft, which no decision overturns).
	 */
	private static boolean offered(String reason, String basis) {
		return switch (reason) {
			case PAYMENT_REVERSED -> !Basis.FEE_EXEMPT.word().equals(basis);
			case WITHDRAWAL, OTHER -> !Basis.BALANCE.word().equals(basis);
			default -> true;
		};
	}

	/**
	 * THE PAYMENT IS MARKED CANCELLED AND STAYS (V121), naming the trail row that says why, who and when. The
	 * line of a bank statement it was booked from goes back to the lines that wait, as it did while a
	 * cancellation deleted the payment (`bank_statement_line_payment_fk`, ON DELETE SET NULL): a line booked to
	 * the wrong man or returned by the bank is a line the payments screen settles again.
	 *
	 * <p><b>EXCEPT WHEN THE SURPLUS OF THE PAYMENT STAYS ON THE BALANCE.</b> The owner, 20.12.2026: „Storno koji
	 * ostavlja višak ne vraća stavku izvoda u red za potvrđivanje: stavka ostaje vezana za storniranu uplatu, jer se
	 * deo tog novca (kredit) i dalje priznaje, pa ista stavka ne može da se proknjiži ponovo.” Returned, the same line
	 * could be confirmed again and credit a new surplus every time (the security review of PR 936 measured 700, 2500,
	 * 4300, 6100). Bound, it is settled (`PaymentApi.whatIsWrongWithTheLine`, `StatementApi`'s lines that wait).
	 *
	 * @param keepTheLine whether the cancellation leaves a surplus this payment credited
	 */
	private void cancelled(long payment, long change, boolean keepTheLine) {
		db.sql("update payment set state = 'cancelled', cancelled_by_change = ? where id = ?")
				.params(change, payment).update();

		if (!keepTheLine) {
			db.sql("update bank_statement_line set payment_id = null where payment_id = ?").param(payment).update();
		}
	}

	/**
	 * „PONOVNO AKTIVIRANJE POSLE ODUSTAJANJA KORISTI POSTOJEĆU UPLATU ISTE SEZONE KAO OSNOV, BEZ NOVE FINANSIJSKE
	 * TRANSAKCIJE” (owner, 19.12.2026). The payment of THIS season that stands, and never one of another season
	 * nor a cancelled one, becomes the basis of the season again: nothing is booked, nothing comes off the
	 * balance, no number is drawn, and the season's moment is the payment's own (`WhenASeasonWasActivated`), so
	 * a reactivation does not take away a right to rank the payment had. With no such payment there is nothing
	 * to reactivate on, and the refusal is the one this route always gave a payment
	 * ({@link #THIS_CHANGE_IS_NOT_OFFERED}): a payment on a row that holds none is {@link PaymentApi}'s.
	 *
	 * <p>The trail says it: the act {@code reactivated}, from nothing to the payment (V121). <b>No message</b>: the
	 * owner, 19.12.2026, „ponovno aktiviranje takođe ne šalje poruku”. <b>Nor is his beginners' category asked
	 * about</b>: the season left stood on a payment that stands, so it was left by „Odustajanje” or by „Drugi
	 * razlog” without undoing the payment, and those keep counting toward the category
	 * ({@link BestOfficialSeason}); writing the season again cannot move it. And, like every activation, it
	 * confirms his address and, where it was not confirmed before, sends the letter of a first confirmation
	 * ({@link AnActivationConfirmsTheAddress}).
	 */
	private ResponseEntity<?> reactivated(long member, int season, WhoIsAsking.Member asking) {
		Optional<Long> standing = db.sql("select id from payment where competitor_id = ? and season = ?"
						+ " and state = 'recorded'")
				.params(member, season).query(Long.class).optional();

		if (standing.isEmpty()) {
			return no(HttpStatus.BAD_REQUEST, THIS_CHANGE_IS_NOT_OFFERED);
		}

		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, ?, 'payment', ?)")
				.params(member, season, standing.get()).update();
		confirming.of(member);

		trail(member, season, "reactivated", null, Basis.PAYMENT.word(), asking.account(),
				memberOfAccount.nameOf(asking.account()));

		return ResponseEntity.status(HttpStatus.CREATED).body(new Changed(season, Basis.PAYMENT.word()));
	}

	/** One message in his inbox, from the league, the shape {@link PaymentApi} writes. */
	private void tell(long member, Said said) {
		db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, ?, ?, ?)")
				.params(member, PairWriteApi.THE_LEAGUE, said.subject(), said.body())
				.update();
	}

	private static ResponseEntity<?> no(HttpStatus status, String reason) {
		return ResponseEntity.status(status).body(new Refused(reason));
	}
}
