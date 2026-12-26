package com.btl.portal.web;

import com.btl.portal.domain.passport.PassportPage;
import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.RunningPassport;
import com.btl.portal.domain.passport.WhatAPassportSays;
import com.btl.portal.domain.passport.WhichRacesAreStamped.Run;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.photo.SmallPicture;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * THE RUNNING PASSPORT OF A MEMBER AS IT STANDS NOW: what it shows, and the picture.
 *
 * <p><b>It is made of what the portal answers a visitor</b>, exactly as the card of a profile is, and it asks
 * {@link CompetitorCards} the same question: a member a visitor cannot reach (a lapsed fee, a hidden profile) has no
 * passport, and the portrait is the approved one and never one that waits. The passport is made to be posted, and its
 * code opens his profile, which for those members nobody could open. That is the coordinator's reasoning of
 * 26.12.2026 and not a decision of the owner.
 *
 * <p>Every race counts, a scored one and one that is not, as on the drawing the owner accepted, under the same
 * condition the public routes serve results by ({@link ResultApi#aRunIsServed}).
 */
@Component
class MyPassport {

	private final CompetitorCards cards;
	private final JdbcClient db;
	private final Clock clock;
	private final String portal;
	private final SmallPictures drawn;

	/**
	 * @param keptBytes  how much memory the passports already drawn may hold: one weighs some 500 to 900 KB, and it is
	 *                   kept because the screen asks for it twice, to show it and to hand it to the telephone
	 * @param waitMillis how long a request waits for its turn to draw before it is answered „not now"
	 */
	@Autowired
	MyPassport(CompetitorCards cards, JdbcClient db, Clock clock, @Value("${btl.portal.address}") String portal,
			@Value("${btl.passports.kept-bytes:4194304}") long keptBytes,
			@Value("${btl.passports.wait-millis:3000}") long waitMillis) {
		this(cards, db, clock, portal, new SmallPictures(keptBytes, waitMillis));
	}

	/** With the passports already drawn handed in, which is how a case holds one of them in the middle. */
	MyPassport(CompetitorCards cards, JdbcClient db, Clock clock, String portal, SmallPictures drawn) {
		this.cards = cards;
		this.db = db;
		this.clock = clock;
		this.portal = portal;
		this.drawn = drawn;
	}

	/** What stands on it, and the portrait it is drawn with, which the page names but does not hold. */
	record Shown(PassportPage page, CompetitorCards.Portrait portrait) {
	}

	/** His passport, or nothing: no member, one a visitor cannot reach, or one who has run nothing yet. */
	Optional<Shown> of(long competitor, Format format, WhatAPassportSays language) {
		return db.sql("select member_number from competitor where id = ?").param(competitor)
				.query((row, one) -> Optional.ofNullable(row.getString(1))).optional()
				.flatMap(number -> number)
				.flatMap(cards::visible)
				.flatMap(his -> of(his, format, language));
	}

	private Optional<Shown> of(CompetitorApi.Competitor his, Format format, WhatAPassportSays language) {
		List<Run> runs = runsOf(his.memberNumber(), language);

		if (runs.isEmpty()) {
			return Optional.empty();
		}

		CompetitorCards.Portrait portrait = cards.portraitIn(his);
		String category = his.category() == null ? null : WhatACardSays.of(language.code()).orElseThrow()
				.category(his.gender(), his.category().ageBand(), his.category().beginner());

		return Optional.of(new Shown(PassportPage.of(new PassportPage.Member(his.memberNumber(), his.firstName(),
				his.lastName(), category, cards.teamOf(his).orElse(null), his.country(),
				CompetitorCards.whichPortrait(his, portrait)), runs, language, format, portal), portrait));
	}

	/** The picture, drawn once for everything it shows and one at a time ({@link SmallPictures}). */
	SmallPictures.Answer drawn(Shown his) {
		return drawn.of(new SmallPictures.Key(his.page().digest(), "passport"),
				() -> Optional.of(new SmallPicture.Cut(RunningPassport.jpeg(his.page(),
						cards.portraitOf(his.portrait(), RunningPassport.portraitSide(his.page().format()))),
						"image/jpeg")));
	}

	private List<Run> runsOf(String memberNumber, WhatAPassportSays language) {
		return db.sql("select coalesce(of_town.code, typed.code) as country_code,"
						+ " coalesce(of_town.name, typed.name) as country, coalesce(p.name, e.city) as town,"
						+ " coalesce(p.english_name, p.name, e.city) as english_town, ra.name as race, r.race_date,"
						+ " case when s.id is null then 'unscored' else r.category end as kind, r.distance_km"
						+ " from result r join competitor c on c.id = r.competitor_id"
						+ " join race ra on ra.id = r.race_id join btl_event e on e.id = ra.event_id"
						+ " left join scored_race s on s.id = r.race_id"
						+ " left join place p on p.id = e.place_id left join country of_town on of_town.id = p.country_id"
						+ " left join country typed on typed.id = e.country_id"
						+ " where c.member_number = :number and "
						+ ResultApi.aRunIsServed("c.id", "r.race_date", ZonedDateTime.now(clock)))
				.param("number", memberNumber)
				.query((row, one) -> run(row, language))
				.list();
	}

	/** The town and the country in English as the calendar in a telephone writes them ({@link MyCalendarApi}). */
	private static Run run(ResultSet row, WhatAPassportSays language) throws SQLException {
		boolean english = language == WhatAPassportSays.ENGLISH;
		String code = row.getString("country_code");

		return new Run(code, english ? Locale.of("", code).getDisplayCountry(Locale.ENGLISH) : row.getString("country"),
				row.getString("town"), row.getString(english ? "english_town" : "town"), row.getString("race"),
				row.getObject("race_date", LocalDate.class), row.getString("kind"), row.getBigDecimal("distance_km"));
	}
}
