package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.balance.BookLine;
import com.btl.portal.domain.balance.ReversingAMembership;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.membership.WhatAMembershipChangeSays;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * THE ONLY THING THAT READS OR WRITES THE BOOK OF BALANCE, so that the total on a screen and the
 * total a route spends cannot be two totals.
 *
 * <p>ADL, {@code Virtuelni balans}: „saldo koji se uvek izvodi iz knjige, nikad ne upisuje direktno."
 * That sentence is only true if there is one place the deriving happens, and this is it. Nothing else
 * in the portal names {@code balance_entry}.
 *
 * <p><b>WHY THIS IS A CLASS AND NOT A QUERY IN EACH CALLER.</b> Many doors need the book: what a
 * member owes ({@link MembershipInvoice}, for {@link MyMembershipApi}), his activation out of it
 * ({@link MyMembershipWriteApi}), a payment booked ({@link BookingAPayment}, which spends the payer's
 * balance, credits him a surplus and earns the referrer's), a season granted without a fee
 * ({@link GrantingASeason}), the screen that shows a balance beside a row ({@link RosterApi}, which only
 * READS), the member editing his own record ({@link MeWriteApi}, which
 * translates the whole book when he changes country), and since 19.10.2026 the member's row cancelling
 * a season or changing its basis ({@link MemberMembershipApi}, which reverses what the season held).
 * Who they are is the compiler's to say and this list is an aid, not a count. The same reasoning
 * {@link MemberOfAccount} is written with: one lookup asked in one place beats the identical
 * {@code select} in every controller, free to drift the day one is edited.
 *
 * <p><b>AND SINCE V42 EVERY LINE IS ONE AMOUNT IN ONE CURRENCY, WHICH CHANGES WHAT „THE BALANCE"
 * MEANS AND THEREFORE EVERY SIGNATURE HERE.</b> The owner, 27.09.2026 (PDL, section 25): „balans je
 * uvek u valuti zavisno od drzave ... Nema ni potrebe da cuva par, nego moze da cuva samo iznos i
 * valutu, to je bolje." So the balance is no longer „the sum of the table" but <b>the sum of his lines
 * in the currency he is billed in today</b>, and every method that reads or writes one has to be told
 * which currency that is. It is a parameter rather than something this class looks up, on purpose: the
 * caller has already read it ({@link CurrencyOfMember}, or the country it already has in hand), and a
 * second lookup here would be a second home for the one fact the whole change turns on.
 *
 * <p><b>THE FILTER BY CURRENCY IS LOAD-BEARING AND NOT BELT-AND-BRACES, which is worth saying because
 * a correct conversion makes it look redundant.</b> {@link #translated} takes the whole old balance
 * OUT of the old currency and puts the restated amount IN to the new one, so a member's lines in a
 * currency he has left sum to exactly nought and an unfiltered sum would come out right anyway. That
 * is precisely the trap: the two readings agree while the conversion is correct and part company the
 * moment it is not, which is the one moment anybody needs them to disagree. The case that proves the
 * filter is doing work therefore writes the credit WITHOUT the debit and requires the balance to
 * ignore what is left in the old money.
 *
 * <p><b>AND IT IS WHERE THE SIGN LIVES.</b> {@link Balance.Money} is money somebody HAS and is never
 * negative; the book records a movement and a spend moves down. Rather than letting five callers each
 * remember to put the minus in, they hand over what was earned or spent and this class turns it into a
 * line. The four sign constraints of V42 then refuse anything this class gets wrong, which is the
 * point of writing the sign into the schema as well as here.
 */
@Component
class BalanceBook {

	/**
	 * {@code price_row.key} of the row that says what one brought in member is worth (V4: five euro,
	 * six hundred dinars). The key is a literal here for the same reason V38's backfill writes it as
	 * one: it is the NAME of a row in a codebook, and a codebook key is exactly the kind of thing that
	 * is written down rather than derived.
	 */
	private static final String REFERRAL = "referral";

	private final JdbcClient db;

	private final Clock clock;

	private final PriceRows priceRows;

	private final CurrencyOfMember currencyOfMember;

	BalanceBook(JdbcClient db, Clock clock, PriceRows priceRows, CurrencyOfMember currencyOfMember) {
		this.db = db;
		this.clock = clock;
		this.priceRows = priceRows;
		this.currencyOfMember = currencyOfMember;
	}

	/**
	 * WHAT THE BOOK ADDS UP TO FOR ONE MEMBER, in the money he is billed in.
	 *
	 * <p>{@code coalesce}, because a member who has brought in nobody has no rows at all and
	 * {@code sum} over no rows is null rather than zero. That is the ordinary case - most members have
	 * an empty book - so it is answered here rather than left to each caller.
	 *
	 * @param currency his, from {@link CurrencyOfMember}; lines in any other money are not his balance
	 */
	Balance.Money of(long competitorId, Currency currency) {
		return new Balance.Money(db.sql("select coalesce(sum(amount), 0) from balance_entry"
						+ " where competitor_id = ? and currency = ?")
				.params(competitorId, currency.name())
				.query(BigDecimal.class)
				.single(), currency);
	}

	/**
	 * THE SAME SUM FOR A WHOLE LIST OF MEMBERS AT ONCE, for the one caller that draws a balance beside
	 * every row of a screen.
	 *
	 * <p><b>Grouped by member AND by currency, and the currency is matched in Java rather than in the
	 * statement.</b> Two members on one screen can be billed in two different monies, so a statement
	 * filtering on one currency would answer about half of them; one filtering per member would be a
	 * statement per row, which is the thing this method exists to avoid. So the database groups both
	 * ways and the caller's map says which group is each member's.
	 *
	 * <p><b>An empty list is answered without asking the database, and that is a refusal rather than a
	 * saving:</b> {@code in ()} is not valid SQL, so the statement below cannot be built for it. A
	 * portal nobody has registered on yet serves {@link RosterApi} an empty list, so the empty list is
	 * the state the portal opens in.
	 *
	 * <p><b>Every member asked about is in the answer, with an empty book for those who have no
	 * rows.</b> The statement underneath can only answer about members who HAVE lines, and a caller
	 * reading its map by key would get null for everybody else - which is most members - so the
	 * filling in happens here, once, rather than at each call site with a {@code getOrDefault}
	 * somebody has to remember. {@link Balance.Money#nothingIn} is the same answer
	 * {@link #of(long, Currency)} gives such a member, by its own {@code coalesce}, so the two readings
	 * agree about him too and not only about the members with money.
	 *
	 * @param whose every member the caller is about to serve, each with the money he is billed in;
	 *              an empty map is harmless
	 */
	Map<Long, Balance.Money> forEveryOneOf(Map<Long, Currency> whose) {
		Map<Long, Balance.Money> everyone = new HashMap<>();

		for (Map.Entry<Long, Currency> one : whose.entrySet()) {
			everyone.put(one.getKey(), Balance.Money.nothingIn(one.getValue()));
		}

		if (whose.isEmpty()) {
			return everyone;
		}

		Collection<Long> ids = whose.keySet();

		db.sql("select competitor_id, currency, coalesce(sum(amount), 0) from balance_entry"
						+ " where competitor_id in (:ids) group by competitor_id, currency")
				.param("ids", ids)
				.query((row, i) -> {
					long competitor = row.getLong(1);

					/* ONLY THE LINES IN HIS OWN MONEY. A member who has changed country has groups in
					   both, and the one he has left sums to nought by construction - see the note at
					   the head of this class about why that is not a reason to stop asking. */
					if (whose.get(competitor) == Currency.valueOf(row.getString(2))) {
						everyone.put(competitor,
								new Balance.Money(row.getBigDecimal(3), whose.get(competitor)));
					}

					return competitor;
				})
				.list();

		return everyone;
	}

	/**
	 * A MEMBERSHIP TAKES ITS PART OUT OF THE BOOK, and the entry names the season it went to.
	 *
	 * <p>Written the moment the membership becomes a fact and never a moment earlier: the owner,
	 * 26.09.2026, „balans se skida tek kad uplata bude proknjizena. Ako clan ne plati, balans mu
	 * ostaje." He was shown and accepted the cost of that, and the shape that refuses to deduct early
	 * is this method being called from nowhere but where a membership row is actually written.
	 *
	 * <p><b>TWO OF THE THREE SUCH PLACES, AND THE THIRD IS NOT AN OMISSION.</b>
	 * {@link MyMembershipWriteApi} and {@link PaymentApi} call this; {@link MembershipWriteApi} calls
	 * it only on the ground of a balance, and never where the administration frees a member of the fee
	 * - he owes nothing, so there is nothing for his balance to pay, and spending it on a season he was
	 * going to get free would be the portal charging him for a gift. That is the same refusal
	 * {@link com.btl.portal.domain.balance.ActivatingFromBalance} states for {@code HE_OWES_NOTHING},
	 * derived from PDL 11.08.2026 („Balans ne propada nikad i prenosi se iz sezone u sezonu"): it
	 * keeps, so it waits for a season in which he is no longer exempt. The REWARD is a different
	 * question and is paid at all three ({@link #aReferralWasActivated}).
	 *
	 * @param amount how much of the balance this membership uses, in his money
	 * @return {@code balance_entry.id}, which the membership row names when the basis is
	 *         {@code balance}
	 */
	long spentOnAMembership(long competitorId, int season, Balance.Money amount, Long account,
			String accountName) {
		return spentOnAMembership(competitorId, season, amount, account, accountName, clock.instant());
	}

	/**
	 * THE SAME LINE AT A MOMENT THE CALLER HAS ALREADY READ, for the caller that writes the same moment
	 * somewhere else as well (PENDING, review of PR 505, finding 1).
	 *
	 * <p>{@link GrantingASeason} writes who and when of a reduced amount in two homes, the line here and
	 * the trail on the {@code membership} row, and the two have to be one moment. Each home reading the
	 * clock for itself gives two readings, microseconds apart in production, and the only thing that made
	 * them one answer in the cases was a clock that does not move. So the caller reads the clock once and
	 * hands the instant to both, the shape {@link #translated} already has for its pair of lines.
	 *
	 * @param at the instant the line records, which the caller also writes elsewhere
	 */
	long spentOnAMembership(long competitorId, int season, Balance.Money amount, Long account,
			String accountName, Instant at) {

		return db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season,"
						+ " occurred_at, recorded_by, recorded_by_name)"
						+ " values (?, ?, ?, 'membership', ?, ?, ?, ?) returning id")
				.params(competitorId, amount.amount().negate(), amount.currency().name(), season,
						Timestamp.from(at), account, accountName)
				.query(Long.class)
				.single();
	}

	/**
	 * AND MONEY THAT ARRIVED OVER AND ABOVE WHAT WAS EXPECTED GOES ONTO THE BOOK AS A CREDIT.
	 *
	 * <p><b>Owner, 27.09.2026 (PDL, section 19, case 7):</b> „veci od ocekivanog ... aktivacija
	 * prolazi, visak ulazi u balans kao kredit." PDL records why that outcome was chosen over the two
	 * others offered: „balans vec postoji kao mesto gde stoji clanov novac kod nas, pa se visak ne
	 * izmislja nigde drugde i clan ne gubi ono sto je poslao."
	 *
	 * <p><b>It names the season, and V42's own note says why:</b> a surplus arises only while a payment
	 * for one season is being booked, and a credit with no season would be money whose origin nothing
	 * records. {@code balance_entry_what_names_the_season} is that sentence where it cannot be got
	 * around.
	 *
	 * <p><b>Called only when there IS a surplus</b>, because {@code balance_entry_an_overpayment_adds}
	 * refuses a line of nothing - and rightly: a member who sent exactly what he owed has no credit to
	 * record, and writing one would put a row in an immutable book saying something happened that did
	 * not.
	 *
	 * <p><b>And it names the line of a bank statement it came from, when it came from one</b> (owner, 20.12.2026,
	 * „Jedan bankovni prenos daje najviše jedan višak”, V126): the schema refuses a second surplus naming the same
	 * line, whatever order the acts came in, and the caller answers that refusal ({@link PaymentApi}).
	 *
	 * @param statementLine the line the money came from, or null for a payment typed by hand
	 */
	void creditedAnOverpayment(long competitorId, int season, Balance.Money surplus, Long statementLine, Long account,
			String accountName) {

		/* THE ONE RULE A SURPLUS CAN MEET TWICE is the line it names (`balance_entry_one_standing_surplus_a_line`, a
		   trigger whose refusal is SQLSTATE 23505): a surplus names no member brought in, so
		   `balance_entry_one_a_referral` is not its, and a key it cannot meet is no question to ask here. */
		try {
			db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, statement_line_id,"
							+ " occurred_at, recorded_by, recorded_by_name)"
							+ " values (?, ?, ?, 'overpayment', ?, ?, ?, ?, ?)")
					.params(competitorId, surplus.amount(), surplus.currency().name(), season, statementLine,
							Timestamp.from(clock.instant()), account, accountName)
					.update();
		}
		catch (org.springframework.dao.DuplicateKeyException refused) {
			throw new ALineGaveItsSurplus(refused);
		}
	}

	/**
	 * THE LINE OF A STATEMENT HAS CREDITED ITS ONE SURPLUS ALREADY, and the schema refused the second (V126). Thrown
	 * out of the transaction, which is rolled back whole, for the route to answer ({@link PaymentApi}).
	 */
	static final class ALineGaveItsSurplus extends RuntimeException {

		ALineGaveItsSurplus(Throwable cause) {
			super("a line of a bank statement gives one surplus", cause);
		}
	}

	/**
	 * AND WHEN A MEMBER CHANGES COUNTRY HIS BALANCE IS RESTATED IN THE MONEY HE IS NOW BILLED IN.
	 *
	 * <p><b>Owner, 27.09.2026 (PDL, section 26), chosen between three outcomes:</b> „Dvojka, 120 je
	 * kurs i tako ostaje do daljnjeg." He keeps exactly what he had; he neither earns nor spends
	 * anything by moving, and {@link Balance#translated} is the one place the rate is applied.
	 *
	 * <p><b>TWO LINES AND NOT ONE, and the reason is that a sum across two currencies is not a
	 * number.</b> Every line carries its own money now, so the whole of the old balance is taken OUT of
	 * the old currency and the restated amount is put IN to the new one. The old currency then sums to
	 * exactly nought, which is the honest statement that there is nothing left there, and every line
	 * still says truthfully what money it was written in. A single netting line would leave the old
	 * currency standing at a positive figure nobody ever cancelled.
	 *
	 * <p><b>AND THE OLD LINES ARE NOT REWRITTEN, WHICH IS NOT A PREFERENCE:</b>
	 * {@code a_balance_entry_is_written_once} (V38) refuses it outright, and ADL asks for
	 * „nepromenljive stavke". A book whose past can be restated in another money is not immutable, and
	 * a member is entitled to see THAT a translation happened and at what rate.
	 *
	 * <p><b>Both lines carry the same instant</b>, from the portal's clock, so the pair can be
	 * recognised as one act by anybody reading the book later.
	 *
	 * @param had what the book added up to in the money he was billed in until now, which the caller
	 *            has already established is not nothing
	 * @param now the same money restated, from {@link Balance#translated}
	 */
	void translated(long competitorId, Balance.Money had, Balance.Money now, Long account,
			String accountName) {

		Timestamp when = Timestamp.from(clock.instant());

		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, occurred_at,"
						+ " recorded_by, recorded_by_name) values (?, ?, ?, 'conversion', ?, ?, ?)")
				.params(competitorId, had.amount().negate(), had.currency().name(), when, account,
						accountName)
				.update();

		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, occurred_at,"
						+ " recorded_by, recorded_by_name) values (?, ?, ?, 'conversion', ?, ?, ?)")
				.params(competitorId, now.amount(), now.currency().name(), when, account, accountName)
				.update();
	}

	/**
	 * WHAT THE CODE THIS MEMBER IS BEING SHOWN PROMISES HIS BALANCE WILL COVER, written down at the
	 * moment it is shown to him.
	 *
	 * <p><b>This is „kovanje koda" and it moves nothing.</b> The owner refused deducting at minting on
	 * 26.09.2026 („Odbijen je ishod u kom se balans skida odmah pri kovanju koda"), which leaves
	 * exactly one shape: the amount is recorded when it is promised and acted on when the member
	 * activates. A member who never pays keeps his whole balance, because this row is a note and not a
	 * withdrawal.
	 *
	 * <p><b>WRITTEN ONCE PER SEASON AND NEVER REWRITTEN IN THE SAME MONEY, and that is the answer to „two codes in one
	 * day".</b> The one row that is replaced is a promise in a money he is no longer billed in, whose code nobody can
	 * pay. The first look of a season fixes what that season's code promises; a second look is
	 * served the number that already stands ({@link Balance#asThePromiseStands}). An earlier draft made
	 * it an upsert, on the reasoning that „the member is looking at one screen showing one amount" - and
	 * that reasoning was measured false: a slip already printed is not on the screen, so a member whose
	 * balance moved between two looks holds two slips saying two numbers while only one row can be
	 * recorded, and whichever he pays, the book takes off the other one's amount.
	 *
	 * <p><b>WHAT ACTUALLY HOLDS „ONCE" IS THE CALLER'S ORDER AND NOT THIS CLAUSE, and that is measured
	 * rather than argued.</b> {@link MyMembershipApi} reads the promise BEFORE it writes and calls this
	 * only when none stands, so a second look never reaches this statement at all. The measurement:
	 * dropping the {@code where} of the {@code on conflict} below leaves every case of
	 * {@code MyMembershipApiTest} green, because through one request after another a promise in the same
	 * money never reaches this statement. The clause is therefore <b>not the guard</b>; it is what makes a RACE safe, where
	 * two requests both read no promise before either writes: the earlier one stands instead of the
	 * later meeting {@code balance_promise_pk} and answering 500, and the loser reads back and serves
	 * what the winner wrote.
	 *
	 * <p><b>Nothing here refuses a promise of nothing</b>, and that is deliberate: a member whose book
	 * is empty was minted a code for the whole fee, so nought is what that code promised, and it is
	 * that row which pins him for the season. But a member whose balance covers the whole fee is NOT
	 * called with nought - for him there is no code at all, so there is nothing for a row to be about,
	 * and the rule this method's own reader relies on is that <b>a row stands exactly when a code
	 * stands</b> ({@link #promised}).
	 */
	void promise(long competitorId, int season, Balance.Money amount) {
		db.sql("insert into balance_promise (competitor_id, season, amount, currency, promised_at)"
						+ " values (?, ?, ?, ?, ?)"
						+ " on conflict (competitor_id, season) do update set amount = excluded.amount,"
						+ " currency = excluded.currency, promised_at = excluded.promised_at"
						/* AND ONLY BY A PROMISE IN THE MONEY HE IS BILLED IN NOW: a look that read his money before a
						   change of country and writes after a look of the new one wrote its own would otherwise put
						   the old money back over the promise that is right. */
						+ " where balance_promise.currency <> excluded.currency and excluded.currency = ?")
				.params(competitorId, season, amount.amount(), amount.currency().name(),
						Timestamp.from(clock.instant()), currencyOfMember.of(competitorId).name())
				.update();
	}

	/**
	 * WHAT WAS PROMISED FOR THAT SEASON, or empty when no code was ever minted for it.
	 *
	 * <p><b>Empty is not zero and the difference is the whole rule.</b> A member nobody ever showed a
	 * reduced invoice to paid the full fee off the price list, so nothing comes off his book; a member
	 * promised nothing because his book was empty is the same outcome by a different road. Both are
	 * answered, and neither is guessed: {@link MyMembershipApi} is the only place a reduced amount is
	 * ever computed, and it records what it computed.
	 *
	 * <p><b>AND A ROW STANDING AT ALL IS THE SECOND THING THIS ANSWERS.</b> A promise is written once
	 * per season, so its mere presence says „this season's code has already been minted and its number
	 * is fixed". That is why a promise of nought is a row rather than an absent one.
	 *
	 * <p><b>It answers in the money the code was minted in, which need not be his money today</b>, and
	 * the caller is the one that has to notice: {@link MembershipInvoice} discards a promise in any other
	 * currency, because a slip minted before he moved country is not payable and holding him to its
	 * number would be holding him to another country's price.
	 */
	Optional<Balance.Money> promised(long competitorId, int season) {
		return db.sql("select amount, currency from balance_promise"
						+ " where competitor_id = ? and season = ?")
				.params(competitorId, season)
				.query((row, i) -> new Balance.Money(row.getBigDecimal(1),
						Currency.valueOf(row.getString(2))))
				.optional();
	}

	/** {@link #promised} for everybody at once, by {@code competitor.id}; nobody is in it who was promised nothing at all. */
	Map<Long, Balance.Money> promisedToEverybodyFor(int season) {
		Map<Long, Balance.Money> promised = new HashMap<>();

		db.sql("select competitor_id, amount, currency from balance_promise where season = ?")
				.param(season)
				.query(row -> {
					promised.put(row.getLong(1),
							new Balance.Money(row.getBigDecimal(2), Currency.valueOf(row.getString(3))));
				});

		return promised;
	}

	/**
	 * AND A PROMISE MINTED BEFORE A MEMBER CHANGED COUNTRY IS TAKEN AWAY RATHER THAN TRANSLATED.
	 *
	 * <p><b>Why this table may lose a row while the book may not.</b> V38 wrote, in as many words, that
	 * {@code balance_promise} deliberately carries NO immutability trigger, „because the day a decision
	 * does call for re-minting a code, that is a decision about a screen and not a schema migration".
	 * The book records what HAPPENED to money; this records what a code SAYS, and a code can stop being
	 * a thing anybody can pay.
	 *
	 * <p><b>And it has stopped, which is measured and not argued.</b>
	 * {@code frontend/src/data/paymentQr.ts} mints a member billed in dinars an IPS slip whose amount
	 * field is literally prefixed {@code RSD}, and a member billed in euro a PayPal link carrying
	 * {@code currency_code: 'EUR'}, and its own note says a euro account „would be a second account".
	 * Those are two different instruments on two different accounts, not one slip in two currencies. A
	 * member who has moved cannot pay the old one however much the portal remembers about it.
	 *
	 * <p><b>The cost, stated rather than hidden:</b> he loses the number his season's code was pinned
	 * to, and his next look at {@code GET /api/me/membership} mints a new one against his book as it
	 * now stands. That is the right outcome and not a loss - the pinning exists so that two slips he
	 * could be holding say one number, and after a change of country there is no old slip he could
	 * hold.
	 *
	 * <p><b>EVERY SEASON'S AND NOT JUST THE ONE ON SALE, AND THAT IS WHY THERE IS NO SEASON
	 * PARAMETER.</b> V38 names the state that makes the difference: „a promise for season S and a
	 * promise for S+1 can both stand, because minting one does not spend anything". A change of country
	 * happens at ONE instant, so every promise standing at that instant was minted in the money he has
	 * just left, and there is no promise of his that this should spare. Taking a season would leave the
	 * other row standing in a currency nothing can pay, and would leave a branch in this class for a
	 * state that cannot arise.
	 */
	void forgetEveryPromise(long competitorId) {
		db.sql("delete from balance_promise where competitor_id = ?")
				.param(competitorId)
				.update();
	}

	/**
	 * WHAT A MEMBERSHIP ALREADY TOOK OUT OF THE BOOK, as a positive amount, and nothing when it took
	 * nothing.
	 *
	 * <p>Read back rather than recomputed, and the difference matters exactly once: a route answering
	 * about a membership that was recorded EARLIER cannot work out what the balance paid for it from
	 * today's balance, because today's balance already has that spend taken out of it. The book is the
	 * record of what happened.
	 *
	 * <p><b>It answers in the money the SPEND was written in and not in his money today</b>, because
	 * that is what the association actually took off him. A member who has since changed country is
	 * told about the line that exists rather than about a restatement of it, and the restatement is its
	 * own pair of lines with its own reason.
	 *
	 * <p><b>THE MEMBERSHIP THAT STANDS NOW, and not every spend the season ever had.</b> One season has
	 * at most one {@code membership} row at a time ({@code membership_one_a_season}, V22, so named since V79), but since V63 a season
	 * can be cancelled and paid for again (PDL P8, 18.10.2026), and the book keeps the lines of every
	 * pass. A sum over every {@code membership} line of the season would then answer what two
	 * memberships took. So the season's lines are read as {@link ReversingAMembership#whatTheSeasonHolds}
	 * reads them: the ones written after its last reversal. Empty is the ordinary case - most bookings
	 * take nothing off a book - and is answered in the currency the caller offers, because „nothing"
	 * still has to be said in some money.
	 *
	 * @param ifItTookNothing the currency to answer nothing in, which is his today
	 */
	Balance.Money whatAMembershipTook(long competitorId, int season, Currency ifItTookNothing) {
		return ReversingAMembership.whatItTook(linesOf(competitorId), season, bookReached(competitorId, season),
				ifItTookNothing);
	}

	/**
	 * AND WHAT ONE SEASON'S MEMBERSHIP HELD IS REVERSED, by a new line and never by touching one.
	 *
	 * <p>The owner, 18.10.2026 (PDL P8): „Knjiga balansa pri stornu i pri promeni "uplata" u
	 * oslobodjenje: protivstavka." What the line is, given back or taken back and in which money, is
	 * {@link ReversingAMembership}'s to decide from the book as it stands; this writes it. Nothing is
	 * written when the season holds nothing, because {@code balance_entry_a_reversal_moves_something}
	 * (V63) refuses a line of nought. A credit taken back never takes more than the balance holds at
	 * that moment (PDL P8, 19.10.2026), so the line this writes cannot leave the balance below nothing.
	 *
	 * <p><b>THE CALLER MUST HOLD THE MEMBER'S ROW {@code FOR UPDATE} BEFORE CALLING THIS, in the same
	 * transaction that deletes the season's payment or membership.</b> This reads the book and then
	 * writes one line from what it read, so two calls for one season that both read before either
	 * writes would both find the season holding something and write the reversal TWICE: the balance
	 * given back twice over, in a book that may not be corrected afterwards. The lock on
	 * {@code competitor} is what serialises them, and it reaches past the caller: every line of the
	 * book names that row by a foreign key, and inserting one takes {@code FOR KEY SHARE} on it, which
	 * {@code FOR UPDATE} stops. The second caller then finds the season already gone and does not get
	 * here. {@link MemberMembershipApi} is the caller and the seasons it may act on are its to enforce
	 * („do 14.10. samo tekuća, od 15.10. samo naredna”, PDL P8, 18.10.2026);
	 * {@code MemberMembershipTwiceAtOneInstantTest} measures the two calls at one instant.
	 *
	 * <p><b>A SURPLUS TAKEN BACK FOR „GREŠKA U EVIDENCIJI” FREES ITS LINE OF A BANK STATEMENT.</b> The owner,
	 * 20.12.2026 (PDL „1f” (b)): „Višak koji „Greška u evidenciji” skine oslobađa stavku izvoda: ista stavka sme ponovo
	 * da da višak pravom članu; protivstavka pamti stavku, a pravilo u bazi broji samo višak koji nije skinut.” So the
	 * line that takes a credit back names the line the credit came from, and V126 then counts that surplus as gone.
	 * Only for that reason: the change of a payment into an exemption takes the credit back too, but the sentence names
	 * „Greška u evidenciji” alone, and there the line stays spent.
	 *
	 * @param today       the money he is billed in today, which the line is written in
	 * @param freesTheLine whether a credit taken back frees the line of a statement it came from
	 * @return the line written, or empty when the season held nothing
	 */
	Optional<ReversingAMembership.Reversal> reversed(long competitorId, int season, Currency today,
			boolean freesTheLine, Long account, String accountName) {

		Optional<ReversingAMembership.Reversal> reversal = whatAReversalWouldWrite(competitorId, season, today);
		Long line = freesTheLine && reversal.filter(one -> one.amount().signum() < 0).isPresent()
				? theLineOfTheSurplusHeld(competitorId, season)
				: null;

		return written(competitorId, season, reversal, line, account, accountName);
	}

	/**
	 * The line of a bank statement the surplus the season holds came from, or null when it came from none: one pass of
	 * a season is one payment and so one surplus at most, read among the lines the season holds now.
	 */
	Long theLineOfTheSurplusHeld(long competitorId, int season) {
		List<Long> surpluses = ReversingAMembership.whatTheSeasonHolds(linesOf(competitorId), season,
						bookReached(competitorId, season)).stream()
				.filter(one -> one.reason() == com.btl.portal.domain.balance.BookLine.Reason.OVERPAYMENT)
				.map(com.btl.portal.domain.balance.BookLine::id)
				.toList();

		/* READ AS A LIST because the one row answers NULL for a surplus of a payment typed by hand. */
		return db.sql("select max(statement_line_id) from balance_entry where id = any(?)")
				.param(surpluses.toArray(new Long[0]))
				.query((row, i) -> row.getObject(1, Long.class))
				.list()
				.getFirst();
	}

	/**
	 * THE LINE {@link #reversed} WOULD WRITE NOW, AND NOTHING WRITTEN: the one function both ask, so the window of a
	 * deactivation says what the cancellation then takes off. The owner, 20.12.2026: „Iznos koji se skida računa ista
	 * funkcija kojom ga ruta skida”.
	 *
	 * @param today the money he is billed in today
	 */
	Optional<ReversingAMembership.Reversal> whatAReversalWouldWrite(long competitorId, int season, Currency today) {
		return ReversingAMembership.reversal(linesOf(competitorId), season, bookReached(competitorId, season), today);
	}

	/**
	 * EVERY SEASON HELD ON A PAYMENT THAT THE ADMINISTRATION ACCEPTED SHORT, by competitor: „umanjen iznos” of the
	 * filter „Stanje uplate”, and every other season held on a payment is „pun iznos”.
	 *
	 * <p><b>The decision.</b> The owner, 21.12.2026 (Takmičari, phase 5, N8), chosen with the assistant's
	 * recommendation: „Filter „Stanje uplate” dobija „pun iznos” i „umanjen iznos” u 5b: server uz članstvo šalje da li
	 * je prihvaćen manjak … jer se uplata dopunjena balansom i prihvaćen manjak inače ne razlikuju.” Nothing records the
	 * acceptance itself: the question „Prihvatam umanjen ukupan iznos?” writes the payment and nothing beside it. So it
	 * is derived, and the rule is the coordinator's derivation of 21.12.2026, not the owner's words: <b>a season is
	 * short when what arrived on the payment the membership names, plus what the balance paid for that season NOW, is
	 * less than what the price list charged with its fee.</b> A payment the balance topped up to the whole fee is full,
	 * which is exactly the case the decision says could not be told apart.
	 *
	 * <p><b>What the balance paid for the season now is the one answer the portal already has</b>:
	 * {@link ReversingAMembership#reversalOfWhatItTook}, over the lines the season holds after its last reversal and
	 * after the key its last cancellation remembered ({@link #bookReached}), which is what a cancellation would give back.
	 * So a season cancelled and activated again on the same payment, whose spending was given back, counts only what
	 * arrived, and a line written in the money he paid in before a change of country is translated into the money of the
	 * payment the way a reversal translates it (PDL 26, 1 EUR = 120 RSD).
	 *
	 * <p><b>A season held on an exemption or on the balance is neither</b> and is not in the answer: the plan's table
	 * „Sva stanja kolone Članstvo” names „uplata u punom iznosu” and „prihvaćen umanjen iznos” as states of a payment,
	 * and the other two bases are states of their own.
	 *
	 * <p>Three statements for the whole list rather than three per row: the screen that asks draws every competitor.
	 */
	Map<Long, Set<Integer>> seasonsAcceptedShort() {
		record OnAPayment(long competitor, int season, BigDecimal arrived, BigDecimal charged, Currency currency) {
		}

		List<OnAPayment> payments = db.sql("select m.competitor_id, m.season, coalesce(p.received, p.amount + p.fee),"
						+ " p.amount + p.fee, p.currency from membership m join payment p on p.id = m.payment_id"
						+ " where m.basis = 'payment'")
				.query((row, i) -> new OnAPayment(row.getLong(1), row.getInt(2), row.getBigDecimal(3),
						row.getBigDecimal(4), Currency.valueOf(row.getString(5))))
				.list();

		Map<Long, List<BookLine>> lines = new HashMap<>();

		db.sql("select e.competitor_id, e.id, e.reason, e.season, e.amount, e.currency from balance_entry e"
						+ " where e.competitor_id in (select competitor_id from membership where basis = 'payment')")
				.query((row, i) -> lines.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new BookLine(row.getLong(2), BookLine.Reason.of(row.getString(3)),
								row.getObject(4, Integer.class), row.getBigDecimal(5),
								Currency.valueOf(row.getString(6)))))
				.list();

		Map<String, Long> reached = new HashMap<>();

		db.sql("select competitor_id, season, max(book_reached) from membership_change"
						+ " where competitor_id is not null and book_reached is not null group by competitor_id, season")
				.query((row, i) -> reached.put(row.getLong(1) + "/" + row.getInt(2), row.getLong(3)))
				.list();

		Map<Long, Set<Integer>> acceptedShort = new HashMap<>();

		for (OnAPayment one : payments) {
			BigDecimal fromTheBalance = ReversingAMembership.reversalOfWhatItTook(
							lines.getOrDefault(one.competitor(), List.of()), one.season(),
							reached.getOrDefault(one.competitor() + "/" + one.season(), 0L), one.currency())
					.map(ReversingAMembership.Reversal::amount)
					.orElse(BigDecimal.ZERO);

			if (one.arrived().add(fromTheBalance).compareTo(one.charged()) < 0) {
				acceptedShort.computeIfAbsent(one.competitor(), any -> new HashSet<>()).add(one.season());
			}
		}

		return acceptedShort;
	}

	/**
	 * AND WHAT ONE SEASON TOOK OFF THE BALANCE IS GIVEN BACK, WHILE THE SURPLUS IT CREDITED STAYS: the reversal of a
	 * payment that was itself reversed. The owner, 20.12.2026 (PDL, „višak knjižen u balans ostaje"): „Storno plaćene
	 * članarine stornira samo iznos knjižen kao članarina; višak knjižen u balans ostaje." What the line is, is
	 * {@link ReversingAMembership#reversalOfWhatItTook}'s to decide; nothing is written when the season took nothing.
	 * The caller holds the member's row {@code for update}, for the reason {@link #reversed} gives.
	 *
	 * @param today the money he is billed in today, which the line is written in
	 * @return the line written, or empty when the season took nothing off the balance
	 */
	Optional<ReversingAMembership.Reversal> reversedLeavingTheCredit(long competitorId, int season, Currency today,
			Long account, String accountName) {

		return written(competitorId, season,
				ReversingAMembership.reversalOfWhatItTook(linesOf(competitorId), season, bookReached(competitorId, season),
						today), null, account, accountName);
	}

	/** The line of a reversal, written as it was decided, or nothing written when there is none. */
	private Optional<ReversingAMembership.Reversal> written(long competitorId, int season,
			Optional<ReversingAMembership.Reversal> reversal, Long statementLine, Long account, String accountName) {

		reversal.ifPresent(line -> db.sql("insert into balance_entry (competitor_id, amount, currency,"
						+ " reason, season, statement_line_id, occurred_at, recorded_by, recorded_by_name)"
						+ " values (?, ?, ?, 'reversal', ?, ?, ?, ?, ?)")
				.params(competitorId, line.amount(), line.currency().name(), season, statementLine,
						Timestamp.from(clock.instant()), account, accountName)
				.update());

		return reversal;
	}

	/**
	 * AND THE PROMISE OF ONE SEASON IS TAKEN AWAY WHEN THAT SEASON IS CANCELLED.
	 *
	 * <p>The owner, 18.10.2026, with the recommendation (PDL P8): „Obećan popust iz balansa za
	 * storniranu sezonu se briše; član pri sledećem otvaranju „Moje članarine” dobija nov QR po stanju
	 * balansa posle protivstavke.” {@link #forgetEveryPromise} gives the reason this table may lose a
	 * row while the book may not. ONE season and not every one, because the cancellation is about one
	 * season and V38 says a promise for S and one for S+1 can both stand; the other stays pinned.
	 */
	void forgetThePromise(long competitorId, int season) {
		db.sql("delete from balance_promise where competitor_id = ? and season = ?")
				.params(competitorId, season)
				.update();
	}

	/**
	 * HOW FAR HIS BOOK HAD COME WHEN THE SEASON WAS LAST CANCELLED LEAVING ITS CREDIT (V126), or nought when it never
	 * was: the key {@link ReversingAMembership#whatTheSeasonHolds} reads the season's lines after. The owner, 20.12.2026:
	 * „zapis storna pamti dokle je knjiga balansa stigla”. The latest is the one that counts, since every later pass
	 * is written after it.
	 */
	private long bookReached(long competitorId, int season) {
		return db.sql("select coalesce(max(book_reached), 0) from membership_change where competitor_id = ?"
						+ " and season = ?")
				.params(competitorId, season)
				.query(Long.class)
				.single();
	}

	/**
	 * THE KEY OF THE LAST LINE OF HIS BOOK, or nothing for an empty book: what a cancellation that leaves the credit
	 * writes into its trail (V126), read under the lock the caller holds on his row, so no line can be written
	 * between this and the trail.
	 */
	Optional<Long> lastLineOf(long competitorId) {
		/* READ AS A LIST because the one row answers NULL for an empty book. */
		return Optional.ofNullable(db.sql("select max(id) from balance_entry where competitor_id = ?")
				.param(competitorId)
				.query((row, i) -> row.getObject(1, Long.class))
				.list()
				.getFirst());
	}

	/** Every line of one member's book, as it stands. The order is the domain's to impose. */
	private List<BookLine> linesOf(long competitorId) {
		return db.sql("select id, reason, season, amount, currency from balance_entry"
						+ " where competitor_id = ?")
				.param(competitorId)
				.query((row, i) -> new BookLine(row.getLong(1), BookLine.Reason.of(row.getString(2)),
						row.getObject(3, Integer.class), row.getBigDecimal(4),
						Currency.valueOf(row.getString(5))))
				.list();
	}

	/**
	 * AND WHOEVER BROUGHT HIM IN IS PAID, at the moment his membership is activated and not at the
	 * moment he registered.
	 *
	 * <p>PDL: „Iznos leže na balans automatski, u trenutku kad se novom članu aktivira članarina, ne u
	 * trenutku registracije", and the condition is activation and nothing about money - the owner,
	 * 13.08.2026, „OK je da se za preporuku dobije balans čak i ako je preporučen član dobio počasnu
	 * aktivaciju." So this is called from every place a membership is activated, and it asks nothing
	 * about how.
	 *
	 * <p><b>„EVERY PLACE" IS THREE, THEY ARE NAMED HERE, AND THE COUNT HAS A FLOOR UNDER IT RATHER THAN
	 * A PROMISE.</b> A {@code membership} row is written by {@link PaymentApi} (a moderator recognising
	 * money), by {@link MyMembershipWriteApi} (the member letting himself in on his own balance) and by
	 * {@link MembershipWriteApi} (the administration). Each of the three has a case that the referrer is
	 * paid through IT and not merely somewhere:
	 * {@code PaymentApiTest.whoeverBroughtThePayerInIsPaidOnce},
	 * {@code MyMembershipWriteApiTest.whoeverBroughtHimInIsPaidWhenHeLetsHimselfIn} and
	 * {@code MembershipWriteApiTest.whoeverBroughtHimInIsPaidWhenTheAdministrationFreesHimOfTheFee}.
	 * The third was once measured MISSING, and a reward for bringing in a member freed of the fee was
	 * not late but lost.
	 *
	 * <p><b>AND THE REWARD IS IN THE REFERRER'S MONEY, NEVER THE NEWCOMER'S, which is the one thing one
	 * amount made possible to get wrong.</b> Under the pair the question did not exist: a line carried
	 * both numbers and whoever read it took the column he needed. Now the line has to choose, and the
	 * man whose balance it is is the REFERRER - a Serbian member who brings in a friend from Germany
	 * earns 600 dinars and not 5 euro, because dinars are the money his own membership will be paid in.
	 * Paying him in the newcomer's currency would put a line on his book in money that is not his,
	 * where his own balance would never see it.
	 *
	 * <p><b>WHICH IS WHY THIS IS NOW A READ AND THEN A WRITE, AND WAS ONE STATEMENT BEFORE.</b> The
	 * currency has to be worked out from the referrer's country by the one rule that owns it
	 * ({@link Currency#of}), and a rule that lives in Java cannot be applied inside a single
	 * {@code insert ... select}. Writing the country test into the SQL instead would give that rule a
	 * second home, which is the thing this whole branch exists to remove. Both statements run inside
	 * the caller's transaction - all three callers open one - and „once per person brought in" is still
	 * held by {@code balance_entry_one_a_referral} through {@code on conflict do nothing}, so a race
	 * loses to the key rather than paying twice.
	 *
	 * <p><b>Nothing happens for a member nobody brought in</b>, which is most of them, and nothing
	 * happens when the reward is worth nothing: V4 lets a price row be ZERO and
	 * {@code PUT /api/pricing/{key}} has no lower bound, while
	 * {@code balance_entry_a_referral_adds} (V42) demands strictly more - so without that branch the
	 * route would answer 500 for every member anybody brought in, on the day an administrator sets the
	 * referral to nought through his own screen. V38's own backfill carries the identical condition and
	 * the same sentence is why: a reward of nothing earns nobody a line.
	 *
	 * <p><b>THE REFERRER'S ROW IS HELD {@code for no key update} BEFORE HIS COUNTRY IS READ, AND HELD
	 * UNTIL THE CALLER COMMITS (PENDING, review of PR 576, 19.10.2026).</b> The money of the reward is
	 * worked out from his country, and his country is the one column {@link MeWriteApi} moves while it
	 * restates his book ({@link #translated}). Read plainly, the two could cross: the reward is worked
	 * out in the old money, the change of country commits and restates a book that does not yet hold the
	 * reward, and the reward is written afterwards in a money he has left, where {@link #of} never sees
	 * it. Held, the two take turns in either order. If the change is first, this waits for it and reads
	 * the new country. If this is first, the change waits at its {@code update} for this transaction to
	 * commit, and the book it restates already holds the reward.
	 *
	 * <p><b>The lock is asked first and the country in a statement of its own after it</b>, the order
	 * {@code RaceWriteApi#theEventOfTheRaceHeldForThisWrite} keeps for the same reason: the statement
	 * that follows the wait is a new one, and a statement of a transaction at {@code READ COMMITTED}
	 * sees what the writer it waited for has committed. The reading is deliberately not folded into
	 * the statement that locks. And it is {@code for no key update} and not {@code for update}, the difference
	 * {@link TheDayOfAnEvent#theEventHeldForThisWrite} measured: {@code for update} also stops the
	 * {@code FOR KEY SHARE} that every line of his book takes on his row, so a referrer who is himself
	 * being activated, or whose own book is written, would wait for this and be waited for by it.
	 *
	 * <p><b>THE HOLD IS TAKEN ONLY WHEN A LINE IS ABOUT TO BE WRITTEN: NO LINE FOR THIS MEMBER YET, AND A
	 * REWARD THAT IS WORTH SOMETHING (PENDING, review of PR 611, rounds 1 and 2).</b> Two kinds of activation
	 * take nothing of the referrer. A member activated again whose reward was written has his line already, and
	 * the statement below falls to {@code on conflict do nothing}. A member whose reward is worth nothing has no
	 * line, now or after the next activation, for as long as the price row stays at nought: there is nothing
	 * to write, so nothing to protect, no line's insert takes {@code FOR KEY SHARE} on the referrer, and the
	 * activation behaves as it did before the hold existed. Taken on every activation the hold was measured to
	 * break two writers that were not in the picture (see the order below), once on a renewal that had its line
	 * and once on a renewal, and on a first activation, that had none because the reward was nought. A member
	 * activated again who has NO line yet while the reward is worth something (the price was raised after his
	 * first activation) is held, because his line is written now.
	 *
	 * <p><b>The worth is asked twice, and the two answers do different work.</b> Before the hold it is asked
	 * as the referrer stands this instant, read without holding him ({@link #theRewardOf}), and a nought ends
	 * the call with nothing taken. That is a legitimate order of events - the activation came before whatever
	 * changed the price - and it decides only whether to wait, never a line. After the hold it is asked again,
	 * and THAT answer decides the line: the country is the one he has once the hold is granted, and the price
	 * is the one in force then, so a reward that fell to nought while this waited is not written, and every line
	 * that IS written had the referrer's country read under the hold. It is asked in HIS money, not in a
	 * currency chosen for him. The price row is nought in both currencies or in neither ({@code V40}, PDL 20b),
	 * so which of the two is asked does not change the answer today; asking in his keeps this right on the day
	 * that rule is lifted. The no-line test is the member's and not the referrer's book, in the statement that
	 * holds: a referrer rewarded for one member is still held for the next.
	 *
	 * <p><b>The order of locks: the order of the keys (findings S1 and S2 of the narrow round 4 of PR 943).</b> Two
	 * other writers hold the member and his referrer together. {@code ResultsByTheLeagueApi#judged} locks every member a
	 * save names in one statement, {@code order by id for no key update}; the deletion of a member holds him and every member
	 * he brought in the same way ({@link CompetitorWriteApi#holdHimAndEveryMemberHisGoingTouches}). An activation that
	 * writes a line keeps that order too. Every door that activates calls {@link #holdHisAccountAndTheOlderReferrerFirst} before it
	 * holds the new member's row ({@code PaymentApi}, {@code StatementApi#confirmReliable},
	 * {@link MemberMembershipApi}, {@link MyMembershipWriteApi}, {@link MembershipWriteApi}), so a referrer with the
	 * smaller key is held before his member; a referrer with the larger key is held here, after the member, which is the
	 * order of the keys as well. Until 21.12.2026 every activation held the member first and the referrer here, so
	 * where the referrer was the older row the orders crossed: measured as {@code deadlock detected} against his
	 * deletion (S2), and against a save over both (PENDING, „Prva aktivacija preporucenog clana i snimanje lige”).
	 * Where no line is written there is no insert and no hold, and the activation is on neither side of it: a renewal
	 * that has its line, a renewal whose reward is nought and a first activation whose reward is nought.
	 * {@code AReferrerIsHeldWhileHisRewardIsWorkedOutTest} measures each of those three with the save of results
	 * (and the first two with the real deletion), stopped behind a hold on the referrer while the member is
	 * activated, and measures the turn-taking of the activation that writes with a change of his country, and
	 * with a grant and a payment for two members of one referrer.
	 *
	 * <p><b>And the referrer is thanked, here and only here, and only when a line was WRITTEN.</b> The
	 * owner, 29.10.2026 (PDL P16, „preporučilac tada dobija obaveštenje sa zahvalnicom", the words chosen
	 * the same day): the message is the other half of the reward, so it is sent by the one method that
	 * writes the reward and not by each of the three doors that call it. A door written next year cannot
	 * pay without thanking, and a door cannot thank without paying. The statement below answers how many
	 * rows it wrote, and that is the whole of the condition: {@code on conflict ... do nothing} answers
	 * nought for a member who was already rewarded, so a second activation of the same member, in the
	 * same season or in another, says nothing.
	 *
	 * @param newMember {@code competitor.id} of the member whose membership has just been activated
	 * @param season    the season of that membership, which the message names; handed in by the caller
	 *                  because the reward line itself carries none (V42 gives a season only to a spend
	 *                  and an overpayment)
	 */
	void aReferralWasActivated(long newMember, int season, Long account, String accountName) {
		/* Asked without the hold, and only to decide whether to wait for him: a reward worth nothing in
		   the referrer's money writes no line, so there is nothing to hold him for. */
		if (theRewardOf(newMember).isEmpty()) {
			return;
		}

		db.sql("select r.id from competitor r"
						+ " where r.id = (select c.referred_by from competitor c where c.id = ?)"
						+ " and not exists (select 1 from balance_entry line where line.referred_competitor_id = ?)"
						+ " for no key update")
				.params(newMember, newMember)
				.query(Long.class)
				.optional();

		/* And asked again once he is held: this answer is the one a line is written from. */
		Optional<Reward> reward = theRewardOf(newMember);

		if (reward.isEmpty()) {
			return;
		}

		int written = db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
						+ " referred_competitor_id, occurred_at, recorded_by, recorded_by_name)"
						+ " values (?, ?, ?, 'referral', ?, ?, ?, ?)"
						+ " on conflict (referred_competitor_id) do nothing")
				.params(reward.orElseThrow().referrer(), reward.orElseThrow().money().amount(),
						reward.orElseThrow().money().currency().name(), newMember,
						Timestamp.from(clock.instant()), account, accountName)
				.update();

		if (written == 0) {
			return;
		}

		/* The name of the man who was brought in, as it stands on his record: he is the subject of the
		   sentence and the referrer, whom it is addressed to, is not. */
		String newcomer = db.sql("select first_name || ' ' || last_name from competitor where id = ?")
				.param(newMember).query(String.class).single();

		Said thanks = WhatAMembershipChangeSays.referralThanked(newcomer, season,
				reward.orElseThrow().money(), TheSexOfAMember.of(db, reward.orElseThrow().referrer()));

		/* ALWAYS ADDRESSED: `message.to_id` left empty means EVERYBODY (V13). */
		db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, ?, ?, ?)")
				.params(reward.orElseThrow().referrer(), PairWriteApi.THE_LEAGUE, thanks.subject(),
						thanks.body())
				.update();
	}

	/** Who brought a member in, and what that is worth to him in his own money. */
	private record Reward(long referrer, Balance.Money money) {
	}

	/**
	 * WHAT EVERY DOOR THAT ACTIVATES A MEMBER HOLDS BEFORE HIS ROW: HIS ACCOUNT, AND THEN HIS REFERRER WHERE THE
	 * REFERRER'S KEY IS THE SMALLER. One method and one call, so that a door cannot keep one half of the order.
	 *
	 * <p><b>His account first, always</b> (finding S2 of the review of PR 953). The deletion of a member, his own
	 * correction of his data and the administration's all hold the account and then the row
	 * ({@link CompetitorWriteApi#holdHimAndEveryMemberHisGoingTouches}, {@link MeWriteApi}, {@link MemberDataWriteApi}).
	 * An activation reaches the account at its end: it confirms an address nobody confirmed
	 * ({@link AnActivationConfirmsTheAddress}), and a member who activates himself is named in his own book by it. Taken
	 * only there, it held the row and waited for the account while the deletion held the account and waited for the row:
	 * {@code deadlock detected} at every door. {@code FOR NO KEY UPDATE}, which is what writing the address takes, so a
	 * row that only names the account (a session, a line of a book) neither waits for this nor is waited for. A member
	 * with no account holds nothing here.
	 *
	 * <p><b>THE REFERRER HELD BEFORE HIS MEMBER WHEN HIS KEY IS THE SMALLER, AND ONLY WHEN A LINE IS ABOUT TO BE
	 * WRITTEN</b>, so that an activation takes the two rows in the order of their keys, the order the save of results
	 * and the deletion of a member keep (see the order of locks at {@link #aReferralWasActivated}).
	 *
	 * <p>The same question and the same hold that {@link #aReferralWasActivated} puts, asked earlier: the worth without
	 * the hold, to decide whether to wait at all, and then {@code for no key update} on the referrer of a member who has
	 * no line yet. One more condition: the referrer's key is smaller than the member's. A referrer with the larger key
	 * is held after the member, where {@link #aReferralWasActivated} holds him, which is the order of the keys too. What
	 * decides the line is still asked under the hold, there; this decides only when to wait. A member nobody brought in,
	 * a reward worth nothing and a member whose line is written take no referrer here, as they take none there.
	 *
	 * @param newMember {@code competitor.id} of the member a door is about to activate; a key nobody has holds nothing
	 */
	void holdHisAccountAndTheOlderReferrerFirst(long newMember) {
		db.sql("select id from account where competitor_id = ? for no key update").param(newMember)
				.query(Long.class).optional();

		if (theRewardOf(newMember).isEmpty()) {
			return;
		}

		db.sql("select r.id from competitor r"
						+ " where r.id = (select c.referred_by from competitor c where c.id = ?) and r.id < ?"
						+ " and not exists (select 1 from balance_entry line where line.referred_competitor_id = ?)"
						+ " for no key update")
				.params(newMember, newMember, newMember)
				.query(Long.class)
				.optional();
	}

	/**
	 * The man who brought a member in and the reward he earns, read from his country as it stands this
	 * instant and WITHOUT holding him. Empty when nobody brought the member in, and empty when the reward is
	 * worth nothing in the referrer's money. Called before the hold to decide whether to wait and after it to
	 * decide the line, and what each answer is for is said at {@link #aReferralWasActivated}.
	 */
	private Optional<Reward> theRewardOf(long newMember) {
		record Referrer(long id, String countryCode) {
		}

		Optional<Referrer> referrer = db.sql("select referrer.id,"
						+ " coalesce(town_country.code, typed_country.code)"
						+ " from competitor c"
						+ " join competitor referrer on referrer.id = c.referred_by"
						+ " left join place town on town.id = referrer.place_id"
						+ " left join country town_country on town_country.id = town.country_id"
						+ " left join country typed_country on typed_country.id = referrer.country_id"
						+ " where c.id = ?")
				.param(newMember)
				.query((row, i) -> new Referrer(row.getLong(1), row.getString(2)))
				.optional();

		if (referrer.isEmpty()) {
			return Optional.empty();
		}

		Currency his = Currency.of(referrer.orElseThrow().countryCode());

		BigDecimal worth = MembershipPrice.amountIn(
				MembershipPrice.rowNamed(priceRows.all(), REFERRAL), his);

		Balance.Money reward = new Balance.Money(worth, his);

		if (!reward.isMoney()) {
			return Optional.empty();
		}

		return Optional.of(new Reward(referrer.orElseThrow().id(), reward));
	}
}
