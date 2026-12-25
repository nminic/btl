package com.btl.portal.web;

import com.btl.portal.domain.balance.ActivatingFromBalance;
import com.btl.portal.domain.balance.ActivatingFromBalance.Outcome;
import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.pricing.Currency;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.math.BigDecimal;

/**
 * A MEMBER LETTING HIMSELF IN ON HIS OWN BALANCE, which is the third way onto this portal and the
 * first one nobody else has to agree to.
 *
 * <p><b>Owner, 26.09.2026:</b> „Balans veci ili jednak clanarini: QR koda nema, clanstvo se
 * aktivira iz balansa, a visak ostaje za sledecu godinu." And the cost he was shown before
 * choosing it: it „trazi rutu koja aktivira clanstvo bez uplate, dakle nov put do aktivacije, i
 * <b>taj put mora da nosi istu proveru kao i onaj kroz uplatu</b>."
 *
 * <p><b>THAT SENTENCE IS WHAT THIS CLASS IS FOR, so what the other door asks is listed here beside
 * what this one does about it.</b> {@link PaymentApi} is the other door and it answers to a
 * moderator holding {@code queue:payments}; this one answers to the member himself, so every
 * question that route asks of the world is asked here of the same world.
 *
 * <ul>
 * <li><b>Is he already a member of this season.</b> {@link Outcome#ALREADY_A_MEMBER}, 409. On the
 * payments route the equivalent is {@code ALREADY_RECORDED}, which answers 200 with the row that
 * already stands, because a bank statement imported twice must be harmless. A member clicking twice
 * is not an import, and there is no second row to answer with, so this one refuses instead of
 * pretending it did something.
 * <li><b>Is he exempt from the fee.</b> {@link Outcome#HE_OWES_NOTHING}, 409, <b>and his balance is
 * untouched</b>. {@link PaymentApi} names this exact state as one it deliberately leaves unguarded
 * because „has no code path to reach today"; this class is a code path, so the guard is owed here.
 * <li><b>Does his balance cover the fee.</b> {@link Outcome#THE_BALANCE_IS_NOT_ENOUGH}, 409. A short
 * balance is what the payment code is for, and that road goes through the other door.
 * <li><b>Is what would come off his book what he was shown.</b> {@link #THE_FEE_HAS_MOVED}, 409, and nothing is
 * taken. Owner, 23.12.2026, chosen among the outcomes put to him: „Pokaži nov iznos, traži potvrdu”. Asked here and
 * not on the payments route, because there an administrator presses and the member is shown nothing.
 * <li><b>Does he already carry a member number.</b> Decided by the rule
 * {@link com.btl.portal.domain.payment.RecordingAPayment} states, drawn from the one place
 * {@link MemberNumbers} now is.
 * </ul>
 *
 * <p><b>IT NAMES NO MEMBER, AND THAT IS ITS AUTHORISATION RATHER THAN A CHECK IT PERFORMS.</b>
 * There is no id in the path and no parameter, and the body says only what he saw ({@link TheForm}), so „somebody
 * else's membership" is not something this route can be asked for - the construction {@link MeWriteApi} chose and
 * for the same reason. It is absent from {@link ApiSecurity#READ_BY_ANYBODY}, so a visitor is answered 401
 * by the chain before this class runs, and it carries no {@link RightIsNeeded} because there is no
 * box anybody could tick that would let one member spend another's balance - the right does not
 * exist, and inventing one would be inventing the very thing PDL forbids („Balans se ne može
 * preneti drugom članu. Vezan je za nalog na kom je zarađen.").
 *
 * <p><b>ONE TRANSACTION, AND ADL NAMES THIS PLACE BY ITS OWN WORDS.</b> „Naplata članarine iz
 * balansa i naplata karticom moraju biti jedna transakcija, da delimično plaćanje ne ostavi člana
 * bez novca i bez članstva" - one of the four written transactional boundaries, and the one ADL
 * calls „jedina granica koja stoji". The entry in the book, the membership row and the member's
 * number all happen or none of them does. Written by hand on the field rather than left to an
 * annotation, the choice {@link PaymentApi} and {@link RegistrationApi} both made: a boundary
 * somebody has to open and close on purpose cannot be widened by accident.
 *
 * <p><b>AND THE BOOK IS WRITTEN BEFORE THE MEMBERSHIP, because the membership names the entry.</b>
 * V38 gives {@code membership} a {@code balance_entry_id} and
 * {@code membership_basis_says_whether_a_book_entry_is_named} refuses a {@code balance} membership
 * that names none, so the order is not a preference.
 *
 * <p><b>WHAT IS DELIBERATELY NOT GUARDED HERE, named rather than discovered</b>, the same way
 * {@link PaymentApi} names its own:
 *
 * <ul>
 * <li><s>Two requests activating the identical season at the same instant</s>, <b>guarded since
 * 19.10.2026</b>: {@link #lockHim} takes his row first, so the second waits, finds the membership and
 * is answered {@link Outcome#ALREADY_A_MEMBER}. It used to read no membership, lose to
 * {@code membership_one_a_season} (V22, so named since V79) and answer 500, and spend a member number for good, for the reason
 * {@link MemberNumbers} gives about sequences.
 * <li><b>A code minted for one season and a code for another, both standing, and the balance gone
 * by the time the second is paid.</b> That is the boundary PDL leaves open, and it belongs to the
 * payments route rather than to this one.
 *
 * <p><b>WHERE IT IS ANSWERED CHANGED ON 27.09.2026 AND THIS SENTENCE SAID THE OLD PLACE.</b> It used
 * to name {@code Balance.honouring}, which capped a booking at what was actually in the book. The
 * owner then decided (PDL 23a) that „na moderatorovom ekranu odlucuje kucica i iznos u njenoj labeli,
 * ne ono sto je QR kod obecao", so that method was deleted with the decision and the cap moved: what
 * the tick box can spend is {@code min(balance, what is still owed)}, which cannot exceed the book
 * because the book is one of the two things it is the smaller of
 * ({@code Balance.Settlement.fromTheBalance()}). The boundary is therefore closed by arithmetic now
 * rather than by a cap written for it, and nothing about THIS route changed.
 * </ul>
 */
