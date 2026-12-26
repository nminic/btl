package com.btl.portal.mail;

import org.springframework.mail.MailException;

/**
 * WHAT A LOG MAY SAY ABOUT A LETTER THAT DID NOT GO OUT: the kind of the failure and nothing it says. The message of the
 * mail library quotes the address it could not take, which is somebody's, possibly a stranger's mistyped one (finding N4
 * of the security review of PR 1015, and Z2 of the review of PR 1022 for every other letter).
 */
public final class WhatFailed {

	private WhatFailed() {
	}

	public static String kindOf(MailException failed) {
		return failed.getClass().getSimpleName() + " after " + failed.getMostSpecificCause().getClass().getSimpleName();
	}
}
