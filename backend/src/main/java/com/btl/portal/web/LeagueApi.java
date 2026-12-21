package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;

/**
 * THE LEAGUES, AND WHICH RACES COUNT TOWARDS EACH.
 *
 * <p>A league is a season, a set of rules, what is given out at the end of it,
 * and a list of the races whose results count. Everything in that sentence is
 * public: a visitor deciding whether to join reads exactly this before anything
 * else, and none of it belongs to anybody.
 *
 * <p><b>Races, and the events those races belong to, and both are answered.</b>
 * The owner, 12.09.2026: a league is assembled "selekcijom događaja, selektujem
 * automatski i sve njegove trke, a mogu i samo da selektujem neku od trka". So
 * what is counted is the RACE - a day with four distances may count one of them -
 * while the days themselves are what a member is shown, and the results table's
 * column "i dalje vidi samo datum sa mouseoverom svih DOGAĐAJA iz kojih su trke u
 * toj ligi". Two questions, one answer: {@code raceIds} is what is counted and
 * {@code eventIds} is what is named, and the second is DERIVED from the first
 * rather than stored beside it.
 *
 * <p><b>Where those days are shown moved on 13.09.2026, and the answer here did
 * not.</b> For one day this comment said the list belongs on the page of a single
 * league. The owner corrected himself the next morning: "Pogrešio sam, ne vidi se
 * na pojedinačnim stranama lige. Na pojedinačnim stranama ostaje samo tabela kako
 * jeste. Nego se na pregledu svih liga ispisuje ono što i sad... pa onda ide i
 * sekcijica DOGAĐAJI / TRKE koja se može ekspandovati." So the list lives on the
 * overview of all leagues. It is named here because a comment that says WHERE a
 * field is drawn is the first thing to rot, and this one had already rotted once.
 * An event on that list with none of its races counted would be a second fact
 * that could disagree with the first, which is the thing V19 took the whole
 * table apart to avoid.
 *
 * <p><b>Both come back as lists inside the league and not as a second
 * resource</b>, because that is the shape the portal already reads and because
 * the question "which races count" has no meaning apart from the league asking
 * it. It is read in one statement rather than one per league: three leagues
 * today and a query per row is a habit that is cheap to start and expensive to
 * find later.
 *
 * <p><b>In season order, newest last.</b> A league is spoken of by its year and
 * the list is read as a history; sorted by the key it would come back in
 * whatever order the rows were written.
 *
 * <p><b>AND ITS MARK, IN THE SHAPE A TEAM'S HAS</b> (owner, PDL 23.11.2026, „Pravi logo
 * lige": „krug, seče se kao znak tima ... čuva se original, prikazuje se u krugu; bez loga
 * ostaje krug sa inicijalima"). {@code league.logo_id} (V108) is answered as {@link TeamApi}
 * answers {@code team.logo_id}, copied with its guards: the DIGEST under
 * {@code /api/photos/} and never the key, which is countable; the circle as three exact
 * fractions under the portal's name {@code size}; the small circle already cut
 * ({@link PhotoApi#addressOfTheSmall}); and all three null together for a league with no
 * mark, never the empty path. The picture is public because a league is: {@link PhotoApi}
 * serves a picture {@code league.logo_id} holds to anybody the league itself is served to, which
 * is the owner's „gde se vidi: kartica lige na strani „Lige”, glava lista izabrane lige i strana
 * pojedinačne lige", three pages nobody signs in to read. The mark of a league that is not public
 * yet is refused by the rule below, asked there by the same right and the same day.
 *
 * <p><b>EXCEPT THE LEAGUE OF THE NEXT SEASON, UNTIL 21 NOVEMBER, AND THEN IT IS AS PUBLIC AS ANY OTHER.</b> PDL:
 * „Liga za narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to 21 November by the
 * record's own note (10.11.2026), and the owner of 23.08.2026 under it: „do tog datuma ligu za narednu godinu vidi
 * samo Administrator, a posle njega stoji javno kao i svaka druga". Found not done on 09.12.2026, when a league of
 * 2028 made on 15.03.2027 was served and drawn to a visitor at once, and fixed the same day („Uradi i ovo"). The
 * moment is {@link SeasonClock#aLeagueIsPublic}'s, asked of the server's one clock and of the league's OWN season.
 *
 * <p><b>„Administrator" is whoever holds {@link #OVER_THE_LEAGUES}, which is derived and not the owner's word.</b>
 * It is the reading of two records: the owner of 12.09.2026, „Moze Superadmin, ili moderator koji ima stikliranu
 * tu privilegiju da uredjuje Lige", and the correction of 24.11.2026 that „moderator te lige" in the code is the
 * moderator with {@code entity:leagues}. It is also the only reading the administration can live with: the
 * moderator who makes a league of the next season reads it back off this very route (`AdminLeagues.tsx`), and one
 * who could make it and not see it could put no race into it until November. The superadmin holds every right
 * ({@link WhatHeMayDo}), so he is one of them without being named.
 *
 * <p><b>Hidden means ABSENT, never marked.</b> A visitor's answer with a league of the next season in the database
 * is the answer he would have had without it, record for record, so neither its name, nor its address, nor the
 * number of seasons a screen offers says it is there; the page of a single league finds no league at that address,
 * which is what a slug nobody wrote finds too (PDL 30.07.2026: „Ne odnosi se na zapis kojeg nema na adresi koja
 * postoji ... tamo ekran i dalje kaže da tog zapisa nema."). And since the answer now depends on who asks, the
 * portal drops it when the reader changes (`session/theCachesFollowTheReader.ts`). The reader there is his member
 * number and his account and nothing else, so when a moderator's {@code entity:leagues} is taken away while he is
 * signed in, the list already in that cache is not dropped, though this route answers every request by the right
 * held at the moment it is asked; the cache of {@code verification} behaves the same, and it is recorded as a boundary (security review
 * of PR 906).
 *
 * <p><b>The one trace this does not remove is a gap in the keys, and it is left as a boundary.</b> The {@code id}s of
 * the leagues a visitor is served are the database's, so a hidden league written between two public ones leaves a
 * missing number (5, then 7). The gap says no more than that a key was taken, which a deleted league says as well, so
 * it names neither the league, nor its season, nor whether it still exists (independent review of PR 906: recorded
 * as a boundary, not closed).
 */
