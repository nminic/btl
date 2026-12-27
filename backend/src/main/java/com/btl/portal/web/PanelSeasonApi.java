package com.btl.portal.web;

import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.Month;
import java.time.YearMonth;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/**
 * THE BLOCK „SEZONA” OF THE PANEL OF THE ADMINISTRATION: how many of the competitors hold the season on sale and on
 * what, and how many registered and paid month by month.
 *
 * <p><b>Whose it is.</b> The panel, and every amount on it, is the administrator's alone (PDL, 27.12.2026, „Početni
 * panel administracije se pravi po nacrtu”), so this is closed by {@link OnlyTheSuperadmin}: a visitor is asked to sign
 * in, and everybody else, a moderator with every tick there is among them, is told there is nothing here.
 *
 * <p><b>The season is the one on sale</b> ({@link SeasonClock#seasonBeingPaidFor}), the season the list of the
 * competitors opens on and the season a payment recorded today is for.
 *
 * <p><b>The competitors are the ones on that list</b> ({@link RosterApi#ON_THE_ROSTER}), and the day each of them
 * registered is the day that list shows ({@link RosterApi#BEFORE_THE_DAY_WAS_KEPT} for an account older than the day
 * the portal kept), because every number here is a link into it.
 *
 * <p><b>The amounts are the fee for the membership</b> ({@code payment.amount}) of the payments recorded for that
 * season: neither the processing fee nor what arrived, and never a payment that still waits or was cancelled. The money
 * of a deleted member stays (V79), so it is counted here too, although nobody on the list carries it. One currency is
 * never added to another.
 */
@RestController
class PanelSeasonApi {

	/** „U poslednjih 30 dana”, today among them. */
	static final int THE_LAST_DAYS = 30;

	/**
	 * The month a season goes on sale in, the year before it, so the first month of the table. Written as the month alone:
	 * the day is {@link SeasonClock}'s and stays there, and {@code PanelSeasonApiTest} asks it whether the two still agree.
	 * The first sale, which opened in October of 2026, is in the row of everything before, as the accepted draft draws it
	 * („Do 31. oktobra”).
	 */
	static final Month A_SEASON_GOES_ON_SALE_IN = Month.NOVEMBER;

	private final JdbcClient db;

	private final Clock clock;

	private final TransactionTemplate atOneReading;

	/** Everything is counted at one reading, the shape {@link PriceEffectApi} has, so no two numbers of the block disagree. */
	PanelSeasonApi(JdbcClient db, Clock clock, TransactionTemplate transaction) {
		this.db = db;
		this.clock = clock;
		this.atOneReading = new TransactionTemplate(transaction.getTransactionManager());
		this.atOneReading.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
		this.atOneReading.setReadOnly(true);
	}

	/**
	 * @param season      the season on sale
	 * @param competitors everybody on the list of the competitors
	 * @param payment     how many of them hold the season on a payment
	 * @param feeExempt   how many hold it freed of the fee
	 * @param balance     how many hold it on their balance
	 * @param recent      the last {@link #THE_LAST_DAYS} days
	 * @param periods     the months from the one the season went on sale in, the newest first, and after them one row for
	 *                    everything before
	 */
	record Season(int season, int competitors, int payment, int feeExempt, int balance, Recent recent,
			List<Period> periods) {
	}

	/**
	 * @param from        the first of the days counted
	 * @param newcomers   the competitors who registered in them
	 * @param payments    the payments for the season recorded in them
	 */
	record Recent(LocalDate from, long newcomers, long payments) {
	}

	/**
	 * @param from      the first day, absent for the row of everything before the first month: the competitors with no day
	 *                  of registration (a number and no account) are in that row
	 * @param to        the last day
	 * @param money     the fees recorded, one sum for every currency there is
	 */
	record Period(@JsonInclude(JsonInclude.Include.NON_NULL) LocalDate from, LocalDate to, long newcomers,
			long payments, Map<Currency, BigDecimal> money) {
	}

	/** @param day the day he registered, null where he has no account and so no such day */
	private record Newcomer(LocalDate day) {
	}

