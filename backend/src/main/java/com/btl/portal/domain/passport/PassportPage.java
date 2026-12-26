package com.btl.portal.domain.passport;

import com.btl.portal.domain.card.CompetitorCard;
import com.btl.portal.domain.photo.WhatAPictureIs;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

/**
 * EVERYTHING ONE RUNNING PASSPORT SHOWS, AS IT IS WRITTEN, and the one thing its digest is of.
 *
 * <p>What stands where is the owner's (PDL, 26.12.2026, „trkački pasoš, izgled"): the countries and the towns at the
 * head of the stamps („19 država · 76 mesta"), the number of races, the kilometres and the longest race in the bar,
 * and every race counted, a scored one and one that is not. The distance of a race against the clock is what he ran in
 * it, as his profile writes it.
 *
 * @param rows     the lines of his data: the category, the first race and the team, and only those there are
 * @param figures  the three of the bar
 * @param stamps   the longest race first
 * @param link     what the code carries, which is his profile
 * @param address  the same, as it is written at the foot
 * @param country  whose outline stands behind his data, or null
 * @param portrait which portrait and which square of it, or null where none is public
 */
public record PassportPage(Format format, String league, String title, String heading, String visited,
		String numberLabel, String number, String firstName, String lastName, String initials, List<Row> rows,
		List<Figure> figures, List<Stamp> stamps, String codeLabel, String link, String address, String country,
		String portrait) {

	/** The two measures: a post and a story. */
	public enum Format { FEED, STORY }

	/** One line of his data. */
	public record Row(String label, String value) {
	}

	/** One figure of the bar: the number, its unit where it has one, and the word under it. */
	public record Figure(String number, String unit, String word) {
	}

	/** One stamp: the country or the town, the race and its day, and the kind of race its ink says. */
	public record Stamp(String heading, String race, String day, String kind) {
	}

	/**
	 * What a visitor is answered about the member.
	 *
	 * @param category as the portal writes it, or null
	 * @param team     or null
	 * @param country  the code of the country he lives in, or null
	 * @param portrait which one and which square of it, or null
	 */
	public record Member(String number, String firstName, String lastName, String category, String team,
			String country, String portrait) {

		/** What he typed, less what no letter of the portal is for (the card's rule). */
		private Member asItCanBeDrawn() {
			return new Member(number, CompetitorCard.printable(firstName), CompetitorCard.printable(lastName), category,
					team == null ? null : CompetitorCard.printable(team), country, portrait);
		}
	}

	/**
	 * His passport.
	 *
	 * @param runs   every race he ran, at least one
	 * @param portal the address of the portal, {@code https://balkanskatrkackaliga.net}
	 */
	public static PassportPage of(Member asWritten, Collection<WhichRacesAreStamped.Run> runs, WhatAPassportSays says,
			Format format, String portal) {
		Member his = asWritten.asItCanBeDrawn();
		String link = portal + "/" + says.code() + "/takmicar/" + his.number();
		LocalDate first = runs.stream().map(WhichRacesAreStamped.Run::day).min(Comparator.naturalOrder())
				.orElseThrow();
		List<Row> rows = Stream.of(new Row(says.category, his.category()), new Row(says.firstRace, says.day(first)),
				new Row(says.team, his.team())).filter(row -> row.value() != null).toList();
		List<Stamp> stamps = WhichRacesAreStamped.of(runs, his.country()).stream()
				.map(one -> new Stamp(CompetitorCard.printable(one.heading()).toUpperCase(Locale.ROOT),
						CompetitorCard.printable(one.run().race()),
						says.day(one.run().day()), one.run().kind()))
				.toList();

		return new PassportPage(format, WhatAPassportSays.LEAGUE.toUpperCase(Locale.ROOT),
				says.title.toUpperCase(Locale.ROOT),
				(runs.size() == 1 ? says.firstStamp : says.stamps).toUpperCase(Locale.ROOT),
				says.visited(runs.stream().map(WhichRacesAreStamped.Run::countryCode).distinct().count(),
						runs.stream().map(WhichRacesAreStamped.Run::place).distinct().count()),
				says.memberNumber, his.number(), his.firstName(), his.lastName(),
				CompetitorCard.initials(his.firstName(), his.lastName()), rows, figures(runs, says), stamps,
				says.electronicVersion, link, link.replaceFirst("^https?://", ""), his.country(), his.portrait());
	}

	private static List<Figure> figures(Collection<WhichRacesAreStamped.Run> runs, WhatAPassportSays says) {
		BigDecimal together = runs.stream().map(WhichRacesAreStamped.Run::kilometres)
				.reduce(BigDecimal.ZERO, BigDecimal::add);
		BigDecimal longest = runs.stream().map(WhichRacesAreStamped.Run::kilometres)
				.max(Comparator.naturalOrder()).orElseThrow();
		/* A tenth of a kilometre says something of ten kilometres and nothing of eight thousand. */
		BigDecimal written = together.compareTo(BigDecimal.valueOf(100)) < 0 ? together
				: together.setScale(0, RoundingMode.HALF_UP);

		return List.of(new Figure(says.card.count(runs.size()), "", says.card.racesWord(runs.size())),
				new Figure(says.card.kilometresInShort(written), "km", says.inTotal),
				new Figure(says.card.kilometresInShort(longest), "km", says.longestRace));
	}

	/**
	 * A DIGEST OF EVERYTHING DRAWN, and of the version of the drawing: it is what the answer is tagged with and what
	 * the picture is kept under. Every text goes in with its length in front of it, so no two pages can run together.
	 */
	public String digest() {
		List<String> everything = new ArrayList<>(List.of("design " + RunningPassport.DESIGN, format.name(), league,
				title, heading, visited, numberLabel, number, firstName, lastName, initials, codeLabel, link, address,
				String.valueOf(country), String.valueOf(portrait), rows.size() + " " + stamps.size()));

		rows.forEach(row -> everything.addAll(List.of(row.label(), row.value())));
		figures.forEach(one -> everything.addAll(List.of(one.number(), one.unit(), one.word())));
		stamps.forEach(one -> everything.addAll(List.of(one.heading(), one.race(), one.day(), one.kind())));

		StringBuilder text = new StringBuilder();
		everything.forEach(one -> text.append(one.length()).append(':').append(one).append('\n'));

		return WhatAPictureIs.digestOf(text.toString().getBytes(StandardCharsets.UTF_8));
	}
}
