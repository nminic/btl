package com.btl.portal.domain.passport;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE MAP OF THE PASSPORT HAS EVERY COUNTRY OF THE CODEBOOK. The floor is the codebook itself: a country added to it
 * without a line in {@code countries.tsv} fails here, and so does one whose outline disappears.
 */
class CountryOnTheMapTest {

	/**
	 * The twelve the map of this scale does not draw, and the two it draws in a way nobody has decided on: with
	 * Crimea in Russia (the coordinator, 26.12.2026, until the owner decides).
	 */
	private static final List<String> NO_OUTLINE = List.of("BQ", "CC", "CQ", "CX", "GF", "GI", "GP", "MQ", "RE", "RU",
			"SJ", "TK", "UA", "YT");

	private static List<String> theCodebook() throws IOException {
		List<String> codes = new ArrayList<>();
		JsonNode countries = new ObjectMapper()
				.readTree(Files.readString(Path.of("../frontend/src/data/countries.json")));
		countries.forEach(group -> group.forEach(one -> codes.add(one.path("code").asString())));

		return codes;
	}

	@Test
	void everyCountryOfTheCodebookIsOnItAndNoOther() throws IOException {
		assertThat(theCodebook()).hasSizeGreaterThan(200);
		assertThat(CountryOnTheMap.read("/passport/countries.tsv").keySet())
				.isEqualTo(new TreeSet<>(theCodebook()));
	}

	@Test
	void onlyTheNamedOnesHaveNoOutline() {
		Map<String, CountryOnTheMap> all = CountryOnTheMap.read("/passport/countries.tsv");

		assertThat(all.keySet().stream().filter(code -> all.get(code).width() == 0).sorted())
				.isEqualTo(NO_OUTLINE);
		assertThat(all).allSatisfy((code, country) -> {
			assertThat(country.outline().isEmpty()).isEqualTo(country.width() == 0);
			assertThat(Math.max(country.width(), country.height())).isEqualTo(country.width() == 0 ? 0 : 1000);
			assertThat(all.keySet()).containsAll(country.neighbours().stream().filter(one -> !one.isEmpty()).toList());
		});
	}

	/** Kosovo is part of it (ADL A16), so it reaches to Albania and has one ring. */
	@Test
	void serbiaIsOneOutlineThatBordersOnAlbania() {
		CountryOnTheMap serbia = CountryOnTheMap.of("RS").orElseThrow();

		assertThat(serbia.outline().chars().filter(one -> one == 'M').count()).isEqualTo(1);
		assertThat(serbia.neighbours()).containsExactlyInAnyOrder("AL", "BA", "BG", "HR", "HU", "ME", "MK", "RO");
	}

	@Test
	void theDistanceIsOverTheGroundAndTheSameBothWays() {
		assertThat(CountryOnTheMap.kilometresBetween("RS", "US")).isBetween(8000.0, 9500.0)
				.isEqualTo(CountryOnTheMap.kilometresBetween("US", "RS"));
		assertThat(CountryOnTheMap.kilometresBetween("RS", "BG")).isBetween(200.0, 600.0);
		/* Across the line where the longitude turns over. */
		assertThat(CountryOnTheMap.kilometresBetween("FJ", "WS")).isLessThan(2500);
		assertThat(CountryOnTheMap.kilometresBetween("RS", "RS")).isZero();
	}

	@Test
	void whatIsNotOnTheMapIsNowhere() {
		assertThat(CountryOnTheMap.of(null)).isEmpty();
		assertThat(CountryOnTheMap.of("XX")).isEmpty();
		assertThat(CountryOnTheMap.kilometresBetween(null, "US")).isZero();
		assertThat(CountryOnTheMap.kilometresBetween("RS", "XX")).isZero();
	}

	@Test
	void aPortalBuiltWithoutTheFileSaysSo() {
		assertThatThrownBy(() -> CountryOnTheMap.read("/passport/none.tsv")).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("none.tsv");
	}
}
