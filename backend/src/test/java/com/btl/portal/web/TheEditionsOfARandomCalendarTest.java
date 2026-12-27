package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.event.EventAddress;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * WHATEVER IS ENTERED, APPROVED, COPIED, CHANGED AND DELETED, AND IN WHATEVER ORDER, A LINE OF EDITIONS STAYS A LINE:
 * every edition later than the one it follows, one after another, and never a circle ({@link TheEditionsOfAName}).
 *
 * <p>The cases of {@link EventWriteApiTest} are the mistakes somebody thought of. This one makes calendars nobody did, from
 * seeds, so a fault is met again by its number. Two names, two towns written as the codebook has them and as a person
 * types them, and five years only, so that one year often holds two and three events of a line.
 *
 * <p><b>Each fault is counted at the step that makes it</b>, and named after the step. A fork is the one that stays: a copy
 * keeps the edition it names (PDL, 11.08.2026), so a second one of the same edition forks the line. No other step makes
 * one, and a calendar without copies has no fault at all.
 *
 * <p>An approval is the two statements it makes of it, since who sent the run and what he ran say nothing here.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class TheEditionsOfARandomCalendarTest {

	/** To a case, since one transaction holds them all and each begins by taking out the one before. */
	private static final int CALENDARS = 10;

	private static final int STEPS = 30;

	private static final String MODERATOR = "nasumican-kalendar@primer.rs";

	private static final List<String> NAMES = List.of("Jarkovačka staza", "JARKOVACKA  STAZA", "Bara maraton");

	/** One event as the table has it. */
	private record Row(long id, String name, String town, LocalDate date, Long follows) {
	}

	/** A write of the portal, what it is called here, and the event it changed or took out, which is none for a new one. */
	private record Step(String name, long event) {

		private static Step makes(String name) {
			return new Step(name, 0);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private String session;

	@BeforeEach
	void aModeratorOfTheEvents() {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Mod', 'Eratorka', ?,"
				+ " (select id from role where code = 'moderator'))").param(MODERATOR).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " values ((select id from account where email = ?), 'entity:events')").param(MODERATOR).update();
		session = ASessionOfACase.openFor(db, MODERATOR, Instant.now()).secret();
	}

	@ParameterizedTest
	@ValueSource(ints = {0, 10, 20, 30})
	void aCalendarNobodyCopiedInHoldsOnlyLines(int from) throws Exception {
		for (int seed = from; seed < from + CALENDARS; seed++) {
			assertThat(faultsOf(seed, false)).as("the calendar of seed " + seed).isEmpty();
		}
	}

	@ParameterizedTest
	@ValueSource(ints = {0, 10, 20, 30})
	void andOneWithCopiesHasOnlyTheForksTheyMake(int from) throws Exception {
		for (int seed = from; seed < from + CALENDARS; seed++) {
			assertThat(faultsOf(seed, true).keySet()).as("the calendar of seed " + seed)
					.allMatch("forks, copied"::equals);
		}
	}

	/** Every fault of the calendar of this seed, by its name and the step that made it, and how many of them. */
	private Map<String, Integer> faultsOf(int seed, boolean withCopies) throws Exception {
		Random random = new Random(seed);
		Map<String, Integer> faults = new TreeMap<>();
		List<Long> made = theCalendarItBeginsWith();

		for (int at = 0; at < STEPS; at++) {
			Map<Long, Row> before = calendar();
			Step step = aStep(random, made, withCopies);
			Map<Long, Row> after = calendar();
			Map<String, Integer> stood = faultsIn(before);

			faultsIn(after).forEach((fault, times) -> {
				if (times > stood.getOrDefault(fault, 0)) {
					faults.merge(fault + ", " + step.name(), 1, Integer::sum);
				}
			});
			tiesNobodyMeant(before, after, step)
					.forEach(what -> faults.merge(what + ", " + step.name(), 1, Integer::sum));
		}

		db.sql("delete from btl_event").update();

		return faults;
	}

	/** A line somebody tied although its names and towns differ, and two editions of one race he left apart. */
	private List<Long> theCalendarItBeginsWith() {
		long first = tied("Stara staza", "2024-03-01", 2, null);
		long second = tied(NAMES.get(0), "2026-03-01", 1, first);

		return new ArrayList<>(List.of(first, second, tied("Odvojena", "2024-09-01", 1, null),
				tied("Odvojena", "2026-09-01", 1, null)));
	}

	private long tied(String name, String day, int rank, Long after) {
		return db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link, copied_from)"
						+ " values ('nasumican-' || nextval('btl_event_id_seq'), ?, cast(? as date),"
						+ " (select id from place where rank = ?), 'race', false, '', '', ?) returning id")
				.params(name, day, rank, after).query(Long.class).single();
	}

	/** One write of the portal, and its name. The event it is about is one of those made so far, there still or not. */
	private Step aStep(Random random, List<Long> made, boolean withCopies) throws Exception {
		String name = NAMES.get(random.nextInt(NAMES.size()));
		LocalDate day = LocalDate.of(2024 + random.nextInt(5), 1, 1).plusDays(random.nextInt(365));
		int town = 1 + random.nextInt(2);
		boolean typed = random.nextBoolean();
		long event = made.get(random.nextInt(made.size()));
		int which = random.nextInt(withCopies ? 9 : 7);

		switch (which) {
			case 0, 1 -> {
				made(made, send(post("/api/events"), form(name, day, town, typed, null)));
				return Step.makes("entered");
			}
			case 2 -> {
				db.sql("insert into btl_event (slug, name, date, city, country_id, kind, featured, description, link)"
								+ " select ?, ?, ?, name, country_id, 'race', false, '', '' from place where rank = ?"
								+ " on conflict (slug) do nothing returning id")
						.params(EventAddress.of(name, day), name, day, town).query(Long.class).optional()
						.ifPresent(id -> {
							TheEditionsOfAName.tie(db, id);
							made.add(id);
						});
				return Step.makes("approved");
			}
			case 3 -> {
				changed(event, null, day, null, typed);
				return new Step("dated", event);
			}
			case 4 -> {
				changed(event, name, null, null, typed);
				return new Step("named", event);
			}
			case 5 -> {
				changed(event, null, null, town, typed);
				return new Step("moved", event);
			}
			case 6 -> {
				http.perform(as(delete("/api/events/" + event)));
				return new Step("deleted", event);
			}
			default -> {
				Row source = calendar().get(event);

				made(made, send(post("/api/events"), form(name,
						source == null ? day : source.date().plusDays(1 + random.nextInt(800)), town, typed, event)));
				return Step.makes("copied");
			}
		}
	}

	/** The event as it stands with one thing of it changed, as the form of an event sends the whole of it. */
	private void changed(long event, String name, LocalDate day, Integer town, boolean typed) throws Exception {
		Row stands = calendar().get(event);

		if (stands != null) {
			send(put("/api/events/" + event), form(Objects.requireNonNullElse(name, stands.name()),
					Objects.requireNonNullElse(day, stands.date()),
					Objects.requireNonNullElseGet(town, () -> db.sql("select rank from place where name = ? and rank < 3")
							.param(stands.town()).query(Integer.class).single()), typed, null));
		}
	}

	private EventWriteApi.Upsert form(String name, LocalDate day, int town, boolean typed, Long source) {
		return db.sql("select place.geonames_id, place.name, country.code from place join country on country.id ="
						+ " place.country_id where rank = ?").param(town)
				.query((row, one) -> new EventWriteApi.Upsert(name, day, typed ? null : row.getLong(1),
						typed ? row.getString(2) : null, typed ? row.getString(3) : null, "race", false, "", "", source, null))
				.single();
	}

	private String send(MockHttpServletRequestBuilder to, EventWriteApi.Upsert typed) throws Exception {
		return http.perform(as(to).contentType(MediaType.APPLICATION_JSON)
				.content(new ObjectMapper().writeValueAsString(typed))).andReturn().getResponse().getContentAsString();
	}

	private MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder to) {
		return to.with(csrf()).cookie(new Cookie(SessionCookie.NAME, session));
	}

	/** An address that is taken makes no event, and its answer has no key in it. */
	private static void made(List<Long> made, String answer) {
		long id = new ObjectMapper().readTree(answer).path("id").asLong();

		if (id != 0) {
			made.add(id);
		}
	}

	private Map<Long, Row> calendar() {
		Map<Long, Row> all = new LinkedHashMap<>();

		db.sql("select event.id, event.name, coalesce(place.name, event.city), event.date, event.copied_from"
						+ " from btl_event event left join place on place.id = event.place_id order by event.id")
				.query((row, one) -> new Row(row.getLong(1), row.getString(2), row.getString(3),
						row.getDate(4).toLocalDate(), row.getObject(5, Long.class)))
				.list().forEach(row -> all.put(row.id(), row));

		return all;
	}

	/** How many events are earlier than what they follow, follow what another one follows, and stand in a circle. */
	private static Map<String, Integer> faultsIn(Map<Long, Row> calendar) {
		Map<String, Integer> faults = new HashMap<>();
		Set<Long> followed = new HashSet<>();

		calendar.values().stream().filter(row -> row.follows() != null).forEach(row -> {
			if (row.date().isBefore(calendar.get(row.follows()).date())) {
				faults.merge("runs backwards", 1, Integer::sum);
			}

			if (!followed.add(row.follows())) {
				faults.merge("forks", 1, Integer::sum);
			}

			if (theOldestOf(row, calendar) == null) {
				faults.merge("is a circle", 1, Integer::sum);
			}
		});

		return faults;
	}

	private static Long theOldestOf(Row row, Map<Long, Row> calendar) {
		Row here = row;

		for (int at = 0; at < calendar.size(); at++) {
			if (here.follows() == null) {
				return here.id();
			}

			here = calendar.get(here.follows());
		}

		return null;
	}

	/**
	 * WHAT SOMEBODY TIED IS NOT PARTED AND WHAT HE LEFT APART IS NOT JOINED. An event is tied to editions that stood without
	 * it when it is made, or when it stood alone and its name or its town is changed, and then beside its own town only. One
	 * that stood alone in a year a line of its race had is tied by being moved to another year too, since nobody could have
	 * tied it where it stood. A line is parted in one case: its oldest is deleted, and more than one followed it.
	 */
	private static List<String> tiesNobodyMeant(Map<Long, Row> before, Map<Long, Row> after, Step step) {
		List<String> what = new ArrayList<>();
		boolean mayBeTied = step.event() == 0 || before.containsKey(step.event())
				&& standsAlone(before.get(step.event()), before) && (List.of("named", "moved").contains(step.name())
						|| "dated".equals(step.name()) && after.get(step.event()).date().getYear() != before.get(step.event())
								.date().getYear() && itsYearWasTaken(before.get(step.event()), before));
		boolean mayPart = "deleted".equals(step.name()) && before.containsKey(step.event())
				&& before.get(step.event()).follows() == null
				&& before.values().stream().filter(row -> Long.valueOf(step.event()).equals(row.follows())).count() > 1;

		for (Row one : after.values()) {
			for (Row other : after.values()) {
				if (one.id() >= other.id() || !before.containsKey(one.id()) || !before.containsKey(other.id())) {
					continue;
				}

				boolean stood = inOneLine(one, other, before);
				boolean stands = inOneLine(one, other, after);

				if (stood && !stands && !mayPart) {
					what.add("parts a line");
				}

				if (!stood && stands && !(mayBeTied && (one.id() == step.event() || other.id() == step.event()))) {
					what.add("joins two lines");
				}
			}
		}

		if (mayBeTied && !"copied".equals(step.name())) {
			after.values().stream().filter(row -> row.follows() != null)
					.filter(row -> !before.containsKey(row.id()) || !row.follows().equals(before.get(row.id()).follows()))
					.filter(row -> !row.town().equals(after.get(row.follows()).town()))
					.forEach(row -> what.add("ties two towns"));
		}

		return what;
	}

	private static boolean itsYearWasTaken(Row row, Map<Long, Row> calendar) {
		return calendar.values().stream().anyMatch(other -> other.id() != row.id() && other.town().equals(row.town())
				&& EventAddress.written(other.name()).equals(EventAddress.written(row.name()))
				&& other.date().getYear() == row.date().getYear() && !standsAlone(other, calendar));
	}

	private static boolean inOneLine(Row one, Row other, Map<Long, Row> calendar) {
		return Objects.equals(theOldestOf(calendar.get(one.id()), calendar), theOldestOf(calendar.get(other.id()), calendar));
	}

	private static boolean standsAlone(Row row, Map<Long, Row> calendar) {
		return row.follows() == null
				&& calendar.values().stream().noneMatch(other -> Long.valueOf(row.id()).equals(other.follows()));
	}
}
