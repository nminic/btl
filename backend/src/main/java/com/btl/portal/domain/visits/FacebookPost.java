package com.btl.portal.domain.visits;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * THE MARK A LINK IN A FACEBOOK POST CARRIES: the day of the post and, for a second one that day, a letter
 * ({@code ?fb=270314}, {@code ?fb=270314b}). It says when the post was published and nothing about whoever
 * followed it.
 */
public record FacebookPost(String mark, LocalDate day) {

	/** How far back a post may be for its link still to be counted as one. */
	static final int LONGEST_IN_DAYS = 400;

	private static final Pattern SHAPE = Pattern.compile("[0-9]{6}[a-z]?");

	private static final int THIS_CENTURY = 2000;

	/**
	 * The post this mark names, or nothing: not the shape, not a day, a day still to come, or one longer ago
	 * than a link is followed. What is left is small enough that an invented mark can only be an ordinary day.
	 */
	public static Optional<FacebookPost> of(String said, LocalDate today) {
		if (said == null || !SHAPE.matcher(said).matches()) {
			return Optional.empty();
		}

		LocalDate day;

		try {
			day = LocalDate.of(THIS_CENTURY + Integer.parseInt(said.substring(0, 2)),
					Integer.parseInt(said.substring(2, 4)), Integer.parseInt(said.substring(4, 6)));
		}
		catch (DateTimeException notADay) {
			return Optional.empty();
		}

		return day.isAfter(today) || day.isBefore(today.minusDays(LONGEST_IN_DAYS))
				? Optional.empty()
				: Optional.of(new FacebookPost(said, day));
	}
}
