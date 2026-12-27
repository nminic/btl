package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * {@code PUT /api/roster/{competitorId}/shirt}: THE ADMINISTRATION WRITES DOWN THAT A MEMBER WAS GIVEN THE
 * SHIRT OF A SEASON, OR TAKES THAT BACK (V140; owner, 27.12.2026: „Evidencija majica moze”).
 *
 * <p><b>Only a member of that season is given one</b>, asked in the statement that writes the row, so a season
 * cancelled a moment ago refuses it ({@link #NOT_A_MEMBER_OF_THE_SEASON}). Taking it back asks nothing about the
 * membership: a shirt entered by mistake comes off whatever became of the season.
 *
 * <p><b>THE FIRST WRITING STANDS.</b> Two administrators at one table press the same box, and the second is answered
 * with what the first wrote, the day and the name among it.
 *
 * <p>The member is told nothing and is served nothing of it. The right is the screen's ({@link RosterApi}): 401 to a
 * visitor, 404 without it (ADL A8), and 404 for a key that is no row of the screen.
 */
@RestController
class RosterShirtApi {

	/** He holds no membership of that season. */
	static final String NOT_A_MEMBER_OF_THE_SEASON = "notAMemberOfTheSeason";

	/** The request does not say which season, or whether the shirt was given. */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	private final JdbcClient db;

	private final TransactionTemplate inOneTransaction;

	private final MemberOfAccount memberOfAccount;

	private final Clock clock;

	RosterShirtApi(JdbcClient db, TransactionTemplate inOneTransaction, MemberOfAccount memberOfAccount, Clock clock) {
		this.db = db;
		this.inOneTransaction = inOneTransaction;
		this.memberOfAccount = memberOfAccount;
		this.clock = clock;
	}

	/**
	 * @param season the season whose shirt it is
	 * @param given  whether he has it
	 */
	record Asked(Integer season, Boolean given) {
	}

	/**
	 * One shirt that was given.
	 *
	 * @param size    the size he was given, which is not his size of today when he has changed it since
	 * @param givenOn the day, in the league's zone
	 * @param givenBy the name it was written down under, which outlives the account
	 */
	record Shirt(int season, String size, LocalDate givenOn, String givenBy) {
	}

	@PutMapping("/api/roster/{competitorId}/shirt")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> write(@PathVariable long competitorId, @RequestBody Asked asked,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		if (!RosterApi.onTheRoster(db, competitorId)) {
			return ResponseEntity.notFound().build();
		}

		if (asked.season() == null || asked.given() == null) {
			return ResponseEntity.badRequest().body(new MeWriteApi.Refused(THE_FORM_IS_NOT_COMPLETE));
		}

		int season = asked.season();

		if (!asked.given()) {
			db.sql("delete from shirt_given where competitor_id = ? and season = ?")
					.param(competitorId).param(season).update();

			return ResponseEntity.noContent().build();
		}

		inOneTransaction.executeWithoutResult(committing -> db
				.sql("insert into shirt_given (competitor_id, season, size, given_at, given_by, given_by_name)"
						+ " select c.id, m.season, c.shirt_size, ?, ?, ? from competitor c"
						+ " join membership m on m.competitor_id = c.id and m.season = ? where c.id = ?"
						+ " on conflict (competitor_id, season) do nothing")
				.params(OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC), asking.account(),
						memberOfAccount.nameOf(asking.account()), season, competitorId)
				.update());

		return shirts(db, competitorId).getOrDefault(competitorId, List.of()).stream()
				.filter(one -> one.season() == season).findFirst()
				.<ResponseEntity<?>>map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.status(HttpStatus.CONFLICT)
						.body(new MeWriteApi.Refused(NOT_A_MEMBER_OF_THE_SEASON)));
	}

	/**
	 * EVERY SHIRT GIVEN, by whose it is, the oldest season first: what the list of the screen carries and what this
	 * route answers with, read in one place.
	 *
	 * @param only one competitor, or null for everybody
	 */
	static Map<Long, List<Shirt>> shirts(JdbcClient db, Long only) {
		Map<Long, List<Shirt>> shirts = new HashMap<>();

		db.sql("select competitor_id, season, size, given_at, given_by_name from shirt_given"
						+ " where competitor_id = coalesce(cast(? as bigint), competitor_id) order by competitor_id, season")
				.param(only)
				.query((row, i) -> shirts.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new Shirt(row.getInt(2), row.getString(3),
								LocalDate.ofInstant(row.getTimestamp(4).toInstant(), SeasonClock.ZONE), row.getString(5))))
				.list();

		return shirts;
	}
}
