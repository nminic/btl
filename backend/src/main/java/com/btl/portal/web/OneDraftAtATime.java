package com.btl.portal.web;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

/**
 * ONE DRAFT OF A WRITTEN PAGE IS READ AND WORKED OUT AT A TIME, on the whole server.
 *
 * <p>The largest text a draft may carry takes over a gigabyte to work out, piece by piece and given back at once; the server
 * has some 350 megabytes. One alone is nothing. Thirty two together stopped the portal for everybody (review of the pages
 * and their screen, 24.12.2026, V1), so however many ask, one has its turn. Everything that reads a draft whole goes
 * through here, a reading too: {@link PageDrafts#of} asks for the {@link Turn} that is given out here alone.
 *
 * <p><b>The wait is short and the queue is too.</b> Whoever cannot be let in is answered 503 without a reason, which the
 * screen reads as „not saved” and tries again by itself. <b>A turn is taken with nothing held</b>: no transaction, no row
 * and no connection, and inside of it no row is waited for. So who waits here keeps nobody else waiting.
 *
 * <p>The numbers are the author's and not the owner's: the four pages as they are take a few milliseconds each.
 */
@Component
class OneDraftAtATime {

	static final Duration WAITS_AT_MOST = Duration.ofSeconds(5);

	static final int WAITING_AT_MOST = 8;

	private final Semaphore turn = new Semaphore(1, true);

	/** What only this class can give: a draft is not read without it. */
	static final class Turn {

		private Turn() {
		}
	}

	<T> T inTurn(Function<Turn, T> work) {
		if (turn.getQueueLength() >= WAITING_AT_MOST || !cameInTime()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
		}

		try {
			return work.apply(new Turn());
		}
		finally {
			turn.release();
		}
	}

	private boolean cameInTime() {
		try {
			return turn.tryAcquire(WAITS_AT_MOST.toMillis(), TimeUnit.MILLISECONDS);
		}
		catch (InterruptedException stopped) {
			Thread.currentThread().interrupt();
			return false;
		}
	}

	/** How many wait, for the cases that have to know that somebody does. */
	int waiting() {
		return turn.getQueueLength();
	}
}
