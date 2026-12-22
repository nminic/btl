package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * THE SCREEN „TAKMIČARI” OF THE ADMINISTRATION, ONE ROW PER COMPETITOR (owner, 19.12.2026, PDL „Ekran
 * „Takmičari” u administraciji”, phase 1 of five).
 *
 * <p><b>Who is on it.</b> Everybody who registered himself (an account with a competitor of its own) and
 * everybody ever given a member number, once each: „Svaki takmičar, uključujući osobe sa nepotvrđenom
 * prijavom, pojavljuje se u tačno jednom redu” (the owner's specification). That is the union of the two
 * lists the old screens read until they went in phase 5d (PDL P7), the members (a number) and who owes (an
 * account), and nothing else: the imported history of races has competitors with neither, and „NIKO SE NE DOVODI U PORTAL
 * DOK SE SAM NE PRIJAVI” (owner, 27.09.2026) keeps them off.
 *
 * <p><b>WHAT IS SERVED IS DECIDED BY THE RIGHTS OF THE READER, COLUMN BY COLUMN, AND ON THE SERVER.</b>
 * Owner, 19.12.2026, chosen between offered outcomes with the assistant's recommendation: „Moderator vidi
 * samo kolone svog prava. Pravo samo nad Trkačkim profilom: ime i kolona Profil (i filter za profil);
 * telefon, članstvo, preporuke, balans i komunikacija se ne crtaju i server ih ne šalje.” And of the same
 * day: „Prava po koloni važe i za operativne i standardne filtere, brojače, sortiranje, prozore i rute”.
 * So a group of fields the reader has no right to is ABSENT from the answer, never blank, and so are the
 * tasks of the work list that belong to another right. Which right opens which group is written once, on
 * {@link Rights}; where the decisions do not name a group's right, the choice is the assistant's reasoning
 * and is said there.
 *
 * <p><b>No {@link RightIsNeeded}, for {@link VerificationApi}'s reason.</b> That annotation asks for one
 * code, and here any of three opens the route while each opens a different part of every row. A reader who
 * holds none of the three is answered 404 down the road an address that is not there takes, so the route is
 * named in {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT} with that reason. A visitor is answered 401
 * by the chain, the address not being on {@code ApiSecurity.READ_BY_ANYBODY}.
 *
 * <p><b>No paging</b> (owner, 19.12.2026: „Mislim da nam nije potrebna serverska paginacija.”): the whole
 * list in one answer, and the screen filters, sorts and counts over all of it.
 */
@RestController
class RosterApi {

	/** The right over the members, the right the old screen „Članovi” asks. */
	static final String MEMBERS = CompetitorApi.OVER_THE_MEMBERS;

	/** The right over the payments, the right the old screen „Uplate” asks. */
	static final String PAYMENTS = "queue:payments";

	/** The right over the profiles, the right the old screen „Trkački profil” asks. */
	static final String PROFILES = "queue:profiles";

	/**
	 * THE DAY AN ACCOUNT REGISTERED BEFORE THE DAY WAS KEPT IS SHOWN AS. Owner, 19.12.2026: „Nalog bez
	 * zapisanog datuma registracije (registrovan pre nego što se datum čuvao, 24.10.2026) pokazuje u koloni
	 * Datum prijave „23.10.2026.””. Written here and nowhere else, so the column and the age of a
	 * registration read one day.
	 */
	static final LocalDate BEFORE_THE_DAY_WAS_KEPT = LocalDate.of(2026, 10, 23);

	/**
	 * How long after registering a man who has not paid enters the work list as a reminder (owner,
	 * 19.12.2026: „Podsetnik za uplatu ulazi u „Zahteva akciju” 7 dana posle registracije”).
	 */
	static final int DAYS_BEFORE_A_REMINDER = 7;

	/**
	 * How long after a reminder went the man stays out of the work list (owner, 19.12.2026: „pa na svakih 14 dana …
	 * Posle slanja izlazi iz liste na 14 dana”).
	 */
	static final int DAYS_BETWEEN_TWO_REMINDERS = 14;

	/**
	 * WHO IS ON THE SCREEN, over {@code competitor c} left joined to his {@code account a}: whoever registered himself or
	 * was given a number, and never the history of races (see the head of this class). Read by the list and by the
	 * routes of one row ({@link RosterBookApi}), so a row the list does not hold is not there for them either.
	 */
	static final String ON_THE_ROSTER = "(c.member_number is not null or a.id is not null)";

	/** The five kinds of the work list (owner, 19.12.2026: „Uplate, Biografije, Fotografije, Nepotvrđene
	 *  prijave, Podsetnici”). */
	static final String PAYMENT = "payment";

	static final String BIO = "bio";

	static final String PHOTO = "photo";

	static final String UNCONFIRMED = "unconfirmed";

	static final String REMINDER = "reminder";

	/** The three states of a bio or a photo on the row: none, waiting for a moderator, approved. */
	static final String NONE = "none";

	static final String WAITING = "waiting";

	static final String APPROVED = "approved";

	private final JdbcClient db;

	private final Clock clock;

	private final WhatHeMayDo mayHe;

	private final PriceRows priceRows;

	private final BalanceBook book;

	private final CategoryOfASeason categories;

	private final LeavingBeforeBecomingAMember neverMembers;

	private final StatementApi statements;

	RosterApi(JdbcClient db, Clock clock, WhatHeMayDo mayHe, PriceRows priceRows, BalanceBook book,
			CategoryOfASeason categories, LeavingBeforeBecomingAMember neverMembers, StatementApi statements) {
		this.db = db;
		this.clock = clock;
		this.mayHe = mayHe;
		this.priceRows = priceRows;
		this.book = book;
		this.categories = categories;
		this.neverMembers = neverMembers;
		this.statements = statements;
	}

	/**
	 * WHICH GROUP OF FIELDS WHICH RIGHT OPENS, decided once per request.
	 *
	 * <ul>
	 * <li><b>Always, to any of the three:</b> the key, the name, the number, the category and the day of
	 * registration (owner, 19.12.2026: „Moderator profila vidi i datum prijave”).
	 * <li><b>The membership, the money and the referrals: the members or the payments.</b> „Članstvo i uplate
	 * menja svako ko ima pravo nad Članovima ili pravo nad Uplatama” (owner, 19.12.2026). The referrals sit
	 * in the column of the balance, so they go with it (the assistant's reasoning).
	 * <li><b>The town and the country: the members or the payments</b>, the two old screens that draw them
	 * (the assistant's reasoning: the decision names the profile moderator's columns, and the location is
	 * not among them).
	 * <li><b>The telephone, the wish for Viber and the communication: the members</b>, the right the data
	 * card and every route of the column (invitation, deletion of a registration) already ask.
	 * <li><b>The bio and the photo: the profiles or the members</b>; whether one WAITS is told to the
	 * profiles alone, because the waiting item is the queue of that right (the assistant's reasoning; a
	 * reader over the members sees what is approved, as on the data card).
	 * <li><b>The tasks of the work list, each to the right that settles it:</b> a payment to the payments or the
	 * members (either activates the season, owner, 19.12.2026),
	 * a bio and a photo to the profiles, an unconfirmed registration and a reminder to the members (the
	 * assistant's reasoning, from „njegova „Zahteva akciju” sadrži samo zadatke njegovog prava”).
	 * </ul>
	 */
	record Rights(boolean members, boolean payments, boolean profiles) {

		static Rights of(List<String> held) {
			return new Rights(held.contains(MEMBERS), held.contains(PAYMENTS), held.contains(PROFILES));
		}

		boolean any() {
			return members || payments || profiles;
		}

		boolean money() {
			return members || payments;
		}

		boolean picture() {
			return members || profiles;
		}

		/** A payment to the members as well as to the payments (owner, 19.12.2026: „Članstvo i uplate menja svako ko
		 *  ima pravo nad Članovima ili pravo nad Uplatama”), since either may activate the season it is about. */
		boolean task(String kind) {
			return switch (kind) {
				case PAYMENT -> money();
				case BIO, PHOTO -> profiles;
				default -> members;
			};
		}
	}

	/** The category he runs in, in one season. */
	record Category(int season, String ageBand, boolean beginner) {
	}

	/**
	 * One season he holds a membership of.
	 *
	 * @param paid         what arrived for it, in {@code paidCurrency}, and only on a season held on a
	 *                     payment: what the bank showed where it is kept ({@code payment.received}), and
	 *                     otherwise what the price list charged with its fee (V42)
	 * @param paidCurrency the money {@code paid} is in
	 * @param reduced      only on a season held on a payment: whether the administration accepted it short, „pun iznos”
	 *                     or „umanjen iznos” of the filter „Stanje uplate” (owner, 21.12.2026, N8: „server uz članstvo
	 *                     šalje da li je prihvaćen manjak … jer se uplata dopunjena balansom i prihvaćen manjak inače ne
	 *                     razlikuju”). Answered by {@link BalanceBook#seasonsAcceptedShort}, the home of what a season
	 *                     holds against the book
	 */
	record Held(int season, String basis, boolean ranked,
			@JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal paid,
			@JsonInclude(JsonInclude.Include.NON_NULL) String paidCurrency,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean reduced) {
	}

	/**
	 * One payment of a season, whether it stands or was cancelled (V121): what arrived, in its money, when and by
	 * whom it was recognised. „Cela istorija se vidi u „Sve sezone”” (owner, 19.12.2026).
	 */
	record Paid(int season, BigDecimal amount, String currency, LocalDate recordedOn, String recordedBy,
			boolean cancelled) {
	}

	/**
	 * One act on a season of the member, from the trail (V63, V121): a cancellation with its reason and note, a
	 * change of basis, a reactivation, with who and when.
	 */
	record Change(int season, String action,
			@JsonInclude(JsonInclude.Include.NON_NULL) String basisBefore,
			@JsonInclude(JsonInclude.Include.NON_NULL) String basisAfter,
			@JsonInclude(JsonInclude.Include.NON_NULL) String reason,
			@JsonInclude(JsonInclude.Include.NON_NULL) String note,
			LocalDate decidedOn, String decidedBy) {
	}

	/**
	 * One task of the work list.
	 *
	 * @param since the day it began, which orders the list „najstariji nerešeni zahtev prvi”
	 * @param line   the line of a bank statement a payment task is about, so the window opens on it
	 * @param amount what arrived on that line, which the window writes into its field („sa već upisanim
	 *               iznosom sa stavke”, owner, 25.10.2026, as the screen Uplate does)
	 * @param season the season that line was taken for: „svaka uplata u prikazu nosi svoju godinu”, and a line of
	 *               another season than the one chosen is drawn in the second line of the column, „Uplata 2028”
	 *               (owner, 20.12.2026, „Sezone”)
	 */
	record Task(String kind, LocalDate since, @JsonInclude(JsonInclude.Include.NON_NULL) Long line,
			@JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal amount,
			@JsonInclude(JsonInclude.Include.NON_NULL) Integer season) {
	}

	/**
	 * One row. Every field after {@code tasks} is absent where the reader's rights do not open it
	 * ({@link Rights}).
	 *
	 * @param registeredOn the day his account was created, {@link #BEFORE_THE_DAY_WAS_KEPT} for an account
	 *                     older than the column, and absent for a member with no account at all
	 * @param categories   his category in every season from the first to the season on sale
	 * @param memberships  every season he holds, oldest first
	 * @param payments     every payment of his, oldest season first, the cancelled ones too
	 * @param changes      every act on a season of his, in the order they were done
	 * @param expected     what he sends for the season on sale, the fee included ({@code MembershipPrice.Price#expected})
	 * @param price        the membership without the fee, which a balance is measured against
	 * @param referrals    how many he brought in who ever held a membership ({@link TheMembersHeBroughtIn})
	 * @param balanceHistory whether his book has any line, so the balance opens its history
	 * @param phone        as he wrote it: the screen tidies the display and never the datum (owner,
	 *                     19.12.2026: „Telefon: sređuje se samo prikaz”)
	 * @param invitation   {@code due} for an account with no password, {@code passwordSet} for one with a password, and
	 *                     {@code noAccount} for a member with no account
	 * @param mayBeDeleted whether „Obriši prijavu” may delete him ({@link LeavingBeforeBecomingAMember}) and no line
	 *                     of a statement that waits is paired with him
	 * @param aPaymentHoldsTheDeletion whether „Obriši prijavu” would delete him but for a line of a statement that
	 *                     waits and is paired with him: „uparena nepotvrđena uplata blokira „Obriši prijavu” dok se ne
	 *                     razreši ili odveže” (owner, 20.12.2026), so the screen draws the action dimmed and says why
	 * @param letter       which letter stands in the first place of the column Akcije, by the word
	 *                     {@link TheLettersSent.Kind} keeps, and absent where none does ({@link WhichLetter})
	 * @param mayReset     whether „Reset lozinke” stands in its second place ({@link WhichLetter#mayReset})
	 * @param lastSent     when each of the four letters last went to his account, by the word of its kind, with the
	 *                     key of that sending, which the window sends back so that a newer one is refused (V128;
	 *                     owner, 21.12.2026, „Poslednje slanje” and „Server odbija drugo slanje ako je u međuvremenu
	 *                     poslato novije”)
	 */
	record Competitor(long competitorId,
			@JsonInclude(JsonInclude.Include.NON_NULL) String memberNumber,
			String firstName, String lastName, String gender,
			@JsonInclude(JsonInclude.Include.NON_NULL) LocalDate registeredOn,
			List<Category> categories, List<Task> tasks,
			@JsonInclude(JsonInclude.Include.NON_NULL) String city,
			@JsonInclude(JsonInclude.Include.NON_NULL) String country,
			@JsonInclude(JsonInclude.Include.NON_NULL) List<Held> memberships,
			@JsonInclude(JsonInclude.Include.NON_NULL) List<Paid> payments,
			@JsonInclude(JsonInclude.Include.NON_NULL) List<Change> changes,
			@JsonInclude(JsonInclude.Include.NON_NULL) String currency,
			@JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal expected,
			@JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal price,
			@JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal balance,
			@JsonInclude(JsonInclude.Include.NON_NULL) Integer referrals,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean balanceHistory,
			@JsonInclude(JsonInclude.Include.NON_NULL) String phone,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean viber,
			@JsonInclude(JsonInclude.Include.NON_NULL) String invitation,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean emailConfirmed,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean mayBeDeleted,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean aPaymentHoldsTheDeletion,
			@JsonInclude(JsonInclude.Include.NON_NULL) String bio,
			@JsonInclude(JsonInclude.Include.NON_NULL) String photo,
			@JsonInclude(JsonInclude.Include.NON_NULL) String letter,
			@JsonInclude(JsonInclude.Include.NON_NULL) Boolean mayReset,
			@JsonInclude(JsonInclude.Include.NON_NULL) Map<String, Sent> lastSent) {
	}

	/**
	 * One letter that went (V128): the key of the sending, and when.
	 *
	 * @param afterTheAddress present, and true, where the sending was the letter after the address was confirmed (owner,
	 *                        21.12.2026, tačka k: it is shown as the last sending of a reminder, and the work list does not
	 *                        count it), so the window can say when the next one comes
	 */
	record Sent(long id, Instant at, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean afterTheAddress) {

		Sent(long id, Instant at) {
			this(id, at, null);
		}
	}

	/**
	 * @param seasonOnSale the season the money on every row is about, and the season the screen opens on
	 *                     (owner, 19.12.2026: „Godina u koloni je uvek izabrana sezona; podrazumevana je
	 *                     sezona u prodaji”), read once off {@link SeasonClock#seasonBeingPaidFor}, the one
	 *                     home of that question
	 */
	record Roster(int seasonOnSale, List<Competitor> competitors) {
	}

	@GetMapping("/api/roster")
	Roster roster(HttpServletResponse response) throws IOException {
		Rights rights = Rights.of(mayHe.whichOf(List.of(MEMBERS, PAYMENTS, PROFILES)));

		/* NONE OF THE THREE IS THE SAME AS NOTHING BEING HERE (ADL A8), and down the same road. */
		if (!rights.any()) {
			response.sendError(HttpStatus.NOT_FOUND.value());
			return null;
		}

		ZonedDateTime now = ZonedDateTime.now(clock);
		int sold = SeasonClock.seasonBeingPaidFor(now);
		LocalDate today = now.withZoneSameInstant(SeasonClock.ZONE).toLocalDate();

		List<Row> rows = rows(now);
		Map<Long, List<Held>> held = held(rights.money() ? book.seasonsAcceptedShort() : Map.of());
		Map<Long, List<Paid>> paid = rights.money() ? paid() : Map.of();
		Map<Long, List<Change>> changes = rights.money() ? changes() : Map.of();
		Map<Long, List<StatementApi.Line>> paired = statements.paired();
		Map<Long, Map<String, Sent>> sent = sent();
		CategoryOfASeason.Book categoryBook = categories.everybody();

		Map<Long, Currency> monies = rows.stream().collect(
				Collectors.toMap(Row::id, one -> Currency.of(one.countryCode())));
		/* THE BOOK AND THE PRICE LIST ARE READ FOR EVERY READER, because whether a man's balance covers the fee decides
		   his reminder (tačka m), and a reader with the members right alone is shown the letter and the task. What
		   is shown of the money still follows `rights.money()`. */
		Map<Long, Balance.Money> books = book.forEveryOneOf(monies);
		List<MembershipPrice.Row> priceList = priceRows.all();
		Map<Long, MembershipPrice.Price> prices = rows.stream().collect(Collectors.toMap(Row::id,
				one -> MembershipPrice.on(priceList, today, one.birthYear(), sold, monies.get(one.id()))));
		Map<Long, Boolean> balanceCovers = rows.stream().collect(Collectors.toMap(Row::id,
				one -> WhichLetter.balanceCovers(
						new Balance.Money(prices.get(one.id()).amount(), monies.get(one.id())), books.get(one.id()))));
		Map<Long, List<Task>> tasks = tasks(rows, held, paired, sent, balanceCovers, sold, now);
		Set<Long> deletable = rights.members() ? neverMembers.whoOf(monies.keySet()) : Set.of();

		List<Competitor> competitors = rows.stream().map(one -> {
			List<Category> his = new ArrayList<>();

			for (int season = SeasonClock.FIRST_SEASON; season <= sold; season++) {
				CategoryOfASeason.OfASeason in = categoryBook.in(one.id(), one.birthYear(), season);

				his.add(new Category(season, in.ageBand(), in.beginner()));
			}

			List<Task> open = tasks.getOrDefault(one.id(), List.of()).stream()
					.filter(task -> rights.task(task.kind())).toList();

			Currency currency = monies.get(one.id());
			MembershipPrice.Price price = rights.money() ? prices.get(one.id()) : null;

			return new Competitor(one.id(), one.memberNumber(), one.firstName(), one.lastName(), one.gender(),
					one.registeredOn(), List.copyOf(his), open,
					rights.money() ? one.city() : null,
					rights.money() ? one.countryCode() : null,
					rights.money() ? List.copyOf(held.getOrDefault(one.id(), List.of())) : null,
					rights.money() ? List.copyOf(paid.getOrDefault(one.id(), List.of())) : null,
					rights.money() ? List.copyOf(changes.getOrDefault(one.id(), List.of())) : null,
					rights.money() ? currency.name() : null,
					price == null ? null : price.expected(),
					price == null ? null : price.amount(),
					rights.money() ? books.get(one.id()).amount() : null,
					rights.money() ? one.referrals() : null,
					rights.money() ? one.hasBook() : null,
					rights.members() ? one.phone() : null,
					rights.members() ? one.viber() : null,
					rights.members() ? one.invitation() : null,
					rights.members() ? one.emailConfirmed() : null,
					rights.members() ? deletable.contains(one.id()) && !paired.containsKey(one.id()) : null,
					rights.members() ? deletable.contains(one.id()) && paired.containsKey(one.id()) : null,
					rights.picture() ? stateOf(one.bioApproved(), rights.profiles() && hasTask(open, BIO)) : null,
					rights.picture() ? stateOf(one.photoApproved(), rights.profiles() && hasTask(open, PHOTO)) : null,
					rights.members() ? WhichLetter.onTheEnvelope(one.invitation(), one.emailConfirmed(),
							one.memberNumber() != null,
							held.getOrDefault(one.id(), List.of()).stream().anyMatch(was -> was.season() == sold),
							paired.containsKey(one.id()), balanceCovers.get(one.id()))
							.map(TheLettersSent.Kind::column).orElse(null) : null,
					rights.members() ? WhichLetter.mayReset(one.invitation(), one.emailConfirmed()) : null,
					rights.members() ? theWindowsShow(sent.getOrDefault(one.id(), Map.of())) : null);
		}).toList();

		return new Roster(sold, competitors);
	}

	private static boolean hasTask(List<Task> open, String kind) {
		return open.stream().anyMatch(task -> task.kind().equals(kind));
	}

	private static String stateOf(boolean approved, boolean waits) {
		return waits ? WAITING : approved ? APPROVED : NONE;
	}

	/**
	 * One row as the database holds it.
	 *
	 * @param registeredOn see {@link Competitor#registeredOn}
	 * @param registeredAt the instant the reminder is counted from, {@link #BEFORE_THE_DAY_WAS_KEPT} at the
	 *                     start of the day where the account is older than the column, and null with no
	 *                     account
	 */
	private record Row(long id, String memberNumber, String firstName, String lastName, String gender,
			int birthYear, String city, String countryCode, String phone, boolean viber, boolean bioApproved,
			boolean photoApproved, LocalDate registeredOn, Instant registeredAt, String invitation,
			boolean emailConfirmed, Instant linkRanOut, int referrals, boolean hasBook) {
	}

	private List<Row> rows(ZonedDateTime now) {
		return db.sql("select c.id, c.member_number, c.first_name, c.last_name, c.gender, c.birth_year,"
						+ " coalesce(town.name, c.city) as city,"
						/* THE COUNTRY THROUGH BOTH OF ITS HOMES (V7), the shape `CompetitorApi` reads it in. */
						+ " coalesce(town_country.code, typed_country.code) as country_code,"
						+ " c.phone, c.viber_community_at is not null,"
						+ " c.bio <> '', c.photo_id is not null,"
						+ " a.id is not null, a.created_at,"
						+ " case when a.id is null then 'noAccount' when a.password_hash is null then 'due'"
						+ "  else 'passwordSet' end as invitation,"
						+ " a.email_confirmed_at is not null,"
						/* WHEN HIS LAST LINK FOR CONFIRMING THE ADDRESS RAN OUT, and null while one is still
						   good or none was ever sent: „Nepotvrđena prijava ulazi u „Zahteva akciju” kad joj
						   istekne link (7 dana od poslednjeg slanja)” (owner, 19.12.2026). */
						+ " case when a.email_confirmed_at is null"
						+ "   and not exists (select 1 from email_verification_token t"
						+ "     where t.account_id = a.id and t.expires_at > :now)"
						+ "  then (select max(t.expires_at) from email_verification_token t where t.account_id = a.id)"
						+ "  end as link_ran_out,"
						/* WHOM HE BROUGHT IN, COUNTED IN THE ONE HOME (`TheMembersHeBroughtIn`): those who ever held a
						   membership, as the member's own answer counts them (owner, 21.12.2026, P1). Until phase 5b this
						   counted everybody who came through the link. */
						+ " " + TheMembersHeBroughtIn.countOf("c.id") + " as referrals,"
						/* WHETHER HIS BOOK HAS ANY LINE, which decides whether his balance opens its history: „balans je veza
						   čim knjiga ima bar jednu stavku” (the draft of phase 5, accepted 21.12.2026), so a balance of
						   nought earned and spent opens it and one that never moved does not. */
						+ " exists(select 1 from balance_entry line where line.competitor_id = c.id) as has_book"
						+ " from competitor c"
						+ " left join account a on a.competitor_id = c.id"
						+ " left join place town on town.id = c.place_id"
						+ " left join country town_country on town_country.id = town.country_id"
						+ " left join country typed_country on typed_country.id = c.country_id"
						/* WHOEVER REGISTERED HIMSELF OR WAS GIVEN A NUMBER, and never the history of races. */
						+ " where " + ON_THE_ROSTER
						+ " order by c.member_number nulls last, a.created_at desc nulls last, c.id desc")
				.param("now", OffsetDateTime.ofInstant(now.toInstant(), ZoneOffset.UTC))
				.query((row, i) -> {
					boolean hasAccount = row.getBoolean(13);
					Timestamp created = row.getTimestamp(14);
					Timestamp ranOut = row.getTimestamp(17);
					Instant registeredAt = !hasAccount ? null : created != null ? created.toInstant()
							: BEFORE_THE_DAY_WAS_KEPT.atStartOfDay(SeasonClock.ZONE).toInstant();

					return new Row(row.getLong(1), row.getString(2), row.getString(3), row.getString(4),
							row.getString(5), row.getInt(6), row.getString(7), row.getString(8),
							row.getString(9), row.getBoolean(10), row.getBoolean(11), row.getBoolean(12),
							registeredAt == null ? null
									: LocalDate.ofInstant(registeredAt, SeasonClock.ZONE),
							registeredAt, row.getString(15), row.getBoolean(16),
							ranOut == null ? null : ranOut.toInstant(), row.getInt(18), row.getBoolean(19));
				})
				.list();
	}

	/** Every season every competitor holds, oldest first, with what arrived for a season held on a payment. */
	private Map<Long, List<Held>> held(Map<Long, Set<Integer>> acceptedShort) {
		Map<Long, List<Held>> held = new HashMap<>();

		db.sql("select m.competitor_id, m.season, m.basis, " + WhenASeasonWasActivated.of("m") + ","
						+ " case when m.basis = 'payment' then coalesce(p.received, p.amount + p.fee) end,"
						+ " case when m.basis = 'payment' then p.currency end"
						+ " from membership m"
						/* THE PAYMENT THE MEMBERSHIP NAMES, and never one found by the season: since V121 a season
						   paid again after a cancellation has two payments, and only one of them stands. */
						+ " left join payment p on p.id = m.payment_id"
						+ " order by m.competitor_id, m.season")
				.query((row, i) -> held.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new Held(row.getInt(2), row.getString(3),
								WhenASeasonWasActivated.ranks(row.getInt(2), row.getTimestamp(4)),
								row.getBigDecimal(5), row.getString(6),
								"payment".equals(row.getString(3))
										? acceptedShort.getOrDefault(row.getLong(1), Set.of()).contains(row.getInt(2))
										: null)))
				.list();

		return held;
	}

	/** Every payment of every competitor, the cancelled ones too, oldest season first. */
	private Map<Long, List<Paid>> paid() {
		Map<Long, List<Paid>> paid = new HashMap<>();

		db.sql("select p.competitor_id, p.season, coalesce(p.received, p.amount + p.fee), p.currency, p.recorded_at,"
						+ " p.recorded_by_name, p.state = 'cancelled' from payment p"
						+ " where p.competitor_id is not null and p.state <> 'awaited'"
						+ " order by p.competitor_id, p.season, p.id")
				.query((row, i) -> paid.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new Paid(row.getInt(2), row.getBigDecimal(3), row.getString(4),
								LocalDate.ofInstant(row.getTimestamp(5).toInstant(), SeasonClock.ZONE),
								row.getString(6), row.getBoolean(7))))
				.list();

		return paid;
	}

	/** Every act on a season of every competitor, in the order they were done. */
	private Map<Long, List<Change>> changes() {
		Map<Long, List<Change>> changes = new HashMap<>();

		db.sql("select h.competitor_id, h.season, h.action, h.basis_before, h.basis_after, h.reason, h.note,"
						+ " h.decided_at, h.decided_by_name from membership_change h"
						+ " where h.competitor_id is not null order by h.competitor_id, h.decided_at, h.id")
				.query((row, i) -> changes.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new Change(row.getInt(2), row.getString(3), row.getString(4), row.getString(5),
								row.getString(6), row.getString(7),
								LocalDate.ofInstant(row.getTimestamp(8).toInstant(), SeasonClock.ZONE),
								row.getString(9))))
				.list();

		return changes;
	}

	/**
	 * WHEN EACH LETTER LAST WENT TO EACH MAN'S ACCOUNT (V128), by his key and the word of the kind: the newest
	 * sending of every kind, its key and its moment.
	 */
	private Map<Long, Map<String, Sent>> sent() {
		Map<Long, Map<String, Sent>> sent = new HashMap<>();

		db.sql("select a.competitor_id, l.kind, l.id, l.sent_at from letter_sent l"
						+ " join account a on a.id = l.account_id"
						+ " where a.competitor_id is not null"
						+ " and l.id = (select max(newer.id) from letter_sent newer"
						+ "   where newer.account_id = l.account_id and newer.kind = l.kind)")
				.query((row, i) -> sent.computeIfAbsent(row.getLong(1), any -> new HashMap<>())
						.put(row.getString(2), new Sent(row.getLong(3), row.getTimestamp(4).toInstant())))
				.list();

		return sent;
	}

	/**
	 * WHAT THE WINDOWS SHOW as the last sending of each letter: the window of the reminder shows the newest of the
	 * reminders and of the letter after the address (owner, 21.12.2026, tačka i: it „računa kao slanje podsetnika u
	 * prozoru „poslednje slanje””). The work list does not read this; it reads {@code sent} as it is (tačka k).
	 */
	private static Map<String, Sent> theWindowsShow(Map<String, Sent> sent) {
		Map<String, Sent> shown = new HashMap<>(sent);
		Sent after = shown.remove(TheLettersSent.Kind.AFTER_THE_ADDRESS.column());
		Sent reminder = shown.get(TheLettersSent.Kind.REMINDER.column());

		if (after != null && (reminder == null || after.id() > reminder.id())) {
			shown.put(TheLettersSent.Kind.REMINDER.column(), new Sent(after.id(), after.at(), true));
		}

		return Map.copyOf(shown);
	}

	/**
	 * EVERY TASK OF THE WORK LIST, of every kind, before the reader's rights take theirs out.
	 *
	 * <ul>
	 * <li><b>A payment</b> is a line of a bank statement that waits and names exactly one competitor:
	 * „„Uplata zahteva potvrđivanje” u portalu znači samo jedno: stavka izvoda koja je uparena sa čovekom a
	 * nije potvrđena” (the draft the owner gave its author, 19.12.2026). Read off {@link StatementApi#paired}, the
	 * one home of the state of a line. A line with no candidate or with several is about nobody yet, and it is
	 * the window of the statement's to settle; so is a line unbound from him (owner, 20.12.2026).
	 * <li><b>A bio and a photo</b> are the items of the queue of the profiles that wait for him.
	 * <li><b>An unconfirmed registration</b> is one whose last link ran out.
	 * <li><b>A reminder</b> (owner, 19.12.2026): „za čoveka koji je potvrdio adresu, nije član sezone u
	 * prodaji, registrovan je pre više od 7 dana i nije dobio podsetnik u poslednjih 14 dana”, and, of the
	 * same day, „U radnu listu kao „Podsetnik” ulaze samo nove prijave, ljudi koji nikad nisu bili članovi”,
	 * and „Podsetnik za uplatu nije primenljiv dok postoji uplata koja čeka potvrdu”. A reminder that went (V128)
	 * takes him out for fourteen days from its sending, and the task begins on the later of the two days. <b>Only a
	 * reminder is counted, never the letter sent after the address was confirmed</b> (owner, 21.12.2026, tačka k:
	 * „prvi podsetnik u radnoj listi dolazi 7 dana posle registracije, kako je odlučeno 19.12.2026, a pismo posle potvrde
	 * adrese se ne računa za rok radne liste ... Sledeći podsetnici idu 14 dana posle prethodnog podsetnika”), and
	 * never the letter that says the balance covers the fee (tačka l), which is written nowhere.
	 * </ul>
	 */
	private Map<Long, List<Task>> tasks(List<Row> rows, Map<Long, List<Held>> held,
			Map<Long, List<StatementApi.Line>> paired, Map<Long, Map<String, Sent>> sent,
			Map<Long, Boolean> balanceCovers, int sold, ZonedDateTime now) {
		Map<Long, List<Task>> tasks = new HashMap<>();

		paired.forEach((competitor, lines) -> lines.forEach(line -> tasks
				.computeIfAbsent(competitor, any -> new ArrayList<>())
				.add(new Task(PAYMENT, line.dated(), line.id(), line.amount(), line.season()))));

		db.sql("select v.competitor_id, v.photo_id is not null, v.raised_at from verification v"
						+ " where v.queue = 'profiles' and v.state = 'waiting' and v.competitor_id is not null"
						+ " order by v.raised_at, v.id")
				.query((row, i) -> tasks.computeIfAbsent(row.getLong(1), any -> new ArrayList<>())
						.add(new Task(row.getBoolean(2) ? PHOTO : BIO,
								LocalDate.ofInstant(row.getTimestamp(3).toInstant(), SeasonClock.ZONE), null, null, null)))
				.list();

		Instant reminderFrom = now.toInstant().minus(java.time.Duration.ofDays(DAYS_BEFORE_A_REMINDER));

		for (Row one : rows) {
			List<Task> his = tasks.computeIfAbsent(one.id(), any -> new ArrayList<>());

			if (one.linkRanOut() != null) {
				his.add(new Task(UNCONFIRMED, LocalDate.ofInstant(one.linkRanOut(), SeasonClock.ZONE), null, null, null));
			}

			boolean paymentWaits = his.stream().anyMatch(task -> task.kind().equals(PAYMENT));
			/* NEVER A MEMBER: no number and no season of any year, which is a man who was never a member
			   rather than one who has not yet paid the season on sale (a renewal, which the work list does
			   not take by itself). */
			boolean neverAMember = one.memberNumber() == null && held.getOrDefault(one.id(), List.of()).isEmpty();

			/* No test of `registeredAt` against nothing: it is null only with no account, and then the address is
			   not confirmed, so the first term has already said no. */
			Sent lastReminder = sent.getOrDefault(one.id(), Map.of()).get(TheLettersSent.Kind.REMINDER.column());
			Instant again = lastReminder == null ? null
					: lastReminder.at().plus(java.time.Duration.ofDays(DAYS_BETWEEN_TWO_REMINDERS));

			/* THE QUESTION „DOES HE GET A REMINDER” IS PUT TO THE FUNCTION THE ROW AND THE ROUTE ASK (owner, 21.12.2026, tačka
			   m), so a man whose balance covers the fee is in the list neither. The list adds only its own terms: a man
			   who was never a member, and the days. */
			boolean aReminderIsHis = WhichLetter.onTheEnvelope(one.invitation(), one.emailConfirmed(),
					one.memberNumber() != null,
					held.getOrDefault(one.id(), List.of()).stream().anyMatch(was -> was.season() == sold),
					paymentWaits, balanceCovers.get(one.id()))
					.filter(TheLettersSent.Kind.REMINDER::equals).isPresent();

			if (aReminderIsHis && neverAMember && !one.registeredAt().isAfter(reminderFrom)
					&& (again == null || !again.isAfter(now.toInstant()))) {
				LocalDate firstDue = LocalDate.ofInstant(one.registeredAt(), SeasonClock.ZONE).plusDays(DAYS_BEFORE_A_REMINDER);
				LocalDate dueAgain = again == null ? firstDue : LocalDate.ofInstant(again, SeasonClock.ZONE);

				his.add(new Task(REMINDER, dueAgain.isAfter(firstDue) ? dueAgain : firstDue, null, null, null));
			}

			his.sort(Comparator.comparing(Task::since));
		}

		tasks.values().removeIf(List::isEmpty);

		return tasks;
	}
}
