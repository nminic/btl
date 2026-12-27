package com.btl.portal.domain.statement;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A STATEMENT THAT RUNS ONTO A SECOND PAGE. Every statement the bank has sent so far is one page, so how it breaks a
 * long one is not measured. What is asked here holds however it does: the statement is read exactly as the same
 * items on one page read, or it is refused whole.
 *
 * <p>The pages are made by cutting the words of one endless page before a chosen line, with or without the page's
 * heading printed again and a footer under each page.
 */
class AikStatementPageBreakTest {

	/** Above this the words of the first page are its heading; the first item stands at 243.8. */
	static final float UNDER_THE_HEADING = 236f;

	enum Heading {
		/** The next page starts straight with what did not fit. */
		NONE,
		/** The line at the top only, with „Strana". */
		THE_PAGE_NUMBER,
		/** The whole heading of the first page: the bank, the account and the two column heads. */
		WHOLE
	}

	/** One statement on one endless page, with its lines. */
	record Endless(List<AikStatement.Word> heading, List<List<AikStatement.Word>> lines) {

		static Endless of(ASyntheticStatement statement) throws AikStatement.NotTaken {
			List<AikStatement.Word> words = AikStatement.wordsOf(statement.onOneEndlessPage().bytes(),
					AikStatement.AT_MOST_WORDS);
			List<AikStatement.Word> heading = words.stream().filter(word -> word.y() < UNDER_THE_HEADING).toList();
			List<AikStatement.Word> below = words.stream().filter(word -> word.y() >= UNDER_THE_HEADING)
					.sorted(Comparator.comparingDouble(AikStatement.Word::y)).toList();
			List<List<AikStatement.Word>> lines = new ArrayList<>();
			float at = -100;

			for (AikStatement.Word word : below) {
				if (word.y() - at > 2.5f) {
					lines.add(new ArrayList<>());
					at = word.y();
				}

				lines.getLast().add(word);
			}

			return new Endless(heading, lines);
		}

		/** The same words with a new page starting before each of these lines. */
		List<AikStatement.Word> cutBefore(Set<Integer> cuts, Heading again, boolean footer) {
			List<AikStatement.Word> words = new ArrayList<>(heading);
			int page = 1;
			float up = 0;

			for (int i = 0; i < lines.size(); i++) {
				if (cuts.contains(i)) {
					if (footer) {
						footer(words, page);
					}

					page++;
					float top = again == Heading.WHOLE ? 243.8f : 60f;
					up = lines.get(i).getFirst().y() - top;

					for (AikStatement.Word word : heading) {
						if (again == Heading.WHOLE || again == Heading.THE_PAGE_NUMBER && word.y() < 30) {
							words.add(new AikStatement.Word(page, word.x(), word.right(), word.y(), word.text()));
						}
					}
				}

				for (AikStatement.Word word : lines.get(i)) {
					words.add(new AikStatement.Word(page, word.x(), word.right(), word.y() - up, word.text()));
				}
			}

			if (footer) {
				footer(words, page);
			}

			return words;
		}

		/** At one place on every page, as a footer stands; far below, because the endless page is long. */
		private static void footer(List<AikStatement.Word> words, int page) {
			words.add(new AikStatement.Word(page, 15.5f, 60f, 9000f, "Asseco"));
			words.add(new AikStatement.Word(page, 334.7f, 360f, 9000f, "Strana:"));
			words.add(new AikStatement.Word(page, 362f, 368f, 9000f, String.valueOf(page)));
		}
	}

	static ASyntheticStatement threeItems() {
		return ASyntheticStatement.number(8)
				.item(new ASyntheticStatement.Item(true, "PRVI PLATILAC, ULICA", "200-0000000000001-11",
						new BigDecimal("4200.00"), "289", List.of("Članarina", "za 2027."), "2027000001", "5901"))
				.item(new ASyntheticStatement.Item(true, "DRUGI PLATILAC, ULICA", "160-0000000000002-22",
						new BigDecimal("3600.00"), "221", List.of("Članarina", "drugi red", "treći red"),
						"2027000002", "5902"))
				.fee("19.50", "(3)");
	}

