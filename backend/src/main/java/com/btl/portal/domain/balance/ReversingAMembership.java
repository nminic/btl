package com.btl.portal.domain.balance;

import com.btl.portal.domain.balance.BookLine.Reason;
import com.btl.portal.domain.pricing.Currency;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * WHAT ONE SEASON'S MEMBERSHIP HOLDS AGAINST THE BALANCE, AND THE LINE THAT REVERSES IT.
 *
 * <p><b>The decision.</b> The owner, 18.10.2026 (PDL P8, the section „Osnov clanstva ima jedan dom,
 * zapis po sezoni"), chosen with the recommendation: „Knjiga balansa pri stornu i pri promeni
 * "uplata" u oslobodjenje: protivstavka. Upisuje se nova stavka koja vraca ono sto je bilo skinuto sa
 * balansa, odnosno skida visak koji je otisao u balans; nista se ne brise". And: „aktivacija iz
 * balansa se moze stornirati, uz protivstavku u knjizi." So when a season's membership is cancelled,
 * or its basis changes from a payment to an exemption, a {@code reversal} line (V63) gives back what
 * the season took off the balance and takes back the surplus it credited.
 *
 * <p><b>What a season holds is read off the book as it stands</b>, never recomputed from a price list:
 * the book is the record of what happened ({@code BalanceBook.whatAMembershipTook} says why). The
 * lines that belong to a season are the ones naming it, and which reasons name a season is the
 * schema's rule rather than a list here: {@code balance_entry_what_names_the_season} puts
 * {@code membership}, {@code overpayment} and {@code reversal} on that side and nothing else. That is
 * why a reward is never reversed: it names no season and stands in the referrer's book („Nagrada
 * preporuciocu ostaje kad se clanstvo preporucenog stornira", 18.10.2026).
 *
 * <p><b>ONLY THE LINES AFTER THE SEASON'S LAST REVERSAL.</b> A season can be cancelled, paid for again
 * and cancelled a second time, and every pass leaves its lines in a book that never changes. A
 * reversal nets the season to nothing at the moment it is written, so what the season holds NOW is
 * what was written for it after the last one. In one currency that is the same number as the net of
 * the whole history; the two part company only when the member changed country in between, and then
 * the netting across currencies would add a restatement's rounding to every later answer. The order
 * is the key the book gave each line, which is the order they were written in.
 *
 * <p><b>IN HIS MONEY OF TODAY, translated with {@link Balance#translated}.</b> This is not a decision
 * of the owner's but a derivation from the one rule the portal has for moving a balance between
 * currencies (PDL 26: 1 EUR = 120 RSD, the rounding of {@link Balance#translated}): the balance is the
 * sum of his lines in his current currency ({@code BalanceBook.of}), so a reversal written in the money
 * of the original line would never reach the balance he sees once he has moved. Each line is
 * translated on its own, with the same rounding a change of country uses.
 *
 * <p><b>A CREDIT IS TAKEN BACK ONLY AS FAR AS THE BALANCE REACHES, and never below nothing.</b> Taking
 * back a credit lowers the balance, and {@link Balance.Money} refuses a negative amount, so a reversal
 * that left the balance below nothing would not be one wrong line but a book that
 * {@code BalanceBook.of} and {@code forEveryOneOf} can no longer read: the whole list of members and the
 * payments list would answer 500 to every moderator. The balance is NOT guaranteed to hold the credit,
 * and that is measured rather than argued: a surplus of 100 dinars, a move abroad (0.83 euro) and back
 * (99.60 dinars) leaves the season holding 100 against a balance of 99.60. The seasons that may be acted
 * on („do 14.10. samo tekuca, od 15.10. samo naredna", PDL P8, 18.10.2026) keep a credit from being
 * spent on another season, but they do nothing about the rounding of a change of country. So the
 * reversal of a credit is the smaller of what the season holds and what the member's balance in
 * today's money holds at that moment (PDL P8, 19.10.2026, my derivation, told to the owner:
 * „Protivstavka viška pri stornu nikad ne skida više nego što je u tom trenutku na balansu člana"); he
 * keeps the difference the rounding cost him (0.40 dinars above). <b>Only a credit is capped.</b>
 * Giving back what a season spent adds to the balance and cannot take it below nothing, so that side
 * is never reduced.
 *
 * <p><b>EXCEPT WHEN THE PAYMENT ITSELF IS REVERSED: THE CREDIT STAYS.</b> The owner, 20.12.2026 (PDL, „višak
 * knjižen u balans ostaje"): „Storno plaćene članarine stornira samo iznos knjižen kao članarina; višak knjižen u
 * balans ostaje." That overturns the half of 18.10.2026 that takes the surplus back, for the reason „Stornirana
 * uplata" and for no other: the coordinator's derivation, from the review's „Odustajanje i greška u evidenciji
 * zadržavaju zasebna pravila", keeps the counter-entry of the credit for „Greška u evidenciji" and for the change
 * of a payment into an exemption. {@link #reversalOfWhatItTook} is that reversal: it reads the lines booked as
 * {@code membership} and nothing else.
 */
public final class ReversingAMembership {

	private ReversingAMembership() {
	}

	/**
	 * THE LINE A REVERSAL WRITES: an amount with its sign, never nought, in his money of today.
	 *
	 * <p>Positive when the season took something off the balance and it is given back, negative when
	 * the season credited a surplus and it is taken back; {@code balance_entry_a_reversal_moves_something}
	 * (V63) refuses nought, and so does this record.
	 */
	public record Reversal(BigDecimal amount, Currency currency) {

		public Reversal {
			Objects.requireNonNull(amount, "amount");
			Objects.requireNonNull(currency, "currency");

			if (amount.signum() == 0) {
				throw new IllegalArgumentException("a reversal of nothing is not a line of the book");
			}
		}
	}

	/**
	 * The lines one season holds now: the ones naming it, after the last reversal of it and after the key of
	 * the book the last act that ended a pass of it remembered, in the order they were written.
	 *
	 * <p><b>AFTER THE KEY THE TRAIL REMEMBERED.</b> The owner, 20.12.2026: „Granica u tragu storna: zapis storna
	 * pamti dokle je knjiga balansa stigla, pa kasniji storno iste sezone (npr. „Greška u evidenciji” nove uplate)
	 * ne skida višak koji je raniji storno ostavio.” An act that ends a pass may write no reversal (nothing was
	 * spent, or nothing was left to take), so the reversal alone does not close that payment's pass; the key does
	 * (V126). Every act that ends a pass writes it, the ones that take the credit back as the ones that leave it.
	 *
	 * @param book        every line of ONE member's book, in any order
	 * @param bookReached the key of the last line of his book when a pass of the season last ended (a cancellation
	 *                    that undoes the payment, or its change into an exemption), or nought when none has; only
	 *                    lines written after it are the season's now
	 */
	public static List<BookLine> whatTheSeasonHolds(List<BookLine> book, int season, long bookReached) {
		Objects.requireNonNull(book, "book");

		List<BookLine> ofTheSeason = book.stream()
				.filter(line -> Objects.equals(line.season(), season) && line.id() > bookReached)
				.sorted(Comparator.comparingLong(BookLine::id))
				.toList();

		int lastReversal = -1;

		for (int i = 0; i < ofTheSeason.size(); i++) {
			if (ofTheSeason.get(i).reason() == Reason.REVERSAL) {
				lastReversal = i;
			}
		}

		return ofTheSeason.subList(lastReversal + 1, ofTheSeason.size());
	}

	/**
	 * THE REVERSAL OF ONE SEASON, or nothing when the season holds nothing against the balance - a
	 * membership on a payment that took nothing and credited nothing, an exemption, or a season
	 * already reversed - or when it holds a credit and the balance has nothing left to take it from.
	 * A credit is taken back only as far as the balance reaches (see the head of this class).
	 *
	 * @param book        every line of ONE member's book
	 * @param bookReached as {@link #whatTheSeasonHolds} reads it
	 * @param today       the money he is billed in today
	 */
	public static Optional<Reversal> reversal(List<BookLine> book, int season, long bookReached, Currency today) {
		Objects.requireNonNull(today, "today");

		BigDecimal held = BigDecimal.ZERO;

		for (BookLine line : whatTheSeasonHolds(book, season, bookReached)) {
			held = held.add(inHisMoney(line, today));
		}

		if (held.signum() <= 0) {
			return held.signum() == 0 ? Optional.empty() : Optional.of(new Reversal(held.negate(), today));
		}

		/* A CREDIT: TAKEN BACK AS FAR AS THE BALANCE REACHES (see the head of this class). The balance is
		   the sum of his lines in his money of today, which is what `BalanceBook.of` answers. Nothing or
		   less left to take is no line at all: a line of nought is refused by the schema. */
		BigDecimal taken = held.min(balanceIn(book, today));

		return taken.signum() <= 0 ? Optional.empty() : Optional.of(new Reversal(taken.negate(), today));
	}

	/**
	 * THE REVERSAL OF WHAT ONE SEASON TOOK OFF THE BALANCE, AND NOT OF THE CREDIT IT GAVE: the lines the season holds
	 * that were booked as {@code membership}, given back in his money of today, or nothing when there are none. A
	 * surplus the season credited stays on the balance (the head of this class, „Except when the payment itself is
	 * reversed"), so nothing here is capped: giving back cannot take the balance below nothing.
	 *
	 * @param book        every line of ONE member's book
	 * @param bookReached as {@link #whatTheSeasonHolds} reads it
	 * @param today       the money he is billed in today
	 */
	public static Optional<Reversal> reversalOfWhatItTook(List<BookLine> book, int season, long bookReached,
			Currency today) {
		Objects.requireNonNull(today, "today");

		BigDecimal took = BigDecimal.ZERO;

		for (BookLine line : whatTheSeasonHolds(book, season, bookReached)) {
			if (line.reason() == Reason.MEMBERSHIP) {
				took = took.add(inHisMoney(line, today));
			}
		}

		return took.signum() < 0 ? Optional.of(new Reversal(took.negate(), today)) : Optional.empty();
	}

	/** What the book adds up to in one money: his balance, as {@code BalanceBook.of} sums it. */
	private static BigDecimal balanceIn(List<BookLine> book, Currency money) {
		BigDecimal sum = BigDecimal.ZERO;

		for (BookLine line : book) {
			if (line.currency() == money) {
				sum = sum.add(line.amount());
			}
		}

		return sum;
	}

	/**
	 * WHAT THE SEASON'S MEMBERSHIP TOOK OFF THE BALANCE, as a positive amount in the money the spend
	 * was written in, and nothing in {@code ifItTookNothing} when it took nothing.
	 *
	 * <p>In the line's own money and not his money of today, for the reason
	 * {@code BalanceBook.whatAMembershipTook} gives: a member who has since changed country is told
	 * about the line that exists. One membership is written at one moment and so in one money; two
	 * moneys among the lines a season holds is a book this portal cannot write, and it is refused
	 * rather than answered with one of the two.
	 */
	public static Balance.Money whatItTook(List<BookLine> book, int season, long bookReached,
			Currency ifItTookNothing) {
		Objects.requireNonNull(ifItTookNothing, "ifItTookNothing");

		List<BookLine> spends = whatTheSeasonHolds(book, season, bookReached).stream()
				.filter(line -> line.reason() == Reason.MEMBERSHIP)
				.toList();

		if (spends.isEmpty()) {
			return Balance.Money.nothingIn(ifItTookNothing);
		}

		Currency written = spends.get(0).currency();
		BigDecimal taken = BigDecimal.ZERO;

		for (BookLine spend : spends) {
			if (spend.currency() != written) {
				throw new IllegalStateException("season " + season + " holds spends in " + written
						+ " and in " + spend.currency());
			}

			taken = taken.subtract(spend.amount());
		}

		return new Balance.Money(taken, written);
	}

	/** One line's signed amount in the given money, translated as a change of country translates. */
	private static BigDecimal inHisMoney(BookLine line, Currency today) {
		BigDecimal translated = Balance.translated(
				new Balance.Money(line.amount().abs(), line.currency()), today).amount();

		return line.amount().signum() < 0 ? translated.negate() : translated;
	}
}
