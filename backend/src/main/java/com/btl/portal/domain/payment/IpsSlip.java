package com.btl.portal.domain.payment;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * THE PAYMENT SLIP A MEMBER FROM SERBIA IS SENT, AS THE SERVER WRITES IT: who the money goes to,
 * and the NBS IPS text the QR code carries.
 *
 * <p><b>The same slip the page „Moja članarina" draws, and that is measured, not hoped.</b> The
 * owner, 23.10.2026 (PDL „Poruka posle potvrde adrese i rok nedovršene registracije"): a member from
 * Serbia is sent the payment details with the IPS QR code attached. The page builds the same text in
 * {@code frontend/src/data/paymentQr.ts} ({@code ipsPayload}), so there are two writers of one
 * string, in two languages. Neither can read the other, so they meet on a file:
 * {@code frontend/src/data/ipsSlipBothSidesWrite.json} holds the payee and a set of slips with the
 * text each must come out as, {@code IpsSlipTest} requires this class to write exactly that, and
 * {@code paymentQrMatchesTheServer.test.ts} requires {@code ipsPayload} to. Edited on one side
 * alone, the file fails on the other.
 *
 * <p><b>What it does NOT share with the page is the amount</b>, and that is the owner's decision
 * of 26.09.2026, chosen with my recommendation, rather than a drift: the code is minted on the
 * amount less the balance. The server works that
 * amount out ({@code MembershipInvoice}); the page still quotes the full price of the period, which
 * is a fault of the page against the same decision and is mended as its own piece of work (PDL,
 * 24.10.2026). The FORM of the text, given an amount, is what both sides hold to.
 */
public final class IpsSlip {

	/** The payee, as the page names it in the code (owner, 31.07.2026). */
	public static final String RECIPIENT_NAME = "Sportsko udruženje BTL";

	/** The seat, which the slip in writing carries beside the name and the code does not. */
	public static final String RECIPIENT_ADDRESS = "Bulevar Arsenija Čarnojevića 77, 11070 Novi Beograd";

	/** The association's dinar account, in the eighteen digits IPS reads. */
	public static final String RECIPIENT_ACCOUNT = "105000000000328471";

	/**
	 * Where a member abroad sends his PayPal payment (owner, 27.09.2026), the address the page
	 * calls {@code PAYPAL_ADDRESS}.
	 */
	public static final String PAYPAL_ADDRESS = "info@balkanskatrkackaliga.net";

	/** IPS's own code for a payment of this kind, the {@code SF} tag the page writes too. */
	private static final String PAYMENT_CODE = "289";

	/** The longest the payer field may be, in characters. */
	private static final int PAYER_LONGEST = 70;

	private IpsSlip() {
	}

	/** What the money is for, in the words the statement carries: „Članarina za 2027. godinu". */
	public static String purpose(int season) {
		return "Članarina za " + season + ". godinu";
	}

	/**
	 * The account as a person reads it off a slip, „105-0000000003284-71": the bank, the
	 * account and the control number, which is how the owner's text writes it.
	 */
	public static String accountAsWritten() {
		return RECIPIENT_ACCOUNT.substring(0, 3) + "-" + RECIPIENT_ACCOUNT.substring(3, 16) + "-"
				+ RECIPIENT_ACCOUNT.substring(16);
	}

	/** The payee in one line, name and seat, as the owner's text writes the recipient. */
	public static String recipientAsWritten() {
		return RECIPIENT_NAME + ", " + RECIPIENT_ADDRESS;
	}

	/**
	 * THE TEXT THE CODE CARRIES, tag for tag what {@code ipsPayload} writes for a member with no
	 * number.
	 *
	 * <p><b>Without a reference: the letter after the address is never sent to anybody who has one.</b>
	 * {@code RO} is left out for a member with no number rather than sent empty (PDL P8,
	 * 10.10.2026, „Prvu članarinu nov član plaća bez poziva na broj"), and a member who already
	 * has a number and no membership of the season on sale is sent no letter after his address
	 * (owner, 24.10.2026). The one slip that does carry a reference is the reminder to a member
	 * who has a number ({@link #payload(int, BigDecimal, String, String)}).
	 *
	 * <p><b>The payer's tag {@code P} stands after the amount and before the payment code</b>, where
	 * the IPS order puts it (K, V, C, R, N, I, FT, P, SF, S, RO), and it is written the way
	 * {@code N} is: the name as the portal holds it, in the same UTF-8 the rest of the text is (the
	 * owner's own scan of a printed slip, 03.10.2026, confirmed the encoding of {@code N}). The bank
	 * fills in his side of the transfer from it (owner, 23.09.2026, PDL P8: „Uplatnica dobija polje
	 * PLATIOCA").
	 *
	 * @param amountRsd what he is asked to send, in dinars, never more than two decimals
	 * @param payer     who sends it, as {@link #payerName} wrote him
	 */
	public static String payload(int season, BigDecimal amountRsd, String payer) {
		return payload(season, amountRsd, payer, null);
	}

	/**
	 * THE SAME TEXT FOR A MEMBER WHO HAS A NUMBER, with the reference the way the page „Moja članarina" writes it:
	 * {@code RO} is the last tag and is left out where there is none. The letter that reminds a member who has a number
	 * of an unpaid fee (owner, 21.12.2026, Takmičari faza 4, tačka g) names his reference in a sentence, and the code
	 * he scans carries the same one, so the two cannot disagree (my reasoning, not a decision of the owner).
	 *
	 * @param reference the season and the member number written together, or {@code null}
	 */
	public static String payload(int season, BigDecimal amountRsd, String payer, String reference) {
		List<String> tags = new ArrayList<>(List.of("K:PR", "V:01", "C:1", "R:" + RECIPIENT_ACCOUNT,
				"N:" + RECIPIENT_NAME,
				"I:RSD" + amountRsd.setScale(2, RoundingMode.UNNECESSARY).toPlainString().replace('.', ','),
				"P:" + payer,
				"SF:" + PAYMENT_CODE, "S:" + purpose(season)));

		if (reference != null) {
			tags.add("RO:" + reference);
		}

		return String.join("|", tags);
	}

	/**
	 * THE PAYER AS THE SLIP NAMES HIM: first name, a space, last name. The page does not build it
	 * again: {@code GET /api/me/membership} serves this very string.
	 *
	 * <p><b>Two guards that are MY REASONING and not an owner's decision</b>, named as such: the bar
	 * {@code |} and the line breaks are what the text is split on, and nothing in the schema forbids
	 * them in a name, so each becomes a space rather than letting a name cut the field in two; and
	 * the field holds at most seventy characters in the IPS specification (as I know it, not
	 * measured here), so a longer name is cut there.
	 */
	public static String payerName(String firstName, String lastName) {
		String name = (firstName + " " + lastName).replaceAll("[|\\r\\n]", " ").strip();

		return name.length() > PAYER_LONGEST ? name.substring(0, PAYER_LONGEST).strip() : name;
	}
}
