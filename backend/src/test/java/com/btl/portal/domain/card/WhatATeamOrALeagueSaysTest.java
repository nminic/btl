package com.btl.portal.domain.card;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE WORDS OF THE CARD OF A TEAM AND OF A LEAGUE ARE THE WORDS OF THEIR PAGES, read here out of the dictionaries of the browser.
 */
class WhatATeamOrALeagueSaysTest {

	private static JsonNode dictionary(WhatACardSays language) throws IOException {
		return new ObjectMapper().readTree(Files.readString(Path.of("..", "frontend", "src", "i18n", language.code() + ".json"),
				StandardCharsets.UTF_8));
	}

	/** „3 člana” as the browser writes it, taken apart into the figure and the word of a cell. */
	private static EventCard.Cell cell(JsonNode forms, WhatACardSays language, long count) {
		String said = forms.get(language.formOf(count)).asString().replaceFirst("\\{(number|count)}", language.count(count));
		int space = said.indexOf(' ');

		return new EventCard.Cell("whole", 1, said.substring(0, space), said.substring(space + 1));
	}

	@ParameterizedTest
	@EnumSource(WhatACardSays.class)
	void everyWordIsTheOneOfThePortal(WhatACardSays language) throws IOException {
		JsonNode words = dictionary(language);
		WhatATeamOrALeagueSays says = new WhatATeamOrALeagueSays(language);

		for (long count : new long[] {1, 2, 5, 11, 21, 23, 1234}) {
			EventCard.Face team = says.team("Dunavski trkači", "Novi Sad", count, "mark");
			EventCard.Face league = says.league("RunTrace", 2027, count, count + 1, null);

			assertThat(team).isEqualTo(new EventCard.Face(words.get("teams").get("name").asString(), "Dunavski trkači", "Novi Sad",
					List.of("whole"), List.of(cell(words.get("units").get("memberCount"), language, count)),
					"balkanskatrkackaliga.net", "mark"));
			assertThat(league).isEqualTo(new EventCard.Face(
					words.get("panel").get("season").get("title").asString().replace("{season}", "2027"), "RunTrace", "",
					List.of("whole"), List.of(cell(words.get("leagues").get("eventCount"), language, count),
							cell(words.get("units").get("raceCount"), language, count + 1)), "balkanskatrkackaliga.net", null));
		}
	}

	@Test
	void nothingIsSaidOfWhatThereIsNoneOf() {
		WhatATeamOrALeagueSays says = new WhatATeamOrALeagueSays(WhatACardSays.SERBIAN);

		assertThat(says.team("Nov tim", "Niš", 0, null).cells()).isEmpty();
		assertThat(says.league("Nova liga", 2027, 0, 0, null).cells()).isEmpty();
	}

	@Test
	void theTwoLanguagesAreTwoCards() {
		assertThat(new WhatATeamOrALeagueSays(WhatACardSays.ENGLISH).team("Tim", "Niš", 3, null).digest())
				.isNotEqualTo(new WhatATeamOrALeagueSays(WhatACardSays.SERBIAN).team("Tim", "Niš", 3, null).digest());
	}
}
