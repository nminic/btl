package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * TWO ADMINISTRATORS ORDER THE SAME SHIRTS AT ONCE: ONE ORDER IS WRITTEN DOWN, WHOLE AND UNDER ONE NAME, AND THE OTHER
 * IS TOLD THAT THE COUNT HAS MOVED ({@link RosterShirtApi}).
 *
 * <p>The order is forced and not left to the scheduler: this case holds the row of one of the members in
 * {@code member_shirt} without committing it, so both requests stop on it, and only when the lock manager shows both
 * stopped ({@link BlockedBehindThisHold}) is it taken back. The two name the members in opposite orders.
 *
 * <p>Not {@code @Transactional}: every request has a transaction of its own, so this is also where a refused order is seen
 * to have left nothing behind, and {@link #takeBackWhatWasCommitted} takes the rows out.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AnOrderOfShirtsSentTwiceAtOnceTest {

	private static final List<String> THE_TWO = List.of("majice-prvi@primer.rs", "majice-drugi@primer.rs");

	private static final List<String> NUMBERS = List.of("000951", "000952", "000953");

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private TransactionTemplate holdingTheRow;

	private final List<SecretToken> sessions = new ArrayList<>();

	private final List<Long> members = new ArrayList<>();

	@BeforeEach
	void threeMembersAndTwoAdministrators() {
		for (String number : NUMBERS) {
			members.add(db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
							+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
							+ " shirt_size, health_statement_at) values (?, 'Naruceni', 'Majic', 'F', date '1990-05-05',"
							+ " (select id from place where rank = 1), 2027, '0000000000' || ?, '', false, 'none', 'Otac',"
							+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
					.params(number, number).query(Long.class).single());
			HeldOn.season(db, members.getLast(), 2027, "feeExempt");
		}

		for (String email : THE_TWO) {
			db.sql("insert into account (first_name, last_name, email, role_id)"
					+ " values ('Sava', ?, ?, (select id from role where code = 'superadmin'))").params(email, email).update();
			sessions.add(ASessionOfACase.openFor(db, email, Instant.now()));
		}
	}

	@AfterEach
	void takeBackWhatWasCommitted() {
		db.sql("delete from shirt_file").update();
		members.forEach(one -> db.sql("delete from competitor where id = ?").param(one).update());
		THE_TWO.forEach(one -> db.sql("delete from account where email = ?").param(one).update());
	}

	@Test
	void oneOfTwoOrdersIsWrittenDownWhole() throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();

		try {
			holdingTheRow.executeWithoutResult(heldOpen -> {
				db.sql("insert into member_shirt (competitor_id, season, size, gender, ordered_at, ordered_by_name)"
						+ " values (?, 2027, 'M', 'F', now(), 'Niko')").param(members.getFirst()).update();
				assertThat(BlockedBehindThisHold.count(db)).isZero();

				submitted.add(pool.submit(() -> order(0, 0, 1, 2)));
				submitted.add(pool.submit(() -> order(1, 2, 1, 0)));

				Instant deadline = Instant.now().plusSeconds(10);

				while (BlockedBehindThisHold.count(db) < 2) {
					assertThat(Instant.now()).as("both orders stop behind the held row").isBefore(deadline);
					pause();
				}

				assertThat(submitted).noneMatch(Future::isDone);
				heldOpen.setRollbackOnly();
			});

			List<Integer> statuses = new ArrayList<>();

			for (Future<MockHttpServletResponse> one : submitted) {
				statuses.add(one.get(30, TimeUnit.SECONDS).getStatus());
			}

			assertThat(statuses).containsExactlyInAnyOrder(200, 409);
			assertThat(ordered()).hasSize(3).containsOnly("Sava " + THE_TWO.get(statuses.indexOf(200)));
		}
		finally {
			pool.shutdownNow();
		}
	}

	/** One of three has changed his size since he was counted: the two who had not are taken back out. */
	@Test
	void aRefusedOrderLeavesNothingBehind() throws Exception {
		db.sql("update competitor set shirt_size = 'L' where id = ?").param(members.get(2)).update();
		db.sql("insert into shirt_file (season, men, women, taken_at, taken_by_name)"
				+ " values (2027, '{0,0,0,0,0,0,0}', '{0,0,3,0,0,0,0}', now(), 'Sava')").update();

		MockHttpServletResponse answer = order(0, 0, 1, 2);

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"theCountHasMoved\"}");
		assertThat(ordered()).isEmpty();
		assertThat(db.sql("select ordered_at is null from shirt_file").query(Boolean.class).single())
				.as("the file still waits for its order").isTrue();
	}

	private List<String> ordered() {
		return db.sql("select ordered_by_name from member_shirt where competitor_id in (?, ?, ?)").params(members)
				.query(String.class).list();
	}

	private MockHttpServletResponse order(int who, int first, int second, int third) throws Exception {
		return http.perform(post("/api/roster/shirts/order").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(who).secret()))
						.contentType(MediaType.APPLICATION_JSON).content(RosterShirtApiTest.order(2027, members.get(first), "M", "F",
								members.get(second), "M", "F", members.get(third), "M", "F")))
				.andReturn().getResponse();
	}

	private static void pause() {
		try {
			Thread.sleep(20);
		}
		catch (InterruptedException interrupted) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(interrupted);
		}
	}
}