	/**
	 * EVERY PLACE A PAGE CAN END, with every heading and with and without a footer: inside an item, between two
	 * items, before the totals and inside them. Each reads the same.
	 */
	@Test
	void aStatementCutBeforeAnyOneLineReadsAsItDidOnOnePage() throws Exception {
		Endless endless = Endless.of(threeItems());
		AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), Heading.NONE, false));

		assertThat(whole.credits()).extracting(AikStatement.Credit::reference)
				.containsExactly("2027000001", "2027000002");
		assertThat(whole.credits().getFirst().purpose()).isEqualTo("Članarina za 2027.");

		for (Heading again : Heading.values()) {
			for (boolean footer : new boolean[] {false, true}) {
				for (int cut = 1; cut < endless.lines().size(); cut++) {
					assertThat(AikStatement.of(endless.cutBefore(Set.of(cut), again, footer)))
							.as("before line %d, %s, footer %s", cut, again, footer).isEqualTo(whole);
				}
			}
		}
	}

	/** One item over three and over four pages, and one whose dates never come, which is refused. */
	@Test
	void anItemCutMoreThanOnceIsPutTogetherAndOneWithoutItsDatesIsRefused() throws Exception {
		Endless endless = Endless.of(threeItems());
		AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), Heading.NONE, false));

		assertThat(AikStatement.of(endless.cutBefore(Set.of(1, 3), Heading.WHOLE, false))).isEqualTo(whole);
		assertThat(AikStatement.of(endless.cutBefore(Set.of(1, 2, 3), Heading.THE_PAGE_NUMBER, true)))
				.isEqualTo(whole);

		List<AikStatement.Word> words = endless.cutBefore(Set.of(3), Heading.NONE, false);
		AikStatement.Word dates = words.stream().filter(word -> word.page() == 2 && word.text().equals("Datum"))
				.findFirst().orElseThrow();

		assertRefused(words.stream().filter(word -> word.page() != 2 || word.y() != dates.y()).toList());
	}

	/**
	 * A PURPOSE ALSO PRINTS OUTSIDE THE COLUMNS OF AN ITEM (one real item has a line at x=31). In the middle of a
	 * broken item, at the foot of its page and at the head of the next one, where it cannot be told from a heading,
	 * such a line stays with it. Nothing is dropped from the payment.
	 */
	@Test
	void aLineOutsideTheColumnsIsNeverDroppedFromABrokenItem() throws Exception {
		Endless endless = Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(5), Heading.NONE, false);
		float last = yOf(endless, 4);

		AikStatement.Read between = AikStatement.of(with(words, 1, 30.72f, last - 6f, "dodatak"));

		assertThat(between.credits().getFirst().purpose()).isEqualTo("dodatak Članarina za 2027.");

		assertThat(AikStatement.of(with(words, 1, 30.72f, last + 6f, "dodatak")).credits().getFirst().purpose())
				.isEqualTo("Članarina dodatak za 2027.");

		assertThat(purposeOfTheFirst(with(words, 2, 30.72f, 50f, "dodatak"))).isEqualTo("Članarina dodatak za 2027.");
	}

	/**
	 * What is left out is a line that another page has at the same place, word for word but for the number of the
	 * page. The same words lower down or further right, other words and another number are not it: at the foot
	 * they stay with the item.
	 */
	@Test
	void onlyALineThatAnotherPageHasAtTheSamePlaceIsAHeadingOrAFooter() throws Exception {
		Endless endless = Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(5), Heading.NONE, false);
		float foot = yOf(endless, 4) + 40f;
		List<AikStatement.Word> footed = with(words, 1, 15.5f, foot, "list");

		assertThat(purposeOfTheFirst(with(footed, 2, 15.5f, foot, "list"))).isEqualTo("Članarina za 2027.");
		assertThat(purposeOfTheFirst(with(with(with(with(words, 1, 15.5f, foot, "Strana:"), 1, 50f, foot, "1"), 2,
				15.5f, foot, "Strana:"), 2, 50f, foot, "2"))).isEqualTo("Članarina za 2027.");

		assertThat(purposeOfTheFirst(footed)).isEqualTo("Članarina list za 2027.");
		assertThat(purposeOfTheFirst(with(footed, 1, 15.5f, foot + 20f, "list"))).contains("list");
		assertThat(purposeOfTheFirst(with(footed, 2, 15.5f, foot + 20f, "list"))).contains("list");
		assertThat(purposeOfTheFirst(with(footed, 2, 25f, foot, "list"))).contains("list");
		assertThat(purposeOfTheFirst(with(footed, 2, 15.5f, foot, "nešto"))).contains("list");
		assertThat(purposeOfTheFirst(with(with(words, 1, 15.5f, foot, "list 1"), 2, 15.5f, foot, "list 2")))
				.contains("list 1");

		/* The same at the head of the next page, where what is not surely the heading stays with the item. */
		List<AikStatement.Word> headed = with(words, 2, 15.5f, 40f, "list");

		assertThat(purposeOfTheFirst(with(headed, 1, 15.5f, 40f, "list"))).isEqualTo("Članarina za 2027.");
		assertThat(purposeOfTheFirst(headed)).contains("list");
		assertThat(purposeOfTheFirst(with(headed, 1, 15.5f, 30f, "list"))).contains("list");
		assertThat(purposeOfTheFirst(with(headed, 1, 25f, 40f, "list"))).contains("list");
		assertThat(purposeOfTheFirst(with(headed, 1, 15.5f, 40f, "nešto"))).contains("list");
	}

	/** The same words with a line of an item beyond them, on the other page, are not a heading or a footer. */
	@Test
	void theSameLineInsideAnItemOfAnotherPageIsNoHeadingAndNoFooter() throws Exception {
		Endless endless = Endless.of(threeItems());
		List<AikStatement.Word> words = endless.cutBefore(Set.of(5), Heading.NONE, false);
		List<AikStatement.Word> twice = with(with(words, 1, 15.5f, 500f, "list"), 2, 15.5f, 500f, "list");

		assertThat(purposeOfTheFirst(twice)).isEqualTo("Članarina za 2027.");
		assertThat(purposeOfTheFirst(with(twice, 2, 60.2f, 520f, "još"))).contains("list");

		List<AikStatement.Word> headed = with(with(words, 1, 15.5f, 40f, "list"), 2, 15.5f, 40f, "list");

		assertThat(purposeOfTheFirst(with(headed, 1, 60.2f, 30f, "još"))).contains("list");
	}

	private static String purposeOfTheFirst(List<AikStatement.Word> words) throws AikStatement.NotTaken {
		return AikStatement.of(words).credits().getFirst().purpose();
	}

	/**
	 * Under its dates nothing more of an item can stand, on that page or on the next: a field there belongs to
	 * nobody, and a line that names none is a footer or the top of a page and is left out.
	 */
	@Test
	void aFieldUnderTheDatesOfABrokenPageIsRefusedAndAnyOtherLineIsLeftOut() throws Exception {
		Endless endless = Endless.of(threeItems());
		int second = lineOfTheItem(endless, "2.");
		List<AikStatement.Word> words = endless.cutBefore(Set.of(second), Heading.NONE, false);
		float under = yOf(endless, second - 1) + 12f;

		assertThat(AikStatement.of(with(words, 1, 60.2f, under, "još"))).isEqualTo(AikStatement.of(words));
		assertRefused(with(words, 1, 61.4f, under, "Nalog:"));
	}

	/** A page in the middle of an item with nothing on it but the heading of a page. */
	@Test
	void anItemGoesOnOverAPageWithNothingButItsHeading() throws Exception {
		Endless endless = Endless.of(threeItems());
		AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), Heading.NONE, false));
		List<AikStatement.Word> words = new ArrayList<>(endless.cutBefore(Set.of(5), Heading.WHOLE, false).stream()
				.map(word -> word.page() == 1 ? word
						: new AikStatement.Word(3, word.x(), word.right(), word.y(), word.text()))
				.toList());

		for (AikStatement.Word word : endless.heading()) {
			words.add(new AikStatement.Word(2, word.x(), word.right(), word.y(), word.text()));
		}

		assertThat(AikStatement.of(words)).isEqualTo(whole);
	}

	/** No item and no totals either. */
	@Test
	void aPageOfAHeadingAloneIsRefused() throws Exception {
		assertRefused(Endless.of(threeItems()).heading());
	}

	/** Nothing after the last item of a page: no next item and no totals. */
	@Test
	void aPageThatEndsWithNothingAfterItIsRefused() throws Exception {
		Endless endless = Endless.of(threeItems());

		assertRefused(endless.cutBefore(Set.of(), Heading.NONE, false).stream()
				.filter(word -> !word.text().equals("UKUPNO")).toList());
	}

	/**
	 * The same at the top of a page whose item above was already closed by its dates: a field there would be a
	 * layout with something printed under the dates, and a bare line is not one.
	 */
	@Test
	void aFieldAtTheTopOfAPageThatNoItemAccountsForIsRefused() throws Exception {
		Endless endless = Endless.of(threeItems());
		int second = lineOfTheItem(endless, "2.");
		List<AikStatement.Word> words = endless.cutBefore(Set.of(second), Heading.WHOLE, false);

		assertThat(AikStatement.of(with(words, 2, 87.5f, 232f, "2027000009"))).isEqualTo(AikStatement.of(words));
		assertRefused(with(words, 2, 61.4f, 232f, "Nalog:"));
	}

	/**
	 * The heading of a later page may print its account in the column of an item's labels, where it looks like a
	 * field. It refuses nothing, also when the item above it was closed by its dates on the page before.
	 */
	@Test
	void anAccountOfAHeadingInTheColumnOfLabelsRefusesNothing() throws Exception {
		Endless endless = Endless.of(threeItems());
		AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), Heading.NONE, false));
		int second = lineOfTheItem(endless, "2.");

		for (int cut : new int[] {second, second - 2}) {
			List<AikStatement.Word> words = endless.cutBefore(Set.of(cut), Heading.WHOLE, false);
			float at = words.stream().filter(word -> word.page() == 2 && word.text().equals("Račun:")
					&& word.x() < 40).findFirst().orElseThrow().y();
			List<AikStatement.Word> moved = words.stream()
					.map(word -> word.page() == 2 && word.y() == at && word.x() < 300
							? new AikStatement.Word(2, word.x() + 38.8f, word.right() + 38.8f, word.y(), word.text())
							: word)
					.toList();

			assertThat(AikStatement.of(moved)).as("cut before line %d", cut).isEqualTo(whole);
		}
	}

	/**
	 * RANDOM STATEMENTS CUT AT RANDOM, three thousand of them: any number of items up to twelve, with and without
	 * a reference, purposes of one to six lines, up to five cuts.
	 */
	@Test
	void randomStatementsCutAnywhereAreReadExactlyOrRefused() throws Exception {
		Random random = new Random(20261227);
		int read = 0;

		for (int one = 0; one < 100; one++) {
			Endless endless = Endless.of(aRandomStatement(random));
			AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), Heading.NONE, false));

			for (int way = 0; way < 30; way++) {
				Set<Integer> cuts = new TreeSet<>();

				for (int i = random.nextInt(1, 6); i > 0; i--) {
					cuts.add(random.nextInt(1, endless.lines().size()));
				}

				List<AikStatement.Word> words = endless.cutBefore(cuts,
						Heading.values()[random.nextInt(3)], random.nextBoolean());

				if (readTheSameOrRefused(words, whole)) {
					read++;
				}
			}
		}

		assertThat(read).as("every one of these is put together").isEqualTo(3000);
	}

	/**
	 * The same with some purpose lines printed far left of an item's columns, as one real line is: now a cut may
	 * be refused, and still nothing is ever read differently.
	 */
	@Test
	void randomStatementsWithLinesOutsideTheColumnsAreNeverReadDifferently() throws Exception {
		Random random = new Random(7);
		int read = 0;

		for (int one = 0; one < 100; one++) {
			Endless endless = Endless.of(aRandomStatement(random));

			for (List<AikStatement.Word> line : endless.lines()) {
				if (line.stream().anyMatch(word -> word.text().equals("red")) && random.nextInt(3) == 0) {
					line.replaceAll(word -> new AikStatement.Word(word.page(), word.x() - 56.8f,
							word.right() - 56.8f, word.y(), word.text()));
				}
			}

			AikStatement.Read whole = AikStatement.of(endless.cutBefore(Set.of(), Heading.NONE, false));

			for (int way = 0; way < 30; way++) {
				Set<Integer> cuts = new TreeSet<>();

				for (int i = random.nextInt(1, 6); i > 0; i--) {
					cuts.add(random.nextInt(1, endless.lines().size()));
				}

				if (readTheSameOrRefused(endless.cutBefore(cuts, Heading.values()[random.nextInt(3)],
						random.nextBoolean()), whole)) {
					read++;
				}
			}
		}

		assertThat(read).as("most cuts are read, or the property says nothing").isGreaterThan(1500);
	}

	private static ASyntheticStatement aRandomStatement(Random random) {
		ASyntheticStatement statement = ASyntheticStatement.number(9);
		int items = random.nextInt(1, 13);

		for (int i = 1; i <= items; i++) {
			List<String> purpose = new ArrayList<>();

			for (int line = random.nextInt(1, 7); line > 0; line--) {
				purpose.add("red " + line + " stavke " + i);
			}

			if (random.nextInt(5) == 0) {
				statement.fee("19.50", "(" + i + ")");
				continue;
			}

			statement.item(new ASyntheticStatement.Item(true, "PLATILAC " + i + ", ULICA",
					"200-000000000000" + (i % 10) + "-11", new BigDecimal(random.nextInt(100, 9000) + ".00"), "289",
					purpose, random.nextBoolean() ? "202700" + (1000 + i) : null, "590" + i));
		}

		return statement;
	}

	static float yOf(Endless endless, int line) {
		return endless.lines().get(line).getFirst().y();
	}

	static List<AikStatement.Word> with(List<AikStatement.Word> words, int page, float x, float y,
			String text) {
		List<AikStatement.Word> more = new ArrayList<>(words);
		more.add(new AikStatement.Word(page, x, x + 30f, y, text));

		return more;
	}

	/** Whether it was read; a reading that is not the whole one fails the case. */
	private static boolean readTheSameOrRefused(List<AikStatement.Word> words, AikStatement.Read whole) {
		try {
			assertThat(AikStatement.of(words)).isEqualTo(whole);

			return true;
		}
		catch (AikStatement.NotTaken refused) {
			return false;
		}
	}

	static int lineOfTheItem(Endless endless, String first) {
		for (int i = 0; i < endless.lines().size(); i++) {
			if (endless.lines().get(i).stream().anyMatch(word -> word.x() < 40 && word.text().equals(first))) {
				return i;
			}
		}

		throw new AssertionError("no line of " + first);
	}

	private static void assertRefused(List<AikStatement.Word> words) {
		assertThatThrownBy(() -> AikStatement.of(words))
				.isInstanceOfSatisfying(AikStatement.NotTaken.class,
						refused -> assertThat(refused.refusal()).isEqualTo(AikStatement.Refusal.NOT_A_STATEMENT));
	}
}
