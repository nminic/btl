package com.btl.portal.domain.words;

/**
 * WHICH FORM A SERBIAN NOUN TAKES BESIDE A NUMBER, by the rules of CLDR that {@code Intl.PluralRules} applies on the
 * screen ({@code frontend/src/i18n/translate.ts}): one when the number ends in 1 but not in 11, few when it ends in
 * 2, 3 or 4 but not in 12, 13 or 14, other for the rest.
 *
 * <p><b>Beside a number written with decimals the noun agrees with the decimals</b> (owner, 27.12.2026: „Mislim da
 * treba da piše 2.23 boda. Obrati pažnju na gramatiku. Ovo vazi za sva mesta na sajtu."): „2,21 bod", „2,23 boda",
 * „1,05 bodova", „2,00 bodova".
 */
public enum SerbianNoun {

	ONE, FEW, OTHER;

	/** The form beside a whole number that is written without decimals. */
	public static SerbianNoun of(long count) {
		long last = count % 10;
		long lastTwo = count % 100;

		if (last == 1 && lastTwo != 11) {
			return ONE;
		}

		return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? FEW : OTHER;
	}

	/**
	 * The form beside a figure that carries decimals, read off the figure AS IT IS WRITTEN, so the noun cannot agree
	 * with a number rounded some other way than the one the reader sees.
	 *
	 * @param figure a number written with the comma Serbian writes a decimal with, „2,23"
	 */
	public static SerbianNoun beside(String figure) {
		int mark = figure.lastIndexOf(',');

		if (mark < 0) {
			throw new IllegalArgumentException("no decimals are written in " + figure);
		}

		return of(Long.parseLong(figure.substring(mark + 1)));
	}
}
