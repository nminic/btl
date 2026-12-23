package com.btl.portal.web;

import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.season.SeasonClock;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/**
 * THE PRICE LIST AS THE ADMINISTRATION READS IT: what is sold today, what starts next, what is locked, whose amount a
 * change of each row would move, and what was changed before.
 *
 * <p><b>{@link PricingApi} is the list a visitor reads and stays as it is.</b> This one needs {@code entity:pricing},
 * because it counts members who have not paid.
 *
 * <p><b>NUMBERS AND NEVER NAMES.</b> Who owes is a fact about money and belongs to whoever holds the right over the
 * members or over the payments (owner, 28.07.2026 and 19.12.2026: „Članstvo i uplate menja svako ko ima pravo nad
 * Članovima ili pravo nad Uplatama”); no decision gives it to the right over the price list, so it is not served here.
 *
 * <p><b>THE BILLS ARE {@link MembershipInvoice}'S.</b> Nothing here works out an amount or picks a row for a member; it
 * counts what that class says his own screen would show him.
 *
 * <p><b>ONE ADDRESS FOR THE WHOLE LIST, asked again by the window of one row.</b> Which row a member is on is known only
 * once he is billed, so counting for one row costs what counting for seven does.
 *
 * <p><b>IT IS A SNAPSHOT AND SAYS OF WHEN</b> ({@link Standing#countedAt}): read in one REPEATABLE READ transaction, so
 * the counts agree with each other, and a balance that moves a second later is in the next answer. It writes nothing.
 *
 * <p><b>A PRICE MAY MOVE WHILE THE SEASON IS SOLD</b> (the plan accepted by the owner on 23.12.2026), and the screen asks
 * for a box „Razumem” then. Which rows it asks it on is {@link PriceRow#inSaleNow}, and the numbers to say beside it are
 * the counts. The server does not ask for the box.
 */
@RestController
class PriceEffectApi {

	private final JdbcClient db;

	private final Clock clock;

	private final PriceRows priceRows;

	private final MembershipInvoice invoice;

	private final PriceChanges changes;

	private final TransactionTemplate atOneReading;

	PriceEffectApi(JdbcClient db, Clock clock, PriceRows priceRows, MembershipInvoice invoice, PriceChanges changes,
			TransactionTemplate transaction) {
		this.db = db;
		this.clock = clock;
		this.priceRows = priceRows;
		this.invoice = invoice;
		this.changes = changes;
		this.atOneReading = new TransactionTemplate(transaction.getTransactionManager());
		this.atOneReading.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
		this.atOneReading.setReadOnly(true);
	}

	/**
	 * @param countedAt    the moment everything below was counted at
	 * @param seasonOnSale the season a member pays for at that moment
	 * @param nextPeriod   the period that begins after the one in force
	 * @param rows         all seven, in the order of the list
	 */
	record Standing(Instant countedAt, int seasonOnSale, NextPeriod nextPeriod, List<PriceRow> rows) {
	}

	record NextPeriod(String key, LocalDate startsOn) {
	}

	/**
	 * One row. The first eight fields are the ones {@link PricingApi.Price} serves, under the same names.
	 *
	 * @param inSaleNow       whether somebody paying today may be asked for this amount: the period the list is read on
	 *                        today, and the junior level and the fee all year. Never the referral, which nobody pays
	 * @param startsOn        the first day it will be in sale, on a period that is not; null on every other row
	 * @param startsForSeason the season on sale on that day, null with it
	 * @param locked          whether {@code PUT} refuses it now; true only of the referral
	 * @param lockMovesOn     the day that changes, from midnight in Belgrade: it opens where the row is locked and shuts
	 *                        where it is not. Null on every row but the referral, which is the only one that locks
	 * @param alsoMovesSeason the season on sale, on a referral that may be set now: there is one amount and no season on
	 *                        it, so a change meant for the next season moves this one too. Null on every other row
	 * @param inDinars        whom a change of the dinar amount would reach
	 * @param inEuro          whom a change of the euro amount would reach
	 * @param recorded        what is already written down off this row and stays as it is: the recorded payments of any
	 *                        season on it; on the fee the recorded payments that carried one; on the referral the rewards
	 *                        in the book
	 * @param lastChange      the last change made on the portal, null where nobody has made one since V130
	 */
	record PriceRow(String key, String label, String kind, String from, String to, BigDecimal eur, BigDecimal rsd,
			Boolean ranking, boolean inSaleNow, LocalDate startsOn, Integer startsForSeason, boolean locked,
			LocalDate lockMovesOn, Integer alsoMovesSeason, Members inDinars, Members inEuro, int recorded,
			PriceChanges.Change lastChange) {
	}

	/**
	 * The members a row bills now, in one money, none of whom holds the season on sale.
	 *
	 * @param owing             are asked for a transfer, and would be asked for a different one after a change
	 * @param codePrepared      those of them a code was prepared for before (their screen or a letter). Not „saw this
	 *                          amount”: that is kept nowhere
	 * @param nothingToTransfer are asked for none, because their balance covers the amount or the row is free; a higher
	 *                          price may ask them for one
	 */
	record Members(int owing, int codePrepared, int nothingToTransfer) {
	}

