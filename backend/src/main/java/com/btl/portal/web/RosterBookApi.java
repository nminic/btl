package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * THE TWO WINDOWS OF THE COLUMN „PREPORUKE” ON THE SCREEN „TAKMIČARI”: whom a competitor brought in, and the history of
 * his balance (owner, 19.12.2026, PDL „Ekran „Takmičari” u administraciji”, tačka 9: „Prozori u konačnoj izradi nose …
 * preporuke i istoriju balansa”; phase 5b of the plan). Both only READ: „Pravila preporuka i balansa se ne menjaju; ovo
 * je samo pregled” (the plan), and the book was promised to the administration on 13.08.2026: „Potrebno je napraviti
 * knjigu promene balansa koja je vidljiva po profilu ako si ulogovan kao administrator ili moderator sa određenim
 * pravima.”
 *
 * <p><b>Keyed by the competitor and not by the number</b>, as {@code POST /api/roster/{competitorId}/letter} is: a
 * registration with no number may have brought people in and may hold a balance („panel preporuke ostaje vidljiv
 * neplaćenom”, owner, 16.10.2026). A key that is not a row of the screen ({@link RosterApi#ON_THE_ROSTER}) is answered
 * as an address that is not there.
 *
 * <p><b>The rights are the column's</b>: the referrals and the balance are served on the row to whoever holds the right
 * over the members or over the payments ({@code RosterApi.Rights#money}), and the windows of that column are no wider.
 * A visitor is answered 401 by the chain and a reader without either right 404 (ADL A8).
 *
 * <p><b>Nothing here adds up a balance of its own.</b> „Balans danas” is {@link BalanceBook#of}, the number the column
 * shows, and „Balans posle” of each line is summed by the database in the money of that line, oldest first, so the
 * newest line in his money of today ends on that same number („Poslednji zbir mora da bude isti broj koji stoji u
 * koloni; … prozor ne sabira ništa sam”, the draft of phase 5).
 */
@RestController
class RosterBookApi {

	private final JdbcClient db;

	private final BalanceBook book;

	private final CurrencyOfMember currencyOf;

	RosterBookApi(JdbcClient db, BalanceBook book, CurrencyOfMember currencyOf) {
		this.db = db;
		this.book = book;
		this.currencyOf = currencyOf;
	}

	/**
	 * One member he brought in.
	 *
	 * @param seasons        every season he holds, oldest first: the window says „član 2027” or „nije član 2027” of the
	 *                       season chosen above the table, as the column Članstvo does
	 * @param reward         what the referrer was credited for him, from the book, in {@code rewardCurrency}; absent where
	 *                       no line of a reward names him
	 */
	record Brought(long competitorId, @JsonInclude(JsonInclude.Include.NON_NULL) String memberNumber,
			String firstName, String lastName, List<Integer> seasons,
			@JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal reward,
			@JsonInclude(JsonInclude.Include.NON_NULL) String rewardCurrency) {
	}

	/**
	 * @param brought             every member he brought in who ever held a membership ({@link TheMembersHeBroughtIn}),
	 *                            which is the number beside his row
	 * @param rewardsOfTheDeleted how many rewards of his book name a member who has since been deleted: „Jedna nagrada je
	 *                            od člana koji je u međuvremenu obrisan. On se ovde više ne navodi, a nagrada ostaje u
	 *                            istoriji balansa.” (the draft)
	 * @param balance             his balance today, {@link BalanceBook#of}
	 */
	record Referrals(List<Brought> brought, int rewardsOfTheDeleted, Balance.Money balance) {
	}

	/**
	 * One line of his book, as it was written.
	 *
	 * @param on       the day it was written, in the league's zone
	 * @param reason   the word of {@code balance_entry.reason}
	 * @param season   the season it names, where its reason names one
	 * @param amount   with its sign, in {@code currency}
	 * @param after    his balance in {@code currency} once this line was written, summed by the database from the oldest
	 * @param recordedBy the name it was written under, which outlives the account (V38)
	 * @param referred the member a reward is for, absent on every other reason and on a reward whose member was deleted
	 */
	record Line(LocalDate on, String reason, @JsonInclude(JsonInclude.Include.NON_NULL) Integer season,
			BigDecimal amount, String currency, BigDecimal after, String recordedBy,
			@JsonInclude(JsonInclude.Include.NON_NULL) Named referred) {
	}

	/** A member a line names. */
	record Named(String firstName, String lastName, @JsonInclude(JsonInclude.Include.NON_NULL) String memberNumber) {
	}

	/**
	 * @param lines   every line of his book, the newest first: „istorija balansa je najnovije prvo, sa kolonom „Balans
	 *                posle”” (owner, 21.12.2026, N4)
	 * @param balance his balance today, {@link BalanceBook#of}
	 */
	record Book(List<Line> lines, Balance.Money balance) {
	}

	@GetMapping("/api/roster/{competitorId}/referrals")
	@RightIsNeeded({CompetitorApi.OVER_THE_MEMBERS, RosterApi.PAYMENTS})
	ResponseEntity<Referrals> referrals(@PathVariable long competitorId) {
		if (!onTheRoster(competitorId)) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		Map<Long, List<Integer>> seasons = new HashMap<>();

		db.sql("select m.competitor_id, m.season from membership m join competitor " + TheMembersHeBroughtIn.BROUGHT
						+ " on " + TheMembersHeBroughtIn.BROUGHT + ".id = m.competitor_id"
						+ " where " + TheMembersHeBroughtIn.BROUGHT + ".referred_by = ? order by m.season")
				.param(competitorId)
				.query((row, i) -> seasons.computeIfAbsent(row.getLong(1), any -> new ArrayList<>()).add(row.getInt(2)))
				.list();

		/* THE SAME WORDS THE NUMBER BESIDE HIS ROW IS COUNTED WITH, so the list is that number. The reward is the line of
		   his book naming the member, and only his: `balance_entry_one_a_referral` (V38) allows one per member. */
		List<Brought> brought = db.sql("select brought.id, brought.member_number, brought.first_name, brought.last_name,"
						+ " reward.amount, reward.currency"
						+ " from competitor " + TheMembersHeBroughtIn.BROUGHT
						+ " left join balance_entry reward on reward.referred_competitor_id = brought.id"
						+ "  and reward.competitor_id = brought.referred_by and reward.reason = 'referral'"
						+ " where brought.referred_by = ? and " + TheMembersHeBroughtIn.EVER_A_MEMBER
						+ " order by brought.member_number nulls last, brought.id")
				.param(competitorId)
				.query((row, i) -> new Brought(row.getLong(1), row.getString(2), row.getString(3), row.getString(4),
						List.copyOf(seasons.getOrDefault(row.getLong(1), List.of())), row.getBigDecimal(5),
						row.getString(6)))
				.list();

		int ofTheDeleted = db.sql("select cast(count(*) as integer) from balance_entry"
						+ " where competitor_id = ? and reason = 'referral' and referred_competitor_id is null")
				.param(competitorId)
				.query(Integer.class)
				.single();

		return ResponseEntity.ok(new Referrals(brought, ofTheDeleted, book.of(competitorId, currencyOf.of(competitorId))));
	}

	@GetMapping("/api/roster/{competitorId}/balance")
	@RightIsNeeded({CompetitorApi.OVER_THE_MEMBERS, RosterApi.PAYMENTS})
	ResponseEntity<Book> balance(@PathVariable long competitorId) {
		if (!onTheRoster(competitorId)) {
			return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
		}

		/* „BALANS POSLE” IS SUMMED IN THE MONEY OF EACH LINE, oldest first by the key the book gave it, which is the order
		   the lines were written in (`BookLine`): a change of country is two lines, the whole of one money out and the
		   restated amount into the other („knjiga čuva svaku valutu za sebe”, the draft), so the money he left ends on
		   nought and the money he moved to starts from what came in. */
		List<Line> lines = db.sql("select e.occurred_at, e.reason, e.season, e.amount, e.currency,"
						+ " sum(e.amount) over (partition by e.currency order by e.id) as balance_after,"
						+ " e.recorded_by_name, brought.first_name, brought.last_name, brought.member_number"
						+ " from balance_entry e"
						+ " left join competitor brought on brought.id = e.referred_competitor_id"
						+ " where e.competitor_id = ? order by e.id desc")
				.param(competitorId)
				.query((row, i) -> new Line(
						LocalDate.ofInstant(row.getTimestamp(1).toInstant(), SeasonClock.ZONE), row.getString(2),
						row.getObject(3, Integer.class), row.getBigDecimal(4), row.getString(5), row.getBigDecimal(6),
						row.getString(7),
						row.getString(8) == null ? null : new Named(row.getString(8), row.getString(9), row.getString(10))))
				.list();

		return ResponseEntity.ok(new Book(lines, book.of(competitorId, currencyOf.of(competitorId))));
	}

	private boolean onTheRoster(long competitorId) {
		return db.sql("select exists(select 1 from competitor c left join account a on a.competitor_id = c.id"
						+ " where c.id = ? and " + RosterApi.ON_THE_ROSTER + ")")
				.param(competitorId)
				.query(Boolean.class)
				.single();
	}
}
