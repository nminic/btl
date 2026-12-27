package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * THE RUN A MODERATOR HAD IN FRONT OF HIM, put beside a decision about a row of the results queue.
 *
 * <p>Since 27.12.2026 a member may change a run of his that waits ({@link ResultWriteApi}), so a decision about
 * one names the moment of the run it was taken about ({@code seenRunSentAt}), as one about a picture names the
 * picture. A case that is about something else decides the row as the screen would, with the moment the queue
 * serves NOW, and that is what this adds. {@link TheTeamHeSaw} is the same for a card of a team.
 *
 * <p><b>It is NOT for a case about the change itself.</b> Those name the moment they mean, read before the
 * change, and a body that names one already comes back as it was.
 */
final class TheRunHeSaw {

	private TheRunHeSaw() {
	}

	/** The body with {@code seenRunSentAt} added where the row carries a run, and as it was for every other. */
	static String beside(JdbcClient db, long item, String body) {
		if (body.contains("\"seenRunSentAt\"")) {
			return body;
		}

		return db.sql("select raised_at from verification where id = ? and result_submission_id is not null")
				.param(item)
				.query((row, number) -> row.getTimestamp(1).toInstant())
				.optional()
				.map(moment -> {
					String closed = body.strip();
					String opening = closed.substring(0, closed.length() - 1);

					return opening + (opening.strip().equals("{") ? "" : ",") + "\"seenRunSentAt\":\"" + moment + "\"}";
				})
				.orElse(body);
	}
}
