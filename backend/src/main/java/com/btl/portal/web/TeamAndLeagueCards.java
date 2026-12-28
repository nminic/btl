package com.btl.portal.web;

import com.btl.portal.domain.card.CompetitorCard;
import com.btl.portal.domain.card.EventCard;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.card.WhatATeamOrALeagueSays;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.town.ForeignTowns;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.Objects;
import java.util.Optional;

/**
 * THE CARDS OF TEAMS AND OF LEAGUES: what one shows as the portal stands now, the address it is asked for at, and the
 * picture. Owner, 27.12.2026: „Kartica za deljenje za tim i ligu, u istom izgledu kao kartica trke”.
 *
 * <p>They are {@link EventCards}' cards with other words on them: the name, the queue and the memory are the same
 * ({@link CardsByNumber}), and so is the rule that whatever digest is asked for, the card that comes back is the one of today.
 *
 * <p><b>Nothing here asks who is asking, and nothing a visitor may not see is read.</b>
 * <ul>
 * <li>A team that waits for a moderator is a row of {@code team_proposal} and not of {@code team}, so it has no card.
 * <li>The mark is the picture {@code logo_id} holds, which is the one that was approved (ADL A60); one that waits is on
 * another table and is not read. It is cut by the circle its page cuts it by.
 * <li>The members are counted as the head of the team's page counts them for a visitor: everybody whose membership stands and
 * whose fee does. A member who hides his profile is one of them („ako je deo tima, njegovo ime se vidi u timu i bodovi koje je
 * doneo”, PDL, 27.09.2026), and only the number is written. {@code TeamAndLeagueCardsTest} holds it equal to the two public
 * lists the page reads.
 * <li>A league that is not public yet has no card, to its administration as well ({@link SeasonClock#aLeagueIsPublic}).
 * </ul>
 */
@Component
class TeamAndLeagueCards {

	/** The addresses the two are asked for at, and the strings {@link ApiSecurity} opens. */
	static final String A_TEAM_ASKED_AT = "/api/cards/team/{card}.jpg";
	static final String A_LEAGUE_ASKED_AT = "/api/cards/league/{card}.jpg";

	private static final String THE_TEAMS = "/api/cards/team/";
	private static final String THE_LEAGUES = "/api/cards/league/";

	private static final String THE_MARK = "mark.id, mark.media_type, mark.digest, mark.crop_x, mark.crop_y, mark.crop_diameter";

	private final JdbcClient db;
	private final CompetitorCards cards;
	private final Clock clock;

	TeamAndLeagueCards(JdbcClient db, CompetitorCards cards, Clock clock) {
		this.db = db;
		this.cards = cards;
		this.clock = clock;
	}

	/** A team or a league as its card shows it: {@code also} is the town of the one and the season of the other. */
	record Shown(String name, String also, String card) {
	}

	/** The team at an address, or nothing where there is none. */
	Optional<Shown> team(String slug, WhatACardSays language) {
		return teamWhere("t.slug = ?", slug, language).map(one -> one.shown(THE_TEAMS, language));
	}

	/** The league at an address, or nothing where a visitor finds none. */
	Optional<Shown> league(String slug, WhatACardSays language) {
		return leagueWhere("l.slug = ?", slug, language).map(one -> one.shown(THE_LEAGUES, language));
	}

	CompetitorCards.Answer teamCard(String name) {
		return CardsByNumber.read(name).flatMap(asked -> teamWhere("t.id = ?", asked.id(), asked.language()))
				.map(this::drawn).orElseGet(CompetitorCards.NothingIsHere::new);
	}

	CompetitorCards.Answer leagueCard(String name) {
		return CardsByNumber.read(name).flatMap(asked -> leagueWhere("l.id = ?", asked.id(), asked.language()))
				.map(this::drawn).orElseGet(CompetitorCards.NothingIsHere::new);
	}

	private CompetitorCards.Answer drawn(Found one) {
		return CardsByNumber.drawn(cards.drawings(), one.face(),
				() -> cards.portraitOf(one.mark(), CompetitorCard.PORTRAIT));
	}

	private record Found(long id, String also, EventCard.Face face, CompetitorCards.Portrait mark) {

		private Shown shown(String folder, WhatACardSays language) {
			return new Shown(face.name(), also, CardsByNumber.addressOf(folder, id, language, face));
		}
	}

	private Optional<Found> teamWhere(String which, Object value, WhatACardSays language) {
		return db.sql("select " + THE_MARK + ", t.id, t.name, coalesce(town.name, t.city), town.english_name,"
						+ " (select count(*) from team_membership m where m.team_id = t.id and m.season_to is null and "
						+ AMemberIsActive.of("m.competitor_id", ZonedDateTime.now(clock)) + "), town.geonames_id"
						+ " from team t left join place town on town.id = t.place_id"
						+ " left join photo mark on mark.id = t.logo_id where " + which)
				.param(value)
				.query((row, one) -> {
					/* The town by the language of the card (owner, 27.12.2026), as the page of the team says it. */
					String city = language == WhatACardSays.SERBIAN ? row.getString(9)
							: Objects.toString(ForeignTowns.englishName(row.getObject(12, Long.class), row.getString(10)),
									row.getString(9));

					return new Found(row.getLong(7), city, new WhatATeamOrALeagueSays(language)
							.team(row.getString(8), city, row.getLong(11), whichMark(row)), markIn(row));
				})
				.optional();
	}

	private Optional<Found> leagueWhere(String which, Object value, WhatACardSays language) {
		return db.sql("select " + THE_MARK + ", l.id, l.name, l.season, count(distinct r.event_id), count(r.id)"
						+ " from league l left join photo mark on mark.id = l.logo_id"
						+ " left join league_race counted on counted.league_id = l.id"
						+ " left join race r on r.id = counted.race_id"
						+ " where " + which + " and l.season <= ? group by l.id, mark.id")
				.param(value)
				.param(SeasonClock.theLatestSeasonOfAPublicLeague(ZonedDateTime.now(clock)))
				.query((row, one) -> new Found(row.getLong(7), row.getString(9), new WhatATeamOrALeagueSays(language)
						.league(row.getString(8), row.getInt(9), row.getLong(10), row.getLong(11), whichMark(row)), markIn(row)))
				.optional();
	}

	/** The mark by its digest and its circle, for the digest of the card it is drawn on; null for none. */
	private static String whichMark(ResultSet row) throws SQLException {
		return row.getString(3) == null ? null : row.getString(3) + " " + row.getBigDecimal(4).toPlainString() + " "
				+ row.getBigDecimal(5).toPlainString() + " " + row.getBigDecimal(6).toPlainString();
	}

	private static CompetitorCards.Portrait markIn(ResultSet row) throws SQLException {
		return row.getString(3) == null ? null : new CompetitorCards.Portrait(row.getLong(1), row.getString(2),
				new CompetitorApi.Crop(row.getBigDecimal(4), row.getBigDecimal(5), row.getBigDecimal(6)));
	}
}
