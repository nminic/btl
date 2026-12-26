package com.btl.portal.mail;

import jakarta.mail.MessagingException;
import org.springframework.mail.MailException;
import org.springframework.mail.MailSendException;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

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

		/* A chain of the mail library's own is its causes too: getCause() answers the next exception. */
		for (Throwable one = under; one != null; one = one.getCause()) {
			deepest = one;
			reply = reply == null ? replyOf(one) : reply;
		}

		return failed.getClass().getSimpleName() + " after " + under.getClass().getSimpleName()
				+ (deepest == under ? "" : " after " + deepest.getClass().getSimpleName())
				+ (reply == null ? "" : ", the relay answered " + reply);
	}

	/**
	 * A reply's number where only the words carry it: the relay turned the connection or the login away, and the mail
	 * library says so as „535 5.7.8 ..." or „..., response: 421 ...". Three digits are taken and nothing else.
	 */
	private static final Pattern IN_THE_WORDS = Pattern.compile("^([2-5]\\d\\d)[ -]|, response: ([2-5]\\d\\d)(?![0-9])");

	/**
	 * The number of the relay's reply, where the failure carries one. Asked by name, because the classes that carry it are
	 * the mail library's own and are on the path only when the portal runs.
	 */
	private static Integer replyOf(Throwable failure) {
		try {
			return (Integer) failure.getClass().getMethod("getReturnCode").invoke(failure);
		} catch (ReflectiveOperationException itCarriesNone) {
			if (!(failure instanceof MessagingException) || failure.getMessage() == null) {
				return null;
			}

			Matcher said = IN_THE_WORDS.matcher(failure.getMessage().strip());

			return said.find() ? Integer.valueOf(said.group(said.group(1) != null ? 1 : 2)) : null;
		}
	}
}
