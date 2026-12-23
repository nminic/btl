package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * THE HISTORY OF THE PRICE LIST ({@code price_change}, V130): written by {@link PricingWriteApi} in the transaction that
 * moves the price, read by {@link PriceEffectApi}.
 *
 * <p><b>THE LAST CHANGE IS THE ONE WRITTEN LAST, by its number and not by its moment.</b> Two changes of one row are
 * written one after the other, because the row is held, so the number says their order even when the clock does not.
 *
 * <p><b>A price nobody has changed since V130 has no history</b>, and nothing is said in its place.
 */
@Component
class PriceChanges {

	private static final String A_CHANGE = "select r.key, c.changed_at, c.changed_by_name, c.label_before, c.eur_before,"
			+ " c.rsd_before, c.label_after, c.eur_after, c.rsd_after"
			+ " from price_change c join price_row r on r.id = c.price_row_id";

	private final JdbcClient db;

	PriceChanges(JdbcClient db) {
		this.db = db;
	}

	/**
	 * One change, with the whole row on both sides.
	 *
	 * @param changedBy the name of whoever changed it, as it was then; the account may be gone
	 */
	record Change(Instant changedAt, String changedBy, PricingWriteApi.Written before, PricingWriteApi.Written after) {
	}

	/** Written under the same lock as the price itself, so {@code before} is what this change wrote over. */
	void remember(PricingWriteApi.Written before, PricingWriteApi.Written after, long account, String name, Instant when) {
		db.sql("insert into price_change (price_row_id, changed_at, changed_by, changed_by_name, label_before, eur_before,"
						+ " rsd_before, label_after, eur_after, rsd_after) values ((select id from price_row where key = ?),"
						+ " ?, ?, ?, ?, ?, cast(? as numeric), ?, ?, cast(? as numeric))")
				.params(before.key(), OffsetDateTime.ofInstant(when, ZoneOffset.UTC), account, name, before.label(),
						before.eur(), before.rsd(), after.label(), after.eur(), after.rsd())
				.update();
	}

	/** Every change of one row, the newest first. */
	List<Change> of(String key) {
		return db.sql(A_CHANGE + " where r.key = ? order by c.id desc").param(key).query(PriceChanges::read).list();
	}

	/** The last change of every row that has one, by the key of the row. */
	Map<String, Change> lastOfEach() {
		return db.sql(A_CHANGE + " where c.id in (select max(id) from price_change group by price_row_id)")
				.query(PriceChanges::read).list().stream()
				.collect(Collectors.toMap(change -> change.after().key(), change -> change));
	}

	private static Change read(ResultSet row, int number) throws SQLException {
		String key = row.getString(1);

		return new Change(row.getObject(2, OffsetDateTime.class).toInstant(), row.getString(3),
				new PricingWriteApi.Written(key, row.getString(4), row.getBigDecimal(5), row.getBigDecimal(6)),
				new PricingWriteApi.Written(key, row.getString(7), row.getBigDecimal(8), row.getBigDecimal(9)));
	}
}
