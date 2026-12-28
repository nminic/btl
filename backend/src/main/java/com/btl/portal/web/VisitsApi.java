package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.visits.VisitSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * THE VISITS OF THE PORTAL AS THE ADMINISTRATION READS THEM, and the name he gives a post on Facebook (PDL,
 * „Statistika poseta se pravi po predlogu”, 27.12.2026).
 *
 * <p><b>What a number here is.</b> {@code V145} keeps totals only, and these are the rules every sum below follows:
 *
 * <ul>
 * <li>a visit that began by a refresh or a new tab ({@code reopened}) is in <b>no</b> number of visits, and is said on
 * its own; what was opened in it is an opening like any other, so {@code visit_page_day} is summed whole;
 * <li>one page is a visit nobody went on in; leaving a kind of page is its openings less those gone on from, and never
 * under nothing: a page left after midnight is written on the day it was left, so the days of a period may not agree;
 * <li>signed in is what the visit was when it began;
 * <li>what is compared and what is averaged is of <b>whole days</b> alone, to yesterday (the owner, 27.12.2026, PDL „Strana
 * Posete poredi samo završene dane, do juče”): today is not over, and the day the counting was switched on began in the
 * middle. Today stays in the sums and in {@code days};
 * <li>no share is worked out here. The screen divides, so what it shows and what it rounds are one place.
 * </ul>
 *
 * <p><b>Who may:</b> the superadmin alone (the owner, 27.12.2026); a visitor is told 401 and everybody else 404 (ADL A8).
 */
@RestController
class VisitsApi {

	/** The period is missing, is not two days, runs backwards or is longer than {@link #LONGEST}. */
	static final String THE_PERIOD_IS_NOT_ONE = "thePeriodIsNotOne";

	static final String THE_NAME_IS_TOO_LONG = "theNameIsTooLong";

	/** Days in the longest period asked for: a whole season, and room for a reader who asks for a little more. */
	static final int LONGEST = 400;

	static final int LONGEST_NAME = 80;

	/** What the tables hold a post under: the day it was published, and a letter for another of the same day. */
	private static final Pattern A_POST = Pattern.compile("[0-9]{6}[a-z]?");

	private static final String IN_THE_PERIOD = " where day between ? and ?";

	/** A visit, and not the portal opened again from itself. */
	private static final String COUNTED = " and source <> 'reopened'";

	private final JdbcClient db;

	private final Clock clock;

	private final boolean counting;

	VisitsApi(JdbcClient db, Clock clock, @Value("${btl.visits.counting}") String counting) {
		this.db = db;
		this.clock = clock;
		this.counting = VisitCounter.told(counting);
	}

	record Visits(boolean counting, LocalDate since, LocalDate from, LocalDate to, int today, Totals totals, Compared compared,
			Kind signedIn, Kind signedOut, List<Day> days, List<Post> posts, List<Opened> pages, List<From> sources,
			int registrationsFromElsewhere, Registration registration, List<Integer> daysOfTheWeek, List<Hour> hours) {
	}

	record Totals(int visits, int opened, int onPhone, int onePage, int registrations, int registrationsFromAKnownVisit,
			int reopened) {
	}

	/**
	 * The visits of whole days against those of as many right before them.
	 *
	 * @param days   how many, which is as many as the period asked for has
	 * @param visits of the last so many days that are over, so of a period that ends today the ones to yesterday
	 */
	record Compared(int days, int visits, int before) {
	}

	/** One of the two kinds of visit: signed in, or not. */
	record Kind(int visits, int opened, int onePage) {
	}

	record Day(LocalDate day, int visits, int facebook, OfADay signedIn, OfADay signedOut) {
	}

	record OfADay(int visits, int opened) {
	}

	/** @param day the day it was published on, read off its mark, which may stand outside the period asked for */
	record Post(String post, LocalDate day, String name, int visits, int registrations) {
	}

	/** One kind of page: how often it was opened, how many visits began on it, and how often nobody went on from it. */
	record Opened(String page, int opened, int started, int startedOnePage, int left) {
	}

	record From(String source, int visits, int onePage, int registrations) {
	}

	/** @param sent registrations, whatever they came from, and not visits */
	record Registration(int visits, int openedTheForm, int sent) {
	}

	/** @param weekday 1 is Monday */
	record Hour(int weekday, int hour, int visits) {
	}

	record Named(String name) {
	}

	record Refused(String reason) {
	}

	private record Period(LocalDate from, LocalDate to) {

		/** The two days as asked for, or nothing where they are not a period. */
		static Optional<Period> of(String from, String to) {
			try {
				Period asked = new Period(LocalDate.parse(from), LocalDate.parse(to));

				return asked.days() < 1 || asked.days() > LONGEST ? Optional.empty() : Optional.of(asked);
			}
			catch (DateTimeParseException notADay) {
				return Optional.empty();
			}
		}

		long days() {
			return ChronoUnit.DAYS.between(from, to) + 1;
		}

