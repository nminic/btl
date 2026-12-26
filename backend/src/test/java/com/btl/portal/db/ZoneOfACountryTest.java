package com.btl.portal.db;

import com.btl.portal.domain.event.ZoneOfACountry;
import org.junit.jupiter.api.Test;

import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.ResourceBundle;

import static org.assertj.core.api.Assertions.assertThat;

/** The clock of every country the portal can hold a race in: the file and the codebook name the same countries. */
class ZoneOfACountryTest extends DatabaseTest {

	@Test
	void theFileNamesExactlyTheCountriesOfTheCodebookAndEveryClockIsOne() {
		List<String> countries = db.sql("select code from country").query(String.class).list();

		assertThat(ResourceBundle.getBundle("calendar/zones", Locale.ROOT).keySet())
				.containsExactlyInAnyOrderElementsOf(countries);
		/* A name Java does not know is thrown by the reading of it. */
		assertThat(countries.stream().filter(one -> ZoneOfACountry.of(one) == null)).as("towns of these keep more clocks")
				.containsExactlyInAnyOrder("AU", "BR", "CA", "CD", "FM", "GL", "ID", "KI", "MX", "RU", "US");
	}

	@Test
	void theClocksOfTheRegion() {
		assertThat(ZoneOfACountry.of("RS")).isEqualTo(ZoneId.of("Europe/Belgrade"));
		assertThat(ZoneOfACountry.of("GR")).isEqualTo(ZoneId.of("Europe/Athens"));
		assertThat(ZoneOfACountry.of("RO")).isEqualTo(ZoneId.of("Europe/Bucharest"));
	}
}
