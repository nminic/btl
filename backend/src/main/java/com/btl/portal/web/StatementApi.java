package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.statement.AikStatement;
import com.btl.portal.domain.statement.PayerName;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * A BANK STATEMENT TAKEN BY THE ADMINISTRATION, THE PAYMENTS ON IT THAT STILL WAIT, AND WHAT A PERSON DOES WITH THEM.
 *
 * <p><b>Nothing books itself.</b> The owner, 19.12.2026 (PDL „Ekran „Takmičari” u administraciji”, chosen with my
 * recommendation): „Uvoz izvoda ne knjiži ništa sam. Sve stavke idu u predlog; pouzdano uparene se potvrđuju jednim
 * klikom („Potvrdi sve pouzdane (N)”).” It overturns the two decisions that booked a line by itself (24.10.2026 by
 * the reference, 26.11.2026 by the name); what they booked is what is RELIABLE now, the one word of
 * {@link WhyALineWaits} that lets a line into {@link #confirmReliable}, and everything else is for a person.
 *
 * <p><b>What stays of 24.10.2026</b> (PDL „Učitavanje izvoda iz banke na ekranu Uplate”):
 * <ul>
 * <li>„Server iz PDF izvoda (AIK banka, račun 105-0000000003284-71) čita svaku uplatu koja potražuje: uplatioca,
 * njegov račun, iznos, šifru plaćanja, svrhu i poziv na broj kad postoji. Isplate (naknade banke) se preskaču."
 * That is {@link AikStatement}.
 * <li>„Server pamti broj izvoda i stavke (da se isti izvod ne knjiži dvaput), a sam PDF ne čuva." The statement and
 * its lines are V74; the file is read in memory here and kept nowhere. A line is known by the bank's order number
 * over every statement, so one payment printed on two statements, or one statement taken twice, is one line:
 * „Ponovni uvoz iste transakcije nije druga stavka” (owner, 20.12.2026).
 * <li>A line that is no membership fee „zatvara se dugmetom „Nije članarina", bez knjiženja; portal pamti ko ju je
 * zatvorio i kad" (owner, 25.10.2026): {@link #setAside}.
 * </ul>
 *
 * <p><b>What a line is, read whenever it is shown and kept nowhere</b> (V127): booked onto a payment, credited to a
 * balance, set aside, „already recorded” (its one member holds the season, owner, 26.10.2026), or waiting with the
 * word of {@link WhyALineWaits} that says whether it is reliable, probably no fee, or for a person and why.
 *
 * <p><b>THE SEASON A CONFIRMATION BUYS IS THE CLOCK'S ON THE DAY OF THE CLICK</b> (PDL, POTVRDJENO 13.09.2026, „dan
 * knjiženja određuje sezonu”, and owner, 20.12.2026, phase 3 (d)): a line taken for a season that is no longer on
 * sale is never reliable.
 *
 * <p><b>Rights:</b> {@link CompetitorApi#OVER_THE_MEMBERS}, the section the payments are worked in (V138), on every route here; a stranger
 * is 401 and a member without the tick 404 (ADL A8).
 */
@RestController
class StatementApi {

	static final String THE_STATEMENT_IS_MISSING = "theStatementIsMissing";

	static final String THE_STATEMENT_IS_TOO_LARGE = "theStatementIsTooLarge";

	static final String THE_FILE_IS_NOT_A_STATEMENT = "theFileIsNotAStatement";

	static final String THE_STATEMENT_IS_OF_ANOTHER_ACCOUNT = "theStatementIsOfAnotherAccount";

	/** A line set aside, unbound or credited that was booked, set aside or credited already. */
	static final String THE_LINE_IS_SETTLED = "theStatementLineIsSettled";

	/** „Odveži stavku” on a line that is not paired with that man (it names nobody else alone, or not him). */
	static final String THE_LINE_IS_NOT_HIS = "theStatementLineIsNotHis";

	/** A line credited to a balance whose man does not hold the season on sale on an exemption. */
	static final String THE_MEMBER_IS_NOT_EXEMPT = "theMemberIsNotExempt";

	/** The group confirmation named no line. */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** What a line is, as the screen is told. */
	static final String BOOKED = "booked";

	/** Credited whole to the balance of an exempt member (owner, 20.12.2026). */
	static final String CREDITED = "credited";

	static final String ALREADY_RECORDED = "alreadyRecorded";

	static final String WAITING = "waiting";

	/** Closed by „Nije članarina", with no payment (owner, 25.10.2026). */
	static final String SET_ASIDE = "setAside";

	/** What one line of the group confirmation came to, beside {@link #BOOKED}. */
	static final String SETTLED = "settled";

	static final String NOT_RELIABLE = "notReliable";

	static final String REFUSED = "refused";

	/**
	 * WHETHER A LINE IS SETTLED, over {@code bank_statement_line} read bare: booked, set aside or credited (V74, V127).
	 * One home, read by every route that settles a line, {@link PaymentApi}'s included.
	 */
	static final String SETTLED_LINE =
			"(payment_id is not null or set_aside_at is not null or credited_at is not null)";

	/** The only money the account the statement is of holds (PDL P8). */
	private static final Currency DINARS = Currency.RSD;

	private final JdbcClient db;

	private final Clock clock;

	private final TransactionTemplate inOneTransaction;

	private final PaymentApi payments;

	private final BalanceBook book;

	private final CurrencyOfMember currencyOf;

	private final PriceRows priceRows;

	private final MemberOfAccount memberOfAccount;

	private final AnActivationConfirmsTheAddress confirming;

	StatementApi(JdbcClient db, Clock clock, TransactionTemplate inOneTransaction, PaymentApi payments,
			BalanceBook book, CurrencyOfMember currencyOf, PriceRows priceRows, MemberOfAccount memberOfAccount,
			AnActivationConfirmsTheAddress confirming) {
		this.db = db;
		this.confirming = confirming;
		this.clock = clock;
		this.inOneTransaction = inOneTransaction;
		this.payments = payments;
		this.book = book;
		this.currencyOf = currencyOf;
		this.priceRows = priceRows;
		this.memberOfAccount = memberOfAccount;
	}

	/** Why a request was refused. */
	record Refused(String reason) {
	}

	/** A member a line may be about. */
	record Candidate(long competitorId, String memberNumber, String firstName, String lastName, String city) {
	}

	/**
	 * One payment of a statement, as it stands.
	 *
	 * @param state        {@link #BOOKED}, {@link #CREDITED}, {@link #ALREADY_RECORDED}, {@link #SET_ASIDE} or
	 *                     {@link #WAITING}
	 * @param member       whom it was booked or credited to, or who already holds the season; null while it waits
	 * @param candidates   while it waits, whom it may be about: the member its reference names, or the members of the
	 *                     payer's name, both namesakes when there are two, and after them every member whose name
	 *                     stands inside the payer's text; never one it was unbound from; empty when nothing names
	 *                     anybody
	 * @param waitsBecause while it waits, the word of {@link WhyALineWaits}; null in every other state
	 */
	record Line(long id, LocalDate dated, int statement, int position, String payer, String payerAccount,
			BigDecimal amount, String currency, String paymentCode, String purpose, String reference, int season,
			String state, Candidate member, List<Candidate> candidates, String waitsBecause) {
	}

	/**
	 * What taking a statement did.
	 *
	 * @param lines every payment on it, as it stands now
	 */
	record Taken(int number, LocalDate dated, List<Line> lines) {
	}

	/** The lines the window showed as reliable and asks to book: „Potvrdi sve pouzdane (N)”. */
	record Confirming(List<Long> lines) {
	}

	/**
	 * What one line of the group confirmation came to.
	 *
	 * @param outcome {@link #BOOKED}; {@link #SETTLED} when it was booked, set aside or credited meanwhile, or is
	 *                no line; {@link #NOT_RELIABLE} when it waits for a person now; {@link #REFUSED} when the
	 *                booking itself said no
	 * @param reason  for {@link #REFUSED}, the booking's own word ({@link PaymentApi}); null otherwise
	 */
	record Outcome(long line, String outcome, String reason) {
	}

	/** A man a line is unbound from, or credited to. */
	record Whom(Long competitorId) {
	}

	/** A line credited to a balance: how much, in what money, to whom. */
	record Credited(long line, long competitorId, BigDecimal amount, String currency) {
	}

	@PostMapping(path = "/api/statements", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> take(@RequestPart(name = "statement", required = false) MultipartFile statement,
			@AuthenticationPrincipal WhoIsAsking.Member asking) throws IOException {

		if (statement == null || statement.isEmpty()) {
			return no(THE_STATEMENT_IS_MISSING);
		}

		/* THE SIZE IS ASKED BEFORE A BYTE IS READ, so a file over it costs nothing past the upload the
		   portal's own multipart cap already bounds. */
		if (statement.getSize() > AikStatement.AT_MOST_BYTES) {
			return no(THE_STATEMENT_IS_TOO_LARGE);
		}

		AikStatement.Read read;

		try {
			read = AikStatement.read(statement.getBytes());
		}
		catch (AikStatement.NotTaken refused) {
			return no(refused.refusal() == AikStatement.Refusal.ANOTHER_ACCOUNT
					? THE_STATEMENT_IS_OF_ANOTHER_ACCOUNT
					: THE_FILE_IS_NOT_A_STATEMENT);
		}

		int season = SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock));

		List<String> orders = read.credits().stream().map(AikStatement.Credit::orderNumber).toList();

		/* AND THE ANSWER IS READ BEFORE THE COMMIT: it asks about each man a line names in a statement of its own, and a
		   deletion that waits for this taking ({@link #keep}) would take one of them between two of those, a 500. */
		return ResponseEntity.ok(inOneTransaction.execute(committing -> {
			keep(read, season, asking);

			return new Taken(read.number(), read.dated(),
					orders.isEmpty() ? List.of() : seen(linesWithOrders(orders)));
		}));
	}

	/**
	 * Every payment of every statement that still waits for a person, oldest statement first, and every one
	 * that is already recorded and not yet closed. Owner, 26.10.2026 (PDL): „Stavka čiji je jedini
	 * predloženi član već član te sezone ne nestaje: ostaje na spisku sa oznakom „Već evidentirano" i
	 * dugmetom „Nije članarina", pa se zatvara sa ko i kad."
	 */
	@GetMapping("/api/statements/lines")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<List<Line>> waiting() {
		return ResponseEntity.ok(stillOpen());
	}

	/**
	 * The lines {@link #waiting()} answers, as one read that other routes may ask too: the list of competitors of
	 * the administration ({@link RosterApi}) names the man a waiting line is paired with, and the deletion of a
	 * registration ({@link ARegistrationIsDeletedApi}) asks whether one is, and both ask this method rather than
	 * writing the state of a line a second time.
	 */
	List<Line> stillOpen() {
		/* NOTHING TO FILTER: a line that is neither booked, set aside nor credited is waiting or already recorded, the
		   two states of an open line. */
		return seen(open());
	}

	/**
	 * EVERY MAN A LINE THAT WAITS IS PAIRED WITH, AND THE LINES: a line that waits and names him alone. „Uplata
	 * zahteva potvrđivanje” in the portal means „stavka izvoda koja je uparena sa čovekom a nije potvrđena” (the
	 * draft the owner gave its author, 19.12.2026), and „uparena nepotvrđena uplata blokira „Obriši prijavu” dok se
	 * ne razreši ili odveže” (owner, 20.12.2026). One home for both: the work list and the deletion.
	 */
	Map<Long, List<Line>> paired() {
		Map<Long, List<Line>> paired = new HashMap<>();

		for (Line line : stillOpen()) {
			if (WAITING.equals(line.state()) && line.candidates().size() == 1) {
				paired.computeIfAbsent(line.candidates().getFirst().competitorId(), any -> new ArrayList<>()).add(line);
			}
		}

		return paired;
	}

	/**
	 * THE LINES THAT NAME A MAN WHO IS ABOUT TO BE DELETED ARE WRITTEN DOWN, AND NOT ONE OF THEM IS TOUCHED (owner,
	 * 20.12.2026, phase 3 (a): „ako se član obriše, stavka ostaje bez kandidata u „Ručnoj proveri””, and not in
	 * „Verovatno nije članarina”, which is a line that never named anybody, phase 3 (e)). Called by the one road that
	 * deletes a member, BEFORE the delete, because who a line names is read off the men that stand.
	 *
	 * <p><b>A row of its own, with no key to anybody, and never a write into the line.</b> Until review of PR 943,
	 * round 3, the deleting wrote the row of the line, and every road that holds a line beside another row (a
	 * confirmation, „Odveži stavku”, a booking for the partner through „Ispravi”) made a new order of locks with it:
	 * three rounds, three cycles, each closed by an order and each order opening the next. Here the deleting only
	 * READS the lines (a plain read takes no lock in Postgres) and INSERTS into
	 * {@code bank_statement_line_man_gone}, which has no foreign key at all: a key to the line would take a share
	 * lock on the line's row with every insert, which is the old write under another name.
	 *
	 * <p><b>What the row holds is the line and the moment, and nothing of him</b>: „Kod izričitog brisanja mora se
	 * ukloniti i članski broj, i obrisati veza broj naspram osobe” (PDL, P23), so neither his name nor his number is
	 * kept to be matched again later; the line itself is a money trace the portal keeps anyway.
	 *
	 * <p><b>A line „Već evidentirano” is one of them</b>: it is not booked, it names him alone, and once he goes it
	 * names nobody, so without the row it would stand under „Verovatno nije članarina” as a line that never named
	 * anybody.
	 *
	 * <p><b>Every line that names him, alone or beside a namesake</b> (review of PR 1062, N2). Who a line names is read
	 * off the men that stand, so once he goes a line can come to name ONE other man, a namesake who was suggested
	 * beside him or a member who registers later under his name, and would read as {@link WhyALineWaits#RELIABLE} for
	 * that man. The row is what keeps it out of the group confirmation ({@link #why}); a person may still confirm it.
	 *
	 * <p><b>A booked line too</b>, because a cancellation gives it back to the lines that wait
	 * ({@code MemberMembershipApi}): booked onto a third man while it names two namesakes, one of them deleted, then
	 * cancelled, it came back reliable for the other (review of e31b5ab2f, S1). Set aside and credited lines are left
	 * out: no route gives either back.
	 *
	 * <p><b>And a line unbound from him</b>: whom a line names is asked here WITHOUT the unbindings (same review). The
	 * row of an unbinding is emptied of the man when he goes ({@code on delete set null}, V127), so afterwards it does
	 * not say from whom.
	 *
	 * <p><b>Named at the moment he goes</b>: names are read and never kept, so a line that stopped naming him before
	 * that, because he was renamed, is not written down. If a person had unbound it from him, the row of that unbinding
	 * is what says so once he is gone, and {@link #LINES} reads it as the same fact (review of ffe41a407, S1).
	 *
	 * <p><b>No statement is taken between this reading and the end of the deletion</b> (same review, N2). A line kept in
	 * that time was shown naming him and was written down by nobody. So the deleting holds the table it writes into in
	 * {@code row exclusive} mode, the mode of its own insert, BEFORE it reads the lines, and the taking of a statement
	 * holds it in {@code share} mode before its first line ({@link #keep}): the two modes wait for each other and
	 * neither waits for itself, so deletions do not queue behind deletions nor statements behind statements. No cycle:
	 * the taking holds only its own new rows and the key of the account that takes it, the deleting took every account
	 * and member it needs before this, and after the lock the taking waits for nothing but another taking.
	 *
	 * <p><b>Whom a line names is asked by the one rule that suggests them</b> ({@link #candidatesFor}), and not through
	 * the word a line waits with, so the deletion of a man does not read the price list (review of PR 943, round 2, N2).
	 * A line that is settled keeps its row and nothing reads it unless it waits again: only lines that are open are told
	 * why they wait. Nothing is written for a man no line names, which is almost every deletion.
	 */
	void writeDownTheLinesPairedWith(long gone) {
		db.sql("lock table bank_statement_line_man_gone in row exclusive mode").update();

		List<Stored> lines = openOrBooked();

		if (lines.isEmpty()) {
			return;
		}

		List<Known> known = everybody();
		Timestamp now = Timestamp.from(clock.instant());

		for (Stored one : lines) {
			if (candidatesFor(one, known).candidates().stream().anyMatch(named -> named.competitorId() == gone)) {
				db.sql("insert into bank_statement_line_man_gone (line_id, gone_at) values (?, ?)")
						.params(one.id(), now).update();
			}
		}
	}

	/**
	 * „NIJE ČLANARINA": THE LINE IS CLOSED WITHOUT A BOOKING, AND WHO CLOSED IT AND WHEN IS KEPT (owner,
	 * 25.10.2026, PDL „Učitavanje izvoda: dva odgovora od 25.10.2026").
	 *
	 * <p>The line is taken {@code for update}, the lock {@link PaymentApi} takes on it when „Potvrdi" books
	 * it, so the two cannot both settle one line: whichever comes second finds it settled. A line nobody
	 * kept is answered 404, as an address that does not exist.
	 */
	@PostMapping("/api/statements/lines/{id}/set-aside")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> setAside(@PathVariable long id, @AuthenticationPrincipal WhoIsAsking.Member asking) {
		return inOneTransaction.execute(committing -> {
			Optional<Boolean> settled = settledUnderLock(id);

			if (settled.isEmpty()) {
				return ResponseEntity.notFound().build();
			}

			if (settled.get()) {
				return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(THE_LINE_IS_SETTLED));
			}

			db.sql("update bank_statement_line set set_aside_at = ?, set_aside_by = ?, set_aside_by_name = ?"
							+ " where id = ?")
					.params(Timestamp.from(clock.instant()), asking.account(),
							memberOfAccount.nameOf(asking.account()), id)
					.update();

			return ResponseEntity.noContent().build();
		});
	}

	/**
	 * „POTVRDI SVE POUZDANE (N)”: EVERY LINE THE WINDOW SHOWED AS RELIABLE AND THAT STILL IS, BOOKED, EACH IN ITS OWN
	 * TRANSACTION, WITH AN OUTCOME FOR EACH (owner, 19.12.2026; the plan of the screen: „grupna potvrda daje ishod za
	 * svaku stavku”, „Stavka proknjižena pojedinačno dok je prozor otvoren ne ulazi više u grupnu potvrdu”).
	 *
	 * <p><b>Only the lines the request names</b>, never „every line that is reliable now”: N is what the person saw,
	 * and a line that became reliable after the window was drawn was not looked at.
	 *
	 * <p><b>Asked again under the locks.</b> The line is read once to learn whom it is about, then his row and the
	 * line are taken {@code for update} in the order every booking takes them ({@link PaymentApi}), and the line is
	 * read again: if it is no longer reliable, or reliable for somebody else, it is left for a person.
	 *
	 * <p><b>One body of booking</b>: {@link PaymentApi#booked}, the one „Potvrdi” books through, with what the
	 * statement printed (the amount in whole dinars, the reference, {@code ips}, nothing off the balance, as the
	 * booking by itself was until 19.12.2026), so the guards of one surplus a line and of the line bound to the
	 * payment it found (owner, 20.12.2026, 1d and 1e) hold here as they hold there.
	 */
	@PostMapping("/api/statements/lines/confirm-reliable")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> confirmReliable(@RequestBody Confirming typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {
		if (typed.lines() == null || typed.lines().isEmpty() || typed.lines().contains(null)) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		List<Outcome> outcomes = new ArrayList<>();

		for (long line : new java.util.LinkedHashSet<>(typed.lines())) {
			outcomes.add(confirming.withItsLetters(inOneTransaction, committing -> confirmedOne(line, asking)));
		}

		return ResponseEntity.ok(outcomes);
	}

	private Outcome confirmedOne(long id, WhoIsAsking.Member asking) {
		/* THE FREEZE FIRST, as every booking takes it ({@link ASeasonBegins#holdTheFreezeStill}). */
		ASeasonBegins.holdTheFreezeStill(db);

		Optional<Line> line = openLine(id);
		Long held = null;

		/* THE MAN AND THE LINE ARE HELD, AND WHOM THE LINE IS ABOUT IS READ AGAIN. A line with no reference is about the
		   member who carries the payer's name, so a rename while this waited for him can make it another man's. Then
		   everything is let go and taken again from the start, the shape of `MembersHeldInTheOrderOfTheirKeys`: with
		   the first man and the line in hand, the booking would reach for the second one's account and row after
		   them, which against a deletion of the second was `deadlock detected` (finding N4 of the review of
		   PR 953). */
		while (reliable(line) && !java.util.Objects.equals(held, whomItNames(line))) {
			if (held != null) {
				db.sql("rollback to savepoint before_its_man_was_held").update();
			}

			db.sql("savepoint before_its_man_was_held").update();
			held = whomItNames(line);

			/* OPTIONAL: the man this line names may have been deleted while this waited for his row (review of PR 943,
			   round 2, V1): the deleting holds the row of the member first, and what it leaves behind is a line that names
			   nobody, which the reading below answers as not reliable. */
			book.holdHisAccountAndTheOlderReferrerFirst(held);
			db.sql("select id from competitor where id = ? for update").param(held).query(Long.class).optional();
			db.sql("select id from bank_statement_line where id = ? for update").param(id).query(Long.class).single();

			line = openLine(id);
		}

		if (line.isEmpty()) {
			return new Outcome(id, SETTLED, null);
		}

		if (!reliable(line)) {
			return new Outcome(id, NOT_RELIABLE, null);
		}

		ResponseEntity<?> answer = payments.booked(new PaymentApi.Confirm(
				held, wholeDinars(line.get().amount()), false, "ips",
				line.get().reference(), id), line.get().reference(), asking);

		if (answer.getStatusCode() == HttpStatus.CREATED) {
			return new Outcome(id, BOOKED, null);
		}

		return new Outcome(id, REFUSED, ((PaymentApi.Refused) java.util.Objects.requireNonNull(answer.getBody())).reason());
	}

	private static boolean reliable(Optional<Line> line) {
		return line.filter(one -> WhyALineWaits.RELIABLE.equals(one.waitsBecause())).isPresent();
	}

	/** The one man a reliable line is about. */
	private static long whomItNames(Optional<Line> line) {
		return line.orElseThrow().candidates().getFirst().competitorId();
	}

	/**
	 * „ODVEŽI STAVKU”: THE LINE IS UNBOUND FROM THE MAN IT IS PAIRED WITH AND RETURNS TO „RUČNA PROVERA”, WITH WHO AND
	 * WHEN AND NO REASON ASKED (owner, 20.12.2026). From then on the line does not name him, and so neither the work
	 * list nor the deletion of his registration waits on it.
	 *
	 * <p>Only a line that waits and is paired with exactly this man: the decision is about „uparena uplata”, and a
	 * line naming two namesakes is paired with nobody. The line is taken {@code for update}, the lock every booking
	 * and „Nije članarina” take on it.
	 *
	 * <p><b>His row first, then the line</b>, the order every booking takes them in ({@link PaymentApi#booked}). The
	 * row this writes names him by a foreign key, so it needs his row too, and taken in the other order (the line,
	 * then his row through the key) it waited for a deletion of him that had begun: a cycle while the deletion wrote
	 * the line (review of PR 943, round 3, V1), and a foreign key refused with a 500 once it no longer did (round 2,
	 * S2, measured before the deletion wrote anything). Held first, it waits for the deletion to end and then finds a
	 * line that no longer names him, which is a refusal in order.
	 */
	@PostMapping("/api/statements/lines/{id}/unbind")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> unbind(@PathVariable long id, @RequestBody Whom typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {
		if (typed.competitorId() == null) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		return inOneTransaction.execute(committing -> {
			/* OPTIONAL: a man who is gone, or never was, is no row to hold; the line below then names somebody else
			   or nobody, and is refused as not his. */
			db.sql("select id from competitor where id = ? for update").param(typed.competitorId()).query(Long.class)
					.optional();

			Optional<Boolean> settled = settledUnderLock(id);

			if (settled.isEmpty()) {
				return ResponseEntity.notFound().build();
			}

			if (settled.get()) {
				return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(THE_LINE_IS_SETTLED));
			}

			/* NOT SETTLED, SO IT IS AMONG THE LINES THAT ARE OPEN, waiting or already recorded. */
			Line line = openLine(id).orElseThrow();

			if (!WAITING.equals(line.state()) || line.candidates().size() != 1
					|| line.candidates().getFirst().competitorId() != typed.competitorId()) {
				return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(THE_LINE_IS_NOT_HIS));
			}

			db.sql("insert into bank_statement_line_unbound (line_id, competitor_id, unbound_at, unbound_by,"
							+ " unbound_by_name) values (?, ?, ?, ?, ?)")
					.params(id, typed.competitorId(), Timestamp.from(clock.instant()), asking.account(),
							memberOfAccount.nameOf(asking.account()))
					.update();

			return ResponseEntity.noContent().build();
		});
	}

	/**
	 * THE PAYMENT OF A MEMBER EXEMPT FROM THE FEE GOES WHOLE ONTO HIS BALANCE, AND THE EXEMPTION STAYS (owner,
	 * 20.12.2026: „Uplata od člana koji je za tu sezonu već oslobođen: „Potvrdi” predlaže da ceo iznos uđe u njegov
	 * balans kao kredit, a oslobođenje ostaje.”, and of phase 3 (f): „poništavanje takvog kredita je ručna ispravka
	 * knjige”, a boundary and no route).
	 *
	 * <ul>
	 * <li><b>The season is the one on sale on the day of the click</b> (13.09.2026, phase 3 (d)), and he must hold it
	 * on an exemption; anything else is the booking of a payment, which is {@link PaymentApi}'s.
	 * <li><b>In whole dinars, rounded down</b>, as „Potvrdi” books a line (owner, 26.10.2026), and only to a member
	 * who is billed in dinars, the money of the account (PDL P8).
	 * <li><b>One surplus a line</b> (V126): the credit is a surplus of the line in the book, so a line that gave one
	 * already is refused by the schema and answered here, taken back to the savepoint.
	 * <li><b>The line says when and by whom it was credited</b> (V127), which settles it; the line of his book names
	 * the line (V126), and that is whom it went to.
	 * <li><b>No message to him</b>: none is approved for it, and a credit is no change of his membership (my
	 * reasoning).
	 * </ul>
	 *
	 * <p>The locks are a booking's: the freeze, his row, the line ({@link PaymentApi}).
	 */
	@PostMapping("/api/statements/lines/{id}/to-the-balance")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> toTheBalance(@PathVariable long id, @RequestBody Whom typed,
			@AuthenticationPrincipal WhoIsAsking.Member asking) {
		if (typed.competitorId() == null) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		return inOneTransaction.execute(committing -> {
			ASeasonBegins.holdTheFreezeStill(db);

			if (db.sql("select id from competitor where id = ? for update").param(typed.competitorId())
					.query(Long.class).optional().isEmpty()) {
				return PaymentApi.no(HttpStatus.BAD_REQUEST, PaymentApi.THE_COMPETITOR_DOES_NOT_EXIST);
			}

			Optional<Boolean> settled = settledUnderLock(id);

			if (settled.isEmpty()) {
				return PaymentApi.no(HttpStatus.BAD_REQUEST, PaymentApi.THE_STATEMENT_LINE_IS_NOT_KNOWN);
			}

			if (settled.get()) {
				return PaymentApi.no(HttpStatus.CONFLICT, PaymentApi.THE_STATEMENT_LINE_IS_SETTLED);
			}

			int season = SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock));

			boolean exempt = Boolean.TRUE.equals(db.sql("select exists(select 1 from membership where competitor_id = ?"
							+ " and season = ? and basis = 'feeExempt')")
					.params(typed.competitorId(), season).query(Boolean.class).single());

			if (!exempt) {
				return PaymentApi.no(HttpStatus.CONFLICT, THE_MEMBER_IS_NOT_EXEMPT);
			}

			if (currencyOf.of(typed.competitorId()) != DINARS) {
				return PaymentApi.no(HttpStatus.BAD_REQUEST, PaymentApi.THE_MEMBER_DOES_NOT_PAY_IN_DINARS);
			}

			BigDecimal amount = wholeDinars(db.sql("select amount from bank_statement_line where id = ?").param(id)
					.query(BigDecimal.class).single());

			db.sql("savepoint before_the_credit").update();

			String name = memberOfAccount.nameOf(asking.account());

			try {
				book.creditedAnOverpayment(typed.competitorId(), season, new Balance.Money(amount, DINARS), id,
						asking.account(), name);
			}
			catch (BalanceBook.ALineGaveItsSurplus refused) {
				db.sql("rollback to savepoint before_the_credit").update();

				return PaymentApi.no(HttpStatus.CONFLICT, PaymentApi.THE_STATEMENT_LINE_HAS_GIVEN_ITS_SURPLUS);
			}

			db.sql("release savepoint before_the_credit").update();
			db.sql("update bank_statement_line set credited_at = ?, credited_by = ?, credited_by_name = ? where id = ?")
					.params(Timestamp.from(clock.instant()), asking.account(), name, id).update();

			return ResponseEntity.status(HttpStatus.CREATED)
					.body(new Credited(id, typed.competitorId(), amount, DINARS.name()));
		});
	}

	/** Whether the line is settled, with the line taken {@code for update}; empty when there is no such line. */
	private Optional<Boolean> settledUnderLock(long id) {
		return db.sql("select " + SETTLED_LINE + " from bank_statement_line where id = ? for update")
				.param(id).query(Boolean.class).optional();
	}

	/**
	 * The line as {@link #stillOpen} answers it, or empty when it is settled or no line.
	 *
	 * <p><b>Only this line is asked why it waits</b>, over the same reading of the others that counts two lines of
	 * one man ({@link #seen}). Asked of every open line, the group confirmation did that twice for each of its own:
	 * measured 27.12.2026, a hundred lines took 40 s and 250 took 161 s, past the 60 s the proxy waits, so the
	 * outcomes were lost.
	 */
	private Optional<Line> openLine(long id) {
		return seen(open().stream().filter(line -> line.id() == id).toList()).stream().findFirst();
	}

	/** In whole dinars, rounded down: the paras are not followed (owner, 26.10.2026). */
	private static BigDecimal wholeDinars(BigDecimal amount) {
		return amount.setScale(0, RoundingMode.FLOOR);
	}

	/**
	 * The statement and its new lines written, and nothing booked (owner, 19.12.2026).
	 *
	 * <p><b>IN THE ORDER OF THE ORDER NUMBERS AND NOT OF THE FILE</b>, because `bank_statement_line_one_order_once`
	 * (V74) is one number for the whole table and `on conflict do nothing` WAITS for an uncommitted line of another
	 * statement that carries the same number. Two statements that share two numbers and print them in opposite
	 * orders are a cycle: each holds the first and waits for the second. Measured on PostgreSQL 18 with the same
	 * statements in two sessions: `deadlock detected` after one second (PENDING, PR 843, 28.11.2026). Taken in one
	 * order by both, the second waits for the first and then finds the lines already kept. The `position` is each
	 * line's own and does not follow the order they are inserted in.
	 *
	 * <p><b>AND NOT WHILE A MEMBER IS BEING DELETED</b> ({@link #writeDownTheLinesPairedWith}): the first line waits for
	 * every deletion that has read the lines, and a deletion waits for the last. So a statement is taken before he goes,
	 * and its lines that name him are written down, or after, and none of them ever named him.
	 */
	private void keep(AikStatement.Read read, int season, WhoIsAsking.Member asking) {
		db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by, loaded_by_name)"
						+ " values (?, ?, ?, ?, ?, ?) on conflict do nothing")
				.params(read.account(), read.number(), read.dated(), Timestamp.from(clock.instant()), asking.account(),
						memberOfAccount.nameOf(asking.account()))
				.update();

		long statementId = db.sql("select id from bank_statement where account = ? and number = ? and dated = ?")
				.params(read.account(), read.number(), read.dated())
				.query(Long.class).single();

		db.sql("lock table bank_statement_line_man_gone in share mode").update();

		List<AikStatement.Credit> inTheOrderOfTheNumbers = read.credits().stream()
				.sorted(Comparator.comparing(AikStatement.Credit::orderNumber)).toList();

		for (AikStatement.Credit credit : inTheOrderOfTheNumbers) {
			db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, payer_account,"
							+ " amount, payment_code, purpose, reference, season)"
							+ " values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict do nothing")
					.params(statementId, credit.position(), credit.orderNumber(), credit.payer(),
							credit.payerAccount(), credit.amount(), credit.paymentCode(), credit.purpose(),
							credit.reference(), season)
					.update();
		}
	}

	/** What the label „Očekivan iznos" says a member born on this day sends for this season, in dinars. */
	private BigDecimal expectedOf(LocalDate born, int season) {
		LocalDate today = LocalDate.ofInstant(clock.instant(), SeasonClock.ZONE);

		return MembershipPrice.on(priceRows.all(), today, born.getYear(), season, DINARS).expected();
	}

	/**
	 * A line as V74 and V127 hold it.
	 *
	 * @param bookedTo whose payment or credit it is, and null when it names none OR when its member has since been
	 *                 deleted: since V79 the payment outlives him without a pointer at him (PDL, 29.10.2026), so the
	 *                 line stays booked and there is nobody left to draw beside it
	 * @param pairedMemberLeft whether a man this line was about is gone: it named him the moment he was deleted
	 *                         ({@link #writeDownTheLinesPairedWith}), or a person had unbound it from him, whatever it
	 *                         named by then (review of ffe41a407, S1: he was renamed first, or the number in its
	 *                         reference was given to another member). The row of an unbinding says that by itself, its
	 *                         man emptied when he goes (V127), for the deletions before this was read too
	 */
	private record Stored(long id, LocalDate dated, int statement, int position, String payer,
			String payerAccount, BigDecimal amount, String paymentCode, String purpose, String reference,
			int season, boolean booked, boolean credited, Long bookedTo, boolean setAside, boolean pairedMemberLeft) {
	}

	private static final String LINES = "select l.id, s.dated, s.number, l.position, l.payer, l.payer_account,"
			+ " l.amount, l.payment_code, l.purpose, l.reference, l.season,"
			/* WHOM IT WENT TO: the payment's man, or for a credited line the man of the surplus that names it (V126). */
			+ " coalesce(p.competitor_id, case when l.credited_at is not null then (select b.competitor_id from"
			+ " balance_entry b where b.statement_line_id = l.id and b.reason = 'overpayment' order by b.id desc"
			+ " limit 1) end),"
			+ " l.set_aside_at is not null, l.payment_id is not null, l.credited_at is not null,"
			+ " exists (select 1 from bank_statement_line_man_gone g where g.line_id = l.id)"
			+ " or exists (select 1 from bank_statement_line_unbound u where u.line_id = l.id and u.competitor_id is null)"
			+ " from bank_statement_line l"
			+ " join bank_statement s on s.id = l.statement_id"
			+ " left join payment p on p.id = l.payment_id";

	private static Stored stored(java.sql.ResultSet row, int i) throws java.sql.SQLException {
		/* ASKED OF THE COLUMN ITSELF, because `wasNull` answers about whichever column was read last. */
		Long bookedTo = row.getObject(12, Long.class);

		return new Stored(row.getLong(1), row.getDate(2).toLocalDate(), row.getInt(3), row.getInt(4),
				row.getString(5), row.getString(6), row.getBigDecimal(7), row.getString(8), row.getString(9),
				row.getString(10), row.getInt(11), row.getBoolean(14), row.getBoolean(15), bookedTo,
				row.getBoolean(13), row.getBoolean(16));
	}

	private List<Stored> linesWithOrders(List<String> orders) {
		return db.sql(LINES + " where l.order_number = any (?) order by s.dated, s.number, l.position")
				.param(orders.toArray(String[]::new))
				.query(StatementApi::stored).list();
	}

	/** Every line that is neither booked, set aside nor credited, oldest statement first. */
	private List<Stored> open() {
		return db.sql(LINES + " where l.payment_id is null and l.set_aside_at is null and l.credited_at is null"
						+ " order by s.dated, s.number, l.position")
				.query(StatementApi::stored).list();
	}

	/** Every line that waits or may wait again: the open ones, and the booked ones a cancellation gives back. */
	private List<Stored> openOrBooked() {
		return db.sql(LINES + " where l.set_aside_at is null and l.credited_at is null")
				.query(StatementApi::stored).list();
	}

	/**
	 * Every man every line was unbound from (V127), and a line that was unbound from a man since deleted has its entry
	 * with that man missing: the row stays when he goes, with his key emptied.
	 */
	private Map<Long, Set<Long>> unbound() {
		Map<Long, Set<Long>> unbound = new HashMap<>();

		db.sql("select line_id, competitor_id from bank_statement_line_unbound")
				.query((row, i) -> {
					Set<Long> from = unbound.computeIfAbsent(row.getLong(1), any -> new HashSet<>());
					Long man = row.getObject(2, Long.class);

					if (man != null) {
						from.add(man);
					}

					return from;
				})
				.list();

		return unbound;
	}

	/**
	 * A line that is not settled, before the question „why does it wait” is asked of it.
	 *
	 * @param suggested whom it may be about, never a man it was unbound from
	 * @param unbound   whether it stands unbound: from a man who stands, or from one since deleted when it now names
	 *                  nobody
	 */
	private record Open(Stored line, Suggested suggested, boolean unbound, boolean alreadyRecorded) {
	}

	/**
	 * Each line as the screen is told it: booked, credited, set aside, already settled by the member it is about, or
	 * waiting with whom it may be about and the word of {@link WhyALineWaits}.
	 *
	 * <p><b>Two lines of one man and one season are asked over EVERY line that waits</b>, not only over those asked
	 * about here: a statement taken today and a line of an earlier one that waits for the same man are two lines
	 * (owner, 20.12.2026, „Dve različite stavke izvoda za istog takmičara i istu sezonu idu obe na ručnu proveru”).
	 */
	private List<Line> seen(List<Stored> lines) {
		if (lines.isEmpty()) {
			return List.of();
		}

		List<Known> known = everybody();
		Map<Long, Set<Long>> unbound = unbound();
		Set<String> held = memberships();
		int onSale = SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock));

		/* HOW MANY LINES THAT WAIT ARE PAIRED WITH ONE MAN IN ONE SEASON, the man a line names alone. */
		Map<String, Integer> pairs = new HashMap<>();

		for (Stored one : open()) {
			pairedWith(read(one, known, unbound, held)).ifPresent(man -> pairs.merge(pairOf(man, one.season()), 1,
					Integer::sum));
		}

		return lines.stream().map(one -> {
			/* BOOKED IS A FACT ABOUT THE LINE, AND WHOSE IS A FACT ABOUT THE PAYMENT. Read off the payment's
			   member, a line booked to somebody since deleted read as waiting in the answer to a statement
			   taken again, while the queue, which asks the line, left it out. */
			if (one.booked() || one.credited()) {
				return line(one, one.booked() ? BOOKED : CREDITED,
						one.bookedTo() == null ? null : find(known, one.bookedTo()), List.of(), null);
			}

			if (one.setAside()) {
				return line(one, SET_ASIDE, null, List.of(), null);
			}

			Open read = read(one, known, unbound, held);

			if (read.alreadyRecorded()) {
				return line(one, ALREADY_RECORDED, read.suggested().candidates().getFirst(), List.of(), null);
			}

			return line(one, WAITING, null, read.suggested().candidates(), why(read, known, onSale, pairs));
		}).toList();
	}

	/**
	 * THE ONE MAN A LINE THAT IS NOT SETTLED IS PAIRED WITH: it waits (it is not „already recorded”) and names him
	 * alone. Asked by the count of two lines of one man ({@link #seen}); {@link #paired} reads the same off the line it
	 * answers (state {@code waiting} and one candidate).
	 */
	private static Optional<Long> pairedWith(Open read) {
		List<Candidate> candidates = read.suggested().candidates();

		return read.alreadyRecorded() || candidates.size() != 1 ? Optional.empty()
				: Optional.of(candidates.getFirst().competitorId());
	}

	private static String pairOf(long competitorId, int season) {
		return competitorId + "|" + season;
	}

	/**
	 * Whom a line that is not settled may be about, never a man it was unbound from, and whether its one member holds
	 * the season it was taken for. ALREADY RECORDED ONLY WHEN THE LINE IS ABOUT ONE MEMBER, and he holds the season
	 * on whatever basis: two namesakes are a question a person answers, whichever of them has paid. And not when that
	 * one member's name was found only inside the payer's text (owner, 27.11.2026): „stavka čeka i nudi „Drugi
	 * član", a ne „Već evidentirano", jer adresa ume da nosi ime aktivnog člana dok je uplatio neko drugi."
	 */
	private Open read(Stored one, List<Known> known, Map<Long, Set<Long>> unbound, Set<String> held) {
		Set<Long> from = unbound.getOrDefault(one.id(), Set.of());
		Suggested suggested = candidatesFor(one, from.isEmpty() ? known
				: known.stream().filter(k -> !from.contains(k.candidate().competitorId())).toList());
		List<Candidate> candidates = suggested.candidates();

		/* UNBOUND FROM A MAN WHO STANDS, or from one who has gone and nobody is named now: a line that names somebody
		   else since is read as it stands, as it was before the row outlived him (V127, review of PR 943, N3). */
		boolean unboundNow = !from.isEmpty() || unbound.containsKey(one.id()) && candidates.isEmpty();

		return new Open(one, suggested, unboundNow, candidates.size() == 1 && !suggested.onlyInsideTheText()
				&& held.contains(pairOf(candidates.getFirst().competitorId(), one.season())));
	}

	/**
	 * THE WORD A LINE THAT WAITS IS TOLD WITH, the first check below that sends it to a person, or
	 * {@link WhyALineWaits#RELIABLE} when none does. Whom a reliable line is about is exactly whom the decisions that
	 * booked by themselves named: the member a reference of the season names (24.10.2026), and without a reference
	 * the one member with a number who IS the payer's name, with no other name in the payer's text (26.11.2026,
	 * 27.11.2026). A line with a reference is never read by the name: „Sve ostalo (manji ili veći iznos, nepoznat
	 * broj) ide na ručnu potvrdu".
	 */
	private String why(Open read, List<Known> known, int onSale, Map<String, Integer> pairs) {
		Stored one = read.line();

		if (read.unbound()) {
			return WhyALineWaits.UNBOUND;
		}

		if (read.suggested().candidates().isEmpty()) {
			return one.pairedMemberLeft() ? WhyALineWaits.PAIRED_MEMBER_LEFT : WhyALineWaits.NOBODY_NAMED;
		}

		Candidate who;

		if (one.reference() != null) {
			Optional<Candidate> named = PaymentApi.A_REFERENCE.matcher(one.reference()).matches()
					? known.stream().map(Known::candidate)
							.filter(k -> one.reference().substring(4).equals(k.memberNumber())).findFirst()
					: Optional.empty();

			if (named.isEmpty()) {
				return WhyALineWaits.UNKNOWN_REFERENCE;
			}

			if (Integer.parseInt(one.reference().substring(0, 4)) != one.season()) {
				return WhyALineWaits.ANOTHER_SEASON;
			}

			who = named.get();
		}
		else {
			ByName byName = ByName.of(one.payer(), known);

			if (byName.whole().size() != 1 || !byName.inside().isEmpty()) {
				return WhyALineWaits.NO_REFERENCE;
			}

			if (byName.whole().getFirst().memberNumber() == null) {
				return WhyALineWaits.NO_NUMBER;
			}

			who = byName.whole().getFirst();
		}

		if (one.season() != onSale) {
			return WhyALineWaits.NOT_THE_SEASON_ON_SALE;
		}

		/* HIS MONEY AND HIS BIRTH YEAR COME FROM THE READING THAT NAMED HIM ({@link #everybody}), never asked again
		   one man at a time: a man deleted between the two would answer the whole request 404 or 500. */
		Known him = known.stream().filter(k -> k.candidate().equals(who)).findFirst().orElseThrow();

		if (him.billedIn() != DINARS) {
			return WhyALineWaits.NOT_IN_DINARS;
		}

		if (one.amount().compareTo(expectedOf(him.born(), onSale)) != 0) {
			return WhyALineWaits.NOT_THE_EXPECTED_AMOUNT;
		}

		/* „ako osoba za istu sezonu već ima aktivno članstvo, evidentiranu uplatu ili oslobođenje, nova stavka ide na
		   ručnu proveru” (owner, 19.12.2026): a membership made the line „already recorded” above, so what is left is a
		   payment without one (a season he left) and a cancelled one (phase 3 (c)). */
		List<String> payments = db.sql("select state from payment where competitor_id = ? and season = ?")
				.params(who.competitorId(), one.season()).query(String.class).list();

		if (payments.contains("recorded")) {
			return WhyALineWaits.A_PAYMENT_STANDS;
		}

		if (payments.contains("cancelled")) {
			return WhyALineWaits.A_CANCELLED_PAYMENT;
		}

		if (pairs.getOrDefault(pairOf(who.competitorId(), one.season()), 0) > 1) {
			return WhyALineWaits.TWO_LINES;
		}

		/* NEVER RELIABLE ONCE A MAN IT NAMED AT THE MOMENT OF HIS DELETION IS GONE (review of PR 1062, N2), whether
		   it waited, was booked or was unbound from him then ({@link #writeDownTheLinesPairedWith}), NOR ONCE A MAN A
		   PERSON UNBOUND IT FROM IS, whatever it named when he went. Asked last, so a line that has another reason to
		   wait keeps saying that one. */
		if (one.pairedMemberLeft()) {
			return WhyALineWaits.PAIRED_MEMBER_LEFT;
		}

		return WhyALineWaits.RELIABLE;
	}

	/**
	 * Whom a waiting line may be about.
	 *
	 * @param candidates        the member its reference names when it names one, whatever season it
	 *                          names, and otherwise the members of the payer's name ({@link ByName#all})
	 * @param onlyInsideTheText whether they were all found only inside the payer's text, which a line
	 *                          never reads as „already recorded" (owner, 27.11.2026)
	 */
	private record Suggested(List<Candidate> candidates, boolean onlyInsideTheText) {
	}

	private static Suggested candidatesFor(Stored line, List<Known> everybody) {
		if (line.reference() != null && PaymentApi.A_REFERENCE.matcher(line.reference()).matches()) {
			String number = line.reference().substring(4);
			List<Candidate> named = everybody.stream().map(Known::candidate)
					.filter(one -> number.equals(one.memberNumber())).toList();

			if (!named.isEmpty()) {
				return new Suggested(named, false);
			}
		}

		ByName byName = ByName.of(line.payer(), everybody);

		return new Suggested(byName.all(), byName.whole().isEmpty());
	}

	/**
	 * WHOM A PAYER'S NAME IS ABOUT, asked in one place by the suggestion ({@link #candidatesFor}) and by the word a
	 * line waits with ({@link #why}), so the two cannot part.
	 *
	 * @param whole  every member the payer, as far as the first comma, IS ({@link PayerName#names})
	 * @param inside every OTHER member whose name stands inside the whole payer field
	 *               ({@link PayerName#inside})
	 */
	private record ByName(List<Candidate> whole, List<Candidate> inside) {

		static ByName of(String payer, List<Known> everybody) {
			String name = PayerName.folded(PayerName.of(payer));
			List<String> words = PayerName.wordsOf(payer);
			List<Candidate> whole = everybody.stream()
					.filter(one -> PayerName.names(name, one.folded())).map(Known::candidate).toList();

			return new ByName(whole, everybody.stream()
					.filter(one -> !whole.contains(one.candidate()) && PayerName.inside(words, one.folded()))
					.map(Known::candidate).toList());
		}

		/** The whole name's members first, then the rest: the order the line suggests them in. */
		List<Candidate> all() {
			List<Candidate> all = new ArrayList<>(whole);
			all.addAll(inside);

			return List.copyOf(all);
		}
	}

	/**
	 * Every man and season there is a membership of, on whatever basis, as {@link #pairOf} writes the two: read
	 * once for all the lines, not once a line.
	 */
	private Set<String> memberships() {
		return new HashSet<>(db.sql("select competitor_id, season from membership where competitor_id is not null")
				.query((row, i) -> pairOf(row.getLong(1), row.getInt(2))).list());
	}

	/**
	 * A member with his name folded ONCE, for the whole statement: the payer's name is asked of every member for
	 * every line, and folding it there made the comparison 305 to 538 ms for a hundred lines and six hundred
	 * members, inside the write transaction (PENDING, security review of PR 843, S4, 28.11.2026).
	 */
	record Known(Candidate candidate, PayerName.Member folded, LocalDate born, Currency billedIn) {
	}

	private static Candidate find(List<Known> everybody, long competitorId) {
		return everybody.stream().map(Known::candidate).filter(one -> one.competitorId() == competitorId).findFirst()
				.orElseThrow();
	}

	private static Line line(Stored one, String state, Candidate member, List<Candidate> candidates,
			String waitsBecause) {
		return new Line(one.id(), one.dated(), one.statement(), one.position(), one.payer(), one.payerAccount(),
				one.amount(), DINARS.name(), one.paymentCode(), one.purpose(), one.reference(), one.season(), state,
				member, candidates, waitsBecause);
	}

	/**
	 * Every member, with what tells two of one name apart: the number and the town, the two a row of the
	 * screen Takmičari carries ({@link RosterApi}). And with what the word of a line asks about a man, his
	 * birth date and the money he is billed in, in the same statement, so one reading answers for one state
	 * of him.
	 */
	private List<Known> everybody() {
		return db.sql("select c.id, c.member_number, c.first_name, c.last_name,"
						+ " coalesce(town.name, c.city) as city, c.birth_date, " + CurrencyOfMember.HIS_COUNTRY
						+ CurrencyOfMember.OF_A_COMPETITOR
						+ " order by c.last_name, c.first_name, c.id")
				.query((row, i) -> new Known(new Candidate(row.getLong(1), row.getString(2), row.getString(3),
						row.getString(4), row.getString(5)),
						PayerName.member(row.getString(3), row.getString(4)), row.getDate(6).toLocalDate(),
						Currency.of(row.getString(7))))
				.list();
	}

	private static ResponseEntity<Refused> no(String reason) {
		return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(new Refused(reason));
	}
}
