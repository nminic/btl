package com.btl.portal.web;

import com.btl.portal.domain.event.AStart;
import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.event.WhatAnEventCarries;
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

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * AN ADMINISTRATOR PUTTING AN EVENT INTO THE CALENDAR, CHANGING IT, AND TAKING IT OUT.
 *
 * <p><b>Owner, PDL:</b> „Kalendar pune administratori. Clanovi smeju da predlazu", and
 * „Organizator trke nema nalog ni ulogu na portalu" - events are created by the
 * superadmin and by moderators holding that tick, and by nobody else. That is the whole
 * of what {@code @RightIsNeeded(OVER_THE_EVENTS)} says here, and the refusal it produces
 * is 404 rather than 403 (ADL A8, owner 13.09.2026), so a moderator without the tick
 * cannot learn from the answer that the action exists.
 *
 * <p><b>A refusal and never a queue.</b> ADL 13.09.2026: „Superadmin pise odmah.
 * Moderator pise odmah ono za sta ima stikliranu privilegiju, a ono za sta je nema ne
 * moze uopste; ne ide u red nego se odbija." The queues are for what MEMBERS send in.
 *
 * <p><b>WHAT IS NOT HERE, EACH NAMED RATHER THAN DISCOVERED.</b>
 *
 * <ul>
 * <li><b>Races.</b> An event holds races and this class does not write them:
 * {@link RaceWriteApi} does, and the owner's rule that an event's date is the day of its
 * first race (PDL, 10.08.2026) is honoured from both sides since then. This one is the
 * side where the EVENT moves and takes its races with it, see {@link #change}; the other
 * is where a race moves and takes the event's day - and its address - with it.
 * <li><b>Renaming an event onto the races that still carry its name.</b> Owner,
 * 23.08.2026: a race that still carries the default name follows its event when the event
 * is renamed, one renamed by hand keeps what it was given, and that is what
 * {@code race.renamed} records. {@link RaceWriteApi} writes the field; nothing here reads
 * it, so an event renamed on this server leaves every race under it called what it was.
 * The screen does it ({@code frontend/src/pages/admin/EventRaces.tsx}) and this server
 * does not, which is a hole in THIS route rather than in the one that writes races.
 * <li><b>Deleting the races of an event turned into a gathering.</b> The other half of
 * the same owner's sentence of 23.08.2026, „Skup i Trening nemaju trke": the screen takes
 * the section away and deletes them on the press, and {@link #change} does not. Until it
 * does, {@link RaceWriteApi} refuses to enter a race under such an event, so the two can
 * only disagree about rows that are already there.
 * <li><b>What a copy is made of.</b> PDL, 03.08.2026 gives copying its own screen and its own
 * rules, including that a copy is never featured (PDL, 11.08.2026), and none of it is
 * written here: a copy arrives as any other event being entered. The one thing this class
 * knows of it is WHICH event it was copied from, {@link Upsert#copiedFrom}. An event nobody copied is tied to the other
 * editions of its race by {@link TheEditionsOfAName} (PDL, 26.12.2026), which also says what an edit does to the link.
 * <li><b>Leagues.</b> Which races count towards which league is {@code league_race} (V19),
 * and this class never puts a race into one: {@link LeagueWriteApi} does. It takes races OUT
 * in one case only, see {@link #change}: an event becoming an unscored race.
 * <p><b>BOTH HALVES OF THE SENTENCE THAT STOOD HERE WERE FALSE BY 24.09.2026, and it was
 * a comment at the exact place the miss happened.</b> It named {@code league_event}, which
 * V20 dropped, and said nothing writes it, which stopped being true the day
 * {@link LeagueWriteApi} shipped. A search for the name of the table would have landed
 * here and found the one home of that fact in the repository saying the opposite - which
 * is why a sentence asserting an overturned decision is treated here as a fault and not as
 * untidiness.
 * <p>What this class owes the table is a refusal and one deletion, both in {@link #change}.
 * The refusal: moving an event moves its races, and a race carried out of its league's year
 * is a row {@code league_race_race_fk} will not have. The deletion: an event that becomes an
 * unscored race takes every one of its races out of every league that counts it (PDL,
 * 09.12.2026), since a league counts no unscored race.
 * <li><b>A state.</b> Owner, 10.08.2026, in as many words: „Status dogadjaja ne treba da
 * postoji, podrazumevam logicki da je potvrdjen ako se unosi na portal. Nemoj to vise
 * nigde pratiti." There is no column for one and this class invents none. The same
 * sentence is why there is no „cancel": PDL, 11.08.2026, „Zanemari otkazivanje i trke i
 * dogadjaja. I jedno i drugo treba da moze da se obrise."
 * <li><b>An organiser and an address.</b> Owner, 11.08.2026: „Izbaci organizatora i
 * adresu iz forme." Neither is a field of the request or of the answer.
 * <li><b>Who wrote it.</b> {@code btl_event} carries no column for it, unlike
 * {@code payment}, so unlike {@link PaymentApi} this class never reads the asking
 * account. Writing one down would be a fact with no home.
 * </ul>
 *
 * <p><b>THE ADDRESS IS WORKED OUT AND NEVER TYPED.</b> Owner, 10.08.2026: „Adresa
 * dogadjaja je naziv i godina", and the portal's own form agrees - {@code slug} is a
 * hidden derived field on it, not something anybody fills in. {@link EventAddress}
 * holds the rule and is measured against all 1167 events the portal ships.
 *
 * <p><b>Deleting is ONE statement, and that is a decision rather than an omission.</b>
 * Owner, 03.08.2026: an event is deleted with all of its races, and that is the only
 * action there is. V7 already says so four times over - {@code race_event_fk},
 * {@code attending_event_fk} and {@code event_comment_event_fk} all cascade from this
 * table, and {@code result_race_fk} cascades from the race - so a {@code delete from
 * race} written here would be a second place answering a question the schema has
 * already answered, and the day the two disagreed the schema would win silently.
 *
 * <p><b>It is still one DELETE, and since the ducats it is not alone in its transaction.</b> Before it, the
 * same transaction reads whose runs the cascade is about to take, because once it has run nothing is left
 * to read them from, and those members' ducats are reconciled after the commit
 * ({@link DucatsFollowTheResults}).
 */
@RestController
class EventWriteApi {

	/**
	 * The right over the events, which since 26.12.2026 is the whole section: the events and their races, the results
	 * entered beside them, and the results and the comments that wait (V138).
	 */
	static final String OVER_THE_EVENTS = "entity:events";

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	static final String THE_KIND_IS_NOT_KNOWN = "theKindIsNotKnown";

	static final String THE_TOWN_IS_NOT_SAID_ONCE = "theTownIsNotSaidOnce";

	static final String THE_TOWN_IS_NOT_KNOWN = "theTownIsNotKnown";

	static final String THE_COUNTRY_IS_NOT_KNOWN = "theCountryIsNotKnown";

	static final String THE_COUNTRY_BELONGS_TO_A_TYPED_TOWN = "theCountryBelongsToATypedTown";

	static final String A_TYPED_TOWN_NAMES_ITS_COUNTRY = "aTypedTownNamesItsCountry";

	static final String THE_LINK_IS_NOT_SHAPED = "theLinkIsNotShaped";

	static final String THE_ADDRESS_IS_TAKEN = "theAddressIsTaken";

	/** Neither „10:00" nor the empty text that says there is none ({@link AStart}). */
	static final String THE_START_IS_NOT_AN_HOUR = "theStartIsNotAnHour";

	/** An hour sent for an event that holds races: each of them has its own, and one kept here would be read by nobody. */
	static final String THE_START_BELONGS_TO_THE_RACES = "theStartBelongsToTheRaces";

	/** PDL P10b: an event with a result already written may not be moved across 1 January
	 *  on the race that result was run at. */
	static final String THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR =
			"theDateWouldMoveAResultToAnotherYear";

	/**
	 * A race counted by a league may not be carried out of that league's year (V19).
	 *
	 * <p>The same literal {@link RaceWriteApi#THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON}
	 * holds, declared again rather than referenced - the same choice this pair of classes
	 * already made for {@link #THE_ADDRESS_IS_TAKEN} and for the P10b reason above. One
	 * refusal, one word for it, whichever door the move came through.
	 */
	static final String THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON =
			"theRaceCountsInALeagueOfItsSeason";

	/**
	 * PDL, 14.11.2026, the owner's answers to the second round of questions about the plan, (6): „Vrsta
	 * događaja koji ima ijedan rezultat ne može da se promeni između Bodovane i Nebodovane trke dok
	 * rezultati stoje; greška se ispravlja brisanjem i ponovnim unosom", and the record measured beside it
	 * that the server must hold it and not only the screen.
	 */
	static final String A_KIND_WITH_RESULTS_DOES_NOT_CHANGE = "aKindWithResultsDoesNotChange";

	private final JdbcClient db;

	private final DucatsFollowTheResults ducats;

	/**
	 * Written by hand rather than left on the method, the same choice {@link PaymentApi}
	 * made and for the same reason: changing an event's day and moving its races is one
	 * thing that must all happen or none of it.
	 */
	private final TransactionTemplate inOneTransaction;

	EventWriteApi(JdbcClient db, TransactionTemplate inOneTransaction, DucatsFollowTheResults ducats) {
		this.db = db;
		this.ducats = ducats;
		this.inOneTransaction = inOneTransaction;
	}

	/**
	 * WHAT THE FORM SENDS, which is what {@code admin-dogadjaj.form.json} asks for and
	 * nothing besides.
	 *
	 * <p>There is no {@code slug} and no {@code status}, each for its own reason given
	 * above; and no {@code organizer} and no {@code address}, which the owner struck out on
	 * 11.08.2026.
	 *
	 * @param placeId a town out of the world codebook, which carries its own country
	 *                (owner, 11.08.2026) - so a country may not be sent beside it. IT IS
	 *                THE NUMBER {@code /api/places} SERVES, which is GeoNames' own and NOT
	 *                {@code place.id}: {@link PlaceApi} selects {@code place.geonames_id},
	 *                so the key is a number no caller has ever been given, and
	 *                {@link RegistrationApi} writes the same sentence beside its own
	 *                {@code placeId}. Until 19.09.2026 this route looked the number up as a
	 *                key, and what that cost was measured over {@code V3__place.sql}: the
	 *                codebook ships 47,016 towns, so a key runs from 1 to 47,016 while a
	 *                mark runs from 362 to 13,697,165. For 46,989 towns an administrator
	 *                was told {@link #THE_TOWN_IS_NOT_KNOWN} about a town the codebook has;
	 *                for the other 27, whose mark falls inside the keys, nothing was said
	 *                at all and ANOTHER town was written down - choosing Shahrak-e Qods
	 *                (mark 362) wrote Kharkiv, Lavāsān (490) wrote Bijie, Alvand (10570)
	 *                wrote Ferencváros
	 * @param city    a town typed by hand instead, which then names its country
	 * @param country the code of that country, {@code RS}, never its key - the same
	 *                spelling {@link CalendarApi} answers with
	 * @param kind    one of {@link WhatAnEventCarries#KINDS}; left out it is a race
	 * @param link    the organiser's own page, which PDL points a member at
	 * @param copiedFrom the event this one is a copy of, by its key, or null for an event nobody
	 *                copied. Owner, PDL 11.08.2026, „Kopiranje povezuje izdanja": „Kad kopiram
	 *                događaj za narednu godinu, među njima treba da se napravi takva relacija da
	 *                se povuku na novi događaj i svi komentari iz prethodnih izdanja." The link is
	 *                made at the moment of copying, so {@link #add} is the only reader:
	 *                {@link #change} does not read it, whatever is sent, because a
	 *                save of the form is not a second copying and must not take the older
	 *                comments off the event. For an event nobody copied {@link #add} finds the
	 *                editions itself, see {@link TheEditionsOfAName}
	 * @param startTime when a training or a gathering starts (owner, 26.12.2026: „Trening i skup imaju jedno vreme"), „10:00"
	 *                by the clock of its place and the EMPTY text for none. Left out on {@link #change} it is left as it
	 *                stands, which is what ADL A54 allows a field left out to mean
	 */
	record Upsert(String name, LocalDate date, Long placeId, String city, String country,
			String kind, Boolean featured, String description, String link, Long copiedFrom,
			String startTime) {
	}

	/** Why an event could not be written. */
	record Refused(String reason) {
	}

	/**
	 * @param slug the address it answers at, which the server works out and the caller
	 *             therefore cannot know until it comes back
	 */
	record Written(long id, String slug) {
	}

	/** An event as it stands before an edit, which is what decides the new address. */
	private record Standing(long id, String slug, String name, LocalDate date, String kind) {
	}

	/**
	 * Everything about a request that has already been judged good.
	 *
	 * @param placeKey the ROW of the codebook, and deliberately not called {@code placeId}
	 *                 like the field it came from: the request carries GeoNames' mark and
	 *                 the column is a key, and the two being one word is how they came to
	 *                 be mistaken for each other. {@code countryId} beside it is a key for
	 *                 the same reason and has always been one
	 */
	private record Checked(String kind, Long placeKey, String city, Long countryId,
			boolean featured, String description, String link) {
	}

	/**
	 * A CHANGE OF AN EVENT ONTO AN ADDRESS TAKEN WHILE IT WAS BEING WRITTEN ({@link TheDayOfAnEvent#writingTheAddress}).
	 *
	 * <p>Answered here and not inside the write: the exception has taken the whole transaction back, and it leaves the
	 * method before anything that follows a commit.
	 */
	@ExceptionHandler(TheDayOfAnEvent.TheAddressWasTakenMeanwhile.class)
	ResponseEntity<?> theAddressWasTakenMeanwhile() {
		return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
	}

	@PostMapping("/api/events")
	@RightIsNeeded(OVER_THE_EVENTS)
	ResponseEntity<?> add(@RequestBody Upsert typed) {
		if (isNothing(typed.name()) || typed.date() == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		return inOneTransaction.execute(committing -> {
			ResponseEntity<?> wrong = whatIsWrongWith(typed);

			if (wrong != null) {
				return wrong;
			}

			Checked checked = checked(typed);
			String address = EventAddress.of(typed.name(), typed.date());

			/* THE EVENT IT WAS COPIED FROM, READ RATHER THAN TAKEN ON TRUST, and held until the commit: the form may stand
			   open while somebody else deletes the source. A deletion under way is waited for in the turn of the links, so
			   the source is either there and handed on by a deletion that comes later, or gone for good. */
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(db);

			Optional<Long> source = db.sql("select id from btl_event where id = ? for key share")
					.param(typed.copiedFrom()).query(Long.class).optional();

			/* AN EVENT WITH NO SOURCE FINDS ITS EDITIONS BY ITS NAME AND TOWN, by the rule of an event an approval makes
			   and with the same hold, taken before anything is written. Owner, PDL, 26.12.2026, asked whether the
			   portal does that for an event entered here: „Da, sam". A copy names its own edition and keeps it. One whose
			   source is gone names nothing any more, and is asked about as an event nobody copied: left alone, it and the
			   line its source was in were two for good (review of PR 1058, round 2, N3). */
			if (source.isEmpty()) {
				TheEditionsOfAName.theEventsItCouldJoinAreHeld(db, typed.name().strip(), null);
			}

			/* ASKED ONCE, BY THE INDEX ITSELF, which is the shape `RegistrationApi` uses
			   for a taken address and the reason it gives: a `select` followed by an
			   `insert` are two moments, and a second request arriving between them reads
			   the same empty answer, writes, and leaves the first to collide with
			   `btl_event_slug_unique`. A collision inside a transaction aborts it, so the
			   409 this method wants to answer with could not be written from there. */
			Optional<Long> written = db.sql("insert into btl_event (slug, name, date, place_id,"
							+ " city, country_id, kind, featured, description, link, start_time, copied_from)"
							+ " values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
							+ " on conflict (slug) do nothing"
							+ " returning id")
					.params(address, typed.name().strip(), typed.date(), checked.placeKey(),
							checked.city(), checked.countryId(), checked.kind(), checked.featured(),
							checked.description(), checked.link(), AStart.of(typed.startTime()), source.orElse(null))
					.query(Long.class).optional();

			if (source.isEmpty()) {
				written.ifPresent(id -> TheEditionsOfAName.tie(db, id));
			}

			/* THE OWNER'S OWN SENTENCE, 10.08.2026: „Isti naziv dvaput u istoj godini je
			   sudar adresa i portal ga odbija uz poruku koja to kaze." The imported history
			   carries groups where that happened and theirs carry a month as well; their
			   shape is expressly undecided („do vlasnikove odluke o obliku") and this route
			   never builds one. It refuses, and the form says so. */
			return written.<ResponseEntity<?>>map(id -> ResponseEntity.status(HttpStatus.CREATED)
							.body(new Written(id, address)))
					.orElseGet(() -> no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN));
		});
	}

	/**
	 * CHANGING ONE, INCLUDING ITS DAY.
	 *
	 * <p><b>The calendar may be changed backwards</b> (owner, 31.07.2026), so nothing
	 * here looks at what day it is. An event run in 2019 is edited exactly like one to be
	 * run next spring.
	 *
	 * <p><b>Moving the day moves the races with it, by the same number of days.</b>
	 * Owner, 10.08.2026: „Kad se datum dogadjaja pomeri, trke se pomeraju sa njim, za isti
	 * broj dana ... Isto vazi i za obicnu ispravku datuma, ne samo za kopiju." That keeps
	 * the shape of a weekend - two races on the Saturday and one on the Sunday stay that
	 * way - and it keeps the owner's other sentence true, that an event's day is the day
	 * of its first race. Results move with the races and nothing here says so:
	 * {@code result_race_fk} is {@code on update cascade} over {@code (race_id,
	 * race_date)}, so the database rewrites every result the moment a race is moved.
	 *
	 * <p><b>UNLESS THAT REWRITE WOULD LAND A RESULT IN ANOTHER YEAR (PDL P10b, owner
	 * 22.09.2026), in which case nothing is written at all.</b> A frozen season (V17) is a
	 * record and not a calculation, so a result cascaded into a year it was not frozen
	 * under leaves two tables disagreeing with nothing to say so.
	 * {@link #wouldStrandAResultInAnotherYear(JdbcClient, long, long)} asks the question
	 * before either statement below runs, and a race with nothing recorded at it may still
	 * cross the boundary freely - the hazard is a result moving, not a date moving.
	 *
	 * <p>Written without a branch on whether the day moved at all, because adding zero
	 * days is what "it did not move" means, and a branch nothing distinguishes is a branch
	 * nothing can measure.
	 */
	@PutMapping("/api/events/{id}")
	@RightIsNeeded(OVER_THE_EVENTS)
	ResponseEntity<?> change(@PathVariable long id, @RequestBody Upsert typed) {
		if (isNothing(typed.name()) || typed.date() == null) {
			return no(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		List<Long> moved = new ArrayList<>();
		ResponseEntity<?> answer = inOneTransaction.execute(committing -> {
			/* ITS LINE AND THE LINES OF THE NAME TYPED, HELD BEFORE ANYTHING ELSE AND BY THEIR KEYS, because the day, the name
			   or the town typed may move it among them, see the end of this method. */
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(db);
			TheEditionsOfAName.theEventsItCouldJoinAreHeld(db, typed.name().strip(), id);

			Optional<Standing> before = db.sql(
							/* HELD FROM HERE TO THE COMMIT, in the mode every write of a race or a result
							   under this event holds it ({@link TheDayOfAnEvent#theEventHeldForThisWrite}),
							   so that whether it carries a result is still true when its kind is written. */
							"select id, slug, name, date, kind from btl_event where id = ? for no key update")
					.param(id)
					.query((row, one) -> new Standing(row.getLong(1), row.getString(2),
							row.getString(3), row.getDate(4).toLocalDate(), row.getString(5)))
					.optional();

			/* THE SAME ANSWER SOMEBODY WITHOUT THE RIGHT GETS, and that is deliberate: an
			   event that is not there and one he may not touch say the same thing, which is
			   ADL A8 applied to a row rather than to a route. */
			if (before.isEmpty()) {
				return no(HttpStatus.NOT_FOUND, null);
			}

			ResponseEntity<?> wrong = whatIsWrongWith(typed);

			if (wrong != null) {
				return wrong;
			}

			/* ITS RACES ARE HELD BEFORE ANY QUESTION ABOUT THE RESULTS AT THEM, by their keys. Whether a run is
			   scored is the kind of this event, and its day is its race's, so a run being written holds its race as it is
			   (`ResultsByTheLeagueApi.raceHeldAsItIs`): it is waited for here and then seen by the questions below, and
			   one that comes later reads what this writes. Asked first and held by the update further down, the
			   questions did not see it, and a run kept its points on an event that had become an unscored race. */
			holdItsRaces(id);

			/* INTO A SCORED OR AN UNSCORED RACE FROM ANY OTHER KIND, ONLY WHILE NO RESULT STANDS (see
			   {@link #A_KIND_WITH_RESULTS_DOES_NOT_CHANGE} and `WhatAnEventCarries.entersAKindThatHoldsRaces`,
			   which says why the way in is asked and not only the step between the two). A move into a
			   training or a gathering is answered as it was: PDL, 14.11.2026, „Prelazak u Trening ili Skup se
			   ovim ne menja". */
			if (WhatAnEventCarries.entersAKindThatHoldsRaces(before.get().kind(), kindOf(typed))
					&& carriesAResult(id)) {
				return no(HttpStatus.CONFLICT, A_KIND_WITH_RESULTS_DOES_NOT_CHANGE);
			}

			/* PDL P10b, ASKED BEFORE ANYTHING IS WRITTEN so a refusal never leaves the
			   event half moved. The delta is worked out once, here, and carried into the
			   update below rather than recomputed, so the two cannot disagree about how
			   far the races are moving. */
			long deltaDays = ChronoUnit.DAYS.between(before.get().date(), typed.date());

			if (wouldStrandAResultInAnotherYear(db, id, deltaDays)) {
				return no(HttpStatus.CONFLICT, THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR);
			}

			/* AND THE SAME QUESTION ABOUT A LEAGUE (V19), asked in the same place and for the
			   same reason: a refusal that had already moved half the calendar would answer
			   409 and leave it moved. {@link RaceWriteApi} has asked this since B40 about
			   one race; until 24.09.2026 this route and the schedule queue moved races by
			   the armful and asked nothing, so the answer was a 500 off
			   `league_race_race_fk`. Asked AFTER P10b so that an event carrying both a
			   result and a league place keeps the answer it had before this line existed. */
			if (wouldTakeARaceOutOfItsLeaguesSeason(db, id, deltaDays)) {
				return no(HttpStatus.CONFLICT, THE_RACE_COUNTS_IN_A_LEAGUE_OF_ITS_SEASON);
			}

			Checked checked = checked(typed);

			/* THE ADDRESS AN EDIT LEAVES BEHIND, WHICH IS NOT ALWAYS THE ONE THE RULE WOULD
			   BUILD. An event moved inside its season keeps its address and everything
			   joined to it (owner, 10.08.2026), and an imported address carrying a month is
			   one no rule here can rebuild - asked for the rule's answer instead, an edit
			   that changed only the town would rewrite it and orphan the lot. */
			String address = EventAddress.keptOrRebuilt(typed.name(), typed.date(),
					before.get().name(), before.get().date(), before.get().slug());

			if (addressIsTakenBySomebodyElse(db, address, id)) {
				return no(HttpStatus.CONFLICT, THE_ADDRESS_IS_TAKEN);
			}

			/* AN EVENT BECOMING AN UNSCORED RACE TAKES ITS RACES OUT OF EVERY LEAGUE THAT COUNTS THEM. PDL,
			   09.12.2026, the owner choosing between the outcomes offered: „Događaj koji postaje nebodovana trka:
			   izmena prolazi bez prepreke, a njegove trke same izlaze iz lige; zamrznuta tabela se ne
			   preračunava”. Out of EVERY league and not only one is derived (mine): a league counts no unscored
			   race, which is why `LeagueWriteApi` refuses to add one.

			   WRITTEN AFTER EVERY REFUSAL ABOVE AND NEVER BEFORE ONE: this transaction commits a refusal like any
			   other answer, since a refusal is returned and not thrown, so a deletion written above a refusal
			   would take the races out of a league for a change that was never made.

			   The same one statement `LeagueWriteApi.stopCountingARace` is, and for the same reasons nothing else:
			   it asks nothing of a frozen season (PDL, 03.10.2026, „Trka sme da se izbaci i iz zamrznute lige,
			   ali se zamrznuta tabela ne preračunava”), the frozen table is a snapshot in its own tables that
			   this never reads or writes, the live table of a season still running is worked out from the list on
			   every read, a league's highlight of the event goes with the row (PDL, 24.11.2026), and nobody is
			   told and nothing is recorded (PDL, 10.12.2026, the owner choosing between the outcomes offered:
			   „Izlazak trke iz lige pri prelasku u nebodovanu nikoga ne obaveštava i ne zapisuje se”). */
			if (WhatAnEventCarries.entersAKindThatHoldsRaces(before.get().kind(), kindOf(typed))
					&& WhatAnEventCarries.AN_UNSCORED_RACE.equals(kindOf(typed))) {
				db.sql("delete from league_race where race_id in (select id from race where event_id = ?)")
						.param(id)
						.update();
			}

			TheEditionsOfAName.Edition stood = TheEditionsOfAName.asItStands(db, id);

			TheDayOfAnEvent.writingTheAddress(() -> db
					.sql("update btl_event set slug = ?, name = ?, date = ?, place_id = ?, city = ?,"
							+ " country_id = ?, kind = ?, featured = ?, description = ?, link = ?,"
							+ " start_time = case when ? then start_time else ? end"
							+ " where id = ?")
					.params(address, typed.name().strip(), typed.date(), checked.placeKey(),
							checked.city(), checked.countryId(), checked.kind(), checked.featured(),
							checked.description(), checked.link(), startIsLeftAsItStands(typed),
							AStart.of(typed.startTime()), id)
					.update());

			db.sql("update race set date = date + cast(? as int) where event_id = ?")
					.params(deltaDays, id)
					.update();

			/* A MISTYPED TOWN OR YEAR PUT RIGHT IS PUT RIGHT IN THE LINE OF ITS EDITIONS TOO (review of PR 1058, S1 and N1). */
			TheEditionsOfAName.afterAnEdit(db, stood);

			/* EVERY MEMBER WITH A RUN AT ONE OF ITS RACES: the day just moved every run with its race, and
			   the town or the country typed is the country a ducat of countries counts the run in. */
			moved.addAll(whoRanAt(id));

			return ResponseEntity.ok(new Written(id, address));
		});

		/* AND THEIR DUCATS AFTER THE COMMIT. What is told of it is {@link AwardingDucats}' (PDL, 12.11.2026:
		   only a ducat a result brought in from the start of awarding carried over). A refusal above wrote
		   nothing and named nobody. */
		ducats.follow(moved);

		return answer;
	}

	/**
	 * AND TAKING IT OUT, WITH EVERYTHING HANGING OFF IT.
	 *
	 * <p><b>Owner, 03.08.2026:</b> an event is deleted with all of its races, and that is
	 * the only action there is. One statement does the whole of it, for the reason written
	 * at the top of this class.
	 *
	 * <p><b>The other editions of its race stay tied to one another</b>, see the statement above the delete. It is the
	 * one road of the portal that deletes an event.
	 *
	 * <p><b>Nobody is told.</b> Owner, 11.08.2026, asked whether a member is notified when
	 * his result disappears with a deleted race, answering in one word: „Ne." So nothing
	 * here writes a row into {@code message}, and that is a decision rather than a thing
	 * left undone.
	 */
	@DeleteMapping("/api/events/{id}")
	@RightIsNeeded(OVER_THE_EVENTS)
	ResponseEntity<?> remove(@PathVariable long id) {
		/* WHOSE RUNS GO WITH IT, read in the transaction that deletes and BEFORE it deletes, so a run entered
		   in between is either read here or waits for the delete and goes with it. One statement stood here
		   alone until the ducats needed this list; the delete and the answer are the ones it had. */
		List<Long> gone = new ArrayList<>();
		ResponseEntity<?> answer = inOneTransaction.execute(committing -> {
			/* THE EVENT, THEN ITS RACES, THEN THE MEMBERS, AS A CHANGE OF IT AND EVERY WRITE OF A RESULT TAKE THEM, and
			   only then the delete, which takes the event and the races {@code for update}. Deleted outright, the event
			   stood held so while the cascade waited for a race: the writer of a run held that race and waited for his
			   row, and whoever held his row was rating the event or describing a run onto it and waited for the event
			   (review of PR 992, S1). {@code for no key update} lets that rating through, and the delete waits for it
			   to commit.

			   AND WITH IT EVERY EVENT THAT WAS COPIED FROM IT, all of them by their keys: the delete takes its name out
			   of their rows (`btl_event_copied_from_fk`, on delete set null), and taken only then, a later running was
			   wanted by a deletion that held a member who rated both, against an approval or an edit of a race that held
			   the later running and wanted him (review of PR 998, S1). They are all of them that there are: nobody else
			   writes a link before this commits. */
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(db);

			if (!db.sql("select id from btl_event where id = ? or copied_from = ? order by id for no key update")
					.params(id, id).query(Long.class).list().contains(id)) {
				return no(HttpStatus.NOT_FOUND, null);
			}

			holdItsRaces(id);

			/* AND EVERYBODY WHOSE RATING OF IT HE SENT IN, because an approval of such a rating holds his row and its
			   card and only then writes onto the event: without his row first, the cascade waited for the card while the
			   approval waited for the event. */
			db.sql("select id from competitor where id in (select competitor_id from comment_submission"
							+ " where event_id = ?) order by id for no key update")
					.param(id).query(Long.class).list();

			gone.addAll(whoRanAt(id));

			/* AND THE LINE OF ITS EDITIONS CLOSES OVER IT: whatever followed this event follows what it followed, or
			   nothing where it was the oldest. An event entered by mistake between two editions takes the later one to
			   itself ({@link TheEditionsOfAName#tie}), so left to `on delete set null`, deleting it parted the two for
			   good: no screen ties them again (review of PR 1058, V1). A statement of its own, after every hold, so
			   that it reads what a deletion it waited for has written. In a line closed into a circle of two the other
			   one is left to the key, since no event is copied from itself. */
			db.sql("update btl_event later set copied_from = gone.copied_from from btl_event gone"
							+ " where gone.id = ? and later.copied_from = gone.id"
							+ " and later.id is distinct from gone.copied_from")
					.param(id).update();
			db.sql("delete from btl_event where id = ?").param(id).update();

			return ResponseEntity.noContent().build();
		});

		/* AND THEIR DUCATS AFTER THE COMMIT: the owner, 11.08.2026, „Ne.” to telling anybody of the deletion,
		   and 08.11.2026, no message of its own for a ducat taken away. A ducat this run writes is told by
		   {@link AwardingDucats} by the rule of 12.11.2026, as the run that should have written it would. */
		ducats.follow(gone);

		return answer;
	}

	/** Every race of this event held until the commit, in the order of their keys. */
	private void holdItsRaces(long event) {
		db.sql("select id from race where event_id = ? order by id for no key update")
				.param(event).query(Long.class).list();
	}

	/** Whether a race of this event carries a result at all, whoever's and of whatever kind. */
	private boolean carriesAResult(long event) {
		return Boolean.TRUE.equals(db.sql("select exists(select 1 from result r join race ra on ra.id = r.race_id"
						+ " where ra.event_id = ?)")
				.param(event).query(Boolean.class).single());
	}

	/** Every member with a row of {@code result} at a race of this event. */
	private List<Long> whoRanAt(long event) {
		return db.sql("select distinct r.competitor_id from result r join race on race.id = r.race_id"
						+ " where race.event_id = ?")
				.param(event).query(Long.class).list();
	}

	/**
	 * WHAT IS WRONG WITH THIS FORM, or null.
	 *
	 * <p>One home for both routes, because an event written and an event changed are the
	 * same row with the same rules; two copies would be two answers the day one of them
	 * was edited.
	 */
	private ResponseEntity<?> whatIsWrongWith(Upsert typed) {
		if (!WhatAnEventCarries.KINDS.contains(kindOf(typed))) {
			return no(HttpStatus.BAD_REQUEST, THE_KIND_IS_NOT_KNOWN);
		}

		if (!WhatAnEventCarries.linkIsShaped(orEmpty(typed.link()))) {
			return no(HttpStatus.BAD_REQUEST, THE_LINK_IS_NOT_SHAPED);
		}

		if (typed.startTime() != null && !AStart.isShaped(typed.startTime())) {
			return no(HttpStatus.BAD_REQUEST, THE_START_IS_NOT_AN_HOUR);
		}

		if (AStart.of(typed.startTime()) != null && WhatAnEventCarries.holdsRaces(kindOf(typed))) {
			return no(HttpStatus.BAD_REQUEST, THE_START_BELONGS_TO_THE_RACES);
		}

		return whatIsWrongWithTheTown(typed);
	}

	/** Left out by a form that does not know it, and there is one to keep: an event becoming a race keeps none. */
	private static boolean startIsLeftAsItStands(Upsert typed) {
		return typed.startTime() == null && !WhatAnEventCarries.holdsRaces(kindOf(typed));
	}

	/**
	 * A TOWN IS ONE OF TWO THINGS AND NEVER TWO, which is V7's pair of checks and the
	 * owner's sentence of 11.08.2026 said in the same breath: „Mesto se bira iz svetskog
	 * sifarnika i tada nosi svoju drzavu, koja se ne menja; drzava se bira samo uz mesto
	 * upisano rukom."
	 *
	 * <p>Answered as a SENTENCE and not as a constraint violation. Left to the database,
	 * every one of these would arrive as a 500 after the form was filled in, which is the
	 * same fault {@code LinkShapeMatchesTheSchemaTest} exists to prevent one column along.
	 */
	private ResponseEntity<?> whatIsWrongWithTheTown(Upsert typed) {
		boolean fromTheCodebook = typed.placeId() != null;
		boolean typedByHand = !isNothing(typed.city());

		if (fromTheCodebook == typedByHand) {
			return no(HttpStatus.BAD_REQUEST, THE_TOWN_IS_NOT_SAID_ONCE);
		}

		if (fromTheCodebook) {
			/* A country sent beside a codebook town is refused rather than dropped. Its
			   country is the codebook's and does not change, so accepting the field and
			   ignoring it would tell the caller his choice was kept. */
			if (!isNothing(typed.country())) {
				return no(HttpStatus.BAD_REQUEST, THE_COUNTRY_BELONGS_TO_A_TYPED_TOWN);
			}

			return placeKey(typed.placeId()).isPresent() ? null
					: no(HttpStatus.BAD_REQUEST, THE_TOWN_IS_NOT_KNOWN);
		}

		if (isNothing(typed.country())) {
			return no(HttpStatus.BAD_REQUEST, A_TYPED_TOWN_NAMES_ITS_COUNTRY);
		}

		return countryKey(typed.country()).isPresent() ? null
				: no(HttpStatus.BAD_REQUEST, THE_COUNTRY_IS_NOT_KNOWN);
	}

	/** The request as it goes into the row, once nothing about it is wrong any more. */
	private Checked checked(Upsert typed) {
		boolean fromTheCodebook = typed.placeId() != null;

		TypedTown.Columns town = TypedTown.written(db,
				fromTheCodebook ? placeKey(typed.placeId()).orElseThrow() : null,
				fromTheCodebook ? null : typed.city().strip(),
				fromTheCodebook ? null : countryKey(typed.country()).orElseThrow());

		return new Checked(kindOf(typed), town.placeKey(), town.city(), town.countryId(),
				Boolean.TRUE.equals(typed.featured()),
				orEmpty(typed.description()),
				orEmpty(typed.link()));
	}

	/** Left out, an event is a race (owner, 10.08.2026). */
	private static String kindOf(Upsert typed) {
		return isNothing(typed.kind()) ? WhatAnEventCarries.A_RACE : typed.kind();
	}

	/**
	 * THE ROW OF THE CODEBOOK A MARK NAMES, and nothing when the codebook has no such town.
	 *
	 * <p><b>Written exactly like {@link #countryKey} below, and asked in exactly the same
	 * two places</b>, because it answers the same kind of question: a request names a row
	 * of a codebook by the spelling that codebook publishes, and what goes into the column
	 * is the key. {@link RegistrationApi} resolves the same field the same way
	 * ({@code select id from place where geonames_id = ?}), and the owner settled on
	 * 11.08.2026 that it must: „Mesto i drzava na registraciji rade isto kao na formi
	 * dogadjaja ... Jedna kontrola i jedno pravilo za ceo portal, ne dva slicna."
	 *
	 * <p><b>Asked twice rather than carried, which is the shape {@link #countryKey} already
	 * had here.</b> Once to say whether the form is wrong at all, and once to build the row;
	 * between them sits a transaction and nothing that could change the answer. Threading
	 * the first answer through to the second would make {@link #whatIsWrongWith} return
	 * something other than "what is wrong", and that method has two callers.
	 */
	private Optional<Long> placeKey(long mark) {
		return db.sql("select id from place where geonames_id = ?")
				.param(mark).query(Long.class).optional();
	}

	private Optional<Long> countryKey(String code) {
		return db.sql("select id from country where code = ?").param(code)
				.query(Long.class).optional();
	}

	/**
	 * Whether this address belongs to a DIFFERENT event.
	 *
	 * <p>{@code id <> ?} is the whole of it and is why this is not the same question as
	 * the one {@link #add} asks: an edit that changes nothing about the address finds its
	 * own row, and refusing there would make an event impossible to save twice.
	 *
	 * <p><b>Static, and {@link RaceWriteApi} asks it too rather than asking its own.</b>
	 * Whether an address is free is one question about one unique index
	 * ({@code btl_event_slug_unique}), and it is asked from two places since a race can
	 * move its event's year and with it the address the rule builds. Written twice, the
	 * day one of them learnt about a second table the other would go on answering the old
	 * way, and the one that was wrong would be answering about a collision nobody sees
	 * until a result cannot find its event.
	 */
	static boolean addressIsTakenBySomebodyElse(JdbcClient db, String address, long id) {
		return Boolean.TRUE.equals(db.sql(
						"select exists(select 1 from btl_event where slug = ? and id <> ?)")
				.params(address, id).query(Boolean.class).single());
	}

	/**
	 * WHETHER SHIFTING EVERY RACE OF THIS EVENT BY THIS MANY DAYS WOULD MOVE A RESULT
	 * ALREADY WRITTEN INTO ANOTHER CALENDAR YEAR (PDL P10b).
	 *
	 * <p>Owner, 22.09.2026: „Ako događaj ima upisane rezultate a pomeraj datuma bi ih
	 * preveo u drugu godinu, portal odbija izmenu i kaže zašto." {@code result_race_fk} is
	 * {@code on update cascade} over {@code (race_id, race_date)} (V7), so a race carried
	 * into another year silently drags every result run at it along, while a frozen season
	 * (V17) goes on reading whatever it was told to freeze - two records that disagree and
	 * nothing that says so.
	 *
	 * <p><b>Asked of EACH race's OWN day, never of the event's single {@code date}
	 * column.</b> A weekend event can carry one race across 1 January and leave the other
	 * on the near side of it, and the owner's sentence is about the RESULTS moving - a
	 * result moves exactly when the race under it does, not when the event's own column
	 * happens to.
	 *
	 * <p><b>The join to {@code result} is what scopes this to races a move can actually
	 * corrupt.</b> A race with nothing recorded at it carries nothing for the cascade to
	 * rewrite, so carrying THAT race across the boundary is not the hazard this decision
	 * answers - and is why {@code THE_DATE_WOULD_MOVE_A_RESULT_TO_ANOTHER_YEAR} is refused
	 * only where a result is the thing that would move.
	 *
	 * @param deltaDays the same expression {@code race.date + cast(? as int)} the write
	 *                  below applies, asked here first so the two cannot disagree
	 */
	static boolean wouldStrandAResultInAnotherYear(JdbcClient db, long eventId, long deltaDays) {
		return Boolean.TRUE.equals(db.sql(
						"select exists(select 1 from race ra join result re on re.race_id = ra.id"
								+ " where ra.event_id = ? and extract(year from ra.date)"
								+ " <> extract(year from (ra.date + cast(? as int))))")
				.params(eventId, deltaDays).query(Boolean.class).single());
	}

	/**
	 * WHETHER SHIFTING EVERY RACE OF THIS EVENT BY THIS MANY DAYS WOULD CARRY ONE OUT OF
	 * THE YEAR OF A LEAGUE THAT COUNTS IT (V19).
	 *
	 * <p><b>This is {@link RaceWriteApi}'s guard, asked of a whole event instead of one
	 * race</b>, and the pair of shapes is exactly the pair
	 * {@link #wouldStrandAResultInAnotherYear} already has for the question next door: one
	 * overload for an event shifted by a uniform delta, one for a single race moved to an
	 * explicit day. {@code RaceWriteApi} refuses the single race; this refuses the event and
	 * the schedule queue that approves a proposed day ({@code VerificationWriteApi}), which
	 * are the other two doors the same {@code update race set date = date + ...} is written
	 * behind.
	 *
	 * <p><b>Until 24.09.2026 only one of those three doors asked, and the other two answered
	 * 500.</b> {@code league_race_race_fk} is composite over {@code (race_id, season)} and
	 * carries {@code on delete cascade} but NOT {@code on update cascade} (V19), so a race
	 * moved into another year leaves a row referencing a key that no longer exists and
	 * PostgreSQL refuses the update outright - measured on a real database, not read off the
	 * file: {@code Key (id, season)=(317, 2028) is still referenced}. The route that has
	 * asked since B40 turned that into a sentence; the two that did not handed an
	 * administrator a server fault after he had filled in a form.
	 *
	 * <p><b>Asked of {@code league_race.season} and never of a year worked out here</b>, so
	 * the question is the one the constraint itself asks. {@code race.season} is generated
	 * off {@code race.date} (V19), so it cannot disagree with the day, and the delta below
	 * is the same expression the write applies.
	 *
	 * <p><b>Every race of the event, not the event's own day.</b> An event may run over more
	 * than one morning (V7), so one race can cross 1 January while another stays on the near
	 * side of it - the same reason the result question is asked of each race's own day.
	 *
	 * @param deltaDays the same {@code race.date + cast(? as int)} the write applies, asked
	 *                  here first so the two cannot disagree about how far the races move
	 */
	static boolean wouldTakeARaceOutOfItsLeaguesSeason(JdbcClient db, long eventId,
			long deltaDays) {
		return Boolean.TRUE.equals(db.sql(
						"select exists(select 1 from race ra"
								+ " join league_race lr on lr.race_id = ra.id"
								+ " where ra.event_id = ? and lr.season"
								+ " <> extract(year from (ra.date + cast(? as int))))")
				.params(eventId, deltaDays).query(Boolean.class).single());
	}

	/**
	 * The same question as {@link #wouldStrandAResultInAnotherYear(JdbcClient, long, long)},
	 * asked of ONE race moved to an explicit new day rather than of a whole event shifted by
	 * a uniform delta - which is what {@link RaceWriteApi#change} needs, since only the one
	 * race being edited moves and the rest of its event stands still.
	 */
	static boolean wouldStrandAResultInAnotherYear(JdbcClient db, long raceId, LocalDate from,
			LocalDate to) {
		if (from.getYear() == to.getYear()) {
			return false;
		}

		return Boolean.TRUE.equals(db.sql("select exists(select 1 from result where race_id = ?)")
				.param(raceId).query(Boolean.class).single());
	}

	private static boolean isNothing(String value) {
		return value == null || value.isBlank();
	}

	/** {@code description} and {@code link} are NOT NULL and may be empty (V7). */
	private static String orEmpty(String value) {
		return value == null ? "" : value.strip();
	}

	/**
	 * A refusal, with a reason where there is one to give.
	 *
	 * <p>404 carries no body, which is the shape {@link RightsAtTheDoor} answers a refused
	 * moderator with: an event somebody may not touch and one that is not there have to
	 * read the same, and a reason is something only one of them could have.
	 */
	private static ResponseEntity<?> no(HttpStatus status, String reason) {
		return reason == null ? ResponseEntity.status(status).build()
				: ResponseEntity.status(status).body(new Refused(reason));
	}
}