		/** This one, or as many days that end with the last one that is over. */
		Period whole(LocalDate today) {
			return to.isBefore(today) ? this : new Period(today.minusDays(days()), today.minusDays(1));
		}

		/** As many days, right before this one. */
		Period before() {
			return new Period(from.minusDays(days()), from.minusDays(1));
		}
	}

	/**
	 * @param from the first day, and {@code to} the last, both counted; both have to be said, and an empty word is what
	 *             a missing one is read as, so it is refused by name like any other that is not a day
	 */
	@GetMapping("/api/visits")
	@OnlyTheSuperadmin
	ResponseEntity<Object> visits(@RequestParam(name = "from", defaultValue = "") String from,
			@RequestParam(name = "to", defaultValue = "") String to) {
		return Period.of(from, to)
				.<ResponseEntity<Object>>map(asked -> ResponseEntity.ok(answer(asked)))
				.orElseGet(() -> refused(THE_PERIOD_IS_NOT_ONE));
	}

	private Visits answer(Period asked) {
		LocalDate today = LocalDate.ofInstant(clock.instant(), SeasonClock.ZONE);
		/* `min` over nothing is a row holding NULL, which `single` refuses and `list` keeps. */
		LocalDate since = db.sql("select min(day) from visit_day").query(LocalDate.class).list().getFirst();
		Totals totals = totals(asked);
		Kind signedOut = kind(asked, false);
		List<Day> days = since == null ? List.of() : days(asked, since, today);

		return new Visits(counting, since, asked.from(), asked.to(), visits(new Period(today, today)), totals,
				compared(asked.whole(today), since),
				kind(asked, true), signedOut, days, posts(asked), pages(asked), sources(asked),
				count("select coalesce(sum(registrations), 0) from visit_registration_day" + IN_THE_PERIOD
						+ " and source in ('reopened', 'unknown')", asked),
				new Registration(signedOut.visits(),
						count("select coalesce(sum(opened_registration), 0) from visit_day" + IN_THE_PERIOD + COUNTED
								+ " and not signed_in", asked),
						totals.registrations()),
				Stream.of(DayOfWeek.values())
						.map(one -> (int) days.stream()
								.filter(day -> day.day().getDayOfWeek() == one && day.day().isAfter(since) && day.day().isBefore(today))
								.count())
						.toList(),
				hours(asked, since, today));
	}

	/** Nothing where the period before holds the day the counting was switched on or one before it. */
	private Compared compared(Period whole, LocalDate since) {
		return since == null || !whole.before().from().isAfter(since) ? null
				: new Compared((int) whole.days(), visits(whole), visits(whole.before()));
	}

	private int visits(Period asked) {
		return count("select coalesce(sum(visits), 0) from visit_day" + IN_THE_PERIOD + COUNTED, asked);
	}

	private Totals totals(Period asked) {
		return db.sql("""
				select coalesce(sum(visits) filter (where source <> 'reopened'), 0) as visits,
				       (select coalesce(sum(opened), 0) from visit_page_day where day between :from and :to) as opened,
				       coalesce(sum(visits) filter (where source <> 'reopened' and on_phone), 0) as on_phone,
				       coalesce(sum(visits - went_on) filter (where source <> 'reopened'), 0) as one_page,
				       (select coalesce(sum(registrations), 0) from visit_registration_day
				         where day between :from and :to) as registrations,
				       (select coalesce(sum(registrations), 0) from visit_registration_day
				         where day between :from and :to and source <> 'unknown') as registrations_from_a_known_visit,
				       coalesce(sum(visits) filter (where source = 'reopened'), 0) as reopened
				  from visit_day
				 where day between :from and :to
				""").param("from", asked.from()).param("to", asked.to()).query(Totals.class).single();
	}

	private Kind kind(Period asked, boolean signedIn) {
		return db.sql("""
				select coalesce(sum(visits), 0) as visits,
				       (select coalesce(sum(opened), 0) from visit_page_day
				         where day between :from and :to and signed_in = :in) as opened,
				       coalesce(sum(visits - went_on), 0) as one_page
				  from visit_day
				 where day between :from and :to and source <> 'reopened' and signed_in = :in
				""").param("from", asked.from()).param("to", asked.to()).param("in", signedIn).query(Kind.class).single();
	}

