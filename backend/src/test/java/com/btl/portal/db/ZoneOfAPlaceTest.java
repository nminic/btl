package com.btl.portal.db;

import com.btl.portal.domain.event.ZoneOfACountry;
import com.btl.portal.domain.event.ZoneOfAPlace;
import org.junit.jupiter.api.Test;

import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.ResourceBundle;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/** The clock of a town, for the countries whose towns keep more clocks than one. */
class ZoneOfAPlaceTest extends DatabaseTest {

	private record Town(long key, String name, String country) {
	}

	private static final Map<String, String> CLOCKS = Map.of("Boston US", "America/New_York",
			"Njujork US", "America/New_York", "Čikago US", "America/Chicago",
			"Los Anđeles US", "America/Los_Angeles", "San Francisko US", "America/Los_Angeles",
			"Toronto CA", "America/Toronto", "Moskva RU", "Europe/Moscow", "Sankt Peterburg RU", "Europe/Moscow",
			"Rio de Žaneiro BR", "America/Sao_Paulo");

	/** A number that is another town's, or nobody's, and a clock that is another town's, both fail here. */
	@Test
	void everyLineOfTheFileIsTheTownItSaysAndNoCountryWithOneClockIsAmongThem() {
		List<Long> keys = ResourceBundle.getBundle("calendar/zones-of-towns", Locale.ROOT).keySet().stream()
				.map(Long::valueOf).toList();
		List<Town> towns = db.sql("select p.geonames_id, p.name, c.code from place p join country c on c.id = p.country_id"
						+ " where p.geonames_id = any(?)")
				.param(keys.toArray(new Long[0]))
				.query((row, one) -> new Town(row.getLong(1), row.getString(2), row.getString(3))).list();

		assertThat(towns).hasSameSizeAs(keys);
		assertThat(towns).allMatch(one -> ZoneOfACountry.of(one.country()) == null);
		assertThat(towns.stream().collect(Collectors.toMap(one -> one.name() + " " + one.country(),
				one -> ZoneOfAPlace.of(one.country(), one.key()).getId()))).isEqualTo(CLOCKS);
	}

	@Test
	void aCountryWithOneClockIsNotAskedForItsTown() {
		assertThat(ZoneOfAPlace.of("RS", null)).isEqualTo(ZoneId.of("Europe/Belgrade"));
		assertThat(ZoneOfAPlace.of("JP", 4930956L)).isEqualTo(ZoneId.of("Asia/Tokyo"));
	}

	@Test
	void aTownNobodyWroteAndOneTypedByHandHaveNone() {
		assertThat(ZoneOfAPlace.of("US", 1L)).isNull();
		assertThat(ZoneOfAPlace.of("US", null)).isNull();
	}
}
