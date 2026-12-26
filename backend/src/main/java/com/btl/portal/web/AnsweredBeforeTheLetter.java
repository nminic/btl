package com.btl.portal.web;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;

import java.io.IOException;

/**
 * THE ANSWER OF A ROUTE THAT GIVES THE SESSION A NEW SECRET AND THEN WRITES A LETTER GOES FIRST.
 *
 * <p>The relay may hold the request for seconds. Answered after it, the browser went through those seconds holding a
 * cookie the row no longer knew: signing out found no row to delete and the answer then signed the member back in, and a
 * page closed meanwhile never got the new cookie (finding N1 of the review of PR 1022). Answered first, the browser holds
 * the new secret while the letter is still on its way. The request itself goes on on the same thread, so nothing is
 * queued and nothing is lost that was not lost before.
 */
final class AnsweredBeforeTheLetter {

	private AnsweredBeforeTheLetter() {
	}

	/** An empty success, with the session's new cookie where there is one, handed over now. */
	static void with(HttpServletResponse response, String newSecret) throws IOException {
		if (newSecret != null) {
			response.addHeader(HttpHeaders.SET_COOKIE, SessionCookie.carrying(newSecret).toString());
		}

		response.setStatus(HttpServletResponse.SC_NO_CONTENT);
		response.flushBuffer();
	}
}
