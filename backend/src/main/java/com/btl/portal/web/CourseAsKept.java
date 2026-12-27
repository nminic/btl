package com.btl.portal.web;

import com.btl.portal.domain.event.WhatARaceCarries;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * THE LENGTH A COURSE IS DRAWN WITH: the one the administration typed, where the file agrees with it.
 *
 * <p>A file and the length of its race differ by a percent or so for no fault of either, and a page whose last kilometre is
 * 42,49 under a title of 42,7 says two things at once. So within {@link #CLOSE} every kilometre of the file is stretched to
 * the typed length. Farther apart than that one of the two is wrong and nobody here knows which, so the file is drawn as
 * it is, and the administration is told.
 */
record CourseAsKept(int lengthM, BigDecimal typedKm, boolean ofALength) {

	/** Two in a hundred. */
	private static final double CLOSE = 0.02;

	static CourseAsKept of(int lengthM, String kind, BigDecimal typedKm) {
		return new CourseAsKept(lengthM, typedKm, WhatARaceCarries.OF_A_LENGTH.equals(kind));
	}

	/** Said of a race over a length alone: the others have no length of their own for the file to differ from. */
	boolean differs() {
		return ofALength && Math.abs(lengthM / typedM() - 1) > CLOSE;
	}

	private double typedM() {
		return typedKm.doubleValue() * 1000;
	}

	/** @param alongM metres from the start in the file */
	int metres(int alongM) {
		return ofALength && !differs() ? (int) Math.round(alongM * (typedM() / lengthM)) : alongM;
	}

	BigDecimal km(int alongM) {
		return kilometres(metres(alongM));
	}

	static BigDecimal kilometres(int metres) {
		return BigDecimal.valueOf(metres, 3).setScale(2, RoundingMode.HALF_UP);
	}
}
