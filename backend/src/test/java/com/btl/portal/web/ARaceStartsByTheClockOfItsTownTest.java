package com.btl.portal.web;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHEN A RACE STARTS WHERE ITS COUNTRY KEEPS MORE CLOCKS THAN ONE (owner, 27.12.2026): Boston by the clock of Boston, on
 * the page that counts down to it and in every list that goes by the start.
 *
 * <p>The two events are on one day and start at one figure of the clock, so nothing but the clock of the town parts them,
 * and the one in Belgrade was written first.
 */
class ARaceStartsByTheClockOfItsTownTest extends ACalendarOfACase {

	private static final String THE_DAY = "2027-04-19";

	private static final long BOSTON = 4930956;

	private static final long RIO = 3451190;

	private static final long BELGRADE = 792680;

	/** A town of the same country that is not in the file. */
	private static final long SEATTLE = 5809844;

	private long here;

	private long there;

	private long hereRun;

	private long thereRun;

	@BeforeEach
	void twoEventsOfOneMorning() {
		here = event("prolece", "Proleće", THE_DAY);
		hereRun = race(here, "Deset", THE_DAY);
		there = event("bostonski-maraton", "Boston marathon", THE_DAY);
		thereRun = race(there, "Maraton", THE_DAY);
		heldIn(BELGRADE, here);
		heldIn(BOSTON, there);
		db.sql("update race set start_time = '09:30' where id in (?, ?)").params(hereRun, thereRun).update();
	}

	private void heldIn(long town, long event) {
		assertThat(db.sql("update btl_event set country_id = null, city = null,"
				+ " place_id = (select id from place where geonames_id = ?) where id = ?").params(town, event).update()).isOne();
	}

	private String read(String path, long id, String field) throws Exception {
		List<String> rows = JsonPath.read(http.perform(get(path)).andReturn().getResponse().getContentAsString(),
				"$[?(@.id == " + id + ")]." + field);

		assertThat(rows).hasSize(1);

		return rows.getFirst();
	}

	@Test
	void theSameFigureInBostonIsSixHoursAfterTheOneInBelgrade() throws Exception {
		assertThat(read("/api/events", here, "startsAt")).isEqualTo("2027-04-19T07:30:00Z");
		assertThat(read("/api/events", there, "startsAt")).isEqualTo("2027-04-19T13:30:00Z");
		assertThat(read("/api/events?lang=sr", there, "startsAt")).isEqualTo("2027-04-19T13:30:00Z");
		assertThat(read("/api/races", hereRun, "startsAt")).isEqualTo("2027-04-19T07:30:00Z");
		assertThat(read("/api/races", thereRun, "startsAt")).isEqualTo("2027-04-19T13:30:00Z");
		/* And what is shown is the clock of the place, as it was. */
		assertThat(read("/api/races", thereRun, "startTime")).isEqualTo("09:30");
	}

	/** The race of 28.05.2027 in Rio de Janeiro (owner, 28.12.2026), where it is three hours before Greenwich. */
	@Test
	void theSameFigureInRioIsFiveHoursAfterTheOneInBelgrade() throws Exception {
		heldIn(RIO, there);

		assertThat(read("/api/events", there, "startsAt")).isEqualTo("2027-04-19T12:30:00Z");
		assertThat(read("/api/races", thereRun, "startsAt")).isEqualTo("2027-04-19T12:30:00Z");
	}

	/** Neither the clock of another town of the country, nor the clock of a town of that name. */
	@Test
	void anotherTownOfThatCountryAndOneTypedByHandHaveNoMoment() throws Exception {
		heldIn(SEATTLE, there);

		assertThat(read("/api/events", there, "startsAt")).isEmpty();
		assertThat(read("/api/races", thereRun, "startsAt")).isEmpty();
		assertThat(read("/api/races", thereRun, "startTime")).isEqualTo("09:30");

		db.sql("update btl_event set place_id = null, city = 'Boston',"
				+ " country_id = (select id from country where code = 'US') where id = ?").param(there).update();

		assertThat(read("/api/events", there, "startsAt")).isEmpty();
		assertThat(read("/api/races", thereRun, "startsAt")).isEmpty();
	}
}
