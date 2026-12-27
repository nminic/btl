package com.btl.portal.domain.course;

/**
 * One point of a course as its file has it: degrees, and metres above the sea, or no number at all where the file does not
 * say how high it is.
 */
public record CoursePoint(double lat, double lon, double ele) {

	boolean isOfUnknownHeight() {
		return Double.isNaN(ele);
	}
}
