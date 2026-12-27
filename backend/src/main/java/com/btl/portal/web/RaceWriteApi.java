package com.btl.portal.web;

import com.btl.portal.domain.category.Category;
import com.btl.portal.domain.event.AStart;
import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.event.WhatARaceCarries;
import com.btl.portal.domain.event.WhatARaceCarries.Figures;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.mail.Gender;
import com.btl.portal.domain.mail.WhatAResultChangeSays;
import com.btl.portal.domain.mail.WhatAResultChangeSays.Run;
import com.btl.portal.domain.scoring.BtlScoreCalculator;
import com.btl.portal.domain.season.SeasonClock;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * AN ADMINISTRATOR PUTTING A RACE UNDER AN EVENT, CHANGING IT, AND TAKING IT OUT.
 *
 * <p>The other half of {@link EventWriteApi}, which said in as many words that this did
 * not exist yet. Everything about who may call it is that class's sentence and is not
 * repeated: {@code @RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)}, refused with 404 rather than 403
 * (ADL, owner 13.09.2026), and never a queue.
 *
 * <p><b>THE RIGHT IS {@code entity:events} AND NOT ONE OF ITS OWN, WHICH IS A DECISION
 * AND NOT A SHORTCUT.</b> PDL, 06.08.2026 and confirmed 11.08.2026: in the matrix of
 * rights „trke i znacke su ispale, jer nemaju svoj ekran: trka se definise unutar
 * dogadjaja". {@code admin_right} (V5) accordingly holds no {@code entity:races} row, and
 * {@code RightsAtTheDoorTest.everyRightARouteAsksForIsOneTheMatrixHolds} would fail on a
 * code invented here - a misspelt right is refused to every moderator and ALLOWED to the
 * superadmin, whose mode answers yes to any string at all.
 *
 * <p><b>THE WHOLE POINT OF THIS CLASS IS THE EVENT'S DAY, AND IT IS NOT A SECOND
 * FACT.</b> Owner, 10.08.2026: „Datum dogadjaja nije zaseban podatak nego dan prve trke
 * ... Trka uneta ili pomerena na raniji dan ne pravi gresku: dogadjaj tog trenutka
 * pocinje ranije i njegov datum je taj dan", and in his own words, „Datum dogadjaja uvek
 * postaje datum prve od trka." So each of the three routes below ends the same way:
 * {@code btl_event.date} is set to the earliest day any race of that event runs on. It
 * moves BACKWARDS when a race is entered or moved onto an earlier morning, and FORWARDS
 * when the race that was first is moved away or deleted - „uvek" is the owner's word and
 * it has no direction in it.
 *
 * <p><b>AND SO THE ADDRESS MOVES WITH IT WHEN THE YEAR DOES.</b> Owner, 10.08.2026:
 * „Adresa dogadjaja je naziv i godina", and an event moved inside its season keeps its
 * address. {@link EventAddress#keptOrRebuilt} is asked with the SAME NAME on both sides,
 * so it rebuilds exactly when the year moves and keeps the stored address otherwise -
 * including an imported one carrying a month, which no rule here could rebuild. This is
 * the portal's own behaviour and not a new rule: measured on the prototype on 23.08.2026
 * ({@code frontend/src/pages/adminEntities.test.tsx}, „confirms the day and the address it
 * really wrote, not the ones on the form"), where an event filed on 30.12.2026 through a
 * race was carrying {@code -2027} and „a copy made from it would have gone on carrying
 * it". The same screen measured the other half the same day, „refuses the address it
 * would write, not the one on the form": a rebuilt address another event already answers
 * at is refused, because „a result finds its event by the address".
 *
 * <p><b>The three questions themselves live in {@link TheDayOfAnEvent} since 19.10.2026</b>,
 * moved there word for word when the approval of a member's run began to put its race on an
 * event that is already there (PDL P9, „Nova trka na postojećem događaju"): two writers of one
 * rule ask it of one class. Every sentence above is still this class's reason for asking them.
 *
 * <p><b>AN EVENT LEFT WITH NO RACE AT ALL KEEPS THE DAY IT HAS, and that is a decision
 * with a boundary on each side.</b>
 *
 * <ul>
 * <li><b>One side:</b> delete the race of 02.06.2027 from an event that still runs on
 * 03.06.2027, and the event's day becomes 03.06.2027. There is a first race, so the
 * owner's rule answers and is obeyed.
 * <li><b>The other side:</b> delete the LAST race, and the event's day stays where it
 * was. „Dan prve trke" has no answer when there is no race, and the alternatives are
 * worse than useless: the column is NOT NULL (V7) so nothing can be cleared, and today's
 * date would file the event on a morning nothing has to do with it.
 * </ul>
 *
 * <p>It is also not a state the portal has to be taught. Owner, 23.08.2026: „Skup i
 * Trening nemaju trke", and „Skupovi ostaju jedini dogadjaji bez trka" - an event with no
 * race under it and a date of its own is an ordinary row that {@link EventWriteApi}
 * already writes, and one the calendar already draws. Deleting the last race leaves the
 * event in exactly that shape rather than in a new one.
 *
 * <p><b>AND A RACE IS ONLY EVER ENTERED UNDER AN EVENT THAT IS A RACE.</b> Owner,
 * 23.08.2026: „Kad se za Vrstu dogadjaja izabere Skup ili Trening, donja sekcija „Trke na
 * dogadjaju" ne postoji i trke se ne mogu dodavati." The screen takes the section away;
 * this refuses the write, because a rule that lives only in the screen is a rule the next
 * screen does not have.
 *
 * <p><b>WHAT IS NOT HERE, EACH NAMED RATHER THAN DISCOVERED.</b>
 *
 * <ul>
 * <li><b>Moving a race to another event.</b> Owner, 11.08.2026: „Forma trke se otvara pod
 * tek napravljenim dogadjajem, bez pitanja kom dogadjaju trka pripada: odgovor je na
 * strani iznad nje, a pitanje ciji odgovor stoji iznad njega je pitanje sa dostupnim
 * pogresnim odgovorom." So {@code eventId} sent to {@link #change} naming a different
 * event is REFUSED rather than dropped, which is the same choice {@link EventWriteApi}
 * makes for a country sent beside a codebook town: accepting the field and ignoring it
 * would tell the caller his choice was kept.
 * <li><b>Renaming an event onto the races that still carry its name.</b> Owner,
 * 23.08.2026: a race that still carries the default name follows its event, one renamed
 * by hand does not, „a ne poredi se sa nazivom dogadjaja". {@code renamed} is the field
 * that records it and this class writes it; the CASCADE belongs to
 * {@link EventWriteApi#change} and nothing on this server does it yet, which is a fault
 * of that route and not a thing this one left half done.
 * <li><b>Deleting the races of an event turned into a gathering.</b> The other half of
 * the owner's sentence above, and it is {@link EventWriteApi#change}'s to do.
 * <li><b>Any bound the FORM holds and the schema does not.</b> The table that enters
 * races refuses a distance over 1000 km and a climb over 30000 m
 * ({@code raceRows.ts}, {@code BOUNDS}). Those are the form's and are not copied here: a
 * number this class refused and the table would have held is a third voice with nothing
 * under it. What IS refused is what V7 refuses, each turned into a sentence.
 * <li><b>A recount of the runs at a race whose measures were changed anywhere but
 * {@link #change}.</b> {@link #change} is the one road in {@code src/main} that rewrites what a
 * race fixes, and the recount lives on it (see there). A measure written into the live
 * database by a script, which is how the calendar and the history are loaded (ADL, the
 * derivation of 20.09.2026 that historical data does not go into a migration), reaches no
 * counted run; whoever writes such a script recounts in it or sends the change through this
 * route. Since the owner's decision of 15.11.2026 (PDL P4: „Rezultat na trci zadate dužine
 * uvek nosi dužinu, uspon i spust svoje trke") that holds for a race of every year, the history
 * before 2027 and a frozen season included, and not only for a season still counted.
 * </ul>
 *
 * <p><b>Deleting is ONE statement, and that is a decision rather than an omission.</b>
 * Owner, 24.08.2026, in as many words: „Brisanje trke treba da pobrise i njene
 * rezultate." V7 already says so: {@code result_race_fk} cascades over
 * {@code (race_id, race_date)}. Measured in this commit rather than assumed, because two
 * more tables have grown a reference to a race since: {@code result_submission_race_fk}
 * (V10) is {@code on update cascade on delete cascade} over the same pair, and
 * {@code league_race_race_fk} (V19) is {@code on delete cascade} over
 * {@code (race_id, season)}. So a {@code delete from result} written here would be a
 * second place answering a question the schema has already answered, and the day the two
 * disagreed the schema would win silently.
 *
 * <p><b>It is still one DELETE, and since the ducats it is not alone in its transaction.</b> Before it, the
 * same transaction reads whose runs the cascade is about to take, because once it has run nothing is left
 * to read them from, and those members' ducats are reconciled after the commit
 * ({@link DucatsFollowTheResults}).
 */
@RestController
class RaceWriteApi {

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	static final String THE_EVENT_IS_NOT_KNOWN = "theEventIsNotKnown";

	static final String THE_EVENT_HOLDS_NO_RACES = "theEventHoldsNoRaces";

	static final String THE_RACE_CANNOT_CHANGE_EVENTS = "theRaceCannotChangeEvents";

	static final String THE_KIND_IS_NOT_KNOWN = "theKindIsNotKnown";

	static final String THE_LIMIT_BELONGS_TO_A_TIMED_RACE = "theLimitBelongsToATimedRace";

	static final String THE_DISTANCE_BELONGS_TO_A_RACE_OF_A_LENGTH =
			"theDistanceBelongsToARaceOfALength";

	static final String THE_DISTANCE_IS_NOT_KEPT_EXACTLY = "theDistanceIsNotKeptExactly";

	static final String THE_CLIMB_OR_THE_FALL_IS_NEGATIVE = "theClimbOrTheFallIsNegative";

	static final String THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON =
			"theRaceCountsInALeagueOfItsSeason";

	static final String THE_ADDRESS_IS_TAKEN = "theAddressIsTaken";

	/** Neither „09:00" nor the empty text that says there is none ({@link AStart}). */
	static final String THE_START_IS_NOT_AN_HOUR = "theStartIsNotAnHour";

	/** A limit below nought, or one beside a timed race, which IS its own limit: refused rather than dropped, as
	 *  {@link #THE_LIMIT_BELONGS_TO_A_TIMED_RACE} is. */
	static final String THE_CUTOFF_IS_NOT_OF_THIS_RACE = "theCutoffIsNotOfThisRace";

	/**
	 * PDL P9, owner, 06.11.2026 and 07.11.2026: a race of the year just ended is refused, at any time of
	 * the year, on an event that is still ahead (today's included), because the event would begin on it and
	 * be pulled back into the year before ({@link TheDayOfAnEvent#pullsAnEventStillAheadIntoTheYearJustEnded}).
	 * The whole event moved by {@code EventWriteApi#change} is not this question and stays allowed. {@code VerificationWriteApi} refuses the
	 * same move. 409.
	 */
	static final String AN_EVENT_STILL_AHEAD_WOULD_MOVE_INTO_THE_YEAR_JUST_ENDED =
			"anEventStillAheadWouldMoveIntoTheYearJustEnded";

	/** PDL P10b: a race that carries a result already written may not be moved across
	 *  1 January. The same literal {@link EventWriteApi#THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR}
	 *  holds, declared again rather than referenced - the same choice this class already
	 *  made for {@link #THE_ADDRESS_IS_TAKEN}. */
	static final String THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR =
			"theDateWouldMoveAResultToAnotherYear";

	/** PDL P4, the owner's answers of 10.10.2026 on the recount: a race that carries an
	 *  approved result keeps its kind, refused with this reason the way P10b refuses a move
	 *  across 1 January. {@link #change} says why. */
	static final String THE_KIND_CANNOT_CHANGE_ONCE_RUNS_ARE_COUNTED =
			"theKindCannotChangeOnceRunsAreCounted";

	/**
	 * THE RACE AS WRITTEN WOULD MAKE A RUN AT IT WORTH MORE THAN ANY RUN CAN BE, once its runs are counted
	 * again at it ({@link TheRunsOfARace#wouldMakeOneImpossible}). PDL P4, owner, 10.10.2026: „Nikad broj
	 * bodova nece biti veci nego trocifren uz jos dve decimale" ({@link PointsOfARun#THE_MOST_A_RUN_IS_WORTH});
	 * until then the recount met {@code numeric(8,2)} and the save answered 500. Refused before anything is
	 * written, as P10b is, and 409 for P10b's reason: the race alone is a race, it is the runs already on it
	 * that it cannot carry.
	 */
	static final String THE_RACE_WOULD_MAKE_A_RUN_IMPOSSIBLE = "theRaceWouldMakeARunImpossible";

	/** What a race that fixes no measure of that sort carries (V7, and PDL on 0/0). */
	private static final BigDecimal NO_DISTANCE = BigDecimal.ZERO;

	private static final int NO_LIMIT = 0;

	/** How long a course may be said to stay open, in seconds: the two hundred hours the form takes (`raceRows.BOUNDS`). */
	private static final int THE_LONGEST_A_COURSE_IS_OPEN = 200 * 60 * 60;

	/** And the shortest, where one is said at all: the tenth of an hour the form takes (`raceRows.BOUNDS`). A limit
	 *  already written stays as it is, and is asked nothing while an edit does not move it. */
	private static final int THE_SHORTEST_A_COURSE_IS_OPEN = 6 * 60;

	private final JdbcClient db;

	private final DucatsFollowTheResults ducats;

	/**
	 * Written by hand rather than left on the method, the same choice
	 * {@link EventWriteApi} made and for the same reason: writing a race and moving the
	 * day its event begins on is one thing that must all happen or none of it.
	 */
	private final TransactionTemplate inOneTransaction;

	/**
	 * The moment, off the bean rather than off {@code ZonedDateTime.now()}, for the reason
	 * {@code WhatTimeItIs} gives and {@link LeagueWriteApi} already follows: whether a season
	 * has frozen has to be measurable on both sides of 1 January at 16:00 without waiting for
	 * one. Asked by {@link #change} alone, and only about the season of the race it changes.
	 */
	private final Clock clock;

	/**
	 * Whether the beginners' category is open to a member, asked before a recount and after it
	 * so that a member it closes or opens again for the next season is told. The one home of the
	 * half of that question the database answers; the threshold is {@link Category}'s.
	 */
	private final BestOfficialSeason bestOfficialSeason;

	RaceWriteApi(JdbcClient db, TransactionTemplate inOneTransaction, Clock clock,
			BestOfficialSeason bestOfficialSeason, DucatsFollowTheResults ducats) {
		this.db = db;
		this.ducats = ducats;
		this.inOneTransaction = inOneTransaction;
		this.clock = clock;
		this.bestOfficialSeason = bestOfficialSeason;
	}

	/**
	 * WHAT THE FORM SENDS.
	 *
	 * <p>There is no {@code category}, because a race carries one and it is the length and
	 * nothing else, by the exact value and with no tolerance (PDL): {@code race.category}
	 * is a generated column in V7 and the owner took the column off the screen on
	 * 23.08.2026, „U dodavanju trka na dogadjaju (administriranje) ne treba da postoji
	 * Kategorija kolona ipak". Asking for it would be a second answer to a question the
	 * table already answers.
	 *
	 * <p><b>The defaults below are {@link #add}'s, and since ADL A54 they are ONLY
	 * {@link #add}'s.</b> On entry every field but {@code eventId} may be left out and
	 * each default is the owner's rather than a convenience. On {@link #change} a field
	 * left out is refused instead, because a default that fills a blank when a race is
	 * entered overwrites a fact when one is edited; that method's javadoc says which
	 * fields and why the other three are not among them.
	 *
	 * @param eventId       which event this race is one of. Required by {@link #add} and,
	 *                      on {@link #change}, either left out or the event the race is
	 *                      already under
	 * @param name          what the race is called. Left out it is the name of its event
	 *                      (owner, 23.08.2026: „po default-u naziv dogadjaja"); sent
	 *                      blank it is refused, because that name „moze se promeniti, ne
	 *                      obrisati"
	 * @param renamed       whether that name was given by hand, which is what decides
	 *                      whether the race follows its event when the event is renamed
	 *                      (owner, 23.08.2026). Asked of the caller and not worked out
	 *                      here, for the reason the class javadoc gives
	 * @param date          the day this race runs on. Left out it is the day of its event,
	 *                      „svaka trka nosi svoj dan, koji podrazumevano ostaje dan
	 *                      dogadjaja" (owner, 10.08.2026)
	 * @param kind          one of {@link WhatARaceCarries#KINDS}; left out it is a race of
	 *                      a length
	 * @param limitSeconds  how long a timed race lasts, in SECONDS, which is what the
	 *                      record keeps. The table that enters one asks in hours and does
	 *                      the one conversion there is ({@code raceRows.ts})
	 * @param distanceKm    how long a race of a length is
	 * @param ascentM       how much it climbs, and left out it is nought
	 * @param descentM      and how much it falls
	 * @param startTime     when it starts, „09:00" by the clock of its place, and the EMPTY text where nobody wrote it
	 *                      ({@link AStart} says why the two are told apart). It decides no rule about a day: owner,
	 *                      11.08.2026, „rezultat na trku moguće uneti na kalendarski dan te trke ili kasnije"
	 * @param cutoffSeconds how long the course is open, in seconds, nought where there is no limit and always nought on
	 *                      a timed race. Neither scored nor asked when a race is recognised
	 */
	record Upsert(Long eventId, String name, Boolean renamed, LocalDate date, String kind,
			Integer limitSeconds, BigDecimal distanceKm, Integer ascentM, Integer descentM, String startTime,
			Integer cutoffSeconds) {
	}

	/** Why a race could not be written. */
	record Refused(String reason) {
	}

	/**
	 * The same refusal, SAYING WHICH FIELDS WERE LEFT OUT.
	 *
	 * <p>ADL A54 asks for both halves and not just the first: „`PUT` koji ne posalje neko
	 * polje odbija se sa 400, i kaze se sta fali." A 400 that does not name the field
	 * leaves an administrator with a full form and no idea which box the server could not
	 * see.
	 *
	 * <p>{@code reason} is first and carries the same word a {@link Refused} would, so
	 * every caller that reads a refusal by its reason reads this one unchanged; the list
	 * is what is added, not what is swapped. The names in it are the components of
	 * {@link Upsert}, which are the names the JSON uses, so what comes back is the name of
	 * the field the caller failed to send rather than a translation of it.
	 *
	 * <p><b>AND TODAY ONLY {@code /api/races/{id}} SENDS IT, which is measured and not an
	 * intention.</b> {@code PUT /api/events/{id}} and {@code PUT /api/moderators/{id}}
	 * answer a bare {@code {"reason": ...}} with no list at all, so a client written
	 * against this shape must not assume the other two carry it. That half of A54 is
	 * outstanding on those two routes and is carried as separate work; because
	 * {@code reason} is common to both shapes, a client that reads only the reason works
	 * against all three in the meantime.
	 */
	record NotComplete(String reason, List<String> missing) {
	}

	/**
	 * @param eventDate the day the event begins on now that this has landed, which the
	 *                  caller cannot know because it is worked out from every race there
	 *                  is and not from the one he sent
	 * @param eventSlug and the address it answers at, for the same reason
	 */
	record Written(long id, LocalDate eventDate, String eventSlug) {
	}

	/** A request that has already been judged good, with every default filled in. */
	private record Checked(String name, boolean renamed, LocalDate date, String kind,
			int limitSeconds, BigDecimal distanceKm, int ascentM, int descentM, LocalTime start,
			int cutoffSeconds) {
	}

	/** The race being changed, as it stood before the change: its name and its own day, which
	 *  are how a run at it reads in the line about the run as it was, and what it fixes. */
	private record AsItStands(String name, LocalDate day, WhatARaceCarries.ARace fixes) {
	}

	/**
	 * A WRITE OF A RACE THAT MOVES ITS EVENT ONTO AN ADDRESS TAKEN WHILE IT WAS BEING WRITTEN ({@link TheDayOfAnEvent}).
	 *
	 * <p>Answered here and not inside the write: the exception has taken the whole transaction back, and it leaves the
	 * method before anything that follows a commit.
	 */
	@ExceptionHandler(TheDayOfAnEvent.TheAddressWasTakenMeanwhile.class)
	ResponseEntity<?> theAddressWasTakenMeanwhile() {
		return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
	}

	@PostMapping("/api/races")
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	ResponseEntity<?> add(@RequestBody Upsert typed) {
		if (typed.eventId() == null || blank(typed.name())) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		List<TheEditionsOfAName.Edition> stood = new ArrayList<>();
		ResponseEntity<?> answer = inOneTransaction.execute(committing -> {
			/* THE EVENT, HELD FOR THIS WRITE FROM THE FIRST QUESTION; `theEventOfTheRaceHeldForThisWrite`
			   says why, and that an addition does the same. */
			Optional<TheDayOfAnEvent.Standing> event =
					TheDayOfAnEvent.theEventHeldForThisWrite(db, typed.eventId());

			/* A key the form carries and no row answers to, which is the same shape
			   `EventWriteApi` answers a town nobody has with: a 400 about the form and not
			   a 404 about the race, since the race being written is not the thing that is
			   missing. Left to the database it would be `race_event_fk` and a 500. */
			if (event.isEmpty()) {
				return no(HttpStatus.BAD_REQUEST, THE_EVENT_IS_NOT_KNOWN);
			}

			ResponseEntity<?> wrong = whatIsWrongWith(typed, event.get(), NO_LIMIT);

			if (wrong != null) {
				return wrong;
			}

			Checked checked = checked(typed, event.get());
			LocalDate beginning = TheDayOfAnEvent.theDayItWillBeginOn(db, event.get(), null,
					checked.date());

			/* PDL P9, 06.11.2026: asked before the address, which it would otherwise be answered by
			   (the move into the year before is what makes the address another). */
			if (TheDayOfAnEvent.pullsAnEventStillAheadIntoTheYearJustEnded(event.get(), beginning,
					now())) {
				return no(HttpStatus.CONFLICT, AN_EVENT_STILL_AHEAD_WOULD_MOVE_INTO_THE_YEAR_JUST_ENDED);
			}

			String address = TheDayOfAnEvent.addressFor(event.get(), beginning);

			if (EventWriteApi.addressIsTakenBySomebodyElse(db, address, event.get().id())) {
				return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
			}

			long written = db.sql("insert into race (event_id, name, renamed, date, kind,"
							+ " limit_seconds, distance_km, ascent_m, descent_m, start_time, cutoff_seconds)"
							+ " values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning id")
					.params(event.get().id(), checked.name(), checked.renamed(), checked.date(),
							checked.kind(), checked.limitSeconds(), checked.distanceKm(),
							checked.ascentM(), checked.descentM(), checked.start(), checked.cutoffSeconds())
					.query(Long.class).single();

			theEventBeginsOn(event.get(), beginning, address, stood);

			return ResponseEntity.status(HttpStatus.CREATED)
					.body(new Written(written, beginning, address));
		});

		theLineFollowsTheDay(stood);

		return answer;
	}

	/**
	 * CHANGING ONE, INCLUDING THE DAY IT RUNS ON.
	 *
	 * <p><b>The calendar may be changed backwards</b> (owner, 31.07.2026), so nothing here
	 * refuses on what day it is. A race run in 2019 is edited exactly like one to be run next
	 * spring. What day it is decides one thing only, and it is neither whether the race may be
	 * written nor, since 15.11.2026, whether the runs counted at it are counted again: whether a
	 * correction asks about the beginners' category of the members who ran it (below).
	 *
	 * <p><b>The results travel with it and nothing here says so.</b>
	 * {@code result_race_fk} and {@code result_submission_race_fk} are both
	 * {@code on update cascade} over {@code (race_id, race_date)}, so the database rewrites
	 * the day on every result and every submission the moment a race is moved. Written any
	 * other way, the reference would be violated and an administrator would meet a 500.
	 *
	 * <p><b>UNLESS THAT REWRITE WOULD LAND A RESULT IN ANOTHER YEAR (PDL P10b, owner
	 * 22.09.2026), in which case the write is refused before anything happens.</b> A frozen
	 * season (V17) reads a record rather than computing one, so a result cascaded into a
	 * year it was never frozen under leaves two tables disagreeing with nothing to say so.
	 * {@link EventWriteApi#wouldStrandAResultInAnotherYear(JdbcClient, long, LocalDate,
	 * LocalDate)} asks it of THIS race's own current day, never of the event's, since this
	 * route moves one race and leaves the rest of its event standing.
	 *
	 * <p><b>AND WHAT THE RACE FIXES TRAVELS TO EVERY RUN ALREADY COUNTED AT IT.</b> PDL P4, the
	 * owner's decision of 20.09.2026, in his own words: „Upisao bih nule, a onda kad jednog dana
	 * promenim, portal treba da preracuna i bodove osim ako je sezona zamrznuta." Its last
	 * clause, „osim ako je sezona zamrznuta", no longer holds: the owner's decision of 15.11.2026
	 * below recounts a frozen season too and keeps its tables as they froze. So once the
	 * race is written, every row of {@code result} at it is counted again - whoever's it is, a
	 * member whose fee has lapsed and a member with two runs at one race among them - through the
	 * two homes every other road already uses: {@link WhatARaceCarries#figuresOf} says which
	 * figure is the race's and which the runner's, and {@link BtlScoreCalculator} turns the four
	 * into points. The request carries no field for points, so there is nothing to ignore.
	 *
	 * <p><b>Only when the edit moved something the race FIXES</b>, compared against the race as
	 * it stood before this write ({@link WhatARaceCarries#whatItFixesMoved} says what that is,
	 * and why the length and the limit are in it beside the climb and the fall). The screen
	 * sends every race of an event each time the event is saved ({@code AdminEvents.tsx},
	 * {@code writeTheRaces}), so a recount on every PUT would rewrite every run at every race of
	 * the event for a change to its description.
	 *
	 * <p><b>Inside this transaction, and after every refusal above it.</b> A refusal this method
	 * RETURNS commits whatever was written before it - which is why the league and P10b are
	 * asked before the race is written at all - so a recount placed above them would stand under
	 * a 409. Inside rather than after is the shape the owner chose on 21.09.2026 for the approval
	 * of a run (ADL A36, in the journal's wording: the result and the rankings inside the
	 * transaction); that a recount is the same kind of write is my reading.
	 *
	 * <p><b>THE OWNER'S THREE ANSWERS OF 10.10.2026</b> (PDL P4, „Preračun bodova pri izmeni mera
	 * trke: tri odgovora (PR 504)"), each chosen among outcomes put to him, in the journal's
	 * wording:
	 *
	 * <ul>
	 * <li><b>A change of KIND on a race that carries an approved result is refused:</b> „Promena
	 * VRSTE trke koja već ima odobrene rezultate se odbija uz razlog (409), kao pomeranje trke
	 * preko 1. januara; ništa se ne gubi." Asked with the other refusals, before the race is
	 * written. Why a refusal and not a recount: a run counted at a race of a length carries the
	 * course and not what the runner covered, so counting it again under another kind would
	 * invent the runner's figure, and a later correction of what the new kind fixes would write
	 * over his own - the review of this route found exactly that, a marathon turned into six
	 * hours and its limit then corrected, which took every runner's real time away for good.
	 * Only an APPROVED run stops it. A run still waiting is counted at its approval against the
	 * race as it stands then, and the moderator may set the runner's figures himself
	 * ({@code VerificationWriteApi}); that „odobrene rezultate" leaves the waiting ones out is
	 * my reading.
	 * <li><b>The second answer of 10.10.2026, that a frozen season and the history before 2027
	 * count nothing again, was OVERTURNED by the owner on 15.11.2026</b> (PDL P4, the same
	 * section, „[ODLUKA 15.11.2026, vlasnik, menja tačku (2)]"), in his own words: „Promenio sam
	 * vertikalne nagibe na trci od 5km. Zasto su Kalini ostali stari parametri u rezultatu! Takva
	 * trka vise ne postoji, ovo ne sme da se desava nikad i nigde na sajtu". In the journal's
	 * wording: „Rezultat na trci zadate dužine uvek nosi dužinu, uspon i spust svoje trke i bodove
	 * izračunate iz njih, i u istoriji pre 2027 i u zamrznutoj sezoni; izmena mera trke zato uvek
	 * preračunava njene rezultate. Zamrznuta tabela i rang lista ostaju konstante kakve su
	 * zamrznute." So the year of the race decides nothing about WHETHER its runs are counted
	 * again. The tables stay still without asking it here: a season whose freeze has been written
	 * down ({@code season_frozen}) is drawn from its snapshot ({@link FrozenSeasonApi}, V84) and its
	 * threshold is read off {@code season_points_at_freeze} ({@link BestOfficialSeason}), and
	 * nothing below writes a table whose name begins with {@code season_}. That a race to a limit
	 * of a frozen season takes its corrected limit onto its runs too is derived from „izmena mera
	 * trke zato uvek preračunava njene rezultate", which names no kind, and is not his sentence.
	 * What the year still decides is whether the beginners' category is asked (the next point).
	 * <li><b>A member whose run it counted again is told, in his inbox and never by post:</b>
	 * „Član kome izmena trke promeni rezultat dobija red u sandučetu sa starom i novom
	 * vrednošću, i poruku o početničkoj kategoriji kad joj preračun zatvori ili ponovo otvori
	 * pravo, u oba smera; mejl ne ide." One line per run that changed, to the member whose run
	 * it is and to nobody else; a run the correction left exactly as it was is not a run it
	 * changed. And one line per member whose beginners' category for the season after the
	 * race's was open before the recount and is closed after it, or the other way round - the
	 * line an approval writes when it closes one (27.09.2026), here in both directions.
	 * <b>A race of a season that has frozen asks nothing about the category</b>, which is the line
	 * {@code ResultsByTheLeagueApi#asksTheCategory} keeps for the league's entry, change and
	 * deletion in such a season, and asked of the clock for the same reason: the right of the
	 * season after it is counted at the freeze (PDL, owner, 30.10.2026, „Prag od 12 bodova koji
	 * zatvara početničku broji bodove sezone u trenutku njenog zamrzavanja"), so nothing written
	 * into the season afterwards moves it. A year before {@link SeasonClock#FIRST_SEASON} is asked
	 * like any season not frozen and answers the same both times, since no year before the first
	 * season counts towards the category ({@link BestOfficialSeason}).
	 * </ul>
	 *
	 * <p><b>A run that is still waiting, and a submission already decided, are not rows of
	 * {@code result} and are not touched:</b> the approval counts a waiting run against the race
	 * as it stands at that moment, and a decided submission records what was counted when it was
	 * decided.
	 *
	 * <p><b>This overturns a sentence that cannot be edited.</b> {@code V10__result_submission.sql},
	 * lines 33 and 34, says that a race edited afterwards „must not silently rescore what was
	 * already run". The header predates the owner's decision of 20.09.2026, which overturns it;
	 * a merged migration is never edited (ADL A2, {@code MigrationsAreImmutableTest}), so the
	 * correction stands here, beside the recount.
	 *
	 * <p><b>A FIELD LEFT OUT IS REFUSED HERE, AND THAT IS THE ONE PLACE THIS ROUTE IS NOT
	 * {@link #add}.</b> ADL A54, owner, 19.09.2026, on three offered outcomes: „`PUT` koji
	 * ne posalje neko polje odbija se sa 400, i kaze se sta fali."
	 *
	 * <p><b>„Isto na svakoj upisnoj ruti portala, bez izuzetka" is not part of that owner
	 * sentence</b>, and was corrected 19.09.2026 when an independent review of PR 309 found
	 * it standing here in his voice without being his: it was this codebase's own extension
	 * of a choice made for one route into a rule for the whole portal. What A54 actually
	 * settles for every route, the owner's own words the same day and also on three offered
	 * outcomes, is narrower: „izostavljeno polje nikad ne sme tiho da promeni vrednost; sme
	 * da znaci 'ne diraj', nikad 'vrati na podrazumevano'." A route picks which of the two a
	 * left-out field means and says which; this route picks refusal.
	 *
	 * <p><b>THIS IS THE FIRST ROUTE THAT CARRIES A54 IN FULL, and saying otherwise is the
	 * mistake this very decision is about.</b> {@link EventWriteApi#change} BEGAN the
	 * precedent and does not finish it: measured 19.09.2026 on PR 304, it asks for two of
	 * its nine fields, {@code name} and {@code date}, and still overwrites the other four
	 * with defaults written for ENTRY - a {@code PUT /api/events/{id}} carrying only
	 * {@code name}, {@code date} and {@code placeId} answers 200 and turns a
	 * {@code training} into a {@code race}, drops {@code featured}, and empties the
	 * description and the link. Until that measurement this javadoc claimed the precedent
	 * already answered this way, which was untrue in the one direction that matters: a
	 * sentence claiming a precedent that exists only in part is an instruction to the next
	 * reader to make the same mistake, which is what A54 says in as many words. ADL A54
	 * carries the correction and the numbers.
	 *
	 * <p><b>So the other two writing routes are NOT aligned yet.</b>
	 * {@code PUT /api/events/{id}} and {@code PUT /api/moderators/{id}} are carried as a
	 * separate piece of work and are not this branch's to fix. Whoever reads this before
	 * that work has landed should expect them to differ, not copy them.
	 *
	 * <p><b>What was wrong with taking the defaults, and it is why this is a decision and
	 * not a tidy-up.</b> The defaults in {@link #checked} are written for ENTRY: a race
	 * with no name is called after its event, a race with no day runs on its event's day.
	 * Applied to an EDIT they do not fill a blank, they OVERWRITE something. A PUT that
	 * left out {@code date} moved the race onto the event's morning and said 200; and
	 * because {@code result_race_fk} and {@code result_submission_race_fk} are
	 * {@code on update cascade} over {@code (race_id, race_date)}, the database rewrote the
	 * day of every result and every submission of that race along with it. A PUT that left
	 * out {@code name} renamed the race to its event and set {@code renamed} back to false.
	 * Neither said so.
	 *
	 * <p><b>Why this was settled by the owner rather than fixed.</b> The review of PR 300
	 * ran two OPPOSITE mutations - „a race keeps its own day" and „a race takes its event's
	 * day" - and the whole suite passed on both. Two opposite behaviours that both pass is
	 * a question about what the portal MEANS, not a fault in it, so it went to the owner.
	 *
	 * <p><b>Which fields, and why not all of them.</b> Everything {@link #checked} would
	 * otherwise default: {@code name}, {@code renamed}, {@code date}, {@code kind},
	 * {@code ascentM}, {@code descentM}, {@code startTime} and {@code cutoffSeconds}. {@code eventId} is not one, because not naming
	 * an event is the ordinary shape of this form (the event is the page above it) and
	 * naming a DIFFERENT one has its own refusal. {@code limitSeconds} and
	 * {@code distanceKm} are not either, and that is the older decision rather than an
	 * exception to this one: V7 pairs each of them to a kind with a biconditional, so each
	 * is sent exactly when its kind calls for it and REFUSED when it does not. Demanding
	 * them unconditionally would refuse every race of a length for not sending a limit.
	 *
	 * <p><b>Everything else is as sent, which is what a PUT means here.</b> The rules a
	 * form is judged by are the same ones {@link #add} uses, in the same method, so a race
	 * is judged one way whichever door it came through. A portal that grew a second, looser
	 * answer on the edit would let an administrator walk every rule by writing a good race
	 * and then changing it into a bad one.
	 */
	@PutMapping("/api/races/{id}")
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	ResponseEntity<?> change(@PathVariable long id, @RequestBody Upsert typed) {
		/* BEFORE THE ROW IS LOOKED FOR, which is the order `EventWriteApi#change` keeps:
		   a form that could not be written is answered the same whether the key exists or
		   not, so this says nothing about which races there are. */
		List<String> missing = whatTheEditLeftOut(typed);

		if (!missing.isEmpty()) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
					.body(new NotComplete(THE_FORM_IS_NOT_COMPLETE, missing));
		}

		if (blank(typed.name())) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		List<Long> moved = new ArrayList<>();
		List<TheEditionsOfAName.Edition> stood = new ArrayList<>();
		ResponseEntity<?> answer = inOneTransaction.execute(committing -> {
			Optional<TheDayOfAnEvent.Standing> event = theEventOfTheRaceHeldForThisWrite(id);

			/* THE SAME ANSWER SOMEBODY WITHOUT THE RIGHT GETS, and that is deliberate: a
			   race that is not there and one he may not touch say the same thing, which is
			   ADL A8 applied to a row rather than to a route. */
			if (event.isEmpty()) {
				return no(HttpStatus.NOT_FOUND, null);
			}

			if (typed.eventId() != null && typed.eventId() != event.get().id()) {
				return no(HttpStatus.BAD_REQUEST, THE_RACE_CANNOT_CHANGE_EVENTS);
			}

			ResponseEntity<?> wrong = whatIsWrongWith(typed, event.get(), theCutoffAsItStands(id));

			if (wrong != null) {
				return wrong;
			}

			Checked checked = checked(typed, event.get());

			/* A RACE MAY NOT LEAVE THE SEASON OF A LEAGUE THAT COUNTS IT, and this turns
			   the database's refusal into a sentence rather than a 500. `league_race`
			   carries the season in BOTH of its foreign keys on purpose (V19: „a row that
			   names a league of one year and a race of another satisfies neither"), and
			   `league_race_race_fk` is `on delete cascade` and NOT `on update cascade` -
			   measured against a real PostgreSQL rather than read off the file.

			   Asked of `league_race.season` and not of the year this method works out, so
			   the question is the one the constraint itself asks. */
			if (countsInALeagueOfAnotherSeason(id, checked.date().getYear())) {
				return no(HttpStatus.CONFLICT, THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON);
			}

			/* THE RACE AS IT STANDS BEFORE THIS WRITE, read once: its own day for P10b just
			   below, and what it fixes for the recount at the end. HELD FROM HERE, before the three
			   questions about the runs at it: a run being written at this moment holds the race as it is
			   (`ResultsByTheLeagueApi.raceHeldAsItIs`, `VerificationWriteApi.theRaceOfTheRunIsHeld`), so it is
			   waited for and then asked about and counted again with the rest, and one that comes later reads the
			   race as written here. */
			AsItStands before = theRaceHeldAsItStands(id);

			/* AND EVERYBODY WHO RAN AT IT, by their keys, where their runs will be counted again: before any run is
			   written, as his deletion takes him and then his runs, and as hard as a save holds him, so that a save on
			   another race and this recount take turns over his category (`TheRunsOfARace.whoRanIsHeld`). */
			if (WhatARaceCarries.whatItFixesMoved(before.fixes(), whatItFixes(checked))) {
				TheRunsOfARace.whoRanIsHeld(db, id);
			}

			/* PDL P10b, asked before anything is written for the same reason the league
			   check above is: a refusal that had already moved the race would answer 409
			   and leave the calendar changed. */
			if (EventWriteApi.wouldStrandAResultInAnotherYear(db, id, before.day(),
					checked.date())) {
				return no(HttpStatus.CONFLICT, THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR);
			}

			/* PDL P4, the owner's answer of 10.10.2026: a race that carries an approved run keeps
			   its kind, refused with a reason the way P10b just above refuses a move across
			   1 January, and asked here for the same reason - before anything is written. */
			if (!before.fixes().kind().equals(checked.kind()) && carriesACountedRun(id)) {
				return no(HttpStatus.CONFLICT, THE_KIND_CANNOT_CHANGE_ONCE_RUNS_ARE_COUNTED);
			}

			/* AND A RACE THAT WOULD COUNT A RUN AT IT AS ONE NOBODY RAN, asked before anything is written
			   for the reason P10b is (THE_RACE_WOULD_MAKE_A_RUN_IMPOSSIBLE). */
			if (aRunWouldBeImpossible(id, before, checked)) {
				return no(HttpStatus.CONFLICT, THE_RACE_WOULD_MAKE_A_RUN_IMPOSSIBLE);
			}

			LocalDate beginning = TheDayOfAnEvent.theDayItWillBeginOn(db, event.get(), id,
					checked.date());

			/* The same question as in {@link #add}, asked of the day this race is moved to. */
			if (TheDayOfAnEvent.pullsAnEventStillAheadIntoTheYearJustEnded(event.get(), beginning,
					now())) {
				return no(HttpStatus.CONFLICT, AN_EVENT_STILL_AHEAD_WOULD_MOVE_INTO_THE_YEAR_JUST_ENDED);
			}

			String address = TheDayOfAnEvent.addressFor(event.get(), beginning);

			if (EventWriteApi.addressIsTakenBySomebodyElse(db, address, event.get().id())) {
				return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
			}

			db.sql("update race set name = ?, renamed = ?, date = ?, kind = ?, limit_seconds = ?,"
							+ " distance_km = ?, ascent_m = ?, descent_m = ?, start_time = ?, cutoff_seconds = ?"
							+ " where id = ?")
					.params(checked.name(), checked.renamed(), checked.date(), checked.kind(),
							checked.limitSeconds(), checked.distanceKm(), checked.ascentM(),
							checked.descentM(), checked.start(), checked.cutoffSeconds(), id)
					.update();

			theEventBeginsOn(event.get(), beginning, address, stood);

			recountItsRunsIfWhatItFixesMoved(id, before, checked);

			/* EVERY MEMBER WITH A RUN HERE, whether or not the recount above rewrote it: a day moved moves
			   the day of every run at the race with it (`result_race_fk`, on update cascade, V7), and a
			   ducat of a month is the day's. */
			moved.addAll(whoRanAt(id));

			return ResponseEntity.ok(new Written(id, beginning, address));
		});

		/* AND THEIR DUCATS AFTER THE COMMIT. What is told of it is {@link AwardingDucats}' (PDL, 12.11.2026:
		   only a ducat a result brought in from the start of awarding carried over). A refusal above wrote
		   nothing and named nobody. */
		theLineFollowsTheDay(stood);
		ducats.follow(moved);

		return answer;
	}

	/**
	 * WHETHER THE RECOUNT OF THIS WRITE WOULD MAKE A RUN ALREADY WRITTEN AT THIS RACE ONE NOBODY RAN: asked before
	 * anything is written, and only where what the race fixes moved, since a race whose fixed figures stay leaves
	 * every run as it was.
	 *
	 * @param id     the race
	 * @param before the race as it stood before the write
	 * @param race   the race as it would be written
	 */
	private boolean aRunWouldBeImpossible(long id, AsItStands before, Checked race) {
		WhatARaceCarries.ARace after = whatItFixes(race);

		/* Only where the recount below would move a run: a race whose fixed figures stay leaves every run
		   as it was, and a run already written is not this write's to judge. */
		return WhatARaceCarries.whatItFixesMoved(before.fixes(), after)
				&& TheRunsOfARace.wouldMakeOneImpossible(db, id, after, TheRunsOfARace.at(db, id));
	}

	/**
	 * THE RUNS AT THIS RACE COUNTED AGAIN, AND EACH MEMBER WHOSE RUN MOVED TOLD IN HIS INBOX,
	 * when the edit moved something the race fixes and nothing below says otherwise.
	 * {@link #change} carries the decisions and the reason for each condition; this is the order
	 * they are asked in.
	 *
	 * @param id     the race
	 * @param before the race as it stood before the write
	 * @param race   the race as it has just been written
	 */
	private void recountItsRunsIfWhatItFixesMoved(long id, AsItStands before, Checked race) {
		WhatARaceCarries.ARace after = whatItFixes(race);

		/* THE SEASON THE RUNS AT THIS RACE ARE IN, read off the race as it stood. P10b has just
		   refused any move that would carry a run into another year, so wherever there is a run
		   to count again, the year before this write and the year after it are one year - and
		   where there is none, the two cannot be told apart and nothing here tries. */
		int season = before.day().getYear();

		/* NOT ASKED WHETHER THE SEASON HAS FROZEN OR IS BEFORE THE FIRST ONE, and that is the
		   owner's decision of 15.11.2026 (PDL P4): „Rezultat na trci zadate dužine uvek nosi dužinu,
		   uspon i spust svoje trke i bodove izračunate iz njih, i u istoriji pre 2027 i u zamrznutoj
		   sezoni". The season decides only whether the category is asked, below. */
		if (!WhatARaceCarries.whatItFixesMoved(before.fixes(), after)) {
			return;
		}

		/* EVERY ROW OF `result` AT THIS RACE AND NO OTHER, whoever's it is. A change of kind never
		   reaches here with a row to read: {@link #change} refuses it on a race that carries one. */
		List<TheRunsOfARace.Counted> runs = TheRunsOfARace.at(db, id);

		/* WHETHER THE BEGINNERS' CATEGORY WAS OPEN TO EACH OF THEM FOR THE SEASON AFTER THE
		   RACE'S, asked before a single row moves: the season after, never the race's own, which
		   is the line `VerificationWriteApi` keeps for an approval and `BestOfficialSeason` says
		   why. And not at all in a season that has frozen (see {@link #change}): no member is then
		   remembered, so no line about a category is written. */
		int theSeasonAfter = season + 1;
		Map<Long, Boolean> wasOpen = new LinkedHashMap<>();

		if (!SeasonClock.isFrozen(season, now())) {
			for (TheRunsOfARace.Counted run : runs) {
				wasOpen.computeIfAbsent(run.member(), member -> beginnersCategoryIsOpenFor(member, theSeasonAfter));
			}
		}

		/* THE ROWS ARE WRITTEN OVER BY THE ONE FUNCTION THAT COUNTS A RUN AGAIN, and what is told
		   about each is this road's. */
		boolean scored = PointsOfARun.scored(db, id);
		boolean frozen = SeasonClock.isAFrozenSeasonOfTheLeague(season, now());

		for (TheRunsOfARace.Rewritten run : TheRunsOfARace.countAgain(db, id, after, runs)) {
			Figures was = run.was().figures();

			/* AND THE LINE ABOUT IT NAMES NO POINTS AT AN UNSCORED RACE (PointsOfARun#toTell). */
			Run wasRun = new Run(before.name(), before.day(), was.distanceKm(), was.ascentM(), was.descentM(), was.seconds(), PointsOfARun.toTell(scored, run.was().points()));
			Figures counted = run.figures();
			Run is = new Run(race.name(), race.date(), counted.distanceKm(), counted.ascentM(), counted.descentM(), counted.seconds(), PointsOfARun.toTell(scored, run.points()));

			tellHimHisRunWasCountedAgain(run.was().member(), wasRun, is, frozen);
		}

		for (Map.Entry<Long, Boolean> member : wasOpen.entrySet()) {
			boolean isOpen = beginnersCategoryIsOpenFor(member.getKey(), theSeasonAfter);

			if (isOpen != member.getValue()) {
				tellHimHisCategoryMoved(member.getKey(), theSeasonAfter, isOpen, race);
			}
		}
	}

	/**
	 * WHETHER THE BEGINNERS' CATEGORY IS OPEN TO HIM FOR A GIVEN SEASON, asked of the two homes
	 * that own the halves of that question: {@link BestOfficialSeason} for the points and
	 * {@link Category} for the threshold. {@code VerificationWriteApi} asks it the same way for
	 * an approval.
	 */
	private boolean beginnersCategoryIsOpenFor(long member, int season) {
		return Category.firstSeasonAllowed(bestOfficialSeason.pointsFor(member, season));
	}

	/**
	 * THE LINE IN HIS INBOX WHEN A CORRECTION OF A RACE COUNTED HIS RUN AGAIN, with the run as
	 * it was and as it is now (PDL P4, 10.10.2026: „red u sandučetu sa starom i novom
	 * vrednošću", and „mejl ne ide"). The run is written by
	 * {@link WhatAResultChangeSays#inWords}, the one way a run reads in every letter about it.
	 *
	 * <p><b>A RUN OF A FROZEN SEASON IS TOLD THAT THE TABLE OF THAT SEASON STAYS THE SAME</b> (PDL P4,
	 * owner, 15.11.2026, on the questions of the author of PR 739: when a correction of a race counts a
	 * run again in a frozen season, the line in the inbox also says that the table of that season stays
	 * the same). <b>The words are not his: they are the sentence the league's entry and an approval
	 * already say in the same season</b> ({@code resultEnteredInAFrozenSeason} in
	 * {@code notices/results.properties}, PDL P9, 18.10.2026), put at the end of this line. That they fit
	 * here is my proposal and awaits his word.
	 */
	private void tellHimHisRunWasCountedAgain(long member, Run was, Run is, boolean inAFrozenSeason) {
		tell(member, "Tvoj rezultat je preračunat",
				"Ispravljene su mere trke " + is.raceName() + " od "
						+ WhatAResultChangeSays.asADay(is.day())
						+ ", pa je tvoj rezultat sa nje ponovo bodovan.\n\nStara vrednost:\n"
						+ WhatAResultChangeSays.inWords(was) + "\n\nNova vrednost:\n"
						+ WhatAResultChangeSays.inWords(is) + (inAFrozenSeason
								? "\n\nTabela zamrznute sezone " + is.day().getYear() + " ostaje ista."
								: ""));
	}

	/**
	 * AND THE LINE WHEN THAT CLOSED HIS BEGINNERS' CATEGORY FOR THE NEXT SEASON, OR OPENED IT
	 * AGAIN (PDL P4, 10.10.2026: „poruku o početničkoj kategoriji kad joj preračun zatvori ili
	 * ponovo otvori pravo, u oba smera").
	 *
	 * <p>The line an approval writes when it closes one (PDL P7, 27.09.2026, the outcome that the
	 * member is told, with the reason) is the model: what moved it, the threshold, and which
	 * season. What moved it here is the correction of the race and not one run, because a member
	 * may have more than one run at it; each of them has its own line above.
	 */
	private void tellHimHisCategoryMoved(long member, int season, boolean open, Checked race) {
		boolean woman = TheSexOfAMember.of(db, member) == Gender.WOMAN;

		tell(member, open ? "Početnička kategorija ti je ponovo otvorena"
						: "Početnička kategorija ti je zatvorena",
				"Ispravljene su mere trke " + race.name() + " od "
						+ WhatAResultChangeSays.asADay(race.date())
						+ ", pa su tvoji bodovi sa nje preračunati. Time si u zvaničnoj sezoni "
						+ (open ? (woman ? "pala ispod praga od " : "pao ispod praga od ")
								: (woman ? "prešla prag od " : "prešao prag od "))
						+ Category.FIRST_SEASON_POINTS + " bodova, pa ti je početnička kategorija "
						+ (open ? "ponovo otvorena" : "zatvorena") + " za sezonu " + season + ".");
	}

	/**
	 * A LINE IN ONE MEMBER'S INBOX, under the name every notice about a result is sent under
	 * ({@code ResultWriteApi}). Always addressed: {@code message.to_id} left empty means
	 * EVERYBODY (V13), and every row of {@code result} names its member.
	 */
	private void tell(long member, String subject, String body) {
		db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, 'Rezultati', ?, ?)")
				.params(member, subject, body)
				.update();
	}

	/** Every member with a row of {@code result} at this race. */
	private List<Long> whoRanAt(long race) {
		return db.sql("select distinct competitor_id from result where race_id = ?").param(race)
				.query(Long.class).list();
	}

	/**
	 * Whether an approved run stands at this race: a row of {@code result}, whoever's it is, a
	 * member whose fee has lapsed included. A run still waiting is not one, and neither is the
	 * queue's approval of a run its member has since taken back (PDL P9, 27.08.2026): taking it
	 * back deletes the row of {@code result} and leaves the approval in the queue, with nothing
	 * at the race left to lose.
	 */
	private boolean carriesACountedRun(long race) {
		return Boolean.TRUE.equals(db.sql("select exists(select 1 from result where race_id = ?)")
				.param(race).query(Boolean.class).single());
	}

	/**
	 * AND TAKING IT OUT, WITH THE RESULTS THAT WERE RUN AT IT.
	 *
	 * <p><b>Owner, 24.08.2026:</b> „Brisanje trke treba da pobrise i njene rezultate." One
	 * statement does the whole of it, for the reason written at the top of this class.
	 *
	 * <p><b>Nobody is told.</b> Owner, 11.08.2026, asked whether a member is notified when
	 * his result disappears with a deleted race, answering in one word: „Ne." So nothing
	 * here writes a row into {@code message}, and that is a decision rather than a thing
	 * left undone.
	 *
	 * <p><b>And it leaves every league that counted it, silently.</b>
	 * {@code league_race_race_fk} (V19) is {@code on delete cascade}, so the standing of a
	 * league changes by one race and nothing says so. That is the schema's decision and
	 * the same one V20 took for a race whose season did not match: the fact stored is the
	 * race, and a race that is gone counts towards nothing.
	 *
	 * <p><b>204 and no body, which means the caller is not told the event's new day.</b>
	 * The shape {@link EventWriteApi#remove} already answers with, and the screen that
	 * deletes a race is looking at the event it was deleted from and re-reads it. Answering
	 * with the day instead would be this route alone inventing a body for a DELETE.
	 */
	@DeleteMapping("/api/races/{id}")
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	ResponseEntity<?> remove(@PathVariable long id) {
		List<Long> gone = new ArrayList<>();
		List<TheEditionsOfAName.Edition> stood = new ArrayList<>();
		ResponseEntity<?> answer = inOneTransaction.execute(committing -> {
			Optional<TheDayOfAnEvent.Standing> event = theEventOfTheRaceHeldForThisWrite(id);

			if (event.isEmpty()) {
				return no(HttpStatus.NOT_FOUND, null);
			}

			LocalDate beginning = TheDayOfAnEvent.theDayItWillBeginOn(db, event.get(), id, null);
			String address = TheDayOfAnEvent.addressFor(event.get(), beginning);

			if (EventWriteApi.addressIsTakenBySomebodyElse(db, address, event.get().id())) {
				return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
			}

			/* WHOSE RUNS GO WITH IT, read BEFORE the race goes and inside the same transaction: afterwards
			   the cascade has left nothing to read them from. */
			gone.addAll(whoRanAt(id));

			db.sql("delete from race where id = ?").param(id).update();

			theEventBeginsOn(event.get(), beginning, address, stood);

			return ResponseEntity.noContent().build();
		});

		/* AND THEIR DUCATS AFTER THE COMMIT: the owner, 11.08.2026, „Ne.” to telling anybody of the deletion,
		   and 08.11.2026, no message of its own for a ducat taken away. A ducat this run writes is told by
		   {@link AwardingDucats} by the rule of 12.11.2026, as the run that should have written it would. */
		theLineFollowsTheDay(stood);
		ducats.follow(gone);

		return answer;
	}

	/** The day and the address of the event written, and the event as it stood kept where the day moves. */
	private void theEventBeginsOn(TheDayOfAnEvent.Standing event, LocalDate beginning, String address,
			List<TheEditionsOfAName.Edition> stood) {
		if (!beginning.equals(event.date())) {
			stood.add(TheEditionsOfAName.asItStands(db, event.id()));
		}

		TheDayOfAnEvent.theEventNowBeginsOn(db, event, beginning, address);
	}

	/** AFTER THE COMMIT, the link of an event whose day moved ({@link TheEditionsOfAName#afterTheDayMoved}). */
	private void theLineFollowsTheDay(List<TheEditionsOfAName.Edition> stood) {
		TheEditionsOfAName.followTheDaysThatMoved(db, inOneTransaction, stood);
	}

	/**
	 * THE EVENT OF THIS RACE, HELD FOR THIS WRITE UNTIL IT COMMITS, AND ASKED AGAIN ONCE IT IS HELD.
	 *
	 * <p><b>Every write of a race holds its event first</b> ({@code for no key update}, as the approval of a member's
	 * run does: {@link TheDayOfAnEvent#theEventHeldForThisWrite}), and this is the one road the two that
	 * start from a race's own key take to it. Three questions are answered from what the event holds
	 * (its day, its address, the races it has), and the write that follows sets the day and the address from
	 * the answers. Read plainly, they are answers about the moment the request began: another writer that
	 * committed while this one waited at its first write had put a race on the event, or changed this very
	 * race, and this one then wrote a day and a recount that its own questions could not have known about.
	 * The schema refuses the first at commit (V29, a 500), and the second goes through unnoticed: a form
	 * that put a measure back was „nothing moved" against the race as it had been, and the runs stayed at the
	 * measure the other change left them on (PENDING, review of PR 504, S1).
	 *
	 * <p><b>The lock is taken on the event and not on the race, and the race is read AFTER it.</b> The
	 * event is the row every writer of a race of it already meets (the approval, the league's entry, a
	 * change of the event itself), so it is the lock that orders THEM: each of them holds it the same way and
	 * waits for the one before; a lock on this race alone would leave an addition and a change of two races
	 * of one event free to set the event's day each from what it had read. It is the same order
	 * {@link EventWriteApi#change} keeps (the event, then its races), so the two never wait for each other
	 * the opposite way round.
	 *
	 * <p><b>It does not order everybody who touches the event, and that is chosen.</b> A row that only points
	 * at the event takes {@code FOR KEY SHARE} on it, and {@code for no key update} lets that through.
	 * {@link CommentWriteApi} is one: it holds the member's row first and then inserts the card, and a
	 * recount here holds the event first and then writes the same member a message, so under
	 * {@code for update} the two waited for each other and the database broke it with a 500
	 * ({@code ARaceRecountAndARatingOfOneMemberAtOnceTest}).
	 *
	 * <p><b>The first question only says which event to hold</b>, and what it answers is not used: the
	 * race may have been deleted, or the event with it, while this waited. So the race is looked for again
	 * once the lock is ours, in a statement of its own that sees what the other writer committed, and a
	 * race that is gone is the same 404 as a race that never was.
	 */
	private Optional<TheDayOfAnEvent.Standing> theEventOfTheRaceHeldForThisWrite(long race) {
		Optional<TheDayOfAnEvent.Standing> seen = TheDayOfAnEvent.theEventOfTheRace(db, race);

		seen.ifPresent(there -> TheDayOfAnEvent.theEventHeldForThisWrite(db, there.id()));

		return TheDayOfAnEvent.theEventOfTheRace(db, race);
	}

	/** How long the course of this race is said to be open now. */
	private int theCutoffAsItStands(long id) {
		return db.sql("select cutoff_seconds from race where id = ?").param(id).query(Integer.class).single();
	}

	/**
	 * THIS RACE AS IT STANDS RIGHT NOW, BEFORE THE WRITE: its name, its own day and what it
	 * fixes.
	 *
	 * <p><b>The day is asked fresh for PDL P10b</b> rather than read off {@link TheDayOfAnEvent.Standing},
	 * which carries the EVENT'S day and not this one race's - the two agree only when the race
	 * being edited happens to be the first of its event, and a race entered second or third on
	 * the calendar is exactly the ordinary case.
	 *
	 * <p><b>And its name and what it fixes are read in the same statement</b>: the refusal of a
	 * change of kind and the recount at the end of {@link #change} compare what it fixes with
	 * what was written, and the line about a run as it was names the race as it was. Two reads
	 * of one row would be two moments, and the day and the figures would then belong to two
	 * different races only in the case nobody would think to measure.
	 */
	private AsItStands theRaceHeldAsItStands(long id) {
		return db.sql("select name, date, kind, distance_km, ascent_m, descent_m, limit_seconds"
						+ " from race where id = ? for no key update")
				.param(id)
				.query((row, one) -> new AsItStands(row.getString(1), row.getDate(2).toLocalDate(),
						new WhatARaceCarries.ARace(row.getString(3), row.getBigDecimal(4),
								row.getInt(5), row.getInt(6), row.getInt(7))))
				.single();
	}

	/** What a race checked for writing will fix once it is written, in the shape
	 *  {@link WhatARaceCarries} asks about. */
	private static WhatARaceCarries.ARace whatItFixes(Checked checked) {
		return new WhatARaceCarries.ARace(checked.kind(), checked.distanceKm(), checked.ascentM(),
				checked.descentM(), checked.limitSeconds());
	}

	/** The moment in the league's own zone, which is the shape {@link LeagueWriteApi} asks a
	 *  freeze in: the zone of the clock it was handed decides nothing. */
	private ZonedDateTime now() {
		return clock.instant().atZone(SeasonClock.ZONE);
	}

	/**
	 * Whether this race is counted by a league of a season other than the one it would be
	 * moved into.
	 *
	 * <p>Read off {@code league_race.season}, which is the column
	 * {@code league_race_race_fk} compares against {@code race.season}, so this asks the
	 * constraint's own question rather than a similar one.
	 */
	private boolean countsInALeagueOfAnotherSeason(long race, int season) {
		return Boolean.TRUE.equals(db.sql("select exists(select 1 from league_race"
						+ " where race_id = ? and season <> ?)")
				.params(race, season).query(Boolean.class).single());
	}

	/**
	 * WHAT IS WRONG WITH THIS FORM, or null.
	 *
	 * <p>One home for both routes, because a race written and a race changed are the same
	 * row with the same rules; two copies would be two answers the day one of them was
	 * edited.
	 *
	 * <p>Every rule here is one V7 also holds, and each is answered as a SENTENCE. Left to
	 * the database every one of them would reach an administrator as a 500 after he had
	 * filled the form in, which is the fault {@code LinkShapeMatchesTheSchemaTest} exists
	 * against one column along.
	 */
	private ResponseEntity<?> whatIsWrongWith(Upsert typed, TheDayOfAnEvent.Standing event, int cutoffAsItStands) {
		/* AN EVENT THAT IS NOT A RACE HOLDS NO RACES (owner, 23.08.2026), and it is asked
		   before anything about the race itself: what is wrong is the event it was aimed
		   at, and answering about the kind of the RACE would send an administrator to the
		   wrong cell. An unscored race is a race in this sense (PDL, 14.11.2026). */
		if (!WhatAnEventCarries.holdsRaces(event.kind())) {
			return no(HttpStatus.BAD_REQUEST, THE_EVENT_HOLDS_NO_RACES);
		}

		String kind = kindOf(typed);

		if (!WhatARaceCarries.KINDS.contains(kind)) {
			return no(HttpStatus.BAD_REQUEST, THE_KIND_IS_NOT_KNOWN);
		}

		/* `race_only_a_timed_race_has_a_limit`, V7, said from the request's side: the
		   limit is given exactly where the kind runs to one. A limit sent beside a race of
		   a length is refused rather than dropped, the same choice `EventWriteApi` makes
		   for a country sent beside a codebook town - dropping it would tell the caller his
		   six hours were kept. */
		if (WhatARaceCarries.TO_A_LIMIT.equals(kind) != (typed.limitSeconds() != null)) {
			return no(HttpStatus.BAD_REQUEST, THE_LIMIT_BELONGS_TO_A_TIMED_RACE);
		}

		if (typed.limitSeconds() != null && typed.limitSeconds() <= NO_LIMIT) {
			return no(HttpStatus.BAD_REQUEST, THE_LIMIT_BELONGS_TO_A_TIMED_RACE);
		}

		/* And `race_only_a_length_race_fixes_a_distance` from the same side. */
		if (WhatARaceCarries.OF_A_LENGTH.equals(kind) != (typed.distanceKm() != null)) {
			return no(HttpStatus.BAD_REQUEST, THE_DISTANCE_BELONGS_TO_A_RACE_OF_A_LENGTH);
		}

		if (typed.distanceKm() != null
				&& typed.distanceKm().compareTo(NO_DISTANCE) <= 0) {
			return no(HttpStatus.BAD_REQUEST, THE_DISTANCE_BELONGS_TO_A_RACE_OF_A_LENGTH);
		}

		/* THE ONE RULE HERE THAT IS NOT A CONSTRAINT, because there is no constraint that
		   could be written: a distance the column cannot keep is not refused by PostgreSQL,
		   it is silently ROUNDED, and `race.category` is generated off the rounded value.
		   Since V25 the column keeps four decimals, so what this refuses is a fifth - the
		   owner's „tacna duzina" is kept and what would still be CHANGED on the way in is
		   turned away. The scale itself lives in `WhatARaceCarries` and is held against
		   `information_schema` by `RaceShapesMatchTheSchemaTest`. */
		if (typed.distanceKm() != null
				&& !WhatARaceCarries.distanceIsKeptExactly(typed.distanceKm())) {
			return no(HttpStatus.BAD_REQUEST, THE_DISTANCE_IS_NOT_KEPT_EXACTLY);
		}

		/* `race_ascent_not_negative` and `race_descent_not_negative`, one sentence for
		   both: a course has a climb and a fall whichever way it is run, and neither is
		   asked for at all (owner, 23.08.2026: „uspon i spust nisu obavezni, jer ako su
		   prazni tumace se kao 0/0"), so the only thing that can be wrong with one is its
		   sign. Measured on the portal's own screen before this existed: a climb of minus
		   five hundred metres saved. */
		if (negative(typed.ascentM()) || negative(typed.descentM())) {
			return no(HttpStatus.BAD_REQUEST, THE_CLIMB_OR_THE_FALL_IS_NEGATIVE);
		}

		if (typed.startTime() != null && !AStart.isShaped(typed.startTime())) {
			return no(HttpStatus.BAD_REQUEST, THE_START_IS_NOT_AN_HOUR);
		}

		if (negative(typed.cutoffSeconds()) || orNought(typed.cutoffSeconds()) > THE_LONGEST_A_COURSE_IS_OPEN
				|| WhatARaceCarries.TO_A_LIMIT.equals(kind) && orNought(typed.cutoffSeconds()) > 0
				|| orNought(typed.cutoffSeconds()) > 0
						&& orNought(typed.cutoffSeconds()) < THE_SHORTEST_A_COURSE_IS_OPEN
						&& orNought(typed.cutoffSeconds()) != cutoffAsItStands) {
			return no(HttpStatus.BAD_REQUEST, THE_CUTOFF_IS_NOT_OF_THIS_RACE);
		}

		return null;
	}

	/**
	 * WHAT AN EDIT LEFT OUT, in the order {@link Upsert} carries the fields.
	 *
	 * <p>Every field {@link #checked} would otherwise fill in with an ENTRY default, and
	 * the three that are missing from this list are missing on purpose - the javadoc on
	 * {@link #change} says which and why.
	 *
	 * <p><b>The list is written out by hand and it has a floor in the same commit.</b>
	 * {@code RaceWriteApiTest.everyFieldAnEditMustSend} reads the components of
	 * {@link Upsert} off the record itself, takes the three away, and drives one case per
	 * field that is left. A tenth field added to the form tomorrow is a case that fails
	 * the day it is added rather than a field nobody remembered to require.
	 */
	private static List<String> whatTheEditLeftOut(Upsert typed) {
		List<String> missing = new ArrayList<>();

		if (typed.name() == null) {
			missing.add("name");
		}
		if (typed.renamed() == null) {
			missing.add("renamed");
		}
		if (typed.date() == null) {
			missing.add("date");
		}
		if (typed.kind() == null) {
			missing.add("kind");
		}
		if (typed.ascentM() == null) {
			missing.add("ascentM");
		}
		if (typed.descentM() == null) {
			missing.add("descentM");
		}
		if (typed.startTime() == null) {
			missing.add("startTime");
		}
		if (typed.cutoffSeconds() == null) {
			missing.add("cutoffSeconds");
		}

		return missing;
	}

	/** The request as it goes into the row, once nothing about it is wrong any more. */
	private static Checked checked(Upsert typed, TheDayOfAnEvent.Standing event) {
		String kind = kindOf(typed);

		return new Checked(
				/* „Po default-u naziv dogadjaja" (owner, 23.08.2026), read off the event
				   rather than off the form: a race entered under an event is named after
				   the event it is entered under and nobody types it. */
				typed.name() == null ? event.name() : typed.name().strip(),
				Boolean.TRUE.equals(typed.renamed()),
				/* „Svaka trka nosi svoj dan, koji podrazumevano ostaje dan dogadjaja"
				   (owner, 10.08.2026). */
				typed.date() == null ? event.date() : typed.date(),
				kind,
				typed.limitSeconds() == null ? NO_LIMIT : typed.limitSeconds(),
				typed.distanceKm() == null ? NO_DISTANCE : typed.distanceKm(),
				orNought(typed.ascentM()),
				orNought(typed.descentM()),
				AStart.of(typed.startTime()),
				orNought(typed.cutoffSeconds()));
	}

	/** Left out, a race is one of a length (owner's own screen, {@code raceRows.ts}). */
	private static String kindOf(Upsert typed) {
		return typed.kind() == null ? WhatARaceCarries.OF_A_LENGTH : typed.kind();
	}

	private static boolean negative(Integer measure) {
		return measure != null && measure < 0;
	}

	private static int orNought(Integer measure) {
		return measure == null ? 0 : measure;
	}

	/**
	 * A name sent and emptied, which is not the same as a name not sent at all.
	 *
	 * <p>Owner, 23.08.2026: the name „podrazumevano je naziv dogadjaja i moze se promeniti,
	 * ne obrisati". Left out it takes that default; sent as spaces it is somebody having
	 * deleted it, and {@code race_name_not_blank} refuses the row.
	 */
	private static boolean blank(String name) {
		return name != null && name.isBlank();
	}

	/**
	 * A refusal, with a reason where there is one to give.
	 *
	 * <p>404 carries no body, which is the shape {@link RightsAtTheDoor} answers a refused
	 * moderator with: a race somebody may not touch and one that is not there have to read
	 * the same, and a reason is something only one of them could have.
	 */
	private static ResponseEntity<?> no(HttpStatus status, String reason) {
		return reason == null ? ResponseEntity.status(status).build()
				: ResponseEntity.status(status).body(new Refused(reason));
	}
}
