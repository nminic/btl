package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A CHANGE OF A LEAGUE CONFIRMED WHILE ITS SEASON IS FREEZING does not cost the pass: the freeze, which reads one
 * picture of the database, is refused by it the first time it names the league, and is run again at once over a new
 * picture. The change is played by a transaction of the case that does what {@code PUT /api/leagues/{id}} does to the
 * row: holds it whole, then writes it without touching its address or season.
 *
 * <p>Not transactional, as {@link ASeasonFreezesInItsOwnTransactionTest} is not, so the season is taken apart again
 * after each case.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ALeagueIsChangedAsItsSeasonFreezesTest {

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private BestOfficialSeason best;

	@Autowired
	private TransactionTemplate inOneTransaction;

	@Autowired
	private TheTablesOfASeason tables;

	private long league;

	@BeforeEach
	void aLeagueWithOneRace() {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values ('dogadjaj-pod-zamrzavanjem', 'Pod zamrzavanjem', date '2027-05-05', null,"
						+ " 'Kraljevo', (select id from country where code = 'RS'), 'race', false, '', '')")
				.update();
		long race = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m) values ((select id from btl_event where slug ="
						+ " 'dogadjaj-pod-zamrzavanjem'), 'Deset', false, date '2027-05-05', 'length', 0, 10, 0, 0)"
						+ " returning id")
				.query(Long.class).single();
		league = db.sql("insert into league (slug, name, season, rules, prizes) values ('liga-pod-zamrzavanjem',"
				+ " 'Liga', 2027, '', '') returning id").query(Long.class).single();
		db.sql("insert into league_race (league_id, race_id, season) values (?, ?, 2027)")
				.params(league, race).update();
	}

	@AfterEach
	void theSeasonAndTheLeagueAreTakenApartAgain() {
		inOneTransaction.executeWithoutResult(any -> {
			for (String table : List.of("season_award", "season_board", "season_pair", "season_league_standing",
					"season_league_column", "season_team", "season_competitor", "season_points_at_freeze",
					"season_frozen")) {
				db.sql("delete from " + table + " where season = 2027").update();
			}

			db.sql("delete from league where slug = 'liga-pod-zamrzavanjem'").update();
			db.sql("delete from btl_event where slug = 'dogadjaj-pod-zamrzavanjem'").update();
		});
	}

	@Test
	void theSeasonIsFrozenByTheSamePassThatMetTheChange() throws Exception {
		ExecutorService freezing = Executors.newSingleThreadExecutor();

		try {
			Future<?> pass;

			try (AHeldTransaction changing = new AHeldTransaction(pool)) {
				changing.db().sql("select id from league where id = ? for update").param(league)
						.query(Long.class).single();
				changing.db().sql("update league set name = 'Novo ime' where id = ?").param(league).update();
				pass = freezing.submit(() -> freezeWith(season -> {
				}));
				changing.untilBehind(1, List.of(pass));
				changing.commit();
			}

			pass.get(30, TimeUnit.SECONDS);
		} finally {
			freezing.shutdownNow();
		}

		assertThat(rows("season_frozen")).isOne();
		assertThat(rows("season_league_column")).isOne();
	}

	/** Once more and no further: what is refused twice is thrown, and the next run of the job tries it. */
	@Test
	void aPassRefusedTwiceThrowsAndLeavesTheSeasonUnfrozen() {
		AtomicInteger asked = new AtomicInteger();

		assertThatThrownBy(() -> freezeWith(season -> {
			throw new CannotAcquireLockException("refused " + asked.incrementAndGet());
		})).hasMessage("refused 2");

		assertThat(rows("season_frozen")).isZero();
		assertThat(rows("season_league_column")).isZero();
	}

	private long rows(String table) {
		return db.sql("select count(*) from " + table + " where season = 2027").query(Long.class).single();
	}

	private void freezeWith(WhatFollowsTheFreeze follower) {
		Instant at = LocalDateTime.of(2028, 1, 1, 16, 0).atZone(SeasonClock.ZONE).toInstant();

		new ASeasonFreezes(db, Clock.fixed(at, ZoneOffset.UTC), inOneTransaction, best, tables,
				new ObjectProvider<>() {
					@Override
					public Stream<WhatFollowsTheFreeze> orderedStream() {
						return Stream.of(follower);
					}
				}).freeze();
	}
}
