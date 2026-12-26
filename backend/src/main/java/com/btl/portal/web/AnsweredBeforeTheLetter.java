package com.btl.portal.web;

import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;

import java.io.IOException;

/**
 * THE ANSWER OF A ROUTE THAT GIVES THE SESSION A NEW SECRET AND THEN WRITES A LETTER GOES FIRST.
 *
 * <p>The relay may hold the request for seconds. Answered after it, the browser went through those seconds holding a
 * cookie the row no longer knew: signing out found no row to delete and the answer then signed the member back in, and a
 * page closed meanwhile never got the new cookie (finding N1 of the review of PR 1022). Answered first, the browser holds
 * the new secret while the letter is still on its way. The request itself goes on on the same thread, so nothing is
 * queued.
 *
 * <p><b>A connection that is gone does not stop the letter</b> (finding S1 of the review of PR 1032). What was asked for
 * is written by then, and the letter saying a password changed is the only thing that tells its owner somebody else did
 * it, so a connection reset before the answer must not silence it. Only the failure to write the answer is taken here;
 * anything else is thrown as before.
 */
final class AnsweredBeforeTheLetter {

	private static final Logger LOG = LoggerFactory.getLogger(AnsweredBeforeTheLetter.class);

	private AnsweredBeforeTheLetter() {
	}

	/** An empty success, with the session's new cookie where there is one, handed over now. */
	static void with(HttpServletResponse response, String newSecret) {
		if (newSecret != null) {
			response.addHeader(HttpHeaders.SET_COOKIE, SessionCookie.carrying(newSecret).toString());
		}

		response.setStatus(HttpServletResponse.SC_NO_CONTENT);

		try {
			response.flushBuffer();
		} catch (IOException theConnectionIsGone) {
			LOG.warn("the answer did not reach the browser; the letter goes all the same ({})",
					theConnectionIsGone.getClass().getSimpleName());
		}
	}
}
