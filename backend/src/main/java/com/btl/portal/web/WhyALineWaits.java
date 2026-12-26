package com.btl.portal.web;

/**
 * WHAT A LINE OF A BANK STATEMENT THAT WAITS IS PROPOSED AS, AND WHY, in the words the screen is told.
 *
 * <p>The owner, 19.12.2026 (PDL „Ekran „Takmičari” u administraciji”): „Uvoz izvoda ne knjiži ništa sam. Sve stavke
 * idu u predlog; pouzdano uparene se potvrđuju jednim klikom („Potvrdi sve pouzdane (N)”).” So every line that is
 * neither booked nor set aside waits, and each is one of three: {@link #RELIABLE}, the one word that lets it into
 * the group confirmation; {@link #NOBODY_NAMED}, „Verovatno nije članarina”; and every other word here, „Ručna
 * provera”, with the check that sent it there. {@link StatementApi} asks them in the order they stand below and
 * answers the first.
 *
 * <p><b>Read whenever the line is shown, and kept nowhere</b> (V127): what sends a line to a person is what the man
 * holds today, so a reason kept from the day of the taking would be a second home of a fact that moves.
 *
 * <p><b>One home on the server and one floor under the screen:</b> the Payments screen and the window of the
 * statement answer each word with a sentence ({@code frontend/src/pages/admin/statement.test.ts} reads this file).
 * They are a class of their own and not on {@link StatementApi} because none of them is a refusal: the route
 * answers 200 with them, and {@code refusals.test.ts} reads every constant of a route as one.
 */
final class WhyALineWaits {

	/**
	 * Pouzdano: what booked itself until 19.12.2026 and does not any more (a reference of the season naming a
	 * member, or the payer's name being exactly one member with a number; in dinars; exactly the expected amount),
	 * with nothing that sends it to a person below.
	 */
	static final String RELIABLE = "reliable";

	/**
	 * „Verovatno nije članarina”: neither the reference nor the payer's name answers to any member or registration
	 * (owner, 20.12.2026, phase 3 (e): „bez spiska reči u svrsi”). A proposal only; it is closed by „Nije
	 * članarina”.
	 */
	static final String NOBODY_NAMED = "nobodyNamed";

	/**
	 * The line named somebody and was unbound from every one it named (owner, 20.12.2026: „stavka izvoda se vraća u
	 * „Ručnu proveru””).
	 */
	static final String UNBOUND = "unbound";

	/**
	 * A man the line named was deleted. Said of a line that names nobody now: „ako se član obriše, stavka ostaje bez
	 * kandidata u „Ručnoj proveri”” (owner, 20.12.2026, phase 3 (a)); not {@link #NOBODY_NAMED}, which is a line that
	 * never named anybody (phase 3 (e)). Said too of a line that would otherwise be {@link #RELIABLE} for whoever it
	 * names now, a namesake who was suggested beside him or who registered since (review of PR 1062, N2), and of one a
	 * person had unbound from him. The difference is the only thing kept of him, the line and the moment he went
	 * ({@code bank_statement_line_man_gone}, V127) or the unbinding with nobody in it, and not who he was.
	 */
	static final String PAIRED_MEMBER_LEFT = "pairedMemberLeft";

	/** It carries a reference that is not ten digits or names no member; a line with a reference is not read by the name. */
	static final String UNKNOWN_REFERENCE = "unknownReference";

	/** Ten digits whose year is not the season the line was taken for. */
	static final String ANOTHER_SEASON = "anotherSeason";

	/**
	 * No reference, and the payer's name is two members or more, or a name found only inside the payer's text
	 * (PDL, 26.11.2026 and 27.11.2026).
	 */
	static final String NO_REFERENCE = "noReference";

	/**
	 * No reference, and the payer's name is exactly one registration that has no member number yet: „Uplata od
	 * prijave bez članskog broja, prepoznata samo po imenu, ide na ručnu proveru” (owner, 20.12.2026, phase 3 (b),
	 * after 27.11.2026: a booking in error would spend a number, and numbers are not given back).
	 */
	static final String NO_NUMBER = "noNumber";

	/**
	 * The line was taken for a season that is no longer the one on sale: a confirmation buys the season on sale on
	 * the day of the click, and such a line „nikad ne ulazi u grupnu potvrdu” (owner, 20.12.2026, phase 3 (d)).
	 */
	static final String NOT_THE_SEASON_ON_SALE = "notTheSeasonOnSale";

	/** The member it names pays in euro, and this account holds dinars. */
	static final String NOT_IN_DINARS = "notInDinars";

	/** Less or more than the label „Očekivan iznos" says he sends. */
	static final String NOT_THE_EXPECTED_AMOUNT = "notTheExpectedAmount";

	/**
	 * A payment of his for the season stands without its membership (a season he left): „ako osoba za istu sezonu
	 * već ima … evidentiranu uplatu …, nova stavka ide na ručnu proveru” (owner, 19.12.2026).
	 */
	static final String A_PAYMENT_STANDS = "aPaymentStands";

	/**
	 * The season holds only a cancelled payment of his: „Sezona u kojoj član ima samo storniranu uplatu: nova stavka
	 * ide na ručnu proveru.” (owner, 20.12.2026, phase 3 (c)).
	 */
	static final String A_CANCELLED_PAYMENT = "aCancelledPayment";

	/**
	 * Another line that waits is paired with the same man for the same season: „Dve različite stavke izvoda za
	 * istog takmičara i istu sezonu idu obe na ručnu proveru” (owner, 20.12.2026, R4, 2).
	 */
	static final String TWO_LINES = "twoLines";

	private WhyALineWaits() {
	}
}