@RestController
class LeagueApi {

	/**
	 * The right over the leagues: the one {@link LeagueWriteApi} and {@link LeagueMarkApi} ask at their doors, and the
	 * one that reads the league of the next season before it is public.
	 */
	static final String OVER_THE_LEAGUES = "entity:leagues";

	private final JdbcClient db;

	private final WhatHeMayDo mayHe;

	/** The server's one clock ({@code WhatTimeItIs}), which is what the day a league becomes public is read off. */
	private final Clock clock;

	LeagueApi(JdbcClient db, WhatHeMayDo mayHe, Clock clock) {
		this.db = db;
		this.mayHe = mayHe;
		this.clock = clock;
	}

	/**
	 * @param raceIds  the races whose results count towards this league, in the
	 *                 order the calendar runs them
	 * @param eventIds the different events those races belong to, in the order the
	 *                 calendar runs them - one entry however many of its races count
	 * @param highlightsEvents whether every event this league counts a race of is highlighted in the
	 *                 calendar (V109, owner PDL 24.11.2026, „Istakni događaje"). Answered so the form of
	 *                 the league opens with the box as it stands; what it does to an event is worked
	 *                 out by {@link CalendarApi} on every read and never written onto the event
	 * @param rules    the rules AS THEY WERE WRITTEN, in every answer and every language: the form of the league
	 *                 edits them, so they are never a translation
	 * @param prizes   the prizes as written, for the same reason
	 * @param rulesShown  what a reader of the language asked for is shown of the rules (TranslatedText#shown), and
	 *                 only in an answer asked for in a language; the answer with no {@code lang} is the answer it
	 *                 always was, field for field (owner, PDL P18, 25.11.2026)
	 * @param prizesShown the same of the prizes
	 * @param frozen   whether the league's season has frozen at this moment, asked of {@link SeasonClock#isFrozen}
	 *                 and of nothing else, which is the very question {@link LeagueWriteApi} and {@link LeagueMarkApi}
	 *                 ask before they refuse a change with {@code theSeasonIsFrozen}. The screen of the leagues reads
	 *                 it to lock what the route would refuse before anything is typed (owner, 21.12.2026, the plan of
	 *                 the screen accepted whole: „zamrznuta liga u prozoru ne nudi nijedno polje koje bi server
	 *                 odbio"). Answered by the server and not worked out by the screen, because the screen knows a
	 *                 day and the freeze falls at 16:00 on 1 January: a day would lock sixteen hours early. Not the
	 *                 record of the freeze ({@code season_frozen}) either, which the route does not ask
	 */
	record League(long id, String slug, String name, int season, String rules, String prizes,
			List<Long> raceIds, List<Long> eventIds, String logo, Crop crop, String smallLogo,
			boolean highlightsEvents, boolean frozen,
			@JsonInclude(JsonInclude.Include.NON_NULL) TranslatedText.Shown rulesShown,
			@JsonInclude(JsonInclude.Include.NON_NULL) TranslatedText.Shown prizesShown) {
	}

	/**
	 * Which circle of the mark is drawn, as three fractions between 0 and 1, under the portal's
	 * word {@code size} for V21's {@code crop_diameter}: the shape {@link TeamApi.Crop} gives a team's.
	 */
	record Crop(BigDecimal x, BigDecimal y, BigDecimal size) {
	}

	/** The address a picture is asked for at, followed by its digest (`PhotoApi`). */
	private static final String A_PICTURE_IS_ASKED_FOR_AT = "/api/photos/";

