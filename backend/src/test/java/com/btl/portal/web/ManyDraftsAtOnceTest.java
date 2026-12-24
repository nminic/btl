package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import com.sun.management.ThreadMXBean;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.lang.management.ManagementFactory;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * MANY DRAFTS OF THE WRITTEN PAGES AT ONE INSTANT ({@link OneDraftAtATime}): thirty two saves of the largest text of one
 * letter in a line stopped the whole portal for want of memory (review of the pages and their screen, 24.12.2026, V1).
 *
 * <p>Nothing here is rolled back by itself, because the requests are on threads of their own; what they write is taken away.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ManyDraftsAtOnceTest {

	private static final String EDITOR = "mnogo-nacrta@primer.rs";

	private static final String PAGE = "rec-predsednika";

	private static final ThreadMXBean MEMORY = (ThreadMXBean) ManagementFactory.getThreadMXBean();

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private HikariDataSource pool;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private OneDraftAtATime drafting;

	private String cookie;

	@BeforeEach
	void anEditor() {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values ('Ime', 'Prezime', ?,"
				+ " (select id from role where code = 'superadmin'), now())").param(EDITOR).update();
		SecretToken session = SecretToken.fresh();
		Instant now = Instant.now();
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(EDITOR, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS))).update();
		cookie = session.secret();
	}

	@AfterEach
	void nothingOfItStays() {
		db.sql("delete from page_draft").update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(EDITOR).update();
		db.sql("delete from account where email = ?").param(EDITOR).update();
	}

	private MockHttpServletResponse send(HttpMethod method, String address, Object body) throws Exception {
		return http.perform(request(method, "/api/" + address).with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body))).andReturn().getResponse();
	}

	/** The reviewer's text: five sections, as many lines of one letter as fit into each, in both languages. */
	private ObjectNode largest(long revision, String sr, String en) {
		return written(5, 9_990, revision, sr, en);
	}

	private ObjectNode written(int parts, int lines, long revision, String sr, String en) {
		ObjectNode form = mapper.createObjectNode().put("revision", revision).put("basedOn", 1);
		form.putObject("title").put("sr", "Naslov").put("en", "Title");
		ArrayNode sections = form.putArray("sections");

		for (int at = 0; at < parts; at++) {
			ObjectNode section = sections.addObject().put("key", "t" + at).put("englishOrigin", "person").put("englishRead", "no");
			section.putObject("sr").put("heading", "N").put("body", String.join("\n", Collections.nCopies(lines, sr)));
			section.putObject("en").put("heading", "H").put("body", String.join("\n", Collections.nCopies(lines, en)));
		}

		return form;
	}

	private static void until(BooleanSupplier so) throws InterruptedException {
		for (int tries = 0; !so.getAsBoolean(); tries++) {
			assertThat(tries).as("ten seconds are enough").isLessThan(1_000);
			Thread.sleep(10);
		}
	}

	private record Answered(int status, long bytes) {
	}

	/**
	 * One of them is saved and the others are told, that the draft has moved on or that they come too early; none fails.
	 * Meanwhile the rest of the portal answers. All of them together take no more than a few would, each on its own turn:
	 * that is what keeps the memory, and it is counted here because the machine of the test has more of it than the server.
	 * The second text is the dearest of those that are compared at all: every section has just as many lines as may be.
	 */
	@ParameterizedTest
	@CsvSource({"32,5,9990", "64,5,9990", "32,49,500", "64,49,500"})
	void manySavesOfTheLargestTextAtOnceLeaveThePortalAnswering(int together, int parts, int lines) throws Exception {
		MockHttpServletResponse first = send(HttpMethod.PUT, "pages/" + PAGE + "/draft", written(parts, lines, 0, "a", "c"));
		assertThat(first.getStatus()).isEqualTo(200);
		ObjectNode next = written(parts, lines, mapper.readTree(first.getContentAsString()).path("revision").asLong(), "b", "d");
		CountDownLatch go = new CountDownLatch(1);

		try (ExecutorService threads = Executors.newFixedThreadPool(together)) {
			List<Future<Answered>> all = new ArrayList<>();

			for (int at = 0; at < together; at++) {
				all.add(threads.submit(() -> {
					go.await();
					long before = MEMORY.getCurrentThreadAllocatedBytes();
					int status = send(HttpMethod.PUT, "pages/" + PAGE + "/draft", next).getStatus();

					return new Answered(status, MEMORY.getCurrentThreadAllocatedBytes() - before);
				}));
			}

			go.countDown();
			int others = 0;

			while (!all.stream().allMatch(Future::isDone)) {
				long begun = System.nanoTime();
				assertThat(send(HttpMethod.GET, "countries", "").getStatus()).isEqualTo(200);
				assertThat(Duration.ofNanos(System.nanoTime() - begun)).as("the rest of the portal").isLessThan(Duration.ofSeconds(3));
				others++;
			}

			List<Answered> answers = new ArrayList<>();

			for (Future<Answered> one : all) {
				answers.add(one.get());
			}

			assertThat(others).isPositive();
			assertThat(answers).extracting(Answered::status).containsOnlyOnce(200).allMatch(status -> List.of(200, 409, 503).contains(status));
			assertThat(answers.stream().mapToLong(Answered::bytes).sum() / 1_048_576).as("megabytes, of all of them").isLessThan(6_000);
		}
	}

	/** Every way to a draft, while somebody else has his turn and the queue is full; and what does not read one goes on. */
	@Test
	void whoeverReadsADraftWaitsForHisTurnWithNothingHeldAndIsToldWhereTheQueueIsFull() throws Exception {
		MockHttpServletResponse first = send(HttpMethod.PUT, "pages/" + PAGE + "/draft", largest(0, "a", "c"));
		long revision = mapper.readTree(first.getContentAsString()).path("revision").asLong();
		CountDownLatch over = new CountDownLatch(1);
		CountDownLatch begun = new CountDownLatch(1);

		try (ExecutorService threads = Executors.newCachedThreadPool()) {
			Future<Boolean> turn = threads.submit(() -> drafting.inTurn(one -> {
				begun.countDown();

				try {
					return over.await(30, TimeUnit.SECONDS);
				}
				catch (InterruptedException stopped) {
					throw new IllegalStateException(stopped);
				}
			}));
			assertThat(begun.await(10, TimeUnit.SECONDS)).as("the turn is free when the case begins").isTrue();
			List<Future<MockHttpServletResponse>> waiting = new ArrayList<>();
			ObjectNode late = mapper.createObjectNode().put("revision", 0).put("section", "t0");

			for (int at = 0; at < OneDraftAtATime.WAITING_AT_MOST; at++) {
				int one = at % 4;
				waiting.add(threads.submit(() -> switch (one) {
					case 0 -> send(HttpMethod.GET, "pages/" + PAGE + "/draft", "");
					case 1 -> send(HttpMethod.PUT, "pages/" + PAGE + "/draft", largest(0, "b", "d"));
					case 2 -> send(HttpMethod.POST, "pages/" + PAGE + "/draft/translated", late);
					default -> send(HttpMethod.POST, "pages/" + PAGE + "/versions", late);
				}));
			}

			until(() -> drafting.waiting() == OneDraftAtATime.WAITING_AT_MOST);
			assertThat(pool.getHikariPoolMXBean().getActiveConnections()).as("connections held by those who wait").isZero();

			ObjectNode asked = mapper.createObjectNode().put("revision", revision).put("number", 1).put("section", "t0");
			assertThat(send(HttpMethod.GET, "pages/standing", "").getStatus()).isEqualTo(503);
			assertThat(send(HttpMethod.GET, "pages/" + PAGE + "/draft", "").getStatus()).isEqualTo(503);
			assertThat(send(HttpMethod.PUT, "pages/" + PAGE + "/draft", largest(revision, "b", "d")).getStatus()).isEqualTo(503);
			assertThat(send(HttpMethod.POST, "pages/" + PAGE + "/draft/restored", asked).getStatus()).isEqualTo(503);
			assertThat(send(HttpMethod.POST, "pages/" + PAGE + "/draft/translated", asked).getStatus()).isEqualTo(503);
			MockHttpServletResponse published = send(HttpMethod.POST, "pages/" + PAGE + "/versions", asked);
			assertThat(published.getStatus()).isEqualTo(503);
			assertThat(published.getContentAsString()).as("a reason the screen would take for a refusal that stays").doesNotContain("reason");

			assertThat(send(HttpMethod.GET, "pages", "").getStatus()).isEqualTo(200);
			assertThat(send(HttpMethod.GET, "pages/" + PAGE + "/versions", "").getStatus()).isEqualTo(200);

			over.countDown();
			assertThat(turn.get()).isTrue();

			for (int at = 0; at < waiting.size(); at++) {
				assertThat(waiting.get(at).get().getStatus()).as("who waited has his turn, and three of four come from an older draft")
						.isEqualTo(at % 4 == 0 ? 200 : 409);
			}

			assertThat(send(HttpMethod.GET, "pages/standing", "").getStatus()).isEqualTo(200);
		}
	}

	/** A turn that ends badly is over too, and nobody waits for one longer than it is said. */
	@Test
	void aTurnIsGivenBackWhateverComesOfItAndNobodyWaitsForever() throws Exception {
		assertThatThrownBy(() -> drafting.inTurn(turn -> {
			throw new IllegalStateException("bad");
		})).hasMessage("bad");

		long revision = drafting.inTurn(turn -> {
			try (ExecutorService another = Executors.newSingleThreadExecutor()) {
				long begun = System.nanoTime();
				assertThatThrownBy(() -> another.submit(() -> drafting.inTurn(late -> 1)).get()).cause()
						.isInstanceOf(ResponseStatusException.class).hasMessageContaining("503");
				assertThat(Duration.ofNanos(System.nanoTime() - begun)).isBetween(OneDraftAtATime.WAITS_AT_MOST.minusMillis(100), OneDraftAtATime.WAITS_AT_MOST.plusSeconds(3));
			}

			return 7L;
		});
		assertThat(revision).isEqualTo(7L);

		Thread.currentThread().interrupt();
		assertThatThrownBy(() -> drafting.inTurn(turn -> 1)).isInstanceOf(ResponseStatusException.class);
		assertThat(Thread.interrupted()).as("the word to stop is passed on").isTrue();
	}
}
