package com.btl.portal.web;

import java.io.IOException;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Flow;

/**
 * THE BODY OF AN ANSWER, AND NOTHING OF ONE THAT IS LONGER THAN IT MAY BE.
 *
 * <p>The client of the JDK reads a body to its end whatever its length, so a server that answers without end fills the
 * memory of this one (security review of PR 982, S2, where fifteen megabytes were taken for a sentence). It is counted as
 * it comes: the byte over the limit breaks off the reading, and the request fails as one that was cut does.
 */
final class AnAnswerOfAtMost<T> implements HttpResponse.BodySubscriber<T> {

	/** What such an answer is broken off with. */
	static final class TooLong extends IOException {

		TooLong(long bytes) {
			super("the answer is longer than " + bytes + " bytes");
		}
	}

	private final HttpResponse.BodySubscriber<T> whole;

	private final long bytes;

	private long read;

	private Flow.Subscription asked;

	/** @param whole takes the body as it comes, until it has come or is broken off */
	AnAnswerOfAtMost(long bytes, HttpResponse.BodySubscriber<T> whole) {
		this.bytes = bytes;
		this.whole = whole;
	}

	static AnAnswerOfAtMost<String> asText(long bytes) {
		return new AnAnswerOfAtMost<>(bytes, HttpResponse.BodySubscribers.ofString(StandardCharsets.UTF_8));
	}

	@Override
	public void onSubscribe(Flow.Subscription subscription) {
		asked = subscription;
		whole.onSubscribe(subscription);
	}

	@Override
	public void onNext(List<ByteBuffer> part) {
		read += part.stream().mapToLong(ByteBuffer::remaining).sum();

		if (read > bytes) {
			asked.cancel();
			whole.onError(new TooLong(bytes));
			return;
		}

		whole.onNext(part);
	}

	@Override
	public void onError(Throwable cut) {
		whole.onError(cut);
	}

	@Override
	public void onComplete() {
		whole.onComplete();
	}

	@Override
	public CompletionStage<T> getBody() {
		return whole.getBody();
	}
}
