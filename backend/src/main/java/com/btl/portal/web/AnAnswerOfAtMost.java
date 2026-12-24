package com.btl.portal.web;

import java.io.IOException;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Flow;

/**
 * THE BODY OF AN ANSWER AS TEXT, AND NOTHING OF ONE THAT IS LONGER THAN IT MAY BE.
 *
 * <p>The client of the JDK reads a body to its end whatever its length, so a server that answers without end fills the
 * memory of this one (security review of PR 982, S2, where fifteen megabytes were taken for a sentence). It is counted as
 * it comes: the byte over the limit breaks off the reading, and the request fails as one that was cut does.
 */
final class AnAnswerOfAtMost implements HttpResponse.BodySubscriber<String> {

	private final HttpResponse.BodySubscriber<String> whole = HttpResponse.BodySubscribers.ofString(StandardCharsets.UTF_8);

	private final long bytes;

	private long read;

	private Flow.Subscription asked;

	AnAnswerOfAtMost(long bytes) {
		this.bytes = bytes;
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
			whole.onError(new IOException("the answer is longer than " + bytes + " bytes"));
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
	public CompletionStage<String> getBody() {
		return whole.getBody();
	}
}
