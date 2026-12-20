package com.btl.portal.domain.balance;

import com.btl.portal.domain.balance.BookLine.Reason;
import com.btl.portal.domain.balance.ReversingAMembership.Reversal;
import com.btl.portal.domain.pricing.Currency;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * WHAT ONE SEASON HOLDS AGAINST THE BALANCE, AND THE LINE THAT REVERSES IT, over every state a
 * season's membership can leave in the book.
 *
 * <p>Every book here holds the season under test among OTHER lines that a wrong reading would take:
 * another season of the same member, his own reward and a conversion (no season), and an earlier pass
 * of the same season already reversed. The season under test is never the only thing in the book and
 * never its last line, so a reading that took „the last line" or „every line" gives a different number.
 * His euro balance outside the season is 69 (a reward of 100, another season's spend of 30 and a
 * conversion of 1), so a credit of the season under test is taken back whole unless a case says the
 * balance is smaller.
 */
class ReversingAMembershipTest {

	private static final int SEASON = 2028;

	private static final int ANOTHER_SEASON = 2029;

	private static BookLine line(long id, Reason reason, Integer season, String amount, Currency currency) {
		return new BookLine(id, reason, season, new BigDecimal(amount), currency);
	}

	/** What does not belong to the season: his own reward, a conversion, and the next season. */
	private static List<BookLine> withTheRestOfHisBook(BookLine... ofTheSeason) {
		List<BookLine> rest = List.of(
				line(1, Reason.REFERRAL, null, "100.00", Currency.EUR),
				line(90, Reason.MEMBERSHIP, ANOTHER_SEASON, "-30.00", Currency.EUR),
				line(91, Reason.CONVERSION, null, "-1.00", Currency.EUR),
				line(92, Reason.CONVERSION, null, "120.00", Currency.RSD));

		return Stream.concat(rest.stream(), Arrays.stream(ofTheSeason)).toList();
	}

	private static Optional<Reversal> reversalOf(List<BookLine> book) {
		return ReversingAMembership.reversal(book, SEASON, 0, Currency.EUR);
	}

	private static Reversal reversal(String amount) {
		return new Reversal(new BigDecimal(amount), Currency.EUR);
	}

	@Test
	void aPaymentThatTookNothingAndCreditedNothingLeavesNothingToReverse() {
		assertThat(reversalOf(withTheRestOfHisBook())).isEmpty();
	}

	@Test
	void aPaymentThatTookPartOfTheBalanceGetsThatPartBack() {
		assertThat(reversalOf(withTheRestOfHisBook(line(10, Reason.MEMBERSHIP, SEASON, "-10.00", Currency.EUR))))
				.contains(reversal("10.00"));
	}

	/**
	 * The balance is EXACTLY nought after the spend, so a cap applied to what is given back as well as to
	 * what is taken back would find nothing to give back and write no line.
	 */
	@Test
	void aPaymentThatTookTheBalanceToTheEndGetsAllOfItBack() {
		assertThat(reversalOf(List.of(
				line(1, Reason.REFERRAL, null, "25.50", Currency.EUR),
				line(10, Reason.MEMBERSHIP, SEASON, "-25.50", Currency.EUR))))
				.contains(reversal("25.50"));
	}

	@Test
	void aPaymentLargerThanExpectedHasItsCreditTakenBack() {
		assertThat(reversalOf(withTheRestOfHisBook(line(10, Reason.OVERPAYMENT, SEASON, "7.00", Currency.EUR))))
				.contains(reversal("-7.00"));
	}

	@Test
	void aMembershipOnTheBalanceGetsTheWholeFeeBack() {
		assertThat(reversalOf(withTheRestOfHisBook(line(10, Reason.MEMBERSHIP, SEASON, "-35.00", Currency.EUR))))
				.contains(reversal("35.00"));
	}

	/** An exemption writes nothing in the book, so this is the same book as the first case, said for
	 *  the basis it stands for. */
	@Test
	void anExemptionLeavesNothingToReverse() {
		assertThat(reversalOf(withTheRestOfHisBook())).isEmpty();
	}

