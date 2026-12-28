package com.btl.portal.domain.card;

import com.btl.portal.domain.card.EventCard.Cell;
import com.btl.portal.domain.card.EventFacts.Race;
import com.btl.portal.domain.town.ForeignTowns;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Map;
import java.util.MissingResourceException;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE TITLE AND THE DESCRIPTION OF AN EVENT, out of the cases the browser is held to as well
 * ({@code frontend/src/pages/event/eventInTheHead.cases.json}, read by {@code eventInTheHead.test.ts}), and what its card
 * says, case by case of the draft of 27.12.2026.
 */
class WhatAnEventSaysTest {

	private static final LocalDate DAY = LocalDate.of(2027, 4, 24);

	private static final WhatAnEventSays SERBIAN = new WhatAnEventSays(WhatACardSays.SERBIAN);

	private static final WhatAnEventSays ENGLISH = new WhatAnEventSays(WhatACardSays.ENGLISH);

	private static EventFacts read(JsonNode event) {
		List<Race> races = new ArrayList<>();
		event.get("races").forEach(race -> races.add(new Race(LocalDate.parse(race.get("date").asString()),
				race.get("kind").asString(), race.get("limitSeconds").asInt(), race.get("distanceKm").decimalValue(),
				race.get("ascentM").asInt(), race.get("category").asString(), race.get("startTime").asString())));

		return new EventFacts(event.get("name").asString(), LocalDate.parse(event.get("date").asString()),
				event.get("city").asString(), "Srbija", event.get("kind").asString(), event.get("startTime").asString(), races);
	}

	@TestFactory
	Stream<DynamicTest> theTitleAndTheDescriptionAreTheOnesTheBrowserWrites() throws Exception {
		JsonNode cases = new ObjectMapper().readTree(
				Files.readString(Path.of("..", "frontend", "src", "pages", "event", "eventInTheHead.cases.json")));

		assertThat(cases.size()).isGreaterThan(10);

		return cases.valueStream().map(one -> DynamicTest.dynamicTest(one.get("what").asString(), () -> {
			EventFacts event = read(one.get("event"));

			assertThat(SERBIAN.title(event)).isEqualTo(one.get("sr").get("title").asString());
			assertThat(SERBIAN.description(event)).isEqualTo(one.get("sr").get("description").asString());
			/* The server reads the town out of the codebook: a case of a town of it says its mark and the English name the
			   codebook holds, and the server's rule says which of the two names an English page writes. */
			EventFacts inEnglish = one.get("event").has("mark")
					? new EventFacts(event.name(), event.date(),
							Objects.toString(ForeignTowns.englishName(one.get("event").get("mark").asLong(),
									one.get("event").get("englishCity").asString()), event.city()),
							event.country(), event.kind(), event.startTime(), event.races())
					: event;

			assertThat(ENGLISH.title(inEnglish)).isEqualTo(one.get("en").get("title").asString());
			assertThat(ENGLISH.description(inEnglish)).isEqualTo(one.get("en").get("description").asString());
		}));
	}

	// ------------------------------------------------------------------------------------- the card

	private static Race race(double kilometres, int ascent, String category) {
		return new Race(DAY, "length", 0, BigDecimal.valueOf(kilometres), ascent, category, "09:00");
	}

	private static Race timed(int seconds) {
		return new Race(DAY, "time", seconds, BigDecimal.ZERO, 0, "unmeasured", "12:00");
	}

	private static Race free(String start) {
		return new Race(DAY, "free", 0, BigDecimal.ZERO, 0, "unmeasured", start);
	}

	private static EventFacts event(String kind, String start, Race... races) {
		return new EventFacts("Trka \"Kros\"", DAY, "Bor", "Srbija", kind, start, List.of(races));
	}

	private static List<Cell> cellsOf(WhatAnEventSays says, String kind, String start, Race... races) {
		return says.face(event(kind, start, races)).cells();
	}

