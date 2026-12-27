package com.btl.portal.web;

import com.btl.portal.domain.course.Box;
import com.btl.portal.domain.course.Ground;
import com.btl.portal.domain.course.Grounds;
import com.sun.net.httpserver.HttpHandler;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** THE GROUND IS ASKED FOR OF TWO ADDRESSES AND NO OTHER, ONCE, AND FOR NO LONGER AND NO MORE THAN IT MAY BE ({@link MapSources}). */
class MapSourcesTest {

	private static final Box A_COURSE = Box.at(46.30, 18.60).and(Box.at(46.33, 18.65));

	private static final long A_LITTLE_WHILE = 20_000;

	private final AGroundOfItsOwn service = new AGroundOfItsOwn();

	@TempDir
	private Path folder;

	private MapSources sources;

	@BeforeEach
	void aFolderThatIsNotThereYet() {
		folder = folder.resolve("karte");
		sources = waiting(A_LITTLE_WHILE);
	}

	@AfterEach
	void theServiceGoes() {
		service.close();
	}

	private MapSources waiting(long millis) {
		return new MapSources(" " + service.overpass() + " ", service.terrain(), folder, millis, new ObjectMapper(),
				Clock.systemUTC());
	}

	private List<String> files() throws IOException {
		try (Stream<Path> all = Files.list(folder)) {
			return all.map(file -> file.getFileName().toString()).sorted().toList();
		}
	}

	@Test
	void withNoAddressNoMapIsDrawn() {
		assertThat(sources.areOn()).isTrue();
		assertThat(new MapSources(" ", service.terrain(), folder, 1, new ObjectMapper(), Clock.systemUTC()).areOn()).isFalse();
	}

	@Test
	void theGroundIsAskedForOnceAndTheAnswerIsKept() throws Exception {
		sources.ground(A_COURSE);
		sources.ground(A_COURSE);

		assertThat(service.questions).containsExactly("data=" + Ground.asked(A_COURSE, Ground.Detail.EVERYTHING));
		assertThat(files()).hasSize(1).allMatch(name -> name.matches("ground-[0-9a-f]{64}"));
		sources.ground(A_COURSE.and(Box.at(46.4, 18.7)));
		assertThat(service.questions).as("of another ground another question").hasSize(2);
	}

	@Test
	void theHeightsAreAskedForTileByTileAndKept() throws Exception {
		float height = sources.heights(A_COURSE).at(46.31, 18.62);

		assertThat(height).isBetween(361f, 363f);
		assertThat(service.tiles).hasSizeGreaterThan(1).doesNotHaveDuplicates().allMatch(path -> path.matches("/heights/13/\\d+/\\d+\\.png"));
		int asked = service.tiles.size();
		assertThat(sources.heights(A_COURSE).at(46.31, 18.62)).isEqualTo(height);
		assertThat(service.tiles).hasSize(asked);
	}

	/** Whoever answers learns what piece of the earth is asked for, and nothing of who asks. */
	@Test
	void nothingOfThePortalGoesWithTheQuestion() throws Exception {
		sources.ground(A_COURSE);
		sources.heights(A_COURSE);

		assertThat(service.headers).contains("User-agent: course-map/1.0")
				.allMatch(header -> header.matches("(?i)(connection|http2-settings|host|upgrade|user-agent|content-length|content-type): .*"))
				.noneMatch(header -> header.toLowerCase(java.util.Locale.ROOT).contains("btl"));
	}

	private void refused(HttpHandler answer, String message) throws IOException {
		service.groundIs(answer);

		assertThatThrownBy(() -> sources.ground(A_COURSE)).isInstanceOf(IOException.class).hasMessage(message);
		assertThat(files()).as("nothing is kept of it").isEmpty();
	}

	@Test
	void anAnswerThatIsNoGroundIsNotKeptAndIsAskedForAgain() throws Exception {
		refused(AGroundOfItsOwn.answering(429, new byte[0]), "127.0.0.1 answered 429");
		refused(AGroundOfItsOwn.answering(504, "busy".getBytes(StandardCharsets.UTF_8)), "127.0.0.1 answered 504");
		refused(AGroundOfItsOwn.answering(200, "<html>busy</html>".getBytes(StandardCharsets.UTF_8)), "the ground is not JSON");
		/* it says how much is coming, and goes in the middle of it */
		refused(exchange -> {
			exchange.sendResponseHeaders(200, 1000);
			exchange.getResponseBody().write(new byte[10]);
			exchange.getResponseBody().flush();
			exchange.close();
		}, "127.0.0.1 was not reached");
		assertThat(service.questions).hasSize(4);
		service.asUsual();
		sources.ground(A_COURSE);
		assertThat(files()).hasSize(1);
	}

