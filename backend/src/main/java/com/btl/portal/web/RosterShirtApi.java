package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * THE SHIRT OF A SEASON: THE ADMINISTRATION ORDERS IT FROM THE MAKER, AND LATER GIVES IT TO THE MEMBER (V159; owner,
 * 27.12.2026: „Evidencija majica moze”, and 28.12.2026: „dva checkboxa, prvi da govori da li je majica naručena, a drugi
 * da li je predata”).
 *
 * <ul>
 * <li>{@code PUT /api/roster/{competitorId}/shirt}, one box of one member: {@code {season, ordered}} or
 * {@code {season, given}}.</li>
 * <li>{@code POST /api/roster/shirts/order}, everybody the window „Majice” counted, at once, and
 * {@code POST /api/roster/shirts/order/undo}, that one press taken back.</li>
 * </ul>
 *
 * <p><b>Only a member of that season has one</b>, asked in the statement that writes the row, so a season cancelled a
 * moment ago refuses it ({@link #NOT_A_MEMBER_OF_THE_SEASON}). Taking a box back asks nothing about the membership.
 *
 * <p><b>THE FIRST WRITING STANDS.</b> Two administrators at one table press the same box, and the second is answered
 * with what the first wrote, the day and the name among it.
 *
 * <p><b>A SHIRT THAT IS GIVEN IS ORDERED</b>: giving one nobody ordered orders it by the same press, and taking that
 * press back takes both. A given one cannot be made not ordered ({@link #THE_SHIRT_IS_GIVEN}).
 *
 * <p>The member is told nothing and is served nothing of it. The right is the screen's ({@link RosterApi}): 401 to a
 * visitor, 404 without it (ADL A8), and 404 for a key that is no row of the screen.
 */
@RestController
class RosterShirtApi {

	/** He holds no membership of that season. */
	static final String NOT_A_MEMBER_OF_THE_SEASON = "notAMemberOfTheSeason";

	/** The request does not say which season, or not exactly one of the two boxes, or whom the order is for. */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** He has the shirt, so it was ordered. */
	static final String THE_SHIRT_IS_GIVEN = "theShirtIsGiven";

	/** Somebody of the order is no longer as he was counted: another size, no member any more, or ordered already. */
	static final String THE_COUNT_HAS_MOVED = "theCountHasMoved";

	private static final String THE_COLUMNS =
			"""
			insert into member_shirt (competitor_id, season, size, ordered_at, ordered_by, ordered_by_name""";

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
	 * ONE BOX: exactly one of the two is said.
	 *
	 * @param season  the season whose shirt it is
	 * @param ordered whether it is ordered
	 * @param given   whether he has it
	 */
	record Asked(Integer season, Boolean ordered, Boolean given) {
	}

	/** One member of an order, in the size he was counted in. */
	record Counted(Long competitorId, String size) {
	}

	/** @param shirts everybody the window counted, and nobody else is ordered for */
	record Order(Integer season, List<Counted> shirts) {
	}

	/** WHEN AN ORDER WAS WRITTEN DOWN, to the microsecond the table keeps, which is what tells its rows from every other. */
	record Written(OffsetDateTime at) {
	}

	/** @param at what {@link Written} answered that order with */
	record Undo(Integer season, OffsetDateTime at) {
	}

	/** @param shirts how many are not ordered any more, which is fewer than were when some were given since */
	record TakenBack(int shirts) {
	}

	/**
	 * One shirt of a season.
	 *
	 * @param size      the size that was ordered, which is not his size of today when he has changed it since
	 * @param orderedOn the day, in the league's zone
	 * @param orderedBy the name it was written down under, which outlives the account
	 * @param givenOn   the day he was given it, or nothing while he was not
	 */
	record Shirt(int season, String size, LocalDate orderedOn, String orderedBy,
			@JsonInclude(JsonInclude.Include.NON_NULL) LocalDate givenOn,
			@JsonInclude(JsonInclude.Include.NON_NULL) String givenBy) {
	}

	@PutMapping("/api/roster/{competitorId}/shirt")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> write(@PathVariable long competitorId, @RequestBody Asked asked,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {

		if (!RosterApi.onTheRoster(db, competitorId)) {
			return ResponseEntity.notFound().build();
		}

		if (asked.season() == null || (asked.ordered() == null) == (asked.given() == null)) {
			return refused(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		int season = asked.season();

		if (asked.ordered() == null) {
			return asked.given() ? give(competitorId, season, asking) : takeBack(competitorId, season);
		}

		return asked.ordered() ? order(competitorId, season, asking) : notOrdered(competitorId, season);
	}

	private ResponseEntity<?> order(long competitorId, int season, WhoIsAsking.Member asking) {
		inOneTransaction.executeWithoutResult(committing -> db
				.sql(THE_COLUMNS + ") select c.id, m.season, c.shirt_size, ?, ?, ? from competitor c"
						+ " join membership m on m.competitor_id = c.id and m.season = ? where c.id = ?"
						+ " on conflict (competitor_id, season) do nothing")
				.params(now(), asking.account(), memberOfAccount.nameOf(asking.account()), season, competitorId)
				.update());

		return whatStands(shirtOf(competitorId, season));
	}

	private ResponseEntity<?> give(long competitorId, int season, WhoIsAsking.Member asking) {
		OffsetDateTime at = now();
		String name = memberOfAccount.nameOf(asking.account());

		inOneTransaction.executeWithoutResult(committing -> db
				.sql(THE_COLUMNS + ", given_at, given_by, given_by_name)"
						+ " select c.id, m.season, c.shirt_size, ?, ?, ?, ?, ?, ? from competitor c"
						+ " join membership m on m.competitor_id = c.id and m.season = ? where c.id = ?"
						+ " on conflict (competitor_id, season) do update set given_at = excluded.given_at,"
						+ " given_by = excluded.given_by, given_by_name = excluded.given_by_name"
						+ " where member_shirt.given_at is null")
				.params(at, asking.account(), name, at, asking.account(), name, season, competitorId)
				.update());

		/* One ordered for him before his season was cancelled is not given to him now. */
		return whatStands(shirtOf(competitorId, season).filter(one -> one.givenOn() != null));
	}

	/** The giving goes, and the order stays unless it was made by that very press ({@code V159}). */
	private ResponseEntity<?> takeBack(long competitorId, int season) {
		inOneTransaction.executeWithoutResult(committing -> {
			db.sql("delete from member_shirt where competitor_id = ? and season = ? and given_at = ordered_at")
					.params(competitorId, season).update();
			db.sql("update member_shirt set given_at = null, given_by = null, given_by_name = null"
					+ " where competitor_id = ? and season = ?").params(competitorId, season).update();
		});

		return ResponseEntity.noContent().build();
	}

	private ResponseEntity<?> notOrdered(long competitorId, int season) {
		db.sql("delete from member_shirt where competitor_id = ? and season = ? and given_at is null")
				.params(competitorId, season).update();

		return shirtOf(competitorId, season).isPresent() ? refused(HttpStatus.CONFLICT, THE_SHIRT_IS_GIVEN)
				: ResponseEntity.noContent().build();
	}

	/**
	 * EVERYBODY THE WINDOW COUNTED, IN THE SIZE HE WAS COUNTED IN, OR NOBODY.
	 *
	 * <p>The numbers go to the maker before this is pressed, so what is written down has to be those numbers. Whoever
	 * joined since is not in the request and stays not ordered; whoever changed his size, stopped being a member or was
	 * ordered by somebody else makes the count another one, and then nothing is written ({@link #THE_COUNT_HAS_MOVED}).
	 *
	 * <p>The rows go in by the key, so two orders sent at once queue behind one another and neither holds what the other
	 * waits for: the second finds the first one's rows and is refused whole.
	 */
	@PostMapping("/api/roster/shirts/order")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> orderAll(@RequestBody Order order, @AuthenticationPrincipal WhoIsAsking.Member asking) {
		List<Counted> shirts = order.shirts();

		if (order.season() == null || shirts == null || shirts.isEmpty() || shirts.stream()
				.anyMatch(one -> one == null || one.competitorId() == null || one.size() == null)) {
			return refused(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		OffsetDateTime at = now();
		Boolean written = inOneTransaction.execute(committing -> {
			int rows = db.sql(THE_COLUMNS + ") select c.id, m.season, c.shirt_size, ?, ?, ?"
							+ " from unnest(cast(? as bigint[]), cast(? as text[])) as counted (id, size)"
							+ " join competitor c on c.id = counted.id and c.shirt_size = counted.size"
							+ " join membership m on m.competitor_id = c.id and m.season = ?"
							+ " order by c.id on conflict (competitor_id, season) do nothing")
					.params(at, asking.account(), memberOfAccount.nameOf(asking.account()),
							shirts.stream().map(Counted::competitorId).toArray(Long[]::new),
							shirts.stream().map(Counted::size).toArray(String[]::new), order.season())
					.update();

			if (rows != shirts.size()) {
				committing.setRollbackOnly();
			}

			return rows == shirts.size();
		});

		return Boolean.TRUE.equals(written) ? ResponseEntity.ok(new Written(at))
				: refused(HttpStatus.CONFLICT, THE_COUNT_HAS_MOVED);
	}

	/**
	 * ONE ORDER TAKEN BACK BY WHOEVER MADE IT: the rows that press wrote and no others. One given since stays, and so does
	 * one that was made not ordered and ordered again, which carries another moment.
	 */
	@PostMapping("/api/roster/shirts/order/undo")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> undo(@RequestBody Undo undo, @AuthenticationPrincipal WhoIsAsking.Member asking) {
		if (undo.season() == null || undo.at() == null) {
			return refused(HttpStatus.BAD_REQUEST, THE_FORM_IS_NOT_COMPLETE);
		}

		return ResponseEntity.ok(new TakenBack(db
				.sql("delete from member_shirt where season = ? and ordered_at = ? and ordered_by = ? and given_at is null")
				.params(undo.season(), undo.at(), asking.account()).update()));
	}

	private OffsetDateTime now() {
		return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

	private static ResponseEntity<?> refused(HttpStatus status, String reason) {
		return ResponseEntity.status(status).body(new MeWriteApi.Refused(reason));
	}

	/** What is written down of that season now, or that he is no member of it. */
	private static ResponseEntity<?> whatStands(Optional<Shirt> shirt) {
		return shirt.<ResponseEntity<?>>map(ResponseEntity::ok)
				.orElseGet(() -> refused(HttpStatus.CONFLICT, NOT_A_MEMBER_OF_THE_SEASON));
	}

	private Optional<Shirt> shirtOf(long competitorId, int season) {
		return shirts(db, competitorId).getOrDefault(competitorId, List.of()).stream()
				.filter(one -> one.season() == season).findFirst();
	}

	/**
	 * EVERY SHIRT ORDERED OR GIVEN, by whose it is, the oldest season first: what the list of the screen carries and what
	 * this route answers with, read in one place.
	 *
	 * @param only one competitor, or null for everybody
	 */
	static Map<Long, List<Shirt>> shirts(JdbcClient db, Long only) {
		Map<Long, List<Shirt>> shirts = new HashMap<>();

		db.sql("select competitor_id, season, size, ordered_at, ordered_by_name, given_at, given_by_name from member_shirt"
						+ " where competitor_id = coalesce(cast(? as bigint), competitor_id) order by competitor_id, season")
				.param(only)
				.query((row, i) -> shirts.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new Shirt(row.getInt(2), row.getString(3), day(row, 4), row.getString(5), day(row, 6),
								row.getString(7))))
				.list();

		return shirts;
	}

	private static LocalDate day(ResultSet row, int column) throws SQLException {
		Timestamp at = row.getTimestamp(column);

		return at == null ? null : LocalDate.ofInstant(at.toInstant(), SeasonClock.ZONE);
	}
}
