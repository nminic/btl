package com.btl.portal.domain.passport;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * WHERE A COUNTRY STANDS, WHICH TOUCH IT, AND ITS OUTLINE, for every country of the portal's codebook.
 *
 * <p>Read once from {@code resources/passport/countries.tsv}, which {@code tools/passport_countries.py} writes out of
 * the map of Natural Earth (public domain; the owner allowed it on 26.12.2026). Kosovo is part of the outline of
 * Serbia (ADL A16; owner, 11.08.2026).
 *
 * @param longitude  of the point the map names the country at, and not of a town in it
 * @param neighbours the codes of the countries it shares a border with
 * @param width      of the box the outline is drawn in, whose longer side is 1000; nought where there is none
 * @param outline    closed rings of straight lines, as an SVG path; empty for the twelve the map does not draw
 */
record CountryOnTheMap(double longitude, double latitude, List<String> neighbours, int width, int height,
		String outline) {

	private static final double DIAMETER_OF_THE_EARTH = 12742;

	private static final Map<String, CountryOnTheMap> ALL = read("/passport/countries.tsv");

	/** The country of an ISO code, or nothing where the file does not have it. */
	static Optional<CountryOnTheMap> of(String code) {
		return Optional.ofNullable(code).map(ALL::get);
	}

	/** How far one stands from the other, in kilometres; nought when either is not on the map. */
	static double kilometresBetween(String one, String other) {
		return of(one).flatMap(from -> of(other).map(from::kilometresTo)).orElse(0.0);
	}

	private double kilometresTo(CountryOnTheMap other) {
		double up = Math.sin(Math.toRadians(other.latitude - latitude) / 2);
		double across = Math.sin(Math.toRadians(other.longitude - longitude) / 2);

		return DIAMETER_OF_THE_EARTH * Math.asin(Math.sqrt(up * up
				+ Math.cos(Math.toRadians(latitude)) * Math.cos(Math.toRadians(other.latitude)) * across * across));
	}

	/** @throws IllegalStateException when the file is not there, which is a portal built wrong */
	static Map<String, CountryOnTheMap> read(String resource) {
		try (InputStream in = CountryOnTheMap.class.getResourceAsStream(resource)) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines()
					.map(line -> line.split("\t", -1))
					.collect(Collectors.toUnmodifiableMap(cell -> cell[0], CountryOnTheMap::written));
		} catch (IOException | NullPointerException notThere) {
			throw new IllegalStateException(resource + " could not be read", notThere);
		}
	}

	private static CountryOnTheMap written(String[] cell) {
		return new CountryOnTheMap(Double.parseDouble(cell[1]), Double.parseDouble(cell[2]),
				List.of(cell[3].split(",")), Integer.parseInt(cell[4]), Integer.parseInt(cell[5]), cell[6]);
	}
}
