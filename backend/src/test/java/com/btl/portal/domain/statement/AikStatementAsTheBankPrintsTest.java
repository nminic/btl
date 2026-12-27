package com.btl.portal.domain.statement;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;

import static com.btl.portal.domain.statement.AikStatementPageBreakTest.lineOfTheItem;
import static com.btl.portal.domain.statement.AikStatementPageBreakTest.threeItems;
import static com.btl.portal.domain.statement.AikStatementPageBreakTest.with;
import static com.btl.portal.domain.statement.AikStatementPageBreakTest.yOf;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE BANK'S TWO NUMBERS AS IT PRINTS THEM, AND WHAT A PURPOSE OR A SECOND PAGE MAY NOT DO. A statement decides
 * who is booked, so what is asked everywhere is one thing: the money of a payment (amount, payer, account, code,
 * order and reference) is read right or the file is refused.
 */
class AikStatementAsTheBankPrintsTest {

	private static final String PAYER = "PRVI PLATILAC, ULICA 1";

	private static AikStatement.Credit only(String receivers, String payers) throws AikStatement.NotTaken {
		return AikStatement.read(ASyntheticStatement.number(3)
				.credit(PAYER, "4200.00", null, "5901")
				.numbers(receivers, payers)
				.bytes()).credits().getFirst();
	}

	/** The model and the dashes are taken off, and a model with nothing after it is no reference. */
	@ParameterizedTest
	@CsvSource(nullValues = "none", value = {
			"97 - 2027000001, 2027000001",
			"99 - 2027000001, 2027000001",
			"- 2027000001, 2027000001",
			"9 - 2027000001, 2027000001",
			"97-2027000001, 2027000001",
			"97 - 2027-000001, 2027000001",
			"(97)2027000001, 2027000001",
			"2027000001, 2027000001",
			"99 -, none",
			"-, none",
			"97 - 12345, 12345",
			"97 - 9x-999999-999, 9x999999999",
			/* The number of the portal's QR code as a bank that takes its first two digits for a model prints it. */
			"20 - 27000001, 2027000001",
			"20-27000001, 2027000001",
			"20 - 27-000001, 2027000001",
			"20 - 2027000001, 2027000001",
			"97 - 27000001, 27000001",
			"20 - 7000001, 7000001",
			"20 - 270000011, 270000011",
			/* Nothing but zeros is no reference, and any other number is one. */
			"0, none",
			"00, none",
			"97 - 00, none",
			"- 0000000000, none",
			"20 - 00000000, none",
			"20-00000000, none",
			"97 - 0123, 0123",
			"1, 1",
			"97 - 10, 10"})
	void theReceiversNumberIsTheReference(String printed, String reference) throws Exception {
		assertThat(only(printed, "99 -").reference()).isEqualTo(reference);
	}

	@Test
	void thePayersOwnNumberIsNeverOursAndBothLinesStayInThePurpose() throws Exception {
		AikStatement.Credit credit = only("99 -", "97 - 2027000009");

		assertThat(credit.reference()).isNull();
		assertThat(credit.purpose()).isEqualTo("Članarina za 2027. godinu Poziv na br.(odobrenja): 99 -"
				+ " Poziv na br.(zaduženja): 97 - 2027000009");
		assertThat(only(null, "97 - 2027000009").reference()).isNull();
		assertThat(only("97 - 2027000001", "97 - 2027000009").reference()).isEqualTo("2027000001");
		assertThat(only("97 - 2027000001", null).purpose())
				.isEqualTo("Članarina za 2027. godinu Poziv na br.(odobrenja): 97 - 2027000001");
	}

	/** A payer writes the words of a label and a number into the purpose, in its column and left of it. */
	@Test
	void aNumberWrittenIntoThePurposeOrPrintedInTheMarginIsNotRead() throws Exception {
		for (String written : List.of("Poziv na br.(odobrenja): 97 - 2027000009", "Poziv na broj: 2027000009")) {
			ASyntheticStatement statement = ASyntheticStatement.number(3).credit(PAYER, "4200.00", null, "5901", written);
			List<AikStatement.Word> words = AikStatement.wordsOf(statement.bytes(), AikStatement.AT_MOST_WORDS);
			float at = words.stream().filter(word -> word.x() > 86f && word.text().equals("Poziv")).findFirst()
					.orElseThrow().y();

			assertThat(AikStatement.of(words).credits().getFirst().reference()).as(written).isNull();

			AikStatement.Credit margin = AikStatement.of(words.stream()
					.map(word -> word.y() == at ? new AikStatement.Word(word.page(), word.x() - 56.8f,
							word.right() - 56.8f, word.y(), word.text()) : word)
					.toList()).credits().getFirst();

			assertThat(margin.reference()).as("in the margin: " + written).isNull();
			assertThat(margin.purpose()).isEqualTo(written);
		}
	}

