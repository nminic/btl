package com.btl.portal.domain.mail;

/**
 * WHAT A LETTER IS ABOUT, in the three words the panel of the administration counts the post by (owner, 27.12.2026, PDL
 * „Početni panel administracije se pravi po nacrtu”; the drawing names them „Nalog i prijava”, „Uplate” and „Rezultati”).
 *
 * <p>It is a property of the OCCASION and not of the route that sends it, so it is given where the words are made and the
 * three routes that send one confirmation cannot count it under three names.
 */
public enum WhatItIsAbout {

	/** The account and the way into it: a confirmed address, an invitation, a password, a changed address. */
	ACCOUNT("account"),

	/** The membership and the fee: the letter after a confirmed address, and the same letter as a reminder. */
	PAYMENT("payment"),

	/** A result entered, changed, deleted or approved. */
	RESULT("result");

	private final String code;

	WhatItIsAbout(String code) {
		this.code = code;
	}

	/** The word {@code mail_count.kind} holds and the panel is answered with. */
	public String code() {
		return code;
	}
}