@RestController
class MyMembershipWriteApi {

	static final String ALREADY_A_MEMBER = "alreadyAMemberOfThisSeason";

	static final String HE_OWES_NOTHING = "thereIsNoFeeToPay";

	static final String NOT_ENOUGH = "theBalanceDoesNotCoverTheFee";

	/** The body does not say what he was shown, which is how a screen loaded before 23.12.2026 asks. */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** What would come off his book is not what he was shown. It comes with {@link Refused#now}. */
	static final String THE_FEE_HAS_MOVED = "theFeeHasMoved";

	private final JdbcClient db;

	private final MemberOfAccount memberOfAccount;

	private final MembershipInvoice invoice;

	private final BalanceBook book;

	private final MemberNumbers numbers;

	private final TransactionTemplate inOneTransaction;

	private final ABeginnersCategoryAMembershipMoves category;

	MyMembershipWriteApi(JdbcClient db, MemberOfAccount memberOfAccount, MembershipInvoice invoice,
			BalanceBook book, MemberNumbers numbers, TransactionTemplate inOneTransaction,
			ABeginnersCategoryAMembershipMoves category) {
		this.db = db;
		this.memberOfAccount = memberOfAccount;
		this.invoice = invoice;
		this.book = book;
		this.numbers = numbers;
		this.inOneTransaction = inOneTransaction;
		this.category = category;
	}

	/**
	 * @param seen what the screen said would come off his balance. Required: this is money, so a request that does not
	 *             say what he agreed to is refused and not read as agreement to anything
	 */
	record TheForm(Seen seen) {
	}

	record Seen(BigDecimal amount, Currency currency) {
	}

	/**
	 * Why an activation was refused.
	 *
	 * @param now what would come off his book as it stands, with {@link #THE_FEE_HAS_MOVED} and with no other reason
	 */
	record Refused(String reason, @JsonInclude(JsonInclude.Include.NON_NULL) Balance.Money now) {
	}

	/**
	 * @param season      the season he is now a member of
	 * @param memberNumber his, old or newly drawn
	 * @param fromTheBalance what was taken out of the book for it, both currencies
	 */
	record Activated(int season, String memberNumber, Balance.Money fromTheBalance) {
	}

	@PostMapping("/api/me/membership")
	ResponseEntity<?> activate(@AuthenticationPrincipal WhoIsAsking.Member asking, WhatWasSent<TheForm> sent)
			throws IOException {

		Long me = memberOfAccount.competitorId(asking.account());

		if (me == null) {
			throw noMemberStandsBehindIt();
		}

		/* AFTER THE QUESTION ABOVE AND NOT AS AN ARGUMENT ({@link WhatWasSent}). A body that cannot be read says nothing
		   about what he saw, which is the same as one that leaves it out. */
		TheForm typed = sent.read();
		Seen seen = typed == null ? null : typed.seen();

		return inOneTransaction.execute(committing -> write(me, asking, seen));
	}

	private ResponseEntity<?> write(long me, WhoIsAsking.Member asking, Seen seen) {
		/* THE FREEZE IS HELD STILL FIRST, before his row and before the clock ({@link ASeasonBegins#holdTheFreezeStill}). */
		ASeasonBegins.holdTheFreezeStill(db);

		lockHim(me);

		MembershipInvoice.Invoice owed = invoice.forMember(me);

		Outcome outcome = ActivatingFromBalance.decide(new ActivatingFromBalance.Asking(
				owed.alreadyAMember(), owed.exemptFromTheFee(), owed.settled(), owed.numberHeAlreadyHas()));

		/* WHETHER THE BEGINNERS' CATEGORY WAS OPEN TO HIM FOR THE SEASON AFTER THE ONE ON SALE, asked
		   of the season the invoice was read for, before anything is written, and again after
		   ({@link ABeginnersCategoryAMembershipMoves}). */
		ABeginnersCategoryAMembershipMoves.Before before = category.before(me, owed.season());

		ResponseEntity<?> answer = switch (outcome) {
			case ALREADY_A_MEMBER -> no(ALREADY_A_MEMBER);
			case HE_OWES_NOTHING -> no(HE_OWES_NOTHING);
			case THE_BALANCE_IS_NOT_ENOUGH -> no(NOT_ENOUGH);
			case ACTIVATE, ACTIVATE_AND_NUMBER_HIM ->
					letHimIn(me, asking, owed, seen, outcome == Outcome.ACTIVATE_AND_NUMBER_HIM);
		};

		category.tellHimIfItMoved(before);

		return answer;
	}

	/**
	 * HIS ROW IS TAKEN {@code FOR UPDATE} BEFORE THE INVOICE IS READ, the first statement of the
	 * transaction, the lock {@link PaymentApi#lockTheMember} puts on the same row for the same reason
	 * (review of PR 576, 19.10.2026, measured in {@code ThePaymentsScreenLocksTheMemberTest}).
	 *
	 * <p>The invoice is read from his country and his book, and {@link MeWriteApi} restates the book
	 * when his country moves. With no lock he could race his own activation against his own change of
	 * country: the activation spent out of 45 euro that the change of country had already read as 45
	 * euro and moved to dinars, and the book came out {@code referral 5 EUR, referral 40 EUR,
	 * membership -35 EUR, conversion -45 EUR, conversion 5400 RSD}, minus 35 euro and 5400 dinars from
	 * nothing. Held, whichever comes second reads what the first committed.
	 *
	 * <p>It closes the race this class's heading used to list as deliberately unguarded as well: of two
	 * activations of one season at one instant the second now waits, finds the membership and is
	 * answered {@link Outcome#ALREADY_A_MEMBER}, not the 500 {@code membership_one_a_season} used to give it.
	 *
	 * <p>The account named the member before this waited, and a deletion of him may be what it waited for: then he is
	 * answered as an account that names no member is, the way the question at the top of the route answers it. Not looked
	 * at, the invoice was asked of a man who is not there, which was a 500.
	 */
	private void lockHim(long me) {
		/* AND BEFORE HIM HIS ACCOUNT, WHICH THE LINES OF HIS BOOK NAME, AND HIS REFERRER WHERE THE REFERRER'S KEY IS THE
		   SMALLER (`BalanceBook.holdHisAccountAndTheOlderReferrerFirst`). */
		book.holdHisAccountAndTheOlderReferrerFirst(me);

		db.sql("select id from competitor where id = ? for update")
				.param(me)
				.query(Long.class)
				.optional()
				.orElseThrow(MyMembershipWriteApi::noMemberStandsBehindIt);
	}

	/** Thrown and not built, so the answer is the one an address that maps nothing gives, body and all (ADL A8). */
	private static ResponseStatusException noMemberStandsBehindIt() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}