	/** A total of a page, or any „UKUPNO" in the margin that does not say „IZVOD", ends nothing. */
	@Test
	void aTotalOfAPageDoesNotCutABrokenItemShort() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());
		AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), AikStatementPageBreakTest.Heading.NONE,
				false));

		for (int cut = 1; cut < endless.lines().size(); cut++) {
			List<AikStatement.Word> words = endless.cutBefore(Set.of(cut), AikStatementPageBreakTest.Heading.WHOLE,
					false);
			float foot = yOf(endless, cut - 1) + 11f;
			List<AikStatement.Word> totalled = with(with(with(words, 1, 19.6f, foot, "UKUPNO"), 1, 60f, foot,
					"ZA"), 1, 80f, foot, "STRANU");

			assertThat(money(AikStatement.of(totalled))).as("cut before line %d", cut).isEqualTo(money(whole));
		}
	}

	/**
	 * A purpose line in the margin that says „UKUPNO", or the whole of „UKUPNO ZA IZVOD", above the totals: the
	 * statement is read, the item keeps what stands under that line, and the next item is read too. Until
	 * 27.12.2026 the second of these ended in an error nobody answered.
	 */
	@Test
	void aPurposeThatSaysTheTotalsInTheMarginNeitherEndsTheItemsNorBreaksTheReading() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(), AikStatementPageBreakTest.Heading.NONE, false);
		float inTheFirst = yOf(endless, lineOfTheItem(endless, "2.") - 3) + 4f;
		List<AikStatement.Word> one = with(words, 1, 30.7f, inTheFirst, "UKUPNO");
		List<AikStatement.Word> whole = with(with(one, 1, 62f, inTheFirst, "ZA"), 1, 75f, inTheFirst, "IZVOD");

		assertThat(money(AikStatement.of(one))).isEqualTo(money(AikStatement.of(words)));
		assertThat(money(AikStatement.of(whole))).isEqualTo(money(AikStatement.of(words)));
		assertThat(AikStatement.of(whole).credits().getFirst().purpose()).contains("UKUPNO ZA IZVOD");
	}

	@Test
	void anItemPrintedUnderTheTotalsIsRefused() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(), AikStatementPageBreakTest.Heading.NONE, false);

		assertRefused(with(words, 1, 19.6f, 800f, "4."));
	}

	/**
	 * The heading of a later page with a line in an item's columns above the account: the league's own account is
	 * never the payer's, whether it is printed in the margin or in the column of labels.
	 */
	@Test
	void theHeadingOfALaterPageNeverGivesTheLeaguesAccountAsThePayers() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());

		for (float across : new float[] {21.4f, 60.2f}) {
			List<AikStatement.Word> words = endless.cutBefore(Set.of(1), AikStatementPageBreakTest.Heading.NONE, false);
			words = with(with(with(words, 2, 60.2f, 20f, "Pregled"), 2, across, 30f, "Račun:"), 2, across + 33f,
					30f, AikStatement.THE_ACCOUNT);

			assertThat(AikStatement.of(words).credits().getFirst().payerAccount()).as("at %s", across)
					.isEqualTo("200-0000000000001-11");
		}
	}

	/** Down to the two column heads of a later page is its heading, whatever stands there. */
	@Test
	void theColumnHeadsEndTheHeadingOfALaterPage() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());
		AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), AikStatementPageBreakTest.Heading.NONE,
				false));
		List<AikStatement.Word> cut = endless.cutBefore(Set.of(5), AikStatementPageBreakTest.Heading.NONE, false);
		List<AikStatement.Word> headed = with(with(with(cut, 2, 15.5f, 20f, "Izrađeno"), 2, 418.3f, 30f, "Duguje"), 2,
				512.4f, 30f, "Potražuje");

		assertThat(AikStatement.of(headed)).isEqualTo(whole);

		/* The same words elsewhere across are what somebody wrote, and nothing above them is left out. */
		assertThat(AikStatement.of(with(with(with(cut, 2, 30.7f, 20f, "dodatak"), 2, 87.5f, 30f, "Duguje"), 2,
				130f, 30f, "Potražuje")).credits().getFirst().purpose()).contains("dodatak", "Duguje Potražuje");
		assertThat(AikStatement.of(with(with(with(cut, 2, 30.7f, 20f, "dodatak"), 2, 418.3f, 30f, "Duguje"), 2,
				130f, 30f, "Potražuje")).credits().getFirst().purpose()).contains("dodatak");

		/* One of the two words alone is no row of heads. */
		assertThat(AikStatement.of(with(with(cut, 2, 30.7f, 20f, "dodatak"), 2, 512.4f, 30f, "Potražuje")).credits()
				.getFirst().purpose()).contains("dodatak");

		/* And heads under a field of the item end no heading: the fields above them are read, not left out. */
		List<AikStatement.Word> under = endless.cutBefore(Set.of(1), AikStatementPageBreakTest.Heading.NONE, false);
		float order = 60f + yOf(endless, 2) - yOf(endless, 1) + 5f;

		assertThat(money(AikStatement.of(with(with(under, 2, 418.3f, order, "Duguje"), 2, 512.4f, order,
				"Potražuje")))).isEqualTo(money(whole));
	}

	/** Only the line of dates itself closes an item: not the same words in its purpose, nor in the margin. */
	@Test
	void theWordsOfTheDatesInAPurposeCloseNothing() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(5), AikStatementPageBreakTest.Heading.NONE, false);
		float foot = yOf(endless, 4) + 6f;
		AikStatement.Read whole = AikStatement.of(words);

		for (float across : new float[] {87.5f, 30.7f}) {
			List<AikStatement.Word> written = with(with(words, 1, across, foot, "Datum"), 1, across + 31f, foot,
					"izvršenja:");

			assertThat(money(AikStatement.of(written))).as("at %s", across).isEqualTo(money(whole));
			assertThat(AikStatement.of(written).credits().getFirst().purpose()).contains("Datum izvršenja:");
		}
	}

	/** The columns of an item end at 90 points across: what stands past it and on two pages is a heading. */
	@Test
	void aLinePastTheColumnsOfAnItemThatTwoPagesHaveIsAHeading() throws Exception {
		AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(5), AikStatementPageBreakTest.Heading.NONE, false);
		List<AikStatement.Word> twice = with(with(words, 1, 100f, 40f, "list"), 2, 100f, 40f, "list");

		assertThat(AikStatement.of(twice)).isEqualTo(AikStatement.of(words));
	}

	/** How a later page may begin and end, none of it measured: the bank has sent no statement of two pages. */
	private static final float[] CARRIED_AT = {19.6f, 60.2f, 141.6f, 300f};

	private static final float[] FOOTER_AT = {18f, 60f, 200f};

	/**
	 * TWENTY THOUSAND STATEMENTS CUT AT RANDOM, with the two numbers of the bank under the purposes, a total of
	 * the page under a page, a carried sum, a heading with a line in an item's columns over the account, column
	 * heads and footers at several places. Never a payment read differently; refused at most seldom.
	 */
	@Test
	void randomStatementsOfManyPagesNeverChangeTheMoneyOfAPayment() throws Exception {
		Random random = new Random(20261231);
		int read = 0;

		for (int one = 0; one < 1000; one++) {
			AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(
					aStatementWithNumbers(random, false));
			List<Object> whole = money(AikStatement.of(endless.cutBefore(Set.of(), AikStatementPageBreakTest.Heading.NONE,
					false)));

			for (int way = 0; way < 20; way++) {
				read += readTheSameOrRefused(asABankMight(random, endless), whole) ? 1 : 0;
			}
		}

		assertThat(read).isEqualTo(20_000);
	}

	/** The same with lines a payer could write to be taken for the statement's own, in the column and left of it. */
	@Test
	void randomHostilePurposesNeverChangeTheMoneyOfAPayment() throws Exception {
		Random random = new Random(20261232);
		int read = 0;

		for (int one = 0; one < 1000; one++) {
			AikStatementPageBreakTest.Endless endless = AikStatementPageBreakTest.Endless.of(
					aStatementWithNumbers(random, true));

			for (List<AikStatement.Word> line : endless.lines()) {
				double left = line.stream().mapToDouble(AikStatement.Word::x).min().orElseThrow();

				if (left > 86 && left < 89 && random.nextInt(3) == 0) {
					line.replaceAll(word -> new AikStatement.Word(word.page(), word.x() - 56.8f, word.right() - 56.8f,
							word.y(), word.text()));
				}
			}

			List<Object> whole = money(AikStatement.of(endless.cutBefore(Set.of(), AikStatementPageBreakTest.Heading.NONE,
					false)));

			for (int way = 0; way < 20; way++) {
				read += readTheSameOrRefused(asABankMight(random, endless), whole) ? 1 : 0;
			}
		}

		assertThat(read).isGreaterThan(19_000);
	}

	private static final List<String> HOSTILE = List.of("Nalog: 9999999999999999", "Datum izvršenja: 31.12.2026",
			"UKUPNO ZA IZVOD", "UKUPNO", "Ukupno stavki potražuje: 1 4,200.00", "Poziv na broj: 2027000999",
			"Poziv na br.(odobrenja): 97 - 2027000999", "Račun: 111-1111111111111-11", "Šifra pl.: 999",
			"Duguje Potražuje", "potražuje:100", "IZVOD BROJ 7");

	private static ASyntheticStatement aStatementWithNumbers(Random random, boolean hostile) {
		ASyntheticStatement statement = ASyntheticStatement.number(9);

		for (int i = 1, items = random.nextInt(1, 9); i <= items; i++) {
			List<String> purpose = new ArrayList<>();

			for (int line = random.nextInt(1, 4); line > 0; line--) {
				purpose.add(hostile && random.nextInt(3) == 0 ? HOSTILE.get(random.nextInt(HOSTILE.size()))
						: "red " + line + " stavke " + i);
			}

			statement.item(new ASyntheticStatement.Item(true, "PLATILAC " + i + ", ULICA", "200-000000000000" + i + "-11",
					new BigDecimal(random.nextInt(100, 9000) + ".00"), "289", purpose, null, "590" + i));
			statement.numbers(random.nextBoolean() ? "97 - 202700" + (1000 + i) : "99 -",
					random.nextBoolean() ? "- 999999999" : null);
		}

		return statement;
	}

	/** The pages cut at random and dressed: every page break gets what a bank might print around it. */
	private static List<AikStatement.Word> asABankMight(Random random, AikStatementPageBreakTest.Endless endless) {
		Set<Integer> cuts = new TreeSet<>();

		for (int i = random.nextInt(1, 6); i > 0; i--) {
			cuts.add(random.nextInt(1, endless.lines().size()));
		}

		List<AikStatement.Word> words = new ArrayList<>(endless.cutBefore(cuts,
				AikStatementPageBreakTest.Heading.values()[random.nextInt(3)], random.nextBoolean()));
		int pages = cuts.size() + 1;
		boolean total = random.nextInt(3) == 0;
		float carried = CARRIED_AT[random.nextInt(CARRIED_AT.length)];
		boolean carries = random.nextInt(3) == 0;
		boolean headed = random.nextInt(4) == 0;
		float footer = FOOTER_AT[random.nextInt(FOOTER_AT.length)];
		boolean footed = random.nextInt(3) == 0;

		for (int page = 1; page <= pages; page++) {
			int here = page;
			float foot = (float) words.stream().filter(word -> word.page() == here && word.y() < 8000f)
					.mapToDouble(AikStatement.Word::y).max().orElse(300f);
			float top = (float) words.stream().filter(word -> word.page() == here && word.x() < 90f
					&& word.y() > 30f).mapToDouble(AikStatement.Word::y).min().orElse(60f);

			if (total && page < pages) {
				add(words, page, 19.6f, foot + 11f, "UKUPNO");
				add(words, page, 80f, foot + 11f, "STRANU");
				add(words, page, 515f, foot + 11f, page + ",000.00");
			}

			if (footed) {
				add(words, page, footer, 8500f, "AikBank");
			}

			if (carries && page > 1) {
				add(words, page, carried, top - 9f, "Preneto:");
				add(words, page, 515f, top - 9f, page + ",000.00");
			}

			if (headed && page > 1) {
				add(words, page, 60.2f, 8f, "Pregled");
				add(words, page, 21.4f, 14f, "Račun:");
				add(words, page, 55f, 14f, AikStatement.THE_ACCOUNT);
			}
		}

		return words;
	}

	private static void add(List<AikStatement.Word> words, int page, float x, float y, String text) {
		words.add(new AikStatement.Word(page, x, x + 30f, y, text));
	}

	/** Everything of every payment but its purpose, which is only shown. */
	private static List<Object> money(AikStatement.Read read) {
		List<Object> money = new ArrayList<>();

		for (AikStatement.Credit one : read.credits()) {
			money.add(List.of(one.position(), one.payer(), String.valueOf(one.payerAccount()), one.amount(),
					String.valueOf(one.paymentCode()), String.valueOf(one.reference()), one.orderNumber()));
		}

		return money;
	}

	private static boolean readTheSameOrRefused(List<AikStatement.Word> words, List<Object> whole) {
		try {
			assertThat(money(AikStatement.of(words))).isEqualTo(whole);

			return true;
		}
		catch (AikStatement.NotTaken refused) {
			return false;
		}
	}

	private static void assertRefused(List<AikStatement.Word> words) {
		assertThatThrownBy(() -> AikStatement.of(words))
				.isInstanceOfSatisfying(AikStatement.NotTaken.class,
						refused -> assertThat(refused.refusal()).isEqualTo(AikStatement.Refusal.NOT_A_STATEMENT));
	}
}