	@Test
	void theCardSaysTheDaysTheNameWithItsQuotesAsTypedAndTheTownWithItsCountry() {
		EventCard.Face face = SERBIAN.face(event("race", "", race(10, 0, "short")));

		assertThat(face.days()).isEqualTo("24. april 2027.");
		assertThat(face.name()).isEqualTo("Trka \"Kros\"");
		assertThat(face.place()).isEqualTo("Bor, Srbija");
		assertThat(face.address()).isEqualTo("balkanskatrkackaliga.net");
		assertThat(ENGLISH.face(event("race", "", race(10, 0, "short"))).days()).isEqualTo("24 April 2027");
	}

	@Test
	void upToFourRacesAreAllWrittenTheLongestFirstEachWithItsKind() {
		assertThat(cellsOf(SERBIAN, "race", "", race(5, 0, "short"), race(21.0975, 0, "half"), race(42.195, 0, "marathon"),
				race(30, 0, "long"))).containsExactly(new Cell("marathon", 1, "42,2 km", "maraton"),
						new Cell("long", 1, "30 km", "duža trka"), new Cell("half", 1, "21,1 km", "polumaraton"),
						new Cell("short", 1, "5 km", "kraća trka"));
	}

	@Test
	void fromFiveTheThreeLongestAreWrittenAndHowManyThereAreBesideThemAndTheRingCarriesEveryOne() {
		Race[] six = {race(5, 0, "short"), race(5, 0, "short"), race(10, 0, "short"), race(21.1, 0, "half"),
				race(42.2, 0, "marathon"), race(60, 0, "ultra")};
		EventCard.Face face = SERBIAN.face(event("race", "", six));

		assertThat(face.cells()).extracting(Cell::figure).containsExactly("60 km", "42,2 km", "21,1 km", "još 3");
		assertThat(face.cells().getLast()).isEqualTo(new Cell("rest", 1, "još 3", "trke"));
		assertThat(face.ring()).containsExactly("ultra", "marathon", "half", "short", "short");
		assertThat(ENGLISH.face(event("race", "", six)).cells().getLast()).isEqualTo(new Cell("rest", 1, "3 more", "races"));
	}

	@Test
	void oneRaceIsWrittenWithItsHourAndTwoThatReadAlikeAreNot() {
		assertThat(cellsOf(SERBIAN, "race", "", race(10, 0, "short")))
				.containsExactly(new Cell("short", 1, "10 km", "kraća trka, start u 9:00"));
		assertThat(cellsOf(ENGLISH, "race", "", race(10, 0, "short")))
				.containsExactly(new Cell("short", 1, "10 km", "short race, start at 9:00"));
		assertThat(cellsOf(SERBIAN, "race", "", race(10, 0, "short"), race(10, 0, "short")))
				.containsExactly(new Cell("short", 2, "10 km", "kraća trka"));
	}

	/** „Kad trka prođe, start i limit se sklanjaju” (owner, 26.12.2026), race by race: one of today keeps its hour. */
	@Test
	void theHourLeavesTheCardWithItsOwnDay() {
		EventFacts training = event("training", "18:00");
		Race yesterday = new Race(DAY.minusDays(1), "length", 0, BigDecimal.TEN, 0, "short", "08:00");
		EventFacts oneRace = event("race", "", race(10, 0, "short"));

		assertThat(SERBIAN.face(oneRace.on(DAY)).cells().getFirst().word()).isEqualTo("kraća trka, start u 9:00");
		assertThat(SERBIAN.face(oneRace.on(DAY.plusDays(1))).cells().getFirst().word()).isEqualTo("kraća trka");
		assertThat(SERBIAN.face(training.on(DAY)).cells().getFirst().word()).isEqualTo("početak u 18:00");
		assertThat(SERBIAN.face(training.on(DAY.plusDays(1))).cells().getFirst().word()).isEmpty();
		assertThat(event("race", "", yesterday, race(10, 0, "short")).on(DAY).races()).extracting(Race::startTime)
				.containsExactly("", "09:00");
	}