	/**
	 * THE OTHER SEASON IS NOT THIS ONE, in both directions: each season is answered with its own
	 * line, and the one under test sits between his reward and the other season's spend.
	 */
	@Test
	void anotherSeasonOfTheSameMemberIsItsOwn() {
		List<BookLine> book = withTheRestOfHisBook(line(10, Reason.MEMBERSHIP, SEASON, "-10.00", Currency.EUR));

		assertThat(ReversingAMembership.reversal(book, SEASON, 0, Currency.EUR)).contains(reversal("10.00"));
		assertThat(ReversingAMembership.reversal(book, ANOTHER_SEASON, 0, Currency.EUR)).contains(reversal("30.00"));
		assertThat(ReversingAMembership.reversal(book, 2027, 0, Currency.EUR)).isEmpty();
	}

	/**
	 * A SEASON CANCELLED, PAID FOR AGAIN AND CANCELLED AGAIN: only the pass that stands now. The first
	 * pass took 30 and was reversed, the second took 20, so the answer is 20 and not 50 and not 0.
	 */
	@Test
	void aSeasonCancelledAndPaidForAgainReversesOnlyThePassThatStands() {
		List<BookLine> book = withTheRestOfHisBook(
				line(10, Reason.MEMBERSHIP, SEASON, "-30.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "30.00", Currency.EUR),
				line(12, Reason.MEMBERSHIP, SEASON, "-20.00", Currency.EUR));

		assertThat(reversalOf(book)).contains(reversal("20.00"));
		assertThat(ReversingAMembership.whatItTook(book, SEASON, 0, Currency.EUR))
				.isEqualTo(new Balance.Money(new BigDecimal("20.00"), Currency.EUR));
	}

	/**
	 * CANCELLED TWICE AND PAID FOR A THIRD TIME: the pass that stands starts after the LAST reversal and
	 * not after the first. The season's spend is 30, 20 and 10, each of the first two reversed, so what
	 * it took is 10; read from the first reversal it would be 20 + 10 = 30.
	 *
	 * <p>The second source this separates is WHICH reversal the reading starts from: the first or the
	 * last. The reversal itself cannot tell them apart (the middle pass nets out either way, +10), which
	 * is why {@code whatItTook} is asserted beside it.
	 */
	@Test
	void aSeasonCancelledTwiceAndPaidForAThirdTimeStartsFromTheLastReversalAndNotTheFirst() {
		List<BookLine> book = withTheRestOfHisBook(
				line(10, Reason.MEMBERSHIP, SEASON, "-30.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "30.00", Currency.EUR),
				line(12, Reason.MEMBERSHIP, SEASON, "-20.00", Currency.EUR),
				line(13, Reason.REVERSAL, SEASON, "20.00", Currency.EUR),
				line(14, Reason.MEMBERSHIP, SEASON, "-10.00", Currency.EUR));

		assertThat(reversalOf(book)).contains(reversal("10.00"));
		assertThat(ReversingAMembership.whatItTook(book, SEASON, 0, Currency.EUR))
				.isEqualTo(new Balance.Money(new BigDecimal("10.00"), Currency.EUR));
	}

	/** And a credit reversed earlier is not the spend of the pass that stands. */
	@Test
	void aCreditReversedEarlierIsNotPartOfThePassThatStands() {
		List<BookLine> book = withTheRestOfHisBook(
				line(10, Reason.OVERPAYMENT, SEASON, "5.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "-5.00", Currency.EUR),
				line(12, Reason.MEMBERSHIP, SEASON, "-20.00", Currency.EUR));

		assertThat(reversalOf(book)).contains(reversal("20.00"));
		assertThat(ReversingAMembership.whatItTook(book, SEASON, 0, Currency.EUR))
				.isEqualTo(new Balance.Money(new BigDecimal("20.00"), Currency.EUR));
	}

	@Test
	void aSeasonAlreadyReversedHoldsNothing() {
		assertThat(reversalOf(withTheRestOfHisBook(
				line(10, Reason.MEMBERSHIP, SEASON, "-30.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "30.00", Currency.EUR)))).isEmpty();
	}

	/**
	 * THE ORDER IS THE KEY, NOT THE ORDER THE LIST ARRIVED IN. The same three lines as the cycle above,
	 * handed over newest first: the reversal is still not the last line written.
	 */
	@Test
	void theOrderIsTheOrderTheLinesWereWritten() {
		List<BookLine> book = List.of(
				line(12, Reason.MEMBERSHIP, SEASON, "-20.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "30.00", Currency.EUR),
				line(10, Reason.MEMBERSHIP, SEASON, "-30.00", Currency.EUR));

		assertThat(reversalOf(book)).contains(reversal("20.00"));
	}

	/**
	 * PAID IN DINARS PARTLY FROM THE BALANCE, MOVED ABROAD, THEN CANCELLED. The reversal is in his
	 * money of today, translated as a change of country translates (my derivation from PDL 26, the one
	 * rule for moving a balance between currencies; not a decision of the owner's).
	 */
	@Test
	void paidInDinarsPartlyFromTheBalanceMovedAbroadThenCancelled() {
		List<BookLine> book = List.of(
				line(1, Reason.REFERRAL, null, "1200.00", Currency.RSD),
				line(2, Reason.MEMBERSHIP, SEASON, "-600.00", Currency.RSD),
				line(3, Reason.CONVERSION, null, "-600.00", Currency.RSD),
				line(4, Reason.CONVERSION, null, "5.00", Currency.EUR));

		assertThat(reversalOf(book)).contains(reversal("5.00"));
		assertThat(ReversingAMembership.reversal(book, SEASON, 0, Currency.RSD))
				.contains(new Reversal(new BigDecimal("600.00"), Currency.RSD));
	}

	/** And with the rounding a change of country uses: 500 dinars are 4.17 euro, both ways. */
	@Test
	void theRoundingIsTheRoundingOfAChangeOfCountry() {
		assertThat(reversalOf(List.of(line(2, Reason.MEMBERSHIP, SEASON, "-500.00", Currency.RSD))))
				.contains(reversal("4.17"));
		assertThat(reversalOf(List.of(
				line(1, Reason.REFERRAL, null, "10.00", Currency.EUR),
				line(2, Reason.OVERPAYMENT, SEASON, "500.00", Currency.RSD))))
				.contains(reversal("-4.17"));
	}

	/**
	 * A CREDIT IS TAKEN BACK ONLY AS FAR AS THE BALANCE REACHES (PDL P8, 19.10.2026). A surplus of 100
	 * dinars, a move abroad (0.83 euro) and back (99.60 dinars): the season holds 100 and the balance
	 * 99.60, and a reversal of 100 would leave -0.40, which the book cannot be read with.
	 */
	@Test
	void aCreditLargerThanTheBalanceIsTakenBackOnlyAsFarAsTheBalanceReaches() {
		List<BookLine> book = List.of(
				line(10, Reason.OVERPAYMENT, SEASON, "100.00", Currency.RSD),
				line(11, Reason.CONVERSION, null, "-100.00", Currency.RSD),
				line(12, Reason.CONVERSION, null, "0.83", Currency.EUR),
				line(13, Reason.CONVERSION, null, "-0.83", Currency.EUR),
				line(14, Reason.CONVERSION, null, "99.60", Currency.RSD));

		assertThat(ReversingAMembership.reversal(book, SEASON, 0, Currency.RSD))
				.contains(new Reversal(new BigDecimal("-99.60"), Currency.RSD));
	}

	/** And a balance that holds the credit exactly is taken back whole: the cap is the smaller of the two. */
	@Test
	void aCreditTheBalanceHoldsExactlyIsTakenBackWhole() {
		assertThat(reversalOf(List.of(
				line(10, Reason.OVERPAYMENT, SEASON, "7.00", Currency.EUR))))
				.contains(reversal("-7.00"));
	}

	/**
	 * THE BALANCE IS THE MONEY OF TODAY'S AND NOT THE WHOLE BOOK: 500 euro in his book are not what the
	 * 10 dinars of credit can be taken from when the dinars he has left are 4.
	 */
	@Test
	void theBalanceTheCreditIsTakenFromIsOnlyInHisMoneyOfToday() {
		List<BookLine> book = List.of(
				line(1, Reason.REFERRAL, null, "500.00", Currency.EUR),
				line(10, Reason.OVERPAYMENT, SEASON, "10.00", Currency.RSD),
				line(11, Reason.MEMBERSHIP, ANOTHER_SEASON, "-6.00", Currency.RSD));

		assertThat(ReversingAMembership.reversal(book, SEASON, 0, Currency.RSD))
				.contains(new Reversal(new BigDecimal("-4.00"), Currency.RSD));
	}

	/**
	 * THE CREDIT WAS WRITTEN IN ONE MONEY AND HE IS BILLED IN ANOTHER TODAY: 500 dinars of surplus, moved
	 * to euro by a change of country (-500 dinars, +4.17 euro). The balance the credit is taken from is
	 * the one in HIS MONEY OF TODAY (4.17 euro), not the one in the money the season's line was written
	 * in (nought dinars are left), so the whole credit, 4.17 euro, is taken back.
	 */
	@Test
	void aCreditWrittenInAnotherMoneyIsTakenFromTheBalanceInHisMoneyOfToday() {
		List<BookLine> book = List.of(
				line(10, Reason.OVERPAYMENT, SEASON, "500.00", Currency.RSD),
				line(11, Reason.CONVERSION, null, "-500.00", Currency.RSD),
				line(12, Reason.CONVERSION, null, "4.17", Currency.EUR));

		assertThat(ReversingAMembership.reversal(book, SEASON, 0, Currency.EUR)).contains(reversal("-4.17"));
	}

	/**
	 * NOTHING LEFT TO TAKE IT FROM IS NO LINE, because the schema refuses a line of nought: the credit
	 * was spent on another season, so the balance is exactly nought; and a balance already below nought
	 * (a book the portal does not write) is not made worse.
	 */
	@Test
	void aCreditWithNothingLeftOnTheBalanceWritesNoLine() {
		assertThat(reversalOf(List.of(
				line(10, Reason.OVERPAYMENT, SEASON, "7.00", Currency.EUR),
				line(11, Reason.MEMBERSHIP, ANOTHER_SEASON, "-7.00", Currency.EUR)))).isEmpty();
		assertThat(reversalOf(List.of(
				line(10, Reason.OVERPAYMENT, SEASON, "7.00", Currency.EUR),
				line(11, Reason.MEMBERSHIP, ANOTHER_SEASON, "-9.00", Currency.EUR)))).isEmpty();
	}

	/** What a membership took is said in the money it was written in, never restated. */
	@Test
	void whatItTookIsInTheMoneyTheSpendWasWrittenIn() {
		List<BookLine> book = withTheRestOfHisBook(line(10, Reason.MEMBERSHIP, SEASON, "-600.00", Currency.RSD));

		assertThat(ReversingAMembership.whatItTook(book, SEASON, 0, Currency.EUR))
				.isEqualTo(new Balance.Money(new BigDecimal("600.00"), Currency.RSD));
	}

	@Test
	void whatItTookIsNothingInHisMoneyWhenItTookNothing() {
		List<BookLine> book = withTheRestOfHisBook(line(10, Reason.OVERPAYMENT, SEASON, "7.00", Currency.EUR));

		assertThat(ReversingAMembership.whatItTook(book, SEASON, 0, Currency.RSD))
				.isEqualTo(Balance.Money.nothingIn(Currency.RSD));
	}

	@Test
	void twoMoneysInOnePassIsABookThePortalCannotWrite() {
		List<BookLine> book = List.of(
				line(10, Reason.MEMBERSHIP, SEASON, "-10.00", Currency.EUR),
				line(11, Reason.MEMBERSHIP, SEASON, "-600.00", Currency.RSD));

		assertThatThrownBy(() -> ReversingAMembership.whatItTook(book, SEASON, 0, Currency.EUR))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("EUR and in RSD");
	}

	@Test
	void whatTheSeasonHoldsIsItsLinesAfterItsLastReversal() {
		BookLine standing = line(12, Reason.MEMBERSHIP, SEASON, "-20.00", Currency.EUR);

		assertThat(ReversingAMembership.whatTheSeasonHolds(withTheRestOfHisBook(
				line(10, Reason.MEMBERSHIP, SEASON, "-30.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "30.00", Currency.EUR),
				standing), SEASON, 0)).containsExactly(standing);
	}

	@Test
	void aReversalOfNothingIsNotALine() {
		assertThatThrownBy(() -> new Reversal(BigDecimal.ZERO, Currency.EUR))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new Reversal(null, Currency.EUR)).isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new Reversal(BigDecimal.ONE, null)).isInstanceOf(NullPointerException.class);
	}

	@Test
	void nothingIsAskedOfNothing() {
		assertThatThrownBy(() -> ReversingAMembership.whatTheSeasonHolds(null, SEASON, 0))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> ReversingAMembership.reversal(List.of(), SEASON, 0, null))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> ReversingAMembership.whatItTook(List.of(), SEASON, 0, null))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new BookLine(1, null, null, BigDecimal.ONE, Currency.EUR))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new BookLine(1, Reason.REFERRAL, null, null, Currency.EUR))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new BookLine(1, Reason.REFERRAL, null, BigDecimal.ONE, null))
				.isInstanceOf(NullPointerException.class);
	}

	@ParameterizedTest
	@EnumSource(Reason.class)
	void everyReasonIsReadBackFromItsWord(Reason reason) {
		assertThat(Reason.of(reason.word())).isEqualTo(reason);
	}

	@Test
	void aWordNoReasonHasIsRefused() {
		assertThatThrownBy(() -> Reason.of("goodwill")).isInstanceOf(IllegalArgumentException.class);
	}

	/* ------------------------------------------------------------------------------------
	   „STORNIRANA UPLATA”: WHAT THE SEASON TOOK COMES BACK, THE CREDIT STAYS (owner, 20.12.2026)
	   ------------------------------------------------------------------------------------ */

	private static Optional<Reversal> leavingTheCreditOf(List<BookLine> book) {
		return ReversingAMembership.reversalOfWhatItTook(book, SEASON, 0, Currency.EUR);
	}

	/**
	 * „Storno plaćene članarine stornira samo iznos knjižen kao članarina; višak knjižen u balans ostaje”: a season
	 * that only credited a surplus has nothing to reverse, though the balance holds all of it, while the full
	 * reversal of the same book takes it back.
	 */
	@Test
	void aSurplusAloneIsLeftWhereItIs() {
		List<BookLine> book = withTheRestOfHisBook(line(10, Reason.OVERPAYMENT, SEASON, "4.00", Currency.EUR));

		assertThat(leavingTheCreditOf(book)).isEmpty();
		assertThat(reversalOf(book)).contains(reversal("-4.00"));
	}

	/**
	 * Both kinds in the season, the spend the smaller and written second, so neither the net of the two (+2), nor
	 * the last line, nor the credit answers the 2 that was spent.
	 */
	@Test
	void whatTheSeasonTookComesBackAndItsCreditIsNotNettedAgainstIt() {
		assertThat(leavingTheCreditOf(withTheRestOfHisBook(
				line(10, Reason.OVERPAYMENT, SEASON, "4.00", Currency.EUR),
				line(11, Reason.MEMBERSHIP, SEASON, "-2.00", Currency.EUR))))
				.contains(reversal("2.00"));
	}

	/** An earlier pass, already reversed, is not given back twice; another season's spend is not given back at all. */
	@Test
	void onlyThePassThatStandsIsGivenBack() {
		assertThat(leavingTheCreditOf(withTheRestOfHisBook(
				line(10, Reason.MEMBERSHIP, SEASON, "-7.00", Currency.EUR),
				line(11, Reason.REVERSAL, SEASON, "7.00", Currency.EUR),
				line(12, Reason.MEMBERSHIP, SEASON, "-3.00", Currency.EUR))))
				.contains(reversal("3.00"));
		assertThat(leavingTheCreditOf(withTheRestOfHisBook())).isEmpty();
	}

	/** A spend written in dinars by a member who has since moved abroad comes back in his euros of today. */
	@Test
	void whatItTookComesBackInHisMoneyOfToday() {
		assertThat(leavingTheCreditOf(withTheRestOfHisBook(line(10, Reason.MEMBERSHIP, SEASON, "-1200.00", Currency.RSD))))
				.contains(reversal("10.00"));
	}

	@Test
	void theMoneyOfTodayIsNeeded() {
		assertThatThrownBy(() -> ReversingAMembership.reversalOfWhatItTook(List.of(), SEASON, 0, null))
				.isInstanceOf(NullPointerException.class);
	}

	/* ------------------------------------------------------------------------------------
	   THE KEY THE TRAIL REMEMBERED (owner, 20.12.2026, „Granica u tragu storna”, V124)
	   ------------------------------------------------------------------------------------ */

	/**
	 * A payment's surplus (10) left by „Stornirana uplata”, which remembered the book at 10; the season paid again
	 * and that payment spent 3 off the balance (11). Every reading of the season starts after 10: the old credit is not
	 * taken back, and what stands is the 3 the new payment spent. Read with nought, the same book nets 4 - 3 and takes back the 1.
	 */
	@Test
	void whatACancellationLeavingTheCreditLeftIsNoLongerTheSeasons() {
		BookLine theOldCredit = line(10, Reason.OVERPAYMENT, SEASON, "4.00", Currency.EUR);
		BookLine theNewSpend = line(11, Reason.MEMBERSHIP, SEASON, "-3.00", Currency.EUR);
		List<BookLine> book = withTheRestOfHisBook(theOldCredit, theNewSpend);

		assertThat(ReversingAMembership.whatTheSeasonHolds(book, SEASON, 10)).containsExactly(theNewSpend);
		assertThat(ReversingAMembership.reversal(book, SEASON, 10, Currency.EUR)).contains(reversal("3.00"));
		assertThat(ReversingAMembership.reversalOfWhatItTook(book, SEASON, 10, Currency.EUR)).contains(reversal("3.00"));
		assertThat(ReversingAMembership.whatItTook(book, SEASON, 10, Currency.EUR).amount())
				.isEqualByComparingTo("3.00");

		assertThat(ReversingAMembership.reversal(book, SEASON, 0, Currency.EUR)).contains(reversal("-1.00"));
	}

	/** The old credit alone after the key: nothing is the season's, so nothing is reversed. */
	@Test
	void aSeasonPaidAgainExactlyHoldsNothing() {
		List<BookLine> book = withTheRestOfHisBook(line(10, Reason.OVERPAYMENT, SEASON, "4.00", Currency.EUR));

		assertThat(ReversingAMembership.reversal(book, SEASON, 10, Currency.EUR)).isEmpty();
		assertThat(ReversingAMembership.reversal(book, SEASON, 9, Currency.EUR)).contains(reversal("-4.00"));
	}

	/** A key behind the last reversal changes nothing: the reversal already closed more. */
	@Test
	void theLaterOfTheKeyAndTheLastReversalCloses() {
		BookLine standing = line(13, Reason.MEMBERSHIP, SEASON, "-2.00", Currency.EUR);
		List<BookLine> book = withTheRestOfHisBook(
				line(10, Reason.MEMBERSHIP, SEASON, "-7.00", Currency.EUR),
				line(12, Reason.REVERSAL, SEASON, "7.00", Currency.EUR),
				standing);

		assertThat(ReversingAMembership.whatTheSeasonHolds(book, SEASON, 10)).containsExactly(standing);
		assertThat(ReversingAMembership.whatTheSeasonHolds(book, SEASON, 13)).isEmpty();
	}
}
