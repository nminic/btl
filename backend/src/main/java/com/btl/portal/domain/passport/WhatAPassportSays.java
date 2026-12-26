package com.btl.portal.domain.passport;

import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.card.WhatACardSays.Forms;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Optional;

/**
 * EVERY WORD THE RUNNING PASSPORT PRINTS, IN THE TWO LANGUAGES THE PORTAL SPEAKS.
 *
 * <p>The words that count races, the category and the way a number is written are the card's
 * ({@link WhatACardSays}), so a member reads one category and one count on both pictures. The Serbian here is the
 * drawing the owner accepted on 26.12.2026 (PDL, „trkački pasoš, izgled"), and „Elektronska verzija" is his own.
 * The English is a proposal and is marked as one in the PR; the name of the league is the same in both dictionaries
 * of the portal.
 */
public enum WhatAPassportSays {

	SERBIAN(WhatACardSays.SERBIAN, "Trkački pasoš", "Pečati sa trka", "Prvi pečat je tu!", "Članski broj",
			"Kategorija", "Prva trka", "Tim", "ukupno", "najduža trka", "Elektronska verzija",
			new Forms("država", "države", "država"), new Forms("mesto", "mesta", "mesta"), "d. M. yyyy."),

	ENGLISH(WhatACardSays.ENGLISH, "Running passport", "Race stamps", "First stamp is here!", "Member number",
			"Category", "First race", "Team", "in total", "longest race", "Electronic version",
			new Forms("country", "countries", "countries"), new Forms("place", "places", "places"), "dd/MM/yyyy");

	static final String LEAGUE = "Balkanska trkačka liga";

	final WhatACardSays card;
	final String title;
	final String stamps;
	final String firstStamp;
	final String memberNumber;
	final String category;
	final String firstRace;
	final String team;
	final String inTotal;
	final String longestRace;
	final String electronicVersion;
	private final Forms countries;
	private final Forms places;
	private final DateTimeFormatter day;

	WhatAPassportSays(WhatACardSays card, String title, String stamps, String firstStamp, String memberNumber,
			String category, String firstRace, String team, String inTotal, String longestRace,
			String electronicVersion, Forms countries, Forms places, String day) {
		this.card = card;
		this.title = title;
		this.stamps = stamps;
		this.firstStamp = firstStamp;
		this.memberNumber = memberNumber;
		this.category = category;
		this.firstRace = firstRace;
		this.team = team;
		this.inTotal = inTotal;
		this.longestRace = longestRace;
		this.electronicVersion = electronicVersion;
		this.countries = countries;
		this.places = places;
		this.day = DateTimeFormatter.ofPattern(day);
	}

	/** The language a code names, {@code sr} or {@code en}, and nothing for any other. */
	public static Optional<WhatAPassportSays> of(String code) {
		return WhatACardSays.of(code).map(card -> card == WhatACardSays.SERBIAN ? SERBIAN : ENGLISH);
	}

	public String code() {
		return card.code();
	}

	/** „19 država · 76 mesta". */
	String visited(long inCountries, long inPlaces) {
		return card.count(inCountries) + " " + card.declined(countries, inCountries) + " · "
				+ card.count(inPlaces) + " " + card.declined(places, inPlaces);
	}

	/** A day as the portal writes one short: „8. 5. 2010." and „08/05/2010". */
	String day(LocalDate of) {
		return day.format(of);
	}
}