	@Test
	void anAnswerThatSendsElsewhereIsNotFollowed() throws Exception {
		refused(exchange -> {
			exchange.getResponseHeaders().add("Location", service.terrain().replaceAll("\\{.*", "elsewhere"));
			AGroundOfItsOwn.answer(exchange, 302, new byte[0]);
		}, "127.0.0.1 answered 302");
		assertThat(service.tiles).isEmpty();
	}

	/** It begins, and then says nothing more: the wait is over when its time is, and not when the service gives up. */
	@Test
	void anAnswerThatNeverEndsIsNotWaitedFor() throws Exception {
		sources = waiting(300);
		Instant asked = Instant.now();
		refusedLate(exchange -> {
			exchange.sendResponseHeaders(200, 0);
			exchange.getResponseBody().write('{');
			exchange.getResponseBody().flush();
		});

		assertThat(Duration.between(asked, Instant.now())).isLessThan(Duration.ofSeconds(10));
	}

	private void refusedLate(HttpHandler answer) {
		service.groundIs(answer);

		assertThatThrownBy(() -> sources.ground(A_COURSE)).isInstanceOf(IOException.class)
				.hasMessage("127.0.0.1 did not answer in time");
		assertThat(folder.toFile().list((in, name) -> !name.endsWith(".coming"))).isEmpty();
	}

	private static HttpHandler tooMuch() {
		return exchange -> {
			exchange.sendResponseHeaders(200, 0);

			try {
				for (int at = 0; at < 97; at++) {
					exchange.getResponseBody().write(new byte[1024 * 1024]);
				}
			}
			catch (IOException letGo) {
				/* what the case waits for */
			}

			exchange.close();
		};
	}

	@Test
	void moreGroundThanOneAnswerMayCarryIsAskedForWithLessOnIt() throws Exception {
		service.groundIs(exchange -> (service.questions.size() < 3 ? tooMuch() : AGroundOfItsOwn.answering(200, Grounds.real()))
				.handle(exchange));
		sources.ground(A_COURSE);

		assertThat(service.questions).containsExactly("data=" + Ground.asked(A_COURSE, Ground.Detail.EVERYTHING),
				"data=" + Ground.asked(A_COURSE, Ground.Detail.NO_TRACKS), "data=" + Ground.asked(A_COURSE, Ground.Detail.THE_LEAST));
		service.forget();
		service.groundIs(tooMuch());
		assertThatThrownBy(() -> sources.ground(A_COURSE.and(Box.at(46.4, 18.7))))
				.hasMessage("no answer may carry the ground of these courses");
		assertThat(service.questions).hasSize(3);
	}

	@Test
	void aCourseAcrossHalfAContinentIsNotAskedFor() {
		assertThatThrownBy(() -> sources.ground(Box.at(43, 18).and(Box.at(46, 22))))
				.hasMessage("no answer may carry the ground of these courses");
		assertThat(service.questions).isEmpty();
	}

	@Test
	void aTileThatIsNoPictureOrIsTooLongIsNotKept() throws Exception {
		service.heightsAre(AGroundOfItsOwn.answering(200, "none here".getBytes(StandardCharsets.UTF_8)));
		assertThatThrownBy(() -> sources.heights(A_COURSE)).isInstanceOf(IOException.class).hasMessage("a tile that is no picture");
		assertThat(files()).isEmpty();
		service.heightsAre(AGroundOfItsOwn.answering(200, new byte[256 * 1024 + 1]));
		assertThatThrownBy(() -> sources.heights(A_COURSE)).isInstanceOf(AnAnswerOfAtMost.TooLong.class);
		assertThat(files()).isEmpty();
	}

	@Test
	void whatIsOlderThanAWeekIsForgotten() throws Exception {
		sources.forgetTheOld();
		Files.createDirectories(folder);
		Instant now = Instant.now();

		for (Map.Entry<String, Duration> one : Map.of("new", Duration.ofDays(6), "old", Duration.ofDays(8)).entrySet()) {
			Files.setLastModifiedTime(Files.createFile(folder.resolve(one.getKey())),
					FileTime.from(now.minus(one.getValue())));
		}

		sources.forgetTheOld();

		assertThat(files()).containsExactly("new");
	}
}