	/** Every day that was counted, the ones nobody came on included, and none from before the counting or after today. */
	private List<Day> days(Period asked, LocalDate since, LocalDate today) {
		return db.sql("""
				select one::date as day,
				       coalesce(v.visits, 0) as visits, coalesce(v.facebook, 0) as facebook,
				       coalesce(v.visits_in, 0) as visits_in, coalesce(p.opened_in, 0) as opened_in,
				       coalesce(v.visits_out, 0) as visits_out, coalesce(p.opened_out, 0) as opened_out
				  from generate_series(greatest(:from::date, :since::date), least(:to::date, :today::date), interval '1 day') one
				  left join (select day, sum(visits) as visits,
				                    sum(visits) filter (where source = 'facebook') as facebook,
				                    sum(visits) filter (where signed_in) as visits_in,
				                    sum(visits) filter (where not signed_in) as visits_out
				               from visit_day where source <> 'reopened' group by day) v on v.day = one::date
				  left join (select day, sum(opened) filter (where signed_in) as opened_in,
				                    sum(opened) filter (where not signed_in) as opened_out
				               from visit_page_day group by day) p on p.day = one::date
				 order by one
				""")
				.param("from", asked.from()).param("to", asked.to()).param("since", since).param("today", today)
				.query((row, at) -> new Day(row.getObject("day", LocalDate.class), row.getInt("visits"), row.getInt("facebook"),
						new OfADay(row.getInt("visits_in"), row.getInt("opened_in")),
						new OfADay(row.getInt("visits_out"), row.getInt("opened_out"))))
				.list();
	}

	/** The newest first. A mark that names no day ({@code 279999}) is no post: its visits stay in the numbers above. */
	private List<Post> posts(Period asked) {
		return db.sql("""
				select v.post, ('20' || left(v.post, 6))::date as day, n.name,
				       sum(v.visits) as visits, sum(v.registrations) as registrations
				  from visit_post_day v
				  left join visit_post_name n on n.post = v.post
				 where v.day between ? and ? and pg_input_is_valid('20' || left(v.post, 6), 'date')
				 group by v.post, n.name
				 order by v.post desc
				""").params(asked.from(), asked.to()).query(Post.class).list();
	}

	private List<Opened> pages(Period asked) {
		return db.sql("""
				select coalesce(p.page, v.page) as page, coalesce(p.opened, 0) as opened,
				       coalesce(v.started, 0) as started, coalesce(v.started_one_page, 0) as started_one_page,
				       coalesce(p.gone, 0) as "left"
				  from (select page, sum(opened) as opened, greatest(sum(opened - went_on), 0) as gone
				          from visit_page_day where day between :from and :to group by page) p
				  full join (select first_page as page, sum(visits) as started, sum(visits - went_on) as started_one_page
				               from visit_day where day between :from and :to and source <> 'reopened'
				              group by first_page) v on v.page = p.page
				 where coalesce(p.opened, 0) + coalesce(v.started, 0) > 0
				 order by opened desc, page
				""").param("from", asked.from()).param("to", asked.to()).query(Opened.class).list();
	}

	/** All four of them, always and in the order the list of sources has them. */
	private List<From> sources(Period asked) {
		return Stream.of(VisitSource.values())
				.filter(one -> one != VisitSource.REOPENED)
				.map(one -> db.sql("""
						select :source as source, coalesce(sum(visits), 0) as visits,
						       coalesce(sum(visits - went_on), 0) as one_page,
						       (select coalesce(sum(registrations), 0) from visit_registration_day
						         where day between :from and :to and source = :source) as registrations
						  from visit_day
						 where day between :from and :to and source = :source
						""")
						.param("source", one.code()).param("from", asked.from()).param("to", asked.to())
						.query(From.class).single())
				.toList();
	}

	/** Of whole days alone, as {@code daysOfTheWeek} counts them: the screen divides one by the other. */
	private List<Hour> hours(Period asked, LocalDate since, LocalDate today) {
		return db.sql("select extract(isodow from day)::int as weekday, hour, sum(visits) as visits from visit_hour"
						+ IN_THE_PERIOD + " and day > ? and day < ? group by weekday, hour having sum(visits) > 0 order by weekday, hour")
				.params(asked.from(), asked.to(), since, today).query(Hour.class).list();
	}

	private int count(String sql, Period asked) {
		return db.sql(sql).params(asked.from(), asked.to()).query(Integer.class).single();
	}

	/**
	 * What the administrator calls a post. No name takes the row away, and the screen says the day again.
	 *
	 * @param post its mark; one that nobody ever came by is answered as an address that does not stand
	 */
	@PutMapping("/api/visits/posts/{post}")
	@OnlyTheSuperadmin
	ResponseEntity<Object> name(@PathVariable String post, @RequestBody Named said) {
		if (!A_POST.matcher(post).matches()
				|| !db.sql("select exists (select from visit_post_day where post = ?)").param(post).query(Boolean.class).single()) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		String name = said.name() == null ? "" : said.name().strip();

		if (name.codePointCount(0, name.length()) > LONGEST_NAME) {
			return refused(THE_NAME_IS_TOO_LONG);
		}

		if (name.isEmpty()) {
			db.sql("delete from visit_post_name where post = ?").param(post).update();
		}
		else {
			db.sql("insert into visit_post_name (post, name) values (?, ?) on conflict (post) do update set name = excluded.name")
					.params(post, name).update();
		}

		return ResponseEntity.noContent().build();
	}

	private static ResponseEntity<Object> refused(String reason) {
		return ResponseEntity.badRequest().body(new Refused(reason));
	}
}