	/**
	 * @param member who the chain worked out is asking, or NULL for a visitor: this route is on
	 *             {@code ApiSecurity.READ_BY_ANYBODY}, so the overload of {@link WhatHeMayDo} that takes the caller
	 *             is the one asked, as {@link CompetitorApi} asks it
	 * @param lang the reader's language, absent for the texts as they were written and nothing else. A value not
	 *             shaped like a language tag is refused with 400 and no body, as {@code PageApi} refuses it.
	 */
	@GetMapping("/api/leagues")
	ResponseEntity<List<League>> leagues(@AuthenticationPrincipal WhoIsAsking.Member member,
			@RequestParam(name = TranslatedText.THE_LANGUAGE_ASKED_FOR, required = false) String lang) {
		if (TranslatedText.isMalformed(lang)) {
			return ResponseEntity.badRequest().build();
		}

		/* WHO MAY READ A LEAGUE BEFORE IT IS PUBLIC, asked once, before the rows: the administration of the
		   leagues reads every league, and everybody else every league whose season is public now. */
		boolean administration = member != null && mayHe.may(member, OVER_THE_LEAGUES);
		ZonedDateTime now = ZonedDateTime.now(clock);

		WhatIsTranslated rules = WhatIsTranslated.LEAGUE_RULES;
		WhatIsTranslated prizes = WhatIsTranslated.LEAGUE_PRIZES;

		return ResponseEntity.ok(db.sql("select l.id, l.slug, l.name, l.season, l.rules, l.prizes,"
						/* Gathered in the database rather than in a loop here: `array_agg` over
						   the join, ordered by the day the race is RUN - which is not always the
						   day of its event, because one event may run over more than one morning
						   (V7) - and an empty array rather than a null for a league nothing counts
						   towards yet. A league with no races is a real state and it answers with
						   an empty list, not with nothing. */
						+ " coalesce(("
						+ "   select array_agg(r.id order by r.date, r.id)"
						+ "   from league_race lr join race r on r.id = lr.race_id"
						+ "   where lr.league_id = l.id"
						+ " ), '{}') as race_ids,"
						/* And the events those races belong to, each once however many of its
						   races count. Written as a membership test rather than as a join with
						   `distinct`: an event is on the list or it is not, so there is no
						   duplicate to remove and no keyword whose loss would put one back. The
						   day here is the EVENT'S, which is the day the calendar lists it under
						   and the day the mouseover is read in. */
						+ " coalesce(("
						+ "   select array_agg(e.id order by e.date, e.id)"
						+ "   from btl_event e"
						+ "   where e.id in ("
						+ "     select r.event_id"
						+ "     from league_race lr join race r on r.id = lr.race_id"
						+ "     where lr.league_id = l.id"
						+ "   )"
						+ " ), '{}') as event_ids,"
						+ " mark.digest, mark.crop_x, mark.crop_y, mark.crop_diameter,"
						+ " l.highlights_events"
						+ (lang == null ? "" : ", " + rules.joinedColumns() + ", " + prizes.joinedColumns())
						+ " from league l"
						/* Left, because a league with no mark is an ordinary league and not one
						   missing from the list, the same reason `TeamApi` gives. */
						+ " left join photo mark on mark.id = l.logo_id"
						+ (lang == null ? "" : rules.joinedOver("l") + prizes.joinedOver("l"))
						+ " order by l.season, l.id")
				.params(lang == null ? Map.<String, Object>of() : Map.<String, Object>of("language", lang))
				.query((row, one) -> {
					/* Every column of `photo` is NOT NULL, so the digest is null exactly when no
					   picture joined, and the mark, its circle and its small one leave together or
					   not at all. */
					String mark = row.getString(9);

					return new League(row.getLong(1), row.getString(2), row.getString(3),
							row.getInt(4), row.getString(5), row.getString(6),
							List.of((Long[]) row.getArray(7).getArray()),
							List.of((Long[]) row.getArray(8).getArray()),
							mark == null ? null : A_PICTURE_IS_ASKED_FOR_AT + mark,
							mark == null ? null
									: new Crop(row.getBigDecimal(10), row.getBigDecimal(11),
											row.getBigDecimal(12)),
							mark == null ? null
									: PhotoApi.addressOfTheSmall(mark, row.getBigDecimal(10),
											row.getBigDecimal(11), row.getBigDecimal(12)),
							row.getBoolean(13),
							SeasonClock.isFrozen(row.getInt(4), now),
							TranslatedText.read(row, 14, row.getString(5), lang),
							TranslatedText.read(row, 17, row.getString(6), lang));
				})
				.list()
				.stream()
				/* Off the league's OWN season, and after every column is read, so the record of a league that is
				   answered is the same record whoever asks and only whether it is answered differs. */
				.filter(one -> administration || SeasonClock.aLeagueIsPublic(one.season(), now))
				.toList());
	}
}