	@GetMapping("/api/pricing/standing")
	@RightIsNeeded("entity:pricing")
	Standing standing() {
		return atOneReading.execute(reading -> read());
	}

	/** Every change of one row, the newest first; empty where nobody has changed it, 404 where there is no such row. */
	@GetMapping("/api/pricing/{key}/changes")
	@RightIsNeeded("entity:pricing")
	ResponseEntity<List<PriceChanges.Change>> changesOf(@PathVariable String key) {
		return priceRows.all().stream().anyMatch(row -> row.key().equals(key))
				? ResponseEntity.ok(changes.of(key)) : ResponseEntity.notFound().build();
	}

	private Standing read() {
		ZonedDateTime now = clock.instant().atZone(SeasonClock.ZONE);
		LocalDate today = now.toLocalDate();
		List<MembershipPrice.Row> list = priceRows.all();
		List<MembershipInvoice.Unpaid> unpaid = invoice.ofEverybodyWhoHasNotPaid(now);
		String inSale = periodOn(list, today);
		int seasonOnSale = SeasonClock.seasonBeingPaidFor(now);
		Map<String, PriceChanges.Change> last = changes.lastOfEach();

		List<PriceRow> rows = db.sql("select r.key, r.label, r.kind, r.day_from, r.day_to, r.eur, r.rsd, r.ranking,"
						+ " case r.kind"
						+ "  when 'referral' then (select count(*) from balance_entry e where e.reason = 'referral')"
						+ "  when 'fee' then (select count(*) from payment p where p.state = 'recorded' and p.fee > 0)"
						+ "  else (select count(*) from payment p where p.state = 'recorded' and p.price_row_id = r.id) end"
						+ " from price_row r order by r.sort_order")
				.query((row, i) -> {
					String key = row.getString(1);
					String kind = row.getString(3);
					boolean aPeriod = row.getString(4) != null;
					boolean theFee = PricingWriteApi.A_FEE.equals(kind);
					boolean theReferral = PricingWriteApi.A_REFERRAL.equals(kind);
					boolean locked = theReferral && !SeasonClock.referralMayBeSet(now);
					LocalDate startsOn = aPeriod && !key.equals(inSale)
							? firstDayAfter(today, day -> periodOn(list, day).equals(key)) : null;
					/* THE FEE IS ON EVERY TRANSFER FROM ABROAD, whichever row the membership itself is on. */
					List<MembershipInvoice.Unpaid> billed = unpaid.stream()
							.filter(one -> theFee ? moneyOf(one).isEuro() : one.priceKey().equals(key)).toList();

					return new PriceRow(key, row.getString(2), kind, row.getString(4), row.getString(5),
							row.getBigDecimal(6), row.getBigDecimal(7), row.getObject(8, Boolean.class),
							aPeriod ? key.equals(inSale) : !theReferral,
							startsOn, startsOn == null ? null : SeasonClock.seasonBeingPaidFor(startOf(startsOn)),
							locked,
							theReferral ? firstDayAfter(today, day -> SeasonClock.referralMayBeSet(startOf(day)) == locked)
									: null,
							theReferral && !locked ? seasonOnSale : null,
							counted(billed, Currency.RSD), counted(billed, Currency.EUR), row.getInt(9), last.get(key));
				})
				.list();

		NextPeriod next = rows.stream().filter(row -> row.startsOn() != null)
				.min(Comparator.comparing(PriceRow::startsOn))
				.map(row -> new NextPeriod(row.key(), row.startsOn()))
				.orElseThrow();

		return new Standing(now.toInstant(), seasonOnSale, next, rows);
	}

	/** The key of the period a member billed on that day is billed by, the first sale of 2026 included. */
	private static String periodOn(List<MembershipPrice.Row> list, LocalDate day) {
		return MembershipPrice.periodFor(list, SeasonClock.dayThePriceListIsReadOn(day)).key();
	}

	/** The first day after today it is true of. The list repeats every year, so a year holds one for every row. */
	private static LocalDate firstDayAfter(LocalDate today, Predicate<LocalDate> isTrue) {
		return today.plusDays(1).datesUntil(today.plusYears(1).plusDays(2)).filter(isTrue).findFirst().orElseThrow();
	}

	private static ZonedDateTime startOf(LocalDate day) {
		return day.atStartOfDay(SeasonClock.ZONE);
	}

	private static Currency moneyOf(MembershipInvoice.Unpaid one) {
		return one.slip().toTransfer().currency();
	}

	private static Members counted(List<MembershipInvoice.Unpaid> billed, Currency in) {
		List<MembershipInvoice.Unpaid> inIt = billed.stream().filter(one -> moneyOf(one) == in).toList();
		List<MembershipInvoice.Unpaid> owing = inIt.stream().filter(one -> !one.slip().toTransfer().isNothing()).toList();

		return new Members(owing.size(), (int) owing.stream().filter(MembershipInvoice.Unpaid::aCodeIsPrepared).count(),
				inIt.size() - owing.size());
	}
}