	private record Paid(LocalDate day, Currency currency, BigDecimal amount) {
	}

	@GetMapping("/api/panel/season")
	@OnlyTheSuperadmin
	Season season() {
		return atOneReading.execute(reading -> read());
	}

	private Season read() {
		ZonedDateTime now = clock.instant().atZone(SeasonClock.ZONE);
		LocalDate today = now.toLocalDate();
		LocalDate recently = today.minusDays(THE_LAST_DAYS - 1);
		int season = SeasonClock.seasonBeingPaidFor(now);
		List<Newcomer> newcomers = newcomers();
		List<Paid> paid = paidFor(season);
		Map<String, Integer> held = heldBy(season);

		return new Season(season, newcomers.size(), held.getOrDefault("payment", 0), held.getOrDefault("feeExempt", 0),
				held.getOrDefault("balance", 0),
				new Recent(recently,
						newcomers.stream().filter(one -> one.day() != null && !one.day().isBefore(recently)).count(),
						paid.stream().filter(one -> !one.day().isBefore(recently)).count()),
				periods(YearMonth.of(season - 1, A_SEASON_GOES_ON_SALE_IN), YearMonth.from(today), newcomers, paid));
	}

	private static List<Period> periods(YearMonth first, YearMonth last, List<Newcomer> newcomers, List<Paid> paid) {
		List<Period> periods = new ArrayList<>();

		for (YearMonth month = last; !month.isBefore(first); month = month.minusMonths(1)) {
			YearMonth one = month;

			periods.add(period(month.atDay(1), month.atEndOfMonth(), day -> day != null && YearMonth.from(day).equals(one),
					newcomers, paid));
		}

		LocalDate dayOne = first.atDay(1);

		periods.add(period(null, dayOne.minusDays(1), day -> day == null || day.isBefore(dayOne), newcomers, paid));

		return periods;
	}

	private static Period period(LocalDate from, LocalDate to, Predicate<LocalDate> isIn, List<Newcomer> newcomers,
			List<Paid> paid) {
		List<Paid> his = paid.stream().filter(one -> isIn.test(one.day())).toList();
		Map<Currency, BigDecimal> money = new EnumMap<>(Currency.class);

		for (Currency currency : Currency.values()) {
			money.put(currency, his.stream().filter(one -> one.currency() == currency).map(Paid::amount)
					.reduce(BigDecimal.ZERO, BigDecimal::add));
		}

		return new Period(from, to, newcomers.stream().filter(one -> isIn.test(one.day())).count(), his.size(), money);
	}

	private List<Newcomer> newcomers() {
		return db.sql("select case when a.id is not null then"
						+ " coalesce((a.created_at at time zone :zone)::date, :before) end"
						+ " from competitor c left join account a on a.competitor_id = c.id"
						+ " where " + RosterApi.ON_THE_ROSTER)
				.param("zone", SeasonClock.ZONE.getId())
				.param("before", RosterApi.BEFORE_THE_DAY_WAS_KEPT)
				.query((row, i) -> new Newcomer(row.getObject(1, LocalDate.class)))
				.list();
	}

	/** How many of the competitors on the list hold the season, by what they hold it on. */
	private Map<String, Integer> heldBy(int season) {
		Map<String, Integer> held = new HashMap<>();

		db.sql("select m.basis, count(*) from membership m"
						+ " join competitor c on c.id = m.competitor_id"
						+ " left join account a on a.competitor_id = c.id"
						+ " where m.season = :season and " + RosterApi.ON_THE_ROSTER
						+ " group by m.basis")
				.param("season", season)
				.query((row, i) -> held.put(row.getString(1), row.getInt(2)))
				.list();

		return held;
	}

	private List<Paid> paidFor(int season) {
		return db.sql("select (p.recorded_at at time zone :zone)::date, p.currency, p.amount from payment p"
						+ " where p.season = :season and p.state = 'recorded'")
				.param("zone", SeasonClock.ZONE.getId())
				.param("season", season)
				.query((row, i) -> new Paid(row.getObject(1, LocalDate.class), Currency.valueOf(row.getString(2)),
						row.getBigDecimal(3)))
				.list();
	}
}
