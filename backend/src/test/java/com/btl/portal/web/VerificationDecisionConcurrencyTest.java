package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * TWO MODERATORS ANSWERING ONE ITEM AT THE SAME INSTANT PRODUCE ONE DECISION.
 *
 * <p>The owner's requirement, PDL P9, 18.09.2026, and it is the sentence he wrote under his
 * own decision about the queue: „odluka jednog moderatora je odmah skida svima, i drugi
 * moderator na zauzetu stavku dobija <b>odbijenicu, ne tihi neuspeh</b>."
 *
 * <p><b>THIS IS THE ONE FILE THOSE SENTENCES CAN BE MEASURED IN, and the reason is the
 * owner's own precedent.</b> {@code PaymentNumberConcurrencyTest} exists because „Java
 * provera-pa-upis prolazi svaki sekvencijalni slucaj i pada samo ovde", and what was wrong
 * here was exactly that shape: {@code DecidingOnASubmission.decide} read the state, found it
 * waiting, and the update that followed carried no condition on it. Every sequential case in
 * {@code VerificationWriteApiTest} passed, including one written for „already decided",
 * because sequentially the read and the write cannot be separated.
 *
 * <p><b>What that really produced, measured before it was fixed:</b> twelve times out of
 * twelve both moderators were answered 200. With one approving and one refusing, six times
 * out of six the team was made and its founder written into it, and the same man was ALSO
 * sent a message saying his item had been refused - two messages contradicting each other in
 * one inbox, with the row settled on {@code approved} and no fault raised anywhere.
 *
 * <p><b>NOT {@code @Transactional}</b>, for the reason the precedent sets out: a test managed
 * transaction is bound to the calling thread, so a worker calling through {@code MockMvc}
 * gets a connection and a transaction of its own and the two really do overlap. The cost is
 * that every row here is a real commit against the database the whole suite shares, so the
 * {@code finally} blocks below take them out again by key whether the assertions passed or
 * not.
 *
 * <p><b>The assertions are INVARIANTS and never „the first thread wins".</b> Which of two
 * threads reaches the row first is not something a case may claim; what must hold is that
 * exactly one of them was told yes, exactly one consequence exists, and the consequence is
 * the one the winner asked for.
 *
 * <p><b>THE BARRIER ABOVE CANNOT PROMISE THAT {@code write}'s {@code claimed == 0} IS EVER
 * REACHED, and CI measured the gap it leaves.</b> {@link CyclicBarrier} only makes both
 * threads START at the same instant; if the scheduler then runs one thread's whole request,
 * read, update and commit, before the other thread's read even happens, the second read
 * meets a row {@link DecidingOnASubmission#decide} already calls {@code ALREADY_DECIDED} on
 * its own, OUTSIDE this route's transaction, and {@code write} is never entered at all. That
 * refusal and the one this file is named for carry the same reason and the same status, so a
 * green barrier test cannot say which of the two it exercised. Measured 21.09.2026: {@code
 * main} at a commit and a PR touching two unrelated frontend files at the SAME commit gave
 * the SAME {@code Tests run: 2482, Failures: 0, Errors: 0}, and JaCoCo told the two apart -
 * {@code web/VerificationWriteApi} missing exactly the one branch the barrier had not, that
 * run, forced. {@code theLoserMeetsARowAlreadyClaimedEveryTimeAndNotOnlyWhenTheSchedulerRaces}
 * below exists because of that measurement: it takes the ordering away from the scheduler by
 * holding the row's own lock, so the branch is covered every run and not only when the two
 * threads happen to overlap. It is additional to the barrier tests above and not a
 * replacement for them - they still are the only cases that leave the ORDER of the two
 * requests to chance, which is what an invariant rather than a forced outcome has to do.
 *
 * <p><b>TAKING A HOLD HAS THE SAME GAP AND IT IS WIDER, so it is forced the same way.</b>
 * {@code hold} refuses at {@code HoldingAnItem.mayTouch}, which is a plain read outside any
 * transaction, so a sequential „take it twice" stops there every time and the count the claim
 * answers with ({@code taken == 0}) is unreachable except by a real collision. {@code
 * theSecondHoldIsRefusedByTheRowItselfAndNotByTheCheckThatCameBeforeIt} takes the ordering
 * away from the scheduler for that route too, and it does it with the same held row: writing
 * into {@code verification_lock} takes {@code FOR KEY SHARE} on {@code verification} through
 * the key V28 gives it, which the {@code FOR UPDATE} here conflicts with. <b>Both forced cases
 * ask the LOCK MANAGER whether the requests have arrived</b> ({@link BlockedBehindThisHold}),
 * and both assert that neither request had been ANSWERED while they were stopped there -
 * which is what names the branch. Each route has a PAIR of refusals that cannot be told
 * apart from outside: on the deciding route the row read as already answered and the update
 * that matched nothing, both {@code SOMEBODY_ANSWERED_IT_ALREADY}; on the holding route the
 * check before the insert and the count after it, both {@code SOMEBODY_ELSE_IS_READING_IT}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class VerificationDecisionConcurrencyTest {

	/** Distinct from every other fixture's moderators, on purpose: these rows are committed. */
	private static final String ONE_MODERATOR = "istovremena-odluka-prvi@primer.rs";

	private static final String THE_OTHER_MODERATOR = "istovremena-odluka-drugi@primer.rs";

	private static final String THE_FOUNDER = "000931";

	private static final String THE_OTHER_MEMBER = "000933";

	private static final String THE_TEAM = "Istovremeni trkacki klub";

	private static final String THE_SLUG = "istovremeni-trkacki-klub";

	private static final String THE_REASON = "Naziv nije u skladu sa pravilnikom";

	private static final String A_TOWN = "(select id from place where rank = 1)";

	/**
	 * WHAT THE CASES ABOUT A RACE THE CALENDAR DOES NOT HOLD CALL THE EVENTS THEY MAKE, and every
	 * address begins with the same words so the cleanup can take them all back by them: these rows
	 * are committed, and one left behind would refuse the next run's approval as an event that is
	 * in the calendar already.
	 */
	private static final String MADE_BY_THESE_CASES = "van-kalendara-istovremeno-%";

	private static final String ONE_NAME = "Van kalendara istovremeno prvi";

	private static final String ONE_ADDRESS = "van-kalendara-istovremeno-prvi-2026";

	private static final String THE_OTHER_NAME = "Van kalendara istovremeno drugi";

	private static final String THE_OTHER_ADDRESS = "van-kalendara-istovremeno-drugi-2026";

	private static final String A_THIRD_NAME = "Van kalendara istovremeno treci";

	private static final String A_THIRD_ADDRESS = "van-kalendara-istovremeno-treci-2026";

	/** What the member typed for the race, which no event of these cases is called. */
	private static final String THE_NAME_HE_TYPED = "Trka koje nema";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender,"
			+ " birth_date, place_id, city, country_id, first_season,"
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	/**
	 * THE ROW'S OWN LOCK, HELD FROM THIS THREAD, so the requests of the two forced cases below
	 * queue behind it rather than behind a barrier the scheduler is free to honour or not. See
	 * the class comment for why the {@link CyclicBarrier} tests cannot do this on their own.
	 */
	@Autowired
	private TransactionTemplate holdingTheRow;

	private long founder;

	private long proposal;

	private long teamItem;

	private long profileItem;

	/* THE RUN OF THE ONE CASE ABOUT THE RESULTS TAB, and what makes it one: an event, a race and
	   the submission behind the queue row. Nought until that case makes them, so the cleanup
	   below deletes nothing for the cases that do not. */
	private long theEvent;

	private long theRace;

	private long theRun;

	private long runItem;

	/* THE SECOND MEMBER'S RUN OF THE ONE CASE IN WHICH TWO APPROVALS TYPE THE SAME RACE, nought until
	   that case makes it. */
	private long theOtherRun;

	private long theOtherItem;

	/* THE SECOND MEMBER OF THE ONE CASE IN WHICH THE LEAGUE'S SAVE NAMES TWO, nought until it makes him. */
	private long another;

	private final java.util.Map<String, String> sessions = new java.util.HashMap<>();

	@BeforeEach
	void twoModeratorsOneProposalAndOneProfile() {
		moderator(ONE_MODERATOR);
		moderator(THE_OTHER_MODERATOR);

		founder = db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, 'Probni',"
						+ " 'Osnivac', 'M', date '1990-05-05', " + A_TOWN + ", null, null, 2027,"
						+ " '00112233445588a1', null, '', false, 'none',"
						+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.param(THE_FOUNDER)
				.query(Long.class).single();

		/* A FOUNDER WHOSE FEE STANDS HOLDS THE SEASONS THIS FILE RUNS IN, 2027 AND 2028. Approving a
		   proposal asks for a membership of the season on sale (PDL 30.10.2026), and this file runs on the real clock. Without the row both approvals are refused
		   with 409 BEFORE either reaches the row's lock, so the race the cases below measure is never
		   run. The row cascades away with the founder in the cleanup below. */
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " select c.id, s.season, 'feeExempt', 'Probni Probic',"
						+ " timestamptz '2026-09-01 10:00:00+00'"
						+ " from competitor c cross join (values (2027), (2028)) as s (season)"
						+ " where c.id = ?")
				.param(founder)
				.update();

		proposal = db.sql("insert into team_proposal (competitor_id, name, bio, link, place_id)"
						+ " values (?, ?, '', '', " + A_TOWN + ") returning id")
				.params(founder, THE_TEAM)
				.query(Long.class).single();

		teamItem = db.sql("insert into verification (queue, competitor_id, subject, body,"
						+ " team_proposal_id) values ('teams', ?, ?, '', ?) returning id")
				.params(founder, THE_TEAM, proposal)
				.query(Long.class).single();

		profileItem = db.sql("insert into verification (queue, competitor_id, subject, body)"
						+ " values ('profiles', ?, 'Biografija osnivaca', 'Trcim od 2019.')"
						+ " returning id")
				.param(founder)
				.query(Long.class).single();
	}

	/**
	 * Real commits, so a real delete, children before parents.
	 *
	 * <p>Every one of these keys cascades, and they are written out anyway so that a future
	 * migration narrowing one cannot turn this cleanup into a constraint violation nobody
	 * sees until here. That is the precedent's own sentence and its reason.
	 */
	@AfterEach
	void takeThemBackOut() {
		db.sql("delete from team_membership where competitor_id = ?").param(founder).update();
		db.sql("delete from team where slug = ?").param(THE_SLUG).update();
		db.sql("delete from message where to_id = ?").param(founder).update();
		db.sql("delete from verification_lock where verification_id in (?, ?, ?, ?)")
				.params(teamItem, profileItem, runItem, theOtherItem).update();
		db.sql("delete from verification where id in (?, ?, ?, ?)")
				.params(teamItem, profileItem, runItem, theOtherItem).update();
		db.sql("delete from result_submission where id = ?").param(theOtherRun).update();
		db.sql("delete from result where competitor_id = ?").param(founder).update();
		db.sql("delete from result where competitor_id = ?").param(another).update();
		db.sql("delete from message where to_id = ?").param(another).update();
		db.sql("delete from result_submission where id = ?").param(theRun).update();
		db.sql("delete from race where id = ?").param(theRace).update();
		db.sql("delete from btl_event where id = ?").param(theEvent).update();
		/* AND EVERY EVENT A CASE ABOUT A RACE THE CALENDAR DOES NOT HOLD MADE, with its races, by
		   the words its address begins with: those keys are not this case's to know, because
		   the route made them. */
		db.sql("delete from btl_event where slug like ?").param(MADE_BY_THESE_CASES).update();
		db.sql("delete from team_proposal where id = ?").param(proposal).update();
		db.sql("delete from competitor where id = ?").param(founder).update();
		db.sql("delete from competitor where id = ?").param(another).update();

		for (String email : sessions.keySet()) {
			db.sql("delete from account where email = ?").param(email).update();
		}
	}

	/**
	 * ONE 200, ONE 409, ONE MESSAGE, AND THE CONSEQUENCE IS THE WINNER'S.
	 *
	 * <p><b>Approval against refusal and not two approvals</b>, because two approvals are the
	 * easy half: they collide on a constraint and one of them comes back 500, which is a
	 * fault somebody would notice. The dangerous pair is the one whose two outcomes are both
	 * legal on their own, where nothing collides and nothing is raised - the portal simply
	 * does both.
	 */
	@Test
	void anApprovalAndARefusalOfOneItemAtOneInstantLeaveOneAnswerAndOneConsequence()
			throws Exception {
		List<MockHttpServletResponse> both = atTheSameInstant(
				() -> answer(ONE_MODERATOR, teamItem, true, null),
				() -> answer(THE_OTHER_MODERATOR, teamItem, false, THE_REASON));

		assertThat(both.stream().map(MockHttpServletResponse::getStatus).sorted().toList())
				.as("both moderators were told their answer was recorded, so the item was"
						+ " decided twice and the second decision left no trace of the first")
				.containsExactly(200, 409);

		String state = db.sql("select state from verification where id = ?")
				.param(teamItem).query(String.class).single();

		assertThat(state).isIn("approved", "rejected");

		int teams = db.sql("select count(*) from team where slug = ?")
				.param(THE_SLUG).query(Integer.class).single();
		int memberships = db.sql("select count(*) from team_membership where competitor_id = ?")
				.param(founder).query(Integer.class).single();

		assertThat(teams)
				.as("the row says %s and the number of teams does not follow from it", state)
				.isEqualTo("approved".equals(state) ? 1 : 0);
		assertThat(memberships)
				.as("a team was made without its founder in it, or a founder was written into a"
						+ " team that was never made")
				.isEqualTo(teams);

		/* ONE MESSAGE, AND IT IS THE WINNER'S. Both answers write to the same inbox - an
		   approval of a team and a refusal of anything - so a count of one is not enough on
		   its own; what it says has to match what the row says happened. */
		List<String> told = db.sql("select subject from message where to_id = ? order by id")
				.param(founder).query(String.class).list();

		assertThat(told)
				.as("the founder was written to twice, once to say his team was accepted and once"
						+ " to say his item was refused")
				.hasSize(1);
		assertThat(told.get(0))
				.isEqualTo("approved".equals(state) ? "Tim je prihvaćen" : "Stavka je odbijena");
	}

	/**
	 * AND THE SAME ANSWER FOR TWO APPROVALS, which must be a refusal and never a fault.
	 *
	 * <p>Before the condition on the state was written, one of these two came back <b>500</b>
	 * six times out of six: the schema caught what the route did not, and the moderator was
	 * shown a server fault where the owner asked for „odbijenicu, ne tihi neuspeh". A 500 is
	 * neither.
	 */
	@Test
	void twoApprovalsOfOneItemAtOneInstantGiveARefusalAndNotAFault() throws Exception {
		List<MockHttpServletResponse> both = atTheSameInstant(
				() -> answer(ONE_MODERATOR, teamItem, true, null),
				() -> answer(THE_OTHER_MODERATOR, teamItem, true, null));

		assertThat(both.stream().map(MockHttpServletResponse::getStatus).sorted().toList())
				.as("one of the two was answered with something other than yes or „somebody got"
						+ " there first", (Object[]) null)
				.containsExactly(200, 409);

		assertThat(db.sql("select count(*) from team where slug = ?")
				.param(THE_SLUG).query(Integer.class).single()).isEqualTo(1);
	}

	/**
	 * TAKING A HOLD IS THE SAME SHAPE AND WAS WRONG IN THE SAME WAY.
	 *
	 * <p>Measured before the fix: twelve times out of twelve both moderators were answered
	 * 200 on a free item, while the table held one row. The count was right and what each man
	 * was told was not, which is the half a comment about the table cannot cover.
	 */
	@Test
	void twoModeratorsTakingOneFreeItemLeaveOneHolderAndOneRefusal() throws Exception {
		List<MockHttpServletResponse> both = atTheSameInstant(
				() -> take(ONE_MODERATOR, profileItem),
				() -> take(THE_OTHER_MODERATOR, profileItem));

		assertThat(both.stream().map(MockHttpServletResponse::getStatus).sorted().toList())
				.as("both were told the item was theirs, and one of them is about to read"
						+ " something somebody else is deciding")
				.containsExactly(200, 409);

		assertThat(db.sql("select count(*) from verification_lock where verification_id = ?")
				.param(profileItem).query(Integer.class).single()).isEqualTo(1);

		/* AND THE ONE HOLDING IT IS THE ONE WHO WAS TOLD SO. A count of one is satisfied by
		   the loser holding it just as well as by the winner. */
		long holder = db.sql("select held_by from verification_lock where verification_id = ?")
				.param(profileItem).query(Long.class).single();

		String winner = both.get(0).getStatus() == 200 ? ONE_MODERATOR : THE_OTHER_MODERATOR;

		assertThat(holder)
				.as("the item is held by the moderator who was refused it")
				.isEqualTo(accountOf(winner));
	}

	/**
	 * THE LOSER MEETS A ROW ALREADY CLAIMED BECAUSE THE LOCK SAYS SO, NOT BECAUSE THE
	 * SCHEDULER HAPPENED TO RUN THE TWO REQUESTS CLOSE ENOUGH TOGETHER.
	 *
	 * <p>This case holds {@code verification}'s own row on a connection neither HTTP thread
	 * ever touches, before either is asked to decide anything. Nothing has written to the row
	 * yet, so both threads' read of it inside {@code itemHeMayModerate} finds {@code waiting}
	 * regardless of which the scheduler happens to run first; both then reach the update inside
	 * {@code VerificationWriteApi.write}, and both queue behind the SAME lock this case is
	 * holding - the identical "update takes the conflicting row's lock" behaviour the comment
	 * over {@code hold} already measures for that route. Only once {@code pg_stat_activity}
	 * itself reports two OTHER backends waiting on a lock does releasing the lock mean anything:
	 * one of the two then updates the row and commits, and the other, unblocked in turn,
	 * re-reads a row that no longer says {@code waiting} and matches nothing - which is the
	 * branch this whole file exists to force rather than to hope for.
	 *
	 * <p><b>The wait for both to arrive happens WHILE the lock is held</b>, and the two
	 * {@code Future.get} calls happen only AFTER {@code holdingTheRow.execute} returns and the
	 * lock is released - reversed, the two requests could never finish and this case would
	 * hang rather than fail.
	 */
	@Test
	void theLoserMeetsARowAlreadyClaimedEveryTimeAndNotOnlyWhenTheSchedulerRaces() throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			Callable<MockHttpServletResponse> theApproval =
					() -> answer(ONE_MODERATOR, teamItem, true, null);
			Callable<MockHttpServletResponse> theRefusal =
					() -> answer(THE_OTHER_MODERATOR, teamItem, false, THE_REASON);

			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from verification where id = ? for update")
						.param(teamItem).query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the row is locked and nothing has been submitted yet, so a count of"
								+ " backends held up by this connection that is not nought is"
								+ " counting something other than the two requests below")
						.isZero();

				submitted.add(pool.submit(theApproval));
				submitted.add(pool.submit(theRefusal));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				/* AND NEITHER HAS BEEN ANSWERED, which is what names the branch. The refusal
				   `decide` gives when it reads a row already answered and the one `write`
				   gives when its update matches nothing are the same words, `SOMEBODY_ANSWERED
				   _IT_ALREADY`, so a status on its own cannot say which came back - which is
				   the very pair the note at the head of this class says a green barrier run
				   cannot tell apart. A request refused on the read is answered without going
				   near the row again and its Future is done by now; both of these are inside
				   the database, stopped by this connection, with nothing written. */
				assertThat(submitted)
						.as("a request that is not held up by this hold was refused before it"
								+ " reached the update, which is the branch this case is written"
								+ " to keep away from")
						.hasSize(2).noneMatch(Future::isDone);

				return null;
			});

			MockHttpServletResponse approval = submitted.get(0).get(30, TimeUnit.SECONDS);
			MockHttpServletResponse refusal = submitted.get(1).get(30, TimeUnit.SECONDS);

			assertThat(List.of(approval.getStatus(), refusal.getStatus()).stream().sorted().toList())
					.as("holding the row's lock until pg_stat_activity shows both requests queued"
							+ " behind it must still leave exactly one decision recorded and one"
							+ " refused, whichever the database let through first")
					.containsExactly(200, 409);

			assertThat(db.sql("select state from verification where id = ?")
					.param(teamItem).query(String.class).single())
					.isIn("approved", "rejected");
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * THE SECOND HOLD IS REFUSED BY THE ROW ITSELF AND NOT BY THE CHECK THAT CAME BEFORE IT.
	 *
	 * <p><b>The sequential case cannot reach this branch and never will.</b> {@code hold} asks
	 * {@code HoldingAnItem.mayTouch} first, off a plain read taken outside any transaction, and
	 * refuses there the moment a live hold belonging to somebody else is on the row. So „take it
	 * twice" - the shape every other case in {@code VerificationWriteApiTest} is written in -
	 * stops at that check every single time, and the count the claim itself answers with
	 * ({@code taken == 0}) is reached only when two moderators really are inside the statement
	 * together. {@code twoModeratorsTakingOneFreeItemLeaveOneHolderAndOneRefusal} above leaves
	 * that to a {@link CyclicBarrier}, which starts them together and then hands the ordering
	 * to the scheduler - the same dependence measured on the deciding route on 21.09.2026,
	 * where two runs of identical code gave identical test counts and different coverage.
	 *
	 * <p><b>What this case does instead.</b> It locks {@code verification}'s own row from a
	 * connection neither HTTP thread ever touches. Nothing holds the item yet, so both threads'
	 * read finds it free and both pass {@code mayTouch} whichever runs first; both then reach
	 * the insert, and the insert cannot proceed, because writing a child row takes {@code FOR
	 * KEY SHARE} on the parent through {@code verification_lock_verification_fk} and that
	 * conflicts with the {@code FOR UPDATE} held here. Measured 22.09.2026 against an empty
	 * {@code postgres:18.6} with this same key: {@code for update} stops that insert and
	 * {@code for no key update} does not, which is why the lock this case takes is the stronger
	 * one and why swapping it is the first mutation this case has to fail on.
	 *
	 * <p><b>THE BRANCH IS NAMED BY THE BLOCKING AND NOT BY THE STATUS, and that is a limit of
	 * this route written down rather than left to be found.</b> Both refusals {@code hold} can
	 * give an item that is still waiting - the check before the insert and the count after it -
	 * answer 409 with {@code SOMEBODY_ELSE_IS_READING_IT}, byte for byte the same response. No
	 * assertion over the answer, the body, the table or the holder can tell them apart, because
	 * from outside they are the same thing: one man was told somebody else has it. What IS
	 * observable is that neither request had been answered at a moment when both were stopped
	 * inside the database by this connection's lock - a request refused by the check would have
	 * been answered long before, having touched the row once and never come back. That pair of
	 * assertions, and not the 409, is what says the loser met the count.
	 */
	@Test
	void theSecondHoldIsRefusedByTheRowItselfAndNotByTheCheckThatCameBeforeIt() throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			Callable<MockHttpServletResponse> oneTaking = () -> take(ONE_MODERATOR, profileItem);
			Callable<MockHttpServletResponse> theOtherTaking =
					() -> take(THE_OTHER_MODERATOR, profileItem);

			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from verification where id = ? for update")
						.param(profileItem).query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the row is locked and nothing has been submitted yet, so a count of"
								+ " backends held up by this connection that is not nought is"
								+ " counting something other than the two requests below")
						.isZero();

				submitted.add(pool.submit(oneTaking));
				submitted.add(pool.submit(theOtherTaking));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				/* AND NEITHER HAS BEEN ANSWERED. See the note above: this is the whole of what
				   tells this branch from the check before it, since the two refusals are the
				   same bytes. Both are stopped inside the insert, so both got past the check
				   with the item free, and whichever loses will lose on the count. */
				assertThat(submitted)
						.as("a request that is not held up by this hold was refused before it"
								+ " reached the insert, which is the branch this case is written"
								+ " to keep away from")
						.hasSize(2).noneMatch(Future::isDone);

				return null;
			});

			MockHttpServletResponse one = submitted.get(0).get(30, TimeUnit.SECONDS);
			MockHttpServletResponse theOther = submitted.get(1).get(30, TimeUnit.SECONDS);

			assertThat(List.of(one.getStatus(), theOther.getStatus()).stream().sorted().toList())
					.as("both moderators were inside the insert with the item free, and the row"
							+ " let them both out saying yes - so one of them is about to read"
							+ " something the other is deciding")
					.containsExactly(200, 409);

			assertThat(db.sql("select count(*) from verification_lock where verification_id = ?")
					.param(profileItem).query(Integer.class).single()).isEqualTo(1);

			/* AND THE ONE HOLDING IT IS THE ONE WHO WAS TOLD SO, the same sentence the barrier
			   case makes: a count of one is satisfied by the loser holding it just as well. */
			long holder = db.sql("select held_by from verification_lock where verification_id = ?")
					.param(profileItem).query(Long.class).single();

			String winner = one.getStatus() == 200 ? ONE_MODERATOR : THE_OTHER_MODERATOR;

			assertThat(holder)
					.as("the item is held by the moderator who was refused it")
					.isEqualTo(accountOf(winner));
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * TWO APPROVALS OF ONE RUN, EACH WITH FIGURES OF ITS OWN, COUNT IT ONCE AND AT THE WINNER'S
	 * FIGURES, IN THE STANDINGS AND IN THE SUBMISSION ALIKE.
	 *
	 * <p><b>Why the results tab needs a forced case of its own.</b> Approving a run writes two
	 * rows after the claim: the result, and the submission it was decided from, written over with
	 * what was counted. Both must come AFTER the claim, and no sequential case can say whether
	 * they do: the second of two approvals meets a row already decided outside any transaction
	 * and never reaches either statement. Here both requests are inside the update together,
	 * stopped by this connection exactly as in
	 * {@link #theLoserMeetsARowAlreadyClaimedEveryTimeAndNotOnlyWhenTheSchedulerRaces}, so a
	 * statement moved in front of the claim is one the loser runs as well - a second result, or
	 * the loser's figures in the submission beside the winner's in the standings.
	 *
	 * <p><b>The two moderators set different figures and both differ from what was sent, in every
	 * one of the four</b>, so „the result and the submission agree" cannot be met by both still
	 * holding the copy that was sent, and „they are the winner's" cannot be met by the loser's.
	 */
	@Test
	void twoApprovalsOfOneRunWithFiguresOfTheirOwnCountItOnceAndAtTheWinnersFigures()
			throws Exception {
		aRunWaitsInTheResultsTab();

		String oneSets = "21.0000 310 120 6000";
		String theOtherSets = "23.5000 450 90 7000";

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			Callable<MockHttpServletResponse> one = () -> answerWith(ONE_MODERATOR, runItem,
					"{\"approved\":true,\"amended\":{\"distanceKm\":21.0,\"ascentM\":310,"
							+ "\"descentM\":120,\"seconds\":6000}}");
			Callable<MockHttpServletResponse> theOther = () -> answerWith(THE_OTHER_MODERATOR,
					runItem, "{\"approved\":true,\"amended\":{\"distanceKm\":23.5,\"ascentM\":450,"
							+ "\"descentM\":90,\"seconds\":7000}}");

			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from verification where id = ? for update")
						.param(runItem).query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the row is locked and nothing has been submitted yet, so a count of"
								+ " backends held up by this connection that is not nought is"
								+ " counting something other than the two requests below")
						.isZero();

				submitted.add(pool.submit(one));
				submitted.add(pool.submit(theOther));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				assertThat(submitted)
						.as("a request that is not held up by this hold was refused before it"
								+ " reached the claim, which is the branch this case is written to"
								+ " keep away from")
						.hasSize(2).noneMatch(Future::isDone);

				return null;
			});

			MockHttpServletResponse first = submitted.get(0).get(30, TimeUnit.SECONDS);
			MockHttpServletResponse second = submitted.get(1).get(30, TimeUnit.SECONDS);

			assertThat(List.of(first.getStatus(), second.getStatus()).stream().sorted().toList())
					.containsExactly(200, 409);

			String winners = first.getStatus() == 200 ? oneSets : theOtherSets;

			assertThat(db.sql("select distance_km || ' ' || ascent_m || ' ' || descent_m || ' '"
							+ " || seconds from result where competitor_id = ?")
					.param(founder).query(String.class).list())
					.as("the run was counted twice, or at the figures of the moderator who was"
							+ " refused")
					.containsExactly(winners);
			assertThat(db.sql("select distance_km || ' ' || ascent_m || ' ' || descent_m || ' '"
							+ " || seconds from result_submission where id = ?")
					.param(theRun).query(String.class).single())
					.as("the submission says something other than what the standings counted, so"
							+ " the moderator who was refused wrote into it")
					.isEqualTo(winners);
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * TWO APPROVALS OF ONE RUN ON A RACE THE CALENDAR DOES NOT HOLD MAKE ONE EVENT, ONE RACE AND
	 * ONE RESULT, AND THE EVENT IS THE WINNER'S.
	 *
	 * <p>Making the event and the race are two more statements after the claim, and the claim is
	 * what keeps the loser out of them (ADL O14, the owner's choice of 21.09.2026, in the record's
	 * wording: „u transakciji su rezultat, rang liste, trka i događaj ako nastaju"). No sequential
	 * case can say they come after it: the second of two approvals meets a row already decided
	 * outside any transaction and never reaches either. Here both requests are inside the claim
	 * together, stopped by this connection exactly as in
	 * {@link #theLoserMeetsARowAlreadyClaimedEveryTimeAndNotOnlyWhenTheSchedulerRaces}, so a
	 * statement moved in front of the claim is one the loser runs as well - and a second event,
	 * with a race and no result on it, is left in the calendar.
	 *
	 * <p><b>The two moderators name the event differently</b>, so which of the two events exists
	 * says whose approval made it, and the loser's name standing in the calendar is the fault.
	 */
	@Test
	void twoApprovalsOfOneRunOnARaceTheCalendarDoesNotHoldMakeOneEventOneRaceAndOneResult()
			throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			Callable<MockHttpServletResponse> one = () -> answerWith(ONE_MODERATOR, runItem,
					makingTheRace(ONE_NAME));
			Callable<MockHttpServletResponse> theOther = () -> answerWith(THE_OTHER_MODERATOR,
					runItem, makingTheRace(THE_OTHER_NAME));

			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from verification where id = ? for update")
						.param(runItem).query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the row is locked and nothing has been submitted yet, so a count of"
								+ " backends held up by this connection that is not nought is"
								+ " counting something other than the two requests below")
						.isZero();

				submitted.add(pool.submit(one));
				submitted.add(pool.submit(theOther));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				assertThat(submitted)
						.as("a request that is not held up by this hold was refused before it"
								+ " reached the claim, which is the branch this case is written to"
								+ " keep away from")
						.hasSize(2).noneMatch(Future::isDone);

				return null;
			});

			MockHttpServletResponse first = submitted.get(0).get(30, TimeUnit.SECONDS);
			MockHttpServletResponse second = submitted.get(1).get(30, TimeUnit.SECONDS);

			assertThat(List.of(first.getStatus(), second.getStatus()).stream().sorted().toList())
					.containsExactly(200, 409);

			String winners = first.getStatus() == 200 ? ONE_ADDRESS : THE_OTHER_ADDRESS;
			String losers = first.getStatus() == 200 ? THE_OTHER_ADDRESS : ONE_ADDRESS;

			assertThat(eventAt(losers))
					.as("the moderator who was refused made an event, and a race nobody ran stands"
							+ " in the calendar")
					.isEmpty();

			long event = eventAt(winners).orElseThrow(
					() -> new AssertionError("the moderator who was told yes made no event"));
			List<Long> races = db.sql("select id from race where event_id = ?").param(event)
					.query(Long.class).list();

			assertThat(races).hasSize(1);
			assertThat(db.sql("select count(*) from result where race_id = ? and competitor_id = ?")
					.params(races.get(0), founder).query(Integer.class).single())
					.as("the race was made and the run not counted on it, or counted twice")
					.isEqualTo(1);
			assertThat(db.sql("select race_id from result_submission where id = ?")
					.param(theRun).query(Long.class).single())
					.as("the submission points at a race other than the one it was counted on")
					.isEqualTo(races.get(0));
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * TWO APPROVALS OF TWO RUNS THAT TYPE THE SAME RACE OF AN EVENT THAT HAS NONE YET AT ONE INSTANT MAKE
	 * ONE RACE, AND BOTH RESULTS ARE ON IT (PDL, owner, 23.10.2026, „Bez duple trke” holds for the
	 * approval, the key being the one PR 637 asks of the league's save).
	 *
	 * <p>Both approvals find the event, and neither finds the race, because the other has not written it
	 * yet: the question about the race is only true once the event is HELD ({@code for no key update},
	 * {@code TheDayOfAnEvent#theEventHeldForThisWrite}), which is what puts the second approval behind
	 * the first. Two different runs and two different members, because one run is answered once and
	 * the second approval of it would stop at the claim, never reaching the event. This connection holds
	 * the event until the lock manager shows BOTH approvals queued behind it
	 * ({@link BlockedBehindThisHold}), the same way
	 * {@code ResultsByTheLeagueConcurrencyTest} forces the league's save, so the case does not depend
	 * on the scheduler. An approval that asked about the race before it held the event, or did not ask,
	 * makes a second race here, and each member's result lands on his own.
	 */
	@Test
	void twoApprovalsOfTheSameTypedRaceOfAnEventThatHasNoneYetMakeOneRaceAndBothResultsAreOnIt()
			throws Exception {
		another = db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, 'Drugi', 'Clan', 'F', date '1990-01-01', " + A_TOWN
						+ ", 2027, '0011223344558a42', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(THE_OTHER_MEMBER).query(Long.class).single();

		long event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured,"
						+ " description, link) values (?, ?, date '2026-09-12', " + A_TOWN
						+ ", 'race', false, '', '') returning id")
				.params(ONE_ADDRESS, ONE_NAME).query(Long.class).single();

		aRunOnARaceTheCalendarDoesNotHoldWaits();

		theOtherRun = db.sql("insert into result_submission (competitor_id, race_id, race_date,"
						+ " race_name, race_kind, event_kind, place_id, distance_km, ascent_m, descent_m,"
						+ " seconds, link, comment) values (?, null, date '2026-09-12', ?, 'length', 'race', "
						+ A_TOWN
						+ ", 12.0000, 90, 70, 3400, 'https://primer.rs/rezultati', '') returning id")
				.params(another, THE_NAME_HE_TYPED).query(Long.class).single();

		theOtherItem = db.sql("insert into verification (queue, competitor_id, subject, body,"
						+ " result_submission_id) values ('results', ?, ?, '', ?) returning id")
				.params(another, THE_NAME_HE_TYPED, theOtherRun).query(Long.class).single();

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			Callable<MockHttpServletResponse> one = () -> answerWith(ONE_MODERATOR, runItem,
					makingTheRace(ONE_NAME));
			Callable<MockHttpServletResponse> theOther = () -> answerWith(THE_OTHER_MODERATOR,
					theOtherItem, makingTheRace(ONE_NAME));

			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from btl_event where id = ? for update").param(event)
						.query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the event is held and nothing has been sent yet, so a count that is not"
								+ " nought is counting something other than the two approvals below")
						.isZero();

				submitted.add(pool.submit(one));
				submitted.add(pool.submit(theOther));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				assertThat(submitted).as("an approval went through without waiting for the event")
						.hasSize(2).noneMatch(Future::isDone);

				return null;
			});

			assertThat(List.of(submitted.get(0).get(30, TimeUnit.SECONDS).getStatus(),
					submitted.get(1).get(30, TimeUnit.SECONDS).getStatus())).containsExactly(200, 200);

			List<Long> races = db.sql("select id from race where event_id = ?").param(event)
					.query(Long.class).list();

			assertThat(races).as("a second race of the name was made").hasSize(1);
			assertThat(db.sql("select count(distinct race_id) from result where competitor_id in (?, ?)")
					.params(founder, another).query(Integer.class).single())
					.as("the two results are not on one race").isEqualTo(1);
			assertThat(db.sql("select count(*) from result where competitor_id in (?, ?)"
					+ " and race_id = ?").params(founder, another, races.get(0))
					.query(Integer.class).single()).isEqualTo(2);
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * AN APPROVAL THAT FAILS AFTER THE EVENT AND THE RACE ARE WRITTEN LEAVES NEITHER BEHIND, AND THE
	 * RUN STILL WAITING AS THE MEMBER SENT IT.
	 *
	 * <p>The cost the owner accepted with the decision, in the record's wording (PDL P9,
	 * 30.08.2026): „prevezivanje mora da bude atomsko sa upisom trke, inače nastane trka bez
	 * rezultata ili rezultat koji pokazuje na trku koje nema." A race with no result is exactly what
	 * an event and a race written on their own, outside the transaction that counts the run, would
	 * leave the moment anything after them failed - and nothing in a case that commits nothing, or
	 * in one where nothing fails, can see it.
	 *
	 * <p><b>So the approval is made to fail at its last statement, and nowhere else.</b> This
	 * connection holds the submission's row; the request writes the event, the race and the result,
	 * and stops at the statement that points the submission at the race. While it stands there,
	 * the lock manager is asked which tables it has already written - the event, the race and the
	 * result have to be among them, or the failure below would come before the writes it is about -
	 * and then its statement is cancelled. What a cancelled statement leaves is a fault answered
	 * by PostgreSQL's own code for it, {@code 57014}, and the verdict asks for that code and for no
	 * other reason to fail.
	 *
	 * <p><b>And the same answer, sent again with nothing holding the row, goes through</b>, so the
	 * failure was the cancellation and not something wrong with what was sent.
	 */
	@Test
	void anApprovalThatFailsAfterTheRaceIsWrittenLeavesNoEventNoRaceAndTheRunWaiting()
			throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		ExecutorService pool = Executors.newFixedThreadPool(1);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from result_submission where id = ? for update")
						.param(theRun).query(Integer.class).single();

				submitted.add(pool.submit(() -> answerWith(ONE_MODERATOR, runItem,
						makingTheRace(A_THIRD_NAME))));

				long stopped = theOneStoppedBehindThisHold();

				assertThat(db.sql("select c.relname from pg_locks l join pg_class c"
								+ " on c.oid = l.relation where l.pid = ? and l.granted"
								+ " and l.mode = 'RowExclusiveLock'")
						.param(stopped).query(String.class).list())
						.as("the request was stopped before it wrote the event, the race and the"
								+ " result, so cancelling it says nothing about them")
						.contains("btl_event", "race", "result");

				assertThat(db.sql("select pg_cancel_backend(cast(? as integer))").param(stopped)
						.query(Boolean.class).single()).isTrue();

				return null;
			});

			Throwable failed = catchThrowable(() -> submitted.get(0).get(30, TimeUnit.SECONDS));

			assertThat(sqlStateIn(failed))
					.as("the approval failed for a reason other than the cancellation: %s", failed)
					.isEqualTo("57014");

			assertThat(eventAt(A_THIRD_ADDRESS))
					.as("the event outlived the approval that made it, with a race nobody's run is"
							+ " counted on")
					.isEmpty();
			assertThat(db.sql("select count(*) from race where name = ?").param(A_THIRD_NAME)
					.query(Integer.class).single()).isZero();
			assertThat(db.sql("select count(*) from result where competitor_id = ?").param(founder)
					.query(Integer.class).single()).isZero();
			assertThat(db.sql("select state from verification where id = ?").param(runItem)
					.query(String.class).single()).isEqualTo("waiting");
			assertThat(db.sql("select race_name from result_submission where id = ? and race_id"
							+ " is null").param(theRun).query(String.class).single())
					.as("the submission no longer describes the race the member typed")
					.isEqualTo(THE_NAME_HE_TYPED);

			/* AND WITH NOTHING HOLDING THE ROW, THE SAME ANSWER GOES THROUGH. */
			assertThat(answerWith(ONE_MODERATOR, runItem, makingTheRace(A_THIRD_NAME)).getStatus())
					.isEqualTo(200);
			assertThat(eventAt(A_THIRD_ADDRESS)).isPresent();
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * AN ADDRESS TAKEN AFTER THE APPROVAL ASKED ABOUT IT PUTS THE RACE ON THE EVENT THAT TOOK IT, AND
	 * NO SECOND EVENT IS MADE.
	 *
	 * <p>PDL P9, owner, 19.10.2026: „Isti naziv ne pravi drugi događaj [...] Ukoliko unesem naziv koji
	 * ne postoji, pravi se novi", with „Nova trka na postojećem događaju", which overturned the refusal
	 * of 10.10.2026 that this case measured until then. The route asks before it claims the row, and
	 * that question cannot see an event another writer is making at the same moment, because that event
	 * is not committed yet; only the unique index sees it, and by then the row is claimed. What the
	 * question would have said a moment later is that the name has an event, so the race goes on it.
	 *
	 * <p><b>So this connection is the other writer.</b> It writes an event at the address the request
	 * is about to make and holds it uncommitted. The request asks, finds nothing, claims the row and
	 * stops at its own insert, behind this connection, and the lock manager says when it is there
	 * ({@link BlockedBehindThisHold}). Then this connection commits.
	 */
	@Test
	void anAddressTakenAfterTheApprovalAskedAboutItPutsTheRaceOnTheEventThatTookIt() throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		long theOneThatTookIt = takenWhileTheApprovalWaits("race");

		MockHttpServletResponse approved = theApprovalHeldUp.get(30, TimeUnit.SECONDS);

		assertThat(approved.getStatus()).isEqualTo(200);
		assertThat(db.sql("select id from btl_event where slug like ?").param(MADE_BY_THESE_CASES)
				.query(Long.class).list())
				.as("the approval made an event of its own beside the one that took the address")
				.containsExactly(theOneThatTookIt);

		List<Long> races = db.sql("select id from race where event_id = ? and name = ?")
				.params(theOneThatTookIt, A_THIRD_NAME).query(Long.class).list();

		assertThat(races).as("the race did not go on the event that took the address").hasSize(1);
		assertThat(db.sql("select race_id from result where competitor_id = ?").param(founder)
				.query(Long.class).single()).isEqualTo(races.get(0));
		assertThat(db.sql("select state from verification where id = ?").param(runItem)
				.query(String.class).single()).isEqualTo("approved");
	}

	/**
	 * AND WHERE WHAT TOOK THE ADDRESS IS NOT A RACE, THE APPROVAL IS REFUSED AFTER ITS CLAIM, AND THE
	 * ROW IT HAD CLAIMED WAITS AGAIN.
	 *
	 * <p>An event that is not a race holds no races (owner, 23.08.2026). Met after the claim, the
	 * refusal is thrown out of the transaction and takes the claim back with everything else: the row
	 * waiting, no race, no result, the submission as the member sent it, and one event at that address
	 * - the one that took it. The sentence is the one the same refusal gets before the claim.
	 */
	@Test
	void anAddressTakenMeanwhileByAnEventThatIsNotARaceRefusesItAndTheRowWaitsAgain()
			throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		long theOneThatTookIt = takenWhileTheApprovalWaits("training");

		MockHttpServletResponse refused = theApprovalHeldUp.get(30, TimeUnit.SECONDS);

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8)).contains("Taj događaj nije trka");
		theRowWaitsAsItWasSent();
		assertThat(db.sql("select id from btl_event where slug like ?").param(MADE_BY_THESE_CASES)
				.query(Long.class).list()).containsExactly(theOneThatTookIt);
	}

	/**
	 * AND AN ADDRESS TAKEN MEANWHILE BY AN EVENT OF THE OTHER KIND, an unscored race where the member sent a
	 * scored one, refuses it the same way and in its own words (PDL, 15.11.2026: „Vrsta je onakva kakvu je
	 * član izabrao"): the run would otherwise go on that event and take its kind. Asked of the event as it is
	 * held, which is the one place that can see it, since it was not there when the approval asked.
	 */
	@Test
	void anAddressTakenMeanwhileByAnEventOfTheOtherKindRefusesItAndTheRowWaitsAgain() throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		long theOneThatTookIt = takenWhileTheApprovalWaits("unscored");

		MockHttpServletResponse refused = theApprovalHeldUp.get(30, TimeUnit.SECONDS);

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
				.contains("Član je ovu trku prijavio kao drugu vrstu od ovog događaja.");
		theRowWaitsAsItWasSent();
		assertThat(db.sql("select id from btl_event where slug like ?").param(MADE_BY_THESE_CASES)
				.query(Long.class).list()).containsExactly(theOneThatTookIt);
	}

	/**
	 * AN EVENT BEING DELETED AS THE APPROVAL COMES REFUSES THE APPROVAL IN WORDS, AND THE ROW WAITS.
	 *
	 * <p>The moderator chose the event by its key, and this connection deletes it and holds the delete
	 * uncommitted. The route HOLDS the event before it asks anything about it
	 * ({@code VerificationWriteApi.theEventOfADescribedRunIsHeld}), so it stops behind the delete and,
	 * once that commits, finds no event and says so, as it would a moment later. Read plainly all the
	 * way, it would have written a race on an event being deleted, and met {@code race_event_fk} as a 500.
	 */
	@Test
	void anEventBeingDeletedAsTheApprovalComesRefusesItInWordsAndTheRowWaits()
			throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		long chosen = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured,"
						+ " description, link) values (?, ?, date '2026-09-20', " + A_TOWN + ","
						+ " 'race', false, '', '') returning id")
				.params(A_THIRD_ADDRESS, A_THIRD_NAME).query(Long.class).single();

		ExecutorService pool = Executors.newFixedThreadPool(1);

		try {
			Future<MockHttpServletResponse> held = holdingTheRow.execute(heldOpen -> {
				db.sql("delete from btl_event where id = ?").param(chosen).update();

				Future<MockHttpServletResponse> submitted = pool.submit(() -> answerWith(ONE_MODERATOR,
						runItem, "{\"approved\":true,\"newRace\":{\"eventId\":" + chosen
								+ ",\"raceName\":\"" + A_THIRD_NAME + "\",\"raceKind\":\"length\"}}"));

				theOneStoppedBehindThisHold();

				return submitted;
			});

			MockHttpServletResponse refused = held.get(30, TimeUnit.SECONDS);

			assertThat(refused.getStatus()).isEqualTo(400);
			assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
					.contains("Izabrani događaj više ne postoji u kalendaru.");
			theRowWaitsAsItWasSent();
			assertThat(eventAt(A_THIRD_ADDRESS)).isEmpty();
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * A CORRECTION WHOSE RESULT IS DELETED WHILE ITS APPROVAL WAITS IS ANSWERED AS A CARD SOMEBODY ANSWERED, since
	 * the deletion takes the submission and the card with it. The approval holds the race and has found the card
	 * waiting, and then waits for the member, whom this connection holds; the result goes meanwhile. Two approvals of
	 * one card do not come this way: the second is turned away where it finds the card no longer waiting.
	 */
	@Test
	void aCorrectionWhoseResultGoesWhileItsApprovalWaitsIsAnsweredAsAlreadyDecided() throws Exception {
		aRunWaitsInTheResultsTab();

		long counted = db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points) values (?, ?, date '2026-09-05', 20.0000, 200, 100, 7000,"
						+ " 10.00) returning id")
				.params(founder, theRace).query(Long.class).single();

		db.sql("update result_submission set amends_result_id = ? where id = ?").params(counted, theRun).update();

		ExecutorService pool = Executors.newFixedThreadPool(1);

		try {
			Future<MockHttpServletResponse> held = holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from competitor where id = ? for update").param(founder)
						.query(Integer.class).single();

				Future<MockHttpServletResponse> submitted = pool.submit(() -> answer(ONE_MODERATOR, runItem, true,
						null));

				theOneStoppedBehindThisHold();
				db.sql("delete from result where id = ?").param(counted).update();

				return submitted;
			});

			MockHttpServletResponse refused = held.get(30, TimeUnit.SECONDS);

			assertThat(refused.getStatus()).isEqualTo(409);
			assertThat(refused.getContentAsString(StandardCharsets.UTF_8)).contains("O stavci je već odlučeno.");
			assertThat(db.sql("select count(*) from result where competitor_id = ?").param(founder)
					.query(Integer.class).single()).isZero();
		} finally {
			pool.shutdownNow();
		}
	}

	/** The approval the two cases about a taken address send, held up behind this connection. */
	/**
	 * TWO APPROVALS OF TWO YEARS OF ONE RACE AT ONE INSTANT make one line of editions (PDL, 26.12.2026): the second
	 * waits for the first and finds its event. Without turns each makes its event where the other cannot see it, and
	 * the two are left apart. This connection holds both submissions, which an approval writes last.
	 */
	@Test
	void twoApprovalsOfTwoYearsOfOneRaceAtOneInstantTieTheSecondToTheFirst() throws Exception {
		another = anotherMember();
		aRunOnARaceTheCalendarDoesNotHoldWaits();
		aSecondRunOf("2025-09-12");

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from result_submission where id in (?, ?) for update").params(theRun, theOtherRun)
						.query(Integer.class).list();

				submitted.add(pool.submit(() -> answerWith(ONE_MODERATOR, runItem, makingTheRace(ONE_NAME))));
				submitted.add(pool.submit(() -> answerWith(THE_OTHER_MODERATOR, theOtherItem,
						makingTheRace(ONE_NAME))));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				return null;
			});

			assertThat(List.of(submitted.get(0).get(30, TimeUnit.SECONDS).getStatus(),
					submitted.get(1).get(30, TimeUnit.SECONDS).getStatus())).containsExactly(200, 200);

			assertThat(db.sql("select count(*) from btl_event later join btl_event earlier"
							+ " on earlier.id = later.copied_from where later.slug = ? and earlier.slug = ?")
					.params(ONE_ADDRESS, ONE_ADDRESS.replace("2026", "2025")).query(Integer.class).single())
					.isEqualTo(1);
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * THE EDITIONS IT COULD JOIN ARE HELD BEFORE ANYTHING IS WRITTEN. The new event goes between two here, and the
	 * earlier of them is being deleted: the deletion holds both, as {@code EventWriteApi} takes them. An approval that
	 * had already named the earlier one and then came for the later would wait for the deletion while the deletion
	 * waited for it.
	 */
	@Test
	void anApprovalWaitsForTheDeletionOfAnEditionItWouldFollowAndThenTiesToWhatStands() throws Exception {
		long earlier = anEditionOf("2025");
		long later = anEditionOf("2027");

		db.sql("update btl_event set copied_from = ? where id = ?").params(earlier, later).update();
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		ExecutorService pool = Executors.newFixedThreadPool(1);

		try {
			Future<MockHttpServletResponse> held = holdingTheRow.execute(heldOpen -> {
				db.sql("select id from btl_event where id = ? or copied_from = ? order by id for no key update")
						.params(earlier, earlier).query(Long.class).list();

				Future<MockHttpServletResponse> submitted = pool.submit(() -> answerWith(ONE_MODERATOR, runItem,
						makingTheRace(ONE_NAME)));

				theOneStoppedBehindThisHold();
				db.sql("delete from btl_event where id = ?").param(earlier).update();

				return submitted;
			});

			assertThat(held.get(30, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
			assertThat(db.sql("select copied_from from btl_event where id = ?").param(later).query(Long.class)
					.single()).isEqualTo(eventAt(ONE_ADDRESS).orElseThrow());
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * AND A NEIGHBOUR OF ANOTHER NAME IS HELD WITH THEM. The new event goes between two editions that were renamed, and
	 * the earlier of the two is being deleted. An approval that held the events of its own name alone would have named
	 * the earlier and come for the later while the deletion held both.
	 */
	@Test
	void anApprovalWaitsForTheDeletionOfARenamedNeighbourBeforeItNamesIt() throws Exception {
		long named = anEditionOf("2024");
		long earlier = anEditionOf("2025");
		long later = anEditionOf("2029");

		db.sql("update btl_event set name = 'Nova staza' where id in (?, ?)").params(earlier, later).update();
		db.sql("update btl_event set copied_from = ? where id = ?").params(named, earlier).update();
		db.sql("update btl_event set copied_from = ? where id = ?").params(earlier, later).update();
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		ExecutorService pool = Executors.newFixedThreadPool(1);

		try {
			Future<MockHttpServletResponse> held = holdingTheRow.execute(heldOpen -> {
				db.sql("select id from btl_event where id = ? or copied_from = ? order by id for no key update")
						.params(earlier, earlier).query(Long.class).list();

				Future<MockHttpServletResponse> submitted = pool.submit(() -> answerWith(ONE_MODERATOR, runItem,
						makingTheRace(ONE_NAME)));

				theOneStoppedBehindThisHold();
				db.sql("delete from btl_event where id = ?").param(earlier).update();

				return submitted;
			});

			/* A deadlock reaches the request as an exception, so the answer is asked for inside the assertion. */
			assertThatNoException().isThrownBy(() ->
					assertThat(held.get(30, TimeUnit.SECONDS).getStatus()).isEqualTo(200));
			assertThat(db.sql("select copied_from from btl_event where id = ?").param(eventAt(ONE_ADDRESS)
					.orElseThrow()).query(Long.class).single()).isEqualTo(named);
		} finally {
			pool.shutdownNow();
		}
	}

	private long anEditionOf(String year) {
		return db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, ?, cast(? as date), " + A_TOWN + ", 'race', false, '', '') returning id")
				.params(ONE_ADDRESS.replace("2026", year), ONE_NAME, year + "-09-12").query(Long.class).single();
	}

	private Future<MockHttpServletResponse> theApprovalHeldUp;

	/**
	 * AN EVENT OF THAT KIND WRITTEN AT THE ADDRESS THE APPROVAL IS ABOUT TO MAKE, held uncommitted
	 * until the approval has asked, found nothing, claimed the row and stopped at its own insert behind
	 * it, and then committed. The approval's answer is left in {@link #theApprovalHeldUp}.
	 */
	private long takenWhileTheApprovalWaits(String kind) {
		ExecutorService pool = Executors.newFixedThreadPool(1);

		try {
			return holdingTheRow.execute(heldOpen -> {
				long event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured,"
								+ " description, link) values (?, ?, date '2026-09-12', " + A_TOWN + ","
								+ " ?, false, '', '') returning id")
						.params(A_THIRD_ADDRESS, A_THIRD_NAME, kind).query(Long.class).single();

				theApprovalHeldUp = pool.submit(() -> answerWith(ONE_MODERATOR, runItem,
						makingTheRace(A_THIRD_NAME)));

				theOneStoppedBehindThisHold();

				return event;
			});
		} finally {
			pool.shutdown();
		}
	}

	/** What a refused approval leaves: the row waiting, no race, no result, the run as he sent it. */
	private void theRowWaitsAsItWasSent() {
		assertThat(db.sql("select count(*) from race where name = ?").param(A_THIRD_NAME)
				.query(Integer.class).single()).isZero();
		assertThat(db.sql("select count(*) from result where competitor_id = ?").param(founder)
				.query(Integer.class).single()).isZero();
		assertThat(db.sql("select state from verification where id = ?").param(runItem)
				.query(String.class).single())
				.as("the row the refused approval had claimed was left decided")
				.isEqualTo("waiting");
		assertThat(db.sql("select race_name from result_submission where id = ? and race_id"
						+ " is null").param(theRun).query(String.class).single())
				.as("the submission no longer describes the race the member typed")
				.isEqualTo(THE_NAME_HE_TYPED);
	}

	/**
	 * AN APPROVAL AT FIGURES WORTH MORE THAN ANY RUN IS REFUSED AND THE RUN WAITS AGAIN, AND AN APPROVAL AT
	 * FIGURES WORTH THE MOST A RUN CAN BE THEN GOES THROUGH (PDL P4, owner, 10.10.2026, „Nikad broj bodova
	 * nece biti veci nego trocifren uz jos dve decimale"). Here and not in {@code VerificationWriteApiTest}
	 * for the reason the case below gives: the refusal is met after the row is claimed, where the points
	 * are worked out, and only a transaction the route owns rolls the claim back. 130,8525 km over 15500
	 * seconds are worth 1000,00 and 130,8524 km 999,99.
	 */
	@Test
	void anApprovalAtFiguresWorthMoreThanAnyRunLeavesTheRunWaitingAndTheMostIsThenCounted() throws Exception {
		aRunWaitsInTheResultsTab();

		MockHttpServletResponse refused = answerWith(ONE_MODERATOR, runItem, "{\"approved\":true,\"amended\":"
				+ "{\"distanceKm\":130.8525,\"ascentM\":0,\"descentM\":0,\"seconds\":15500}}");

		assertThat(refused.getStatus()).as(refused.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(400);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
				.contains("Nemoguć rezultat.");
		assertThat(db.sql("select state from verification where id = ?").param(runItem)
				.query(String.class).single())
				.as("the row the refused approval had claimed was left decided")
				.isEqualTo("waiting");
		assertThat(db.sql("select count(*) from result where competitor_id = ?").param(founder)
				.query(Integer.class).single()).isZero();

		MockHttpServletResponse theMost = answerWith(ONE_MODERATOR, runItem, "{\"approved\":true,\"amended\":"
				+ "{\"distanceKm\":130.8524,\"ascentM\":0,\"descentM\":0,\"seconds\":15500}}");

		assertThat(theMost.getStatus()).as(theMost.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
		assertThat(db.sql("select points from result where competitor_id = ?").param(founder)
				.query(java.math.BigDecimal.class).single()).isEqualByComparingTo("999.99");
	}

	/**
	 * AN APPROVAL THAT MAKES THE RACE AT FIGURES WORTH MORE THAN ANY RUN MAKES NOTHING, AND THE RUN WAITS (review of
	 * PR 805, medium 2; {@code catch (TheRunIsImpossible)} in {@code VerificationWriteApi}). The refusal is met
	 * where the points are worked out, which is after the event, the race and the claim are written, so what is
	 * measured here is that the throw takes all of it back: 400 with the sentence, no event, no race, no result,
	 * and the row waiting as he sent it. Here and not in {@code VerificationWriteApiTest} for the reason of the
	 * case above: only a transaction the route owns rolls the claim back. The same answer at figures of a run
	 * then goes through, so the refusal was the figures and not the rest of what was sent.
	 */
	@Test
	void anApprovalThatMakesTheRaceAtFiguresNobodyRanMakesNoEventNoRaceNoResultAndTheRunWaits() throws Exception {
		aRunOnARaceTheCalendarDoesNotHoldWaits();

		String amended = ",\"amended\":{\"distanceKm\":130.8525,\"ascentM\":0,\"descentM\":0,\"seconds\":15500}}";
		MockHttpServletResponse refused = answerWith(ONE_MODERATOR, runItem,
				makingTheRace(A_THIRD_NAME).replaceFirst("}$", amended));

		assertThat(refused.getStatus()).as(refused.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(400);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8)).contains("Nemoguć rezultat.");
		assertThat(eventAt(A_THIRD_ADDRESS))
				.as("the event outlived the approval that was refused after it was made")
				.isEmpty();
		theRowWaitsAsItWasSent();

		assertThat(answerWith(ONE_MODERATOR, runItem, makingTheRace(A_THIRD_NAME)).getStatus()).isEqualTo(200);
		assertThat(eventAt(A_THIRD_ADDRESS)).isPresent();
	}

	/**
	 * A RUN ON A RACE HE ALREADY HAS A RESULT ON WAITS AGAIN AFTER THE REFUSED APPROVAL, AND THE
	 * MODERATOR'S OWN REFUSAL OF IT THEN GOES THROUGH.
	 *
	 * <p>PDL P6, 18.10.2026, the owner choosing among the outcomes offered: „Odobrenje prijave kad član
	 * već ima rezultat na toj trci se odbija, a prijava čeka: moderator dobija rečenicu [...] i prijavu
	 * odbija sam, svojim razlogom." Here and not in {@code VerificationWriteApiTest}, because the
	 * refusal is met after the row is claimed and only a transaction the route owns rolls the claim
	 * back; that class runs every route inside its own transaction and cannot see it.
	 */
	@Test
	void aRunOnARaceHeAlreadyHasAResultOnWaitsAgainAndHisRefusalThenGoesThrough() throws Exception {
		aRunWaitsInTheResultsTab();

		long his = db.sql("insert into result (competitor_id, race_id, race_date, distance_km,"
						+ " ascent_m, descent_m, seconds, points) values (?, ?, date '2026-09-05',"
						+ " 19.0000, 150, 150, 7000, 9.99) returning id")
				.params(founder, theRace).query(Long.class).single();

		MockHttpServletResponse refused = answer(ONE_MODERATOR, runItem, true, null);

		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
				.contains("Član već ima rezultat na toj trci, pa prijava ne može da se odobri."
						+ " Odbij je uz razlog.");
		assertThat(db.sql("select state from verification where id = ?").param(runItem)
				.query(String.class).single())
				.as("the row the refused approval had claimed was left decided")
				.isEqualTo("waiting");
		assertThat(db.sql("select id from result where competitor_id = ?").param(founder)
				.query(Long.class).list()).containsExactly(his);

		assertThat(answer(ONE_MODERATOR, runItem, false, THE_REASON).getStatus()).isEqualTo(200);
		assertThat(db.sql("select state || ' ' || reason from verification where id = ?")
				.param(runItem).query(String.class).single())
				.isEqualTo("rejected " + THE_REASON);
		assertThat(db.sql("select id from result where competitor_id = ?").param(founder)
				.query(Long.class).list()).containsExactly(his);
	}

	/**
	 * A RESULT OF HIS WRITTEN ON THE SAME RACE WHILE THE APPROVAL WRITES ITS OWN REFUSES THE APPROVAL,
	 * AND THE ROW IT HAD CLAIMED WAITS AGAIN.
	 *
	 * <p>PDL P6, 09.09.2026, „Član ima najviše jedan rezultat na jednoj trci", and what the approval
	 * does about it, PDL P6, 18.10.2026: refused with the owner's sentence, and the run waits. A result
	 * nobody has committed yet is seen by nothing but V65's key, so this connection is the other writer
	 * (the league entering the same run, or a second approval): it writes the founder's result on the
	 * race and holds it uncommitted. The request claims the row and stops at its own insert, behind this
	 * connection, and the lock manager says when it is there ({@link BlockedBehindThisHold}). Then this
	 * connection commits.
	 *
	 * <p>What has to be left is a refusal in the owner's words and nothing of the answer: the row
	 * waiting, one result and it is the one this connection wrote, the submission as he sent it. Written
	 * with a plain insert, the same request answers 500 (a duplicate key); without the key, 200 and two
	 * results.
	 */
	@Test
	void aResultOfHisWrittenWhileTheApprovalWritesItsOwnRefusesItAndTheRowWaitsAgain()
			throws Exception {
		aRunWaitsInTheResultsTab();

		ExecutorService pool = Executors.newFixedThreadPool(1);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			long theOneThatGotThere = holdingTheRow.execute(heldOpen -> {
				long written = db.sql("insert into result (competitor_id, race_id, race_date,"
								+ " distance_km, ascent_m, descent_m, seconds, points) values (?, ?,"
								+ " date '2026-09-05', 19.0000, 150, 150, 7000, 9.99) returning id")
						.params(founder, theRace).query(Long.class).single();

				submitted.add(pool.submit(() -> answer(ONE_MODERATOR, runItem, true, null)));

				theOneStoppedBehindThisHold();

				return written;
			});

			MockHttpServletResponse refused = submitted.get(0).get(30, TimeUnit.SECONDS);

			assertThat(refused.getStatus()).isEqualTo(409);
			assertThat(refused.getContentAsString(StandardCharsets.UTF_8))
					.contains("Član već ima rezultat na toj trci, pa prijava ne može da se odobri."
							+ " Odbij je uz razlog.");

			assertThat(db.sql("select id from result where competitor_id = ?").param(founder)
					.query(Long.class).list())
					.as("the refused approval wrote a result of its own beside the one already there")
					.containsExactly(theOneThatGotThere);
			assertThat(db.sql("select state from verification where id = ?").param(runItem)
					.query(String.class).single())
					.as("the row the refused approval had claimed was left decided")
					.isEqualTo("waiting");
			assertThat(db.sql("select distance_km || ' ' || ascent_m || ' ' || descent_m || ' '"
							+ " || seconds from result_submission where id = ?")
					.param(theRun).query(String.class).single())
					.as("the submission was written over by an approval that did not happen")
					.isEqualTo("20.0000 200 100 6600");
		} finally {
			pool.shutdownNow();
		}
	}

	/**
	 * THE LEAGUE'S SAVE HOLDS HIS ROW AND AN APPROVAL OF A RUN HE DESCRIBED IS MADE ONTO THE SAME
	 * RACE: THE APPROVAL WAITS BEFORE IT WRITES, IS REFUSED WITH THE OWNER'S SENTENCE, AND THERE IS NO
	 * DEADLOCK.
	 *
	 * <p>PDL P6, 18.10.2026, the owner: an approval is refused with the sentence while he has a result
	 * on the race, and the run waits. The league's save ({@link ResultsByTheLeagueApi}) holds his {@code
	 * competitor} row {@code for no key update} before it judges a row, and the approval asks for it at the same
	 * strength before it inserts. An approval that simply inserted, or asked only for the share its insert takes
	 * anyway, would be let through and written, and the save, which has judged by then that he has no result on
	 * the race, would meet the approval's row in V65's unique index and be refused as a whole.
	 *
	 * <p><b>Only a run he DESCRIBED can do it</b>, and that is why the setup is one: the save asks
	 * whether a submission of his waits for the race ({@code hisSubmissionWaits}), and a described run
	 * names no race, so it is invisible there until the moderator chooses one at approval.
	 *
	 * <p><b>The order is forced from three connections, not left to the scheduler.</b> This one holds
	 * the SECOND member's row, so the save locks the founder's and stops at the other's; the approval
	 * is sent only once the lock manager shows the save stopped
	 * ({@link BlockedBehindThisHold#count}), and the hold is released only once it shows the approval
	 * stopped as well, behind the save. Then the save is written and the approval is refused with the
	 * owner's sentence, one result of his stands, and the row is waiting with the submission as he
	 * described it. The outcome of the approval is kept apart from the exception a deadlock would
	 * raise, so that the case fails on its own assertion about the status and not on a clock.
	 */
	@Test
	void anApprovalOntoARaceTheLeagueIsEnteringHimOnWaitsForItAndIsRefusedAndNeverDeadlocks()
			throws Exception {
		another = db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at)"
						+ " values (?, 'Drugi', 'Clan', 'F', date '1990-01-01', " + A_TOWN
						+ ", 2027, '0011223344558a42', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(THE_OTHER_MEMBER).query(Long.class).single();

		theEvent = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured,"
						+ " description, link) values ('istovremena-odluka-liga', 'Istovremena liga',"
						+ " date '2026-05-01', " + A_TOWN + ", 'race', false, '', '') returning id")
				.query(Long.class).single();

		theRace = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, 'Istovremena desetka', false,"
						+ " date '2026-05-01', 'length', 0, 10.00, 50, 50) returning id")
				.param(theEvent).query(Long.class).single();

		theRun = db.sql("insert into result_submission (competitor_id, race_id, race_date,"
						+ " race_name, race_kind, event_kind, place_id, distance_km, ascent_m, descent_m,"
						+ " seconds, link, comment) values (?, null, date '2026-05-01', 'Opisana', 'length',"
						+ " 'race', "
						+ A_TOWN + ", 10.0000, 50, 50, 3300, 'https://primer.rs/rezultati', '')"
						+ " returning id")
				.param(founder).query(Long.class).single();

		runItem = db.sql("insert into verification (queue, competitor_id, subject, body,"
						+ " result_submission_id) values ('results', ?, 'Opisana', '', ?)"
						+ " returning id")
				.params(founder, theRun).query(Long.class).single();

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<Outcome>> submitted = new ArrayList<>();

		try {
			holdingTheRow.execute(heldOpen -> {
				db.sql("select 1 from competitor where id = ? for update")
						.param(another).query(Integer.class).single();

				assertThat(BlockedBehindThisHold.count(db))
						.as("the row is held and nothing has been sent yet, so a count that is not"
								+ " nought is counting something other than the two requests below")
						.isZero();

				submitted.add(pool.submit(() -> outcomeOf(() -> http.perform(
								post("/api/races/" + theRace + "/results").with(csrf())
										.cookie(new Cookie(SessionCookie.NAME, sessions.get(ONE_MODERATOR)))
										.contentType(MediaType.APPLICATION_JSON)
										.content("{\"rows\":[{\"memberNumber\":\"" + THE_FOUNDER
												+ "\",\"seconds\":3600},{\"memberNumber\":\""
												+ THE_OTHER_MEMBER + "\",\"seconds\":4000}]}"))
						.andReturn().getResponse())));

				Instant deadline = Instant.now().plusSeconds(10);

				while (BlockedBehindThisHold.count(db) < 1) {
					assertThat(Instant.now()).as("the save never stopped at the second member's row")
							.isBefore(deadline);

					try {
						Thread.sleep(20);
					} catch (InterruptedException e) {
						throw new RuntimeException(e);
					}
				}

				submitted.add(pool.submit(() -> outcomeOf(() -> answerWith(THE_OTHER_MODERATOR,
						runItem, "{\"approved\":true,\"raceId\":" + theRace + "}"))));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException e) {
					throw new RuntimeException(e);
				}

				assertThat(submitted).as("a request went through without waiting").noneMatch(Future::isDone);

				return null;
			});

			Outcome save = submitted.get(0).get(30, TimeUnit.SECONDS);
			Outcome approval = submitted.get(1).get(30, TimeUnit.SECONDS);

			assertThat(save.status()).as("the league's save: " + save.body()).isEqualTo(201);
			assertThat(approval.status())
					.as("the approval, which a deadlock answers 500: " + approval.body())
					.isEqualTo(409);
			assertThat(approval.body())
					.contains("Član već ima rezultat na toj trci, pa prijava ne može da se odobri."
							+ " Odbij je uz razlog.");

			assertThat(db.sql("select count(*) from result where competitor_id = ? and race_id = ?")
					.params(founder, theRace).query(Integer.class).single())
					.as("one result of his on the race, the save's").isEqualTo(1);
			assertThat(db.sql("select count(*) from result where competitor_id = ? and race_id = ?")
					.params(another, theRace).query(Integer.class).single())
					.as("the save wrote the other member as well").isEqualTo(1);
			assertThat(db.sql("select state from verification where id = ?").param(runItem)
					.query(String.class).single())
					.as("the row the refused approval had claimed was left decided")
					.isEqualTo("waiting");
			assertThat(db.sql("select coalesce(race_name, '-') || ' ' || coalesce(race_id::text, '-')"
							+ " from result_submission where id = ?")
					.param(theRun).query(String.class).single())
					.as("the submission was written over by an approval that did not happen")
					.isEqualTo("Opisana -");
		} finally {
			pool.shutdownNow();
		}
	}

	/** What a request answered, or the fault it ended in as a 500, so a case asserts on a status. */
	private record Outcome(int status, String body) {
	}

	private Outcome outcomeOf(Callable<MockHttpServletResponse> request) {
		try {
			MockHttpServletResponse answered = request.call();

			return new Outcome(answered.getStatus(),
					answered.getContentAsString(StandardCharsets.UTF_8));
		} catch (Exception fault) {
			StringBuilder chain = new StringBuilder();

			for (Throwable cause = fault; cause != null; cause = cause.getCause()) {
				chain.append(cause).append(" | ");
			}

			return new Outcome(500, chain.toString());
		}
	}

	/**
	 * A RUN OF THE FOUNDER'S WAITING IN THE RESULTS TAB ON A RACE THE CALENDAR DOES NOT HOLD,
	 * described the way the member's own route writes one, on a day this clock - the real one - has
	 * long passed.
	 */
	private void aRunOnARaceTheCalendarDoesNotHoldWaits() {
		theRun = db.sql("insert into result_submission (competitor_id, race_id, race_date,"
						+ " race_name, race_kind, event_kind, place_id, distance_km, ascent_m, descent_m,"
						+ " seconds, link, comment) values (?, null, date '2026-09-12', ?, 'length', 'race', "
						+ A_TOWN
						+ ", 12.0000, 80, 60, 3300, 'https://primer.rs/rezultati', '') returning id")
				.params(founder, THE_NAME_HE_TYPED).query(Long.class).single();

		runItem = db.sql("insert into verification (queue, competitor_id, subject, body,"
						+ " result_submission_id) values ('results', ?, ?, '', ?) returning id")
				.params(founder, THE_NAME_HE_TYPED, theRun).query(Long.class).single();
	}

	private long anotherMember() {
		return db.sql("insert into competitor (" + COMPETITOR_COLUMNS + ") values (?, 'Drugi', 'Clan', 'F',"
						+ " date '1990-01-01', " + A_TOWN + ", null, null, 2027, '0011223344558a43', null, '', false,"
						+ " 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(THE_OTHER_MEMBER).query(Long.class).single();
	}

	/** The other member's run of the same race on that day, waiting. */
	private void aSecondRunOf(String day) {
		theOtherRun = db.sql("insert into result_submission (competitor_id, race_id, race_date, race_name,"
						+ " race_kind, event_kind, place_id, distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " values (?, null, cast(? as date), ?, 'length', 'race', " + A_TOWN
						+ ", 12.0000, 90, 70, 3400, 'https://primer.rs/rezultati', '') returning id")
				.params(another, day, THE_NAME_HE_TYPED).query(Long.class).single();

		theOtherItem = db.sql("insert into verification (queue, competitor_id, subject, body, result_submission_id)"
						+ " values ('results', ?, ?, '', ?) returning id")
				.params(another, THE_NAME_HE_TYPED, theOtherRun).query(Long.class).single();
	}

	/** An approval that makes the event and its race of a length under one name, as JSON. */
	private static String makingTheRace(String name) {
		return "{\"approved\":true,\"newRace\":{\"eventName\":\"" + name + "\",\"raceName\":\""
				+ name + "\",\"raceKind\":\"length\"}}";
	}

	private Optional<Long> eventAt(String address) {
		return db.sql("select id from btl_event where slug = ?").param(address).query(Long.class)
				.optional();
	}

	/**
	 * THE ONE REQUEST STOPPED BEHIND THIS CONNECTION, once it is there, and its backend.
	 *
	 * <p>Waited for through {@link BlockedBehindThisHold#count}, which reads the lock manager fresh
	 * each time; the backend is then read through the same question, so the one cancelled is the
	 * one this connection is holding up and no other.
	 */
	private long theOneStoppedBehindThisHold() {
		Instant deadline = Instant.now().plusSeconds(10);

		while (BlockedBehindThisHold.count(db) < 1) {
			if (Instant.now().isAfter(deadline)) {
				throw new IllegalStateException("the request never reached the statement this"
						+ " connection is holding up");
			}

			try {
				Thread.sleep(20);
			} catch (InterruptedException e) {
				throw new RuntimeException(e);
			}
		}

		db.sql("select pg_stat_clear_snapshot()::text").query(String.class).single();

		return db.sql("select pid from pg_stat_activity where pg_backend_pid() = any("
						+ "pg_blocking_pids(pid))")
				.query(Long.class).single();
	}

	/** The SQLSTATE of the first database fault in a chain of causes, or nothing. */
	private static String sqlStateIn(Throwable failed) {
		for (Throwable cause = failed; cause != null; cause = cause.getCause()) {
			if (cause instanceof SQLException fault && fault.getSQLState() != null) {
				return fault.getSQLState();
			}
		}

		return null;
	}

	/**
	 * A RUN OF THE FOUNDER'S WAITING IN THE RESULTS TAB, AT A FREE RACE ALREADY RUN.
	 *
	 * <p>Free, so all four figures are the runner's and every one a moderator sets is counted;
	 * run on a day this clock - the real one - has long passed. Sent at 20 km, 200 m up, 100 m
	 * down and 1:50:00, which neither moderator above sets.
	 */
	private void aRunWaitsInTheResultsTab() {
		theEvent = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured,"
						+ " description, link) values ('istovremena-odluka-trka', 'Istovremena trka',"
						+ " date '2026-09-05', " + A_TOWN + ", 'race', false, '', '') returning id")
				.query(Long.class).single();

		theRace = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, 'Slobodna trka', false,"
						+ " date '2026-09-05', 'free', 0, 0, 0, 0) returning id")
				.param(theEvent).query(Long.class).single();

		theRun = db.sql("insert into result_submission (competitor_id, race_id, race_date,"
						+ " distance_km, ascent_m, descent_m, seconds, link, comment) values (?, ?,"
						+ " date '2026-09-05', 20.0000, 200, 100, 6600, 'https://primer.rs/rezultati',"
						+ " '') returning id")
				.params(founder, theRace).query(Long.class).single();

		runItem = db.sql("insert into verification (queue, competitor_id, subject, body,"
						+ " result_submission_id) values ('results', ?, 'Slobodna trka', '', ?)"
						+ " returning id")
				.params(founder, theRun).query(Long.class).single();
	}

	/** The same call {@link #answer} makes, with the body written out whole. */
	private MockHttpServletResponse answerWith(String email, long id, String body)
			throws Exception {
		return http.perform(post("/api/verification/" + id + "/decision").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email)))
						.contentType(MediaType.APPLICATION_JSON)
						.content(TheRunHeSaw.beside(db, id, TheTeamHeSaw.beside(db, id, body))))
				.andReturn().getResponse();
	}

	/** Two calls released together, in the order they were given. */
	private List<MockHttpServletResponse> atTheSameInstant(
			Callable<MockHttpServletResponse> one, Callable<MockHttpServletResponse> other)
			throws Exception {

		ExecutorService pool = Executors.newFixedThreadPool(2);
		CyclicBarrier bothReady = new CyclicBarrier(2);

		try {
			Future<MockHttpServletResponse> first = pool.submit(() -> {
				bothReady.await();
				return one.call();
			});
			Future<MockHttpServletResponse> second = pool.submit(() -> {
				bothReady.await();
				return other.call();
			});

			return List.of(first.get(30, TimeUnit.SECONDS), second.get(30, TimeUnit.SECONDS));
		} finally {
			pool.shutdownNow();
		}
	}

	private MockHttpServletResponse answer(String email, long id, boolean approved, String reason)
			throws Exception {
		String body = reason == null
				? "{\"approved\":" + approved + "}"
				: "{\"approved\":" + approved + ",\"reason\":\"" + reason + "\"}";

		return http.perform(post("/api/verification/" + id + "/decision").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email)))
						.contentType(MediaType.APPLICATION_JSON)
						.content(TheRunHeSaw.beside(db, id, TheTeamHeSaw.beside(db, id, body))))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse take(String email, long id) throws Exception {
		return http.perform(post("/api/verification/" + id + "/hold").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email))))
				.andReturn().getResponse();
	}

	private long accountOf(String email) {
		return db.sql("select id from account where email = ?")
				.param(email).query(Long.class).single();
	}

	private void moderator(String email) {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Probni', 'Probic', ?, (select id from role where code = 'moderator'))")
				.param(email).update();

		for (String right : List.of("entity:teams", "entity:members", "entity:events")) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(email, right).update();
		}

		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at,"
						+ " expires_at) values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))),
						Timestamp.from(now), Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		sessions.put(email, session.secret());
	}
}
