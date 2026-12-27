package com.btl.portal.domain.course;

/** Why a file is not taken as a course; {@link #getMessage} is the reason the screen has a sentence for. */
public class NotACourse extends Exception {

	public static final String THIS_IS_NOT_A_COURSE = "thisIsNotACourse";

	public static final String THE_COURSE_HAS_NO_TRACK = "theCourseHasNoTrack";

	public static final String THE_COURSE_HAS_MORE_THAN_ONE_TRACK = "theCourseHasMoreThanOneTrack";

	public static final String THE_COURSE_HAS_TOO_MANY_POINTS = "theCourseHasTooManyPoints";

	public static final String THE_COURSE_IS_OFF_THE_MAP = "theCourseIsOffTheMap";

	NotACourse(String reason) {
		super(reason);
	}
}