	/** Nineteen metres a kilometre on one race and the ascent stands instead of the kind on every race that has one. */
	@Test
	void theAscentStandsForTheKindWhereOneRaceIsOfTheHills() {
		assertThat(cellsOf(SERBIAN, "race", "", race(134.3, 5720, "ultra"), race(10, 100, "short"), race(5, 0, "short")))
				.extracting(Cell::word).containsExactly("uspon 5.720 m", "uspon 100 m", "kraća trka");
		assertThat(cellsOf(ENGLISH, "race", "", race(10, 190, "short"), race(5, 0, "short"))).extracting(Cell::word)
				.containsExactly("ascent 190 m", "short race");
		assertThat(cellsOf(SERBIAN, "race", "", race(10, 189, "short"), race(5, 0, "short"))).extracting(Cell::word)
				.containsExactly("kraća trka", "kraća trka");
	}

	@Test
	void aRaceToAClockIsWrittenByItsHoursAndOneWithNoLengthBySayingSo() {
		assertThat(cellsOf(SERBIAN, "race", "", race(100, 0, "ultra"), timed(21600), timed(86400), free("")))
				.containsExactly(new Cell("time", 1, "24 h", "vremenska trka"), new Cell("time", 1, "6 h", "vremenska trka"),
						new Cell("ultra", 1, "100 km", "ultramaraton"),
						new Cell("unmeasured", 1, "Trka", "bez zadate dužine"));
		assertThat(cellsOf(ENGLISH, "unscored", "", timed(86400), free(""))).extracting(Cell::figure, Cell::word)
				.containsExactly(org.assertj.core.groups.Tuple.tuple("24 h", "timed race"),
						org.assertj.core.groups.Tuple.tuple("Race", "no set length"));
		assertThat(cellsOf(SERBIAN, "unscored", "", free(""))).extracting(Cell::word).containsExactly("bez zadate dužine");
		assertThat(cellsOf(SERBIAN, "unscored", "", free("11:00"))).extracting(Cell::word)
				.containsExactly("bez zadate dužine, start u 11:00");
	}

	@Test
	void aLengthBelowAKilometreIsInMetresAndATimeInHoursAndMinutes() {
		assertThat(cellsOf(SERBIAN, "race", "", timed(5400), timed(2700), race(0.8, 0, "short"), race(1, 0, "short")))
				.extracting(Cell::figure).containsExactly("1 h 30'", "45'", "1 km", "800 m");
	}

	@Test
	void aTrainingAndAGatheringHaveAWholeRingAndTheirOwnWordAndHour() {
		assertThat(SERBIAN.face(event("training", "18:00")).ring()).containsExactly("whole");
		assertThat(cellsOf(SERBIAN, "training", "18:00")).containsExactly(new Cell("whole", 1, "Trening", "početak u 18:00"));
		assertThat(cellsOf(SERBIAN, "gathering", "")).containsExactly(new Cell("whole", 1, "Skup", ""));
		assertThat(cellsOf(ENGLISH, "training", "")).containsExactly(new Cell("whole", 1, "Training", ""));
		assertThat(cellsOf(ENGLISH, "gathering", "08:30")).containsExactly(new Cell("whole", 1, "Gathering", "start at 8:30"));
	}

	@Test
	void anEventWhoseRacesNobodyHasEnteredSaysNothingOfThem() {
		EventCard.Face face = SERBIAN.face(event("race", ""));

		assertThat(face.cells()).isEmpty();
		assertThat(face.ring()).isEmpty();
	}

	// ------------------------------------------------------------------------------------- the words

	@Test
	void aValueIsPutInOnceAndIsNeverReadAsASentence() {
		assertThat(WhatAPageSays.say(WhatACardSays.SERBIAN, "seo.team.recordTitle", Map.of("name", "{city} {x}", "city", "Niš")))
				.isEqualTo("{city} {x}, Niš");
	}

	@Test
	void aWordThatIsNotThereIsSaidByItsKey() {
		assertThatThrownBy(() -> WhatAPageSays.say(WhatACardSays.SERBIAN, "seo.nothing", Map.of()))
				.isInstanceOf(MissingResourceException.class).hasMessageContaining("seo.nothing");
		assertThatThrownBy(() -> WhatAPageSays.say(WhatACardSays.SERBIAN, "seo.team.recordTitle", Map.of("name", "Tim")))
				.isInstanceOf(NullPointerException.class).hasMessage("seo.team.recordTitle");
	}
}
