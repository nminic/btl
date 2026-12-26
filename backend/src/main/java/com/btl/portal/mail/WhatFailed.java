package com.btl.portal.mail;

import jakarta.mail.MessagingException;
import org.springframework.mail.MailException;
import org.springframework.mail.MailSendException;

/**
 * WHAT A LOG MAY SAY ABOUT A LETTER THAT DID NOT GO OUT: the kind of the failure and the number the relay answered with,
 * and nothing either of them says. The words of the mail library, and of the relay, quote the address that could not be
 * taken, which is somebody's, possibly a stranger's mistyped one (finding N4 of the security review of PR 1015, and Z2 of
 * the review of PR 1022 for every other letter).
 *
 * <p><b>The reason is under the first message's failure</b> (finding S2 of the review of PR 1032): a letter the relay
 * refuses arrives as a {@code MailSendException} with no cause, so the kind and the number are read off
 * {@code getMessageExceptions()}. Without them a full mailbox, a spent quota and a mistyped address read alike.
 */
public final class WhatFailed {

	private WhatFailed() {
	}

	public static String kindOf(MailException failed) {
		Exception[] perMessage = failed instanceof MailSendException sending ? sending.getMessageExceptions() : new Exception[0];
		Throwable under = perMessage.length == 0 ? failed.getMostSpecificCause() : perMessage[0];
		Throwable deepest = under;
		Integer reply = null;

		for (Throwable one = under; one != null; one = next(one)) {
			deepest = one;
			reply = reply == null ? replyOf(one) : reply;
		}

		return failed.getClass().getSimpleName() + " after " + under.getClass().getSimpleName()
				+ (deepest == under ? "" : " after " + deepest.getClass().getSimpleName())
				+ (reply == null ? "" : ", the relay answered " + reply);
	}

	/** The mail library chains by its own method, and everything else by the cause. */
	private static Throwable next(Throwable one) {
		Throwable chained = one instanceof MessagingException messaging ? messaging.getNextException() : null;

		return chained != null ? chained : one.getCause();
	}

	/**
	 * The number of the relay's reply, where the failure carries one. Asked by name, because the classes that carry it are
	 * the mail library's own and are on the path only when the portal runs.
	 */
	private static Integer replyOf(Throwable failure) {
		try {
			return (Integer) failure.getClass().getMethod("getReturnCode").invoke(failure);
		} catch (ReflectiveOperationException itCarriesNone) {
			return null;
		}
	}
}