	private ResponseEntity<?> letHimIn(long me, WhoIsAsking.Member asking, MembershipInvoice.Invoice owed,
			Seen seen, boolean numbering) {

		/* EXACTLY THE FEE AND NOT THE WHOLE BALANCE: he is here because the balance covers it, so
		   `fromTheBalance` is the fee and the rest is his „visak ostaje za sledecu godinu". Read off
		   the settlement rather than recomputed, so the number spent is the number the invoice
		   served. */
		Balance.Money spent = owed.settled().fromTheBalance();

		/* THE VERY AMOUNT THE NEXT STATEMENT TAKES, and the invoice is read once: a price saved after that read changes
		   neither side of this comparison, so what leaves the book is what he saw. After the refusals above, because a
		   member who is in already, owes nothing or is no longer covered has no amount to agree to. */
		if (seen == null || seen.amount() == null || seen.currency() == null) {
			return ResponseEntity.badRequest().body(new Refused(THE_FORM_IS_NOT_COMPLETE, null));
		}

		if (seen.currency() != spent.currency() || seen.amount().compareTo(spent.amount()) != 0) {
			return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(THE_FEE_HAS_MOVED, spent));
		}

		String myName = memberOfAccount.nameOf(asking.account());

		long entry = book.spentOnAMembership(me, owed.season(), spent, asking.account(), myName);

		db.sql("insert into membership (competitor_id, season, basis, balance_entry_id)"
						+ " values (?, ?, 'balance', ?)")
				.params(me, owed.season(), entry)
				.update();

		String memberNumber = numbering ? numbers.draw().written() : owed.numberHeAlreadyHas().written();

		if (numbering) {
			db.sql("update competitor set member_number = ? where id = ?")
					.params(memberNumber, me).update();
		}

		/* AND WHOEVER BROUGHT HIM IN IS PAID, because PDL ties the reward to ACTIVATION and says
		   nothing about how it was paid for: „Iznos leže na balans automatski, u trenutku kad se
		   novom članu aktivira članarina." A member let in on his own balance is activated, so his
		   referrer earns exactly as he would have from a recognised payment. Left out, the reward
		   would depend on which door the newcomer came through, which no decision says. */
		book.aReferralWasActivated(me, owed.season(), asking.account(), myName);

		return ResponseEntity.status(HttpStatus.CREATED).body(new Activated(owed.season(), memberNumber, spent));
	}

	private static ResponseEntity<?> no(String reason) {
		return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(reason, null));
	}
}
