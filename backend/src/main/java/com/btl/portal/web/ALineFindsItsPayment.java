package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * A LINE OF A BANK STATEMENT CONFIRMED ONTO A PAYMENT IS BOUND TO IT, THE NEW ONE AND THE ONE THAT ALREADY STOOD.
 *
 * <p>The owner, 20.12.2026 (PDL, „Potvrda stavke izvoda koja nađe već upisanu uplatu veže stavku za tu uplatu”):
 * „Menja zatečeno pravilo „samo nova uplata ide na stavku”.” Until then a confirmation that found the season's payment
 * standing (the harmless repeat, 200) left the line free, and once that payment was cancelled leaving its surplus
 * („višak knjižen u balans ostaje”), the same line could be confirmed into a new payment and credit the same money a
 * second time: the narrow second round of the review of PR 936 measured a balance of 700 go to 2500.
 *
 * <p><b>ONLY WHILE NO OTHER LINE IS BOUND TO THAT PAYMENT.</b> This is the coordinator's derivation, not the owner's
 * words: the decision is about the same money found a second time, and a payment that already carries a line of its
 * own was paid by THAT line. A second line is a second transfer, and bound to a payment it did not pay it would vanish
 * from the lines that wait while the money stands in the bank. So such a line is left as it was, and the caller says
 * what it always said.
 *
 * <p><b>A PERSON'S CONFIRMATION, AND NOT THE BOOKING A STATEMENT DOES BY ITSELF.</b> The payments screen's „Potvrdi”
 * ({@link PaymentApi}) asks this. {@link StatementApi} still books a line onto a new payment only and leaves a line
 * whose member already holds the season waiting as „Već evidentirano”, for a person to look at: the owner, 27.11.2026,
 * „stavka čeka i nudi „Drugi član”, a ne „Već evidentirano”, jer adresa ume da nosi ime aktivnog člana dok je uplatio
 * neko drugi”, which a binding at the load would decide for him (measured: five cases of {@code StatementApiTest}
 * fall, among them that very one). The decision speaks of „Potvrda”, which is the press.
 */
final class ALineFindsItsPayment {

	private ALineFindsItsPayment() {
	}

	/**
	 * Binds the line to the payment unless another line is bound to it already.
	 *
	 * @return whether the line is now the payment's
	 */
	static boolean bound(JdbcClient db, long line, long payment) {
		return db.sql("update bank_statement_line set payment_id = ?, waits_because = null where id = ?"
						+ " and not exists (select 1 from bank_statement_line other where other.payment_id = ?"
						+ " and other.id <> ?)")
				.params(payment, line, payment, line)
				.update() == 1;
	}
}
